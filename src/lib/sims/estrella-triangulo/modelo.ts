/**
 * SIM-04 · Modelo del arranque estrella–triángulo (puro, determinista, ejecutable en Node).
 *
 * El mando, los temporizadores, las fallas y la mecánica del motor son los del motor genérico
 * (src/lib/ladder: engine + plantilla de potencia «estrella-triangulo»). Este módulo añade lo que
 * SIM-04 necesita encima, sin tocar el motor compartido:
 *
 *  - ajuste del temporizador -K4 (1…15 s) en caliente: una copia de la netlist con otro `presetMs`;
 *  - carga mecánica (ligera, nominal, pesada) → `OpcionesSim.carga`;
 *  - ajuste de -F2 EN AMPERIOS con un modelo térmico propio: -F2 está en los devanados, así que lleva
 *    la corriente de línea en estrella y la de línea / √3 en triángulo. Con el ajuste correcto
 *    (In/√3 ≈ 0,58·In) dispara EXACTAMENTE como el motor genérico (mismas tasas por causa);
 *    ajustado más alto tarda más o no dispara; ajustado más bajo dispara en marcha normal;
 *  - «imagen térmica» de los devanados: la misma ley con el ajuste correcto (0,8 × la tasa de -F2):
 *    con -F2 bien ajustado nunca pasan del 80 %; con -F2 a In se sobrecalientan sin disparo;
 *  - historial de corriente, velocidad y contactores para la gráfica, y textos de estado.
 *
 * Modelo didáctico, valores aproximados (ver docs/plan/contenido.md §7, SIM-04).
 */
import type { FaultKind, Faults, Inputs, Netlist, SimEvent } from '../../ladder/types.ts';
import {
  PULSO_MS, entradasIniciales, estadoPotencia, extra, initialState, nextEventIn, puedeRearmar, rearmar, rolesPotencia, settle, step, view,
} from '../../ladder/engine.ts';
import type { EstadoSim, OpcionesSim, Rearmable, VistaSim } from '../../ladder/engine.ts';
import { SIN_FALLAS, conFalla, contactorRetenido, validarFalla } from '../../ladder/faults.ts';
import { aplicarAccion, comprobarAccion, observar, parsearAccion } from '../../ladder/escenarios.ts';
import type { FallaCatalogo, Observacion, PasoEscenario, Sesion, Valor } from '../../ladder/escenarios.ts';
import { corrienteDirecta, corrienteEstrella } from '../../ladder/power/comun.ts';
import type { Carga, EtapaMotor, ResultadoPotencia } from '../../ladder/power/comun.ts';

/* ------------------------------------------------------------------ datos del modelo */

/** Motor del ejemplo (dato de placa): 10 HP, 230 V en triángulo, 28 A; 4 polos a 60 Hz. */
export const MOTOR = { hp: 10, kw: 7.5, tension: 230, In: 28, nsRpm: 1800 } as const;
export const RAIZ3 = Math.sqrt(3);
/** Ajuste correcto de -F2 en los devanados: In / √3 ≈ 0,58 · In (16,2 A). */
export const AJUSTE_CORRECTO_A = MOTOR.In / RAIZ3;
export const TEMPORIZADOR = { minMs: 1000, maxMs: 15000, defectoMs: 6000, pasoMs: 500 } as const;
export const AJUSTE_F2 = { min: 8, max: 32, paso: 0.2 } as const;
export const CARGAS: readonly Carga[] = ['ligera', 'nominal', 'pesada'];

/** Duración de una pulsación breve (clic sin mantener), como el motor genérico. */
export const PULSO_MS_ET = PULSO_MS;
/** Paso máximo de integración (ms) del modelo térmico. */
export const PASO_MAX_MS = 50;
/** Por debajo de 1,05 × su ajuste, -F2 no calienta (zona de no disparo). */
export const UMBRAL_DISPARO = 1.05;
/** Constante de la ley I²: tasa = (r² − 1) / K (por ms). Con r = 2,34 (sobrecarga del modelo) → 4 s. */
export const K_ESTACIONARIO_MS = 17920;
/** Enfriamiento de -F2 (como el motor genérico: 5 s desde el disparo) y de los devanados. */
export const ENFRIAMIENTO_F2_MS = 5000;
export const ENFRIAMIENTO_DEVANADOS_MS = 15000;
/** Los devanados se calientan al 80 % del ritmo de -F2 bien ajustado (el relé dispara antes). */
export const FACTOR_DEVANADOS = 0.8;
export const CALOR_DEVANADOS_MAX = 2;
/** Muestras de la gráfica: una cada 50 ms de simulación, hasta 60 s. */
export const MUESTRA_MS = 50;
export const MAX_MUESTRAS = 1200;
/** Valor (× In) con que la gráfica marca un cortocircuito: fuera de escala. */
export const CORRIENTE_CORTO = 10;

const EPS = 1e-9;

export type EtapaET = 'detenido' | 'estrella' | 'conmutacion' | 'triangulo' | 'falla';
export type CausaCalor = ResultadoPotencia['causaCalor'] | 'ajuste';

export const NOMBRE_ETAPA: Readonly<Record<EtapaET, string>> = {
  detenido: 'Detenido',
  estrella: 'Estrella',
  conmutacion: 'Conmutación',
  triangulo: 'Triángulo',
  falla: 'Falla',
};

export const NOMBRE_CARGA: Readonly<Record<Carga, string>> = { ligera: 'ligera', nominal: 'nominal', pesada: 'pesada' };

export interface Muestra {
  t: number;
  /** Corriente de línea en múltiplos de In (con el pico de conmutación). */
  i: number;
  /** Velocidad (fracción de la síncrona). */
  v: number;
  k1: boolean;
  k2: boolean;
  k3: boolean;
}

export interface Roles {
  interruptor: string;
  linea: string;
  estrella: string;
  triangulo: string;
  termico: string;
  motor: string;
  temporizador: string;
}

export interface VistaET {
  v: VistaSim;
  etapa: EtapaET;
  etapaMotor: EtapaMotor;
  velocidad: number;
  rpm: number;
  /** Corriente de línea (× In, con el pico) y en amperios. */
  corriente: number;
  corrienteA: number;
  /** Corriente que pasa por cada polo de -F2 (A): la de un devanado. */
  iF2: number;
  enTriangulo: boolean;
  calorF2: number;
  calorDev: number;
  f2Disparado: boolean;
  q1Disparado: boolean;
  cerrados: { linea: boolean; estrella: boolean; triangulo: boolean };
  k4: { energizado: boolean; contando: boolean; cumplido: boolean; transcurridoMs: number; presetMs: number };
  pico: { valor: number; vel: number } | null;
  ajusteF2A: number;
  ajusteK4Ms: number;
  carga: Carga;
  texto: string;
}

export interface OpcionesET {
  ajusteK4Ms?: number;
  ajusteF2A?: number;
  carga?: Carga;
  fallas?: readonly FallaCatalogo[];
}

/* ------------------------------------------------------------------ utilidades */

export function coma(x: number, d = 1): string {
  return x.toFixed(d).replace('.', ',').replace(/^-(0(?:,0+)?)$/, '$1');
}

export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

/** Redondea al paso de -F2 (0,2 A) dentro de los límites. */
export function normalizarAjusteF2(a: number): number {
  if (!Number.isFinite(a)) return Math.round(AJUSTE_CORRECTO_A * 10) / 10;
  return Math.round(clamp(a, AJUSTE_F2.min, AJUSTE_F2.max) * 10) / 10;
}

export function normalizarTemporizador(ms: number): number {
  if (!Number.isFinite(ms)) return TEMPORIZADOR.defectoMs;
  return Math.round(clamp(ms, TEMPORIZADOR.minMs, TEMPORIZADOR.maxMs) / 100) * 100;
}

/** Roles del circuito: por la línea `potencia: estrella-triangulo Q1 K1 K2 K3 F2 M1` y el temporizador. */
export function rolesDeNetlist(n: Netlist): Roles {
  const r = rolesPotencia(n);
  const temporizador = Object.entries(n.devices).find(([, d]) => d.kind === 'temporizador-on')?.[0] ?? 'K4';
  return {
    interruptor: r.interruptor ?? 'Q1',
    linea: r.linea ?? 'K1',
    estrella: r.estrella ?? 'K2',
    triangulo: r.triangulo ?? 'K3',
    termico: r.termico ?? 'F2',
    motor: r.motor ?? 'M1',
    temporizador,
  };
}

/** Copia de la netlist con otro retardo para el temporizador. */
export function conRetardo(n: Netlist, tag: string, ms: number): Netlist {
  const d = n.devices[tag];
  if (!d) return n;
  return { ...n, devices: { ...n.devices, [tag]: { ...d, presetMs: ms } } };
}

/**
 * Tasa de calentamiento (fracción del disparo por ms; 0 = no calienta) de un relé que ve `r` veces su
 * ajuste, cuando con el ajuste correcto vería `r0` veces y el motor genérico daría la tasa `cal`
 * (por causa: sobrecarga, dos fases, estrella prolongada, desequilibrio). Sin causa, con el motor
 * conectado en estrella o en triángulo: ley I² con K_ESTACIONARIO_MS. `r` y `r0` se calculan con la
 * corriente de RÉGIMEN (la que tendrá el motor a su velocidad final): el relé tolera el arranque.
 */
export function tasaRele(r: number, r0: number, cal: number, conectado: boolean): number {
  if (!(r > UMBRAL_DISPARO)) return 0;
  if (cal > 0) return r0 > UMBRAL_DISPARO ? (cal * (r * r - 1)) / (r0 * r0 - 1) : cal;
  return conectado ? (r * r - 1) / K_ESTACIONARIO_MS : 0;
}

const TEXTO_CAUSA: Readonly<Record<string, string>> = {
  sobrecarga: 'por sobrecarga',
  'dos-fases': 'por falta de fase',
  'estrella-prolongada': 'por arranque prolongado en estrella',
  desequilibrio: 'por corriente desequilibrada',
  ajuste: 'porque su ajuste es menor que la corriente de los devanados',
};

/* ------------------------------------------------------------------ simulador */

export class SimuladorET {
  readonly base: Netlist;
  readonly roles: Roles;
  readonly catalogo: readonly FallaCatalogo[];
  n: Netlist;
  s: EstadoSim;
  inputs: Inputs;
  faults: Faults = SIN_FALLAS;
  op: OpcionesSim;
  ajusteK4Ms: number;
  ajusteF2A: number;
  calorF2 = 0;
  calorDev = 0;
  historia: Muestra[] = [];
  private avisoDevanados = false;
  private ultimoPico: { valor: number; vel: number; t: number } | null = null;

  constructor(netlist: Netlist, o: OpcionesET = {}) {
    this.base = netlist;
    this.roles = rolesDeNetlist(netlist);
    this.catalogo = o.fallas ?? [];
    const presetBase = netlist.devices[this.roles.temporizador]?.presetMs ?? TEMPORIZADOR.defectoMs;
    this.ajusteK4Ms = normalizarTemporizador(o.ajusteK4Ms ?? presetBase);
    this.ajusteF2A = normalizarAjusteF2(o.ajusteF2A ?? AJUSTE_CORRECTO_A);
    this.op = { carga: o.carga ?? 'nominal' };
    this.n = conRetardo(netlist, this.roles.temporizador, this.ajusteK4Ms);
    this.inputs = entradasIniciales(this.n);
    this.s = settle(this.n, initialState(this.n), this.inputs, this.faults, this.op);
  }

  /** Vuelve al reposo (red presente, -Q1 cerrado, térmicos fríos). Conserva ajustes y fallas si se pide. */
  reiniciar(conservarFallas = false): void {
    if (!conservarFallas) this.faults = SIN_FALLAS;
    this.inputs = entradasIniciales(this.n);
    this.calorF2 = 0;
    this.calorDev = 0;
    this.historia = [];
    this.avisoDevanados = false;
    this.ultimoPico = null;
    this.s = settle(this.n, initialState(this.n), this.inputs, this.faults, this.op);
  }

  get t(): number {
    return this.s.t;
  }

  get carga(): Carga {
    return this.op.carga ?? 'nominal';
  }

  /* -------------------------------------------------------------- entradas */

  private asentar(): void {
    this.s = settle(this.n, this.sincronizado(), this.inputs, this.faults, this.op);
  }

  private evento(tipo: SimEvent['tipo'], texto: string, dev?: string): void {
    const ev: SimEvent = dev === undefined ? { t: this.s.t, tipo, texto } : { t: this.s.t, tipo, dev, texto };
    const events = [...this.s.events, ev];
    this.s = { ...this.s, events: events.length > 500 ? events.slice(events.length - 500) : events };
  }

  pulsar(dev: string, on: boolean): void {
    const p = new Set(this.inputs.pressed);
    if (on) p.add(dev);
    else p.delete(dev);
    this.inputs = { ...this.inputs, pressed: p };
    this.asentar();
  }

  interruptor(on: boolean, tag = this.roles.interruptor): void {
    const b = new Set(this.inputs.breakersOn);
    if (on) b.add(tag);
    else b.delete(tag);
    this.inputs = { ...this.inputs, breakersOn: b };
    this.asentar();
  }

  red(on: boolean): void {
    this.inputs = { ...this.inputs, supplyOn: on };
    this.asentar();
  }

  fase(f: 'L1' | 'L2' | 'L3', perdida: boolean): void {
    const l = new Set(this.inputs.lostPhases);
    if (perdida) l.add(f);
    else l.delete(f);
    this.inputs = { ...this.inputs, lostPhases: l };
    this.asentar();
  }

  sobrecarga(on: boolean): void {
    if (this.inputs.overloadCondition === on) return;
    this.inputs = { ...this.inputs, overloadCondition: on };
    this.evento('aviso', on ? 'Sobrecarga mecánica aplicada al motor' : 'Sobrecarga mecánica retirada', this.roles.motor);
    this.asentar();
  }

  cambiarCarga(c: Carga): void {
    if (c === this.carga) return;
    this.op = { ...this.op, carga: c };
    this.evento('aviso', `Carga del motor: ${NOMBRE_CARGA[c]}`, this.roles.motor);
    this.asentar();
  }

  ajustarTemporizador(ms: number): void {
    const v = normalizarTemporizador(ms);
    if (v === this.ajusteK4Ms) return;
    this.ajusteK4Ms = v;
    this.n = conRetardo(this.base, this.roles.temporizador, v);
    this.evento('aviso', `Temporizador -${this.roles.temporizador} ajustado a ${coma(v / 1000)} s`, this.roles.temporizador);
    this.asentar();
  }

  ajustarTermico(a: number): void {
    const v = normalizarAjusteF2(a);
    if (v === this.ajusteF2A) return;
    this.ajusteF2A = v;
    this.evento('aviso', `Relé térmico -${this.roles.termico} ajustado a ${coma(v)} A`, this.roles.termico);
  }

  ponerFalla(objetivo: string, tipo: FaultKind): string | null {
    const err = validarFalla(this.n, objetivo, tipo);
    if (err) return err;
    this.faults = conFalla(this.faults, objetivo, tipo);
    this.asentar();
    return null;
  }

  quitarFallas(): void {
    this.faults = SIN_FALLAS;
    this.asentar();
  }

  f2Disparado(): boolean {
    return this.s.overloads[this.roles.termico]?.tripped === true;
  }

  puedeRearmar(tag: string): Rearmable {
    return puedeRearmar(this.n, this.sincronizado(), tag, this.faults);
  }

  /** Rearma -F2 (si se enfrió) o -Q1 (si disparó). Devuelve el motivo si no se pudo. */
  rearmar(tag: string): string | null {
    const r = this.puedeRearmar(tag);
    this.s = rearmar(this.n, this.sincronizado(), tag, this.faults);
    if (r.ok && tag === this.roles.termico) this.calorF2 = 0;
    this.asentar();
    return r.ok ? null : r.motivo;
  }

  /* -------------------------------------------------------------- tiempo */

  /** Estado con el calor de -F2 que espera el motor genérico (0 salvo disparado: ahí se enfría solo). */
  private sincronizado(): EstadoSim {
    const f2 = this.roles.termico;
    const o = this.s.overloads[f2];
    if (!o) return this.s;
    const heat = o.tripped ? this.calorF2 : 0;
    if (o.heat === heat) return this.s;
    return { ...this.s, overloads: { ...this.s.overloads, [f2]: { heat, tripped: o.tripped } } };
  }

  private cerrado(tag: string): boolean {
    return this.s.coils[tag] === true || contactorRetenido(this.faults, tag);
  }

  /** Corriente (A) de línea y por -F2, y si los devanados están en triángulo. */
  private corrientes(pot: ResultadoPotencia, xIn: number): { linea: number; f2: number; tri: boolean } {
    const tri = this.cerrado(this.roles.triangulo) && pot.etapa !== 'estrella';
    return { linea: xIn * MOTOR.In, f2: (xIn * MOTOR.In) / (tri ? RAIZ3 : 1), tri };
  }

  /** Corriente de línea de régimen (× In): la que tendrá el motor a su velocidad final en esta conexión. */
  corrienteRegimen(pot: ResultadoPotencia): number {
    const sobre = this.inputs.overloadCondition;
    if (pot.etapa === 'triangulo' && pot.motor === 'triangulo' && pot.causaCalor !== 'desequilibrio') return corrienteDirecta(pot.velObjetivo, 1, this.carga, sobre);
    if (pot.etapa === 'estrella') return corrienteEstrella(pot.velObjetivo, this.carga, sobre);
    return pot.corrienteRel;
  }

  /** Tasas de -F2 y de los devanados en el estado actual. */
  tasas(): { f2: number; dev: number; causa: CausaCalor } {
    const pot = estadoPotencia(this.n, this.s, this.inputs, this.faults, this.op);
    if (!pot) return { f2: 0, dev: 0, causa: null };
    const c = this.corrientes(pot, this.corrienteRegimen(pot));
    const r = c.f2 / this.ajusteF2A;
    const r0 = c.f2 / AJUSTE_CORRECTO_A;
    const conectado = pot.etapa === 'estrella' || pot.etapa === 'triangulo';
    const cal = pot.calentamiento;
    return {
      f2: tasaRele(r, r0, cal, conectado),
      dev: FACTOR_DEVANADOS * tasaRele(r0, r0, cal, conectado),
      causa: cal > 0 ? pot.causaCalor : r > UMBRAL_DISPARO && conectado ? 'ajuste' : null,
    };
  }

  private dispararF2(causa: CausaCalor): void {
    const f2 = this.roles.termico;
    this.calorF2 = 1;
    this.s = { ...this.s, overloads: { ...this.s.overloads, [f2]: { heat: 1, tripped: true } } };
    const extraTxt = causa === 'ajuste' ? ` (${coma(this.ajusteF2A)} A)` : '';
    this.evento('dispara', `-${f2} disparado ${TEXTO_CAUSA[causa ?? 'sobrecarga'] ?? 'por sobrecarga'}${extraTxt}`, f2);
    this.asentar();
  }

  private muestrear(forzar = false): void {
    const ult = this.historia[this.historia.length - 1];
    if (!forzar && ult && this.s.t - ult.t < MUESTRA_MS - EPS) return;
    const pot = view(this.n, this.s, this.inputs, this.faults, this.op).potencia;
    this.historia.push({
      t: this.s.t,
      i: pot?.corriente ?? 0,
      v: Math.abs(pot?.velocidad ?? extra(this.s).vel),
      k1: this.cerrado(this.roles.linea),
      k2: this.cerrado(this.roles.estrella),
      k3: this.cerrado(this.roles.triangulo),
    });
    if (this.historia.length > MAX_MUESTRAS) this.historia.splice(0, this.historia.length - MAX_MUESTRAS);
  }

  /**
   * Un cortocircuito en la potencia dura un instante (-Q1 dispara en el mismo asentamiento): se deja
   * en la gráfica como un pico fuera de escala con los contactores que lo causaron cerrados.
   */
  private muestrearCortos(ultimo: SimEvent | undefined): void {
    const evs = this.s.events;
    const desde = ultimo ? evs.lastIndexOf(ultimo) + 1 : 0;
    for (const e of evs.slice(desde)) {
      if (e.tipo !== 'cortocircuito' || !/fases|triángulo/i.test(e.texto)) continue;
      const v = Math.abs(extra(this.s).vel);
      const k2 = this.cerrado(this.roles.estrella);
      this.historia.push({ t: e.t, i: CORRIENTE_CORTO, v, k1: true, k2, k3: true });
      this.historia.push({ t: e.t + 1, i: 0, v, k1: false, k2, k3: false });
    }
  }

  /** Avanza `ms` de simulación en pasos de hasta 50 ms (modelo térmico propio + motor genérico). */
  avanzar(ms: number): void {
    let resto = Number.isFinite(ms) ? Math.max(0, ms) : 0;
    if (this.historia.length === 0) this.muestrear(true);
    for (let guarda = 0; resto > EPS && guarda < 1_000_000; guarda++) {
      const tasa = this.tasas();
      const disparado = this.f2Disparado();
      let h = Math.min(resto, PASO_MAX_MS);
      // Los pasos terminan en los eventos del mando (así el pico se registra con la velocidad de ese instante)…
      const prox = nextEventIn(this.n, this.sincronizado(), this.inputs, this.faults, this.op);
      if (prox !== null && prox > 1e-6) h = Math.min(h, prox);
      // … y en el disparo de -F2 según este modelo.
      if (!disparado && tasa.f2 > 0) h = Math.max(Math.min(h, (1 - this.calorF2) / tasa.f2), Math.min(resto, 0.001));
      const tPicoAntes = extra(this.s).tPico;
      const ultimo = this.s.events[this.s.events.length - 1];
      this.s = step(this.n, this.sincronizado(), this.inputs, this.faults, h, this.op);
      this.muestrearCortos(ultimo);
      const f2 = this.s.overloads[this.roles.termico];
      if (disparado) this.calorF2 = f2?.heat ?? 0;
      else this.calorF2 = clamp(this.calorF2 + (tasa.f2 > 0 ? tasa.f2 : -1 / ENFRIAMIENTO_F2_MS) * h, 0, 1);
      // Si el motor genérico dejó calor propio en -F2 sin disparo, se descarta (el modelo es este).
      if (f2 && !f2.tripped && f2.heat !== 0) this.s = this.sincronizado();
      this.calorDev = clamp(this.calorDev + (tasa.dev > 0 ? tasa.dev : -1 / ENFRIAMIENTO_DEVANADOS_MS) * h, 0, CALOR_DEVANADOS_MAX);
      const ex = extra(this.s);
      if (ex.tPico !== null && ex.tPico !== tPicoAntes) {
        this.ultimoPico = { valor: ex.pico, vel: Math.abs(ex.vel), t: ex.tPico };
        const k = { k1: this.cerrado(this.roles.linea), k2: false, k3: this.cerrado(this.roles.triangulo) };
        this.historia.push({ t: ex.tPico, i: ex.pico, v: Math.abs(ex.vel), ...k });
      }
      if (!disparado && !this.f2Disparado() && this.calorF2 >= 1 - 1e-7) this.dispararF2(tasa.causa);
      if (this.calorDev >= 1 && !this.avisoDevanados) {
        this.avisoDevanados = true;
        const sinProteccion = !this.f2Disparado() && this.ajusteF2A > AJUSTE_CORRECTO_A * 1.1;
        this.evento(
          'aviso',
          `Devanados de -${this.roles.motor} por encima de su temperatura admisible: el aislamiento envejece rápido` +
            (sinProteccion ? ` (-${this.roles.termico} ajustado a ${coma(this.ajusteF2A)} A no los protege)` : ''),
          this.roles.motor,
        );
      } else if (this.calorDev < 0.9) this.avisoDevanados = false;
      this.muestrear();
      resto -= h;
    }
  }

  /** ¿Hay algo que siga cambiando sin intervención (temporizadores, velocidad, calor, pico)? */
  ocupado(): boolean {
    if (this.inputs.pressed.size > 0) return true;
    if (nextEventIn(this.n, this.sincronizado(), this.inputs, this.faults, this.op) !== null) return true;
    const pot = estadoPotencia(this.n, this.s, this.inputs, this.faults, this.op);
    const vel = extra(this.s).vel;
    if (pot && Math.abs(vel - pot.velObjetivo) > 0.002) return true;
    if (!pot && Math.abs(vel) > 0.002) return true;
    if (this.calorF2 > EPS || this.calorDev > EPS) return true;
    const ex = extra(this.s);
    if (ex.tPico !== null && this.s.t - ex.tPico < 2000) return true;
    return false;
  }

  /* -------------------------------------------------------------- vista */

  vista(): VistaET {
    const v = view(this.n, this.s, this.inputs, this.faults, this.op);
    const pot = v.potencia;
    const r = this.roles;
    const etapaMotor: EtapaMotor = pot?.etapa ?? 'parado';
    const f2Disparado = v.disparados.has(r.termico);
    const q1Disparado = v.disparados.has(r.interruptor);
    const falla = f2Disparado || q1Disparado || etapaMotor === 'dos-fases' || etapaMotor === 'cortocircuito' || v.short;
    const etapa: EtapaET = falla
      ? 'falla'
      : etapaMotor === 'estrella' || etapaMotor === 'conmutacion' || etapaMotor === 'triangulo'
        ? etapaMotor
        : 'detenido';
    const corriente = pot?.corriente ?? 0;
    const c = pot ? this.corrientes(pot, corriente) : { linea: 0, f2: 0, tri: false };
    const tm = this.s.timers[r.temporizador];
    const energizado = this.s.coils[r.temporizador] === true;
    const transcurrido = tm && tm.since !== null ? Math.max(0, this.s.t - tm.since) : 0;
    const vel = pot?.velocidad ?? extra(this.s).vel;
    const base = {
      v,
      etapa,
      etapaMotor,
      velocidad: vel,
      rpm: Math.round(Math.abs(vel) * MOTOR.nsRpm),
      corriente,
      corrienteA: c.linea,
      iF2: c.f2,
      enTriangulo: c.tri,
      calorF2: this.calorF2,
      calorDev: this.calorDev,
      f2Disparado,
      q1Disparado,
      cerrados: { linea: this.cerrado(r.linea), estrella: this.cerrado(r.estrella), triangulo: this.cerrado(r.triangulo) },
      k4: {
        energizado,
        contando: energizado && tm !== undefined && tm.since !== null && !tm.done,
        cumplido: tm?.done === true,
        transcurridoMs: Math.min(transcurrido, this.ajusteK4Ms),
        presetMs: this.ajusteK4Ms,
      },
      pico: this.ultimoPico ? { valor: this.ultimoPico.valor, vel: this.ultimoPico.vel } : null,
      ajusteF2A: this.ajusteF2A,
      ajusteK4Ms: this.ajusteK4Ms,
      carga: this.carga,
      texto: '',
    } satisfies VistaET;
    return { ...base, texto: textoEstado(base, r, pot?.texto ?? '') };
  }

  /* -------------------------------------------------------------- escenarios */

  /** Sesión del motor genérico (para `observar` y `aplicarAccion`). */
  sesion(): Sesion {
    return { n: this.n, s: this.sincronizado(), inputs: this.inputs, faults: this.faults, op: this.op };
  }

  /**
   * Aplica una acción de escenario. Las del motor genérico («pulsar S2», «esperar 5s», «rearmar F2»,
   * «falla E01»…) y estas extensiones de SIM-04:
   *   «carga ligera|nominal|pesada» · «temporizador 3 s» / «ajustar K4 3,5 s» · «ajustar F2 28 A» / «térmico 16,2 A».
   * Devuelve el error en español o null.
   */
  accion(texto: string): string | null {
    const f = texto.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ');
    let m = /^carga (ligera|nominal|pesada)$/.exec(f);
    if (m) {
      this.cambiarCarga(m[1] as Carga);
      return null;
    }
    m = /^(?:ajustar )?(?:temporizador|-?k\d+)(?: -?k\d+)? (\d+(?:[.,]\d+)?) ?(ms|s)$/.exec(f);
    if (m && m[1]) {
      const x = Number(m[1].replace(',', '.'));
      this.ajustarTemporizador(m[2] === 'ms' ? x : x * 1000);
      return null;
    }
    m = /^(?:ajustar )?(?:termico|-?f\d+)(?: -?f\d+)? (\d+(?:[.,]\d+)?) ?a$/.exec(f);
    if (m && m[1]) {
      this.ajustarTermico(Number(m[1].replace(',', '.')));
      return null;
    }
    const a = parsearAccion(texto);
    if ('error' in a) return a.error;
    const invalida = comprobarAccion(this.n, a);
    if (invalida) return invalida;
    switch (a.tipo) {
      case 'esperar':
        this.avanzar(a.ms);
        return null;
      case 'pulso':
        this.pulsar(a.dev, true);
        this.avanzar(PULSO_MS);
        this.pulsar(a.dev, false);
        return null;
      case 'rearmar':
        // Como el motor genérico: si no se puede, queda un aviso en el registro (no es un error del escenario).
        if (a.dev === this.roles.termico || a.dev === this.roles.interruptor) {
          this.rearmar(a.dev);
          return null;
        }
        break;
      case 'sobrecarga':
        this.sobrecarga(a.on);
        return null;
      default:
        break;
    }
    const r = aplicarAccion(this.sesion(), a, this.catalogo);
    this.s = r.sesion.s;
    this.inputs = r.sesion.inputs;
    this.faults = r.sesion.faults;
    return r.error ?? null;
  }

  /**
   * Observa una clave: las del motor genérico (`observar` de src/lib/ladder/escenarios.ts) y
   * «calor-F2» (fracción, ±0,05), «devanados» (normal | sobrecalentados), «pico» (× In, ±10 %),
   * «ajuste-F2» (A, ±0,05), «etapa-sim» (detenido | estrella | conmutacion | triangulo | falla).
   */
  observar(clave: string, eventos: readonly SimEvent[] = []): Observacion {
    const k = clave.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const numero = (val: number, tol: (e: number) => number, txt: string): Observacion => ({
      valor: val,
      texto: txt,
      coincide: (e) => typeof e === 'number' && Math.abs(e - val) <= tol(e),
      describe: (e) => String(e),
    });
    if (k === 'calor-f2' || k === `calor-${this.roles.termico.toLowerCase()}`) return numero(this.calorF2, () => 0.05, `${Math.round(this.calorF2 * 100)} %`);
    if (k === 'pico') {
      const p = this.ultimoPico?.valor ?? 0;
      return numero(p, (e) => Math.max(0.1, Math.abs(e) * 0.1), `${coma(p)} × In`);
    }
    if (k === 'ajuste-f2') return numero(this.ajusteF2A, () => 0.05, `${coma(this.ajusteF2A)} A`);
    if (k === 'devanados') {
      const sobre = this.calorDev >= 1;
      return {
        valor: sobre ? 'sobrecalentados' : 'normal',
        texto: sobre ? 'sobrecalentados' : 'normal',
        coincide: (e) => (typeof e === 'boolean' ? e === sobre : String(e).toLowerCase().startsWith(sobre ? 'sobrecal' : 'normal')),
        describe: String,
      };
    }
    if (k === 'etapa-sim') {
      const et = this.vista().etapa;
      return {
        valor: et,
        texto: et,
        coincide: (e) => String(e).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '') === et,
        describe: String,
      };
    }
    return observar(this.sesion(), clave, eventos);
  }
}

/* ------------------------------------------------------------------ textos */

function lista(xs: readonly string[]): string {
  return xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`;
}

/**
 * Línea de estado: etapa, contactores cerrados y lo que importa en cada momento. Con `conCifras` en
 * false omite lo que cambia cada instante (cuenta de -K4, corriente, velocidad): es el texto que se
 * anuncia (aria-live) solo cuando cambia la etapa o un contactor.
 */
export function textoEstado(x: Omit<VistaET, 'texto'>, r: Roles, textoPotencia = '', conCifras = true): string {
  const d = (t: string) => `-${t}`;
  const cerrados = [
    x.cerrados.linea ? d(r.linea) : null,
    x.cerrados.estrella ? d(r.estrella) : null,
    x.cerrados.triangulo ? d(r.triangulo) : null,
  ].filter((c): c is string => c !== null);
  const i = conCifras ? ` I ≈ ${coma(x.corriente)} × In.` : '';
  switch (x.etapa) {
    case 'estrella': {
      const cuenta = x.k4.contando
        ? conCifras
          ? ` ${d(r.temporizador)} cuenta ${coma(x.k4.transcurridoMs / 1000)} s de ${coma(x.k4.presetMs / 1000)} s.`
          : ` ${d(r.temporizador)} cuenta ${coma(x.k4.presetMs / 1000)} s.`
        : x.k4.energizado
          ? ''
          : ` ${d(r.temporizador)} no está contando.`;
      const vel = conCifras ? ` ${Math.round(Math.abs(x.velocidad) * 100)} % de velocidad.` : '';
      return `Estrella: ${lista(cerrados)} cerrados.${cuenta}${i}${vel}`;
    }
    case 'conmutacion':
      return `Conmutación: ${d(r.estrella)} abrió y ${d(r.triangulo)} todavía no cierra; el motor gira por inercia sin corriente.`;
    case 'triangulo': {
      const pico = x.pico ? ` Pico de la conmutación ≈ ${coma(x.pico.valor)} × In (al ${Math.round(x.pico.vel * 100)} % de velocidad).` : '';
      return `Triángulo: ${lista(cerrados)} cerrados.${i}${pico}`;
    }
    case 'falla': {
      if (x.q1Disparado) return `Falla: ${d(r.interruptor)} disparado. ${textoPotencia || 'Cortocircuito en la potencia'}. Busca la causa antes de rearmarlo.`;
      if (x.f2Disparado) return `Falla: ${d(r.termico)} disparado; su 95-96 abrió el mando y su 97-98 enciende la lámpara de falla.`;
      if (x.etapaMotor === 'dos-fases') return `Falla: motor en dos fases, zumbido y corriente alta; ${d(r.termico)} debe disparar.`;
      return `Falla: ${textoPotencia || 'cortocircuito'}.`;
    }
    default: {
      const otros = cerrados.length ? ` ${lista(cerrados)} ${cerrados.length > 1 ? 'cerrados' : 'cerrado'}, pero el motor no recibe la conexión completa.` : '';
      const gira = conCifras && Math.abs(x.velocidad) > 0.02 ? ` Se detiene por inercia (${Math.round(Math.abs(x.velocidad) * 100)} %).` : '';
      return `Motor ${d(r.motor)} detenido.${otros}${gira}`;
    }
  }
}

/** Texto de una acción de escenario para la lista de pasos del modo guiado. */
export function textoAccion(accion: string): string {
  const a = accion.trim();
  const tag = (x: string) => `-${x.replace(/^-/, '').toUpperCase()}`;
  let m: RegExpExecArray | null;
  if ((m = /^(?:pulsar y soltar|tocar|pulso)\s+(\S+)$/i.exec(a))) return `Pulsa y suelta ${tag(m[1] ?? '')}.`;
  if ((m = /^(?:pulsar|presionar|mantener)\s+(\S+)$/i.exec(a))) return `Pulsa y mantén ${tag(m[1] ?? '')}.`;
  if ((m = /^soltar\s+(\S+)$/i.exec(a))) return `Suelta ${tag(m[1] ?? '')}.`;
  if ((m = /^esperar\s+(.+)$/i.exec(a))) return `Espera ${m[1]}.`;
  if ((m = /^(?:rearmar|reponer)\s+(\S+)$/i.exec(a))) return `Rearma ${tag(m[1] ?? '')}.`;
  if ((m = /^abrir\s+(\S+)$/i.exec(a))) return `Abre ${tag(m[1] ?? '')}.`;
  if ((m = /^cerrar\s+(\S+)$/i.exec(a))) return `Cierra ${tag(m[1] ?? '')}.`;
  if (/^(?:corte|corte de red|corte de energ[ií]a|apag[oó]n)$/i.test(a)) return 'Provoca un corte de red.';
  if (/^retorno/i.test(a)) return 'Haz que vuelva la red.';
  if ((m = /^perder\s+(L[123])$/i.exec(a))) return `Provoca la pérdida de ${m[1]?.toUpperCase()}.`;
  if ((m = /^(?:restaurar|recuperar)\s+(L[123])$/i.exec(a))) return `Restablece ${m[1]?.toUpperCase()}.`;
  if (/^sobrecarga$/i.test(a)) return 'Aplica la sobrecarga mecánica.';
  if (/^fin-sobrecarga$/i.test(a)) return 'Quita la sobrecarga.';
  if ((m = /^carga\s+(ligera|nominal|pesada)$/i.exec(a))) return `Pon la carga ${m[1]?.toLowerCase()}.`;
  if ((m = /^(?:ajustar\s+)?(?:temporizador|-?K\d+)(?:\s+-?K\d+)?\s+(.+s)$/i.exec(a))) return `Ajusta el temporizador a ${m[1]}.`;
  if ((m = /^(?:ajustar\s+)?(?:t[ée]rmico|-?F\d+)(?:\s+-?F\d+)?\s+(.+A)$/i.exec(a))) return `Ajusta el relé térmico a ${m[1]}.`;
  if (/^falla\s+/i.test(a)) return 'El simulador introduce una avería.';
  if (/^(?:reparar|sin fallas)/i.test(a)) return 'El simulador repara la avería.';
  if (/^observar$/i.test(a)) return 'Observa el circuito.';
  return a;
}

/* ------------------------------------------------------------------ ejecución de escenarios */

export interface ComprobacionET {
  clave: string;
  esperado: Valor;
  obtenido: Valor | null;
  ok: boolean;
  mensaje: string;
}

export interface PasoResultadoET {
  n: number;
  accion: string;
  t: number;
  ok: boolean;
  error?: string;
  comprobaciones: ComprobacionET[];
}

export interface ResultadoEscenarioET {
  ok: boolean;
  pasos: PasoResultadoET[];
  sim: SimuladorET;
}

/** Ejecuta un escenario (acciones genéricas y extensiones de SIM-04) con el modelo de este simulador. */
export function ejecutarEscenarioET(netlist: Netlist, pasos: readonly PasoEscenario[], o: OpcionesET & { previas?: readonly string[] } = {}): ResultadoEscenarioET {
  const sim = new SimuladorET(netlist, o);
  for (const p of o.previas ?? []) sim.accion(p);
  const res: PasoResultadoET[] = pasos.map((p, i) => {
    const antes = sim.s.events.length;
    const marca = sim.s.events[antes - 1];
    const error = sim.accion(p.accion) ?? undefined;
    const evs = sim.s.events;
    const desde = marca ? evs.lastIndexOf(marca) + 1 : 0;
    const eventos = evs.slice(Math.max(0, desde));
    const comprobaciones = Object.entries(p.espera ?? {}).map(([clave, esperado]): ComprobacionET => {
      const ob = sim.observar(clave, eventos);
      if (ob.error) return { clave, esperado, obtenido: null, ok: false, mensaje: ob.error };
      const ok = ob.coincide(esperado);
      return { clave, esperado, obtenido: ob.valor, ok, mensaje: ok ? `${clave}: ${ob.describe(esperado)}` : `${clave}: se esperaba «${ob.describe(esperado)}», pero está «${ob.texto}»` };
    });
    return { n: i + 1, accion: p.accion, t: sim.t, ok: !error && comprobaciones.every((c) => c.ok), ...(error ? { error } : {}), comprobaciones };
  });
  return { ok: res.every((r) => r.ok), pasos: res, sim };
}
