/**
 * Multímetro del banco: voltímetro en el mando (potenciales de src/lib/ladder/probe.ts) y en la
 * potencia (fasores de 120 V por fase: entre fases 208 V, sistema 208Y/120 V), óhmetro solo en el
 * mando y solo bajo bloqueo. Con `manual`, los contactores indicados se tratan como accionados a
 * mano (prueba de sus contactos auxiliares con el óhmetro, sin tensión).
 */
import type { Faults, Inputs, Netlist, SimState } from '../../ladder/types.ts';
import { fasesAguasArriba, estadoPotencia } from '../../ladder/engine.ts';
import type { OpcionesSim } from '../../ladder/engine.ts';
import { fasesPerdidas } from '../../ladder/faults.ts';
import { probe } from '../../ladder/probe.ts';
import type { ModoMedida } from './tipos.ts';

export interface Tablero {
  n: Netlist;
  s: SimState;
  inputs: Inputs;
  faults: Faults;
  op?: OpcionesSim;
  /** Contactores accionados a mano (solo tiene sentido sin tensión). */
  manual?: readonly string[];
}

export interface OpcionesLectura {
  modo: ModoMedida;
  /** Tensión fantasma en conductores flotantes (nivel avanzado). */
  fantasma?: boolean;
  loz?: boolean;
}

export interface Lectura {
  lectura: string;
  volts: number | null;
  ohmios: number | null;
  /** Alguna punta quedó en un punto sin tensión ni referencia. */
  flotante: boolean;
  /** La lectura es tensión fantasma (alta impedancia sobre un conductor suelto). */
  fantasma: boolean;
  error?: string;
}

type Fasor = readonly [number, number];
const FASES = ['L1', 'L2', 'L3'] as const;
type Fase = (typeof FASES)[number];
const V_FASE = 120;

function fasor(f: Fase): Fasor {
  const ang = f === 'L1' ? 0 : f === 'L2' ? (-2 * Math.PI) / 3 : (2 * Math.PI) / 3;
  return [V_FASE * Math.cos(ang), V_FASE * Math.sin(ang)];
}

/** Estado con los contactores «manual» accionados (bobina simulada como energizada). */
export function estadoManual(s: SimState, manual: readonly string[] = []): SimState {
  if (!manual.length) return s;
  const coils = { ...s.coils };
  for (const m of manual) coils[m] = true;
  return { ...s, coils };
}

/** Fasor de un punto de potencia (o null si flota); 'mando' si es un punto del mando. */
function fasorPotencia(t: Tablero, id: string): Fasor | null | 'mando' {
  if (id === 'N') return [0, 0];
  const m = /^pot:(L[123])(?::.+)?$/.exec(id);
  if (m) {
    const f = m[1] as Fase;
    if (id.split(':').length === 2) {
      const presente = t.inputs.supplyOn && !fasesPerdidas(t.inputs, t.faults).has(f) && !t.s.blown.has('red');
      return presente ? fasor(f) : null;
    }
    return fasesAguasArriba(t.n, t.s, t.inputs, t.faults, t.op)[f] ? fasor(f) : null;
  }
  const b = /^pot:([UVW])1$/.exec(id);
  if (b) {
    const f = FASES['UVW'.indexOf(b[1] ?? 'U')] ?? 'L1';
    return estadoPotencia(t.n, t.s, t.inputs, t.faults, t.op)?.fasesMotor[f] ? fasor(f) : null;
  }
  return 'mando';
}

function fasorMando(t: Tablero, id: string): Fasor | null {
  const m = probe(t.n, t.s, t.inputs, t.faults, id, 'N', { ...t.op, modo: 'voltios' });
  return m.flotante || m.error ? null : [m.volts, 0];
}

/** Mide entre dos puntos del banco. */
export function leer(t: Tablero, roja: string, negra: string, op: OpcionesLectura): Lectura {
  const pot = roja.startsWith('pot:') || negra.startsWith('pot:');
  if (op.modo === 'ohmios') {
    if (pot) return { lectura: '—', volts: null, ohmios: null, flotante: false, fantasma: false, error: 'En este banco el óhmetro solo mide en el circuito de mando.' };
    const r = probe(t.n, estadoManual(t.s, t.manual), t.inputs, t.faults, roja, negra, { ...t.op, modo: 'ohmios' });
    const base = { lectura: r.lectura, volts: null, ohmios: r.ohmios, flotante: false, fantasma: false };
    return r.error ? { ...base, error: r.error } : base;
  }
  if (!pot) {
    const r = probe(t.n, t.s, t.inputs, t.faults, roja, negra, { ...t.op, modo: 'voltios', fantasma: op.fantasma === true, loz: op.loz === true });
    const fantasma = r.flotante && r.volts > 0;
    const base = { lectura: fantasma ? `${r.volts} V` : r.lectura, volts: r.error ? null : r.volts, ohmios: null, flotante: r.flotante, fantasma };
    return r.error ? { ...base, error: r.error } : base;
  }
  const a = fasorPotencia(t, roja);
  const b = fasorPotencia(t, negra);
  const fa = a === 'mando' ? fasorMando(t, roja) : a;
  const fb = b === 'mando' ? fasorMando(t, negra) : b;
  const volts = fa && fb ? Math.round(Math.hypot(fa[0] - fb[0], fa[1] - fb[1])) : 0;
  return { lectura: `${volts} V`, volts, ohmios: null, flotante: !(fa && fb), fantasma: false };
}
