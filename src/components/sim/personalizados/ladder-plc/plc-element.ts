/**
 * <plc-sim>: SIM-08 «ladder-plc» en el navegador. El HTML (esquemas SVG, controles, tablas) viene del
 * build (src/lib/sims/ladder-plc/vista.ts); este módulo conecta el modelo puro (motor.ts) con el DOM:
 * alterna clases (iec.css, plc.css) y textos. El tiempo simulado avanza con requestAnimationFrame
 * mientras el PLC corre solo (ejecución continua o lenta) o hay algo pendiente (térmico, pulsos, guía).
 *
 * Pulsadores momentáneos como en SIM-01: puntero abajo/arriba, Espacio o Intro mantenidos; un clic sin
 * puntero = pulsación de 300 ms. En paso a paso (o con «Mantener pulsado con un clic») cada toque
 * deja el pulsador pulsado o lo suelta, para poder avanzar el ciclo con el botón pulsado.
 */
import {
  ENTRADAS, NOMBRE_FASE, PULSO_MS, SALIDAS, T_ENFRIAMIENTO_MS, asentar, avanzar, bornesEntrada, borneSalida, cablearS1,
  cargaEnergizada, completarCiclo, contactoCampo, contactoSalida, crearPlc, ejecutando, faseActual, ledSalida, motivoNoRearme,
  motorEnMarcha, pasoManual, ponerEjecucion, ponerFalla, ponerInstruccion, ponerRed, ponerRun, ponerSobrecarga, pulsar,
  quitarFalla, rearmarF2, segundos, soltar, tiempoTexto,
} from '../../../../lib/sims/ladder-plc/motor.ts';
import type { Ejecucion, EstadoPlc, Evento, Pulsador, TipoFalla } from '../../../../lib/sims/ladder-plc/motor.ts';
import { accionHecha, aplicarAccion, avanzaSolo, esAutomatica, observar, parsearAccion, textoAccion } from '../../../../lib/sims/ladder-plc/escenarios.ts';
import type { ConfigPlc, EscenarioPlc } from '../../../../lib/sims/ladder-plc/vista.ts';

const MAX_LOG = 300;

interface Guia {
  esc: EscenarioPlc;
  i: number;
  t0: number;
  hechos: Set<string>;
  fin: boolean;
}

const $ = <T extends Element = HTMLElement>(r: ParentNode, sel: string): T | null => r.querySelector<T>(sel);
const $$ = <T extends Element = HTMLElement>(r: ParentNode, sel: string): T[] => Array.from(r.querySelectorAll<T>(sel));

function alternar(el: Element, cls: string, on: boolean): void {
  if (el.classList.contains(cls) !== on) el.classList.toggle(cls, on);
}
function texto(el: Element | null, t: string): void {
  if (el && el.textContent !== t) el.textContent = t;
}
function atributo(el: Element | null, a: string, v: string | null): void {
  if (!el) return;
  if (v === null) {
    if (el.hasAttribute(a)) el.removeAttribute(a);
  } else if (el.getAttribute(a) !== v) el.setAttribute(a, v);
}
const esPulsador = (x: string): x is Pulsador => x === 'S1' || x === 'S2';
const NOMBRE_EJ: Readonly<Record<Ejecucion, string>> = { continua: 'continua', lenta: 'lenta', paso: 'paso a paso' };

class PlcSim extends HTMLElement {
  private cfg!: ConfigPlc;
  private s: EstadoPlc = crearPlc();
  private modo: 'libre' | 'guiado' = 'libre';
  private retener = false;
  private raf = 0;
  private tPrev = 0;
  private pulsos = new Map<Pulsador, number>();
  private punteros = new Map<number, Pulsador>();
  private teclas = new Set<Pulsador>();
  private ignorarClick = new Set<Pulsador>();
  private ultimoEvento: Evento | undefined;
  private guia: Guia | null = null;
  private iniciado = false;
  private ultimoReloj = '';

  connectedCallback(): void {
    if (this.iniciado) return;
    const datos = $(this, 'script[data-plc-datos]');
    if (!datos?.textContent) return;
    try {
      this.cfg = JSON.parse(datos.textContent) as ConfigPlc;
    } catch {
      return;
    }
    this.iniciado = true;
    for (const t of ['pointerdown', 'pointerup', 'pointercancel', 'lostpointercapture', 'keydown', 'keyup', 'click', 'change', 'focusout', 'contextmenu']) {
      this.addEventListener(t, (e) => this.despachar(e));
    }
    this.ultimoEvento = this.s.eventos[this.s.eventos.length - 1];
    this.dataset['listo'] = '';
    this.pintar();
    this.arrancar();
  }

  disconnectedCallback(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  /* ---------------------------------------------------------------- eventos del DOM */

  private get retenerActivo(): boolean {
    return this.retener || this.s.ejecucion === 'paso';
  }

  private despachar(e: Event): void {
    const t = e.target;
    if (!(t instanceof Element)) return;
    const ctl = t.closest<HTMLElement>('[data-ctl]');
    const nombre = ctl?.dataset['ctl'] ?? '';
    const dev = ctl?.dataset['dev'] ?? '';
    switch (e.type) {
      case 'pointerdown': {
        const pe = e as PointerEvent;
        if (nombre !== 'pulsador' || pe.button !== 0 || !esPulsador(dev) || !ctl) return;
        this.ignorarClick.add(dev);
        if (this.retenerActivo) return;
        try {
          ctl.setPointerCapture(pe.pointerId);
        } catch {
          /* sin captura */
        }
        this.punteros.set(pe.pointerId, dev);
        this.presionar(dev);
        return;
      }
      case 'pointerup':
      case 'pointercancel':
      case 'lostpointercapture': {
        const id = (e as PointerEvent).pointerId;
        const d = this.punteros.get(id);
        if (d !== undefined) {
          this.punteros.delete(id);
          this.soltarP(d);
        }
        return;
      }
      case 'contextmenu':
        if (nombre === 'pulsador') e.preventDefault();
        return;
      case 'keydown':
      case 'keyup': {
        const ke = e as KeyboardEvent;
        if (nombre !== 'pulsador' || !esPulsador(dev) || (ke.key !== ' ' && ke.key !== 'Enter')) return;
        e.preventDefault();
        if (this.retenerActivo) {
          if (e.type === 'keyup') this.alternarRetenido(dev);
          return;
        }
        if (e.type === 'keydown' && !ke.repeat && !this.teclas.has(dev)) {
          this.teclas.add(dev);
          this.presionar(dev);
        } else if (e.type === 'keyup' && this.teclas.has(dev)) {
          this.teclas.delete(dev);
          this.soltarP(dev);
        }
        return;
      }
      case 'focusout':
        if (nombre === 'pulsador' && esPulsador(dev) && this.teclas.has(dev)) {
          this.teclas.delete(dev);
          this.soltarP(dev);
        }
        return;
      case 'change':
        this.cambio(t, nombre);
        return;
      case 'click':
        if (ctl) this.clic(nombre, dev);
        return;
    }
  }

  private clic(nombre: string, dev: string): void {
    const s = this.s;
    switch (nombre) {
      case 'pulsador':
        if (!esPulsador(dev)) return;
        if (this.ignorarClick.delete(dev)) {
          if (this.retenerActivo) this.alternarRetenido(dev);
          return;
        }
        if (this.retenerActivo) this.alternarRetenido(dev);
        else this.pulso(dev);
        return;
      case 'paso': {
        const antes = s.fase;
        const err = pasoManual(s);
        if (err) return this.anunciar(err);
        this.guia?.hechos.add('paso');
        if (s.fase === 0 && antes !== 0) this.guia?.hechos.add('fin-ciclo');
        return this.trasAccion();
      }
      case 'ciclo': {
        const err = completarCiclo(s);
        if (err) return this.anunciar(err);
        this.guia?.hechos.add('paso');
        this.guia?.hechos.add('fin-ciclo');
        return this.trasAccion();
      }
      case 'run':
        ponerRun(s, !s.run);
        return this.trasAccion();
      case 'red':
        ponerRed(s, !s.red);
        return this.trasAccion();
      case 'sobrecarga':
        ponerSobrecarga(s, !s.sobrecarga);
        return this.trasAccion();
      case 'rearmar': {
        const err = rearmarF2(s);
        if (err) return this.anunciar(err);
        this.guia?.hechos.add('rearmar');
        return this.trasAccion();
      }
      case 'instr':
        ponerInstruccion(s, s.instruccionS1 === 'na' ? 'nc' : 'na');
        return this.trasAccion();
      case 'reiniciar':
        this.reiniciar(true);
        return;
      case 'reiniciar-guia':
        this.iniciarGuia(Number($<HTMLSelectElement>(this, 'select[data-ctl="escenario"]')?.value ?? 0));
        return;
      case 'limpiar-log':
        $(this, '[data-sim-log]')?.replaceChildren();
        return;
    }
  }

  private cambio(t: Element, nombre: string): void {
    const s = this.s;
    if (nombre === 'ejecucion' && t instanceof HTMLInputElement && t.checked) {
      ponerEjecucion(s, t.value === 'lenta' ? 'lenta' : t.value === 'paso' ? 'paso' : 'continua');
      this.trasAccion();
    } else if (nombre === 'cablear' && t instanceof HTMLInputElement) {
      cablearS1(s, t.checked ? 'na' : 'nc', true);
      this.trasAccion();
    } else if (nombre === 'falla' && t instanceof HTMLSelectElement) {
      quitarFalla(s, null);
      const f = this.cfg.fallas.find((x) => x.id === t.value);
      if (f) ponerFalla(s, f.objetivo, f.tipo as TipoFalla);
      const nota = $(this, '[data-falla-texto]');
      if (nota) {
        nota.hidden = !f;
        texto(nota, f ? `${f.nombre}. ${f.explicacion}` : '');
      }
      this.trasAccion();
    } else if (nombre === 'retener' && t instanceof HTMLInputElement) {
      this.retener = t.checked;
      if (!this.retenerActivo) for (const p of [...s.pulsados]) this.soltarP(p);
      this.pintar();
    } else if (nombre === 'modo' && t instanceof HTMLInputElement && t.checked) {
      this.cambiarModo(t.value === 'guiado' ? 'guiado' : 'libre');
    } else if (nombre === 'escenario' && t instanceof HTMLSelectElement) {
      this.iniciarGuia(Number(t.value));
    }
  }

  /* ---------------------------------------------------------------- acciones */

  private trasAccion(): void {
    asentar(this.s);
    this.pintar();
    this.revisarGuia();
    this.arrancar();
  }

  private presionar(d: Pulsador): void {
    if (this.s.pulsados.has(d)) return;
    pulsar(this.s, d);
    this.trasAccion();
  }

  private soltarP(d: Pulsador): void {
    if (!this.s.pulsados.has(d)) return;
    this.pulsos.delete(d);
    soltar(this.s, d);
    this.guia?.hechos.add(`pulso:${d}`);
    this.trasAccion();
  }

  private alternarRetenido(d: Pulsador): void {
    if (this.s.pulsados.has(d)) this.soltarP(d);
    else this.presionar(d);
  }

  /** Clic sin puntero (lector de pantalla, teclado virtual): pulsación de 300 ms de tiempo simulado. */
  private pulso(d: Pulsador): void {
    if (this.s.pulsados.has(d)) return;
    this.presionar(d);
    this.pulsos.set(d, this.s.t + PULSO_MS);
    this.arrancar();
  }

  private reiniciar(registrar: boolean): void {
    this.pulsos.clear();
    this.punteros.clear();
    this.teclas.clear();
    this.s = crearPlc();
    this.ultimoEvento = undefined;
    const marcar = (sel: string, v: boolean) => {
      const i = $<HTMLInputElement>(this, sel);
      if (i) i.checked = v;
    };
    marcar('input[data-ctl="ejecucion"][value="continua"]', true);
    marcar('input[data-ctl="cablear"]', false);
    const sel = $<HTMLSelectElement>(this, 'select[data-ctl="falla"]');
    if (sel) sel.value = '';
    const nota = $(this, '[data-falla-texto]');
    if (nota) nota.hidden = true;
    if (registrar) this.registrar('Reinicio: PLC en RUN, ejecución continua, -S1 cableado NC y sin fallas');
    this.pintar();
    this.arrancar();
  }

  /* ---------------------------------------------------------------- tiempo */

  private necesitaBucle(): boolean {
    const s = this.s;
    if (avanzaSolo(s) || this.pulsos.size > 0) return true;
    if (s.f2.calor > 0 || (s.sobrecarga && motorEnMarcha(s))) return true;
    const p = this.guia && !this.guia.fin ? this.guia.esc.pasos[this.guia.i] : undefined;
    return !!p && /^\s*esperar/i.test(p.accion);
  }

  private arrancar(): void {
    if (this.raf || !this.necesitaBucle()) return;
    this.tPrev = performance.now();
    this.raf = requestAnimationFrame((t) => this.tick(t));
  }

  private tick(ahora: number): void {
    this.raf = 0;
    let resto = Math.min(Math.max(0, ahora - this.tPrev), 250);
    this.tPrev = ahora;
    for (let vueltas = 0; resto > 0 && vueltas < 50; vueltas++) {
      let prox = Infinity;
      for (const fin of this.pulsos.values()) prox = Math.min(prox, fin - this.s.t);
      if (prox <= resto) {
        const h = Math.max(0, prox);
        avanzar(this.s, h);
        resto -= h;
        for (const [d, fin] of [...this.pulsos]) if (fin <= this.s.t + 1e-3) this.soltarP(d);
      } else {
        avanzar(this.s, resto);
        resto = 0;
      }
    }
    this.pintar();
    this.revisarGuia();
    if (this.necesitaBucle()) {
      this.raf = requestAnimationFrame((t) => this.tick(t));
    }
  }

  /* ---------------------------------------------------------------- dibujo */

  private pintar(): void {
    const s = this.s;
    const corre = ejecutando(s);
    const ds = this.dataset;
    if (ds['ejecucion'] !== s.ejecucion) ds['ejecucion'] = s.ejecucion;
    if (ds['s1'] !== s.cableadoS1) ds['s1'] = s.cableadoS1;
    if (ds['instr'] !== s.instruccionS1) ds['instr'] = s.instruccionS1;
    if (ds['fase'] !== String(s.fase)) ds['fase'] = String(s.fase);
    const reloj = `t = ${tiempoTexto(s.t)}`;
    if (reloj !== this.ultimoReloj) {
      this.ultimoReloj = reloj;
      texto($(this, '[data-reloj]'), reloj);
    }
    this.pintarLadder(corre);
    this.pintarCableado();
    this.pintarControles(corre);
    this.pintarEstado();
    this.volcarEventos();
  }

  private pintarLadder(corre: boolean): void {
    const s = this.s;
    const ld = $(this, '.plc-ld');
    if (!ld) return;
    for (const el of $$<Element>(ld, '[data-riel]')) alternar(el, 'is-current', corre);
    s.renglones.forEach((r, i) => {
      const n = i + 1;
      const vivo = corre && r.ejecutado;
      for (const el of $$<Element>(ld, `[data-n^="r${n}-"]`)) {
        const k = Number((el.getAttribute('data-n') ?? '').split('-')[1]);
        alternar(el, 'is-current', vivo && (r.nodos[k] ?? false));
      }
      r.leidos.forEach((v, k) => {
        const ct = $(ld, `[data-ct="r${n}-${k}"]`);
        if (!ct) return;
        alternar(ct, 'plc-true', vivo && (r.conducen[k] ?? false));
        alternar(ct, 'plc-val-1', v);
        texto($(ct, '[data-val]'), ` = ${v ? '1' : '0'}`);
      });
      const b = $(ld, `[data-coil="r${n}"]`);
      if (b) alternar(b, 'is-on', vivo && r.bobina);
      const c = $(ld, `[data-cursor="${n}"]`);
      if (c) alternar(c, 'is-activo', corre && s.ejecucion !== 'continua' && s.fase === n);
    });
  }

  private pintarCableado(): void {
    const s = this.s;
    const io = $(this, '.plc-io');
    if (!io) return;
    const red = s.red;
    const cerr = contactoCampo(s);
    const bornes = bornesEntrada(s);
    const nodos: Record<string, boolean> = { L1: red, L1f: red, Lmas: red };
    const falla: Record<string, boolean> = {};
    ENTRADAS.forEach((d, i) => {
      nodos[`e${i}-a`] = red && (cerr[i] ?? false);
      nodos[`e${i}-b`] = bornes[i] ?? false;
      falla[`e${i}-b`] = s.fallas.get(d) === 'cable-abierto';
    });
    SALIDAS.forEach((d, i) => {
      nodos[`s${i}`] = borneSalida(s, i);
      nodos[`s${i}-b`] = cargaEnergizada(s, i);
      falla[`s${i}-b`] = s.fallas.get(d) === 'cable-abierto';
    });
    for (const el of $$<Element>(io, '[data-n]')) {
      const n = el.getAttribute('data-n') ?? '';
      alternar(el, 'is-live', nodos[n] ?? false);
      alternar(el, 'has-fault', falla[n] ?? false);
    }
    for (const el of $$<Element>(io, '[data-rotura]')) alternar(el, 'is-roto', s.fallas.get(el.getAttribute('data-rotura') ?? '') === 'cable-abierto');
    const contacto = (id: string, accionado: boolean, a: boolean, b: boolean, fallo = false) => {
      const el = $(io, `[data-el="${id}"]`);
      if (!el) return;
      alternar(el, 'is-actuated', accionado);
      alternar(el, 'is-live-a', a);
      alternar(el, 'is-live-b', b);
      alternar(el, 'has-fault', fallo);
    };
    const s1 = s.pulsados.has('S1');
    contacto('S1:11-12', s1, red, red && !s1);
    contacto('S1:13-14', s1, red, red && s1);
    contacto('S2:13-14', s.pulsados.has('S2'), red, red && s.pulsados.has('S2'));
    contacto('F2:95-96', s.f2.disparado, red, red && !s.f2.disparado);
    contacto('F3', false, red, red);
    SALIDAS.forEach((d, i) => contacto(`A1:${d}`, contactoSalida(s, i), red, borneSalida(s, i), s.fallas.get(d) === 'contacto-soldado'));
    (['K1', 'H1', 'H2'] as const).forEach((t, i) => {
      const el = $(io, `[data-load="${t}"]`);
      if (!el) return;
      const on = cargaEnergizada(s, i);
      alternar(el, 'is-on', on);
      alternar(el, 'is-live-a', on);
    });
    ENTRADAS.forEach((d, i) => {
      const l = $(io, `[data-led="${d}"]`);
      if (l) alternar(l, 'is-on', bornes[i] ?? false);
    });
    SALIDAS.forEach((d, i) => {
      const l = $(io, `[data-led="${d}"]`);
      if (l) alternar(l, 'is-on', ledSalida(s, i));
    });
    const run = $(io, '[data-led="run"]');
    if (run) alternar(run, 'is-on', ejecutando(s));
  }

  private pintarControles(corre: boolean): void {
    const s = this.s;
    const ret = this.retenerActivo;
    for (const b of $$(this, 'button[data-ctl="pulsador"]')) {
      const d = b.dataset['dev'] ?? '';
      const p = esPulsador(d) && s.pulsados.has(d);
      alternar(b, 'is-pulsado', p);
      atributo(b, 'aria-pressed', ret ? String(p) : null);
    }
    const nota = $(this, '[data-nota-retener]');
    if (nota) nota.hidden = s.ejecucion !== 'paso';
    const paso = s.ejecucion === 'paso' && corre;
    atributo($(this, 'button[data-ctl="paso"]'), 'aria-disabled', String(!paso));
    atributo($(this, 'button[data-ctl="ciclo"]'), 'aria-disabled', String(!paso));
    const run = $(this, 'button[data-ctl="run"]');
    atributo(run, 'aria-pressed', String(s.run));
    texto(run ? $(run, '[data-pos]') : null, s.run ? 'RUN' : 'STOP');
    atributo($(this, 'button[data-ctl="red"]'), 'aria-pressed', String(!s.red));
    atributo($(this, 'button[data-ctl="sobrecarga"]'), 'aria-pressed', String(s.sobrecarga));
    atributo($(this, 'button[data-ctl="rearmar"]'), 'aria-disabled', String(motivoNoRearme(s) !== null));
    const instr = $(this, 'button[data-ctl="instr"]');
    atributo(instr, 'aria-pressed', String(s.instruccionS1 === 'nc'));
    texto(instr ? $(instr, '[data-instr-texto]') : null, s.instruccionS1 === 'nc' ? 'contacto NC |/|' : 'contacto NA | |');
    const cab = $<HTMLInputElement>(this, 'input[data-ctl="cablear"]');
    if (cab && cab.checked !== (s.cableadoS1 === 'na')) cab.checked = s.cableadoS1 === 'na';
    const ej = $<HTMLInputElement>(this, `input[data-ctl="ejecucion"][value="${s.ejecucion}"]`);
    if (ej && !ej.checked) ej.checked = true;
    // Relé térmico.
    const ind = $(this, '[data-calor]');
    if (ind) {
      const f2 = s.f2;
      const nivel = f2.disparado ? 'disparado' : f2.calor > 0.005 ? 'calentando' : 'normal';
      ind.dataset['nivel'] = nivel;
      const falta = motivoNoRearme(s);
      texto(
        $(ind, '[data-valor]'),
        f2.disparado ? (falta === null ? 'disparado: ya se puede rearmar' : `disparado, enfriando (${segundos(f2.calor * T_ENFRIAMIENTO_MS)} s)`) : f2.calor > 0.005 ? `calentando ${Math.round(f2.calor * 100)} %` : 'frío',
      );
      const barra = $(ind, '[data-barra]');
      if (barra) barra.style.setProperty('--v', f2.calor.toFixed(3));
    }
    // Imagen de proceso.
    const bornes = bornesEntrada(s);
    ENTRADAS.forEach((d, i) => this.fila(d, bornes[i] ? '24 V' : '0 V', s.imgE[i] ?? false));
    SALIDAS.forEach((d, i) => this.fila(d, borneSalida(s, i) ? '120 V' : '0 V', s.imgS[i] ?? false));
    // Motor.
    const m = $(this, '[data-motor]');
    if (m) {
      const marcha = motorEnMarcha(s);
      m.dataset['giro'] = marcha ? 'horario' : 'parado';
      texto($(m, '[data-motor-estado]'), marcha ? '-M1 en marcha' : '-M1 detenido');
      const h1 = cargaEnergizada(s, 1);
      const h2 = cargaEnergizada(s, 2);
      texto($(m, '[data-motor-sub]'), `-K1 ${marcha ? 'energizado' : 'sin tensión'} · -H1 ${h1 ? 'encendida' : 'apagada'} · -H2 ${h2 ? 'encendida' : 'apagada'}`);
    }
    // Fases del ciclo.
    for (const li of $$(this, '.plc-fases li')) atributo(li, 'aria-current', corre && Number(li.dataset['fase']) === s.fase ? 'step' : null);
    const ct = $(this, '[data-ciclo-texto]');
    if (ct) {
      atributo(ct, 'aria-live', s.ejecucion === 'paso' ? 'polite' : 'off');
      const sig = NOMBRE_FASE[faseActual(s)].toLowerCase();
      const t = !s.red
        ? 'PLC sin tensión: no hay ciclo de barrido.'
        : !s.run
          ? 'PLC en STOP: el programa no se ejecuta y las salidas están en 0.'
          : s.ejecucion === 'continua'
            ? `Ciclo continuo: unas 100 veces por segundo (ciclo de 10 ms). Ciclos completos: ${s.ciclos}.`
            : s.ejecucion === 'lenta'
              ? `Ciclo lento: 0,8 s por fase. Ahora: ${sig}. Ciclos completos: ${s.ciclos}.`
              : `Paso a paso. Siguiente fase: ${sig}. Ciclos completos: ${s.ciclos}.`;
      texto(ct, t);
    }
  }

  private fila(dir: string, borne: string, img: boolean): void {
    const tr = $(this, `tr[data-fila="${dir}"]`);
    if (!tr) return;
    texto($(tr, '[data-borne]'), borne);
    texto($(tr, '[data-imagen]'), img ? '1' : '0');
    alternar(tr, 'is-1', img);
  }

  /** Línea de estado (aria-live): qué hace el PLC y el motor, y los avisos importantes. */
  private pintarEstado(): void {
    const s = this.s;
    const marcha = motorEnMarcha(s);
    let estado: 'marcha' | 'parado' | 'aviso' | 'falla' = marcha ? 'marcha' : 'parado';
    const avisos: string[] = [];
    if (s.f2.disparado) {
      avisos.push('-F2 disparado: %IX0.2 = 0 y se enciende -H2.');
      estado = 'falla';
    }
    if (marcha && !(s.rele[0] ?? false)) {
      avisos.push('¡-K1 sigue energizado aunque el PLC tiene la salida %QX0.0 en 0: el relé de salida está pegado!');
      estado = 'falla';
    }
    if (marcha && s.pulsados.has('S1') && s.ejecucion === 'continua' && ejecutando(s)) {
      avisos.push('¡Paro pulsado y -M1 sigue en marcha!');
      estado = 'falla';
    }
    if (ledSalida(s, 0) && !cargaEnergizada(s, 0) && s.red) {
      avisos.push('La salida %QX0.0 está activada, pero la bobina de -K1 no recibe tensión.');
      estado = 'falla';
    }
    if (estado !== 'falla' && (!s.run || s.sobrecarga)) estado = 'aviso';
    const plc = !s.red ? 'Corte de red: el PLC está sin tensión.' : `PLC en ${s.run ? 'RUN' : 'STOP'}, ejecución ${NOMBRE_EJ[s.ejecucion]}.`;
    const h1 = cargaEnergizada(s, 1);
    const h2 = cargaEnergizada(s, 2);
    const lamparas = !h1 && !h2 ? 'lámparas apagadas' : [h1 ? '-H1 (marcha) encendida' : '', h2 ? '-H2 (falla) encendida' : ''].filter(Boolean).join(', ');
    const t = `${plc} ${marcha ? '-M1 en marcha' : '-M1 detenido'}; ${lamparas}.${avisos.length ? ` ${avisos.join(' ')}` : ''}`;
    if (this.dataset['estado'] !== estado) this.dataset['estado'] = estado;
    texto($(this, '[data-estado-texto]'), t);
  }

  private anunciar(t: string): void {
    texto($(this, '[data-estado-texto]'), t);
    this.registrar(t);
  }

  /* ---------------------------------------------------------------- registro */

  private registrar(t: string): void {
    this.volcarEventos();
    this.linea(this.s.t, t);
  }

  private linea(t: number, msg: string, tipo?: string): void {
    const log = $(this, '[data-sim-log]');
    if (!log) return;
    const li = document.createElement('li');
    if (tipo) li.dataset['tipo'] = tipo === 'dispara' || tipo === 'falla' ? 'dispara' : tipo;
    const tt = document.createElement('span');
    tt.className = 'sim-log-t';
    tt.textContent = tiempoTexto(t);
    li.append(tt, ` ${msg}`);
    log.append(li);
    while (log.childElementCount > MAX_LOG) log.firstElementChild?.remove();
    const caja = log.parentElement;
    if (caja) caja.scrollTop = caja.scrollHeight;
  }

  private volcarEventos(): void {
    const evs = this.s.eventos;
    const i = this.ultimoEvento ? evs.lastIndexOf(this.ultimoEvento) : -1;
    const nuevos = evs.slice(i + 1);
    if (!nuevos.length) return;
    this.ultimoEvento = evs[evs.length - 1];
    for (const e of nuevos) this.linea(e.t, e.tipo === 'info' ? e.texto : `→ ${e.texto}`, e.tipo);
  }

  /* ---------------------------------------------------------------- modo guiado */

  private cambiarModo(m: 'libre' | 'guiado'): void {
    this.modo = m;
    this.dataset['modo'] = m;
    const panel = $(this, '[data-panel-modo="guiado"]');
    if (panel) panel.hidden = m !== 'guiado';
    if (m === 'guiado') this.iniciarGuia(Number($<HTMLSelectElement>(this, 'select[data-ctl="escenario"]')?.value ?? 0));
    else {
      this.guia = null;
      this.registrar('Modo libre');
    }
  }

  private iniciarGuia(i: number): void {
    const esc = this.cfg.escenarios[i] ?? this.cfg.escenarios[0];
    const lista = $(this, '[data-guia-pasos]');
    if (!esc || !lista) return;
    this.guia = null;
    this.reiniciar(false);
    this.guia = { esc, i: 0, t0: this.s.t, hechos: new Set(), fin: false };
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
    g.t0 = this.s.t;
    g.hechos.clear();
    const p = g.esc.pasos[g.i];
    if (p) {
      const a = parsearAccion(p.accion);
      if (!('error' in a) && esAutomatica(a)) {
        const err = aplicarAccion(this.s, a, this.cfg.fallas);
        if (a.tipo !== 'observar') this.registrar(err ?? textoAccion(p.accion));
      }
    }
    this.pintarGuia('');
    this.pintar();
    this.revisarGuia();
    this.arrancar();
  }

  private revisarGuia(): void {
    const g = this.guia;
    if (!g || g.fin || this.modo !== 'guiado') return;
    const p = g.esc.pasos[g.i];
    if (!p) return;
    const a = parsearAccion(p.accion);
    if ('error' in a) return this.pintarGuia(a.error);
    if (!accionHecha(this.s, a, g.hechos, g.t0)) return;
    const fallos: string[] = [];
    for (const [k, v] of Object.entries(p.espera ?? {})) {
      const o = observar(this.s, k);
      if (!o.coincide(v)) fallos.push(`${/^[A-Za-z]\d$/.test(k) ? `-${k}` : k}: se esperaba «${o.describe(v)}» y está «${o.texto}»`);
    }
    if (fallos.length) {
      // Mientras el PLC corre solo, el resultado puede llegar en la próxima fase: se espera sin avisar.
      this.pintarGuia(avanzaSolo(this.s) || this.pulsos.size ? '' : `Aún no: ${fallos.join('; ')}.`);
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
      if (li.dataset['estado'] !== estado) li.dataset['estado'] = estado;
      texto($(li, '[data-paso-estado]'), estado === 'hecho' ? ' (hecho)' : estado === 'actual' ? ' (paso actual)' : '');
    }
    const actual = g.esc.pasos[g.i];
    const msg = g.fin
      ? `¡Escenario completado! ${g.esc.titulo}.`
      : aviso || (actual ? `Paso ${g.i + 1} de ${g.esc.pasos.length}: ${textoAccion(actual.accion)}${actual.texto ? ` ${actual.texto}` : ''}` : '');
    texto($(this, '[data-guia-msg]'), msg);
  }
}

if (!customElements.get('plc-sim')) customElements.define('plc-sim', PlcSim);
