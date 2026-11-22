/**
 * <sim-bomba-nivel>: SIM-06 «Control de bomba por nivel» (lo carga en diferido Simulador.astro).
 *
 * El HTML (dibujo del proceso, esquemas SVG, controles) viene del build; este módulo conecta el modelo
 * puro de src/lib/sims/control-de-bomba-por-nivel con el DOM: alterna clases (iec.css) y textos.
 * El tiempo avanza en pasos fijos de 100 ms (como en las pruebas) mientras el simulador está en
 * pantalla y no está en pausa. En el modo guiado, el tiempo solo corre en los pasos «esperar»: las
 * acciones del usuario son instantáneas, como en los escenarios del frontmatter.
 *
 * Modos: libre · guiado (escenarios) · diagnóstico («Averías»: síntoma, observación y causa; emite
 * `progreso:diagnostico` en window con detail {simulador, acierto}).
 */
import type { SimEvent } from '../../../../lib/ladder/types.ts';
import type { VistaSim } from '../../../../lib/ladder/engine.ts';
import { tiempoTexto } from '../../../../lib/ladder/engine.ts';
import { NOMBRE_INSTALACION, type Instalacion } from '../../../../lib/sims/control-de-bomba-por-nivel/circuitos.ts';
import {
  ELECTRODO_ALTO, ELECTRODO_BAJO, FLOTADOR_ARRANCA, FLOTADOR_PARA, NOMBRE_TENSION, PRESION_MAX, PRESOSTATO_ARRANCA, PRESOSTATO_PARA, SimBomba,
  TICK_MS, coma, partidaAveria,
} from '../../../../lib/sims/control-de-bomba-por-nivel/modelo.ts';
import type { AguaCalle, Consumo, Diferencial, Fase, Foto, Tension } from '../../../../lib/sims/control-de-bomba-por-nivel/modelo.ts';
import { AUTOMATICAS, aplicarAccion, comprobar, mismaAccion, parsearAccion, textoAccion } from '../../../../lib/sims/control-de-bomba-por-nivel/escenarios.ts';
import type { Accion } from '../../../../lib/sims/control-de-bomba-por-nivel/escenarios.ts';
import type { ConfigBomba, EscenarioBomba, FallaBomba, ModoBomba } from './tipos.ts';

const SVG = 'http://www.w3.org/2000/svg';
const FASES: readonly Fase[] = ['L1', 'L2', 'L3'];
const MAX_LOG = 300;
const VENTANA_MS = 30000;

interface Dibujo {
  nodos: Map<string, Element[]>;
  els: { el: Element; id: string; a: string; b: string }[];
  cargas: { el: Element; id: string; a: string }[];
  potNodos: Map<string, Element[]>;
  polos: { el: Element; dev: string; fase: Fase }[];
  motor: Element[];
}

interface Guia {
  esc: EscenarioBomba;
  i: number;
  t0: number;
  fin: boolean;
  error: boolean;
}

interface Averia {
  falla: FallaBomba;
  intentos: number;
  resuelto: boolean;
}

type ConCola = HTMLElement & { __cola?: Event[] };

const $ = <T extends Element = HTMLElement>(r: ParentNode, s: string): T | null => r.querySelector<T>(s);
const $$ = <T extends Element = HTMLElement>(r: ParentNode, s: string): T[] => Array.from(r.querySelectorAll<T>(s));

function alternar(el: Element, cls: string, on: boolean): void {
  if (el.classList.contains(cls) !== on) el.classList.toggle(cls, on);
}
function texto(el: Element | null, t: string): void {
  if (el && el.textContent !== t) el.textContent = t;
}
function atributo(el: Element | null, nombre: string, valor: string): void {
  if (el && el.getAttribute(nombre) !== valor) el.setAttribute(nombre, valor);
}
function faseDePolo(id: string): Fase | null {
  const b = id.split(':')[1] ?? '';
  return /^1\D/.test(b) ? 'L1' : /^3\D/.test(b) ? 'L2' : /^5\D/.test(b) ? 'L3' : null;
}
const pct = (x: number) => `${coma(x, 0)} %`;
const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);

class SimBombaNivelElement extends HTMLElement {
  private cfg!: ConfigBomba;
  private sim!: SimBomba;
  private modo: ModoBomba = 'libre';
  private vista: 'potencial' | 'corriente' = 'potencial';
  private velocidad = 1;
  private pausa = false;
  private enPantalla = true;
  private raf = 0;
  private tPrev = 0;
  private acc = 0;
  private dibujos = new Map<Instalacion, Dibujo>();
  private firma = '';
  private logVisto = 0;
  private tLento = 0;
  private tGrafica = 0;
  private estadoTexto = '';
  private aviso = '';
  private tAviso = 0;
  private guia: Guia | null = null;
  private averia: Averia | null = null;
  private io: IntersectionObserver | null = null;
  private iniciado = false;
  private readonly alCambiarVisibilidad = () => this.arrancar();

  connectedCallback(): void {
    if (this.iniciado) {
      this.arrancar();
      return;
    }
    const datos = $(this, 'script[data-bn-datos]');
    if (!datos?.textContent) return;
    this.cfg = JSON.parse(datos.textContent) as ConfigBomba;
    this.iniciado = true;
    this.sim = new SimBomba(this.cfg.netlists);
    for (const t of ['click', 'change', 'submit']) this.addEventListener(t, (e) => this.despachar(e));
    document.addEventListener('visibilitychange', this.alCambiarVisibilidad);
    if ('IntersectionObserver' in window) {
      this.io = new IntersectionObserver((es) => {
        this.enPantalla = es.some((e) => e.isIntersecting);
        this.arrancar();
      });
      this.io.observe(this);
    }
    this.sincronizar();
    this.dataset['listo'] = '';
    const cola = (this as ConCola).__cola ?? [];
    (this as ConCola).__cola = [];
    for (const e of cola) this.despachar(e);
    this.arrancar();
  }

  disconnectedCallback(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    document.removeEventListener('visibilitychange', this.alCambiarVisibilidad);
  }

  /* ---------------------------------------------------------------- eventos */

  private despachar(e: Event): void {
    const t = e.target;
    if (!(t instanceof Element)) return;
    if (e.type === 'submit') {
      e.preventDefault();
      if (t.closest('[data-av="form"]')) this.diagnosticar();
      return;
    }
    const ctl = t.closest<HTMLElement>('[data-ctl]');
    const av = t.closest<HTMLElement>('[data-av]');
    if (e.type === 'change') {
      if (ctl) this.cambio(ctl, t);
      else if (av?.dataset['av'] === 'nivel') this.nuevaAveria();
      return;
    }
    if (e.type === 'click') {
      if (ctl && (ctl instanceof HTMLButtonElement)) this.clic(ctl);
      else if (av && av instanceof HTMLButtonElement) {
        if (av.dataset['av'] === 'nueva') this.nuevaAveria();
        else if (av.dataset['av'] === 'revelar') this.revelar();
      }
    }
  }

  private cambio(ctl: HTMLElement, t: Element): void {
    const v = t instanceof HTMLInputElement || t instanceof HTMLSelectElement ? t.value : '';
    switch (ctl.dataset['ctl']) {
      case 'modo':
        if (t instanceof HTMLInputElement && t.checked) this.cambiarModo(v as ModoBomba);
        return;
      case 'vista':
        if (t instanceof HTMLInputElement && t.checked) {
          this.vista = v === 'corriente' ? 'corriente' : 'potencial';
          this.firma = '';
          this.pintar();
        }
        return;
      case 'velocidad':
        this.velocidad = Number(v) || 1;
        return;
      case 'instalacion':
        this.hacer({ tipo: 'instalacion', valor: v as Instalacion });
        return;
      case 'agua':
        this.hacer({ tipo: 'agua', valor: v as AguaCalle });
        return;
      case 'consumo':
        this.hacer({ tipo: 'consumo', valor: v as Consumo });
        return;
      case 'diferencial':
        this.hacer({ tipo: 'diferencial', valor: v as Diferencial });
        return;
      case 'tension':
        this.hacer({ tipo: 'tension', valor: v as Tension });
        return;
      case 'retardo':
        this.hacer({ tipo: 'retardo', ms: Number(v) || 5000 });
        return;
      case 'inestable':
        if (t instanceof HTMLInputElement) this.sim.aj.retornoInestable = t.checked;
        return;
      case 'escenario':
        this.iniciarGuia(Number(v) || 0);
        return;
    }
  }

  private clic(b: HTMLButtonElement): void {
    const f = this.sim.foto();
    const ent = this.sim.entradasActuales;
    switch (b.dataset['ctl']) {
      case 's5':
        this.hacer({ tipo: 'selector', on: !f.S5 });
        return;
      case 'q1':
        this.hacer({ tipo: 'q1', on: f.Q1 !== 'cerrado' });
        return;
      case 'rearmar':
        this.hacer({ tipo: 'rearmar' });
        return;
      case 'red':
        this.hacer(ent.supplyOn || this.sim.planRed.length ? { tipo: 'corte' } : { tipo: 'retorno', inestable: this.sim.aj.retornoInestable });
        return;
      case 'fase': {
        const fa = (b.dataset['fase'] ?? 'L1') as Fase;
        this.hacer({ tipo: 'fase', fase: fa, perdida: !ent.lostPhases.has(fa) });
        return;
      }
      case 'puente': {
        const dev = b.dataset['dev'] === 'F4' ? 'F4' : 'K5';
        this.hacer({ tipo: 'puente', dev, on: !(dev === 'K5' ? this.sim.aj.puenteK5 : this.sim.aj.puenteF4) });
        return;
      }
      case 'pausa':
        this.pausa = !this.pausa;
        b.setAttribute('aria-pressed', String(this.pausa));
        b.textContent = this.pausa ? 'Continuar' : 'Pausa';
        this.registrar(this.pausa ? 'Simulación en pausa' : 'Simulación en marcha');
        this.arrancar();
        return;
      case 'reiniciar':
        if (this.modo === 'guiado') this.iniciarGuia(this.indiceEscenario());
        else if (this.modo === 'diagnostico' && this.averia) this.reiniciarAveria();
        else this.nuevoSim();
        return;
      case 'reiniciar-guia':
        this.iniciarGuia(this.indiceEscenario());
        return;
      case 'limpiar-log':
        this.limpiarLog();
        return;
    }
  }

  /** Acción del usuario: se aplica al modelo y se compara con el paso del modo guiado. */
  private hacer(a: Accion): void {
    const err = aplicarAccion(this.sim, a, this.cfg.fallas);
    if (err) this.avisar(err);
    if (a.tipo === 'instalacion') {
      this.mostrarInstalacion();
      this.limpiarLog();
      this.registrar(`Instalación: ${NOMBRE_INSTALACION[a.valor]} (simulador reiniciado)`);
    }
    this.revisarLog();
    const g = this.guia;
    if (g && !g.fin && !g.error) {
      const esperada = this.accionDelPaso();
      if (esperada && !AUTOMATICAS.has(esperada.tipo)) {
        if (mismaAccion(a, esperada)) this.verificarPaso();
        else this.mensajeGuia(`Eso no es lo que pide este paso. ${textoAccion(esperada)}`);
      }
    }
    this.firma = '';
    this.pintar();
    this.arrancar();
  }

  /* ---------------------------------------------------------------- modos */

  private cambiarModo(m: ModoBomba): void {
    if (!this.cfg.modos.includes(m)) return;
    this.modo = m;
    this.dataset['modo'] = m;
    for (const p of $$(this, '[data-panel-modo]')) p.hidden = p.dataset['panelModo'] !== m;
    this.guia = null;
    this.averia = null;
    if (m === 'guiado') this.iniciarGuia(this.indiceEscenario());
    else if (m === 'diagnostico') this.nuevaAveria();
    else this.nuevoSim();
  }

  private nuevoSim(sim?: SimBomba): void {
    this.sim = sim ?? new SimBomba(this.cfg.netlists);
    this.acc = 0;
    this.limpiarLog();
    this.registrar('Simulador reiniciado');
    this.sincronizar();
    this.arrancar();
  }

  private indiceEscenario(): number {
    const s = $<HTMLSelectElement>(this, 'select[data-ctl="escenario"]');
    return s ? Number(s.value) || 0 : 0;
  }

  private accionDelPaso(): Accion | null {
    const g = this.guia;
    const paso = g ? g.esc.pasos[g.i] : undefined;
    if (!paso) return null;
    const a = parsearAccion(paso.accion);
    return 'error' in a ? null : a;
  }

  private iniciarGuia(i: number): void {
    const esc = this.cfg.escenarios[i];
    if (!esc) return;
    this.nuevoSim();
    this.guia = { esc, i: 0, t0: 0, fin: false, error: false };
    const ol = $(this, '[data-guia-pasos]');
    if (ol) {
      ol.replaceChildren();
      esc.pasos.forEach((p) => {
        const a = parsearAccion(p.accion);
        const li = document.createElement('li');
        li.dataset['estado'] = 'pendiente';
        const marca = document.createElement('span');
        marca.className = 'sim-paso-marca';
        marca.setAttribute('aria-hidden', 'true');
        const cuerpo = document.createElement('span');
        cuerpo.textContent = 'error' in a ? p.accion : textoAccion(a);
        if (p.texto) {
          const ex = document.createElement('span');
          ex.className = 'bn-paso-texto';
          ex.hidden = true;
          ex.textContent = ` ${p.texto}`;
          cuerpo.append(ex);
        }
        li.append(marca, cuerpo);
        ol.append(li);
      });
    }
    this.empezarPaso();
  }

  private empezarPaso(): void {
    const g = this.guia;
    if (!g) return;
    const lis = $$(this, '[data-guia-pasos] > li');
    lis.forEach((li, k) => {
      if (k === g.i) li.dataset['estado'] = 'actual';
      else if (k > g.i) li.dataset['estado'] = 'pendiente';
    });
    const paso = g.esc.pasos[g.i];
    if (!paso) {
      g.fin = true;
      this.mensajeGuia('Práctica completada. Ahora puedes seguir probando en este estado o elegir otro escenario.');
      this.arrancar();
      return;
    }
    const a = parsearAccion(paso.accion);
    if ('error' in a) {
      g.error = true;
      this.mensajeGuia(`Paso no válido: ${a.error}`);
      return;
    }
    g.t0 = this.sim.s.t;
    if (a.tipo === 'esperar') {
      this.mensajeGuia(textoAccion(a));
      this.arrancar();
    } else if (AUTOMATICAS.has(a.tipo)) {
      aplicarAccion(this.sim, a, this.cfg.fallas);
      if (a.tipo === 'instalacion') {
        this.limpiarLog();
        this.registrar(`Instalación: ${NOMBRE_INSTALACION[a.valor]}`);
      }
      this.sincronizar();
      this.verificarPaso();
    } else {
      this.mensajeGuia(`Tu turno: ${textoAccion(a)} El tiempo está detenido hasta que lo hagas.`);
    }
  }

  private verificarPaso(): void {
    const g = this.guia;
    const paso = g ? g.esc.pasos[g.i] : undefined;
    if (!g || !paso) return;
    const errores = comprobar(this.sim.foto(), paso.espera);
    const li = $$(this, '[data-guia-pasos] > li')[g.i];
    if (errores.length) {
      g.error = true;
      this.mensajeGuia(`El circuito no respondió como se esperaba (${errores.join('; ')}). Pulsa «Empezar de nuevo».`);
      return;
    }
    if (li) {
      li.dataset['estado'] = 'hecho';
      const ex = $(li, '.bn-paso-texto');
      if (ex) ex.hidden = false;
    }
    g.i++;
    this.empezarPaso();
  }

  /** ¿Corre el tiempo? En el guiado, solo en los pasos «esperar» (o al terminar). */
  private tiempoCorre(): boolean {
    const g = this.guia;
    if (!g || g.fin || g.error) return true;
    return this.accionDelPaso()?.tipo === 'esperar';
  }

  private revisarEspera(): void {
    const g = this.guia;
    const a = this.accionDelPaso();
    if (g && !g.fin && !g.error && a?.tipo === 'esperar' && this.sim.s.t - g.t0 >= a.ms - 1e-6) this.verificarPaso();
  }

  private mensajeGuia(t: string): void {
    texto($(this, '[data-guia-msg]'), t);
  }

  /* ---------------------------------------------------------------- averías */

  private nuevaAveria(): void {
    const nivel = $<HTMLSelectElement>(this, 'select[data-av="nivel"]')?.value ?? '';
    const lista = this.cfg.fallas.filter((f) => !nivel || f.nivel === nivel);
    if (!lista.length) return;
    const otras = lista.length > 1 && this.averia ? lista.filter((f) => f.id !== this.averia?.falla.id) : lista;
    const falla = otras[Math.floor(Math.random() * otras.length)] ?? lista[0]!;
    this.averia = { falla, intentos: 0, resuelto: false };
    this.reiniciarAveria();
    texto($(this, '[data-av="sintoma"]'), falla.sintoma);
    texto($(this, '[data-av="nivel-actual"]'), { basico: 'básico', intermedio: 'intermedio', avanzado: 'avanzado' }[falla.nivel]);
    for (const r of $$<HTMLInputElement>(this, '[data-av="form"] input[type="radio"]')) r.checked = false;
    $(this, '[data-av="resultado"]')?.replaceChildren();
    const rev = $(this, '[data-av="revelar"]');
    if (rev) rev.hidden = true;
  }

  private reiniciarAveria(): void {
    const f = this.averia?.falla;
    if (!f) return;
    const sim = new SimBomba(this.cfg.netlists, partidaAveria(f.objetivo, f.tipo));
    sim.falla(f.objetivo, f.tipo, true);
    sim.eventos = [];
    sim.totalEventos = 0;
    this.nuevoSim(sim);
  }

  private diagnosticar(): void {
    const av = this.averia;
    const res = $(this, '[data-av="resultado"]');
    if (!av || !res) return;
    const elegido = $<HTMLInputElement>(this, '[data-av="form"] input[type="radio"]:checked')?.value;
    if (!elegido) {
      this.resultado(res, [['Elige una causa de la lista antes de diagnosticar.']]);
      return;
    }
    if (av.resuelto) return;
    if (elegido === av.falla.id) {
      av.resuelto = true;
      this.resultado(res, [['Correcto: ', av.falla.etiqueta, '.'], [av.falla.explicacion], ...(av.falla.medicionClave ? [['Medición clave: ', av.falla.medicionClave]] : [])]);
      this.progreso(true);
    } else {
      av.intentos++;
      const elegida = this.cfg.fallas.find((f) => f.id === elegido);
      this.resultado(res, [[`No es «${elegida?.etiqueta ?? elegido}». `, 'Compara el síntoma con lo que muestran las lámparas, los niveles y la vista Potencial, y prueba otra vez.']]);
      const rev = $(this, '[data-av="revelar"]');
      if (rev && av.intentos >= 2) rev.hidden = false;
    }
  }

  private revelar(): void {
    const av = this.averia;
    const res = $(this, '[data-av="resultado"]');
    if (!av || !res) return;
    av.resuelto = true;
    this.resultado(res, [['La causa era: ', av.falla.etiqueta, '.'], [av.falla.explicacion], ...(av.falla.medicionClave ? [['Medición clave: ', av.falla.medicionClave]] : [])]);
    this.progreso(false);
  }

  private resultado(caja: Element, parrafos: string[][]): void {
    caja.replaceChildren(
      ...parrafos.map((partes) => {
        const p = document.createElement('p');
        partes.forEach((s, k) => {
          if (k === 0 && partes.length > 1) {
            const b = document.createElement('strong');
            b.textContent = s;
            p.append(b);
          } else p.append(s);
        });
        return p;
      }),
    );
  }

  private progreso(acierto: boolean): void {
    window.dispatchEvent(new CustomEvent('progreso:diagnostico', { detail: { simulador: this.cfg.id, acierto } }));
  }

  /* ---------------------------------------------------------------- tiempo */

  private arrancar(): void {
    if (this.raf || this.pausa || !this.enPantalla || document.hidden) return;
    this.tPrev = performance.now();
    this.raf = requestAnimationFrame((t) => this.tick(t));
  }

  private tick(ahora: number): void {
    this.raf = 0;
    if (this.pausa || !this.enPantalla || document.hidden) return;
    const dt = Math.min(250, Math.max(0, ahora - this.tPrev)) * this.velocidad;
    this.tPrev = ahora;
    if (this.tiempoCorre()) {
      this.acc += dt;
      let n = 0;
      while (this.acc >= TICK_MS && n++ < 60) {
        this.sim.avanzar(TICK_MS);
        this.acc -= TICK_MS;
        this.revisarEspera();
        if (!this.tiempoCorre()) {
          this.acc = 0;
          break;
        }
      }
      if (n >= 60) this.acc = 0;
    } else this.acc = 0;
    this.revisarLog();
    this.pintar();
    this.raf = requestAnimationFrame((t) => this.tick(t));
  }

  /* ---------------------------------------------------------------- pintar */

  private sincronizar(): void {
    this.mostrarInstalacion();
    this.firma = '';
    this.estadoTexto = '';
    this.tLento = 0;
    this.tGrafica = 0;
    this.pintar();
  }

  private mostrarInstalacion(): void {
    const inst = this.sim.aj.instalacion;
    this.dataset['instalacion'] = inst;
    for (const el of $$<Element>(this, '[data-ver]')) {
      const ver = el.getAttribute('data-ver') === inst;
      if (el instanceof HTMLElement) el.hidden = !ver;
      else if (ver) el.removeAttribute('hidden');
      else el.setAttribute('hidden', '');
    }
    this.firma = '';
  }

  private pintar(): void {
    const vw = this.sim.vista();
    const f = this.sim.foto(vw);
    const ahora = performance.now();
    this.pintarProceso(f);
    const ent = this.sim.entradasActuales;
    const firma = [
      this.vista, f.instalacion, [...vw.liveNodes].join(), [...vw.currentNodes].join(), [...vw.actuated].join(), [...vw.energized].join(),
      [...vw.conducen].join(), [...vw.fundidos].join(), vw.potencia?.etapa ?? '', String(ent.supplyOn), [...ent.lostPhases].join(),
      [...ent.breakersOn].join(), String(this.sim.aj.puenteK5), String(this.sim.aj.puenteF4), JSON.stringify(vw.potencia?.fasesMotor ?? null),
    ].join('|');
    if (firma !== this.firma) {
      this.firma = firma;
      this.pintarMando(vw);
      this.pintarPotencia(vw, f);
      this.pintarControles(f);
      this.tLento = 0;
    }
    if (ahora - this.tLento > 200) {
      this.tLento = ahora;
      this.pintarControles(f);
      this.pintarLecturas(f);
      this.pintarEstado(f);
      texto($(this, '[data-bn-reloj]'), `t = ${tiempoTexto(this.sim.s.t)}`);
    }
    if (ahora - this.tGrafica > 250) {
      this.tGrafica = ahora;
      this.pintarGrafica();
    }
  }

  private dibujo(): Dibujo {
    const inst = this.sim.aj.instalacion;
    let d = this.dibujos.get(inst);
    if (d) return d;
    d = { nodos: new Map(), els: [], cargas: [], potNodos: new Map(), polos: [], motor: [] };
    const raices = $$(this, `[data-ver="${inst}"][data-dibujos]`);
    const push = (m: Map<string, Element[]>, k: string, el: Element) => m.set(k, [...(m.get(k) ?? []), el]);
    for (const svg of raices.flatMap((r) => $$<Element>(r, '[data-lienzo="mando"] svg'))) {
      for (const el of $$<Element>(svg, '[data-node]')) if (!el.hasAttribute('data-tp')) push(d.nodos, el.getAttribute('data-node') ?? '', el);
      for (const el of $$<Element>(svg, '[data-el]')) {
        if (el.classList.contains('iec-hilo')) continue;
        d.els.push({ el, id: el.getAttribute('data-el') ?? '', a: el.getAttribute('data-a') ?? '', b: el.getAttribute('data-b') ?? '' });
      }
      for (const el of $$<Element>(svg, '[data-load]')) d.cargas.push({ el, id: el.getAttribute('data-load') ?? '', a: el.getAttribute('data-a') ?? '' });
    }
    for (const svg of raices.flatMap((r) => $$<Element>(r, '[data-lienzo="potencia"] svg'))) {
      for (const el of $$<Element>(svg, '[data-node]')) push(d.potNodos, el.getAttribute('data-node') ?? '', el);
      for (const el of $$<Element>(svg, '[data-el]')) {
        const id = el.getAttribute('data-el') ?? '';
        const fa = faseDePolo(id);
        if (fa) d.polos.push({ el, dev: id.split(':')[0] ?? '', fase: fa });
      }
      for (const el of $$<Element>(svg, '[data-load]')) d.motor.push(el);
    }
    this.dibujos.set(inst, d);
    return d;
  }

  private pintarMando(vw: VistaSim): void {
    const d = this.dibujo();
    const corriente = vw.currentNodes;
    const vivos = this.vista === 'potencial' ? vw.liveNodes : vw.currentNodes;
    for (const [nodo, els] of d.nodos) {
      const c = corriente.has(nodo);
      const l = !c && vivos.has(nodo);
      for (const el of els) {
        alternar(el, 'is-current', c);
        alternar(el, 'is-live', l);
      }
    }
    const puentes = new Set<string>();
    if (this.sim.aj.puenteK5) puentes.add('K5:13-14');
    if (this.sim.aj.puenteF4) puentes.add('F4:11-14');
    for (const e of d.els) {
      const dev = e.id.split(':')[0] ?? e.id;
      const conduce = vw.conducen.has(e.id);
      alternar(e.el, 'is-actuated', vw.actuated.has(e.id));
      const pasa = vivos.has(e.a) && vivos.has(e.b) && conduce;
      const cur = pasa && corriente.has(e.a) && corriente.has(e.b);
      alternar(e.el, 'is-current', cur);
      alternar(e.el, 'is-live', pasa && !cur);
      alternar(e.el, 'is-live-a', !pasa && vivos.has(e.a));
      alternar(e.el, 'is-live-b', !pasa && vivos.has(e.b));
      alternar(e.el, 'has-fault', vw.fundidos.has(e.id) || vw.fundidos.has(dev));
      this.puente(e.el, puentes.has(e.id));
    }
    for (const c of d.cargas) {
      const on = vw.energized.has(c.id);
      alternar(c.el, 'is-on', on);
      alternar(c.el, 'is-current', on && corriente.has(c.a));
      alternar(c.el, 'is-live-a', !on && vivos.has(c.a));
    }
  }

  /** Dibuja (o esconde) un puente de cable al costado de un contacto. */
  private puente(el: Element, on: boolean): void {
    let p = el.querySelector<SVGPathElement>(':scope > .bn-puente-traza');
    if (!p && !on) return;
    if (!p) {
      p = document.createElementNS(SVG, 'path');
      p.setAttribute('class', 'bn-puente-traza');
      p.setAttribute('d', 'M45 3 H57 V47 H45');
      p.setAttribute('aria-hidden', 'true');
      el.append(p);
    }
    p.style.display = on ? '' : 'none';
  }

  private pintarPotencia(vw: VistaSim, f: Foto): void {
    const d = this.dibujo();
    const pot = vw.potencia;
    if (!pot) return;
    const ent = this.sim.entradasActuales;
    const fallas = this.sim.fallas();
    const red = {} as Record<Fase, boolean>;
    const arriba = {} as Record<Fase, boolean>;
    const qOn = f.Q1 === 'cerrado';
    for (const fa of FASES) {
      red[fa] = ent.supplyOn && !ent.lostPhases.has(fa) && fallas[fa] !== 'perdida-de-fase';
      arriba[fa] = red[fa] && qOn;
    }
    const motor = pot.fasesMotor;
    const gira = pot.etapa === 'marcha' || pot.etapa === 'dos-fases';
    const potencial = this.vista === 'potencial';
    const marcar = (els: readonly Element[], vivo: boolean, corriente: boolean) => {
      for (const el of els) {
        alternar(el, 'is-current', vivo && corriente);
        alternar(el, 'is-live', vivo && !corriente && potencial);
      }
    };
    for (const [id, els] of d.potNodos) {
      const m = /^pot:(L[123])(:.+)?$/.exec(id);
      if (m) {
        const fa = m[1] as Fase;
        marcar(els, m[2] ? arriba[fa] : red[fa], gira && (motor[fa] ?? false));
        continue;
      }
      const t = /^pot:(?:T([123])|([UVW])1)$/.exec(id);
      if (t) {
        const fa = FASES[t[1] ? Number(t[1]) - 1 : 'UVW'.indexOf(t[2] ?? 'U')] ?? 'L1';
        marcar(els, motor[fa] ?? false, gira);
      }
    }
    for (const p of d.polos) {
      let antes: boolean;
      let cerrado: boolean;
      if (p.dev === 'Q1') {
        antes = red[p.fase];
        cerrado = qOn;
      } else if (p.dev === 'K1') {
        antes = arriba[p.fase];
        cerrado = f.K1;
      } else {
        antes = motor[p.fase] ?? false;
        cerrado = true;
      }
      const despues = antes && cerrado;
      alternar(p.el, 'is-actuated', cerrado && p.dev !== 'F2');
      alternar(p.el, 'is-current', despues && gira);
      alternar(p.el, 'is-live', despues && !gira && potencial);
      alternar(p.el, 'is-live-a', !despues && antes && potencial);
    }
    for (const el of d.motor) {
      alternar(el, 'is-on', gira);
      alternar(el, 'is-current', gira);
    }
  }

  private pintarProceso(f: Foto): void {
    const bomba = f.seco ? 'seco' : f.motor === 'dos-fases' ? 'dos-fases' : f.motor === 'marcha' && Math.abs(f.vel) > 0.5 ? 'marcha' : 'parada';
    if (this.dataset['bomba'] !== bomba) this.dataset['bomba'] = bomba;
    const nivel = (sel: string, frac: number) => {
      const r = $<SVGRectElement>(this, `[data-agua="${sel}"]`);
      if (!r) return;
      const fondo = Number(r.dataset['fondo']);
      const alto = Number(r.dataset['alto']);
      const h = alto * clamp(frac, 0, 1);
      atributo(r, 'y', (fondo - h).toFixed(1));
      atributo(r, 'height', h.toFixed(1));
    };
    nivel('cisterna', f.cisterna / 100);
    const tanque = f.instalacion === 'tanque';
    const arranque = tanque ? FLOTADOR_ARRANCA[this.sim.aj.diferencial] : PRESOSTATO_ARRANCA[this.sim.aj.diferencial];
    if (tanque) {
      nivel('tanque', f.tanque / 100);
      const r = $<SVGRectElement>(this, '[data-agua="tanque"]');
      const fondo = Number(r?.dataset['fondo'] ?? 113);
      const alto = Number(r?.dataset['alto'] ?? 94);
      const yDe = (p: number) => fondo - (alto * p) / 100;
      const yb = clamp(yDe(f.tanque) - 2, yDe(97), yDe(arranque - 15));
      const boya = $(this, '[data-boya]');
      atributo(boya, 'cy', yb.toFixed(1));
      const cable = $(this, '[data-cable]');
      atributo(cable, 'y2', yb.toFixed(1));
      atributo($(this, '[data-boya-txt]'), 'y', (yb + 4).toFixed(1));
      const marca = $(this, '[data-marca-arranque]');
      atributo(marca, 'y1', yDe(arranque).toFixed(1));
      atributo(marca, 'y2', yDe(arranque).toFixed(1));
      // Con la banda estrecha las dos marcas quedan muy juntas: un solo rótulo debajo de la de arranque.
      const tx = $(this, '[data-txt="arranque"]');
      const estrecha = FLOTADOR_PARA - arranque < 20;
      atributo(tx, 'y', (estrecha ? yDe(arranque) + 12 : yDe(arranque) - 3).toFixed(1));
      texto(tx, estrecha ? `banda ${arranque}-${FLOTADOR_PARA} %` : `arranca ${arranque} %`);
      texto($(this, '[data-txt="para"]'), estrecha ? '' : `para ${FLOTADOR_PARA} %`);
      texto($(this, '[data-txt="tanque"]'), `Tanque ${pct(f.tanque)}`);
    } else {
      nivel('presion', 0.2 + (0.65 * f.presion) / PRESION_MAX);
      const aguja = $<SVGLineElement>(this, '[data-aguja]');
      if (aguja) {
        const ang = -120 + (240 * f.presion) / PRESION_MAX;
        const t = `rotate(${ang.toFixed(1)}deg)`;
        if (aguja.style.transform !== t) aguja.style.transform = t;
      }
      texto($(this, '[data-txt="presion"]'), `${coma(f.presion, 0)} psi`);
      texto($(this, '[data-txt="banda"]'), `arranca ${arranque} psi · para ${PRESOSTATO_PARA} psi`);
    }
    texto($(this, '[data-txt="cisterna"]'), `Cisterna ${pct(f.cisterna)}`);
    for (const g of $$<Element>(this, '[data-electrodo]')) {
      const e = g.getAttribute('data-electrodo');
      const altura = e === 'E1' ? ELECTRODO_ALTO : e === 'E2' ? ELECTRODO_BAJO : 2;
      alternar(g, 'is-mojado', f.cisterna >= altura);
      alternar(g, 'is-cortado', (e === 'E1' || e === 'E2') && this.sim.cortado(e));
    }
    const k5 = $(this, '[data-k5]');
    if (k5) alternar(k5, 'is-on', f.K5);
    const fluye = {
      calle: f.aguaCalle && f.cisterna < 99.9,
      bomba: bomba === 'marcha' && f.vel > 0.62,
      consumo: this.sim.aj.consumo !== 'nulo' && (tanque ? f.tanque > 0.5 : f.presion > 0.5),
    };
    for (const t of $$<Element>(this, '[data-flujo]')) alternar(t, 'is-fluye', fluye[t.getAttribute('data-flujo') as keyof typeof fluye] ?? false);
  }

  private pintarLecturas(f: Foto): void {
    const tanque = f.instalacion === 'tanque';
    texto($(this, '[data-lec="cisterna"]'), pct(f.cisterna));
    texto($(this, '[data-lec="tanque"]'), pct(f.tanque));
    texto($(this, '[data-lec="presion"]'), `${coma(f.presion, 0)} psi`);
    const cambio = this.sim.cambioAguaEn();
    const enS = cambio === null ? '' : ` (${f.aguaCalle ? 'se va' : 'vuelve'} en ${Math.ceil(cambio / 1000)} s)`;
    texto($(this, '[data-lec="agua"]'), `${f.aguaCalle ? 'llega' : 'no llega'}${enS}`);
    texto(
      $(this, '[data-lec="k5"]'),
      !f.K5alimentado ? 'sin alimentación (13-14 abierto)' : f.K5 ? 'con agua (13-14 cerrado)' : 'sin agua suficiente (13-14 abierto)',
    );
    texto(
      $(this, '[data-lec="b2"]'),
      f.B2 ? (tanque ? 'tanque lleno (11-12 abierto)' : 'presión alta (11-12 abierto)') : tanque ? 'pide agua (11-12 cerrado)' : 'pide presión (11-12 cerrado)',
    );
    texto($(this, '[data-lec="arranques"]'), `${f.arranques} (${f.arranquesMinuto} en el último minuto)`);
    const seco = f.seco ? `sí, ${coma(f.segundosSeco, 1)} s` : f.segundosSeco > 0 ? `no (acumulado ${coma(f.segundosSeco, 1)} s)` : 'no';
    texto($(this, '[data-lec="seco"]'), `${seco}${f.dano ? ' · sello dañado' : ''}`);
    texto($(this, '[data-lec="ibomba"]'), coma(f.iBomba, 1));
    texto($(this, '[data-lec="itablero"]'), coma(f.iTablero, 1));
    texto($(this, '[data-lec="pico"]'), coma(f.pico, 1));
  }

  private pintarControles(f: Foto): void {
    const aj = this.sim.aj;
    const ent = this.sim.entradasActuales;
    const s5 = $(this, 'button[data-ctl="s5"]');
    atributo(s5, 'aria-pressed', String(f.S5));
    texto(s5 ? $(s5, '[data-pos]') : null, f.S5 ? 'A' : '0');
    const q1 = $(this, 'button[data-ctl="q1"]');
    atributo(q1, 'aria-pressed', String(f.Q1 === 'cerrado'));
    texto(q1 ? $(q1, '[data-pos]') : null, f.Q1 === 'cerrado' ? 'I' : '0');
    atributo($(this, 'button[data-ctl="rearmar"]'), 'aria-disabled', String(f.F2 !== 'rearmable'));
    atributo($(this, 'button[data-ctl="red"]'), 'aria-pressed', String(!ent.supplyOn && this.sim.planRed.length === 0));
    for (const b of $$(this, 'button[data-ctl="fase"]')) atributo(b, 'aria-pressed', String(ent.lostPhases.has((b.dataset['fase'] ?? 'L1') as Fase)));
    for (const b of $$(this, 'button[data-ctl="puente"]')) atributo(b, 'aria-pressed', String(b.dataset['dev'] === 'F4' ? aj.puenteF4 : aj.puenteK5));
    const sel = (ctl: string, v: string) => {
      const s = $<HTMLSelectElement>(this, `select[data-ctl="${ctl}"]`);
      if (s && s.value !== v) s.value = v;
    };
    sel('instalacion', aj.instalacion);
    sel('agua', aj.agua);
    sel('consumo', aj.consumo);
    sel('diferencial', aj.diferencial);
    sel('tension', aj.tension);
    sel('retardo', String(aj.retardoF4Ms));
    const chk = $<HTMLInputElement>(this, 'input[data-ctl="inestable"]');
    if (chk && chk.checked !== aj.retornoInestable) chk.checked = aj.retornoInestable;
    for (const o of $$<HTMLOptionElement>(this, 'select[data-ctl="diferencial"] option')) texto(o, o.dataset[aj.instalacion] ?? o.text);
    // Indicadores.
    const cal = $(this, '[data-calor="F2"]');
    if (cal) {
      $(cal, '[data-barra]')?.style.setProperty('--v', String(f.calorF2));
      let t = 'frío';
      if (f.F2 === 'rearmable') t = 'disparado: ya se puede rearmar';
      else if (f.F2 === 'disparado') {
        const r = this.sim.puedeRearmarF2();
        t = r.faltaMs > 0 ? `disparado, enfriando (${coma(r.faltaMs / 1000, 1)} s)` : 'disparado';
      } else if (f.F2 === 'calentando') t = `calentando ${Math.round(f.calorF2 * 100)} %`;
      texto($(cal, '[data-valor]'), t);
      cal.dataset['nivel'] = f.F2 === 'disparado' || f.F2 === 'rearmable' ? 'disparado' : f.F2 === 'calentando' ? 'calentando' : 'normal';
    }
    const f4 = $(this, '[data-f4]');
    if (f4) {
      const puente = aj.puenteF4 ? ' · puenteado: no corta el mando' : '';
      const t =
        f.F4 === 'sana' ? 'red sana (11-14 cerrado)' : f.F4 === 'reconexion' ? `reconexión en ${coma(f.faltaF4Ms / 1000, 1)} s` : 'falla de red (11-12 cerrado)';
      texto($(f4, '[data-valor]'), t + puente);
      f4.dataset['nivel'] = f.F4 === 'sana' ? 'normal' : f.F4 === 'reconexion' ? 'calentando' : 'disparado';
    }
  }

  private pintarEstado(f: Foto): void {
    const tanque = f.instalacion === 'tanque';
    let tono: 'parado' | 'marcha' | 'aviso' | 'falla' = 'parado';
    const partes: string[] = [];
    if (!f.red) {
      partes.push(this.sim.planRed.length ? 'La red va y viene: el tablero se queda sin tensión por momentos.' : 'Corte de energía: el tablero está sin tensión.');
      tono = 'aviso';
    } else if (f.seco) {
      partes.push('¡La bomba gira en seco! La cisterna llegó a la succión y aspira aire.');
      tono = 'falla';
    } else if (f.motor === 'dos-fases') {
      partes.push('La bomba -M1 está en dos fases: zumba y toma corriente alta.');
      tono = 'falla';
    } else if (f.motor === 'marcha') {
      partes.push(`Bomba -M1 en marcha: ${tanque ? 'llena el tanque elevado' : 'sube la presión del hidroneumático'}.`);
      tono = 'marcha';
    } else {
      let motivo = '';
      if (!f.S5) motivo = ': -S5 está en 0';
      else if (f.Q1 !== 'cerrado') motivo = ': -Q1 está abierto';
      else if (!f.K5alimentado) motivo = ': el mando no tiene tensión';
      else if (f.F2 !== 'normal' && f.F2 !== 'calentando') {
        motivo = ': -F2 disparado (-H2 encendida)';
        tono = 'falla';
      } else if (f.F4 === 'falla' && !this.sim.aj.puenteF4) {
        motivo = ': -F4 detecta falla de red (-H3 encendida)';
        tono = 'aviso';
      } else if (f.F4 === 'reconexion' && !this.sim.aj.puenteF4) {
        motivo = ': -F4 espera para reconectar';
        tono = 'aviso';
      } else if (!f.K5 && !this.sim.aj.puenteK5) {
        motivo = ': la cisterna no tiene agua suficiente (-H4 encendida)';
        tono = 'aviso';
      } else if (f.B2) motivo = tanque ? ': el tanque está lleno' : ': la presión llegó al punto de parada';
      partes.push(`Bomba -M1 detenida${motivo}.`);
    }
    if (f.rebose) {
      partes.push(tanque ? 'El tanque rebosa.' : 'La bomba trabaja sin caudal.');
      if (tono !== 'falla') tono = 'aviso';
    }
    if (f.dano) {
      partes.push('Sello mecánico dañado por marcha en seco.');
      tono = 'falla';
    }
    if (f.tension !== 'normal' && f.red) partes.push(`Tensión ${NOMBRE_TENSION[f.tension]}.`);
    const puentes = [this.sim.aj.puenteK5 ? '-K5' : '', this.sim.aj.puenteF4 ? '-F4' : ''].filter(Boolean);
    if (puentes.length) partes.push(`Hay un puente en ${puentes.join(' y ')}.`);
    if (this.aviso && performance.now() - this.tAviso < 5000) partes.unshift(this.aviso);
    if (this.modo === 'guiado' && !this.tiempoCorre()) partes.push('(Tiempo detenido: esperando tu acción.)');
    const t = partes.join(' ');
    if (t !== this.estadoTexto) {
      this.estadoTexto = t;
      texto($(this, '[data-bn-estado]'), t);
    }
    if (this.dataset['estado'] !== tono) this.dataset['estado'] = tono;
  }

  private avisar(t: string): void {
    this.aviso = t.charAt(0).toUpperCase() + t.slice(1) + '.';
    this.tAviso = performance.now();
    this.registrar(this.aviso);
    this.tLento = 0;
  }

  private pintarGrafica(): void {
    const fin = this.sim.s.t;
    const ini = fin - VENTANA_MS;
    const ms = this.sim.muestras;
    const total: string[] = [];
    const bomba: string[] = [];
    for (const m of ms) {
      if (m.t < ini) continue;
      const x = (34 + ((m.t - ini) / VENTANA_MS) * 280).toFixed(1);
      total.push(`${x},${(110 - Math.min(20, m.total) * 5).toFixed(1)}`);
      bomba.push(`${x},${(110 - Math.min(20, m.bomba) * 5).toFixed(1)}`);
    }
    atributo($(this, '[data-serie="total"]'), 'points', total.join(' '));
    atributo($(this, '[data-serie="bomba"]'), 'points', bomba.join(' '));
  }

  /* ---------------------------------------------------------------- registro */

  private revisarLog(): void {
    const ol = $(this, '[data-bn-log]');
    const sim = this.sim;
    if (sim.totalEventos < this.logVisto) this.logVisto = 0;
    const nuevos = sim.totalEventos - this.logVisto;
    if (nuevos <= 0) return;
    this.logVisto = sim.totalEventos;
    if (!ol) return;
    const lista = sim.eventos.slice(Math.max(0, sim.eventos.length - nuevos));
    for (const e of lista) ol.append(this.itemLog(e));
    while (ol.children.length > MAX_LOG) ol.firstElementChild?.remove();
    const caja = ol.parentElement;
    if (caja) caja.scrollTop = caja.scrollHeight;
    this.tLento = 0;
  }

  private itemLog(e: Pick<SimEvent, 't' | 'tipo' | 'texto'>): HTMLLIElement {
    const li = document.createElement('li');
    li.dataset['tipo'] = e.tipo;
    const t = document.createElement('span');
    t.className = 'sim-log-t';
    t.textContent = `${tiempoTexto(e.t)} — `;
    li.append(t, e.texto);
    return li;
  }

  private registrar(t: string): void {
    const ol = $(this, '[data-bn-log]');
    if (!ol) return;
    ol.append(this.itemLog({ t: this.sim.s.t, tipo: 'aviso', texto: t }));
    while (ol.children.length > MAX_LOG) ol.firstElementChild?.remove();
    const caja = ol.parentElement;
    if (caja) caja.scrollTop = caja.scrollHeight;
  }

  private limpiarLog(): void {
    $(this, '[data-bn-log]')?.replaceChildren();
    this.logVisto = this.sim.totalEventos;
  }
}

if (!customElements.get('sim-bomba-nivel')) customElements.define('sim-bomba-nivel', SimBombaNivelElement);
