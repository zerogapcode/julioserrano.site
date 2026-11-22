/**
 * <sim-estrella-triangulo>: SIM-04, arranque estrella–triángulo (lo carga en diferido Simulador.astro).
 *
 * El HTML (esquemas SVG, controles, gráfica vacía) viene del build; este módulo conecta el modelo de
 * src/lib/sims/estrella-triangulo/modelo.ts con el DOM: alterna clases (iec.css), textos y la gráfica.
 * El tiempo avanza con requestAnimationFrame solo mientras haya algo pendiente (temporizador,
 * velocidad, calor, pico) o un pulsador esté apretado.
 *
 * Modos: libre (ajustes y averías a la vista) · guiado (escenarios del frontmatter, con «Hazlo por mí»)
 * · diagnóstico (avería oculta con semilla ?semilla=, el alumno elige la causa; evento
 * `progreso:diagnostico` en window con detail {simulador, acierto}, como SIM-01).
 */
import type { SimEvent } from '../../../../lib/ladder/types.ts';
import { fasesAguasArriba, tiempoTexto } from '../../../../lib/ladder/engine.ts';
import { contactorRetenido, elegirFalla, fasesPerdidas } from '../../../../lib/ladder/faults.ts';
import { parsearAccion } from '../../../../lib/ladder/escenarios.ts';
import type { Accion } from '../../../../lib/ladder/escenarios.ts';
import {
  AJUSTE_CORRECTO_A, MOTOR, PULSO_MS_ET, SimuladorET, TEMPORIZADOR, coma, normalizarAjusteF2, textoAccion, textoEstado,
} from '../../../../lib/sims/estrella-triangulo/modelo.ts';
import type { Muestra, VistaET } from '../../../../lib/sims/estrella-triangulo/modelo.ts';
import type { Carga } from '../../../../lib/ladder/power/comun.ts';
import type { ConfigET, EscenarioET, FallaET, ModoET } from './tipos.ts';

type Fase = 'L1' | 'L2' | 'L3';
const FASES: readonly Fase[] = ['L1', 'L2', 'L3'];
const VACIO: ReadonlySet<string> = new Set();
const MAX_LOG = 300;
const VENTANA_MS = 20000;
const G = { x0: 44, x1: 588, y0: 12, y1: 148, max: 7 };
const CARRIL_Y: Readonly<Record<'k2' | 'k1' | 'k3', number>> = { k2: 162, k1: 180, k3: 198 };
const NIVEL: Readonly<Record<FallaET['nivel'], string>> = { basico: 'básico', intermedio: 'intermedio', avanzado: 'avanzado' };

const $ = <T extends Element = HTMLElement>(r: ParentNode, sel: string): T | null => r.querySelector<T>(sel);
const $$ = <T extends Element = HTMLElement>(r: ParentNode, sel: string): T[] => Array.from(r.querySelectorAll<T>(sel));

function alternar(el: Element, cls: string, on: boolean): void {
  if (el.classList.contains(cls) !== on) el.classList.toggle(cls, on);
}

function texto(el: Element | null, t: string): void {
  if (el && el.textContent !== t) el.textContent = t;
}

function faseDePolo(id: string): Fase | null {
  const b = id.split(':')[1] ?? '';
  return /^1\D/.test(b) ? 'L1' : /^3\D/.test(b) ? 'L2' : /^5\D/.test(b) ? 'L3' : null;
}

interface Dibujo {
  nodos: Map<string, Element[]>;
  els: { el: Element; id: string; a: string; b: string }[];
  cargas: { el: Element; id: string; a: string }[];
  potNodos: Map<string, Element[]>;
  polos: { el: Element; dev: string; fase: Fase }[];
  motor: Element[];
}

interface Guia {
  esc: EscenarioET;
  i: number;
  t0: number;
  ev: number;
  hechos: Set<string>;
  fin: boolean;
}

interface Diagnostico {
  falla: FallaET;
  semilla: string;
  intentos: number;
  resuelto: boolean;
}

class SimEstrellaTriangulo extends HTMLElement {
  private cfg!: ConfigET;
  private sim!: SimuladorET;
  private d!: Dibujo;
  private modo: ModoET = 'libre';
  private vista: 'potencial' | 'corriente' = 'potencial';
  private lenta = false;
  private retener = false;
  private raf = 0;
  private tPrev = 0;
  private pulsos = new Map<string, number>(); // dev → instante de simulación en que se suelta
  private ignorarClick = new Set<string>();
  private teclas = new Set<string>();
  private punteros = new Map<number, string>();
  private ultimoEvento: SimEvent | undefined;
  private firma = '';
  private anuncio = '';
  private inicioVentana = 0;
  private averia = -1;
  private etapaPrev = 'detenido';
  private reducido = false;
  private tGrafica = 0;
  private tPulsado = new Map<string, number>();
  private guia: Guia | null = null;
  private diag: Diagnostico | null = null;
  private iniciado = false;

  connectedCallback(): void {
    if (this.iniciado) return;
    const datos = $(this, 'script[data-sim-datos]');
    if (!datos?.textContent) return;
    this.iniciado = true;
    this.cfg = JSON.parse(datos.textContent) as ConfigET;
    this.sim = new SimuladorET(this.cfg.netlist, { fallas: this.cfg.fallas.map((f) => ({ id: f.id, tipo: f.tipo, objetivo: f.objetivo })) });
    this.d = this.indexar();
    this.vista = $<HTMLInputElement>(this, 'input[data-ctl="vista"]:checked')?.value === 'corriente' ? 'corriente' : 'potencial';
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    this.reducido = mq.matches;
    mq.addEventListener?.('change', (e) => (this.reducido = e.matches));
    for (const t of ['pointerdown', 'pointerup', 'pointercancel', 'lostpointercapture', 'keydown', 'keyup', 'click', 'change', 'input', 'focusout', 'contextmenu', 'submit']) {
      this.addEventListener(t, (e) => this.despachar(e));
    }
    this.dataset['listo'] = '';
    // Interacciones previas a la carga del módulo (las guardó el cargador de Simulador.astro).
    const cola = (this as HTMLElement & { __cola?: Event[] }).__cola ?? [];
    const semilla = new URLSearchParams(location.search).get('semilla');
    if (semilla && this.cfg.modos.includes('diagnostico')) this.cambiarModo('diagnostico', semilla);
    else this.pintar(true);
    for (const e of cola.splice(0)) this.despachar(e);
  }

  disconnectedCallback(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  /* ---------------------------------------------------------------- dibujo */

  private indexar(): Dibujo {
    const d: Dibujo = { nodos: new Map(), els: [], cargas: [], potNodos: new Map(), polos: [], motor: [] };
    const push = (m: Map<string, Element[]>, k: string, el: Element) => m.set(k, [...(m.get(k) ?? []), el]);
    for (const svg of $$<Element>(this, '[data-lienzo="mando"] svg')) {
      for (const el of $$<Element>(svg, '[data-node]')) if (!el.getAttribute('data-tp')) push(d.nodos, el.getAttribute('data-node') ?? '', el);
      for (const el of $$<Element>(svg, '[data-el]')) {
        if (el.classList.contains('iec-hilo')) continue;
        d.els.push({ el, id: el.getAttribute('data-el') ?? '', a: el.getAttribute('data-a') ?? '', b: el.getAttribute('data-b') ?? '' });
      }
      for (const el of $$<Element>(svg, '[data-load]')) d.cargas.push({ el, id: el.getAttribute('data-load') ?? '', a: el.getAttribute('data-a') ?? '' });
    }
    for (const svg of $$<Element>(this, '[data-lienzo="potencia"] svg')) {
      for (const el of $$<Element>(svg, '[data-node]')) push(d.potNodos, el.getAttribute('data-node') ?? '', el);
      for (const el of $$<Element>(svg, '[data-el]')) {
        const id = el.getAttribute('data-el') ?? '';
        const f = faseDePolo(id);
        if (f) d.polos.push({ el, dev: id.split(':')[0] ?? '', fase: f });
      }
      for (const el of $$<Element>(svg, '[data-load]')) d.motor.push(el);
    }
    return d;
  }

  /* ---------------------------------------------------------------- eventos */

  private despachar(e: Event): void {
    const t = e.target;
    if (!(t instanceof Element)) return;
    const ctl = t.closest<HTMLElement>('[data-ctl]');
    const diag = t.closest<HTMLElement>('[data-diag]');
    switch (e.type) {
      case 'pointerdown': {
        const pe = e as PointerEvent;
        if (ctl?.dataset['ctl'] !== 'pulsador' || pe.button !== 0) return;
        const dev = ctl.dataset['dev'] ?? '';
        this.ignorarClick.add(dev);
        if (this.retener) return;
        try {
          ctl.setPointerCapture(pe.pointerId);
        } catch {
          /* evento repetido desde la cola */
        }
        this.punteros.set(pe.pointerId, dev);
        this.presionar(dev);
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
        if (dev && this.teclas.delete(dev)) this.soltar(dev);
        return;
      }
      case 'submit':
        e.preventDefault();
        if (t.closest('[data-diag="form"]')) this.diagnosticar();
        return;
      case 'input':
      case 'change':
        this.cambio(t, e.type);
        return;
      case 'click':
        if (ctl) this.clicControl(ctl);
        else if (diag) this.clicDiag(diag);
        return;
    }
  }

  private cambio(t: Element, tipo: string): void {
    const ctl = t.closest<HTMLElement>('[data-ctl]')?.dataset['ctl'] ?? '';
    if (t instanceof HTMLInputElement && t.type === 'range') {
      if (ctl === 'k4') this.ajustarK4(Number(t.value) * 1000, tipo === 'change');
      if (ctl === 'f2') this.ajustarF2(Number(t.value), tipo === 'change');
      return;
    }
    if (tipo !== 'change') return;
    if (ctl === 'vista' && t instanceof HTMLInputElement && t.checked) {
      this.vista = t.value === 'corriente' ? 'corriente' : 'potencial';
      this.pintar(true);
    } else if (ctl === 'lenta' && t instanceof HTMLInputElement) {
      this.lenta = t.checked;
      this.registrar(t.checked ? 'Cámara lenta activada (el tiempo pasa 10 veces más despacio)' : 'Cámara lenta desactivada');
    } else if (ctl === 'retener' && t instanceof HTMLInputElement) {
      this.retener = t.checked;
      if (!t.checked) for (const dev of [...this.sim.inputs.pressed]) this.sim.pulsar(dev, false);
      this.pintar(true);
    } else if (ctl === 'modo' && t instanceof HTMLInputElement && t.checked) {
      this.cambiarModo(t.value as ModoET);
    } else if (ctl === 'carga' && t instanceof HTMLInputElement && t.checked) {
      this.sim.cambiarCarga(t.value as Carga);
      this.accionUsuario();
    } else if (ctl === 'averia' && t instanceof HTMLSelectElement) {
      this.ponerAveria(t.value === '' ? -1 : Number(t.value));
    } else if (ctl === 'escenario' && t instanceof HTMLSelectElement) {
      this.iniciarGuia(Number(t.value) || 0);
    } else if (t.closest('[data-diag="nivel"]')) {
      this.nuevaFalla();
    }
  }

  private clicControl(ctl: HTMLElement): void {
    const dev = ctl.dataset['dev'] ?? '';
    if (ctl.getAttribute('aria-disabled') === 'true') {
      if (ctl.dataset['ctl'] === 'rearmar') this.registrar(this.sim.puedeRearmar(dev).motivo);
      return;
    }
    switch (ctl.dataset['ctl']) {
      case 'pulsador':
        if (this.ignorarClick.delete(dev) && !this.retener) return;
        if (this.retener) this.alternarRetenido(dev);
        else this.pulso(dev);
        return;
      case 'interruptor': {
        const on = !this.sim.inputs.breakersOn.has(dev);
        this.sim.interruptor(on, dev);
        this.registrar(on ? `-${dev} cerrado` : `-${dev} abierto`);
        this.accionUsuario();
        return;
      }
      case 'rearmar': {
        // Si no se puede, el motor genérico deja el motivo en el registro de eventos.
        this.sim.rearmar(dev);
        this.guia?.hechos.add(`rearmar:${dev}`);
        this.accionUsuario();
        return;
      }
      case 'sobrecarga':
        this.sim.sobrecarga(!this.sim.inputs.overloadCondition);
        this.accionUsuario();
        return;
      case 'red': {
        const on = !this.sim.inputs.supplyOn;
        this.sim.red(on);
        this.registrar(on ? 'Retorno de la red' : 'Corte de red: falta la energía');
        this.accionUsuario();
        return;
      }
      case 'fase': {
        const f = (ctl.dataset['fase'] ?? 'L3') as Fase;
        const perdida = !this.sim.inputs.lostPhases.has(f);
        this.sim.fase(f, perdida);
        this.registrar(perdida ? `Pérdida de la fase ${f} aguas arriba` : `Fase ${f} restablecida`);
        this.accionUsuario();
        return;
      }
      case 'reiniciar':
        // Conserva la avería (la oculta del diagnóstico o la elegida a la vista): solo vuelve al reposo.
        this.reiniciar(true);
        return;
      case 'limpiar-log':
        $(this, '[data-sim-log]')?.replaceChildren();
        return;
      case 'paso-auto':
        this.pasoAuto();
        return;
      case 'reiniciar-guia':
        this.iniciarGuia(Number($<HTMLSelectElement>(this, 'select[data-ctl="escenario"]')?.value ?? 0) || 0);
        return;
    }
  }

  private clicDiag(el: HTMLElement): void {
    if (el.dataset['diag'] === 'nueva') this.nuevaFalla();
    else if (el.dataset['diag'] === 'revelar') this.cerrarDiagnostico(false);
  }

  /* ---------------------------------------------------------------- acciones */

  private presionar(dev: string): void {
    this.pulsos.delete(dev);
    this.sim.pulsar(dev, true);
    this.accionUsuario();
  }

  /** Suelta el pulsador; si se mantuvo menos de 300 ms de simulación, lo suelta cuando se cumplan. */
  private soltar(dev: string): void {
    if (!this.sim.inputs.pressed.has(dev)) return;
    const desde = this.tPulsado.get(dev) ?? -Infinity;
    if (this.sim.t - desde < PULSO_MS_ET) {
      this.pulsos.set(dev, desde + PULSO_MS_ET);
      this.arrancar();
      return;
    }
    this.sim.pulsar(dev, false);
    this.guia?.hechos.add(`pulso:${dev}`);
    this.accionUsuario();
  }

  private pulso(dev: string): void {
    this.presionar(dev);
    this.pulsos.set(dev, this.sim.t + PULSO_MS_ET);
    this.arrancar();
  }

  private alternarRetenido(dev: string): void {
    if (this.sim.inputs.pressed.has(dev)) {
      this.sim.pulsar(dev, false);
      this.guia?.hechos.add(`pulso:${dev}`);
      this.accionUsuario();
    } else this.presionar(dev);
  }

  private accionUsuario(): void {
    for (const dev of this.sim.inputs.pressed) if (!this.tPulsado.has(dev)) this.tPulsado.set(dev, this.sim.t);
    for (const dev of [...this.tPulsado.keys()]) if (!this.sim.inputs.pressed.has(dev)) this.tPulsado.delete(dev);
    this.revisarGuia();
    this.pintar();
    this.arrancar();
  }

  /** Mientras se arrastra solo cambia el rótulo; el ajuste se aplica al soltar (evento «change»). */
  private ajustarK4(ms: number, fin: boolean): void {
    texto($(this, 'output[data-out="k4"]'), `${coma(ms / 1000)} s`);
    $(this, 'input[data-ctl="k4"]')?.setAttribute('aria-valuetext', `${coma(ms / 1000)} segundos`);
    if (!fin) return;
    this.sim.ajustarTemporizador(ms);
    this.rotuloK4();
    this.accionUsuario();
  }

  /** El rótulo del temporizador en el esquema de mando sigue al ajuste («6 s», «3,5 s»). */
  private rotuloK4(): void {
    const rot = $(this, `[data-lienzo="mando"] [data-load="${this.sim.roles.temporizador}"] .iec-rotulo`);
    texto(rot, `${coma(this.sim.ajusteK4Ms / 1000).replace(/,0$/, '')} s`);
  }

  private ajustarF2(a: number, fin: boolean): void {
    const v = normalizarAjusteF2(a);
    texto($(this, 'output[data-out="f2"]'), `${coma(v)} A`);
    $(this, 'input[data-ctl="f2"]')?.setAttribute('aria-valuetext', `${coma(v)} amperios`);
    if (!fin) return;
    this.sim.ajustarTermico(v);
    this.accionUsuario();
  }

  /** Vuelve los ajustes a los del circuito (6 s, In/√3, carga nominal) y sus controles. */
  private ajustesPorDefecto(): void {
    const k4 = this.cfg.netlist.devices[this.sim.roles.temporizador]?.presetMs ?? TEMPORIZADOR.defectoMs;
    const f2 = Math.round(AJUSTE_CORRECTO_A * 10) / 10;
    const rk4 = $<HTMLInputElement>(this, 'input[data-ctl="k4"]');
    if (rk4) rk4.value = String(k4 / 1000);
    const rf2 = $<HTMLInputElement>(this, 'input[data-ctl="f2"]');
    if (rf2) rf2.value = String(f2);
    const nom = $<HTMLInputElement>(this, 'input[data-ctl="carga"][value="nominal"]');
    if (nom) nom.checked = true;
    this.sim.ajustarTemporizador(k4);
    this.sim.ajustarTermico(f2);
    this.sim.cambiarCarga('nominal');
    this.ajustarK4(k4, false);
    this.ajustarF2(f2, false);
    this.rotuloK4();
  }

  private reiniciar(conservarFallas = false): void {
    this.pulsos.clear();
    this.punteros.clear();
    this.teclas.clear();
    this.tPulsado.clear();
    this.sim.reiniciar(conservarFallas);
    this.inicioVentana = 0;
    this.ultimoEvento = undefined;
    if (!conservarFallas) {
      this.averia = -1;
      const sel = $<HTMLSelectElement>(this, 'select[data-ctl="averia"]');
      if (sel) sel.value = '';
      texto($(this, '[data-averia-nota]'), '');
    }
    this.registrar('Circuito reiniciado: red presente, -Q1 cerrado, motor detenido');
    this.pintar(true);
  }

  private ponerAveria(i: number): void {
    const f = this.cfg.fallas[i];
    this.sim.quitarFallas();
    this.averia = -1;
    if (f) {
      const err = this.sim.ponerFalla(f.objetivo, f.tipo);
      if (err) this.registrar(err);
      else {
        this.averia = i;
        this.registrar(`Avería a la vista: ${f.etiqueta}`);
      }
    } else this.registrar('Sin averías');
    texto($(this, '[data-averia-nota]'), f ? `${f.sintoma} ${f.explicacion}` : '');
    this.accionUsuario();
    this.pintar(true);
  }

  /* ---------------------------------------------------------------- bucle */

  private arrancar(): void {
    if (this.raf) return;
    this.tPrev = performance.now();
    this.raf = requestAnimationFrame((t) => this.tick(t));
  }

  private tick(ahora: number): void {
    this.raf = 0;
    const dtReal = Math.min(100, Math.max(0, ahora - this.tPrev));
    this.tPrev = ahora;
    let dt = dtReal * (this.lenta ? 0.1 : 1);
    // Pulsos breves: se sueltan en su instante exacto de simulación.
    for (let k = 0; k < 4 && dt > 0; k++) {
      let prox: [string, number] | null = null;
      for (const p of this.pulsos) if (!prox || p[1] < prox[1]) prox = p;
      if (!prox || prox[1] > this.sim.t + dt) break;
      const h = Math.max(0, prox[1] - this.sim.t);
      this.sim.avanzar(h);
      dt -= h;
      this.pulsos.delete(prox[0]);
      this.sim.pulsar(prox[0], false);
      this.guia?.hechos.add(`pulso:${prox[0]}`);
      this.tPulsado.delete(prox[0]);
    }
    if (dt > 0) this.sim.avanzar(dt);
    this.revisarGuia();
    this.pintar();
    // Con el motor conectado el tiempo sigue corriendo (la gráfica muestra la corriente de régimen).
    const conectado = this.dataset['estado'] === 'marcha' || this.dataset['estado'] === 'aviso';
    if (this.sim.ocupado() || this.pulsos.size > 0 || conectado) this.raf = requestAnimationFrame((t) => this.tick(t));
  }

  /* ---------------------------------------------------------------- pintar */

  private pintar(forzar = false): void {
    const v = this.sim.vista();
    const r = this.sim.roles;
    this.volcarEventos();
    texto($(this, '[data-sim-reloj]'), `t = ${tiempoTexto(this.sim.t)}`);
    this.dataset['etapa'] = v.etapa;
    // La ventana de la gráfica empieza con cada arranque.
    if (this.etapaPrev === 'detenido' && v.etapa !== 'detenido' && this.sim.t - this.inicioVentana > 2000) this.inicioVentana = Math.max(0, this.sim.t - 1000);
    this.etapaPrev = v.etapa;
    this.dataset['estado'] = v.etapa === 'falla' ? 'falla' : v.calorDev >= 1 ? 'aviso' : v.etapa === 'detenido' ? 'parado' : 'marcha';
    for (const li of $$(this, '[data-et-etapa]')) {
      const actual = li.dataset['etEtapa'] === v.etapa;
      if (actual) li.setAttribute('aria-current', 'step');
      else li.removeAttribute('aria-current');
      texto($(li, '[data-et-actual]'), actual ? ' (etapa actual)' : '');
    }
    // Línea de estado (aria-live): solo cuando cambia la etapa o un contactor.
    const anuncio = textoEstado(v, r, v.v.potencia?.texto ?? '', false);
    if (anuncio !== this.anuncio || forzar) {
      this.anuncio = anuncio;
      texto($(this, '[data-sim-estado-texto]'), anuncio);
    }
    this.pintarMotor(v);
    this.pintarIndicadores(v);
    this.pintarControles(v);
    // Con «reducir movimiento», la gráfica se redibuja dos veces por segundo en vez de en cada cuadro.
    const ahora = performance.now();
    if (forzar || !this.reducido || ahora - this.tGrafica > 500) {
      this.tGrafica = ahora;
      this.pintarGrafica(v);
    }
    const firma = [
      this.vista, this.modo, this.averia, [...v.v.liveNodes].join(), [...v.v.currentNodes].join(), [...v.v.actuated].join(),
      [...v.v.energized].join(), [...v.v.conducen].join(), v.etapaMotor, JSON.stringify(v.cerrados), v.q1Disparado,
      [...this.sim.inputs.lostPhases].join(), this.sim.inputs.supplyOn, [...this.sim.inputs.breakersOn].join(),
    ].join('|');
    if (firma !== this.firma || forzar) {
      this.firma = firma;
      this.pintarMando(v);
      this.pintarPotencia(v);
    }
  }

  private pintarMotor(v: VistaET): void {
    const m = this.sim.roles.motor;
    const estado: Record<VistaET['etapa'], string> = {
      detenido: Math.abs(v.velocidad) > 0.02 ? 'girando por inercia' : 'detenido',
      estrella: 'en estrella',
      conmutacion: 'en conmutación',
      triangulo: 'en triángulo',
      falla: v.etapaMotor === 'dos-fases' ? 'en dos fases' : 'en falla',
    };
    texto($(this, '[data-motor-estado]'), `-${m} ${estado[v.etapa]}`);
    const pct = Math.round(Math.abs(v.velocidad) * 100);
    texto($(this, '[data-motor-rpm]'), `${v.rpm} r/min (${pct} %)`);
    $(this, '[data-barra-vel]')?.style.setProperty('--v', String(Math.min(1, Math.abs(v.velocidad))));
    texto($(this, '[data-i-linea]'), `${coma(v.corrienteA)} A (${coma(v.corriente)} × In)`);
    texto($(this, '[data-i-f2]'), `${coma(v.iF2)} A${v.corriente > 0 ? (v.enTriangulo ? ' (línea / √3)' : ' (= línea)') : ''}`);
    const k = v.k4;
    texto(
      $(this, '[data-k4]'),
      k.contando ? `cuenta ${coma(k.transcurridoMs / 1000)} s de ${coma(k.presetMs / 1000)} s` : k.cumplido && k.energizado ? `tiempo cumplido (${coma(k.presetMs / 1000)} s)` : `en reposo (${coma(k.presetMs / 1000)} s)`,
    );
  }

  private pintarIndicadores(v: VistaET): void {
    const f2 = $(this, '[data-calor="f2"]');
    if (f2) {
      const r = v.f2Disparado ? this.sim.puedeRearmar(this.sim.roles.termico) : null;
      f2.dataset['nivel'] = v.f2Disparado ? 'disparado' : v.calorF2 > 0.005 ? 'calentando' : 'normal';
      texto(
        $(f2, '[data-valor]'),
        v.f2Disparado ? (r?.ok ? 'disparado: ya se puede rearmar' : `disparado: se enfría (${coma((r?.faltaMs ?? 0) / 1000)} s)`) : v.calorF2 > 0.005 ? `calentando (${Math.round(v.calorF2 * 100)} % del disparo)` : 'frío',
      );
      $(f2, '[data-barra]')?.style.setProperty('--v', String(Math.min(1, v.calorF2)));
    }
    const dev = $(this, '[data-calor="dev"]');
    if (dev) {
      dev.dataset['nivel'] = v.calorDev >= 1 ? 'disparado' : v.calorDev > 0.005 ? 'calentando' : 'normal';
      texto(
        $(dev, '[data-valor]'),
        v.calorDev >= 1 ? `¡sobrecalentados! (${Math.round(v.calorDev * 100)} % del límite)` : v.calorDev > 0.005 ? `${Math.round(v.calorDev * 100)} % del límite` : 'temperatura normal',
      );
      $(dev, '[data-barra]')?.style.setProperty('--v', String(Math.min(1, v.calorDev / 2)));
    }
  }

  private pintarControles(v: VistaET): void {
    const inp = this.sim.inputs;
    for (const b of $$(this, '[data-ctl="pulsador"]')) {
      const on = inp.pressed.has(b.dataset['dev'] ?? '');
      alternar(b, 'is-pulsado', on);
      if (this.retener) b.setAttribute('aria-pressed', String(on));
      else b.removeAttribute('aria-pressed');
    }
    const q = this.sim.roles.interruptor;
    for (const b of $$(this, `[data-ctl="interruptor"]`)) {
      const cerrado = inp.breakersOn.has(q);
      b.setAttribute('aria-pressed', String(cerrado));
      texto($(b, '[data-pos]'), cerrado ? 'I' : '0');
    }
    for (const b of $$(this, '[data-ctl="rearmar"]')) {
      const dev = b.dataset['dev'] ?? '';
      if (dev === q) b.hidden = !v.q1Disparado;
      else b.setAttribute('aria-disabled', String(!(v.f2Disparado && this.sim.puedeRearmar(dev).ok)));
    }
    $(this, '[data-ctl="sobrecarga"]')?.setAttribute('aria-pressed', String(inp.overloadCondition));
    $(this, '[data-ctl="red"]')?.setAttribute('aria-pressed', String(!inp.supplyOn));
    for (const b of $$(this, '[data-ctl="fase"]')) b.setAttribute('aria-pressed', String(inp.lostPhases.has((b.dataset['fase'] ?? 'L1') as Fase)));
  }

  private pintarMando(v: VistaET): void {
    const d = this.d;
    const fisico = this.modo === 'diagnostico';
    const corriente: ReadonlySet<string> = fisico ? VACIO : v.v.currentNodes;
    const vivos: ReadonlySet<string> = fisico ? VACIO : this.vista === 'potencial' ? v.v.liveNodes : v.v.currentNodes;
    for (const [nodo, els] of d.nodos) {
      const c = corriente.has(nodo);
      for (const el of els) {
        alternar(el, 'is-current', c);
        alternar(el, 'is-live', !c && vivos.has(nodo));
      }
    }
    const averia = this.modo === 'libre' ? this.cfg.fallas[this.averia] : undefined;
    for (const e of d.els) {
      const conduce = v.v.conducen.has(e.id);
      alternar(e.el, 'is-actuated', v.v.actuated.has(e.id));
      const va = vivos.has(e.a);
      const vb = vivos.has(e.b);
      const pasa = va && vb && conduce;
      const cur = pasa && corriente.has(e.a) && corriente.has(e.b);
      alternar(e.el, 'is-current', cur);
      alternar(e.el, 'is-live', pasa && !cur);
      alternar(e.el, 'is-live-a', !pasa && va);
      alternar(e.el, 'is-live-b', !pasa && vb);
      alternar(e.el, 'has-fault', !fisico && (averia?.objetivo === e.id || v.v.fundidos.has(e.id)));
    }
    for (const c of d.cargas) {
      const on = v.v.energized.has(c.id);
      alternar(c.el, 'is-on', on);
      alternar(c.el, 'is-current', on && corriente.has(c.a));
      alternar(c.el, 'is-live-a', !on && vivos.has(c.a));
      alternar(c.el, 'has-fault', averia?.objetivo === c.id && averia.tipo === 'bobina-abierta');
    }
  }

  private pintarPotencia(v: VistaET): void {
    const d = this.d;
    if (!d.potNodos.size && !d.polos.length) return;
    const s = this.sim;
    const r = s.roles;
    const fisico = this.modo === 'diagnostico';
    const pot = this.vista === 'potencial';
    const perdidas = fasesPerdidas(s.inputs, s.faults);
    const redOk = s.inputs.supplyOn && !s.s.blown.has('red');
    const red: Record<Fase, boolean> = { L1: redOk && !perdidas.has('L1'), L2: redOk && !perdidas.has('L2'), L3: redOk && !perdidas.has('L3') };
    const arriba = fasesAguasArriba(s.n, s.s, s.inputs, s.faults, s.op);
    const cerrado = (tag: string) => s.s.coils[tag] === true || contactorRetenido(s.faults, tag);
    const k1 = cerrado(r.linea);
    const k2 = cerrado(r.estrella);
    const k3 = cerrado(r.triangulo);
    const T: Record<Fase, boolean> = { L1: k1 && arriba.L1, L2: k1 && arriba.L2, L3: k1 && arriba.L3 };
    // -K3: T1 → W2, T2 → U2, T3 → V2.
    const fin: Record<string, boolean> = { U2: k3 && T.L2, V2: k3 && T.L3, W2: k3 && T.L1 };
    const gira = !fisico && (v.etapaMotor === 'estrella' || v.etapaMotor === 'triangulo' || v.etapaMotor === 'dos-fases');
    const marcar = (els: readonly Element[] | undefined, vivo: boolean, corriente: boolean) => {
      for (const el of els ?? []) {
        alternar(el, 'is-current', !fisico && corriente);
        alternar(el, 'is-live', !fisico && !corriente && vivo && pot);
      }
    };
    for (const [id, els] of d.potNodos) {
      let m = /^pot:(L[123])$/.exec(id);
      if (m) {
        const f = m[1] as Fase;
        marcar(els, red[f], gira && T[f]);
        continue;
      }
      m = /^pot:(L[123]):/.exec(id);
      if (m) {
        const f = m[1] as Fase;
        marcar(els, arriba[f], gira && T[f]);
        continue;
      }
      m = /^pot:(?:T([123])|([UVW])1)$/.exec(id);
      if (m) {
        const f = FASES[m[1] ? Number(m[1]) - 1 : 'UVW'.indexOf(m[2] ?? 'U')] ?? 'L1';
        marcar(els, T[f], gira && T[f]);
        continue;
      }
      m = /^pot:([UVW]2)$/.exec(id);
      if (m) {
        marcar(els, fin[m[1] ?? ''] ?? false, gira && ((k2 && v.etapaMotor !== 'triangulo') || (fin[m[1] ?? ''] ?? false)));
        continue;
      }
      if (id === 'pot:estrella') marcar(els, false, gira && k2);
    }
    const q = r.interruptor;
    const qCerrado = s.inputs.breakersOn.has(q) && !v.q1Disparado;
    const poloK2: Record<Fase, string> = { L1: 'U2', L2: 'V2', L3: 'W2' };
    for (const p of d.polos) {
      let antes = false;
      let cerradoP = false;
      let corriente = false;
      if (p.dev === q) {
        antes = red[p.fase];
        cerradoP = qCerrado;
        corriente = gira && T[p.fase];
      } else if (p.dev === r.linea) {
        antes = arriba[p.fase];
        cerradoP = k1;
        corriente = gira && T[p.fase];
      } else if (p.dev === r.termico) {
        antes = T[p.fase];
        cerradoP = true;
        corriente = gira && T[p.fase];
      } else if (p.dev === r.triangulo) {
        antes = T[p.fase];
        cerradoP = k3;
        corriente = gira && k3 && T[p.fase];
      } else if (p.dev === r.estrella) {
        antes = fin[poloK2[p.fase]] ?? false;
        cerradoP = k2;
        corriente = gira && k2;
      }
      const despues = cerradoP && antes;
      alternar(p.el, 'is-actuated', cerradoP && p.dev !== r.termico);
      alternar(p.el, 'is-current', !fisico && corriente && cerradoP);
      alternar(p.el, 'is-live', !fisico && !corriente && despues && pot);
      alternar(p.el, 'is-live-a', !fisico && !despues && antes && pot);
      const averia = this.modo === 'libre' ? this.cfg.fallas[this.averia] : undefined;
      alternar(p.el, 'has-fault', averia?.objetivo === p.dev);
    }
    const averiaFase = this.modo === 'libre' ? this.cfg.fallas[this.averia] : undefined;
    for (const [id, els] of d.potNodos) {
      const f = /^pot:(L[123])$/.exec(id)?.[1];
      if (f) for (const el of els) alternar(el, 'has-fault', averiaFase?.objetivo === f || s.inputs.lostPhases.has(f as Fase));
    }
    for (const el of d.motor) {
      alternar(el, 'is-on', gira);
      alternar(el, 'is-current', gira);
    }
  }

  private pintarGrafica(v: VistaET): void {
    const svg = $<SVGSVGElement>(this, 'svg[data-grafica]');
    if (!svg) return;
    const t = this.sim.t;
    const t0 = t - this.inicioVentana > VENTANA_MS ? t - VENTANA_MS : this.inicioVentana;
    const t1 = t0 + VENTANA_MS;
    const x = (ms: number) => G.x0 + ((ms - t0) / VENTANA_MS) * (G.x1 - G.x0);
    const y = (i: number) => G.y1 - (Math.min(i, G.max) / G.max) * (G.y1 - G.y0);
    const H: Muestra[] = this.sim.historia.filter((m) => m.t >= t0 - MUESTRA_ANTES && m.t <= t1);
    const pts = H.map((m) => `${x(Math.max(m.t, t0)).toFixed(1)},${y(m.i).toFixed(1)}`).join(' ');
    $(svg, '[data-traza]')?.setAttribute('points', pts);
    const r = this.sim.roles;
    const carril = (tag: string, k: 'k1' | 'k2' | 'k3') => {
      let dd = '';
      let ini: number | null = null;
      H.forEach((m, i) => {
        if (m[k] && ini === null) ini = Math.max(m.t, t0);
        const sig = H[i + 1];
        if (ini !== null && (!m[k] || !sig)) {
          const a = x(ini);
          const b = Math.max(a + 1, x(m.t));
          dd += `M${a.toFixed(1)} ${CARRIL_Y[k]}h${(b - a).toFixed(1)}v12h${(a - b).toFixed(1)}z`;
          ini = null;
        }
      });
      $(svg, `[data-carril="${tag}"] [data-carril-on]`)?.setAttribute('d', dd);
    };
    carril(r.estrella, 'k2');
    carril(r.linea, 'k1');
    carril(r.triangulo, 'k3');
    const ejes = $(svg, '[data-ejes]');
    const clave = String(Math.round(t0 / 1000));
    if (ejes && ejes.getAttribute('data-t0') !== clave) {
      ejes.setAttribute('data-t0', clave);
      const ns = 'http://www.w3.org/2000/svg';
      const hijos: Element[] = [];
      for (let s = Math.ceil(t0 / 5000) * 5; s * 1000 <= t1; s += 5) {
        const tx = document.createElementNS(ns, 'text');
        tx.setAttribute('x', x(s * 1000).toFixed(1));
        tx.setAttribute('y', '226');
        tx.setAttribute('text-anchor', 'middle');
        tx.textContent = `${s} s`;
        hijos.push(tx);
      }
      ejes.replaceChildren(...hijos);
    }
    const p = v.pico;
    texto(
      $(this, '[data-pico]'),
      p
        ? `Último pico de conmutación: ${coma(p.valor)} × In (${coma(p.valor * MOTOR.In, 0)} A) con el motor al ${Math.round(p.vel * 100)} % de velocidad. Arranque directo: ≈ 6 × In.`
        : this.sim.historia.some((m) => m.i > 0)
          ? 'Todavía no hubo conmutación a triángulo. La línea discontinua es la corriente de un arranque directo (≈ 6 × In).'
          : 'Pulsa Marcha para ver la secuencia. La línea discontinua es la corriente de un arranque directo (≈ 6 × In).',
    );
  }

  /* ---------------------------------------------------------------- registro */

  private volcarEventos(): void {
    const evs = this.sim.s.events;
    let desde = 0;
    if (this.ultimoEvento) {
      const k = evs.lastIndexOf(this.ultimoEvento);
      desde = k >= 0 ? k + 1 : 0;
    }
    const nuevos = evs.slice(desde);
    if (!nuevos.length) return;
    this.ultimoEvento = evs[evs.length - 1];
    const ocultar = this.modo === 'diagnostico';
    for (const e of nuevos) {
      if (ocultar && e.tipo === 'aviso' && /^(?:Avería|Sin averías)/.test(e.texto)) continue;
      this.registrar(e.texto, e.tipo, e.t);
    }
  }

  private registrar(msg: string, tipo = 'info', t = this.sim.t): void {
    const log = $(this, '[data-sim-log]');
    if (!log) return;
    const li = document.createElement('li');
    li.dataset['tipo'] = tipo;
    const ts = document.createElement('span');
    ts.className = 'sim-log-t';
    ts.textContent = `${tiempoTexto(t)} — `;
    li.append(ts, msg.replace(/\.$/, ''));
    log.append(li);
    while (log.children.length > MAX_LOG) log.firstElementChild?.remove();
    const caja = log.parentElement;
    if (caja) caja.scrollTop = caja.scrollHeight;
  }

  /* ---------------------------------------------------------------- modos */

  private cambiarModo(m: ModoET, semilla?: string): void {
    if (!this.cfg.modos.includes(m)) return;
    this.modo = m;
    this.dataset['modo'] = m;
    const radio = $<HTMLInputElement>(this, `input[data-ctl="modo"][value="${m}"]`);
    if (radio) radio.checked = true;
    for (const el of $$(this, '[data-panel-modo]')) el.hidden = el.dataset['panelModo'] !== m;
    for (const el of $$(this, '[data-solo-libre]')) el.hidden = m !== 'libre';
    this.guia = null;
    this.diag = null;
    if (m !== 'libre') this.ajustesPorDefecto();
    if (m === 'guiado') this.iniciarGuia(Number($<HTMLSelectElement>(this, 'select[data-ctl="escenario"]')?.value ?? 0) || 0);
    else if (m === 'diagnostico') this.nuevaFalla(semilla);
    else this.reiniciar();
  }

  /* ---------------------------------------------------------------- guiado */

  private iniciarGuia(i: number): void {
    const esc = this.cfg.escenarios[i] ?? this.cfg.escenarios[0];
    const lista = $(this, '[data-guia-pasos]');
    if (!esc || !lista) return;
    this.guia = null;
    this.ajustesPorDefecto();
    this.reiniciar();
    this.guia = { esc, i: 0, t0: this.sim.t, ev: this.sim.s.events.length, hechos: new Set(), fin: false };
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
    g.t0 = this.sim.t;
    g.ev = this.sim.s.events.length;
    g.hechos.clear();
    const p = g.esc.pasos[g.i];
    if (p) {
      const a = parsearAccion(p.accion);
      if (!('error' in a) && (a.tipo === 'falla' || a.tipo === 'reparar' || a.tipo === 'observar')) {
        if (a.tipo !== 'observar') {
          const err = this.sim.accion(p.accion);
          this.registrar(err ?? textoAccion(p.accion));
        }
        g.hechos.add('auto');
      }
    }
    this.pintarGuia('');
    this.pintar(true);
    this.revisarGuia();
    this.arrancar();
  }

  private accionHecha(a: Accion, g: Guia): boolean {
    const inp = this.sim.inputs;
    switch (a.tipo) {
      case 'pulsar':
        return inp.pressed.has(a.dev);
      case 'soltar':
        return !inp.pressed.has(a.dev);
      case 'pulso':
        return g.hechos.has(`pulso:${a.dev}`);
      case 'esperar':
        return this.sim.t - g.t0 >= a.ms - 0.5;
      case 'rearmar':
        return g.hechos.has(`rearmar:${a.dev}`);
      case 'abrir':
        return !inp.breakersOn.has(a.dev);
      case 'cerrar':
        return inp.breakersOn.has(a.dev);
      case 'red':
        return inp.supplyOn === a.on;
      case 'fase':
        return inp.lostPhases.has(a.fase) === a.perdida;
      case 'sobrecarga':
        return inp.overloadCondition === a.on;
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
      const eventos = this.sim.s.events.slice(Math.min(g.ev, this.sim.s.events.length));
      const fallos: string[] = [];
      for (const [clave, esperado] of Object.entries(p.espera)) {
        const o = this.sim.observar(clave, eventos);
        if (!o.coincide(esperado)) fallos.push(`${/^[A-Za-z]\d+$/.test(clave) ? `-${clave}` : clave}: se esperaba «${o.describe(esperado)}» y está «${o.texto}»`);
      }
      if (fallos.length) {
        this.pintarGuia(a.tipo === 'esperar' || a.tipo === 'pulso' || a.tipo === 'pulsar' ? '' : `Aún no: ${fallos.join('; ')}.`);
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

  /** «Hazlo por mí»: aplica la acción del paso actual (útil con teclado o lector de pantalla). */
  private pasoAuto(): void {
    const g = this.guia;
    const p = g?.esc.pasos[g.i];
    if (!g || !p || g.fin) return;
    const a = parsearAccion(p.accion);
    if ('error' in a) return;
    if (a.tipo === 'esperar') this.sim.avanzar(Math.max(0, a.ms - (this.sim.t - g.t0)));
    else if (a.tipo === 'pulsar') this.presionar(a.dev);
    else if (a.tipo === 'soltar') {
      this.pulsos.delete(a.dev);
      this.sim.pulsar(a.dev, false);
    } else {
      const err = this.sim.accion(p.accion);
      if (err) this.registrar(err);
      if (a.tipo === 'pulso') g.hechos.add(`pulso:${a.dev}`);
      if (a.tipo === 'rearmar') g.hechos.add(`rearmar:${a.dev}`);
    }
    this.accionUsuario();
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

  /* ---------------------------------------------------------------- diagnóstico */

  private nuevaFalla(semilla?: string): void {
    const nivelSel = $<HTMLSelectElement>(this, 'select[data-diag="nivel"]');
    const nivel = nivelSel?.value ?? '';
    const sem = semilla ?? String(Math.floor(1000 + Math.random() * 9000));
    const falla = elegirFalla(this.cfg.fallas, sem, nivel || undefined);
    if (!falla) return;
    this.ajustesPorDefecto();
    this.sim.reiniciar();
    this.sim.ponerFalla(falla.objetivo, falla.tipo);
    this.inicioVentana = 0;
    this.diag = { falla, semilla: sem, intentos: 0, resuelto: false };
    texto($(this, '[data-diag="sintoma"]'), falla.sintoma);
    texto($(this, '[data-diag="semilla"]'), sem);
    texto($(this, '[data-diag="nivel-actual"]'), NIVEL[falla.nivel]);
    const enlace = $<HTMLAnchorElement>(this, 'a[data-diag="enlace"]');
    if (enlace) enlace.href = `?semilla=${encodeURIComponent(sem)}`;
    const sel = $<HTMLSelectElement>(this, 'select[data-diag="eleccion"]');
    if (sel) sel.value = '';
    texto($(this, '[data-diag="resultado"]'), '');
    const rev = $(this, '[data-diag="revelar"]');
    if (rev) rev.hidden = true;
    this.registrar(`Nueva avería oculta (semilla ${sem}). El operador reporta: ${falla.sintoma}`);
    this.pintar(true);
  }

  private diagnosticar(): void {
    const dg = this.diag;
    if (!dg || dg.resuelto) return;
    const res = $(this, '[data-diag="resultado"]');
    const val = $<HTMLSelectElement>(this, 'select[data-diag="eleccion"]')?.value ?? '';
    const elegida = val === '' ? undefined : this.cfg.fallas[Number(val)];
    if (!elegida) {
      texto(res, 'Elige una causa de la lista.');
      return;
    }
    dg.intentos++;
    if (elegida.objetivo === dg.falla.objetivo && elegida.tipo === dg.falla.tipo) {
      this.cerrarDiagnostico(true);
      return;
    }
    texto(res, `No es «${elegida.etiqueta}». Vuelve a operar el circuito y compara lo que ves con lo que haría esa avería.`);
    if (dg.intentos >= 2) {
      const rev = $(this, '[data-diag="revelar"]');
      if (rev) rev.hidden = false;
    }
    this.registrar(`Diagnóstico incorrecto: ${elegida.etiqueta}`);
  }

  private cerrarDiagnostico(acierto: boolean): void {
    const dg = this.diag;
    if (!dg) return;
    dg.resuelto = true;
    const f = dg.falla;
    const res = $(this, '[data-diag="resultado"]');
    if (res) {
      res.replaceChildren();
      const p1 = document.createElement('p');
      const fuerte = document.createElement('strong');
      fuerte.textContent = acierto ? (dg.intentos === 1 ? '¡Correcto al primer intento! ' : '¡Correcto! ') : 'Solución: ';
      p1.append(fuerte, `${f.etiqueta} (${f.id}). ${f.explicacion}`);
      res.append(p1);
      if (f.medicionClave) {
        const p2 = document.createElement('p');
        p2.textContent = `Medición clave: ${f.medicionClave}.`;
        res.append(p2);
      }
    }
    const rev = $(this, '[data-diag="revelar"]');
    if (rev) rev.hidden = true;
    this.registrar(acierto ? `Diagnóstico correcto: ${f.etiqueta}` : `Avería revelada: ${f.etiqueta}`);
    window.dispatchEvent(new CustomEvent('progreso:diagnostico', { detail: { simulador: this.cfg.id, acierto } }));
  }
}

/** Margen (ms) para que la traza arranque en el borde izquierdo de la ventana. */
const MUESTRA_ANTES = 100;

if (!customElements.get('sim-estrella-triangulo')) customElements.define('sim-estrella-triangulo', SimEstrellaTriangulo);
