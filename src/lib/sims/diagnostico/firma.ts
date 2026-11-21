/**
 * Firma de comportamiento de un tablero con una falla: lo que un técnico puede ver y medir en una
 * batería de situaciones (reposo, cada pulsador mantenido, después de cada pulsación, otro pulsador
 * con el anterior ya soltado, 6 s después y bajo bloqueo con el óhmetro, también con cada
 * contactor accionado a mano). Dos fallas con la misma firma no se pueden distinguir midiendo:
 * por eso un diagnóstico «equivalente» se acepta como correcto (p. ej. un borne flojo en 96 y un
 * contacto 95-96 que no cierra).
 */
import type { Faults, Inputs, Netlist, SimState } from '../../ladder/types.ts';
import { contexto, entradasIniciales, fasesAguasArriba, indiceBorneCarga, initialState, PULSO_MS, settle, step, tipoDispositivo, view } from '../../ladder/engine.ts';
import { bornesCarga, bornesConductor } from '../../ladder/faults.ts';
import { potenciales, probe, puntosDePrueba, resolverPunto } from '../../ladder/probe.ts';
import { estadoManual } from './medicion.ts';

interface Entradas {
  pressed: Set<string>;
  latched: Set<string>;
  breakersOn: Set<string>;
  supplyOn: boolean;
  lostPhases: Set<'L1' | 'L2' | 'L3'>;
  overloadCondition: boolean;
}

/** Puntos y pares que se comparan (se toman del circuito de referencia, el principal). */
export interface PlanFirma {
  puntos: string[];
  pares: [string, string][];
  pulsadores: string[];
  contactores: string[];
}

export function planFirma(n: Netlist): PlanFirma {
  const puntos = puntosDePrueba(n).map((p) => p.id);
  const primero = new Map<string, string>();
  for (const p of puntos) {
    const nodo = resolverPunto(n, p);
    if (nodo && !primero.has(nodo)) primero.set(nodo, p);
  }
  const pares: [string, string][] = [];
  for (const c of n.conductors) {
    const b = bornesConductor(c);
    const dev = c.dev ?? (c.kind === 'contact' ? c.id.split(':')[0] : c.id);
    if (b && dev) pares.push([`${dev}:${b[0]}`, `${dev}:${b[1]}`]);
    else {
      const a = primero.get(c.a);
      const z = primero.get(c.b);
      if (a && z && a !== z) pares.push([a, z]);
    }
  }
  for (const l of n.loads) {
    const b = bornesCarga(l.kind);
    pares.push([`${l.dev}:${b[0]}`, `${l.dev}:${b[1]}`]);
  }
  for (const p of puntos) if (p !== 'N') pares.push([p, 'N']);
  const pulsadores = Object.keys(n.devices).filter((d) => tipoDispositivo(n, d) === 'pulsador').sort();
  const contactores = n.loads.filter((l) => l.kind === 'coil').map((l) => l.dev).sort();
  return { puntos, pares, pulsadores, contactores };
}

function entradas(n: Netlist, pulsados: readonly string[] = [], q1 = true): Entradas {
  const b = entradasIniciales(n);
  return {
    pressed: new Set(pulsados),
    latched: new Set(),
    breakersOn: q1 ? new Set(b.breakersOn) : new Set(),
    supplyOn: true,
    lostPhases: new Set(),
    overloadCondition: false,
  };
}

/** Lo observable y medible (sin tensión fantasma) en un instante. */
function observar(n: Netlist, s: SimState, inp: Inputs, f: Faults, plan: PlanFirma): string {
  const vw = view(n, s, inp, f);
  const ctx = contexto(n);
  const pv = potenciales(n, s, inp, f);
  const volts = plan.puntos.map((p) => {
    const m = /^([^:{}]+):([AX][12])$/.exec(p);
    let i = m && m[1] && m[2] ? indiceBorneCarga(ctx, m[1], m[2]) : undefined;
    if (i === undefined) {
      const nodo = resolverPunto(n, p);
      i = nodo === null ? undefined : ctx.idx.get(nodo);
    }
    const v = i === undefined ? undefined : pv[i];
    return v === undefined ? '?' : v === null ? 'x' : String(Math.round(Math.abs(v)));
  });
  const visibles = new Set(inp.pressed);
  for (const [obj, k] of Object.entries(f)) if (k === 'pulsador-trabado' && !obj.includes(':')) visibles.add(obj);
  const arriba = fasesAguasArriba(n, s, inp, f);
  return [
    Object.entries(s.coils).filter(([, on]) => on).map(([k]) => k).sort().join(','),
    [...vw.energized].sort().join(','),
    vw.motor,
    vw.potencia?.etapa ?? '',
    [...vw.disparados].sort().join(','),
    [...visibles].sort().join(','),
    ['L1', 'L2', 'L3'].map((x) => (arriba[x as 'L1'] ? 1 : 0)).join(''),
    ['L1', 'L2', 'L3'].map((x) => (vw.potencia?.fasesMotor[x as 'L1'] ? 1 : 0)).join(''),
    volts.join(','),
  ].join(';');
}

function ohmios(n: Netlist, s: SimState, inp: Inputs, f: Faults, plan: PlanFirma): string {
  return plan.pares.map(([a, b]) => probe(n, s, inp, f, a, b, { modo: 'ohmios' }).lectura).join(',');
}

/**
 * Firma de un tablero (`n` con las fallas `f`). `plan` debe ser el mismo para las dos firmas que
 * se comparan (el del circuito principal), aunque una de ellas sea un circuito mal cableado.
 */
export function firma(n: Netlist, f: Faults, plan: PlanFirma): string {
  const partes: string[] = [];
  const asentar = (s: SimState, inp: Entradas) => settle(n, s, inp as Inputs, f);
  const reposo = entradas(n);
  const s0 = asentar(initialState(n), reposo);
  partes.push(`reposo:${observar(n, s0, reposo, f, plan)}`);
  for (const p of plan.pulsadores) {
    const conP = entradas(n, [p]);
    const sp = asentar(s0, conP);
    partes.push(`${p}:${observar(n, sp, conP, f, plan)}`);
    const despues = asentar(step(n, sp, conP as Inputs, f, PULSO_MS), reposo);
    const sd = step(n, despues, reposo as Inputs, f, 500);
    partes.push(`tras-${p}:${observar(n, sd, reposo, f, plan)}`);
    for (const q of plan.pulsadores) {
      if (q === p) continue;
      const conQ = entradas(n, [q]);
      const sq = asentar(sd, conQ);
      partes.push(`tras-${p}+${q}:${observar(n, sq, conQ, f, plan)}`);
      const sr = step(n, asentar(step(n, sq, conQ as Inputs, f, PULSO_MS), reposo), reposo as Inputs, f, 500);
      partes.push(`tras-${p}+${q}-suelto:${observar(n, sr, reposo, f, plan)}`);
    }
    const sl = step(n, sd, reposo as Inputs, f, 6000);
    partes.push(`tras-${p}+6s:${observar(n, sl, reposo, f, plan)}`);
  }
  const abierto = entradas(n, [], false);
  const sb = asentar(initialState(n), abierto);
  partes.push(`bloqueo:${ohmios(n, sb, abierto, f, plan)}`);
  for (const k of plan.contactores) partes.push(`manual-${k}:${ohmios(n, estadoManual(sb, [k]), abierto, f, plan)}`);
  return partes.join('\n');
}
