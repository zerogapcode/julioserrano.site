/**
 * <sim-panel>: simulador interactivo de circuitos de mando (lo carga en diferido SimPanel.astro).
 *
 * El HTML (esquemas SVG, controles, estado) viene del build; este módulo solo conecta el motor de
 * src/lib/ladder con el DOM: alterna clases (iec.css) y textos. El tiempo de simulación avanza con
 * requestAnimationFrame solo mientras haya algo pendiente (temporizadores, calentamiento, velocidad).
 *
 * Modos: libre · guiado (escenarios como lista de pasos que avanza) · diagnóstico (falla oculta con
 * semilla ?semilla=, multímetro, bloqueo y etiquetado antes del óhmetro, puntuación y evento
 * `progreso:diagnostico` en window con detail {simulador, acierto}).
 */
import type { DeviceKind, Faults, Inputs, Netlist, SimEvent } from '../../lib/ladder/types.ts';
import {
  PULSO_MS, entradasIniciales, fasesAguasArriba, initialState, nextEventIn, puedeRearmar, rearmar, settle, step,
  tiempoTexto, view,
} from '../../lib/ladder/engine.ts';
import type { EstadoSim, OpcionesSim, VistaSim } from '../../lib/ladder/engine.ts';
import { contactorRetenido, describirFalla, elegirFalla, fallaPolo, fasesPerdidas, NOMBRE_FALLA } from '../../lib/ladder/faults.ts';
import { AVISO_OHMETRO_CON_TENSION, probe } from '../../lib/ladder/probe.ts';
import { aplicarAccion, observar, parsearAccion } from '../../lib/ladder/escenarios.ts';
import type { Accion, Sesion } from '../../lib/ladder/escenarios.ts';
import { coma, NOMBRE_NIVEL, textoAccion } from './datos.ts';
import type { ConfigSim, EscenarioCliente, FallaCliente, ModoSim, NivelFalla, VarianteCliente } from './datos.ts';

type Fase = 'L1' | 'L2' | 'L3';
const FASES: readonly Fase[] = ['L1', 'L2', 'L3'];
const EN_MARCHA = new Set(['marcha', 'adelante', 'atras', 'estrella', 'triangulo', 'dos-fases']);
const VACIO: ReadonlySet<string> = new Set();
const MAX_LOG = 300;

interface Entradas {
  pressed: Set<string>;
  latched: Set<string>;
  breakersOn: Set<string>;
  supplyOn: boolean;
  lostPhases: Set<Fase>;
  overloadCondition: boolean;
}

interface ElDibujo {
  el: Element;
  id: string;
  a: string;
  b: string;
}

interface Dibujo {
  nodos: Map<string, Element[]>;
  els: ElDibujo[];
  cargas: { el: Element; id: string; a: string }[];
  tps: Map<string, Element[]>;
  potNodos: Map<string, Element[]>;
  polos: { el: Element; dev: string; fase: Fase }[];
  motor: Element[];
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
  nivel: NivelFalla | '';
  mediciones: number;
  puntos: number;
  intentos: number;
  resuelto: boolean;
  candado: boolean;
  verificado: boolean;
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

/** Fasor de 120 V (o null) para la vista de potencia: |Va − Vb|. */
function fasor(f: Fase | null, presente: boolean): [number, number] | null {
  if (!f || !presente) return null;
  const ang = f === 'L1' ? 0 : f === 'L2' ? (-2 * Math.PI) / 3 : (2 * Math.PI) / 3;
  return [120 * Math.cos(ang), 120 * Math.sin(ang)];
}

class SimPanelElement extends HTMLElement {
  private cfg!: ConfigSim;
  private vi = 0;
  private v!: VarianteCliente;
  /** Netlist que se simula (la de la variante o, en diagnóstico, la del cableado con error). */
  private n!: Netlist;
  private s!: EstadoSim;
  private inp!: Entradas;
  private f: Faults = {};
  private op: OpcionesSim = {};
  private modo: ModoSim = 'libre';
  private vista: 'corriente' | 'potencial' = 'potencial';
  private lenta = false;
  private retener = false;
  private reducido = false;
  private dibujos = new Map<number, Dibujo>();
  private raf = 0;
  private tPrev = 0;
  private angulo = 0;
  private tAngulo = 0;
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
      this.cfg = JSON.parse(datos.textContent) as ConfigSim;
    } catch {
      return;
    }
    this.iniciado = true;
    this.reducido = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.vista = this.cfg.compacto ? 'potencial' : (($<HTMLInputElement>(this, 'input[data-ctl="vista"]:checked')?.value as 'corriente' | 'potencial' | undefined) ?? 'potencial');
    this.conectarEventos();
    this.activarVariante(0);
    this.dataset['listo'] = '';
    // Interacciones que llegaron antes de cargar este módulo (ver el cargador de SimPanel.astro).
    const cola = (this as unknown as { __cola?: Event[] }).__cola;
    if (cola?.length) for (const e of cola.splice(0)) this.despachar(e);
    const url = new URL(location.href);
    if (url.searchParams.has('semilla') && this.cfg.modos.includes('diagnostico') && !this.cfg.compacto) this.cambiarModo('diagnostico');
  }

  disconnectedCallback(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  /* ---------------------------------------------------------------- eventos del DOM */

  private conectarEventos(): void {
    for (const t of ['pointerdown', 'pointerup', 'pointercancel', 'lostpointercapture', 'keydown', 'keyup', 'click', 'change', 'focusout', 'contextmenu', 'submit']) {
      this.addEventListener(t, (e) => this.despachar(e));
    }
  }

  private despachar(e: Event): void {
    const t = e.target as Element | null;
    if (!t || !(t instanceof Element)) return;
    const ctl = t.closest<HTMLElement>('[data-ctl]');
    const diag = t.closest<HTMLElement>('[data-diag]');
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
        const pe = e as PointerEvent;
        const dev = this.punteros.get(pe.pointerId);
        if (dev !== undefined) {
          this.punteros.delete(pe.pointerId);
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
          return;
        }
        if (e.type === 'keydown' && !ke.repeat && !this.teclas.has(dev)) {
          this.teclas.add(dev);
          this.presionar(dev);
        } else if (e.type === 'keyup' && this.teclas.has(dev)) {
          this.teclas.delete(dev);
          this.soltar(dev);
        }
        return;
      }
      case 'focusout': {
        const dev = ctl?.dataset['ctl'] === 'pulsador' ? (ctl.dataset['dev'] ?? '') : '';
        if (dev && this.teclas.has(dev)) {
          this.teclas.delete(dev);
          this.soltar(dev);
        }
        return;
      }
      case 'submit':
        e.preventDefault();
        if (diag?.dataset['diag'] === 'form' || t.closest('[data-diag="form"]')) this.diagnosticar();
        return;
      case 'change':
        this.cambio(t);
        return;
      case 'click':
        if (ctl) this.clicControl(ctl);
        else if (diag) this.clicDiag(diag);
        return;
    }
  }

  private cambio(t: Element): void {
    const ctl = t.closest<HTMLElement>('[data-ctl]');
    const diag = t.closest<HTMLElement>('[data-diag]');
    const nombre = ctl?.dataset['ctl'] ?? '';
    if (nombre === 'vista' && t instanceof HTMLInputElement && t.checked) {
      this.vista = t.value === 'corriente' ? 'corriente' : 'potencial';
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
      this.registrar(t.checked ? 'Rearme automático del relé térmico activado: ¡peligro de rearranque!' : 'Rearme manual del relé térmico');
      this.asentar();
    } else if (nombre === 'modo' && t instanceof HTMLInputElement && t.checked) {
      this.cambiarModo(t.value as ModoSim);
    } else if (nombre === 'variante' && t instanceof HTMLSelectElement) {
      this.activarVariante(Number(t.value) || 0);
    } else if (nombre === 'escenario' && t instanceof HTMLSelectElement) {
      this.iniciarGuia(Number(t.value) || 0);
    } else if (diag?.dataset['diag'] === 'objetivo') {
      this.llenarTiposDiag();
    } else if (['modo-medida', 'roja', 'negra'].includes(diag?.dataset['diag'] ?? '')) {
      this.pintarMultimetro();
    }
  }

  private clicControl(ctl: HTMLElement): void {
    const dev = ctl.dataset['dev'] ?? '';
    if (ctl.getAttribute('aria-disabled') === 'true') {
      this.mensajeDeshabilitado(ctl);
      return;
    }
    switch (ctl.dataset['ctl']) {
      case 'pulsador':
        if (this.ignorarClick.delete(dev) && !this.retener) return;
        if (this.retener) this.alternarRetenido(dev);
        else this.pulso(dev);
        return;
      case 'enclavar':
        this.enclavar(dev, !this.inp.latched.has(dev));
        return;
      case 'interruptor':
        this.interruptor(dev);
        return;
      case 'rearmar':
      case 'reponer':
        this.rearmarDev(dev);
        return;
      case 'sobrecarga':
        this.inp.overloadCondition = !this.inp.overloadCondition;
        this.registrar(this.inp.overloadCondition ? 'Sobrecarga mecánica aplicada al motor' : 'Sobrecarga mecánica retirada');
        this.accionUsuario(this.inp.overloadCondition ? 'sobrecarga' : 'fin-sobrecarga');
        return;
      case 'red':
        this.inp.supplyOn = !this.inp.supplyOn;
        this.registrar(this.inp.supplyOn ? 'Retorno de la red' : 'Corte de red: falta la energía');
        this.accionUsuario('red');
        return;
      case 'fase': {
        const fa = (ctl.dataset['fase'] ?? 'L1') as Fase;
        if (this.inp.lostPhases.has(fa)) this.inp.lostPhases.delete(fa);
        else this.inp.lostPhases.add(fa);
        this.registrar(this.inp.lostPhases.has(fa) ? `Pérdida de la fase ${fa} aguas arriba` : `Fase ${fa} restablecida`);
        this.accionUsuario('fase');
        return;
      }
      case 'reiniciar':
        this.reiniciar(true);
        return;
      case 'limpiar-log': {
        const log = $(this, '[data-sim-log]');
        if (log) log.replaceChildren();
        return;
      }
      case 'reiniciar-guia':
        if (this.guia) this.iniciarGuia(this.cfg.escenarios.indexOf(this.guia.esc));
        return;
    }
  }

  private mensajeDeshabilitado(ctl: HTMLElement): void {
    const dev = ctl.dataset['dev'] ?? '';
    if (ctl.dataset['ctl'] === 'rearmar') {
      const r = puedeRearmar(this.n, this.s, dev, this.f);
      this.anunciar(r.motivo);
    } else if (ctl.dataset['ctl'] === 'interruptor' && this.diag?.candado) {
      this.anunciar(`-${dev} tiene candado y etiqueta: retíralos antes de cerrarlo.`);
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
    this.dibujoActual();
    this.reiniciar(false);
    if (this.dataset['listo'] !== undefined && this.cfg.variantes.length > 1) this.registrar(`Circuito: ${v.titulo}`);
  }

  private dibujoActual(): Dibujo {
    let d = this.dibujos.get(this.vi);
    if (d) return d;
    const raices = $$(this, `[data-variante="${this.vi}"][data-dibujos]`);
    d = { nodos: new Map(), els: [], cargas: [], tps: new Map(), potNodos: new Map(), polos: [], motor: [] };
    const mando = raices.flatMap((r) => $$<Element>(r, '[data-lienzo="mando"] svg'));
    const pot = raices.flatMap((r) => $$<Element>(r, '[data-lienzo="potencia"] svg'));
    const push = (m: Map<string, Element[]>, k: string, el: Element) => m.set(k, [...(m.get(k) ?? []), el]);
    for (const svg of mando) {
      for (const el of $$<Element>(svg, '[data-node]')) {
        const tp = el.getAttribute('data-tp');
        if (tp) push(d.tps, tp, el);
        else push(d.nodos, el.getAttribute('data-node') ?? '', el);
      }
      for (const el of $$<Element>(svg, '[data-el]')) {
        if (el.classList.contains('iec-hilo')) continue;
        d.els.push({ el, id: el.getAttribute('data-el') ?? '', a: el.getAttribute('data-a') ?? '', b: el.getAttribute('data-b') ?? '' });
      }
      for (const el of $$<Element>(svg, '[data-load]')) d.cargas.push({ el, id: el.getAttribute('data-load') ?? '', a: el.getAttribute('data-a') ?? '' });
    }
    for (const svg of pot) {
      for (const el of $$<Element>(svg, '[data-node]')) push(d.potNodos, el.getAttribute('data-node') ?? '', el);
      for (const el of $$<Element>(svg, '[data-el]')) {
        const id = el.getAttribute('data-el') ?? '';
        const fa = faseDePolo(id);
        if (fa) d.polos.push({ el, dev: id.split(':')[0] ?? '', fase: fa });
      }
      for (const el of $$<Element>(svg, '[data-load]')) d.motor.push(el);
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

  private entradasDePartida(n: Netlist): Entradas {
    const b = entradasIniciales(n);
    return {
      pressed: new Set(),
      latched: new Set(),
      breakersOn: new Set(b.breakersOn),
      supplyOn: true,
      lostPhases: new Set(),
      overloadCondition: false,
    };
  }

  private reiniciar(registrar: boolean): void {
    const cableado = this.diag?.falla.cableado;
    this.n = cableado !== undefined ? (this.cfg.cableados[cableado]?.netlist ?? this.v.netlist) : this.v.netlist;
    this.inp = this.entradasDePartida(this.n);
    this.f = this.diag ? { [this.diag.falla.objetivo]: this.diag.falla.tipo } : {};
    if (this.diag?.falla.cableado !== undefined) this.f = {};
    this.pulsos.clear();
    this.teclas.clear();
    this.punteros.clear();
    this.s = settle(this.n, initialState(this.n), this.inp as Inputs, this.f, this.op);
    for (const a of this.cfg.estadoInicial) {
      const p = parsearAccion(a);
      if ('error' in p) continue;
      this.aplicar(p);
    }
    this.ultimoEvento = this.s.events[this.s.events.length - 1];
    this.firma = '';
    this.estadoPrevio = '';
    if (registrar) this.registrar('Reinicio: todo en reposo, red presente y -Q1 cerrado');
    this.pintar();
    this.pintarControles();
  }

  private sesion(): Sesion {
    return { n: this.n, s: this.s, inputs: this.inp as Inputs, faults: this.f, op: this.op };
  }

  /** Aplica una acción de escenario (estado inicial, pasos automáticos del modo guiado). */
  private aplicar(a: Accion): string | undefined {
    const r = aplicarAccion(this.sesion(), a, this.cfg.fallas);
    this.s = r.sesion.s as EstadoSim;
    const i = r.sesion.inputs;
    this.inp = {
      pressed: new Set(i.pressed),
      latched: new Set(i.latched),
      breakersOn: new Set(i.breakersOn),
      supplyOn: i.supplyOn,
      lostPhases: new Set(i.lostPhases as ReadonlySet<Fase>),
      overloadCondition: i.overloadCondition,
    };
    this.f = r.sesion.faults;
    return r.error;
  }

  private asentar(): void {
    this.s = settle(this.n, this.s, this.inp as Inputs, this.f, this.op);
    this.pintar();
    this.pintarControles();
    this.revisarGuia();
    this.arrancar();
  }

  private accionUsuario(clave: string): void {
    this.guia?.hechos.add(clave);
    this.asentar();
  }

  private presionar(dev: string): void {
    if (this.inp.pressed.has(dev)) return;
    this.inp.pressed.add(dev);
    this.registrar(`-${dev} pulsado`);
    this.accionUsuario(`pulsar:${dev}`);
  }

  private soltar(dev: string): void {
    if (!this.inp.pressed.has(dev)) return;
    this.inp.pressed.delete(dev);
    this.pulsos.delete(dev);
    this.registrar(`-${dev} soltado`);
    this.guia?.hechos.add(`pulso:${dev}`);
    this.accionUsuario(`soltar:${dev}`);
  }

  private alternarRetenido(dev: string): void {
    if (this.inp.pressed.has(dev)) this.soltar(dev);
    else this.presionar(dev);
  }

  /** Clic sin puntero (lector de pantalla, teclado virtual): pulsación de 300 ms de tiempo simulado. */
  private pulso(dev: string): void {
    if (this.inp.pressed.has(dev)) return;
    this.presionar(dev);
    this.pulsos.set(dev, this.s.t + PULSO_MS);
    this.arrancar();
  }

  private enclavar(dev: string, on: boolean): void {
    if (on) this.inp.latched.add(dev);
    else this.inp.latched.delete(dev);
    const k = this.v.tipos[dev];
    const que = k === 'selector' ? (on ? 'girado a I' : 'girado a 0') : k === 'pulsador-emergencia' ? (on ? 'accionada (enclavada)' : 'desenclavada') : on ? 'accionado' : 'en reposo';
    this.registrar(`-${dev} ${que}`);
    this.accionUsuario(`enclavar:${dev}`);
  }

  private interruptor(dev: string): void {
    const cerrado = this.inp.breakersOn.has(dev);
    if (!cerrado && this.diag?.candado) {
      this.anunciar(`-${dev} tiene candado y etiqueta: retíralos antes de cerrarlo.`);
      return;
    }
    if (cerrado) this.inp.breakersOn.delete(dev);
    else this.inp.breakersOn.add(dev);
    if (this.diag && cerrado === false) this.diag.verificado = false;
    this.registrar(cerrado ? `-${dev} abierto (palanca en 0)` : `-${dev} cerrado (palanca en I)`);
    this.accionUsuario(cerrado ? `abrir:${dev}` : `cerrar:${dev}`);
    this.pintarLoto();
  }

  private rearmarDev(dev: string): void {
    const r = puedeRearmar(this.n, this.s, dev, this.f);
    if (!r.ok) {
      this.anunciar(r.motivo);
      return;
    }
    this.s = rearmar(this.n, this.s, dev, this.f);
    this.accionUsuario(`rearmar:${dev}`);
  }

  /* ---------------------------------------------------------------- tiempo */

  private ocupado(): boolean {
    if (this.pulsos.size) return true;
    if (this.guia && !this.guia.fin) {
      const p = this.guia.esc.pasos[this.guia.i];
      if (p && /^esperar/i.test(p.accion.trim())) return true;
    }
    if (nextEventIn(this.n, this.s, this.inp as Inputs, this.f, this.op) !== null) return true;
    const vw = view(this.n, this.s, this.inp as Inputs, this.f, this.op);
    const pot = vw.potencia;
    if (pot && Math.abs(pot.velocidad - pot.velObjetivo * (EN_MARCHA.has(pot.etapa) ? 1 : 0)) > 0.002) return true;
    if (Object.values(this.s.overloads).some((o) => o.heat > 0.001 && !o.tripped)) return true;
    return false;
  }

  private arrancar(): void {
    if (this.raf || !this.ocupado()) return;
    this.tPrev = performance.now();
    this.raf = requestAnimationFrame((t) => this.tick(t));
  }

  /** Próximo instante (ms de simulación) en que hay que detenerse: fin de un pulso o de una espera guiada. */
  private parada(): number | null {
    let p = Infinity;
    for (const t of this.pulsos.values()) p = Math.min(p, t);
    if (this.guia && !this.guia.fin) {
      const paso = this.guia.esc.pasos[this.guia.i];
      const a = paso ? parsearAccion(paso.accion) : null;
      if (a && !('error' in a) && a.tipo === 'esperar') p = Math.min(p, this.guia.t0 + a.ms);
    }
    return p === Infinity ? null : p;
  }

  private tick(ahora: number): void {
    this.raf = 0;
    let dt = Math.min(Math.max(0, ahora - this.tPrev), 250) * (this.lenta ? 0.1 : 1);
    this.tPrev = ahora;
    let vueltas = 0;
    while (dt > 1e-6 && vueltas++ < 50) {
      const lim = this.parada();
      const h = lim !== null && lim - this.s.t < dt ? Math.max(0, lim - this.s.t) : dt;
      this.s = step(this.n, this.s, this.inp as Inputs, this.f, h, this.op);
      dt -= h;
      for (const [dev, fin] of this.pulsos) {
        if (this.s.t >= fin - 1e-6) {
          this.pulsos.delete(dev);
          this.soltar(dev);
        }
      }
      this.revisarGuia();
    }
    this.pintar();
    if (this.ocupado()) {
      this.raf = requestAnimationFrame((t) => this.tick(t));
    } else {
      this.pintarControles();
    }
  }

  /* ---------------------------------------------------------------- pintar */

  private pintar(): void {
    const vw = view(this.n, this.s, this.inp as Inputs, this.f, this.op);
    this.volcarEventos();
    const firma = [
      this.vista, this.modo, [...vw.liveNodes].join(), [...vw.currentNodes].join(), [...vw.actuated].join(), [...vw.energized].join(),
      [...vw.conducen].join(), [...vw.disparados].join(), [...vw.fundidos].join(), vw.potencia?.etapa ?? '', String(this.inp.supplyOn),
      [...this.inp.lostPhases].join(), [...this.inp.breakersOn].join(), [...this.inp.pressed].join(), [...this.inp.latched].join(),
      JSON.stringify(vw.potencia?.fasesMotor ?? null), JSON.stringify(this.s.coils), String(this.inp.overloadCondition),
      JSON.stringify(vw.redSana), JSON.stringify(this.s.timers),
    ].join('|');
    const ahora = performance.now();
    if (firma !== this.firma) {
      this.firma = firma;
      this.pintarMando(vw);
      this.pintarPotencia(vw);
      this.pintarEstado(vw);
      this.pintarTabla(vw);
      this.pintarControles(vw);
      this.tControles = ahora;
    } else if (ahora - this.tControles > 200) {
      // Rearme disponible, calor del térmico, velocidad: cambian sin cambiar la firma.
      this.tControles = ahora;
      this.pintarControles(vw);
      this.pintarTabla(vw);
    }
    this.pintarMotor(vw);
  }

  private pintarMando(vw: VistaSim): void {
    const d = this.dibujoActual();
    const fisico = this.modo === 'diagnostico';
    const corriente: ReadonlySet<string> = fisico ? VACIO : vw.currentNodes;
    const vivos: ReadonlySet<string> = fisico ? VACIO : this.vista === 'potencial' ? vw.liveNodes : vw.currentNodes;
    for (const [nodo, els] of d.nodos) {
      const c = corriente.has(nodo);
      const l = !c && vivos.has(nodo);
      for (const el of els) {
        alternar(el, 'is-current', c);
        alternar(el, 'is-live', l);
      }
    }
    for (const e of d.els) {
      const dev = e.id.split(':')[0] ?? e.id;
      const conduce = vw.conducen.has(e.id);
      const act = vw.actuated.has(e.id) || (this.v.tipos[dev] === 'interruptor' && !e.id.includes(':') && conduce);
      alternar(e.el, 'is-actuated', act);
      const va = vivos.has(e.a);
      const vb = vivos.has(e.b);
      const pasa = va && vb && conduce;
      const cur = pasa && corriente.has(e.a) && corriente.has(e.b);
      alternar(e.el, 'is-current', cur);
      alternar(e.el, 'is-live', pasa && !cur);
      alternar(e.el, 'is-live-a', !pasa && va);
      alternar(e.el, 'is-live-b', !pasa && vb);
      const fundido = (vw.fundidos.has(e.id) || vw.fundidos.has(dev)) && !(fisico && (vw.forzados.has(e.id) || vw.forzados.has(dev)));
      alternar(e.el, 'has-fault', !fisico && fundido);
    }
    for (const c of d.cargas) {
      const on = vw.energized.has(c.id);
      alternar(c.el, 'is-on', on);
      alternar(c.el, 'is-current', on && corriente.has(c.a));
      alternar(c.el, 'is-live-a', !on && vivos.has(c.a));
    }
  }

  private pintarPotencia(vw: VistaSim): void {
    const d = this.dibujoActual();
    const pot = vw.potencia;
    if (!pot || (!d.potNodos.size && !d.polos.length)) return;
    const fisico = this.modo === 'diagnostico';
    const gira = EN_MARCHA.has(pot.etapa);
    const perdidas = fasesPerdidas(this.inp as Inputs, this.f);
    const redOk = this.inp.supplyOn && !this.s.blown.has('red');
    const red: Record<Fase, boolean> = { L1: redOk && !perdidas.has('L1'), L2: redOk && !perdidas.has('L2'), L3: redOk && !perdidas.has('L3') };
    const arriba = fasesAguasArriba(this.n, this.s, this.inp as Inputs, this.f, this.op);
    const motor = pot.fasesMotor;
    const q = this.v.interruptor;
    const qCerrado = q !== null && this.inp.breakersOn.has(q) && !vw.disparados.has(q);
    const conCorriente = gira && !fisico;
    const marcar = (els: readonly Element[] | undefined, vivo: boolean) => {
      for (const el of els ?? []) {
        alternar(el, 'is-current', !fisico && vivo && conCorriente);
        alternar(el, 'is-live', !fisico && vivo && !conCorriente && this.vista === 'potencial');
      }
    };
    const motorVivo = FASES.some((f) => motor[f]);
    for (const [id, els] of d.potNodos) {
      const m = /^pot:(L[123])(?::.+)?$/.exec(id);
      if (m) {
        const fa = m[1] as Fase;
        const arribaDeQ = !id.includes(':', 4);
        const vivo = arribaDeQ ? red[fa] : arriba[fa];
        // Aguas arriba de -Q1 no circula corriente si el motor está parado; con el motor girando, sí.
        for (const el of els) {
          alternar(el, 'is-current', !fisico && vivo && conCorriente && (motor[fa] ?? false));
          alternar(el, 'is-live', !fisico && vivo && !(conCorriente && (motor[fa] ?? false)) && (this.vista === 'potencial' || false));
        }
        continue;
      }
      const t = /^pot:(?:T([123])|([UVW])1)$/.exec(id);
      if (t) {
        const idx = t[1] ? Number(t[1]) - 1 : 'UVW'.indexOf(t[2] ?? 'U');
        marcar(els, motor[FASES[idx] ?? 'L1'] ?? false);
        continue;
      }
      marcar(els, motorVivo && (pot.etapa === 'estrella' || pot.etapa === 'triangulo'));
    }
    const termico = Object.entries(this.v.tipos).filter(([, k]) => k === 'rele-termico').map(([t]) => t);
    for (const p of d.polos) {
      let antes: boolean;
      let cerrado: boolean;
      if (p.dev === q) {
        antes = red[p.fase];
        cerrado = qCerrado;
      } else if (termico.includes(p.dev)) {
        antes = motor[p.fase] ?? false;
        cerrado = true;
      } else {
        antes = arriba[p.fase];
        cerrado = (this.s.coils[p.dev] === true || contactorRetenido(this.f, p.dev)) && fallaPolo(this.f, p.dev, p.fase) !== 'contacto-abierto';
      }
      const despues = cerrado && antes;
      alternar(p.el, 'is-actuated', cerrado && !termico.includes(p.dev));
      alternar(p.el, 'is-current', !fisico && despues && conCorriente);
      alternar(p.el, 'is-live', !fisico && despues && !conCorriente && this.vista === 'potencial');
      alternar(p.el, 'is-live-a', !fisico && !despues && antes && this.vista === 'potencial');
    }
    for (const el of d.motor) {
      alternar(el, 'is-on', gira);
      alternar(el, 'is-current', gira && !fisico);
    }
  }

  private pintarMotor(vw: VistaSim): void {
    const pot = vw.potencia;
    const ahora = performance.now();
    const caja = $(this, '[data-sim-motor]');
    if (caja && pot) {
      const vel = pot.velocidad;
      const sentido = vel < 0 ? -1 : 1;
      const aspas = $<SVGGElement>(caja, '[data-aspas]');
      if (aspas && !this.reducido) {
        const dt = Math.min(100, ahora - (this.tAngulo || ahora));
        this.angulo = (this.angulo + vel * 0.9 * dt) % 360;
        aspas.style.transform = `rotate(${this.angulo.toFixed(1)}deg)`;
      }
      this.tAngulo = ahora;
      caja.dataset['giro'] = Math.abs(vel) > 0.02 ? (sentido > 0 ? 'horario' : 'antihorario') : 'parado';
      caja.dataset['etapa'] = pot.etapa;
    }
    if (ahora - this.ultimoTexto < 100 && this.ultimoTexto) return;
    this.ultimoTexto = ahora;
    texto($(this, '[data-sim-reloj]'), `t = ${tiempoTexto(this.s.t)}`);
    if (caja && pot) {
      const m = this.v.motor ?? 'M1';
      const rpm = Math.round(Math.abs(pot.velocidad) * 1800);
      const estado = pot.etapa === 'parado' ? (Math.abs(pot.velocidad) > 0.02 ? 'parando por inercia' : 'detenido') : pot.etapa === 'dos-fases' ? 'en dos fases (zumbido)' : pot.etapa === 'cortocircuito' ? 'sin tensión (cortocircuito)' : EN_MARCHA.has(pot.etapa) ? 'en marcha' : pot.etapa;
      texto($(caja, '[data-motor-estado]'), `-${m} ${estado}`);
      texto($(caja, '[data-motor-rpm]'), `${rpm} r/min${pot.velocidad < -0.02 ? ' (giro inverso)' : ''}`);
      const i = Math.max(0, pot.corriente);
      texto($(caja, '[data-motor-i]'), `I ≈ ${coma(i, 1)} × In`);
      const barra = $(caja, '[data-barra-i]');
      if (barra) barra.style.setProperty('--v', String(Math.min(1, i / 8)));
    }
    for (const el of $$(this, '[data-calor]')) {
      const dev = el.dataset['calor'] ?? '';
      const o = this.s.overloads[dev];
      const calor = o ? (o.tripped ? 1 : o.heat) : 0;
      const barra = $(el, '[data-barra]');
      if (barra) barra.style.setProperty('--v', String(calor));
      const r = o?.tripped ? puedeRearmar(this.n, this.s, dev, this.f) : null;
      const forzado = vw.forzados.has(dev);
      const t = forzado && this.modo === 'diagnostico' ? 'disparado' : o?.tripped ? (r?.ok ? 'disparado: ya se puede rearmar' : `disparado, enfriando (${coma((r?.faltaMs ?? 0) / 1000, 1)} s)`) : calor > 0.005 ? `calentando ${Math.round(calor * 100)} %` : 'frío';
      texto($(el, '[data-valor]'), t);
      el.dataset['nivel'] = o?.tripped ? 'disparado' : calor > 0.005 ? 'calentando' : 'normal';
    }
    for (const el of $$(this, '[data-supervision]')) {
      const dev = el.dataset['supervision'] ?? '';
      const sana = vw.redSana[dev] ?? true;
      const tm = this.s.timers[dev];
      const rec = !sana && tm?.since !== null && tm?.since !== undefined;
      const falta = rec ? Math.max(0, (tm?.since ?? 0) + (this.n.devices[dev]?.presetMs ?? 5000) - this.s.t) : 0;
      texto($(el, '[data-valor]'), sana ? 'red sana (11-14 cerrado)' : rec ? `reconexión en ${coma(falta / 1000, 1)} s` : 'falla de red (11-12 cerrado)');
      el.dataset['nivel'] = sana ? 'normal' : 'disparado';
    }
  }

  private motivoSinTension(vw: VistaSim): string {
    const m: string[] = [];
    if (!this.inp.supplyOn) m.push('corte de red');
    const q = this.v.interruptor;
    if (q && !this.inp.breakersOn.has(q)) m.push(`-${q} abierto`);
    else if (q && vw.disparados.has(q)) m.push(`-${q} disparado`);
    if (this.inp.lostPhases.has('L1')) m.push('falta L1, la fase del mando');
    for (const fu of vw.fundidos) if (!vw.forzados.has(fu)) m.push(`-${fu} fundido`);
    return m.length ? ` (${m.join(', ')})` : '';
  }

  private pintarEstado(vw: VistaSim): void {
    const partes: string[] = [];
    let tono: 'parado' | 'marcha' | 'falla' | 'aviso' = 'parado';
    const diag = this.modo === 'diagnostico';
    const pot = vw.potencia;
    const m = this.v.motor;
    if (vw.corto) {
      const k = vw.fundidos.has(vw.corto.protector) ? 'fundido' : 'disparado';
      partes.push(`Cortocircuito: ${vw.corto.causa.replace(/\.$/, '')}; -${vw.corto.protector} ${k}`);
      tono = 'falla';
    }
    if (m && pot) {
      if (pot.etapa === 'dos-fases') {
        partes.push(`Motor -${m} en dos fases: zumbido y corriente alta`);
        tono = 'falla';
      } else if (EN_MARCHA.has(pot.etapa)) {
        if (this.inp.overloadCondition) {
          partes.push(`Sobrecarga: -${m} gira con corriente alta y el relé térmico se calienta`);
          if (tono !== 'falla') tono = 'aviso';
        } else {
          partes.push(`Motor -${m} en marcha${pot.etapa === 'atras' ? ' (giro inverso)' : pot.etapa === 'estrella' ? ' en estrella' : pot.etapa === 'triangulo' ? ' en triángulo' : ''}`);
          if (tono === 'parado') tono = 'marcha';
        }
      } else if (pot.etapa !== 'cortocircuito') {
        partes.push(`Motor -${m} detenido`);
      }
    } else {
      const on = Object.entries(this.s.coils).filter(([, x]) => x).map(([k]) => `-${k}`);
      partes.push(on.length ? `${on.join(', ')} energizado${on.length > 1 ? 's' : ''}` : 'Circuito en reposo');
      if (on.length) tono = 'marcha';
    }
    for (const t of vw.disparados) {
      if (t === this.v.interruptor) {
        partes.push(`-${t} disparado`);
        tono = 'falla';
      } else if (this.s.overloads[t] && !(diag && vw.forzados.has(t))) {
        partes.push(`-${t} disparado: falla por sobrecarga`);
        tono = 'falla';
      } else if (this.s.overloads[t]) {
        partes.push(`-${t} disparado`);
        tono = 'falla';
      }
    }
    for (const [dev, sana] of Object.entries(vw.redSana)) {
      if (!sana) {
        const rec = this.s.timers[dev]?.since !== null && this.s.timers[dev]?.since !== undefined;
        partes.push(rec ? `-${dev}: la red volvió; reconexión en curso (retardo)` : `-${dev}: falla de red`);
        if (tono !== 'falla') tono = 'aviso';
      }
    }
    if (!vw.fuente) partes.push(`Sin tensión en el mando${this.motivoSinTension(vw)}`);
    const lamparas = this.n.loads.filter((l) => (l.kind === 'lamp' || l.kind === 'horn') && vw.energized.has(l.id));
    if (lamparas.length) {
      partes.push(`Encendida${lamparas.length > 1 ? 's' : ''}: ${lamparas.map((l) => {
        const d = this.n.devices[l.dev];
        return `-${l.dev}${d?.label ? ` «${d.label}»` : ''}`;
      }).join(', ')}`);
    } else if (this.n.loads.some((l) => l.kind === 'lamp')) partes.push('Lámparas apagadas');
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
    if (el) {
      el.textContent = t;
      this.estadoPrevio = '';
      window.setTimeout(() => {
        this.firma = '';
        this.pintar();
      }, 4000);
    }
  }

  private textoDispositivo(tag: string, k: DeviceKind, vw: VistaSim): string | null {
    const diag = this.modo === 'diagnostico';
    switch (k) {
      case 'pulsador':
      case 'final-de-carrera':
      case 'sensor':
        return this.inp.pressed.has(tag) || this.inp.latched.has(tag) ? 'accionado' : 'en reposo';
      case 'pulsador-emergencia':
        return this.inp.latched.has(tag) ? 'enclavada (paro de emergencia)' : 'desenclavada';
      case 'selector':
        return this.inp.latched.has(tag) ? 'posición I' : 'posición 0';
      case 'flotador':
      case 'presostato':
        return this.inp.latched.has(tag) ? 'accionado' : 'en reposo';
      case 'rele-nivel':
        return `${this.inp.latched.has(tag) ? 'electrodos con agua' : 'sin agua'}; ${this.s.coils[tag] ? 'energizado' : 'desenergizado'}`;
      case 'contactor':
      case 'rele':
      case 'temporizador-on':
      case 'temporizador-off': {
        if (vw.bloqueadas.has(tag)) return 'bloqueado por el enclavamiento mecánico';
        const on = this.s.coils[tag] === true;
        const tm = this.s.timers[tag];
        const extra = tm && on && tm.since !== null && !tm.done ? ', contando' : tm?.done ? ', tiempo cumplido' : '';
        return `${on ? 'energizado' : 'desenergizado'}${k.startsWith('temporizador') ? extra : ''}`;
      }
      case 'lampara':
      case 'bocina': {
        const on = this.n.loads.some((l) => l.dev === tag && vw.energized.has(l.id));
        return k === 'lampara' ? (on ? 'encendida' : 'apagada') : on ? 'suena' : 'callada';
      }
      case 'rele-termico': {
        const o = this.s.overloads[tag];
        if (vw.disparados.has(tag)) return 'disparado';
        return o && o.heat > 0.005 ? `normal (calor ${Math.round(o.heat * 100)} %)` : 'normal';
      }
      case 'interruptor':
      case 'guardamotor':
        return vw.disparados.has(tag) ? 'disparado' : this.inp.breakersOn.has(tag) ? 'cerrado' : `abierto${this.diag?.candado && tag === this.v.interruptor ? ', con candado' : ''}`;
      case 'fusible':
        if (diag && vw.forzados.has(tag)) return 'sin indicación visible';
        return vw.fundidos.has(tag) ? 'fundido' : 'sano';
      case 'rele-supervision':
        return vw.redSana[tag] ? 'red sana' : 'falla de red';
      case 'motor':
        return null;
      default:
        return null;
    }
  }

  private pintarTabla(vw: VistaSim): void {
    const cuerpo = $(this, '[data-sim-tabla]');
    if (!cuerpo) return;
    const filas: [string, string][] = [['Red', this.inp.supplyOn ? (this.inp.lostPhases.size ? `presente, sin ${[...this.inp.lostPhases].join(', ')}` : 'presente') : 'cortada']];
    for (const [tag, k] of Object.entries(this.v.tipos)) {
      if (k === 'motor' && vw.potencia) {
        const p = vw.potencia;
        const inercia = p.etapa === 'parado' && Math.abs(p.velocidad) > 0.02;
        filas.push([`-${tag} (motor)`, `${inercia ? 'sin tensión, parando por inercia' : p.texto.replace(/^Motor \S+ /, '')}, ${Math.round(Math.abs(p.velocidad) * 1800)} r/min`]);
        continue;
      }
      const t = this.textoDispositivo(tag, k, vw);
      if (t === null) continue;
      const d = this.n.devices[tag];
      filas.push([`-${tag}${d?.label ? ` «${d.label}»` : ''}`, t]);
    }
    const actuales = $$<HTMLTableRowElement>(cuerpo, 'tr');
    filas.forEach(([a, b], i) => {
      let tr = actuales[i];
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
    const vw = v ?? view(this.n, this.s, this.inp as Inputs, this.f, this.op);
    const raiz = $(this, `[data-variante="${this.vi}"][data-controles]`) ?? this;
    for (const b of $$(raiz, '[data-ctl="pulsador"]')) {
      const on = this.inp.pressed.has(b.dataset['dev'] ?? '');
      alternar(b, 'is-pulsado', on);
      if (this.retener) b.setAttribute('aria-pressed', String(on));
      else b.removeAttribute('aria-pressed');
    }
    for (const b of $$(raiz, '[data-ctl="enclavar"]')) {
      const on = this.inp.latched.has(b.dataset['dev'] ?? '');
      b.setAttribute('aria-pressed', String(on));
      const k = this.v.tipos[b.dataset['dev'] ?? ''];
      texto($(b, '[data-pos]'), k === 'selector' ? (on ? 'I' : '0') : on ? 'ON' : 'OFF');
    }
    for (const b of $$(raiz, '[data-ctl="interruptor"]')) {
      const dev = b.dataset['dev'] ?? '';
      const cerrado = this.inp.breakersOn.has(dev);
      b.setAttribute('aria-pressed', String(cerrado));
      texto($(b, '[data-pos]'), cerrado ? 'I' : '0');
      const bloqueado = !cerrado && !!this.diag?.candado && dev === this.v.interruptor;
      b.setAttribute('aria-disabled', String(bloqueado));
    }
    for (const b of $$(raiz, '[data-ctl="rearmar"]')) {
      const dev = b.dataset['dev'] ?? '';
      const esInt = this.v.tipos[dev] === 'interruptor';
      if (esInt) {
        b.hidden = !vw.disparados.has(dev);
        continue;
      }
      const r = puedeRearmar(this.n, this.s, dev, this.f);
      b.setAttribute('aria-disabled', String(!r.ok));
    }
    for (const b of $$(raiz, '[data-ctl="reponer"]')) {
      const dev = b.dataset['dev'] ?? '';
      const fundido = vw.fundidos.has(dev) && !(this.modo === 'diagnostico' && vw.forzados.has(dev));
      b.hidden = !fundido;
    }
    const sc = $(this, '[data-ctl="sobrecarga"]');
    sc?.setAttribute('aria-pressed', String(this.inp.overloadCondition));
    const red = $(this, '[data-ctl="red"]');
    red?.setAttribute('aria-pressed', String(!this.inp.supplyOn));
    for (const b of $$(this, '[data-ctl="fase"]')) b.setAttribute('aria-pressed', String(this.inp.lostPhases.has((b.dataset['fase'] ?? 'L1') as Fase)));
  }

  /* ---------------------------------------------------------------- registro */

  private registrar(t: string): void {
    const log = $(this, '[data-sim-log]');
    if (!log || !this.s) return;
    const li = document.createElement('li');
    const tt = document.createElement('span');
    tt.className = 'sim-log-t';
    tt.textContent = tiempoTexto(this.s.t);
    li.append(tt, ` ${t}`);
    log.append(li);
    while (log.childElementCount > MAX_LOG) log.firstElementChild?.remove();
    const caja = log.parentElement;
    if (caja) caja.scrollTop = caja.scrollHeight;
  }

  private volcarEventos(): void {
    const evs = this.s.events;
    const i = this.ultimoEvento ? evs.lastIndexOf(this.ultimoEvento) : -1;
    const nuevos = evs.slice(i + 1);
    if (!nuevos.length) return;
    this.ultimoEvento = evs[evs.length - 1];
    const log = $(this, '[data-sim-log]');
    if (!log) return;
    for (const e of nuevos) {
      if (this.modo === 'diagnostico' && /falla inyectada/.test(e.texto)) continue;
      const li = document.createElement('li');
      li.dataset['tipo'] = e.tipo;
      const tt = document.createElement('span');
      tt.className = 'sim-log-t';
      tt.textContent = tiempoTexto(e.t);
      li.append(tt, ` → ${e.texto}`);
      log.append(li);
    }
    while (log.childElementCount > MAX_LOG) log.firstElementChild?.remove();
    const caja = log.parentElement;
    if (caja) caja.scrollTop = caja.scrollHeight;
  }

  /* ---------------------------------------------------------------- modo guiado */

  private iniciarGuia(i: number): void {
    const esc = this.cfg.escenarios[i] ?? this.cfg.escenarios[0];
    const lista = $(this, '[data-guia-pasos]');
    if (!esc || !lista) return;
    this.guia = null;
    this.reiniciar(false);
    this.guia = { esc, i: 0, t0: this.s.t, ev: this.s.events.length, hechos: new Set(), fin: false };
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
    g.ev = this.s.events.length;
    g.hechos.clear();
    const p = g.esc.pasos[g.i];
    if (p) {
      const a = parsearAccion(p.accion);
      if (!('error' in a) && (a.tipo === 'falla' || a.tipo === 'reparar' || a.tipo === 'observar')) {
        if (a.tipo !== 'observar') {
          const err = this.aplicar(a);
          this.registrar(err ?? textoAccion(p.accion));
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
    switch (a.tipo) {
      case 'pulsar':
        return this.inp.pressed.has(a.dev) || this.inp.latched.has(a.dev);
      case 'soltar':
        return !this.inp.pressed.has(a.dev);
      case 'pulso':
        return g.hechos.has(`pulso:${a.dev}`);
      case 'esperar':
        return this.s.t - g.t0 >= a.ms - 0.5;
      case 'rearmar':
        return g.hechos.has(`rearmar:${a.dev}`);
      case 'abrir':
        return !this.inp.breakersOn.has(a.dev);
      case 'cerrar':
        return this.inp.breakersOn.has(a.dev);
      case 'red':
        return this.inp.supplyOn === a.on;
      case 'fase':
        return this.inp.lostPhases.has(a.fase) === a.perdida;
      case 'sobrecarga':
        return this.inp.overloadCondition === a.on;
      case 'enclavar':
        return this.inp.latched.has(a.dev) === a.on;
      default:
        return true;
    }
  }

  private revisarGuia(): void {
    const g = this.guia;
    if (!g || g.fin || this.modo !== 'guiado') return;
    for (let vueltas = 0; vueltas < 20; vueltas++) {
      const p = g.esc.pasos[g.i];
      if (!p) return;
      const a = parsearAccion(p.accion);
      if ('error' in a) {
        this.pintarGuia(a.error);
        return;
      }
      if (!this.accionHecha(a, g)) return;
      const eventos = this.s.events.slice(Math.min(g.ev, this.s.events.length));
      const ses = this.sesion();
      const fallos: string[] = [];
      for (const [clave, esperado] of Object.entries(p.espera)) {
        const o = observar(ses, clave, eventos);
        if (!o.coincide(esperado)) fallos.push(`${/^[A-Za-z]\w*$/.test(clave) && !['motor', 'evento'].includes(clave) ? `-${clave}` : clave}: se esperaba «${o.describe(esperado)}» y está «${o.texto}»`);
      }
      if (fallos.length) {
        const espera = a.tipo === 'esperar' || a.tipo === 'pulsar' || a.tipo === 'pulso';
        this.pintarGuia(espera && a.tipo !== 'esperar' ? '' : `Aún no: ${fallos.join('; ')}.`);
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
      return;
    }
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
    const msg = g.fin
      ? `¡Escenario completado! ${g.esc.titulo}.`
      : `Paso ${g.i + 1} de ${g.esc.pasos.length}: ${p ? (p.texto ? `${textoAccion(p.accion)} ${p.texto}` : textoAccion(p.accion)) : ''}${aviso ? ` ${aviso}` : ''}`;
    texto($(this, '[data-guia-msg]'), msg);
  }

  /* ---------------------------------------------------------------- modo diagnóstico */

  private nuevaFalla(primera: boolean): void {
    const nivelSel = $<HTMLSelectElement>(this, 'select[data-diag="nivel"]');
    const nivel = (nivelSel?.value ?? '') as NivelFalla | '';
    const url = new URL(location.href);
    const deUrl = primera ? url.searchParams.get('semilla') : null;
    const semilla = deUrl && /^[\w-]{1,40}$/.test(deUrl) ? deUrl : String(Math.floor(Math.random() * 1e6));
    const cat = this.cfg.fallas;
    const falla = elegirFalla(cat, semilla, nivel || undefined) ?? elegirFalla(cat, semilla);
    if (!falla) return;
    this.diag = { falla, semilla, nivel, mediciones: 0, puntos: 100, intentos: 0, resuelto: false, candado: false, verificado: false };
    if (deUrl === null || !primera) {
      url.searchParams.set('semilla', semilla);
      try {
        history.replaceState(history.state, '', url);
      } catch {
        /* sin history (iframe sandbox) */
      }
    }
    this.reiniciar(false);
    texto($(this, '[data-diag="sintoma"]'), falla.sintoma);
    texto($(this, '[data-diag="semilla"]'), semilla);
    texto($(this, '[data-diag="nivel-actual"]'), NOMBRE_NIVEL[falla.nivel]);
    const enlace = $<HTMLAnchorElement>(this, 'a[data-diag="enlace"]');
    if (enlace) enlace.href = `${location.pathname}?semilla=${encodeURIComponent(semilla)}`;
    texto($(this, '[data-diag="resultado"]'), '');
    texto($(this, '[data-diag="lectura"]'), '—');
    texto($(this, '[data-diag="aviso-medida"]'), '');
    const form = $<HTMLFormElement>(this, 'form[data-diag="form"]');
    if (form) form.hidden = false;
    this.llenarObjetivosDiag();
    this.pintarDiag();
    this.pintarLoto();
    this.pintarMultimetro();
    this.registrar(`Nueva falla (nivel ${NOMBRE_NIVEL[falla.nivel].toLowerCase()}, semilla ${semilla}). El operador reporta: ${falla.sintoma}`);
  }

  private llenarObjetivosDiag(): void {
    const sel = $<HTMLSelectElement>(this, 'select[data-diag="objetivo"]');
    if (!sel) return;
    const ops = [...this.v.objetivos].sort((a, b) => a.etiqueta.localeCompare(b.etiqueta, 'es'));
    sel.replaceChildren(new Option('Elige un elemento…', ''), ...ops.map((o) => new Option(o.etiqueta, o.objetivo)));
    this.llenarTiposDiag();
    for (const s of $$<HTMLSelectElement>(this, 'select[data-diag="roja"], select[data-diag="negra"]')) {
      if (s.options.length) continue;
      for (const p of this.v.puntos) s.append(new Option(p.etiqueta, p.id));
      s.value = s.dataset['diag'] === 'negra' ? 'N' : (this.v.puntos.find((p) => p.id !== 'N' && p.id !== 'L1')?.id ?? 'L1');
    }
  }

  private llenarTiposDiag(): void {
    const sel = $<HTMLSelectElement>(this, 'select[data-diag="objetivo"]');
    const tipos = $<HTMLSelectElement>(this, 'select[data-diag="tipo"]');
    if (!sel || !tipos) return;
    const o = this.v.objetivos.find((x) => x.objetivo === sel.value);
    tipos.replaceChildren(new Option('Elige el modo de falla…', ''), ...(o?.tipos ?? []).map((t) => new Option(NOMBRE_FALLA[t], t)));
  }

  private puntaClic(tp: string): void {
    const cual = $<HTMLInputElement>(this, 'input[data-diag="clic-punta"]:checked')?.value === 'negra' ? 'negra' : 'roja';
    const sel = $<HTMLSelectElement>(this, `select[data-diag="${cual}"]`);
    if (!sel || ![...sel.options].some((o) => o.value === tp)) return;
    sel.value = tp;
    this.pintarMultimetro();
  }

  private pintarMultimetro(): void {
    const d = this.dibujoActual();
    const roja = $<HTMLSelectElement>(this, 'select[data-diag="roja"]')?.value ?? '';
    const negra = $<HTMLSelectElement>(this, 'select[data-diag="negra"]')?.value ?? '';
    for (const [id, els] of d.tps) {
      for (const el of els) {
        alternar(el, 'sim-tp-roja', id === roja);
        alternar(el, 'sim-tp-negra', id === negra && id !== roja);
      }
    }
    const ohm = $<HTMLInputElement>(this, 'input[data-diag="modo-medida"][value="ohmios"]')?.checked === true;
    texto($(this, '[data-diag="unidad"]'), ohm ? 'Ω' : 'V~');
  }

  private clicDiag(el: HTMLElement): void {
    switch (el.dataset['diag']) {
      case 'nueva':
        this.nuevaFalla(false);
        return;
      case 'medir':
        this.medir();
        return;
      case 'loto-candado':
        this.loto('candado');
        return;
      case 'loto-verificar':
        this.loto('verificar');
        return;
      case 'loto-retirar':
        this.loto('retirar');
        return;
      case 'revelar':
        this.revelar();
        return;
    }
  }

  private valorPotencia(id: string, vw: VistaSim): [number, number] | null | 'mando' {
    if (id === 'N') return [0, 0];
    const m = /^pot:(L[123])(:.+)?$/.exec(id);
    if (m) {
      const fa = m[1] as Fase;
      if (!m[2]) {
        const perdidas = fasesPerdidas(this.inp as Inputs, this.f);
        return this.inp.supplyOn && !perdidas.has(fa) ? fasor(fa, true) : [0, 0];
      }
      const arriba = fasesAguasArriba(this.n, this.s, this.inp as Inputs, this.f, this.op);
      return fasor(fa, arriba[fa]);
    }
    const b = /^pot:([UVW])1$/.exec(id);
    if (b) {
      const fa = FASES['UVW'.indexOf(b[1] ?? 'U')] ?? 'L1';
      return fasor(fa, vw.potencia?.fasesMotor[fa] ?? false);
    }
    return 'mando';
  }

  private medir(): void {
    const dg = this.diag;
    if (!dg) return;
    const roja = $<HTMLSelectElement>(this, 'select[data-diag="roja"]')?.value ?? '';
    const negra = $<HTMLSelectElement>(this, 'select[data-diag="negra"]')?.value ?? 'N';
    const ohm = $<HTMLInputElement>(this, 'input[data-diag="modo-medida"][value="ohmios"]')?.checked === true;
    const loz = $<HTMLInputElement>(this, 'input[data-diag="loz"]')?.checked === true;
    const aviso = $(this, '[data-diag="aviso-medida"]');
    const lectura = $(this, '[data-diag="lectura"]');
    const nombre = (id: string) => this.v.puntos.find((p) => p.id === id)?.etiqueta ?? id;
    if (roja === negra) {
      texto(aviso, 'Pon las dos puntas en puntos distintos.');
      return;
    }
    dg.mediciones++;
    const vw = view(this.n, this.s, this.inp as Inputs, this.f, this.op);
    const esPot = roja.startsWith('pot:') || negra.startsWith('pot:');
    if (ohm) {
      if (!(dg.candado && dg.verificado)) {
        dg.puntos = Math.max(0, dg.puntos - 15);
        texto(lectura, '—');
        texto(aviso, `${AVISO_OHMETRO_CON_TENSION} (−15 puntos)`);
        this.registrar('Intento de medir resistencia sin bloqueo ni verificación: −15 puntos');
        this.pintarDiag();
        return;
      }
      if (esPot) {
        texto(lectura, '—');
        texto(aviso, 'En esta práctica el óhmetro solo mide en el circuito de mando.');
        this.pintarDiag();
        return;
      }
      const r = probe(this.n, this.s, this.inp as Inputs, this.f, roja, negra, { ...this.op, modo: 'ohmios' });
      texto(lectura, r.lectura);
      texto(aviso, r.error ?? '');
      this.registrar(`Óhmetro entre ${nombre(roja)} y ${nombre(negra)}: ${r.lectura}`);
      this.pintarDiag();
      return;
    }
    let lect: string;
    if (esPot) {
      const va = this.valorPotencia(roja, vw);
      const vb = this.valorPotencia(negra, vw);
      const mando = (id: string): [number, number] | null => {
        const m = probe(this.n, this.s, this.inp as Inputs, this.f, id, 'N', { ...this.op });
        return m.flotante ? null : [m.volts, 0];
      };
      const a = va === 'mando' ? mando(roja) : va;
      const b = vb === 'mando' ? mando(negra) : vb;
      const volts = a && b ? Math.round(Math.hypot(a[0] - b[0], a[1] - b[1])) : 0;
      lect = `${volts} V`;
      texto(aviso, a && b ? '' : 'Una punta está en un punto sin tensión ni referencia: la lectura es 0 V.');
    } else {
      const r = probe(this.n, this.s, this.inp as Inputs, this.f, roja, negra, { ...this.op, modo: 'voltios', fantasma: dg.falla.nivel === 'avanzado', loz });
      lect = r.lectura;
      texto(aviso, r.error ?? (r.flotante && !loz && dg.falla.nivel === 'avanzado' && r.volts > 0 ? 'Lectura sospechosa: un conductor suelto puede dar tensión fantasma con un voltímetro de alta impedancia. Prueba con LoZ.' : ''));
    }
    texto(lectura, lect);
    this.registrar(`Voltímetro entre ${nombre(roja)} y ${nombre(negra)}: ${lect}`);
    this.pintarDiag();
  }

  private loto(paso: 'candado' | 'verificar' | 'retirar'): void {
    const dg = this.diag;
    const q = this.v.interruptor;
    if (!dg || !q) return;
    if (paso === 'candado') {
      if (this.inp.breakersOn.has(q)) {
        this.anunciar(`Primero abre -${q}: la palanca debe estar en 0 para colocar el candado.`);
        return;
      }
      dg.candado = true;
      this.registrar(`Candado y etiqueta colocados en -${q}`);
    } else if (paso === 'verificar') {
      if (!dg.candado) {
        this.anunciar('Coloca el candado y la etiqueta antes de verificar la ausencia de tensión.');
        return;
      }
      const m = probe(this.n, this.s, this.inp as Inputs, this.f, 'L1', 'N', { ...this.op });
      dg.mediciones++;
      dg.verificado = m.volts === 0;
      this.registrar(dg.verificado ? 'Ausencia de tensión verificada entre L1 y N: 0 V (prueba el instrumento antes y después en una fuente conocida)' : `¡Hay tensión! L1–N = ${m.lectura}`);
    } else {
      dg.candado = false;
      dg.verificado = false;
      this.registrar(`Candado y etiqueta retirados de -${q}`);
    }
    this.pintarLoto();
    this.pintarControles();
    this.pintarDiag();
  }

  private pintarLoto(): void {
    const dg = this.diag;
    const q = this.v.interruptor;
    const abierto = q !== null && !this.inp.breakersOn.has(q);
    const marcas: [string, boolean][] = [
      ['loto-abrir', abierto],
      ['loto-candado', !!dg?.candado],
      ['loto-verificar', !!dg?.verificado],
    ];
    for (const [k, ok] of marcas) {
      const li = $(this, `[data-loto="${k}"]`);
      if (li) {
        li.dataset['ok'] = String(ok);
        texto($(li, '[data-loto-estado]'), ok ? 'hecho' : 'pendiente');
      }
    }
    const retirar = $(this, '[data-diag="loto-retirar"]');
    if (retirar) retirar.hidden = !dg?.candado;
  }

  private pintarDiag(): void {
    const dg = this.diag;
    if (!dg) return;
    texto($(this, '[data-diag="n"]'), String(dg.mediciones));
    texto($(this, '[data-diag="puntos"]'), String(dg.puntos));
  }

  private expertas(f: FallaCliente): number {
    const m = f.medicionClave ?? '';
    return Math.max(1, (m.match(/=/g) ?? []).length || 2);
  }

  private diagnosticar(): void {
    const dg = this.diag;
    if (!dg || dg.resuelto) return;
    const obj = $<HTMLSelectElement>(this, 'select[data-diag="objetivo"]')?.value ?? '';
    const tipo = $<HTMLSelectElement>(this, 'select[data-diag="tipo"]')?.value ?? '';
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
    if (obj === f.objetivo) {
      dg.puntos = Math.max(0, dg.puntos - 10);
      texto(res, `Vas bien: el elemento es correcto, pero el modo de falla no. Revisa tus mediciones (−10 puntos).`);
    } else {
      dg.puntos = Math.max(0, dg.puntos - 20);
      texto(res, `No es ${describirFalla(obj, tipo as FallaCliente['tipo'])}. Mide antes de cambiar piezas (−20 puntos).`);
    }
    if (dg.intentos >= 3) {
      const rev = $(this, '[data-diag="revelar"]');
      if (rev) rev.hidden = false;
    }
    this.registrar(`Diagnóstico incorrecto: ${describirFalla(obj, tipo as FallaCliente['tipo'])}`);
    this.pintarDiag();
  }

  private revelar(): void {
    if (!this.diag || this.diag.resuelto) return;
    this.diag.puntos = 0;
    this.cerrarDiagnostico(false);
  }

  private cerrarDiagnostico(acierto: boolean): void {
    const dg = this.diag;
    if (!dg) return;
    dg.resuelto = true;
    const f = dg.falla;
    const extra = Math.max(0, dg.mediciones - this.expertas(f));
    if (acierto) dg.puntos = Math.max(0, dg.puntos - Math.min(30, extra * 2));
    const res = $(this, '[data-diag="resultado"]');
    if (res) {
      res.replaceChildren();
      const p1 = document.createElement('p');
      const fuerte = document.createElement('strong');
      fuerte.textContent = acierto ? '¡Correcto! ' : 'Solución: ';
      p1.append(fuerte, `${describirFalla(f.objetivo, f.tipo)} (${f.id}). ${f.explicacion}`);
      const p2 = document.createElement('p');
      p2.textContent = `${f.medicionClave ? `Medición clave: ${f.medicionClave}. ` : ''}Hiciste ${dg.mediciones} medicion${dg.mediciones === 1 ? '' : 'es'}; la ruta de un técnico con experiencia usa unas ${this.expertas(f)}. Puntuación: ${dg.puntos}/100.`;
      res.append(p1, p2);
    }
    const rev = $(this, '[data-diag="revelar"]');
    if (rev) rev.hidden = true;
    this.registrar(acierto ? `Diagnóstico correcto: ${describirFalla(f.objetivo, f.tipo)}` : `Falla revelada: ${describirFalla(f.objetivo, f.tipo)}`);
    this.pintarDiag();
    window.dispatchEvent(new CustomEvent('progreso:diagnostico', { detail: { simulador: this.cfg.id, acierto } }));
  }
}

if (!customElements.get('sim-panel')) customElements.define('sim-panel', SimPanelElement);
