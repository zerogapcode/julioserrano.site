/**
 * SIM-07 «arranque-secuencial»: línea de dos cintas transportadoras (modelo didáctico, puro y determinista).
 *
 * El mando (bobinas, temporizadores, relés térmicos, red) y el motor -M1 los simula el motor genérico
 * de src/lib/ladder con el esquema del simulador (`potencia: directo Q1 K1 F2 M1`). Este módulo añade
 * el segundo motor, que el DSL de una sola plantilla de potencia no expresa:
 *
 *   L1-L2-L3 → -Q2 → -K2 (polos principales) → -F5 → -M2
 *
 *  - -M2 sigue la plantilla «directo» (velocidad, dos fases, corriente) con los polos de -K2.
 *  - El relé térmico -F5 se calienta con la sobrecarga de -M2 o con -M2 en dos fases; al llegar al
 *    disparo se marca como disparado en el estado del motor genérico (`overloads.F5`), así que su
 *    95-96 abre el mando, su 97-98 enciende -H2 y el enfriamiento, el rearme y el rearme automático
 *    son exactamente los de -F2.
 *  - -Q2 es el interruptor del ramal de -M2 (el mando sale de L1–N aguas abajo de -Q1).
 *
 * El tiempo avanza partiendo el paso en los eventos del motor genérico y en el disparo de -F5, de modo
 * que el resultado no depende del tamaño del paso.
 *
 * Acciones: las de src/lib/ladder/escenarios.ts («pulsar S2», «esperar 5s», «falla D03»…) y además
 * «sobrecarga M2», «fin-sobrecarga M2», «sobrecarga M1» (= «sobrecarga»), «abrir Q2», «cerrar Q2».
 * Claves de «espera»: las de `observar` y además «M1», «M2» (parado | marcha | dos-fases) y «Q2».
 */
import type { Faults, Netlist, SimEvent } from '../../ladder/types.ts';
import { PULSO_MS, nextEventIn, settle, step, view } from '../../ladder/engine.ts';
import type { EstadoSim, OpcionesSim, VistaSim } from '../../ladder/engine.ts';
import { aplicarAccion, crearSesion, observar, parsearAccion } from '../../ladder/escenarios.ts';
import type { Accion, FallaCatalogo, Observacion, PasoEscenario, Sesion, Valor } from '../../ladder/escenarios.ts';
import { contactorRetenido, fallaPolo, fasesPerdidas, termicoForzado } from '../../ladder/faults.ts';
import { directo } from '../../ladder/power/directo.ts';
import { FASES, integrarVelocidad } from '../../ladder/power/comun.ts';
import type { Fase, ResultadoPotencia } from '../../ladder/power/comun.ts';

/* ------------------------------------------------------------------ configuración */

/** Designaciones del ramal del segundo motor. */
export interface Ramal {
  interruptor: string;
  contactor: string;
  termico: string;
  motor: string;
}

export const RAMAL_M2: Readonly<Ramal> = Object.freeze({ interruptor: 'Q2', contactor: 'K2', termico: 'F5', motor: 'M2' });

/** Velocidad síncrona didáctica (4 polos, 60 Hz) para mostrar r/min. */
export const RPM_SINCRONA = 1800;

const EPS = 1e-9;
const MAX_TRAMOS = 20000;

/* ------------------------------------------------------------------ estado */

export interface Linea {
  /** Mando + -M1 (motor genérico). */
  ses: Sesion;
  ramal: Readonly<Ramal>;
  /** -Q2 cerrado (palanca en I). */
  q2: boolean;
  /** Sobrecarga mecánica de -M2. */
  sobrecargaM2: boolean;
  /** Velocidad del eje de -M2 (fracción de la síncrona). */
  vel2: number;
}

/** Comprueba que el esquema tenga lo que necesita el ramal de -M2 (bobina de -K2 y relé térmico -F5). */
export function problemasRamal(n: Netlist, ramal: Ramal = RAMAL_M2): string[] {
  const r: string[] = [];
  if (!n.loads.some((l) => l.dev === ramal.contactor)) r.push(`El esquema no tiene la bobina de -${ramal.contactor} (contactor de -${ramal.motor}).`);
  if (n.devices[ramal.termico]?.kind !== 'rele-termico') r.push(`-${ramal.termico} debe declararse como relé térmico (protege a -${ramal.motor}).`);
  if (!n.power) r.push('El esquema necesita «potencia: directo Q1 K1 F2 M1» para el primer motor.');
  return r;
}

/** Línea en reposo: red presente, -Q1 y -Q2 cerrados, nada pulsado. */
export function crearLinea(n: Netlist, faults: Faults = {}, op: OpcionesSim = {}, ramal: Ramal = RAMAL_M2): Linea {
  return { ses: crearSesion(n, faults, op), ramal, q2: true, sobrecargaM2: false, vel2: 0 };
}

/* ------------------------------------------------------------------ segundo motor */

export interface EstadoRamal {
  /** Resultado de la plantilla «directo» para -M2 (etapa, velocidad objetivo, calentamiento…). */
  pot: ResultadoPotencia;
  /** Fases de la red antes de -Q2 y después de -Q2. */
  red: Readonly<Record<Fase, boolean>>;
  tras: Readonly<Record<Fase, boolean>>;
  /** Polos principales de -K2 cerrados (bobina o soldadura), por fase. */
  polos: Readonly<Record<Fase, boolean>>;
  vel: number;
  /** Corriente (× In). */
  corriente: number;
  /** -F5: calor (0…1) y disparo (por el modelo o por una falla inyectada). */
  calor: number;
  disparado: boolean;
}

function fasesRed(l: Linea): Record<Fase, boolean> {
  const { inputs, faults, s } = l.ses;
  const ok = inputs.supplyOn && !s.blown.has('red');
  const perdidas = fasesPerdidas(inputs, faults);
  return { L1: ok && !perdidas.has('L1'), L2: ok && !perdidas.has('L2'), L3: ok && !perdidas.has('L3') };
}

/** Estado eléctrico y mecánico del ramal de -M2. */
export function ramalM2(l: Linea): EstadoRamal {
  const { s, faults } = l.ses;
  const k = l.ramal.contactor;
  const red = fasesRed(l);
  const tras: Record<Fase, boolean> = { L1: red.L1 && l.q2, L2: red.L2 && l.q2, L3: red.L3 && l.q2 };
  const cerrado = s.coils[k] === true || contactorRetenido(faults, k);
  const polos = {} as Record<Fase, boolean>;
  for (const f of FASES) polos[f] = fallaPolo(faults, k, f) === 'contacto-abierto' ? false : cerrado || fallaPolo(faults, k, f) === 'contacto-soldado';
  const pot = directo({
    fases: tras,
    cerrado: { linea: cerrado },
    polos: { linea: polos },
    errorCableado: {},
    tags: { interruptor: l.ramal.interruptor, linea: k, termico: l.ramal.termico, motor: l.ramal.motor },
    vel: l.vel2,
    carga: l.ses.op.carga ?? 'nominal',
    sobrecarga: l.sobrecargaM2,
  });
  const o = s.overloads[l.ramal.termico];
  return {
    pot,
    red,
    tras,
    polos,
    vel: l.vel2,
    corriente: Math.max(0, pot.corrienteRel),
    calor: o ? (o.tripped ? 1 : o.heat) : 0,
    disparado: (o?.tripped ?? false) || termicoForzado(faults, l.ramal.termico),
  };
}

/** Tasa de calentamiento de -F5 ahora (fracción del disparo por ms). */
function tasaF5(l: Linea, r: EstadoRamal = ramalM2(l)): number {
  return r.disparado ? 0 : r.pot.calentamiento;
}

/** Milisegundos hasta el próximo evento de la línea (motor genérico o disparo de -F5), o null. */
export function proximoEventoLinea(l: Linea): number | null {
  const { n, s, inputs, faults, op } = l.ses;
  const a = nextEventIn(n, s, inputs, faults, op);
  const r = ramalM2(l);
  const tasa = tasaF5(l, r);
  const b = tasa > 0 ? Math.max(0, (1 - r.calor) / tasa) : null;
  if (a === null) return b;
  return b === null ? a : Math.min(a, b);
}

/** ¿Algo cambia con el tiempo (temporizadores, calor, velocidades)? */
export function ocupada(l: Linea): boolean {
  if (proximoEventoLinea(l) !== null) return true;
  const { n, s, inputs, faults, op } = l.ses;
  const p = view(n, s, inputs, faults, op).potencia;
  const enMarcha = (e: string) => e !== 'parado' && e !== 'cortocircuito';
  if (p && Math.abs(p.velocidad - (enMarcha(p.etapa) ? p.velObjetivo : 0)) > 0.002) return true;
  const r = ramalM2(l);
  if (Math.abs(r.vel - (enMarcha(r.pot.etapa) ? r.pot.velObjetivo : 0)) > 0.002) return true;
  return Object.values(s.overloads).some((o) => o.heat > 0.001 && !o.tripped);
}

function conEvento(s: EstadoSim, ev: SimEvent): EstadoSim {
  return { ...s, events: [...s.events, ev] };
}

/** Avanza `dtMs` ms de tiempo simulado. */
export function avanzarLinea(l: Linea, dtMs: number): Linea {
  let actual = l;
  let resto = Number.isFinite(dtMs) ? Math.max(0, dtMs) : 0;
  for (let i = 0; i < MAX_TRAMOS; i++) {
    const { n, inputs, faults, op } = actual.ses;
    const r = ramalM2(actual);
    const tasa = tasaF5(actual, r);
    const tF5 = tasa > 0 ? Math.max(0, (1 - r.calor) / tasa) : Infinity;
    const tMotor = nextEventIn(n, actual.ses.s, inputs, faults, op) ?? Infinity;
    const h = Math.min(resto, tF5, tMotor);
    let s = step(n, actual.ses.s, inputs, faults, h, op);
    const vel2 = integrarVelocidad(actual.vel2, r.pot.velObjetivo, r.pot.tauMs, h);
    const tag = actual.ramal.termico;
    if (tasa > 0 && s.overloads[tag]) {
      // El motor genérico solo calienta el térmico de su plantilla (-F2): el de -M2 se calienta aquí.
      const calor = Math.min(1, r.calor + tasa * h);
      const dispara = calor >= 1 - EPS;
      s = { ...s, overloads: { ...s.overloads, [tag]: { heat: dispara ? 1 : calor, tripped: dispara } } };
      if (dispara) {
        const causa = r.pot.causaCalor === 'dos-fases' ? 'por falta de fase' : 'por sobrecarga';
        s = settle(n, conEvento(s, { t: s.t, tipo: 'dispara', dev: tag, texto: `-${tag} disparado ${causa} de -${actual.ramal.motor}` }), inputs, faults, op);
      }
    }
    actual = { ...actual, vel2, ses: { ...actual.ses, s } };
    resto -= h;
    if (resto <= EPS) break;
  }
  return actual;
}

/* ------------------------------------------------------------------ acciones */

export type AccionLinea =
  | Accion
  | { tipo: 'sobrecarga-m2'; on: boolean }
  | { tipo: 'q2'; cerrado: boolean };

function plano(x: string): string {
  return x.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim().replace(/\s+/g, ' ');
}

/** Interpreta una acción (las del motor genérico y las del segundo motor). */
export function parsearAccionLinea(texto: string, ramal: Ramal = RAMAL_M2): AccionLinea | { error: string } {
  const f = plano(texto);
  const m2 = plano(ramal.motor);
  const q2 = plano(ramal.interruptor);
  const m = /^(sobrecarga|aplicar sobrecarga|fin-sobrecarga|fin sobrecarga|quitar sobrecarga)(?: (?:a |en |de )?-?(m\d+))?$/.exec(f);
  if (m && m[2] === m2) return { tipo: 'sobrecarga-m2', on: m[1]?.startsWith('fin') || m[1]?.startsWith('quitar') ? false : true };
  if (m && m[2] && m[2] !== m2) return parsearAccion(m[1] ?? 'sobrecarga');
  const q = /^(abrir|cerrar) -?(\w+)$/.exec(f);
  if (q && q[2] === q2) return { tipo: 'q2', cerrado: q[1] === 'cerrar' };
  return parsearAccion(texto);
}

/** Aplica una acción y devuelve la línea nueva (asentada) o un error en español. */
export function aplicarAccionLinea(l: Linea, a: AccionLinea, catalogo: readonly FallaCatalogo[] = []): { linea: Linea; error?: string } {
  switch (a.tipo) {
    case 'sobrecarga-m2':
      return { linea: { ...l, sobrecargaM2: a.on } };
    case 'q2':
      return { linea: { ...l, q2: a.cerrado } };
    case 'esperar':
      return { linea: avanzarLinea(l, a.ms) };
    case 'pulso': {
      const p = aplicarAccionLinea(l, { tipo: 'pulsar', dev: a.dev }, catalogo);
      if (p.error) return p;
      const t = avanzarLinea(p.linea, PULSO_MS);
      return aplicarAccionLinea(t, { tipo: 'soltar', dev: a.dev }, catalogo);
    }
    default: {
      const r = aplicarAccion(l.ses, a, catalogo);
      return r.error ? { linea: { ...l, ses: r.sesion }, error: r.error } : { linea: { ...l, ses: r.sesion } };
    }
  }
}

/* ------------------------------------------------------------------ observación */

function norm(x: Valor): string {
  return plano(String(x)).replace(/[\s_]+/g, '-');
}

function observarMotor(etapa: string): Observacion {
  return {
    valor: etapa,
    texto: etapa,
    coincide: (e) => {
      const x = norm(e);
      if (x === 'detenido' || x === 'parado') return etapa === 'parado';
      if (x === 'marcha' || x === 'en-marcha') return etapa === 'marcha';
      return x === etapa;
    },
    describe: String,
  };
}

/** Observa una clave del estado: «M1», «M2», «Q2» y todas las de `observar` del motor genérico. */
export function observarLinea(l: Linea, clave: string, eventos: readonly SimEvent[] = []): Observacion {
  const k = clave.trim().replace(/^-/, '').toUpperCase();
  if (k === l.ramal.motor) return observarMotor(ramalM2(l).pot.etapa);
  if (k === 'M1' || k === 'MOTOR1') {
    const { n, s, inputs, faults, op } = l.ses;
    const p = view(n, s, inputs, faults, op).potencia;
    return observarMotor(p?.etapa === 'dos-fases' ? 'dos-fases' : p && p.etapa !== 'parado' && p.etapa !== 'cortocircuito' ? 'marcha' : 'parado');
  }
  if (k === l.ramal.interruptor) {
    const c = l.q2;
    return {
      valor: c,
      texto: c ? 'cerrado' : 'abierto',
      coincide: (e) => (typeof e === 'boolean' ? e === c : norm(e) === (c ? 'cerrado' : 'abierto')),
      describe: (e) => (typeof e === 'boolean' ? (e ? 'cerrado' : 'abierto') : String(e)),
    };
  }
  return observar(l.ses, clave, eventos);
}

/** Vista completa para la interfaz: la del motor genérico (mando y -M1) y la del ramal de -M2. */
export function vistaLinea(l: Linea): { vw: VistaSim; m2: EstadoRamal } {
  const { n, s, inputs, faults, op } = l.ses;
  return { vw: view(n, s, inputs, faults, op), m2: ramalM2(l) };
}

/* ------------------------------------------------------------------ escenarios */

export interface ResultadoPasoLinea {
  n: number;
  accion: string;
  ok: boolean;
  t: number;
  error?: string;
  fallos: string[];
}

export interface ResultadoEscenarioLinea {
  ok: boolean;
  pasos: ResultadoPasoLinea[];
  linea: Linea;
}

/** Ejecuta un escenario sobre la línea completa (mando, -M1 y -M2). */
export function ejecutarEscenarioLinea(
  n: Netlist,
  pasos: readonly PasoEscenario[],
  opciones: { fallas?: readonly FallaCatalogo[]; faults?: Faults; op?: OpcionesSim } = {},
): ResultadoEscenarioLinea {
  let l = crearLinea(n, opciones.faults ?? {}, opciones.op ?? {});
  const res: ResultadoPasoLinea[] = [];
  pasos.forEach((p, i) => {
    const antes = l.ses.s.events.length;
    const marca = l.ses.s.events[antes - 1];
    const a = parsearAccionLinea(p.accion, l.ramal);
    let error: string | undefined;
    if ('error' in a) error = a.error;
    else {
      const r = aplicarAccionLinea(l, a, opciones.fallas ?? []);
      l = r.linea;
      error = r.error;
    }
    const evs = l.ses.s.events;
    const eventos = evs.slice(marca ? evs.lastIndexOf(marca) + 1 : 0);
    const fallos: string[] = [];
    for (const [clave, esperado] of Object.entries(p.espera ?? {})) {
      const o = observarLinea(l, clave, eventos);
      if (o.error) fallos.push(o.error);
      else if (!o.coincide(esperado)) fallos.push(`${clave}: se esperaba «${o.describe(esperado)}» y está «${o.texto}»`);
    }
    res.push({ n: i + 1, accion: p.accion, ok: !error && !fallos.length, t: l.ses.s.t, ...(error ? { error } : {}), fallos });
  });
  return { ok: res.every((r) => r.ok), pasos: res, linea: l };
}
