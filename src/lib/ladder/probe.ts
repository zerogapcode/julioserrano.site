/**
 * Multímetro virtual (modelo didáctico).
 *  - Voltímetro: 120 V / 0 V según el potencial de los nodos. Un nodo unido a L1 solo a través
 *    de una carga se lee con tensión (la alta impedancia del voltímetro cierra el circuito por la
 *    bobina); un nodo sin camino a nada queda «flotante» (0 V, o tensión fantasma si se pide).
 *  - Óhmetro: solo con el mando sin tensión Y con -Q1 abierto (bloqueado y verificado). Bobina ≈ 80 Ω,
 *    contacto cerrado 0,1 Ω, contacto abierto OL. Con tensión, o con -Q1 cerrado aunque falte la
 *    red, devuelve un error didáctico.
 *  - Bornes de carga ('K1:A2'): se mide en el borne propio de la carga; con el borne suelto
 *    (falla «cable-abierto» en 'K1:A2') el borne sigue unido a la bobina y no al conductor.
 */
import type { Faults, Inputs, Netlist, NodeId, SimState } from './types.ts';
import { analizar, contexto, estadoPotencia, fasesAguasArriba, indiceBorneCarga, TENSION_MANDO } from './engine.ts';
import type { Contexto, OpcionesSim } from './engine.ts';
import { bornesCarga, bornesConductor, bornesSueltosCarga } from './faults.ts';
import { SIN_FASES } from './power/comun.ts';

/** Resistencias didácticas (Ω). */
export const R_DIDACTICA = Object.freeze({
  coil: 80,
  'timer-coil': 80,
  lamp: 300,
  horn: 150,
  contacto: 0.1,
  fusible: 0.1,
  interruptor: 0.1,
  cable: 0.01,
});

/** Tensión fantasma (fracción de la del mando) en un conductor flotante con voltímetro de alta impedancia. */
export const FRACCION_FANTASMA = 0.4;

export const AVISO_OHMETRO_CON_TENSION =
  'Nunca midas resistencia con el circuito energizado: abre -Q1, bloquea, etiqueta y verifica ausencia de tensión antes de usar el óhmetro.';

/** Óhmetro con -Q1 cerrado aunque no haya tensión (corte de red, fase del mando perdida…). */
export const AVISO_OHMETRO_Q1_CERRADO =
  'Abre -Q1 antes de medir resistencia: aunque ahora no haya tensión, la red puede volver en cualquier momento. Abre, bloquea, etiqueta y verifica ausencia de tensión.';

export interface OpcionesMedicion extends OpcionesSim {
  modo?: 'voltios' | 'ohmios';
  /** Tensión del mando (V). Defecto 120. */
  tension?: number;
  /** Simular tensión fantasma en nodos flotantes (nivel avanzado). */
  fantasma?: boolean;
  /** Voltímetro de baja impedancia (LoZ): elimina la tensión fantasma. */
  loz?: boolean;
}

export interface Medicion {
  modo: 'voltios' | 'ohmios';
  /** Lectura en voltios (0 en modo óhmetro). */
  volts: number;
  /** Resistencia en Ω; null = OL (circuito abierto) o no medida. */
  ohmios: number | null;
  /** Algún punta quedó en un nodo sin referencia. */
  flotante: boolean;
  /** Texto de la pantalla: «120 V», «0 V», «80,2 Ω», «OL», «—». */
  lectura: string;
  /** Error didáctico (p. ej. óhmetro con tensión). */
  error?: string;
}

function coma(x: number, d: number): string {
  return x.toFixed(d).replace('.', ',');
}

/** Texto de un valor de resistencia: «0,1 Ω», «80,2 Ω», «1,25 kΩ», «OL». */
export function formatoOhmios(r: number | null): string {
  if (r === null || !Number.isFinite(r)) return 'OL';
  if (r >= 1000) return `${coma(r / 1000, 2)} kΩ`;
  return `${coma(r, 1)} Ω`;
}

/** Resuelve un sistema lineal pequeño (eliminación gaussiana con pivoteo parcial). */
function resolver(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((fila, i) => [...fila, b[i] ?? 0]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r]?.[c] ?? 0) > Math.abs(M[p]?.[c] ?? 0)) p = r;
    const piv = M[p]?.[c] ?? 0;
    if (Math.abs(piv) < 1e-12) return null;
    [M[c], M[p]] = [M[p] as number[], M[c] as number[]];
    const fc = M[c] as number[];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const fr = M[r] as number[];
      const k = (fr[c] ?? 0) / piv;
      if (k === 0) continue;
      for (let j = c; j <= n; j++) fr[j] = (fr[j] ?? 0) - k * (fc[j] ?? 0);
    }
  }
  return M.map((fila, i) => (fila[n] ?? 0) / (fila[i] ?? 1));
}

/**
 * Potencial de cada nodo (V) o null si flota. Las cargas no abiertas son resistencias entre
 * componentes; los conductores cerrados unen nodos.
 */
export function potenciales(n: Netlist, s: SimState, inputs: Inputs, faults: Faults, op: OpcionesMedicion = {}): (number | null)[] {
  const ctx = contexto(n, op);
  const an = analizar(n, s, inputs, faults, op);
  const V = op.tension ?? TENSION_MANDO;
  const raices = [...new Set(an.raiz)];
  const conocido = new Map<number, number>();
  const rn = an.raiz[ctx.neutral] ?? -1;
  conocido.set(rn, 0);
  if (an.fuente && !an.corto) conocido.set(an.raiz[ctx.live] ?? -1, V);
  // Grafo de componentes unidos por cargas (entre los bornes propios de cada carga).
  const aristas: { x: number; y: number; g: number }[] = [];
  ctx.cargas.forEach((l) => {
    // Un borne suelto no corta la carga: solo la separa de su conductor (ya resuelto en `an.raiz`).
    if (cargaCortada(faults, l.raw)) return;
    const x = an.raiz[l.va] ?? -1;
    const y = an.raiz[l.vb] ?? -1;
    if (x !== y) aristas.push({ x, y, g: 1 / R_DIDACTICA[l.kind] });
  });
  // Componentes que alcanzan alguna referencia.
  const alcanzable = new Set<number>(conocido.keys());
  let crece = true;
  while (crece) {
    crece = false;
    for (const e of aristas) {
      if (alcanzable.has(e.x) !== alcanzable.has(e.y)) {
        alcanzable.add(e.x);
        alcanzable.add(e.y);
        crece = true;
      }
    }
  }
  const incognitas = raices.filter((r) => alcanzable.has(r) && !conocido.has(r));
  const pos = new Map(incognitas.map((r, i) => [r, i]));
  const A = incognitas.map(() => incognitas.map(() => 0));
  const b = incognitas.map(() => 0);
  for (const { x, y, g } of aristas) {
    for (const [u, w] of [[x, y], [y, x]] as const) {
      const i = pos.get(u);
      if (i === undefined) continue;
      const fila = A[i] as number[];
      fila[i] = (fila[i] ?? 0) + g;
      const jw = pos.get(w);
      if (jw !== undefined) fila[jw] = (fila[jw] ?? 0) - g;
      else b[i] = (b[i] ?? 0) + g * (conocido.get(w) ?? 0);
    }
  }
  const sol = incognitas.length ? resolver(A, b) : [];
  const valor = new Map<number, number>(conocido);
  incognitas.forEach((r, i) => valor.set(r, sol?.[i] ?? 0));
  return an.raiz.map((r) => valor.get(r) ?? null);
}

/** Bobina cortada o lámpara fundida (la carga misma está abierta, no solo un borne). */
function cargaCortada(f: Faults, l: { id: string; dev: string; kind: 'coil' | 'timer-coil' | 'lamp' | 'horn' }): boolean {
  const k = f[l.id] ?? f[l.dev];
  return k === 'bobina-abierta' || k === 'lampara-fundida' || k === 'cable-abierto';
}

function medirOhmios(n: Netlist, s: SimState, inputs: Inputs, faults: Faults, ia0: number, ib0: number, op: OpcionesMedicion): number | null {
  const ctx = contexto(n, op);
  const an = analizar(n, s, inputs, faults, op);
  const N = ctx.ids.length;
  // Bornes de carga unidos a su conductor (salvo borne suelto): mismo nodo, sin resistencia.
  const rep = Array.from({ length: N }, (_, i) => i);
  for (const l of ctx.cargas) {
    const [sa, sb] = bornesSueltosCarga(faults, l.raw);
    if (!sa) rep[l.va] = l.a;
    if (!sb) rep[l.vb] = l.b;
  }
  const r0 = (x: number): number => rep[x] ?? x;
  const ia = r0(ia0);
  const ib = r0(ib0);
  if (ia === ib) return 0;
  const aristas: { x: number; y: number; g: number }[] = [];
  ctx.cond.forEach((c, i) => {
    if (!an.conduce[i] || c.a === c.b) return;
    const r = c.kind === 'wire' ? R_DIDACTICA.cable : c.kind === 'fuse' ? R_DIDACTICA.fusible : c.kind === 'breaker' ? R_DIDACTICA.interruptor : R_DIDACTICA.contacto;
    aristas.push({ x: c.a, y: c.b, g: 1 / r });
  });
  ctx.cargas.forEach((l) => {
    const x = r0(l.va);
    const y = r0(l.vb);
    if (cargaCortada(faults, l.raw) || x === y) return;
    aristas.push({ x, y, g: 1 / R_DIDACTICA[l.kind] });
  });
  // Componente de A.
  const adj: number[][] = Array.from({ length: N }, () => []);
  for (const e of aristas) {
    adj[e.x]?.push(e.y);
    adj[e.y]?.push(e.x);
  }
  const comp = new Set<number>([ia]);
  const cola = [ia];
  while (cola.length) {
    const x = cola.pop() as number;
    for (const y of adj[x] ?? []) if (!comp.has(y)) { comp.add(y); cola.push(y); }
  }
  if (!comp.has(ib)) return null;
  // Inyecta 1 A en A con B a 0 V: R = V(A).
  const nodos = [...comp].filter((x) => x !== ib);
  const pos = new Map(nodos.map((x, i) => [x, i]));
  const A = nodos.map(() => nodos.map(() => 0));
  const b = nodos.map(() => 0);
  for (const { x, y, g } of aristas) {
    if (!comp.has(x)) continue;
    for (const [u, w] of [[x, y], [y, x]] as const) {
      const i = pos.get(u);
      if (i === undefined) continue;
      const fila = A[i] as number[];
      fila[i] = (fila[i] ?? 0) + g;
      const jw = pos.get(w);
      if (jw !== undefined) fila[jw] = (fila[jw] ?? 0) - g;
    }
  }
  const iA = pos.get(ia);
  if (iA === undefined) return 0;
  b[iA] = 1;
  const sol = resolver(A, b);
  const r = sol?.[iA];
  return r === undefined ? null : Math.round(r * 1000) / 1000;
}

/**
 * Mide entre dos nodos de la netlist (ids de nodo o puntos de prueba como 'F3:2', 'K1:A1', '{3}').
 * En modo voltímetro la punta negra suele ir a N.
 */
export function probe(
  n: Netlist,
  s: SimState,
  inputs: Inputs,
  faults: Faults,
  nodoA: NodeId,
  nodoB: NodeId,
  op: OpcionesMedicion = {},
): Medicion {
  const modo = op.modo ?? 'voltios';
  const ctx = contexto(n, op);
  const ia = indicePunto(n, ctx, nodoA);
  const ib = indicePunto(n, ctx, nodoB);
  if (ia === undefined || ib === undefined) {
    const malo = ia === undefined ? nodoA : nodoB;
    return { modo, volts: 0, ohmios: null, flotante: false, lectura: '—', error: `El punto de prueba «${malo}» no existe en el esquema.` };
  }
  const an = analizar(n, s, inputs, faults, op);
  if (modo === 'ohmios') {
    if (an.fuente) {
      const pv = potenciales(n, s, inputs, faults, op);
      const va = pv[ia];
      const vb = pv[ib];
      const volts = va !== null && va !== undefined && vb !== null && vb !== undefined ? Math.round(Math.abs(va - vb)) : 0;
      return { modo, volts, ohmios: null, flotante: false, lectura: '—', error: AVISO_OHMETRO_CON_TENSION };
    }
    if (ctx.interruptor !== null && inputs.breakersOn.has(ctx.interruptor)) {
      return { modo, volts: 0, ohmios: null, flotante: false, lectura: '—', error: AVISO_OHMETRO_Q1_CERRADO };
    }
    const r = medirOhmios(n, s, inputs, faults, ia, ib, op);
    return { modo, volts: 0, ohmios: r, flotante: false, lectura: formatoOhmios(r) };
  }
  const pv = potenciales(n, s, inputs, faults, op);
  const va = pv[ia] ?? null;
  const vb = pv[ib] ?? null;
  if (va === null || vb === null) {
    const V = op.tension ?? TENSION_MANDO;
    const otro = va === null ? vb : va;
    if (op.fantasma && !op.loz && an.fuente && otro === 0 && !(va === null && vb === null)) {
      const f = Math.round(V * FRACCION_FANTASMA);
      return { modo, volts: f, ohmios: null, flotante: true, lectura: `${f} V (tensión fantasma)` };
    }
    return { modo, volts: 0, ohmios: null, flotante: true, lectura: '0 V' };
  }
  const volts = Math.round(Math.abs(va - vb));
  return { modo, volts, ohmios: null, flotante: false, lectura: `${volts} V` };
}

/* ------------------------------------------------------------------ puntos de prueba */

export interface PuntoPrueba {
  /** 'F3:1', 'K1:A1', '{3}', 'L1', 'N'. */
  id: string;
  nodo: NodeId;
  /** Texto accesible: «-F3, borne 1». */
  etiqueta: string;
}

/** Lista los puntos de prueba rotulados del mando (bornes de cada elemento, conductores numerados). */
export function puntosDePrueba(n: Netlist): PuntoPrueba[] {
  const r: PuntoPrueba[] = [
    { id: 'L1', nodo: n.rails.live, etiqueta: 'Línea L1 (origen del mando)' },
    { id: 'N', nodo: n.rails.neutral, etiqueta: 'Neutro N' },
  ];
  const visto = new Set(['L1', 'N']);
  const add = (p: PuntoPrueba) => {
    if (!visto.has(p.id)) {
      visto.add(p.id);
      r.push(p);
    }
  };
  for (const c of n.conductors) {
    if (c.kind === 'wire') {
      if (/^\{.+\}$/.test(c.id)) add({ id: c.id, nodo: c.b, etiqueta: `Conductor ${c.id}` });
      continue;
    }
    const dev = c.dev ?? c.id.split(':')[0] ?? c.id;
    const bo = bornesConductor(c);
    if (!bo) continue;
    add({ id: `${dev}:${bo[0]}`, nodo: c.a, etiqueta: `-${dev}, borne ${bo[0]}` });
    add({ id: `${dev}:${bo[1]}`, nodo: c.b, etiqueta: `-${dev}, borne ${bo[1]}` });
  }
  for (const l of n.loads) {
    const bo = bornesCarga(l.kind);
    add({ id: `${l.dev}:${bo[0]}`, nodo: l.a, etiqueta: `-${l.dev}, borne ${bo[0]}` });
    add({ id: `${l.dev}:${bo[1]}`, nodo: l.b, etiqueta: `-${l.dev}, borne ${bo[1]}` });
  }
  for (const x of n.nodes) if (x.label) add({ id: `{${x.label.replace(/^\{|\}$/g, '')}}`, nodo: x.id, etiqueta: `Conductor ${x.label}` });
  return r;
}

/**
 * Índice interno del punto: los bornes de carga ('K1:A2') van al borne propio de la carga
 * (distinto del conductor si el borne está suelto); el resto, al nodo de `resolverPunto`.
 */
function indicePunto(n: Netlist, ctx: Contexto, punto: string): number | undefined {
  const m = /^-?([^:{}]+):([A-Za-z]+\d+)$/.exec(punto);
  if (m && m[1] && m[2] && !n.nodes.some((x) => x.id === punto)) {
    const i = indiceBorneCarga(ctx, m[1], m[2]);
    if (i !== undefined) return i;
  }
  const nodo = resolverPunto(n, punto);
  return nodo === null ? undefined : ctx.idx.get(nodo);
}

/** Traduce un punto de prueba ('F3:2', 'K1:A1', '{3}', 'L1', 'N') o un id de nodo a su nodo. */
export function resolverPunto(n: Netlist, punto: string): NodeId | null {
  if (punto === 'L1' || punto === n.rails.live) return n.rails.live;
  if (punto === 'N' || punto === n.rails.neutral) return n.rails.neutral;
  const etiqueta = /^\{(.+)\}$/.exec(punto)?.[1];
  if (etiqueta !== undefined) {
    const nodo = n.nodes.find((x) => x.label === etiqueta || x.label === punto);
    if (nodo) return nodo.id;
    const c = n.conductors.find((x) => x.id === punto);
    if (c) return c.b;
  }
  if (n.nodes.some((x) => x.id === punto)) return punto;
  const p = puntosDePrueba(n).find((x) => x.id === punto);
  return p ? p.nodo : null;
}

/* ------------------------------------------------------------------ potencia */

export interface TensionesMotor {
  /** Tensión entre fases en bornes del motor (V); 0 si falta alguna o el contactor está abierto. */
  'L1-L2': number;
  'L2-L3': number;
  'L3-L1': number;
  /** Fases presentes aguas arriba del contactor (tras -Q1). */
  aguasArriba: Readonly<Record<'L1' | 'L2' | 'L3', boolean>>;
}

/**
 * Tensiones entre fases para la vista de potencia (D10: pérdida de L3 aguas arriba).
 * En bornes del motor salen del mismo análisis de polos que decide el estado del motor
 * (`estadoPotencia(...).fasesMotor`), así que siempre concuerdan con él.
 * `tensionLinea` por defecto 208 V (sistema 208Y/120 V coherente con el mando L1–N a 120 V).
 */
export function tensionesPotencia(
  n: Netlist,
  s: SimState,
  inputs: Inputs,
  faults: Faults,
  tensionLinea = 208,
  op: OpcionesSim = {},
): TensionesMotor {
  const arriba = fasesAguasArriba(n, s, inputs, faults, op);
  const fm = estadoPotencia(n, s, inputs, faults, op)?.fasesMotor ?? SIN_FASES;
  const m = (x: 'L1' | 'L2' | 'L3', y: 'L1' | 'L2' | 'L3') => (fm[x] && fm[y] ? tensionLinea : 0);
  return { 'L1-L2': m('L1', 'L2'), 'L2-L3': m('L2', 'L3'), 'L3-L1': m('L3', 'L1'), aguasArriba: { ...arriba } };
}

