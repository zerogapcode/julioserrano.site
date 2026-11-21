/**
 * <sim-secuencial>: SIM-07, dos cintas transportadoras (lo carga en diferido Simulador.astro).
 *
 * El HTML (esquemas SVG, controles, estado) viene del build; este módulo conecta el modelo de
 * src/lib/sims/arranque-secuencial/linea.ts (motor ladder para el mando y -M1, más el ramal de -M2)
 * con el DOM: alterna clases (iec.css) y textos. El tiempo avanza con requestAnimationFrame solo
 * mientras haya algo pendiente (temporizadores, calentamiento, velocidades).
 *
 * Modos: libre (con variantes) · guiado (escenarios del frontmatter) · diagnóstico (falla oculta con
 * semilla ?semilla=, multímetro en el mando, bloqueo antes del óhmetro y evento `progreso:diagnostico`
 * en window con detail {simulador, acierto}, como SIM-01).
 */
import type { DeviceKind, Faults, Netlist, SimEvent } from '../../../../lib/ladder/types.ts';
import { PULSO_MS, fasesAguasArriba, puedeRearmar, rolesPotencia, settle, tiempoTexto } from '../../../../lib/ladder/engine.ts';
import type { OpcionesSim, VistaSim } from '../../../../lib/ladder/engine.ts';
import { AVISO_OHMETRO_CON_TENSION, probe } from '../../../../lib/ladder/probe.ts';
import { contactorRetenido, describirFalla, elegirFalla, fallaPolo, fasesPerdidas, NOMBRE_FALLA } from '../../../../lib/ladder/faults.ts';
import { parsearAccion } from '../../../../lib/ladder/escenarios.ts';
import type { Accion } from '../../../../lib/ladder/escenarios.ts';
import { aplicarAccionLinea, avanzarLinea, crearLinea, observarLinea, ocupada, RPM_SINCRONA, vistaLinea } from '../../../../lib/sims/arranque-secuencial/linea.ts';
import type { AccionLinea, EstadoRamal, Linea } from '../../../../lib/sims/arranque-secuencial/linea.ts';
import { coma, NOMBRE_NIVEL, textoAccion } from '../../datos.ts';
import type { EscenarioCliente, FallaCliente, ModoSim, NivelFalla, VarianteCliente } from '../../datos.ts';
import type { ConfigSecuencial } from './tipos.ts';

type Fase = 'L1' | 'L2' | 'L3';
const FASES: readonly Fase[] = ['L1', 'L2', 'L3'];
const EN_MARCHA = new Set(['marcha', 'adelante', 'atras', 'estrella', 'triangulo', 'dos-fases']);
const VACIO: ReadonlySet<string> = new Set();
const MAX_LOG = 300;

interface ElDibujo {
  el: Element;
  id: string;
  a: string;
  b: string;
}

interface DibPot {
  nodos: Map<string, Element[]>;
  polos: { el: Element; dev: string; fase: Fase }[];
  motor: Element[];
}

interface Dibujo {
  nodos: Map<string, Element[]>;
  els: ElDibujo[];
  cargas: { el: Element; id: string; a: string }[];
  pot: Record<string, DibPot>;
}

/** Datos para pintar una figura de potencia (-M1 o -M2). */
interface DatosPot {
  q: string;
  qCerrado: boolean;
  termico: string;
  red: Readonly<Record<Fase, boolean>>;
  arriba: Readonly<Record<Fase, boolean>>;
  polo: (dev: string, f: Fase) => boolean;
  motor: Readonly<Record<Fase, boolean>>;
  gira: boolean;
}

interface Guia {
  esc: EscenarioCliente;
  i: number;
  t0: number;
  ev: number;
  hechos: Set<string>;
  fin: boolean;
}

interface Diagnostico {
  falla: FallaCliente;
  semilla: string;
  mediciones: number;
  puntos: number;
  intentos: number;
  resuelto: boolean;
  candado: boolean;
  verificado: boolean;
}

/** Estado mecánico de un motor para la interfaz. */
interface Motor {
  etapa: string;
  vel: number;
  corriente: number;
  sobrecarga: boolean;
}

const $ = <T extends Element = HTMLElement>(raiz: ParentNode, sel: string): T | null => raiz.querySelector<T>(sel);
const $$ = <T extends Element = HTMLElement>(raiz: ParentNode, sel: string): T[] => Array.from(raiz.querySelectorAll<T>(sel));

function alternar(el: Element, cls: string, on: boolean): void {
  if (el.classList.contains(cls) !== on) el.classList.toggle(cls, on);
}

function texto(el: Element | null, t: string): void {
  if (el && el.textContent !== t) el.textContent = t;
}

function faseDePolo(id: string): Fase | null {
  const b = id.split(':')[1] ?? '';
  if (/^1\D/.test(b)) return 'L1';
  if (/^3\D/.test(b)) return 'L2';
  if (/^5\D/.test(b)) return 'L3';
  return null;
}

function etapaTexto(m: Motor): string {
  if (m.etapa === 'dos-fases') return 'en dos fases (zumbido)';
  if (EN_MARCHA.has(m.etapa)) return 'en marcha';
  return Math.abs(m.vel) > 0.02 ? 'parando por inercia' : 'detenido';
}

class SimSecuencial extends HTMLElement {
  private cfg!: ConfigSecuencial;
  private vi = 0;
  private v!: VarianteCliente;
  private n!: Netlist;
  private l!: Linea;
  private op: OpcionesSim = {};
  private modo: ModoSim = 'libre';
  private vista: 'corriente' | 'potencial' = 'potencial';
  private lenta = false;
  private retener = false;
  private reducido = false;
  private dibujos = new Map<number, Dibujo>();
  private raf = 0;
  private enTick = false;
  private tPrev = 0;
  private tAnim = 0;
  private angulo: Record<string, number> = {};
  private banda: Record<string, number> = {};
  private ultimoTexto = 0;
  private tControles = 0;
  private pulsos = new Map<string, number>();
  private ignorarClick = new Set<string>();
  private teclas = new Set<string>();
  private punteros = new Map<number, string>();
  private ultimoEvento: SimEvent | undefined;
  private firma = '';
  private estadoPrevio = '';
  private guia: Guia | null = null;
  private diag: Diagnostico | null = null;
  private iniciado = false;

  connectedCallback(): void {
    if (this.iniciado) return;
    const datos = $(this, 'script[data-sim-datos]');
    if (!datos?.textContent) return;
    try {
      this.cfg = JSON.parse(datos.textContent) as ConfigSecuencial;
    } catch {
      return;
    }
    this.iniciado = true;
    this.reducido = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.vista = ($<HTMLInputElement>(this, 'input[data-ctl="vista"]:checked')?.value as 'corriente' | 'potencial' | undefined) ?? 'potencial';
    for (const t of ['pointerdown', 'pointerup', 'pointercancel', 'lostpointercapture', 'keydown', 'keyup', 'click', 'change', 'focusout', 'contextmenu', 'submit']) {
      this.addEventListener(t, (e) => this.despachar(e));
    }
    this.activarVariante(0);
    this.dataset['listo'] = '';
    const cola = (this as unknown as { __cola?: Event[] }).__cola;
    if (cola?.length) for (const e of cola.splice(0)) this.despachar(e);
    if (new URL(location.href).searchParams.has('semilla') && this.cfg.modos.includes('diagnostico')) this.cambiarModo('diagnostico');
  }

  disconnectedCallback(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  /* ---------------------------------------------------------------- atajos */

  private get inp() {
    return this.l.ses.inputs;
  }

  private get f(): Faults {
    return this.l.ses.faults;
  }

  private get R() {
    return this.cfg.ramal;
  }

  /* ---------------------------------------------------------------- eventos del DOM */

  private despachar(e: Event): void {
    const t = e.target;
    if (!(t instanceof Element)) return;
    const ctl = t.closest<HTMLElement>('[data-ctl]');
    switch (e.type) {
      case 'pointerdown': {
        const pe = e as PointerEvent;
        if (ctl?.dataset['ctl'] === 'pulsador' && pe.button === 0) {
          const dev = ctl.dataset['dev'] ?? '';
          this.ignorarClick.add(dev);
          if (this.retener) return;
          try {
            ctl.setPointerCapture(pe.pointerId);
          } catch {
            /* evento repetido desde la cola: sin captura */
          }
          this.punteros.set(pe.pointerId, dev);
          this.presionar(dev);
          return;
        }
        const tp = t.closest<Element>('[data-tp]');
        if (tp && this.modo === 'diagnostico') this.puntaClic(tp.getAttribute('data-tp') ?? '');
        return;
      }
      case 'pointerup':
      case 'pointercancel':
      case 'lostpointercapture': {
        const dev = this.punteros.get((e as PointerEvent).pointerId);
        if (dev !== undefined) {
          this.punteros.delete((e as PointerEvent).pointerId);
          this.soltar(dev);
        }
        return;
      }
      case 'contextmenu':
        if (ctl?.dataset['ctl'] === 'pulsador') e.preventDefault();
        return;
      case 'keydown':
      case 'keyup': {
        const ke = e as KeyboardEvent;
        if (ctl?.dataset['ctl'] !== 'pulsador' || (ke.key !== ' ' && ke.key !== 'Enter')) return;
        e.preventDefault();
        const dev = ctl.dataset['dev'] ?? '';
        if (this.retener) {
          if (e.type === 'keyup') this.alternarRetenido(dev);
        } else if (e.type === 'keydown' && !ke.repeat && !this.teclas.has(dev)) {
          this.teclas.add(dev);
          this.presionar(dev);
        } else if (e.type === 'keyup' && this.teclas.delete(dev)) {
          this.soltar(dev);
        }
        return;
      }
      case 'focusout': {
        const dev = ctl?.dataset['ctl'] === 'pulsador' ? (ctl.dataset['dev'] ?? '') : '';
        if (dev && this.teclas.delete(dev)) this.soltar(dev);
        return;
      }
      case 'submit':
        e.preventDefault();
        this.diagnosticar();
        return;
      case 'change':
        this.cambio(t);
        return;
      case 'click': {
        const diag = t.closest<HTMLElement>('[data-diag]');
        if (ctl) this.clicControl(ctl);
        else if (diag) this.clicDiag(diag.dataset['diag'] ?? '');
        return;
      }
    }
  }

  private cambio(t: Element): void {
    const nombre = t.closest<HTMLElement>('[data-ctl]')?.dataset['ctl'] ?? '';
    const diag = t.closest<HTMLElement>('[data-diag]')?.dataset['diag'] ?? '';
    const marcado = t instanceof HTMLInputElement && t.checked;
    if (nombre === 'vista' && marcado) {
      this.vista = (t as HTMLInputElement).value === 'corriente' ? 'corriente' : 'potencial';
      this.firma = '';
      this.pintar();
    } else if (nombre === 'lenta' && t instanceof HTMLInputElement) {
      this.lenta = t.checked;
      this.registrar(t.checked ? 'Cámara lenta activada (el tiempo pasa 10 veces más despacio)' : 'Cámara lenta desactivada');
    } else if (nombre === 'retener' && t instanceof HTMLInputElement) {
      this.retener = t.checked;
      if (!t.checked) for (const dev of [...this.inp.pressed]) this.soltar(dev);
      this.pintarControles();
    } else if (nombre === 'rearme-auto' && t instanceof HTMLInputElement) {
      this.op = { ...this.op, rearmeAutomatico: t.checked };
      const { n, s, inputs, faults } = this.l.ses;
      this.l = { ...this.l, ses: { ...this.l.ses, op: this.op, s: settle(n, s, inputs, faults, this.op) } };
      this.registrar(t.checked ? 'Rearme automático de los térmicos activado: ¡peligro de rearranque!' : 'Rearme manual de los térmicos');
      this.refrescar();
    } else if (nombre === 'modo' && marcado) {
      this.cambiarModo((t as HTMLInputElement).value as ModoSim);
    } else if (nombre === 'variante' && t instanceof HTMLSelectElement) {
      this.activarVariante(Number(t.value) || 0);
    } else if (nombre === 'escenario' && t instanceof HTMLSelectElement) {
      this.iniciarGuia(Number(t.value) || 0);
    } else if (diag === 'objetivo') {
      this.llenarTiposDiag();
    } else if (diag === 'modo-medida') {
      texto($(this, '[data-diag="unidad"]'), $<HTMLInputElement>(this, 'input[data-diag="modo-medida"]:checked')?.value === 'ohmios' ? 'Ω' : 'V~');
    }
  }

  private clicControl(ctl: HTMLElement): void {
    const dev = ctl.dataset['dev'] ?? '';
    if (ctl.getAttribute('aria-disabled') === 'true') {
      if (ctl.dataset['ctl'] === 'rearmar') this.anunciar(puedeRearmar(this.n, this.l.ses.s, dev, this.f).motivo);
      else if (ctl.dataset['ctl'] === 'interruptor') this.anunciar(`-${dev} tiene candado y etiqueta: retíralos antes de cerrarlo.`);
      return;
    }
    switch (ctl.dataset['ctl']) {
      case 'pulsador':
        if (this.ignorarClick.delete(dev) && !this.retener) return;
        if (this.retener) this.alternarRetenido(dev);
        else this.pulso(dev);
        return;
      case 'enclavar': {
        const on = !this.inp.latched.has(dev);
        this.registrar(`-${dev} ${this.v.tipos[dev] === 'pulsador-emergencia' ? (on ? 'accionada (enclavada)' : 'desenclavada') : on ? 'accionado' : 'en reposo'}`);
        this.hacer({ tipo: 'enclavar', dev, on }, `enclavar:${dev}`);
        return;
      }
      case 'interruptor': {
        const cerrado = this.inp.breakersOn.has(dev);
        if (!cerrado && this.diag?.candado) {
          this.anunciar(`-${dev} tiene candado y etiqueta: retíralos antes de cerrarlo.`);
          return;
        }
        if (this.diag && !cerrado) this.diag.verificado = false;
        this.registrar(cerrado ? `-${dev} abierto (palanca en 0): sin tensión en -M1 ni en el mando` : `-${dev} cerrado (palanca en I)`);
        this.hacer({ tipo: cerrado ? 'abrir' : 'cerrar', dev }, cerrado ? `abrir:${dev}` : `cerrar:${dev}`);
        this.pintarLoto();
        return;
      }
      case 'q2':
        this.registrar(this.l.q2 ? `-${this.R.interruptor} abierto: el ramal de -${this.R.motor} queda sin tensión` : `-${this.R.interruptor} cerrado`);
        this.hacer({ tipo: 'q2', cerrado: !this.l.q2 }, 'q2');
        return;
      case 'rearmar':
      case 'reponer': {
        const r = puedeRearmar(this.n, this.l.ses.s, dev, this.f);
        if (!r.ok) this.anunciar(r.motivo);
        else this.hacer({ tipo: 'rearmar', dev }, `rearmar:${dev}`);
        return;
      }
      case 'sobrecarga': {
        const m2 = ctl.dataset['motor'] === this.R.motor;
        const on = m2 ? !this.l.sobrecargaM2 : !this.inp.overloadCondition;
        const m = m2 ? this.R.motor : 'M1';
        this.registrar(on ? `Sobrecarga mecánica aplicada a -${m}` : `Sobrecarga mecánica de -${m} retirada`);
        this.hacer(m2 ? { tipo: 'sobrecarga-m2', on } : { tipo: 'sobrecarga', on }, m2 ? 'sobrecarga-m2' : 'sobrecarga');
        return;
      }
      case 'red': {
        const on = !this.inp.supplyOn;
        this.registrar(on ? 'Retorno de la red' : 'Corte de red: falta la energía');
        this.hacer({ tipo: 'red', on }, 'red');
        return;
      }
      case 'fase': {
        const fase = (ctl.dataset['fase'] ?? 'L1') as Fase;
        const perdida = !this.inp.lostPhases.has(fase);
        this.registrar(perdida ? `Pérdida de la fase ${fase} aguas arriba` : `Fase ${fase} restablecida`);
        this.hacer({ tipo: 'fase', fase, perdida }, 'fase');
        return;
      }
      case 'reiniciar':
        this.reiniciar(true);
        return;
      case 'limpiar-log':
        $(this, '[data-sim-log]')?.replaceChildren();
        return;
      case 'reiniciar-guia':
        if (this.guia) this.iniciarGuia(this.cfg.escenarios.indexOf(this.guia.esc));
        return;
    }
  }

  /* ---------------------------------------------------------------- variantes y modos */

  private activarVariante(i: number): void {
    const v = this.cfg.variantes[i] ?? this.cfg.variantes[0];
    if (!v) return;
    this.vi = this.cfg.variantes.indexOf(v);
    this.v = v;
    for (const el of $$(this, '[data-variante]')) el.hidden = Number(el.dataset['variante']) !== this.vi;
    const sel = $<HTMLSelectElement>(this, 'select[data-ctl="variante"]');
    if (sel && sel.value !== String(this.vi)) sel.value = String(this.vi);
    this.reiniciar(false);
    if (this.dataset['listo'] !== undefined && this.cfg.variantes.length > 1) this.registrar(`Circuito: ${v.titulo}`);
  }

  private dibujoActual(): Dibujo {
    let d = this.dibujos.get(this.vi);
    if (d) return d;
    const raices = $$(this, `[data-variante="${this.vi}"][data-dibujos]`);
    d = { nodos: new Map(), els: [], cargas: [], pot: {} };
    const push = (m: Map<string, Element[]>, k: string, el: Element) => m.set(k, [...(m.get(k) ?? []), el]);
    for (const svg of raices.flatMap((r) => $$<Element>(r, '[data-lienzo="mando"] svg'))) {
      for (const el of $$<Element>(svg, '[data-node]')) if (!el.hasAttribute('data-tp')) push(d.nodos, el.getAttribute('data-node') ?? '', el);
      for (const el of $$<Element>(svg, '[data-el]')) {
        if (el.classList.contains('iec-hilo')) continue;
        d.els.push({ el, id: el.getAttribute('data-el') ?? '', a: el.getAttribute('data-a') ?? '', b: el.getAttribute('data-b') ?? '' });
      }
      for (const el of $$<Element>(svg, '[data-load]')) d.cargas.push({ el, id: el.getAttribute('data-load') ?? '', a: el.getAttribute('data-a') ?? '' });
    }
    for (const sec of raices.flatMap((r) => $$<HTMLElement>(r, '[data-lienzo="potencia"]'))) {
      const p: DibPot = { nodos: new Map(), polos: [], motor: [] };
      for (const el of $$<Element>(sec, '[data-node]')) push(p.nodos, el.getAttribute('data-node') ?? '', el);
      for (const el of $$<Element>(sec, '[data-el]')) {
        const id = el.getAttribute('data-el') ?? '';
        const fa = faseDePolo(id);
        if (fa) p.polos.push({ el, dev: id.split(':')[0] ?? '', fase: fa });
      }
      p.motor = $$<Element>(sec, '[data-load]');
      d.pot[sec.dataset['motor'] ?? 'M1'] = p;
    }
    this.dibujos.set(this.vi, d);
    return d;
  }

  private cambiarModo(m: ModoSim): void {
    if (!this.cfg.modos.includes(m)) return;
    this.modo = m;
    this.dataset['modo'] = m;
    const radio = $<HTMLInputElement>(this, `input[data-ctl="modo"][value="${m}"]`);
    if (radio && !radio.checked) radio.checked = true;
    const sel = $<HTMLSelectElement>(this, 'select[data-ctl="variante"]');
    if (sel) {
      sel.disabled = m !== 'libre';
      const nota = $(this, '[data-nota-variante]');
      if (nota) nota.hidden = m === 'libre';
    }
    for (const el of $$(this, '[data-panel-modo]')) el.hidden = el.dataset['panelModo'] !== m;
    this.guia = null;
    this.diag = null;
    if (m !== 'libre' && this.vi !== 0) this.activarVariante(0);
    if (m === 'guiado') this.iniciarGuia(Number($<HTMLSelectElement>(this, 'select[data-ctl="escenario"]')?.value ?? 0) || 0);
    else if (m === 'diagnostico') this.nuevaFalla(true);
    else this.reiniciar(true);
    this.registrar(m === 'libre' ? 'Modo libre' : m === 'guiado' ? 'Modo guiado' : 'Modo diagnóstico: hay una falla oculta');
  }

  /* ---------------------------------------------------------------- estado de la simulación */

  private reiniciar(registrar: boolean): void {
    const cab = this.diag?.falla.cableado;
    this.n = cab !== undefined ? (this.cfg.cableados[cab]?.netlist ?? this.v.netlist) : this.v.netlist;
    const f: Faults = this.diag && cab === undefined ? { [this.diag.falla.objetivo]: this.diag.falla.tipo } : {};
    this.l = crearLinea(this.n, f, this.op, this.cfg.ramal);
    this.pulsos.clear();
    this.teclas.clear();
    this.punteros.clear();
    this.ultimoEvento = this.l.ses.s.events[this.l.ses.s.events.length - 1];
    this.firma = '';
    this.estadoPrevio = '';
    if (registrar) this.registrar(`Reinicio: todo en reposo, red presente, -Q1 y -${this.R.interruptor} cerrados`);
    this.refrescar();
  }

  /** Aplica una acción del usuario o del modo guiado y repinta. */
  private hacer(a: AccionLinea, clave: string): void {
    const r = aplicarAccionLinea(this.l, a, this.cfg.fallas);
    this.l = r.linea;
    this.guia?.hechos.add(clave);
    this.refrescar();
    this.revisarGuia();
    if (r.error) this.anunciar(r.error);
  }

  private refrescar(): void {
    this.pintar();
    this.pintarControles();
    this.arrancar();
  }

  private presionar(dev: string): void {
    if (this.inp.pressed.has(dev)) return;
    this.registrar(`-${dev} pulsado`);
    this.hacer({ tipo: 'pulsar', dev }, `pulsar:${dev}`);
  }

  private soltar(dev: string): void {
    if (!this.inp.pressed.has(dev)) return;
    this.pulsos.delete(dev);
    this.registrar(`-${dev} soltado`);
    this.guia?.hechos.add(`pulso:${dev}`);
    this.hacer({ tipo: 'soltar', dev }, `soltar:${dev}`);
  }

  private alternarRetenido(dev: string): void {
    if (this.inp.pressed.has(dev)) this.soltar(dev);
    else this.presionar(dev);
  }

  /** Clic sin puntero (lector de pantalla, teclado virtual): pulsación de 300 ms de tiempo simulado. */
  private pulso(dev: string): void {
    if (this.inp.pressed.has(dev)) return;
    this.pulsos.set(dev, this.l.ses.s.t + PULSO_MS);
    this.presionar(dev);
  }

  /* ---------------------------------------------------------------- tiempo */

  private ocupado(): boolean {
    if (this.pulsos.size) return true;
    const p = this.guia && !this.guia.fin ? this.guia.esc.pasos[this.guia.i] : undefined;
    if (p && /^esperar/i.test(p.accion.trim())) return true;
    return ocupada(this.l);
  }

  private arrancar(): void {
    if (this.raf || this.enTick || !this.ocupado()) return;
    this.tPrev = performance.now();
    this.raf = requestAnimationFrame((t) => this.tick(t));
  }

  /** Próximo instante (ms de simulación) en que hay que detenerse: fin de un pulso o de una espera guiada. */
  private parada(): number | null {
    let p = Infinity;
    for (const t of this.pulsos.values()) p = Math.min(p, t);
    const paso = this.guia && !this.guia.fin ? this.guia.esc.pasos[this.guia.i] : undefined;
    if (paso && this.guia) {
      const a = parsearAccion(paso.accion);
      if (!('error' in a) && a.tipo === 'esperar') p = Math.min(p, this.guia.t0 + a.ms);
    }
    return p === Infinity ? null : p;
  }

  private tick(ahora: number): void {
    this.raf = 0;
    this.enTick = true;
    let dt = Math.min(Math.max(0, ahora - this.tPrev), 250) * (this.lenta ? 0.1 : 1);
    this.tPrev = ahora;
    for (let vueltas = 0; dt > 1e-6 && vueltas < 50; vueltas++) {
      const lim = this.parada();
      const t = this.l.ses.s.t;
      const h = lim !== null && lim - t < dt ? Math.max(0, lim - t) : dt;
      this.l = avanzarLinea(this.l, h);
      dt -= h;
      for (const [dev, fin] of this.pulsos) {
        if (this.l.ses.s.t >= fin - 1e-6) this.soltar(dev);
      }
      this.revisarGuia();
    }
    this.enTick = false;
    this.pintar();
    if (this.ocupado()) this.raf = requestAnimationFrame((x) => this.tick(x));
    else this.pintarControles();
  }

  /* ---------------------------------------------------------------- pintar */

  private motores(vw: VistaSim, m2: EstadoRamal): Record<string, Motor> {
    const p = vw.potencia;
    return {
      M1: { etapa: p?.etapa ?? 'parado', vel: p?.velocidad ?? 0, corriente: Math.max(0, p?.corriente ?? 0), sobrecarga: this.inp.overloadCondition },
      [this.R.motor]: { etapa: m2.pot.etapa, vel: m2.vel, corriente: m2.corriente, sobrecarga: this.l.sobrecargaM2 },
    };
  }

  private pintar(): void {
    const { vw, m2 } = vistaLinea(this.l);
    this.volcarEventos();
    const i = this.inp;
    const firma = [
      this.vista, this.modo, [...vw.liveNodes].join(), [...vw.currentNodes].join(), [...vw.actuated].join(), [...vw.energized].join(),
      [...vw.conducen].join(), [...vw.disparados].join(), [...vw.fundidos].join(), vw.potencia?.etapa ?? '', m2.pot.etapa, String(i.supplyOn),
      [...i.lostPhases].join(), [...i.breakersOn].join(), [...i.pressed].join(), [...i.latched].join(), String(this.l.q2),
      String(i.overloadCondition), String(this.l.sobrecargaM2), JSON.stringify(this.l.ses.s.coils), JSON.stringify(this.l.ses.s.timers),
      String(m2.vel > 0.3 && (vw.potencia?.velocidad ?? 0) < 0.3), String(Math.abs(m2.vel) > 0.02), String(Math.abs(vw.potencia?.velocidad ?? 0) > 0.02),
    ].join('|');
    const ahora = performance.now();
    const ms = this.motores(vw, m2);
    if (firma !== this.firma) {
      this.firma = firma;
      this.pintarMando(vw);
      this.pintarPotencias(vw, m2);
      this.pintarEstado(vw, m2, ms);
      this.pintarTabla(vw, ms);
      this.pintarControles(vw);
      this.tControles = ahora;
    } else if (ahora - this.tControles > 200) {
      this.tControles = ahora;
      this.pintarControles(vw);
      this.pintarTabla(vw, ms);
    }
    this.pintarMotores(vw, ms);
  }

  private pintarMando(vw: VistaSim): void {
    const d = this.dibujoActual();
    const fisico = this.modo === 'diagnostico';
    const corriente: ReadonlySet<string> = fisico ? VACIO : vw.currentNodes;
    const vivos: ReadonlySet<string> = fisico ? VACIO : this.vista === 'potencial' ? vw.liveNodes : vw.currentNodes;
    for (const [nodo, els] of d.nodos) {
      const c = corriente.has(nodo);
      for (const el of els) {
        alternar(el, 'is-current', c);
        alternar(el, 'is-live', !c && vivos.has(nodo));
      }
    }
    for (const e of d.els) {
      const dev = e.id.split(':')[0] ?? e.id;
      const conduce = vw.conducen.has(e.id);
      alternar(e.el, 'is-actuated', vw.actuated.has(e.id) || (this.v.tipos[dev] === 'interruptor' && !e.id.includes(':') && conduce));
      const va = vivos.has(e.a);
      const vb = vivos.has(e.b);
      const pasa = va && vb && conduce;
      const cur = pasa && corriente.has(e.a) && corriente.has(e.b);
      alternar(e.el, 'is-current', cur);
      alternar(e.el, 'is-live', pasa && !cur);
      alternar(e.el, 'is-live-a', !pasa && va);
      alternar(e.el, 'is-live-b', !pasa && vb);
      const fundido = vw.fundidos.has(e.id) || vw.fundidos.has(dev);
      alternar(e.el, 'has-fault', !fisico && fundido);
    }
    for (const c of d.cargas) {
      const on = vw.energized.has(c.id);
      alternar(c.el, 'is-on', on);
      alternar(c.el, 'is-current', on && corriente.has(c.a));
      alternar(c.el, 'is-live-a', !on && vivos.has(c.a));
    }
  }

  private pintarPotencias(vw: VistaSim, m2: EstadoRamal): void {
    const d = this.dibujoActual();
    const { s, inputs } = this.l.ses;
    const perdidas = fasesPerdidas(inputs, this.f);
    const redOk = inputs.supplyOn && !s.blown.has('red');
    const red = { L1: redOk && !perdidas.has('L1'), L2: redOk && !perdidas.has('L2'), L3: redOk && !perdidas.has('L3') };
    const pot = vw.potencia;
    const p1 = d.pot['M1'];
    if (pot && p1) {
      const roles = rolesPotencia(this.n);
      const q = roles.interruptor ?? 'Q1';
      this.pintarFigura(p1, {
        q,
        qCerrado: inputs.breakersOn.has(q) && !vw.disparados.has(q),
        termico: roles.termico ?? 'F2',
        red,
        arriba: fasesAguasArriba(this.n, s, inputs, this.f, this.op),
        polo: (dev, fase) => (s.coils[dev] === true || contactorRetenido(this.f, dev)) && fallaPolo(this.f, dev, fase) !== 'contacto-abierto',
        motor: pot.fasesMotor,
        gira: EN_MARCHA.has(pot.etapa),
      });
    }
    const p2 = d.pot[this.R.motor];
    if (p2) {
      this.pintarFigura(p2, {
        q: this.R.interruptor,
        qCerrado: this.l.q2,
        termico: this.R.termico,
        red: m2.red,
        arriba: m2.tras,
        polo: (_dev, fase) => m2.polos[fase],
        motor: m2.pot.fasesMotor,
        gira: EN_MARCHA.has(m2.pot.etapa),
      });
    }
  }

  private pintarFigura(dp: DibPot, x: DatosPot): void {
    const fisico = this.modo === 'diagnostico';
    const potencial = this.vista === 'potencial';
    const conCorriente = x.gira && !fisico;
    for (const [id, els] of dp.nodos) {
      let vivo: boolean;
      let fa: Fase;
      const m = /^pot:(L[123])(?::.+)?$/.exec(id);
      if (m) {
        fa = m[1] as Fase;
        vivo = id.includes(':', 4) ? x.arriba[fa] : x.red[fa];
      } else {
        const t = /^pot:(?:T([123])|([UVW])1)$/.exec(id);
        if (!t) continue;
        fa = FASES[t[1] ? Number(t[1]) - 1 : 'UVW'.indexOf(t[2] ?? 'U')] ?? 'L1';
        vivo = x.motor[fa];
      }
      const cur = vivo && conCorriente && x.motor[fa];
      for (const el of els) {
        alternar(el, 'is-current', !fisico && cur);
        alternar(el, 'is-live', !fisico && vivo && !cur && potencial);
      }
    }
    for (const p of dp.polos) {
      let antes: boolean;
      let cerrado: boolean;
      if (p.dev === x.q) {
        antes = x.red[p.fase];
        cerrado = x.qCerrado;
      } else if (p.dev === x.termico) {
        antes = x.motor[p.fase];
        cerrado = true;
      } else {
        antes = x.arriba[p.fase];
        cerrado = x.polo(p.dev, p.fase);
      }
      const despues = cerrado && antes;
      alternar(p.el, 'is-actuated', cerrado && p.dev !== x.termico);
      alternar(p.el, 'is-current', !fisico && despues && conCorriente);
      alternar(p.el, 'is-live', !fisico && despues && !conCorriente && potencial);
      alternar(p.el, 'is-live-a', !fisico && !despues && antes && potencial);
    }
    for (const el of dp.motor) {
      alternar(el, 'is-on', x.gira);
      alternar(el, 'is-current', x.gira && !fisico);
    }
  }

  private pintarMotores(vw: VistaSim, ms: Record<string, Motor>): void {
    const ahora = performance.now();
    const dt = Math.min(100, ahora - (this.tAnim || ahora));
    this.tAnim = ahora;
    const linea = $(this, '[data-linea]');
    for (const [m, x] of Object.entries(ms)) {
      const caja = $(this, `.sim-motor[data-motor="${m}"]`);
      const gira = Math.abs(x.vel) > 0.02;
      if (!this.reducido && dt > 0) {
        this.angulo[m] = ((this.angulo[m] ?? 0) + x.vel * 0.9 * dt) % 360;
        this.banda[m] = ((this.banda[m] ?? 0) - x.vel * 0.05 * dt) % 150;
      }
      if (caja) {
        const aspas = $<SVGGElement>(caja, '[data-aspas]');
        if (aspas && !this.reducido) aspas.style.transform = `rotate(${(this.angulo[m] ?? 0).toFixed(1)}deg)`;
        caja.dataset['giro'] = gira ? 'horario' : 'parado';
        caja.dataset['etapa'] = x.etapa;
      }
      const cinta = linea ? $(linea, `[data-cinta="${m}"]`) : null;
      if (cinta) {
        alternar(cinta, 'is-marcha', gira && x.etapa !== 'dos-fases');
        alternar(cinta, 'is-falla', x.etapa === 'dos-fases');
        const banda = $<SVGPathElement>(cinta, '[data-banda]');
        if (banda && !this.reducido) banda.style.strokeDashoffset = (this.banda[m] ?? 0).toFixed(1);
      }
    }
    if (linea) {
      const v1 = ms['M1']?.vel ?? 0;
      const v2 = ms[this.R.motor]?.vel ?? 0;
      linea.dataset['m1'] = Math.abs(v1) > 0.02 ? 'marcha' : 'parado';
      linea.dataset['m2'] = Math.abs(v2) > 0.02 ? 'marcha' : 'parado';
      linea.dataset['derrame'] = String(v2 > 0.3 && v1 < 0.3);
    }
    if (ahora - this.ultimoTexto < 100 && this.ultimoTexto) return;
    this.ultimoTexto = ahora;
    texto($(this, '[data-sim-reloj]'), `t = ${tiempoTexto(this.l.ses.s.t)}`);
    for (const [m, x] of Object.entries(ms)) {
      const caja = $(this, `.sim-motor[data-motor="${m}"]`);
      if (!caja) continue;
      texto($(caja, '[data-motor-estado]'), `-${m} ${etapaTexto(x)}`);
      texto($(caja, '[data-motor-rpm]'), `${Math.round(Math.abs(x.vel) * RPM_SINCRONA)} r/min`);
      texto($(caja, '[data-motor-i]'), `I ≈ ${coma(x.corriente, 1)} × In`);
      $(caja, '[data-barra-i]')?.style.setProperty('--v', String(Math.min(1, x.corriente / 8)));
    }
    const s = this.l.ses.s;
    for (const el of $$(this, '[data-calor]')) {
      const dev = el.dataset['calor'] ?? '';
      const o = s.overloads[dev];
      const forzado = vw.forzados.has(dev);
      const calor = o?.tripped || forzado ? 1 : (o?.heat ?? 0);
      $(el, '[data-barra]')?.style.setProperty('--v', String(calor));
      const r = o?.tripped ? puedeRearmar(this.n, s, dev, this.f) : null;
      const t = forzado ? 'disparado' : o?.tripped ? (r?.ok ? 'disparado: ya se puede rearmar' : `disparado, enfriando (${coma((r?.faltaMs ?? 0) / 1000, 1)} s)`) : calor > 0.005 ? `calentando ${Math.round(calor * 100)} %` : 'frío';
      texto($(el, '[data-valor]'), t);
      el.dataset['nivel'] = o?.tripped || forzado ? 'disparado' : calor > 0.005 ? 'calentando' : 'normal';
    }
  }

  private pintarEstado(vw: VistaSim, m2: EstadoRamal, ms: Record<string, Motor>): void {
    const partes: string[] = [];
    let tono: 'parado' | 'marcha' | 'falla' | 'aviso' = 'parado';
    const sube = (t: typeof tono) => {
      const orden = { parado: 0, marcha: 1, aviso: 2, falla: 3 };
      if (orden[t] > orden[tono]) tono = t;
    };
    const s = this.l.ses.s;
    if (vw.corto) {
      partes.push(`Cortocircuito: ${vw.corto.causa.replace(/\.$/, '')}; -${vw.corto.protector} ${vw.fundidos.has(vw.corto.protector) ? 'fundido' : 'disparado'}`);
      sube('falla');
    }
    const parados: string[] = [];
    for (const [m, x] of Object.entries(ms)) {
      if (x.etapa === 'dos-fases') {
        partes.push(`-${m} en dos fases: zumbido y corriente alta`);
        sube('falla');
      } else if (EN_MARCHA.has(x.etapa)) {
        partes.push(x.sobrecarga ? `Sobrecarga: -${m} gira con corriente alta y su relé térmico se calienta` : `-${m} en marcha`);
        sube(x.sobrecarga ? 'aviso' : 'marcha');
      } else if (Math.abs(x.vel) > 0.02) partes.push(`-${m} sin tensión, parando por inercia`);
      else parados.push(`-${m}`);
    }
    if (parados.length) partes.push(parados.length === 2 ? `Motores ${parados.join(' y ')} detenidos` : `${parados[0]} detenido`);
    const k2 = s.coils[this.R.contactor] === true;
    if (k2 && !this.l.q2) {
      partes.push(`-${this.R.contactor} cerrado, pero -${this.R.interruptor} abierto: -${this.R.motor} no tiene tensión`);
      sube('aviso');
    }
    const v1 = ms['M1']?.vel ?? 0;
    if (m2.vel > 0.3 && v1 < 0.3) {
      partes.push(`¡Atención! -${this.R.motor} echa material sobre la cinta de descarga detenida`);
      sube('falla');
    }
    const diag = this.modo === 'diagnostico';
    for (const t of vw.disparados) {
      if (s.overloads[t]) partes.push(diag && vw.forzados.has(t) ? `-${t} disparado` : `-${t} disparado: falla por sobrecarga`);
      else partes.push(`-${t} disparado`);
      sube('falla');
    }
    for (const [dev, tm] of Object.entries(s.timers)) {
      if (s.coils[dev] && tm.since !== null && !tm.done) {
        const d = this.n.devices[dev];
        partes.push(`-${dev}${d?.label ? ` «${d.label}»` : ''} contando`);
      }
    }
    if (!vw.fuente) {
      const m: string[] = [];
      if (!this.inp.supplyOn) m.push('corte de red');
      const q = this.v.interruptor ?? 'Q1';
      if (!this.inp.breakersOn.has(q)) m.push(`-${q} abierto`);
      if (this.inp.lostPhases.has('L1')) m.push('falta L1, la fase del mando');
      for (const fu of vw.fundidos) if (!(diag && vw.forzados.has(fu))) m.push(`-${fu} fundido`);
      partes.push(`Sin tensión en el mando${m.length ? ` (${m.join(', ')})` : ''}`);
    }
    const lamparas = this.n.loads.filter((l) => l.kind === 'lamp' && vw.energized.has(l.id));
    partes.push(
      lamparas.length
        ? `Encendida${lamparas.length > 1 ? 's' : ''}: ${lamparas.map((l) => `-${l.dev}${this.n.devices[l.dev]?.label ? ` «${this.n.devices[l.dev]?.label}»` : ''}`).join(', ')}`
        : 'Lámparas apagadas',
    );
    const t = `${partes.join('. ')}.`;
    if (t !== this.estadoPrevio) {
      this.estadoPrevio = t;
      texto($(this, '[data-sim-estado-texto]'), t);
    }
    this.dataset['estado'] = tono;
  }

  private anunciar(t: string): void {
    this.registrar(t);
    const el = $(this, '[data-sim-estado-texto]');
    if (!el) return;
    el.textContent = t;
    this.estadoPrevio = '';
    window.setTimeout(() => {
      this.firma = '';
      this.pintar();
    }, 4000);
  }

  private textoDispositivo(tag: string, k: DeviceKind, vw: VistaSim): string | null {
    const { s, inputs } = this.l.ses;
    switch (k) {
      case 'pulsador':
        return inputs.pressed.has(tag) ? 'pulsado' : 'en reposo';
      case 'pulsador-emergencia':
        return inputs.latched.has(tag) ? 'enclavada (paro de emergencia)' : 'desenclavada';
      case 'contactor':
      case 'rele':
      case 'temporizador-on':
      case 'temporizador-off': {
        const on = s.coils[tag] === true;
        const tm = s.timers[tag];
        const p = this.n.devices[tag]?.presetMs ?? 5000;
        const extra = tm && on && tm.since !== null && !tm.done ? `, contando (faltan ${coma(Math.max(0, tm.since + p - s.t) / 1000, 1)} s)` : tm?.done ? ', tiempo cumplido' : '';
        return `${on ? 'energizado' : 'desenergizado'}${k.startsWith('temporizador') ? extra : ''}`;
      }
      case 'lampara':
        return this.n.loads.some((l) => l.dev === tag && vw.energized.has(l.id)) ? 'encendida' : 'apagada';
      case 'rele-termico': {
        const o = s.overloads[tag];
        if (vw.disparados.has(tag)) return 'disparado';
        return o && o.heat > 0.005 ? `normal (calor ${Math.round(o.heat * 100)} %)` : 'normal';
      }
      case 'interruptor':
      case 'guardamotor':
        return vw.disparados.has(tag) ? 'disparado' : inputs.breakersOn.has(tag) ? 'cerrado' : `abierto${this.diag?.candado && tag === 'Q1' ? ', con candado' : ''}`;
      case 'fusible':
        if (this.modo === 'diagnostico' && vw.forzados.has(tag)) return 'sin indicación visible';
        return vw.fundidos.has(tag) ? 'fundido' : 'sano';
      default:
        return null;
    }
  }

  private pintarTabla(vw: VistaSim, ms: Record<string, Motor>): void {
    const cuerpo = $(this, '[data-sim-tabla]');
    if (!cuerpo) return;
    const i = this.inp;
    const filas: [string, string][] = [['Red', i.supplyOn ? (i.lostPhases.size ? `presente, sin ${[...i.lostPhases].join(', ')}` : 'presente') : 'cortada']];
    const motor = (m: string): [string, string] => {
      const x = ms[m];
      return [`-${m} (motor)`, x ? `${etapaTexto(x)}, ${Math.round(Math.abs(x.vel) * RPM_SINCRONA)} r/min` : '—'];
    };
    for (const [tag, k] of Object.entries(this.v.tipos)) {
      if (k === 'motor') {
        filas.push(motor(tag));
        continue;
      }
      const t = this.textoDispositivo(tag, k, vw);
      if (t === null) continue;
      const d = this.n.devices[tag];
      filas.push([`-${tag}${d?.label ? ` «${d.label}»` : ''}`, t]);
      if (tag === 'Q1') filas.push([`-${this.R.interruptor}`, this.l.q2 ? 'cerrado' : 'abierto']);
    }
    filas.push(motor(this.R.motor));
    const actuales = $$<HTMLTableRowElement>(cuerpo, 'tr');
    filas.forEach(([a, b], k) => {
      let tr = actuales[k];
      if (!tr) {
        tr = document.createElement('tr');
        const th = document.createElement('th');
        th.scope = 'row';
        tr.append(th, document.createElement('td'));
        cuerpo.append(tr);
      }
      texto(tr.cells[0] ?? null, a);
      texto(tr.cells[1] ?? null, b);
    });
    for (const tr of actuales.slice(filas.length)) tr.remove();
  }

  private pintarControles(v?: VistaSim): void {
    const vw = v ?? vistaLinea(this.l).vw;
    const i = this.inp;
    const raiz = $(this, `[data-variante="${this.vi}"][data-controles]`) ?? this;
    for (const b of $$(raiz, '[data-ctl="pulsador"]')) {
      const on = i.pressed.has(b.dataset['dev'] ?? '');
      alternar(b, 'is-pulsado', on);
      if (this.retener) b.setAttribute('aria-pressed', String(on));
      else b.removeAttribute('aria-pressed');
    }
    for (const b of $$(raiz, '[data-ctl="enclavar"]')) {
      const on = i.latched.has(b.dataset['dev'] ?? '');
      b.setAttribute('aria-pressed', String(on));
      texto($(b, '[data-pos]'), this.v.tipos[b.dataset['dev'] ?? ''] === 'selector' ? (on ? 'I' : '0') : on ? 'ON' : 'OFF');
    }
    for (const b of $$(raiz, '[data-ctl="interruptor"]')) {
      const dev = b.dataset['dev'] ?? '';
      const cerrado = i.breakersOn.has(dev);
      b.setAttribute('aria-pressed', String(cerrado));
      texto($(b, '[data-pos]'), cerrado ? 'I' : '0');
      b.setAttribute('aria-disabled', String(!cerrado && !!this.diag?.candado));
    }
    for (const b of $$(raiz, '[data-ctl="q2"]')) {
      b.setAttribute('aria-pressed', String(this.l.q2));
      texto($(b, '[data-pos]'), this.l.q2 ? 'I' : '0');
    }
    for (const b of $$(raiz, '[data-ctl="rearmar"]')) {
      const dev = b.dataset['dev'] ?? '';
      if (this.v.tipos[dev] === 'interruptor') b.hidden = !vw.disparados.has(dev);
      else b.setAttribute('aria-disabled', String(!puedeRearmar(this.n, this.l.ses.s, dev, this.f).ok));
    }
    for (const b of $$(raiz, '[data-ctl="reponer"]')) {
      const dev = b.dataset['dev'] ?? '';
      b.hidden = !vw.fundidos.has(dev) || (this.modo === 'diagnostico' && vw.forzados.has(dev));
    }
    for (const b of $$(this, '[data-ctl="sobrecarga"]')) {
      b.setAttribute('aria-pressed', String(b.dataset['motor'] === this.R.motor ? this.l.sobrecargaM2 : i.overloadCondition));
    }
    $(this, '[data-ctl="red"]')?.setAttribute('aria-pressed', String(!i.supplyOn));
    for (const b of $$(this, '[data-ctl="fase"]')) b.setAttribute('aria-pressed', String(i.lostPhases.has((b.dataset['fase'] ?? 'L1') as Fase)));
  }

  /* ---------------------------------------------------------------- registro */

  private registrar(t: string): void {
    const log = $(this, '[data-sim-log]');
    if (!log || !this.l) return;
    this.linea(log, tiempoTexto(this.l.ses.s.t), ` ${t}`);
  }

  private linea(log: Element, t: string, txt: string, tipo?: string): void {
    const li = document.createElement('li');
    if (tipo) li.dataset['tipo'] = tipo;
    const tt = document.createElement('span');
    tt.className = 'sim-log-t';
    tt.textContent = t;
    li.append(tt, txt);
    log.append(li);
    while (log.childElementCount > MAX_LOG) log.firstElementChild?.remove();
    const caja = log.parentElement;
    if (caja) caja.scrollTop = caja.scrollHeight;
  }

  private volcarEventos(): void {
    const evs = this.l.ses.s.events;
    const i = this.ultimoEvento ? evs.lastIndexOf(this.ultimoEvento) : -1;
    const nuevos = evs.slice(i + 1);
    if (!nuevos.length) return;
    this.ultimoEvento = evs[evs.length - 1];
    const log = $(this, '[data-sim-log]');
    if (!log) return;
    for (const e of nuevos) {
      if (this.modo === 'diagnostico' && /falla inyectada/.test(e.texto)) continue;
      this.linea(log, tiempoTexto(e.t), ` → ${e.texto}`, e.tipo);
    }
  }

  /* ---------------------------------------------------------------- modo guiado */

  private iniciarGuia(i: number): void {
    const esc = this.cfg.escenarios[i] ?? this.cfg.escenarios[0];
    const lista = $(this, '[data-guia-pasos]');
    if (!esc || !lista) return;
    this.guia = null;
    this.reiniciar(false);
    this.guia = { esc, i: 0, t0: this.l.ses.s.t, ev: this.l.ses.s.events.length, hechos: new Set(), fin: false };
    lista.replaceChildren(
      ...esc.pasos.map((p, k) => {
        const li = document.createElement('li');
        li.dataset['paso'] = String(k);
        const marca = document.createElement('span');
        marca.className = 'sim-paso-marca';
        marca.setAttribute('aria-hidden', 'true');
        const t = document.createElement('span');
        t.textContent = p.texto ? `${textoAccion(p.accion)} ${p.texto}` : textoAccion(p.accion);
        const estado = document.createElement('span');
        estado.className = 'visually-hidden';
        estado.dataset['pasoEstado'] = '';
        li.append(marca, t, estado);
        return li;
      }),
    );
    this.registrar(`Escenario: ${esc.titulo}`);
    this.empezarPaso();
  }

  private empezarPaso(): void {
    const g = this.guia;
    if (!g) return;
    g.t0 = this.l.ses.s.t;
    g.ev = this.l.ses.s.events.length;
    g.hechos.clear();
    const p = g.esc.pasos[g.i];
    if (p) {
      const a = parsearAccion(p.accion);
      if (!('error' in a) && (a.tipo === 'falla' || a.tipo === 'reparar' || a.tipo === 'observar')) {
        if (a.tipo !== 'observar') {
          const r = aplicarAccionLinea(this.l, a, this.cfg.fallas);
          this.l = r.linea;
          this.registrar(r.error ?? textoAccion(p.accion));
        }
        g.hechos.add('auto');
      }
    }
    this.pintarGuia('');
    this.pintar();
    this.pintarControles();
    this.revisarGuia();
    this.arrancar();
  }

  private accionHecha(a: Accion, g: Guia): boolean {
    const i = this.inp;
    switch (a.tipo) {
      case 'pulsar':
        return i.pressed.has(a.dev) || i.latched.has(a.dev);
      case 'soltar':
        return !i.pressed.has(a.dev);
      case 'pulso':
        return g.hechos.has(`pulso:${a.dev}`);
      case 'esperar':
        return this.l.ses.s.t - g.t0 >= a.ms - 0.5;
      case 'rearmar':
        return g.hechos.has(`rearmar:${a.dev}`);
      case 'abrir':
        return !i.breakersOn.has(a.dev);
      case 'cerrar':
        return i.breakersOn.has(a.dev);
      case 'red':
        return i.supplyOn === a.on;
      case 'fase':
        return i.lostPhases.has(a.fase) === a.perdida;
      case 'sobrecarga':
        return i.overloadCondition === a.on;
      case 'enclavar':
        return i.latched.has(a.dev) === a.on;
      default:
        return true;
    }
  }

  private revisarGuia(): void {
    const g = this.guia;
    if (!g || g.fin || this.modo !== 'guiado') return;
    const p = g.esc.pasos[g.i];
    if (!p) return;
    const a = parsearAccion(p.accion);
    if ('error' in a) {
      this.pintarGuia(a.error);
      return;
    }
    if (!this.accionHecha(a, g)) return;
    const eventos = this.l.ses.s.events.slice(Math.min(g.ev, this.l.ses.s.events.length));
    const fallos: string[] = [];
    for (const [clave, esperado] of Object.entries(p.espera)) {
      const o = observarLinea(this.l, clave, eventos);
      if (!o.coincide(esperado)) fallos.push(`${/^[A-Za-z]\w*$/.test(clave) && clave !== 'motor' ? `-${clave}` : clave}: se esperaba «${o.describe(esperado)}» y está «${o.texto}»`);
    }
    if (fallos.length) {
      this.pintarGuia(a.tipo === 'pulsar' || a.tipo === 'pulso' ? '' : `Aún no: ${fallos.join('; ')}.`);
      return;
    }
    g.i++;
    if (g.i >= g.esc.pasos.length) {
      g.fin = true;
      this.pintarGuia('');
      this.registrar(`Escenario «${g.esc.titulo}» completado`);
      return;
    }
    this.empezarPaso();
  }

  private pintarGuia(aviso: string): void {
    const g = this.guia;
    if (!g) return;
    for (const li of $$(this, '[data-guia-pasos] li')) {
      const k = Number(li.dataset['paso']);
      const estado = k < g.i || g.fin ? 'hecho' : k === g.i ? 'actual' : 'pendiente';
      li.dataset['estado'] = estado;
      if (estado === 'actual') li.setAttribute('aria-current', 'step');
      else li.removeAttribute('aria-current');
      texto($(li, '[data-paso-estado]'), estado === 'hecho' ? ' (hecho)' : estado === 'actual' ? ' (paso actual)' : '');
    }
    const p = g.esc.pasos[g.i];
    texto(
      $(this, '[data-guia-msg]'),
      g.fin ? `¡Escenario completado! ${g.esc.titulo}.` : `Paso ${g.i + 1} de ${g.esc.pasos.length}: ${p ? (p.texto ? `${textoAccion(p.accion)} ${p.texto}` : textoAccion(p.accion)) : ''}${aviso ? ` ${aviso}` : ''}`,
    );
  }

  /* ---------------------------------------------------------------- modo diagnóstico */

  private clicDiag(que: string): void {
    if (que === 'nueva') this.nuevaFalla(false);
    else if (que === 'medir') this.medir();
    else if (que === 'revelar') this.cerrarDiagnostico(false);
    else if (que === 'loto-candado') this.loto('candado');
    else if (que === 'loto-verificar') this.loto('verificar');
    else if (que === 'loto-retirar') this.loto('retirar');
  }

  private nuevaFalla(primera: boolean): void {
    const nivel = ($<HTMLSelectElement>(this, 'select[data-diag="nivel"]')?.value ?? '') as NivelFalla | '';
    const url = new URL(location.href);
    const deUrl = primera ? url.searchParams.get('semilla') : null;
    const semilla = deUrl && /^[\w-]{1,40}$/.test(deUrl) ? deUrl : String(Math.floor(Math.random() * 1e6));
    const falla = elegirFalla(this.cfg.fallas, semilla, nivel || undefined) ?? elegirFalla(this.cfg.fallas, semilla);
    if (!falla) return;
    this.diag = { falla, semilla, mediciones: 0, puntos: 100, intentos: 0, resuelto: false, candado: false, verificado: false };
    if (!deUrl) {
      url.searchParams.set('semilla', semilla);
      try {
        history.replaceState(history.state, '', url);
      } catch {
        /* sin history (iframe aislado) */
      }
    }
    this.reiniciar(false);
    texto($(this, '[data-diag="sintoma"]'), falla.sintoma);
    texto($(this, '[data-diag="semilla"]'), semilla);
    texto($(this, '[data-diag="nivel-actual"]'), NOMBRE_NIVEL[falla.nivel]);
    const enlace = $<HTMLAnchorElement>(this, 'a[data-diag="enlace"]');
    if (enlace) enlace.href = `${location.pathname}?semilla=${encodeURIComponent(semilla)}`;
    for (const k of ['resultado', 'lectura', 'aviso-medida']) texto($(this, `[data-diag="${k}"]`), k === 'lectura' ? '—' : '');
    const rev = $(this, '[data-diag="revelar"]');
    if (rev) rev.hidden = true;
    this.llenarObjetivosDiag();
    this.pintarDiag();
    this.pintarLoto();
    this.registrar(`Nueva falla (nivel ${NOMBRE_NIVEL[falla.nivel].toLowerCase()}, semilla ${semilla}). El operador reporta: ${falla.sintoma}`);
  }

  private llenarObjetivosDiag(): void {
    const v0 = this.cfg.variantes[0];
    const sel = $<HTMLSelectElement>(this, 'select[data-diag="objetivo"]');
    if (!sel || !v0) return;
    const ops = [...v0.objetivos].sort((a, b) => a.etiqueta.localeCompare(b.etiqueta, 'es'));
    sel.replaceChildren(new Option('Elige un elemento…', ''), ...ops.map((o) => new Option(o.etiqueta, o.objetivo)));
    this.llenarTiposDiag();
    for (const s of $$<HTMLSelectElement>(this, 'select[data-diag="roja"], select[data-diag="negra"]')) {
      if (s.options.length) continue;
      for (const p of v0.puntos) s.append(new Option(p.etiqueta, p.id));
      s.value = s.dataset['diag'] === 'negra' ? 'N' : (v0.puntos.find((p) => p.id !== 'N' && p.id !== 'L1')?.id ?? 'L1');
    }
  }

  private llenarTiposDiag(): void {
    const sel = $<HTMLSelectElement>(this, 'select[data-diag="objetivo"]');
    const tipos = $<HTMLSelectElement>(this, 'select[data-diag="tipo"]');
    if (!sel || !tipos) return;
    const o = this.cfg.variantes[0]?.objetivos.find((x) => x.objetivo === sel.value);
    tipos.replaceChildren(new Option('Elige el modo de falla…', ''), ...(o?.tipos ?? []).map((t) => new Option(NOMBRE_FALLA[t], t)));
  }

  private puntaClic(tp: string): void {
    const cual = $<HTMLInputElement>(this, 'input[data-diag="clic-punta"]:checked')?.value === 'negra' ? 'negra' : 'roja';
    const sel = $<HTMLSelectElement>(this, `select[data-diag="${cual}"]`);
    if (sel && [...sel.options].some((o) => o.value === tp)) sel.value = tp;
  }

  private medir(): void {
    const dg = this.diag;
    if (!dg) return;
    const roja = $<HTMLSelectElement>(this, 'select[data-diag="roja"]')?.value ?? '';
    const negra = $<HTMLSelectElement>(this, 'select[data-diag="negra"]')?.value ?? 'N';
    const ohm = $<HTMLInputElement>(this, 'input[data-diag="modo-medida"][value="ohmios"]')?.checked === true;
    const aviso = $(this, '[data-diag="aviso-medida"]');
    const lectura = $(this, '[data-diag="lectura"]');
    const nombre = (id: string) => this.cfg.variantes[0]?.puntos.find((p) => p.id === id)?.etiqueta ?? id;
    if (roja === negra) {
      texto(aviso, 'Pon las dos puntas en puntos distintos.');
      return;
    }
    dg.mediciones++;
    const { s, inputs } = this.l.ses;
    if (ohm && !(dg.candado && dg.verificado)) {
      dg.puntos = Math.max(0, dg.puntos - 15);
      texto(lectura, '—');
      texto(aviso, `${AVISO_OHMETRO_CON_TENSION} (−15 puntos)`);
      this.registrar('Intento de medir resistencia sin bloqueo ni verificación: −15 puntos');
    } else {
      const r = probe(this.n, s, inputs, this.f, roja, negra, { ...this.op, modo: ohm ? 'ohmios' : 'voltios' });
      texto(lectura, r.lectura);
      texto(aviso, r.error ?? '');
      this.registrar(`${ohm ? 'Óhmetro' : 'Voltímetro'} entre ${nombre(roja)} y ${nombre(negra)}: ${r.lectura}`);
    }
    this.pintarDiag();
  }

  private loto(paso: 'candado' | 'verificar' | 'retirar'): void {
    const dg = this.diag;
    if (!dg) return;
    if (paso === 'candado') {
      if (this.inp.breakersOn.has('Q1')) {
        this.anunciar('Primero abre -Q1: la palanca debe estar en 0 para colocar el candado.');
        return;
      }
      dg.candado = true;
      this.registrar('Candado y etiqueta colocados en -Q1');
    } else if (paso === 'verificar') {
      if (!dg.candado) {
        this.anunciar('Coloca el candado y la etiqueta antes de verificar la ausencia de tensión.');
        return;
      }
      const m = probe(this.n, this.l.ses.s, this.inp, this.f, 'L1', 'N', { ...this.op });
      dg.mediciones++;
      dg.verificado = m.volts === 0;
      this.registrar(dg.verificado ? 'Ausencia de tensión verificada entre L1 y N: 0 V (prueba el instrumento antes y después en una fuente conocida)' : `¡Hay tensión! L1–N = ${m.lectura}`);
    } else {
      dg.candado = false;
      dg.verificado = false;
      this.registrar('Candado y etiqueta retirados de -Q1');
    }
    this.pintarLoto();
    this.pintarControles();
    this.pintarDiag();
  }

  private pintarLoto(): void {
    const dg = this.diag;
    const marcas: [string, boolean][] = [
      ['loto-abrir', !!this.l && !this.inp.breakersOn.has('Q1')],
      ['loto-candado', !!dg?.candado],
      ['loto-verificar', !!dg?.verificado],
    ];
    for (const [k, ok] of marcas) {
      const li = $(this, `[data-loto="${k}"]`);
      if (!li) continue;
      li.dataset['ok'] = String(ok);
      texto($(li, '[data-loto-estado]'), ok ? 'hecho' : 'pendiente');
    }
    const retirar = $(this, '[data-diag="loto-retirar"]');
    if (retirar) retirar.hidden = !dg?.candado;
  }

  private pintarDiag(): void {
    if (!this.diag) return;
    texto($(this, '[data-diag="n"]'), String(this.diag.mediciones));
    texto($(this, '[data-diag="puntos"]'), String(this.diag.puntos));
  }

  private expertas(f: FallaCliente): number {
    return Math.max(1, (f.medicionClave?.match(/=/g) ?? []).length || 2);
  }

  private diagnosticar(): void {
    const dg = this.diag;
    if (!dg || dg.resuelto) return;
    const obj = $<HTMLSelectElement>(this, 'select[data-diag="objetivo"]')?.value ?? '';
    const tipo = ($<HTMLSelectElement>(this, 'select[data-diag="tipo"]')?.value ?? '') as FallaCliente['tipo'];
    const res = $(this, '[data-diag="resultado"]');
    if (!obj || !tipo) {
      texto(res, 'Elige el elemento y el modo de falla.');
      return;
    }
    dg.intentos++;
    const f = dg.falla;
    if (obj === f.objetivo && tipo === f.tipo) {
      this.cerrarDiagnostico(true);
      return;
    }
    const mismo = obj === f.objetivo;
    dg.puntos = Math.max(0, dg.puntos - (mismo ? 10 : 20));
    texto(res, mismo ? 'Vas bien: el elemento es correcto, pero el modo de falla no. Revisa tus mediciones (−10 puntos).' : `No es ${describirFalla(obj, tipo)}. Mide antes de cambiar piezas (−20 puntos).`);
    if (dg.intentos >= 3) {
      const rev = $(this, '[data-diag="revelar"]');
      if (rev) rev.hidden = false;
    }
    this.registrar(`Diagnóstico incorrecto: ${describirFalla(obj, tipo)}`);
    this.pintarDiag();
  }

  private cerrarDiagnostico(acierto: boolean): void {
    const dg = this.diag;
    if (!dg || dg.resuelto) return;
    dg.resuelto = true;
    const f = dg.falla;
    if (!acierto) dg.puntos = 0;
    else dg.puntos = Math.max(0, dg.puntos - Math.min(30, Math.max(0, dg.mediciones - this.expertas(f)) * 2));
    const res = $(this, '[data-diag="resultado"]');
    if (res) {
      const p1 = document.createElement('p');
      const fuerte = document.createElement('strong');
      fuerte.textContent = acierto ? '¡Correcto! ' : 'Solución: ';
      p1.append(fuerte, `${describirFalla(f.objetivo, f.tipo)} (${f.id}). ${f.explicacion}`);
      const p2 = document.createElement('p');
      p2.textContent = `${f.medicionClave ? `Medición clave: ${f.medicionClave}. ` : ''}Hiciste ${dg.mediciones} medicion${dg.mediciones === 1 ? '' : 'es'}; la ruta de un técnico con experiencia usa unas ${this.expertas(f)}. Puntuación: ${dg.puntos}/100.`;
      res.replaceChildren(p1, p2);
    }
    const rev = $(this, '[data-diag="revelar"]');
    if (rev) rev.hidden = true;
    this.registrar(acierto ? `Diagnóstico correcto: ${describirFalla(f.objetivo, f.tipo)}` : `Falla revelada: ${describirFalla(f.objetivo, f.tipo)}`);
    this.pintarDiag();
    window.dispatchEvent(new CustomEvent('progreso:diagnostico', { detail: { simulador: this.cfg.id, acierto } }));
  }
}

if (!customElements.get('sim-secuencial')) customElements.define('sim-secuencial', SimSecuencial);
