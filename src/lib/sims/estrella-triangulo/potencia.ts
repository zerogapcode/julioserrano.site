/**
 * SIM-04 · Circuito de potencia del arranque estrella–triángulo con el relé térmico -F2 EN LOS
 * DEVANADOS (se ajusta a In/√3 ≈ 0,58·In).
 *
 * Diferencia con la plantilla compartida `potencia: estrella-triangulo` de src/lib/ladder/layout.ts:
 * allí -K3 se deriva de U1-V1-W1, aguas abajo de -F2, y entonces -F2 lleva la corriente de LÍNEA en
 * triángulo. Aquí -K3 se deriva de la salida de -K1 (T1-T2-T3), aguas arriba de -F2: cada polo de
 * -F2 lleva solo la corriente de un devanado, que es lo que enseña el simulador (ajuste 0,58·In).
 *
 *   L1 L2 L3 → -Q1 → -K1 → T1 T2 T3 ─┬─ -F2 → U1 V1 W1 → -M1 → U2 V2 W2 ─┬─ -K2 (punto de estrella)
 *                                    └─ -K3: T1→W2, T2→U2, T3→V2 ───────┘
 *
 * Mismos símbolos IEC 60617, mismas clases y los mismos ids de nodo que la plantilla compartida
 * (pot:L1, pot:L1:Q1, pot:T1, pot:U1, pot:U2, pot:estrella) y de polos ('K1:1-2'…), para que el
 * simulador los coloree igual. Solo se usa en el build (Astro) y en las pruebas.
 */
import { getSymbol, POLOS } from '../../iec/symbols/index.ts';
import { TAM } from '../../iec/svg.ts';
import { materializar, solapamientos, solapan, type Op, type Pieza, type Plano } from '../../ladder/layout.ts';
import { svgTexto } from '../../ladder/render.ts';
import type { Programa } from '../../ladder/types.ts';

type Pt = readonly [number, number];
type Caja = Plano['caja'];

const P = 30; // paso entre polos (PASO_POLOS)
const XS: readonly number[] = [0, P, 2 * P];
const xs = (k: number): number => XS[k] ?? 0;
const FASES = ['L1', 'L2', 'L3'] as const;

/** Designaciones por papel (por defecto las del circuito canónico). */
export interface RolesET {
  interruptor: string;
  linea: string;
  estrella: string;
  triangulo: string;
  termico: string;
  motor: string;
}

export const ROLES_DEFECTO: RolesET = { interruptor: 'Q1', linea: 'K1', estrella: 'K2', triangulo: 'K3', termico: 'F2', motor: 'M1' };

/** Polo de -K3 → devanado al que lleva cada fase: T1→W2, T2→U2, T3→V2 (U1–W2, V1–U2, W1–V2). */
export const DESTINO_K3 = [2, 0, 1] as const;

/** Roles a partir de `potencia: estrella-triangulo Q1 K1 K2 K3 F2 M1` (orden posicional). */
export function rolesDe(p: Programa | undefined): RolesET {
  const map = p?.potencia?.map ?? {};
  const v = Object.keys(map)
    .sort((a, b) => (/^\d+$/.test(a) && /^\d+$/.test(b) ? Number(a) - Number(b) : 0))
    .map((k) => map[k])
    .filter((x): x is string => typeof x === 'string');
  const porRol = (r: keyof RolesET) => (typeof map[r] === 'string' ? (map[r] as string) : undefined);
  const k = v.filter((t) => /^K/i.test(t));
  return {
    interruptor: porRol('interruptor') ?? v.find((t) => /^Q/i.test(t)) ?? ROLES_DEFECTO.interruptor,
    linea: porRol('linea') ?? k[0] ?? ROLES_DEFECTO.linea,
    estrella: porRol('estrella') ?? k[1] ?? ROLES_DEFECTO.estrella,
    triangulo: porRol('triangulo') ?? k[2] ?? ROLES_DEFECTO.triangulo,
    termico: porRol('termico') ?? v.find((t) => /^F/i.test(t)) ?? ROLES_DEFECTO.termico,
    motor: porRol('motor') ?? v.find((t) => /^M/i.test(t)) ?? ROLES_DEFECTO.motor,
  };
}

function linea(pts: Pt[], nodo: string): Op {
  return { k: 'linea', pts, nodo, dueno: `cable:${nodo}` };
}

function puntoUnion(x: number, y: number, nodo: string): Op {
  return { k: 'punto', x, y, nodo, dueno: `cable:${nodo}` };
}

function x0(sym: string): number {
  return POLOS[sym]?.[0]?.top.x ?? 0;
}

function tripolar(sym: string, tag: string, x: number, y: number, p: Programa | undefined): Op {
  const lab = p?.devices[tag]?.label;
  return { k: 'sim', sym, x: x - x0(sym), y, o: lab ? { tag, rotulo: lab } : { tag }, dueno: `pot:${tag}` };
}

function cables(y1: number, y2: number, nodos: readonly string[], xs: readonly number[] = XS): Op[] {
  return xs.map((x, k) => linea([[x, y1], [x, y2]], nodos[k] ?? ''));
}

function piezas(ops: readonly Op[]): Pieza[] {
  return ops.map(materializar).filter((x): x is Pieza => x !== null);
}

function cajas(ops: readonly Op[]): Caja[] {
  return piezas(ops).flatMap((p) => [...p.cajas, ...p.textos]);
}

/** Primer x (múltiplo de 5, desde xMin) en que el bloque no choca con lo ya dibujado. */
function aLaDerecha(fijas: readonly Op[], nuevas: (x: number) => Op[], xMin: number, margen = 8): number {
  const base = cajas(fijas);
  let x = Math.ceil(xMin / 5) * 5;
  for (let n = 0; n < 300; n++, x += 5) {
    const c = cajas(nuevas(x));
    if (!c.some((a) => base.some((b) => solapan(a, b, margen)))) return x;
  }
  return x;
}

function unir(cs: readonly Caja[]): Caja {
  const c = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const x of cs) {
    c.minX = Math.min(c.minX, x.minX);
    c.minY = Math.min(c.minY, x.minY);
    c.maxX = Math.max(c.maxX, x.maxX);
    c.maxY = Math.max(c.maxY, x.maxY);
  }
  return c;
}

/** Plano del circuito de potencia (coordenadas de viewBox, como `disponerPotencia`). */
export function planoPotenciaET(p?: Programa, roles: RolesET = rolesDe(p)): Plano {
  const { interruptor: q, linea: k1, estrella: k2, triangulo: k3, termico: f2, motor: m } = roles;
  const nodo = (pre: string, xs: readonly string[]) => xs.map((x) => `pot:${pre}${x}`);
  const nL = nodo('', FASES);
  const nQ = FASES.map((f) => `pot:${f}:${q}`);
  const nT = nodo('', ['T1', 'T2', 'T3']);
  const nU = nodo('', ['U1', 'V1', 'W1']);
  const n2 = nodo('', ['U2', 'V2', 'W2']);
  const ops: Op[] = [];
  FASES.forEach((f, k) => ops.push({ k: 'texto', x: xs(k), y: 10, t: f, clase: 'iec-tag iec-fase', tam: 13, ancla: 'middle', dueno: 'pot:fases' }));
  ops.push(...cables(16, 24, nL));
  const qSym = p?.devices[q]?.kind === 'interruptor' || p?.devices[q]?.kind === 'guardamotor' || !p?.devices[q] ? 'guardamotor-3p' : 'interruptor-3p';
  ops.push(tripolar(qSym, q, 0, 24, p));
  ops.push(...cables(74, 90, nQ));
  ops.push(tripolar('contactor-3p', k1, 0, 90, p));
  // Salida de -K1 (T1-T2-T3): baja a -F2 y deriva a la parte superior de -K3.
  const yT = 140;
  const yTap = [yT + 30, yT + 20, yT + 10]; // L1 más abajo: las derivaciones no se cruzan entre sí
  const yF = yT + 46;
  ops.push(...cables(yT, yF, nT));
  ops.push(tripolar('rele-termico-3p', f2, 0, yF, p));
  const yM = yF + 50 + 16;
  ops.push(...cables(yF + 50, yM, nU));
  // Motor de seis bornes.
  const lab = p?.devices[m]?.label;
  const o = lab ? { tag: m, elId: m, rotulo: lab } : { tag: m, elId: m };
  ops.push({ k: 'sim', sym: 'motor-3f', x: -x0('motor-3f'), y: yM, o, dueno: `pot:${m}` });
  ops.push(
    linea([[15, yM + 65], [0, yM + 80], [0, yM + 90]], n2[0] ?? ''),
    linea([[30, yM + 70], [30, yM + 90]], n2[1] ?? ''),
    linea([[45, yM + 65], [60, yM + 80], [60, yM + 90]], n2[2] ?? ''),
  );
  ['U2', 'V2', 'W2'].forEach((t, k) => ops.push({ k: 'texto', x: xs(k) - 4, y: yM + 88, t, clase: 'iec-term', tam: TAM.borne, ancla: 'end', dueno: `pot:${m}` }));
  // -K3 (triángulo) a la derecha, a la altura del motor; sus entradas suben hasta las derivaciones.
  const yK = yM;
  const bloqueK3 = (x: number): Op[] => [
    tripolar('contactor-3p', k3, x, yK, p),
    ...XS.map((dx, k) => linea([[x + dx, yTap[k] ?? yT], [x + dx, yK]], nT[k] ?? '')),
  ];
  const xK3 = aLaDerecha(ops, bloqueK3, 2 * P + 70);
  const x3 = XS.map((dx) => xK3 + dx);
  ops.push(tripolar('contactor-3p', k3, xK3, yK, p));
  FASES.forEach((_, k) => {
    const yt = yTap[k] ?? yT;
    const n = nT[k] ?? '';
    ops.push(linea([[xs(k), yt], [x3[k] ?? 0, yt], [x3[k] ?? 0, yK]], n), puntoUnion(xs(k), yt, n));
  });
  // -K2 (estrella) más a la derecha.
  const xK2 = aLaDerecha(ops, (x) => [tripolar('contactor-3p', k2, x, yK, p), linea([[x, yK - 10], [x + 2 * P, yK - 10]], 'pot:estrella')], xK3 + 2 * P + 60);
  const x2 = XS.map((dx) => xK2 + dx);
  ops.push(tripolar('contactor-3p', k2, xK2, yK, p));
  // Barras U2, V2, W2 desde el motor hasta la salida de -K2; -K3 baja a W2, U2 y V2.
  const yB = [yM + 100, yM + 110, yM + 120];
  const yInf = yK + 50;
  n2.forEach((n, k) => {
    const yb = yB[k] ?? yInf;
    ops.push(linea([[xs(k), yM + 90], [xs(k), yb], [x2[k] ?? 0, yb], [x2[k] ?? 0, yInf]], n));
  });
  x3.forEach((x, k) => {
    const dst = DESTINO_K3[k] ?? 0;
    const n = n2[dst] ?? '';
    const yb = yB[dst] ?? yInf;
    ops.push(linea([[x, yInf], [x, yb]], n), puntoUnion(x, yb, n));
  });
  // Punto de estrella sobre -K2.
  const yE = yK - 10;
  ops.push(linea([[xK2, yE], [xK2 + 2 * P, yE]], 'pot:estrella'), puntoUnion(xK2 + P, yE, 'pot:estrella'));
  x2.forEach((x) => ops.push(linea([[x, yE], [x, yK]], 'pot:estrella')));
  const ps = piezas(ops);
  return { piezas: ps, caja: unir(ps.flatMap((x) => [...x.cajas, ...x.textos])), avisos: [], puntos: [] };
}

/** Descripción accesible del circuito de potencia. */
export function descripcionPotenciaET(roles: RolesET = ROLES_DEFECTO): string {
  const d = (t: string) => `-${t}`;
  return (
    `Circuito de potencia (arranque estrella–triángulo): L1, L2 y L3 pasan por el interruptor automático ${d(roles.interruptor)} ` +
    `y el contactor de línea ${d(roles.linea)}. A la salida de ${d(roles.linea)} (T1, T2, T3) se derivan las entradas del contactor ` +
    `de triángulo ${d(roles.triangulo)}; después, el relé térmico ${d(roles.termico)} lleva cada fase a U1, V1 y W1 del motor ` +
    `${d(roles.motor)}, así que por ${d(roles.termico)} pasa solo la corriente de un devanado. El contactor de estrella ` +
    `${d(roles.estrella)} une U2, V2 y W2; el de triángulo conecta T1 con W2, T2 con U2 y T3 con V2 (U1–W2, V1–U2, W1–V2).`
  );
}

/** SVG del circuito de potencia y avisos de solapamiento (vacío = limpio). */
export function svgPotenciaET(p: Programa | undefined, op: { id: string; titulo: string }): { svg: string; descripcion: string; avisos: string[] } {
  const roles = rolesDe(p);
  const plano = planoPotenciaET(p, roles);
  const descripcion = descripcionPotenciaET(roles);
  const svg = svgTexto(plano, { id: op.id, titulo: op.titulo, descripcion, clase: 'iec-potencia' });
  return { svg, descripcion, avisos: solapamientos(plano.piezas) };
}

/** Comprueba que el símbolo existe (las pruebas lo usan para detectar cambios en la biblioteca). */
export function simbolosUsados(): string[] {
  const ids = ['guardamotor-3p', 'contactor-3p', 'rele-termico-3p', 'motor-3f'];
  for (const s of ids) getSymbol(s);
  return ids;
}
