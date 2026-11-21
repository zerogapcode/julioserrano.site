/**
 * Disposición determinista de esquemas (sin coordenadas escritas a mano).
 *
 * Mando (disponerMando):
 *  - Cada vía es una columna vertical de L1 (barra superior) a N (barra inferior), numerada abajo.
 *  - Árbol serie/paralelo: una serie apila sus elementos en el mismo eje (hueco de 10 px); un
 *    paralelo pone la rama 1 en el eje y desplaza las demás ≥ 70 px a la derecha, lo justo para
 *    que sus cajas (símbolos y textos medidos) no choquen. Las ramas cortas se rellenan con cable.
 *  - Todas las cargas (bobinas, lámparas) quedan alineadas en una fila, justo encima de N.
 *  - Una vía que empieza en un conductor {n} arranca a la altura de ese conductor con una
 *    derivación horizontal (con punto de unión) desde la vía donde está {n}.
 *  - Las columnas se empaquetan de izquierda a derecha sin que se solapen sus huellas.
 *  - Bajo cada bobina, la tabla de referencias cruzadas de sus contactos (NA | NC → vía).
 *  - Alimentación (transformador y fusible del mando) en una columna a la izquierda.
 * Potencia (disponerPotencia): plantillas directo, inversion y estrella-triangulo, tres fases a 30 px.
 *
 * Todo sale en coordenadas absolutas de viewBox, como piezas hast con sus cajas (para las pruebas
 * de solapamiento y para ajustar el viewBox). Mismo esquema → mismo dibujo.
 */
import type { Element } from 'hast';
import { s } from 'hastscript';
import type { Properties } from 'hastscript';
import type { Actuador, RenderOpts } from '../iec/types.ts';
import { getSymbol, POLOS } from '../iec/symbols/index.ts';
import {
  anchoTexto, circulo, DX_TAG, ENLACE, grupo, linea, medir, PASO_POLOS, poligono, polilinea, punto, r, TAM, texto, type Ancla, type Caja,
} from '../iec/svg.ts';
import type { CargaC, Compilado, ItemC, SerieC, ViaC } from './compile.ts';
import { INFO } from './dsl/dispositivos.ts';
import { espejos, type RefAparato } from './crossref.ts';
import { textoTiempo } from './describe.ts';
import type { DslError, NodeId, Programa } from './types.ts';

export type { Caja };

/** Medidas de la disposición (px de viewBox). */
export const GEOM = {
  /** Hueco de cable entre dos elementos en serie. */
  GAP: 10,
  /** Alto de un conductor numerado {n}. */
  HILO: 20,
  /** Distancia del inicio de un paralelo a su barra de reparto (y de la barra de unión al final). */
  PAR: 10,
  /** Desplazamiento mínimo entre ramas paralelas (como 120 → 190 en index.html). */
  DX_RAMA: 70,
  /** Paso mínimo entre vías. */
  PASO_MIN: 70,
  /** Separación horizontal mínima entre huellas de vías vecinas. */
  SEP_VIAS: 14,
  /** Del arranque de la vía al primer elemento. */
  INICIO: 15,
  /** Caída mínima del último elemento a la fila de cargas. */
  CAIDA: 20,
  /** De la parte baja de la carga a la barra N. */
  BAJO_CARGA: 20,
  /** Prolongación de las barras más allá de la última vía. */
  COLA: 20,
  /** Línea base del número de vía bajo N. */
  NUM_VIA: 20,
  /** Inicio de la tabla de referencias cruzadas bajo N. */
  ESPEJO: 30,
  /** Margen de choque entre ramas (cables, símbolos y rótulos entre sí). */
  CHOQUE: 4,
  /**
   * Distancia mínima entre un rótulo de una rama y el símbolo de otra: más cerca, «-K1 ]----» se
   * lee como si el accionamiento de la rama vecina fuera de -K1.
   */
  TEXTO_SIMBOLO: 12,
} as const;

/* ------------------------------------------------------------------------ operaciones */

type Pt = readonly [number, number];
type SimOpts = Omit<RenderOpts, 'x' | 'y'>;

/** Operación de dibujo (datos puros: se pueden desplazar antes de convertirlas en hast). */
export type Op =
  | { k: 'sim'; sym: string; x: number; y: number; o: SimOpts; dueno: string; attrs?: Properties }
  | { k: 'linea'; pts: Pt[]; nodo?: NodeId; dueno: string; clase?: string; attrs?: Properties }
  | { k: 'punto'; x: number; y: number; nodo?: NodeId; dueno: string }
  | { k: 'texto'; x: number; y: number; t: string; clase: string; tam: number; ancla: Ancla; dueno: string }
  | { k: 'hilo'; x: number; y: number; h: number; label: string; elId: string; a: NodeId; b: NodeId; dueno: string }
  | { k: 'tp'; x: number; y: number; id: string; nodo: NodeId; etiqueta: string }
  | { k: 'poligono'; pts: Pt[]; clase: string; dueno: string };

export type Capa = 'cable' | 'simbolo' | 'punto' | 'texto' | 'tp';

export interface Pieza {
  el: Element;
  /** Cajas de choque (absolutas). Los textos van en `textos`. */
  cajas: Caja[];
  textos: Caja[];
  capa: Capa;
  dueno: string;
  /** Segmentos de cable (para detectar cruces). */
  segmentos: [Pt, Pt][];
}

export interface PuntoPrueba {
  /** 'F3:1', 'K1:A1', '{3}', 'L1', 'N' (mismo formato que src/lib/ladder/probe.ts). */
  id: string;
  node: NodeId;
  /** «-F3, borne 1». */
  etiqueta: string;
}

export interface Plano {
  piezas: Pieza[];
  /** Caja del contenido (incluye textos). */
  caja: Caja;
  avisos: DslError[];
  puntos: PuntoPrueba[];
}

function mover(op: Op, dx: number, dy: number): Op {
  switch (op.k) {
    case 'linea':
    case 'poligono':
      return { ...op, pts: op.pts.map(([x, y]) => [x + dx, y + dy] as const) };
    default:
      return { ...op, x: op.x + dx, y: op.y + dy };
  }
}

const moverTodo = (ops: readonly Op[], dx: number, dy: number): Op[] => (dx === 0 && dy === 0 ? [...ops] : ops.map((o) => mover(o, dx, dy)));

function lineaOp(pts: Pt[], dueno: string, nodo?: NodeId, extra?: { clase?: string; attrs?: Properties }): Op {
  const op: Op = { k: 'linea', pts, dueno };
  if (nodo !== undefined) op.nodo = nodo;
  if (extra?.clase) op.clase = extra.clase;
  if (extra?.attrs) op.attrs = extra.attrs;
  return op;
}

function puntoOp(x: number, y: number, dueno: string, nodo?: NodeId): Op {
  const op: Op = { k: 'punto', x, y, dueno };
  if (nodo !== undefined) op.nodo = nodo;
  return op;
}

/* ------------------------------------------------------------------------ cajas */

export function cajaTexto(x: number, y: number, t: string, tam: number, ancla: Ancla): Caja {
  const w = anchoTexto(t, tam);
  const x0 = ancla === 'middle' ? x - w / 2 : ancla === 'end' ? x - w : x;
  return { minX: x0, minY: y - tam * 0.75, maxX: x0 + w, maxY: y + tam * 0.22 };
}

const num = (v: unknown): number => (typeof v === 'number' ? v : Number.parseFloat(String(v ?? '0'))) || 0;

/** Cajas de cada <text> de un árbol hast (respeta translate()). */
function cajasTextos(el: Element): Caja[] {
  const out: Caja[] = [];
  const visitar = (n: Element, ox: number, oy: number) => {
    const m = /translate\(\s*(-?[\d.]+)[\s,]+(-?[\d.]+)\s*\)/.exec(String(n.properties['transform'] ?? ''));
    const bx = ox + (m ? Number(m[1]) : 0);
    const by = oy + (m ? Number(m[2]) : 0);
    if (n.tagName === 'text') {
      const t = n.children.map((c) => (c.type === 'text' ? c.value : '')).join('');
      const tam = num(n.properties['fontSize']) || 12;
      const ancla = (String(n.properties['textAnchor'] ?? 'start') as Ancla) || 'start';
      out.push(cajaTexto(bx + num(n.properties['x']), by + num(n.properties['y']), t, tam, ancla));
      return;
    }
    for (const c of n.children) if (c.type === 'element') visitar(c, bx, by);
  };
  visitar(el, 0, 0);
  return out;
}

function cajaPuntos(pts: readonly Pt[], pad: number): Caja {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return { minX: Math.min(...xs) - pad, minY: Math.min(...ys) - pad, maxX: Math.max(...xs) + pad, maxY: Math.max(...ys) + pad };
}

/** Cajas de un tramo recto: una si es horizontal o vertical; varias pequeñas si es oblicuo. */
function cajasTramo(a: Pt, b: Pt): Caja[] {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  if (Math.abs(dx) < 1 || Math.abs(dy) < 1) return [cajaPuntos([a, b], 1)];
  const n = Math.ceil(Math.hypot(dx, dy) / 4);
  const out: Caja[] = [];
  for (let i = 0; i < n; i++) {
    const p: Pt = [a[0] + (dx * i) / n, a[1] + (dy * i) / n];
    const q: Pt = [a[0] + (dx * (i + 1)) / n, a[1] + (dy * (i + 1)) / n];
    out.push(cajaPuntos([p, q], 1));
  }
  return out;
}

export function solapan(a: Caja, b: Caja, m = 0): boolean {
  return a.minX < b.maxX + m && b.minX < a.maxX + m && a.minY < b.maxY + m && b.minY < a.maxY + m;
}

function unir(cs: readonly Caja[]): Caja {
  const c: Caja = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const x of cs) {
    c.minX = Math.min(c.minX, x.minX);
    c.minY = Math.min(c.minY, x.minY);
    c.maxX = Math.max(c.maxX, x.maxX);
    c.maxY = Math.max(c.maxY, x.maxY);
  }
  return c;
}

const desplazarCaja = (c: Caja, dx: number, dy: number): Caja => ({ minX: c.minX + dx, minY: c.minY + dy, maxX: c.maxX + dx, maxY: c.maxY + dy });

/* ------------------------------------------------------------------------ materializar */

function segmentosDe(pts: readonly Pt[]): [Pt, Pt][] {
  const out: [Pt, Pt][] = [];
  for (let i = 0; i + 1 < pts.length; i++) out.push([pts[i] as Pt, pts[i + 1] as Pt]);
  return out;
}

/** Convierte una operación en una pieza hast con sus cajas. */
export function materializar(op: Op): Pieza | null {
  switch (op.k) {
    case 'sim': {
      const el = getSymbol(op.sym).render({ ...op.o, x: op.x, y: op.y });
      if (op.attrs) Object.assign(el.properties, op.attrs);
      const g = medir(el, { textos: false });
      const cajas = Number.isFinite(g.minX) ? [g] : [];
      return { el, cajas, textos: cajasTextos(el), capa: 'simbolo', dueno: op.dueno, segmentos: [] };
    }
    case 'linea': {
      const props: Properties = { ...(op.attrs ?? {}) };
      if (op.nodo !== undefined) props['dataNode'] = op.nodo;
      const clase = op.clase ?? 'iec-w';
      const p0 = op.pts[0] as Pt;
      const p1 = op.pts[1] as Pt;
      const el = op.pts.length === 2 ? linea(p0[0], p0[1], p1[0], p1[1], clase, props) : polilinea(op.pts, clase, props);
      // Una caja por tramo (una polilínea en «L» no ocupa la esquina vacía); los tramos oblicuos
      // se trocean para que su caja siga de cerca a la línea.
      const cajas = segmentosDe(op.pts).flatMap(([a, b]) => cajasTramo(a, b));
      return { el, cajas, textos: [], capa: 'cable', dueno: op.dueno, segmentos: clase === 'iec-w' ? segmentosDe(op.pts) : [] };
    }
    case 'punto':
      return { el: punto(op.x, op.y, op.nodo), cajas: [cajaPuntos([[op.x, op.y]], 4)], textos: [], capa: 'punto', dueno: op.dueno, segmentos: [] };
    case 'texto':
      return {
        el: texto(op.x, op.y, op.t, op.clase, op.tam, op.ancla),
        cajas: [],
        textos: [cajaTexto(op.x, op.y, op.t, op.tam, op.ancla)],
        capa: 'texto',
        dueno: op.dueno,
        segmentos: [],
      };
    case 'hilo': {
      const m = op.y + op.h / 2;
      const ty = m + 4;
      const el = grupo({ className: ['iec-hilo'], dataEl: op.elId, dataA: op.a, dataB: op.b }, [
        linea(op.x, op.y, op.x, m, 'iec-w iec-a', { dataNode: op.a }),
        linea(op.x, m, op.x, op.y + op.h, 'iec-w iec-b', { dataNode: op.b }),
        texto(op.x + 6, ty, op.label, 'iec-term iec-num-hilo', TAM.borne, 'start'),
      ]);
      return {
        el,
        cajas: [cajaPuntos([[op.x, op.y], [op.x, op.y + op.h]], 1)],
        textos: [cajaTexto(op.x + 6, ty, op.label, TAM.borne, 'start')],
        capa: 'cable',
        dueno: op.dueno,
        segmentos: [[[op.x, op.y], [op.x, op.y + op.h]]],
      };
    }
    case 'tp':
      return {
        el: circulo(op.x, op.y, 6, 'iec-tp', { dataTp: op.id, dataNode: op.nodo, fill: 'transparent', stroke: 'none' }),
        cajas: [],
        textos: [],
        capa: 'tp',
        dueno: 'tp',
        segmentos: [],
      };
    case 'poligono':
      return { el: poligono(op.pts, op.clase), cajas: [cajaPuntos(op.pts, 0)], textos: [], capa: 'simbolo', dueno: op.dueno, segmentos: [] };
  }
}

/** Todas las cajas (símbolos, cables y textos) de unas operaciones. */
function cajasDe(ops: readonly Op[]): Caja[] {
  const out: Caja[] = [];
  for (const op of ops) {
    const p = materializar(op);
    if (p) out.push(...p.cajas, ...p.textos);
  }
  return out;
}

const chocan = (as: readonly Caja[], bs: readonly Caja[], m: number): boolean => as.some((a) => bs.some((b) => solapan(a, b, m)));

/** Cajas de unas operaciones separadas en símbolos, cables (y puntos) y rótulos. */
interface CajasRama {
  sim: Caja[];
  cable: Caja[];
  txt: Caja[];
}

function cajasRama(ops: readonly Op[]): CajasRama {
  const out: CajasRama = { sim: [], cable: [], txt: [] };
  for (const op of ops) {
    const p = materializar(op);
    if (!p) continue;
    (p.capa === 'simbolo' ? out.sim : out.cable).push(...p.cajas);
    out.txt.push(...p.textos);
  }
  return out;
}

const moverRama = (c: CajasRama, dx: number): CajasRama => ({
  sim: c.sim.map((x) => desplazarCaja(x, dx, 0)),
  cable: c.cable.map((x) => desplazarCaja(x, dx, 0)),
  txt: c.txt.map((x) => desplazarCaja(x, dx, 0)),
});

/** ¿Chocan dos ramas? 4 px entre todo; 12 px entre el rótulo de una y el símbolo de la otra. */
function chocanRamas(a: CajasRama, b: CajasRama): boolean {
  const todas = (c: CajasRama) => [...c.sim, ...c.cable, ...c.txt];
  return (
    chocan(todas(a), todas(b), GEOM.CHOQUE) ||
    chocan(a.txt, b.sim, GEOM.TEXTO_SIMBOLO) ||
    chocan(a.sim, b.txt, GEOM.TEXTO_SIMBOLO)
  );
}

/* ------------------------------------------------------------------------ mando: bloques */

interface Bloque {
  ops: Op[];
  h: number;
  /** Extremo inferior de cada conductor {n} (relativo al bloque). */
  anclas: Map<string, Pt>;
}

interface Ctx {
  p: Programa;
  /** Designaciones de bobinas que dibujan su «-K1» arriba (enclavamiento a su derecha). */
  tagArriba: ReadonlySet<string>;
}

function simboloContacto(it: Extract<ItemC, { t: 'contacto' }>): { sym: string; actuador?: Actuador } {
  if (it.cond === 'fuse') return { sym: 'fusible' };
  if (it.cond === 'breaker') return { sym: 'interruptor-automatico' };
  const sym = it.nc ? 'contacto-nc' : 'contacto-na';
  if (it.timed) return { sym, actuador: it.timed === 'on' ? 'temporizado-on' : 'temporizado-off' };
  if (it.kind === 'guardamotor') return it.terms[0].startsWith('9') ? { sym, actuador: 'termico' } : { sym };
  const a = it.kind ? INFO[it.kind].actuador : undefined;
  return a ? { sym, actuador: a } : { sym };
}

function bloqueContacto(it: Extract<ItemC, { t: 'contacto' }>, ctx: Ctx): Bloque {
  const { sym, actuador } = simboloContacto(it);
  const def = getSymbol(sym);
  const h = def.anchors.bottom.y - def.anchors.top.y;
  const o: SimOpts = { tag: it.dev, terms: it.terms, elId: it.elId };
  if (actuador) o.actuador = actuador;
  const dec = ctx.p.devices[it.dev];
  if (dec?.label && it.kind && INFO[it.kind].entrada) o.rotulo = dec.label;
  const dueno = it.elId;
  return {
    ops: [
      { k: 'sim', sym, x: -def.anchors.top.x, y: -def.anchors.top.y, o, dueno, attrs: { dataA: it.a, dataB: it.b } },
      { k: 'tp', x: 0, y: 0, id: `${it.dev}:${it.terms[0]}`, nodo: it.a, etiqueta: `-${it.dev}, borne ${it.terms[0]}` },
      { k: 'tp', x: 0, y: h, id: `${it.dev}:${it.terms[1]}`, nodo: it.b, etiqueta: `-${it.dev}, borne ${it.terms[1]}` },
    ],
    h,
    anclas: new Map(),
  };
}

function bloqueHilo(it: Extract<ItemC, { t: 'hilo' }>): Bloque {
  const h = GEOM.HILO;
  return {
    ops: [
      { k: 'hilo', x: 0, y: 0, h, label: it.label, elId: it.elId, a: it.a, b: it.b, dueno: it.elId },
      { k: 'tp', x: 0, y: h, id: it.elId, nodo: it.b, etiqueta: `Conductor ${it.elId}` },
    ],
    h,
    anclas: new Map([[it.label, [0, h] as const]]),
  };
}

function bloqueItem(it: ItemC, ctx: Ctx): Bloque {
  switch (it.t) {
    case 'contacto':
      return bloqueContacto(it, ctx);
    case 'hilo':
      return bloqueHilo(it);
    case 'serie':
      return bloqueSerie(it, ctx);
    case 'paralelo':
      return bloqueParalelo(it, ctx);
  }
}

function fusionarAnclas(dst: Map<string, Pt>, src: ReadonlyMap<string, Pt>, dx: number, dy: number): void {
  for (const [k, [x, y]] of src) dst.set(k, [x + dx, y + dy]);
}

function bloqueSerie(sr: SerieC, ctx: Ctx): Bloque {
  const ops: Op[] = [];
  const anclas = new Map<string, Pt>();
  let y = 0;
  sr.items.forEach((it, i) => {
    if (i > 0) {
      ops.push(lineaOp([[0, y], [0, y + GEOM.GAP]], `cable:${it.a}`, it.a));
      y += GEOM.GAP;
    }
    const b = bloqueItem(it, ctx);
    ops.push(...moverTodo(b.ops, 0, y));
    fusionarAnclas(anclas, b.anclas, 0, y);
    y += b.h;
  });
  return { ops, h: y, anclas };
}

function bloqueParalelo(p: Extract<ItemC, { t: 'paralelo' }>, ctx: Ctx): Bloque {
  const ramas = p.ramas.map((rm) => bloqueSerie(rm, ctx));
  const maxH = Math.max(...ramas.map((b) => b.h));
  const T = 2 * GEOM.PAR;
  const banda = (dx: number): Caja => ({ minX: dx - 1, minY: -GEOM.PAR, maxX: dx + 1, maxY: maxH + GEOM.PAR });
  const dxs: number[] = [0];
  const r0 = cajasRama(ramas[0]?.ops ?? []);
  const colocadas: CajasRama = { ...r0, cable: [...r0.cable, banda(0)] };
  for (let j = 1; j < ramas.length; j++) {
    const propias = cajasRama(ramas[j]?.ops ?? []);
    let dx = (dxs[j - 1] ?? 0) + GEOM.DX_RAMA;
    let cand = moverRama(propias, dx);
    for (let n = 0; n < 200; n++) {
      cand = moverRama(propias, dx);
      cand.cable.push(banda(dx));
      if (!chocanRamas(cand, colocadas)) break;
      dx += 5;
    }
    dxs.push(dx);
    colocadas.sim.push(...cand.sim);
    colocadas.cable.push(...cand.cable);
    colocadas.txt.push(...cand.txt);
  }
  const ult = dxs[dxs.length - 1] ?? 0;
  const yUnion = T + maxH + GEOM.PAR;
  const da = `cable:${p.a}`;
  const db = `cable:${p.b}`;
  const ops: Op[] = [
    lineaOp([[0, 0], [0, GEOM.PAR]], da, p.a),
    lineaOp([[0, GEOM.PAR], [ult, GEOM.PAR]], da, p.a),
    lineaOp([[0, yUnion], [ult, yUnion]], db, p.b),
    lineaOp([[0, yUnion], [0, yUnion + GEOM.PAR]], db, p.b),
    puntoOp(0, GEOM.PAR, da, p.a),
    puntoOp(0, yUnion, db, p.b),
  ];
  const anclas = new Map<string, Pt>();
  ramas.forEach((b, j) => {
    const dx = dxs[j] ?? 0;
    if (j > 0 && j < ramas.length - 1) ops.push(puntoOp(dx, GEOM.PAR, da, p.a), puntoOp(dx, yUnion, db, p.b));
    ops.push(lineaOp([[dx, GEOM.PAR], [dx, T]], da, p.a));
    ops.push(...moverTodo(b.ops, dx, T));
    ops.push(lineaOp([[dx, T + b.h], [dx, yUnion]], db, p.b));
    fusionarAnclas(anclas, b.anclas, dx, T);
  });
  return { ops, h: yUnion + GEOM.PAR, anclas };
}

/* ------------------------------------------------------------------------ mando: cargas y espejos */

function simboloCarga(c: CargaC, p: Programa): string {
  const k = p.devices[c.dev]?.kind;
  return (k && INFO[k].simboloCarga) || (c.kind === 'lamp' ? 'lampara' : c.kind === 'horn' ? 'bocina' : c.kind === 'timer-coil' ? 'bobina-retardo-on' : 'bobina');
}

function opsCarga(c: CargaC, y: number, ctx: Ctx): { ops: Op[]; h: number } {
  const sym = simboloCarga(c, ctx.p);
  const def = getSymbol(sym);
  const dec = ctx.p.devices[c.dev];
  const o: SimOpts = { elId: c.id, terms: c.terms };
  const arriba = ctx.tagArriba.has(c.dev);
  if (!arriba) o.tag = c.dev;
  if (c.kind === 'lamp') {
    const rot = [dec?.color ?? '', dec?.label ?? ''].filter(Boolean).join(' ');
    if (rot) o.rotulo = rot;
  } else {
    const rot = [dec?.label ?? '', dec?.presetMs !== undefined ? textoTiempo(dec.presetMs) : ''].filter(Boolean).join(' · ');
    if (rot) o.rotulo = rot;
  }
  const h = def.anchors.bottom.y - def.anchors.top.y;
  const ops: Op[] = [
    { k: 'sim', sym, x: -def.anchors.top.x, y: y - def.anchors.top.y, o, dueno: `carga:${c.id}`, attrs: { dataA: c.a, dataB: c.b } },
    { k: 'tp', x: 0, y, id: `${c.dev}:${c.terms[0]}`, nodo: c.a, etiqueta: `-${c.dev}, borne ${c.terms[0]}` },
    { k: 'tp', x: 0, y: y + h, id: `${c.dev}:${c.terms[1]}`, nodo: c.b, etiqueta: `-${c.dev}, borne ${c.terms[1]}` },
  ];
  if (arriba) ops.push({ k: 'texto', x: DX_TAG, y: y + 10, t: `-${c.dev}`, clase: 'iec-tag', tam: TAM.tag, ancla: 'start', dueno: `carga:${c.id}` });
  return { ops, h };
}

/** Tabla NA | NC de contactos bajo una bobina (centrada en el eje de la vía). */
function opsEspejo(ref: RefAparato, y0: number): Op[] {
  const tam = TAM.borne;
  const na = ref.contactos.filter((c) => !c.nc).map((c) => ({ t: `${c.terms[0]}-${c.terms[1]}`, v: String(c.via) }));
  const nc = ref.contactos.filter((c) => c.nc).map((c) => ({ t: `${c.terms[0]}-${c.terms[1]}`, v: String(c.via) }));
  if (ref.potencia) na.push({ t: '1-6', v: 'pot' });
  if (!na.length && !nc.length) return [];
  const ancho = (xs: { t: string; v: string }[]) => Math.max(anchoTexto('NA', tam), ...xs.map((e) => anchoTexto(`${e.t} ${e.v}`, tam)));
  const pad = 5;
  const wa = Math.ceil(ancho(na));
  const wc = Math.ceil(ancho(nc));
  const filas = Math.max(na.length, nc.length);
  const dueno = `espejo:${ref.tag}`;
  const yH = y0 + 9;
  const yL = y0 + 13;
  const ops: Op[] = [
    { k: 'texto', x: -(pad + wa / 2), y: yH, t: 'NA', clase: 'iec-term iec-espejo-tit', tam, ancla: 'middle', dueno },
    { k: 'texto', x: pad + wc / 2, y: yH, t: 'NC', clase: 'iec-term iec-espejo-tit', tam, ancla: 'middle', dueno },
    lineaOp([[-(wa + pad), yL], [wc + pad, yL]], dueno, undefined, { clase: 'iec-ink iec-espejo' }),
    lineaOp([[0, y0], [0, yL + filas * 13 + 3]], dueno, undefined, { clase: 'iec-ink iec-espejo' }),
  ];
  na.forEach((e, i) => {
    const y = yL + 12 * (i + 1) + i;
    ops.push(
      { k: 'texto', x: -(wa + pad), y, t: e.t, clase: 'iec-term', tam, ancla: 'start', dueno },
      { k: 'texto', x: -pad, y, t: e.v, clase: 'iec-txt iec-espejo-via', tam, ancla: 'end', dueno },
    );
  });
  nc.forEach((e, i) => {
    const y = yL + 12 * (i + 1) + i;
    ops.push(
      { k: 'texto', x: pad, y, t: e.t, clase: 'iec-term', tam, ancla: 'start', dueno },
      { k: 'texto', x: wc + pad, y, t: e.v, clase: 'iec-txt iec-espejo-via', tam, ancla: 'end', dueno },
    );
  });
  return ops;
}

/* ------------------------------------------------------------------------ mando: disposición */

export interface OpcionesDisposicion {
  /** Línea del DSL de cada vía (para los avisos). */
  lineaVia?: (n: number) => number;
}

interface ViaDispuesta {
  v: ViaC;
  cuerpo: Bloque;
  inicioY: number;
  anclasAbs: Map<string, Pt>;
  ops: Op[];
  ax: number;
  izq: number;
  der: number;
}

function huella(ops: readonly Op[]): { izq: number; der: number } {
  const c = unir(cajasDe(ops));
  return Number.isFinite(c.minX) ? { izq: -c.minX, der: c.maxX } : { izq: 0, der: 0 };
}

const arriba5 = (x: number) => Math.ceil(x / 5) * 5;

export function disponerMando(c: Compilado, op: OpcionesDisposicion = {}): Plano {
  const p = c.programa;
  const avisos: DslError[] = [];
  const lineaVia = op.lineaVia ?? (() => 1);
  const tagArriba = new Set<string>();
  for (const [a, b] of p.enclavamientos) {
    const va = c.vias.find((v) => v.carga?.dev === a)?.n ?? 0;
    const vb = c.vias.find((v) => v.carga?.dev === b)?.n ?? 0;
    tagArriba.add(va <= vb ? a : b);
  }
  const ctx: Ctx = { p, tagArriba };

  // -------- columna de alimentación (transformador y fusible del mando)
  const alim = p.alimentacion;
  const colOps: Op[] = [];
  let barraY = 34;
  const hayColumna = Boolean(alim?.fusible || alim?.transformador);
  if (hayColumna) {
    // Con transformador, el primario va entre L1 y L2 (como en el motor de simulación) y la tensión
    // de mando se rotula junto al transformador; el punto de prueba L1 es el secundario.
    const conT = Boolean(alim?.transformador);
    colOps.push({ k: 'texto', x: 0, y: 10, t: conT ? 'L1–L2' : 'L1', clase: 'iec-tag iec-barra', tam: 13, ancla: 'middle', dueno: 'alim' });
    if (alim?.texto && !conT) colOps.push({ k: 'texto', x: 14, y: 10, t: alim.texto, clase: 'iec-rotulo', tam: TAM.rotulo, ancla: 'start', dueno: 'alim' });
    if (!conT) colOps.push({ k: 'tp', x: 0, y: 16, id: 'L1', nodo: 'L1', etiqueta: 'Línea L1 (origen del mando)' });
    let y = 16;
    const piezas: { sym: string; tag: string; nodoArriba?: NodeId; nodoAbajo: NodeId }[] = [];
    if (alim?.transformador) piezas.push({ sym: 'transformador', tag: alim.transformador, nodoAbajo: 'L1' });
    if (alim?.fusible) piezas.push({ sym: 'fusible', tag: alim.fusible, nodoArriba: 'L1', nodoAbajo: c.barra });
    piezas.forEach((pz, i) => {
      const def = getSymbol(pz.sym);
      const top = y + 8;
      colOps.push(lineaOp([[0, y], [0, top]], `alim:${i}`, i === 0 && pz.sym === 'transformador' ? undefined : pz.nodoArriba ?? 'L1'));
      const o: SimOpts = { tag: pz.tag, elId: pz.tag };
      if (pz.sym === 'fusible') o.terms = ['1', '2'];
      if (pz.sym === 'transformador' && alim?.texto) o.rotulo = alim.texto;
      const attrs: Properties = pz.sym === 'fusible' ? { dataA: 'L1', dataB: pz.nodoAbajo } : {};
      colOps.push({ k: 'sim', sym: pz.sym, x: -def.anchors.top.x, y: top, o, dueno: `alim:${pz.tag}`, attrs });
      const h = def.anchors.bottom.y - def.anchors.top.y;
      if (pz.sym === 'transformador') colOps.push({ k: 'tp', x: 0, y: top + h, id: 'L1', nodo: 'L1', etiqueta: 'Línea L1 (secundario del transformador)' });
      if (pz.sym === 'fusible') {
        colOps.push(
          { k: 'tp', x: 0, y: top, id: `${pz.tag}:1`, nodo: 'L1', etiqueta: `-${pz.tag}, borne 1` },
          { k: 'tp', x: 0, y: top + h, id: `${pz.tag}:2`, nodo: pz.nodoAbajo, etiqueta: `-${pz.tag}, borne 2` },
        );
      }
      y = top + h;
    });
    barraY = arriba5(y + 15);
    colOps.push(lineaOp([[0, y], [0, barraY]], 'alim:bajada', c.barra));
  }

  // -------- fase A: cuerpos y alturas de inicio
  const dispuestas: ViaDispuesta[] = [];
  const anclasGlobales = new Map<string, { via: number; pt: Pt }>();
  for (const v of c.vias) {
    const cuerpo = bloqueSerie(v.cuerpo, ctx);
    let inicioY = barraY;
    if (v.desdeHilo !== undefined) inicioY = anclasGlobales.get(v.desdeHilo)?.pt[1] ?? barraY;
    const top = inicioY + GEOM.INICIO;
    const anclasAbs = new Map<string, Pt>();
    for (const [k, [x, y]] of cuerpo.anclas) {
      anclasAbs.set(k, [x, y + top]);
      anclasGlobales.set(k, { via: v.n, pt: [x, y + top] });
    }
    dispuestas.push({ v, cuerpo, inicioY, anclasAbs, ops: [], ax: 0, izq: 0, der: 0 });
  }

  // -------- fase B: fila de cargas y barra N
  let filaCargas = barraY + 60;
  for (const d of dispuestas) {
    const fondo = d.cuerpo.h > 0 ? d.inicioY + GEOM.INICIO + d.cuerpo.h : d.inicioY;
    filaCargas = Math.max(filaCargas, fondo + GEOM.CAIDA);
  }
  filaCargas = arriba5(filaCargas);
  const altoCarga = 50;
  const nY = filaCargas + altoCarga + GEOM.BAJO_CARGA;
  const refs = new Map(espejos(p).map((x) => [x.tag, x]));

  // -------- fase C: operaciones de cada vía (eje en x = 0) y empaquetado en columnas
  for (const d of dispuestas) {
    const { v } = d;
    const ops: Op[] = [];
    const dv = `via:${v.n}`;
    const top = d.inicioY + GEOM.INICIO;
    if (d.cuerpo.h > 0) {
      ops.push(lineaOp([[0, d.inicioY], [0, top]], `cable:${v.inicio}`, v.inicio));
      ops.push(...moverTodo(d.cuerpo.ops, 0, top));
      ops.push(lineaOp([[0, top + d.cuerpo.h], [0, filaCargas]], `cable:${v.cuerpo.b}`, v.cuerpo.b));
    } else {
      ops.push(lineaOp([[0, d.inicioY], [0, filaCargas]], `cable:${v.inicio}`, v.inicio));
    }
    if (v.desdeHilo === undefined) ops.push(puntoOp(0, d.inicioY, `cable:${v.inicio}`, v.inicio));
    if (v.carga) {
      const lc = opsCarga(v.carga, filaCargas, ctx);
      ops.push(...lc.ops);
      ops.push(lineaOp([[0, filaCargas + lc.h], [0, nY]], 'cable:N', v.carga.b));
    }
    ops.push(puntoOp(0, nY, 'cable:N', 'N'));
    ops.push({ k: 'texto', x: 0, y: nY + GEOM.NUM_VIA, t: String(v.n), clase: 'iec-term iec-num-via', tam: TAM.tag, ancla: 'middle', dueno: dv });
    const ref = v.carga ? refs.get(v.carga.dev) : undefined;
    if (ref) ops.push(...opsEspejo(ref, nY + GEOM.ESPEJO));
    d.ops = ops;
    const h = huella(ops);
    d.izq = h.izq;
    d.der = h.der;
  }
  // La columna de alimentación queda por encima de la barra y las vías por debajo: la primera vía
  // solo necesita dejar sitio a sus propios rótulos de la izquierda.
  let previo: { ax: number; der: number } | null = null;
  for (const d of dispuestas) {
    d.ax = previo
      ? arriba5(Math.max(previo.ax + GEOM.PASO_MIN, previo.ax + previo.der + GEOM.SEP_VIAS + d.izq))
      : arriba5(hayColumna ? Math.max(GEOM.PASO_MIN, d.izq + 20) : Math.max(d.izq + 10, 40));
    previo = { ax: d.ax, der: d.der };
  }

  // -------- fase D: barras, derivaciones y enclavamientos
  const ops: Op[] = [...colOps];
  for (const d of dispuestas) ops.push(...moverTodo(d.ops, d.ax, 0));
  const primera = dispuestas[0];
  const ultima = dispuestas[dispuestas.length - 1];
  const x0 = hayColumna ? 0 : (primera?.ax ?? 40) - 30;
  const desdeBarra = dispuestas.filter((d) => d.v.desdeHilo === undefined);
  const xFinBarra = Math.max(x0 + 20, ...desdeBarra.map((d) => d.ax + GEOM.COLA));
  const xFinN = Math.max(x0 + 20, (ultima?.ax ?? x0) + GEOM.COLA);
  ops.push(lineaOp([[x0, barraY], [xFinBarra, barraY]], 'barra', c.barra));
  ops.push(lineaOp([[x0, nY], [xFinN, nY]], 'barra:N', 'N'));
  if (!hayColumna) {
    ops.push({ k: 'texto', x: x0 - 6, y: barraY + 4, t: 'L1', clase: 'iec-tag iec-barra', tam: 13, ancla: 'end', dueno: 'barra' });
    ops.push({ k: 'tp', x: x0, y: barraY, id: 'L1', nodo: 'L1', etiqueta: 'Línea L1 (origen del mando)' });
    if (alim?.texto) ops.push({ k: 'texto', x: x0, y: barraY - 14, t: alim.texto, clase: 'iec-rotulo', tam: TAM.rotulo, ancla: 'start', dueno: 'barra' });
  }
  ops.push({ k: 'texto', x: x0 - 6, y: nY + 4, t: 'N', clase: 'iec-tag iec-barra', tam: 13, ancla: 'end', dueno: 'barra:N' });
  ops.push({ k: 'tp', x: x0, y: nY, id: 'N', nodo: 'N', etiqueta: 'Neutro N' });

  // Derivaciones: una barra horizontal por conductor {n} del que arrancan vías.
  const derivaciones: { label: string; nodo: NodeId; x: number; y: number; xFin: number; origen: number; destinos: number[] }[] = [];
  const porHilo = new Map<string, ViaDispuesta[]>();
  for (const d of dispuestas) if (d.v.desdeHilo !== undefined) porHilo.set(d.v.desdeHilo, [...(porHilo.get(d.v.desdeHilo) ?? []), d]);
  for (const [label, destinos] of porHilo) {
    const g = anclasGlobales.get(label);
    const fuente = dispuestas.find((d) => d.v.n === g?.via);
    if (!g || !fuente) continue;
    const x = fuente.ax + g.pt[0];
    const y = g.pt[1];
    const nodo = c.hilos.get(label) ?? '';
    const xs = destinos.map((d) => d.ax).sort((a, b) => a - b);
    const xFin = xs[xs.length - 1] ?? x;
    const dd = `cable:${nodo}`;
    ops.push(lineaOp([[x, y], [xFin, y]], dd, nodo), puntoOp(x, y, dd, nodo));
    for (const xd of xs.slice(0, -1)) ops.push(puntoOp(xd, y, dd, nodo));
    derivaciones.push({ label, nodo, x, y, xFin, origen: fuente.v.n, destinos: destinos.map((d) => d.v.n) });
  }

  // Enclavamientos mecánicos: discontinuo entre bobinas con triángulo en el centro.
  for (const [a, b] of p.enclavamientos) {
    const da = dispuestas.find((d) => d.v.carga?.dev === a);
    const db = dispuestas.find((d) => d.v.carga?.dev === b);
    if (!da || !db) continue;
    const [i, j] = da.ax <= db.ax ? [da, db] : [db, da];
    const y = filaCargas + 25;
    const xa = i.ax + 14;
    const xb = j.ax - 14;
    const xm = r((xa + xb) / 2);
    const dueno = `enclavamiento:${a}-${b}`;
    ops.push(
      lineaOp([[xa, y], [xb, y]], dueno, undefined, { clase: 'iec-ink iec-link iec-enclavamiento', attrs: { strokeDasharray: ENLACE.dash, strokeWidth: ENLACE.ancho } }),
      { k: 'poligono', pts: [[xm - 6, y - 9], [xm + 6, y - 9], [xm, y]], clase: 'iec-ink iec-enclavamiento', dueno },
    );
    const entre = dispuestas.filter((d) => d.ax > i.ax && d.ax < j.ax);
    if (entre.length) {
      avisos.push({
        linea: lineaVia(j.v.n),
        columna: 1,
        mensaje: `El enclavamiento mecánico entre -${a} y -${b} cruza ${entre.length === 1 ? 'la vía' : 'las vías'} ${entre.map((d) => d.v.n).join(', ')}: escribe sus bobinas en vías contiguas`,
      });
    }
  }

  // -------- fase E: piezas, cajas y comprobaciones
  const piezas: Pieza[] = [];
  for (const o of ops) {
    const pz = materializar(o);
    if (pz) piezas.push(pz);
  }
  for (const dv of derivaciones) {
    const cruza = piezas.filter(
      (pz) =>
        pz.dueno !== `cable:${dv.nodo}` &&
        pz.segmentos.some(([[x1, y1], [x2, y2]]) => x1 === x2 && x1 > dv.x + 0.5 && x1 < dv.xFin - 0.5 && Math.min(y1, y2) < dv.y - 0.5 && Math.max(y1, y2) > dv.y + 0.5),
    );
    const barra: Caja = { minX: dv.x, minY: dv.y - 1, maxX: dv.xFin, maxY: dv.y + 1 };
    const tapa = piezas.some((pz) => pz.textos.some((t) => solapan(t, barra)));
    if (cruza.length || tapa) {
      const otras = [...new Set(dispuestas.filter((d) => d.ax > dv.x && d.ax < dv.xFin && !dv.destinos.includes(d.v.n) && d.v.n !== dv.origen).map((d) => d.v.n))];
      avisos.push({
        linea: lineaVia(dv.destinos[0] ?? 1),
        columna: 1,
        mensaje: `La derivación desde el conductor {${dv.label}} (vía ${dv.origen}) ${otras.length ? `cruza la vía ${otras.join(', ')}` : 'pasa sobre otros elementos'}: escribe seguidas las vías que arrancan en {${dv.label}}`,
      });
    }
  }
  avisos.push(...solapamientos(piezas).map((m) => ({ linea: 1, columna: 1, mensaje: m })));

  return { piezas, caja: cajaPlano(piezas), avisos, puntos: puntosDe(ops) };
}

/** Caja total del dibujo. */
function cajaPlano(piezas: readonly Pieza[]): Caja {
  return unir(piezas.flatMap((p) => [...p.cajas, ...p.textos]));
}

function puntosDe(ops: readonly Op[]): PuntoPrueba[] {
  const out: PuntoPrueba[] = [];
  const vistos = new Set<string>();
  const tps = ops.filter((o): o is Extract<Op, { k: 'tp' }> => o.k === 'tp');
  const orden = [...tps.filter((t) => t.id === 'L1' || t.id === 'N'), ...tps.filter((t) => t.id !== 'L1' && t.id !== 'N')];
  for (const t of orden) {
    if (vistos.has(t.id)) continue;
    vistos.add(t.id);
    out.push({ id: t.id, node: t.nodo, etiqueta: t.etiqueta });
  }
  return out;
}

/**
 * Solapamientos visibles: un texto sobre cualquier pieza de OTRO dueño (símbolo, cable, punto u otro
 * texto) o dos símbolos de dueños distintos que se tocan. Devuelve mensajes (vacío = limpio).
 */
export function solapamientos(piezas: readonly Pieza[]): string[] {
  const out: string[] = [];
  const textos = piezas.flatMap((p) => p.textos.map((c) => ({ c, d: p.dueno })));
  const cajas = piezas.flatMap((p) => p.cajas.map((c) => ({ c, d: p.dueno, capa: p.capa })));
  const nombre = (d: string) => d.replace(/^cable:.*/, 'un cable').replace(/^carga:/, 'la carga -').replace(/^via:/, 'la vía ');
  for (let i = 0; i < textos.length; i++) {
    const a = textos[i];
    if (!a) continue;
    for (let j = i + 1; j < textos.length; j++) {
      const b = textos[j];
      if (b && a.d !== b.d && solapan(a.c, b.c)) out.push(`Rótulos encimados: ${nombre(a.d)} y ${nombre(b.d)}`);
    }
    for (const b of cajas) if (a.d !== b.d && solapan(a.c, b.c)) out.push(`Un rótulo de ${nombre(a.d)} queda sobre ${nombre(b.d)}`);
  }
  const sims = cajas.filter((x) => x.capa === 'simbolo');
  for (let i = 0; i < sims.length; i++) {
    for (let j = i + 1; j < sims.length; j++) {
      const a = sims[i];
      const b = sims[j];
      if (a && b && a.d !== b.d && solapan(a.c, b.c)) out.push(`Símbolos encimados: ${nombre(a.d)} y ${nombre(b.d)}`);
    }
  }
  return [...new Set(out)];
}

/* ------------------------------------------------------------------------ potencia */

const FASES = ['L1', 'L2', 'L3'] as const;
const SALIDA_T = ['T1', 'T2', 'T3'] as const;
const MOTOR_1 = ['U1', 'V1', 'W1'] as const;
const MOTOR_2 = ['U2', 'V2', 'W2'] as const;

/** Símbolo de potencia de cada papel. */
function simPotencia(rol: string, p: Programa, tag: string): string {
  if (rol === 'interruptor') return p.devices[tag]?.kind === 'interruptor' || p.devices[tag]?.kind === 'guardamotor' || !p.devices[tag] ? 'guardamotor-3p' : 'interruptor-3p';
  if (rol === 'termico') return 'rele-termico-3p';
  if (rol === 'motor') return 'motor-3f';
  return 'contactor-3p';
}

function x0Polos(sym: string): number {
  return POLOS[sym]?.[0]?.top.x ?? 0;
}

/** Tripolar colocado con su polo L1 en x (y su borde superior en y). */
function tripolar(sym: string, tag: string, x: number, y: number, p: Programa): Op {
  const o: SimOpts = { tag };
  const lab = p.devices[tag]?.label;
  if (lab) o.rotulo = lab;
  return { k: 'sim', sym, x: x - x0Polos(sym), y, o, dueno: `pot:${tag}` };
}

/** Tres conductores verticales (uno por fase) con su data-node. */
function tresCables(xs: readonly number[], y1: number, y2: number, nodos: readonly string[]): Op[] {
  return xs.map((x, k) => lineaOp([[x, y1], [x, y2]], `cable:${nodos[k]}`, nodos[k]));
}

/** Coloca un bloque de operaciones a la derecha (dx mínimo múltiplo de 5) sin chocar con `fijas`. */
function aLaDerecha(fijas: readonly Op[], nuevas: (x: number) => Op[], xMin: number): number {
  const base = cajasDe(fijas);
  let x = arriba5(xMin);
  for (let n = 0; n < 200; n++) {
    if (!chocan(cajasDe(nuevas(x)), base, 8)) return x;
    x += 5;
  }
  return x;
}

export function disponerPotencia(p: Programa): Plano | null {
  const pot = p.potencia;
  if (!pot) return null;
  const m = pot.map;
  const P = PASO_POLOS;
  const xs = [0, P, 2 * P];
  const ops: Op[] = [];
  FASES.forEach((f, k) => {
    ops.push({ k: 'texto', x: xs[k] ?? 0, y: 10, t: f, clase: 'iec-tag iec-fase', tam: 13, ancla: 'middle', dueno: 'pot:fases' });
  });
  const nodo = (pre: string, f: readonly string[]) => f.map((x) => `pot:${pre ? `${pre}:` : ''}${x}`);
  const nL = nodo('', FASES);
  const q = m['interruptor'] ?? 'Q1';
  const nQ = FASES.map((f) => `pot:${f}:${q}`);
  const nT = nodo('', SALIDA_T);
  const nU = nodo('', MOTOR_1);
  ops.push(...tresCables(xs, 16, 24, nL));
  ops.push(tripolar(simPotencia('interruptor', p, q), q, 0, 24, p));
  let y = 74;
  const termico = m['termico'];

  const motorEn = (yM: number, seis: boolean): Op[] => {
    const tag = m['motor'] ?? 'M1';
    const o: SimOpts = { tag, elId: tag };
    const lab = p.devices[tag]?.label;
    if (lab) o.rotulo = lab;
    const res: Op[] = [{ k: 'sim', sym: 'motor-3f', x: -x0Polos('motor-3f'), y: yM, o, dueno: `pot:${tag}` }];
    if (seis) {
      const n2 = nodo('', MOTOR_2);
      res.push(
        lineaOp([[15, yM + 65], [0, yM + 80], [0, yM + 90]], `cable:${n2[0]}`, n2[0]),
        lineaOp([[30, yM + 70], [30, yM + 90]], `cable:${n2[1]}`, n2[1]),
        lineaOp([[45, yM + 65], [60, yM + 80], [60, yM + 90]], `cable:${n2[2]}`, n2[2]),
      );
      MOTOR_2.forEach((t, k) => res.push({ k: 'texto', x: (xs[k] ?? 0) - 4, y: yM + 88, t, clase: 'iec-term', tam: TAM.borne, ancla: 'end', dueno: `pot:${tag}` }));
    }
    return res;
  };

  if (pot.plantilla === 'directo') {
    const k1 = m['linea'] ?? 'K1';
    ops.push(...tresCables(xs, y, y + 16, nQ));
    y += 16;
    ops.push(tripolar('contactor-3p', k1, 0, y, p));
    y += 50;
    if (termico) {
      ops.push(...tresCables(xs, y, y + 16, nT));
      y += 16;
      ops.push(tripolar('rele-termico-3p', termico, 0, y, p));
      y += 50;
    }
    ops.push(...tresCables(xs, y, y + 16, termico ? nU : nT));
    y += 16;
    ops.push(...motorEn(y, false));
  } else if (pot.plantilla === 'inversion') {
    const k1 = m['adelante'] ?? 'K1';
    const k2 = m['atras'] ?? 'K2';
    const yK = y + 46;
    const yTap = [y + 30, y + 20, y + 10]; // L1 más abajo, L3 más arriba: sin cruces entre derivaciones
    ops.push(...tresCables(xs, y, yK, nQ));
    ops.push(tripolar('contactor-3p', k1, 0, yK, p));
    const xK2 = aLaDerecha(ops, (x) => [tripolar('contactor-3p', k2, x, yK, p)], 2 * P + 60);
    const x2 = [xK2, xK2 + P, xK2 + 2 * P];
    FASES.forEach((_, k) => {
      const yt = yTap[k] ?? y;
      const n = nQ[k] ?? '';
      ops.push(lineaOp([[xs[k] ?? 0, yt], [x2[k] ?? 0, yt], [x2[k] ?? 0, yK]], `cable:${n}`, n), puntoOp(xs[k] ?? 0, yt, `cable:${n}`, n));
    });
    ops.push(tripolar('contactor-3p', k2, xK2, yK, p));
    const yS = yK + 50;
    const yJ = [yS + 10, yS + 20, yS + 30]; // polo 1 de K2 → T3, polo 2 → T2, polo 3 → T1 (cruce L1↔L3)
    const destino = [2, 1, 0];
    const yF = yS + 46;
    ops.push(...tresCables(xs, yS, yF, nT));
    x2.forEach((x, k) => {
      const dst = destino[k] ?? 0;
      const n = nT[dst] ?? '';
      const yj = yJ[k] ?? yS;
      ops.push(lineaOp([[x, yS], [x, yj], [xs[dst] ?? 0, yj]], `cable:${n}`, n), puntoOp(xs[dst] ?? 0, yj, `cable:${n}`, n));
    });
    y = yF;
    if (termico) {
      ops.push(tripolar('rele-termico-3p', termico, 0, y, p));
      y += 50;
      ops.push(...tresCables(xs, y, y + 16, nU));
      y += 16;
    }
    ops.push(...motorEn(y, false));
  } else {
    const k1 = m['linea'] ?? 'K1';
    const k2 = m['estrella'] ?? 'K2';
    const k3 = m['triangulo'] ?? 'K3';
    ops.push(...tresCables(xs, y, y + 16, nQ));
    y += 16;
    ops.push(tripolar('contactor-3p', k1, 0, y, p));
    y += 50;
    // -K3 se deriva a la salida de -K1 (T1-T2-T3), ANTES de -F2: cada polo de -F2 lleva solo la corriente
    // de un devanado (ajuste In/√3), igual que en SIM-04, M5-L06 y P13.
    const nLinea = nT;
    const nMot = termico ? nU : nT;
    const yTap = [y + 30, y + 20, y + 10]; // L1 más abajo: las derivaciones no se cruzan entre sí
    if (termico) {
      ops.push(...tresCables(xs, y, y + 46, nT));
      y += 46;
      ops.push(tripolar('rele-termico-3p', termico, 0, y, p));
      y += 50;
      ops.push(...tresCables(xs, y, y + 16, nU));
      y += 16;
    } else {
      ops.push(...tresCables(xs, y, y + 46, nT));
      y += 46;
    }
    const yM = y;
    ops.push(...motorEn(yM, true));
    const yB = [yM + 100, yM + 110, yM + 120]; // barras U2, V2, W2
    const xK3 = aLaDerecha(ops, (x) => [tripolar('contactor-3p', k3, x, yM, p)], 2 * P + 70);
    const x3 = [xK3, xK3 + P, xK3 + 2 * P];
    ops.push(tripolar('contactor-3p', k3, xK3, yM, p));
    const xK2 = aLaDerecha(ops, (x) => [tripolar('contactor-3p', k2, x, yM, p)], xK3 + 2 * P + 60);
    const x2 = [xK2, xK2 + P, xK2 + 2 * P];
    ops.push(tripolar('contactor-3p', k2, xK2, yM, p));
    // Derivaciones de la salida de K1 (T1, T2, T3) a la parte superior de K3 (triángulo).
    FASES.forEach((_, k) => {
      const yt = yTap[k] ?? y;
      const n = nLinea[k] ?? '';
      ops.push(lineaOp([[xs[k] ?? 0, yt], [x3[k] ?? 0, yt], [x3[k] ?? 0, yM]], `cable:${n}`, n), puntoOp(xs[k] ?? 0, yt, `cable:${n}`, n));
    });
    // Barras U2, V2, W2 desde el motor hasta K2 (estrella); K3 baja a W2, U2, V2 (U1–W2, V1–U2, W1–V2).
    const n2 = nodo('', MOTOR_2);
    const yInf = yM + 50;
    MOTOR_2.forEach((_, k) => {
      const n = n2[k] ?? '';
      const yb = yB[k] ?? yInf;
      ops.push(lineaOp([[xs[k] ?? 0, yM + 90], [xs[k] ?? 0, yb], [x2[k] ?? 0, yb], [x2[k] ?? 0, yInf]], `cable:${n}`, n));
    });
    const k3a = [2, 0, 1]; // polo 1 de K3 → W2, polo 2 → U2, polo 3 → V2
    x3.forEach((x, k) => {
      const dst = k3a[k] ?? 0;
      const n = n2[dst] ?? '';
      const yb = yB[dst] ?? yInf;
      ops.push(lineaOp([[x, yInf], [x, yb]], `cable:${n}`, n), puntoOp(x, yb, `cable:${n}`, n));
    });
    // Punto de estrella sobre K2.
    const yE = yM - 10;
    const nE = 'pot:estrella';
    ops.push(lineaOp([[xK2, yE], [xK2 + 2 * P, yE]], `cable:${nE}`, nE), puntoOp(xK2 + P, yE, `cable:${nE}`, nE));
    x2.forEach((x) => ops.push(lineaOp([[x, yE], [x, yM]], `cable:${nE}`, nE)));
  }
  const piezas: Pieza[] = [];
  for (const o of ops) {
    const pz = materializar(o);
    if (pz) piezas.push(pz);
  }
  return { piezas, caja: cajaPlano(piezas), avisos: [], puntos: [] };
}

/* ------------------------------------------------------------------------ utilidades para pruebas */

/** Cajas (con dueño) de un plano, para comprobar solapamientos desde las pruebas. */
export function cajasPlano(pl: Plano): { dueno: string; capa: Capa; caja: Caja; texto: boolean }[] {
  return pl.piezas.flatMap((p) => [
    ...p.cajas.map((caja) => ({ dueno: p.dueno, capa: p.capa, caja, texto: false })),
    ...p.textos.map((caja) => ({ dueno: p.dueno, capa: p.capa, caja, texto: true })),
  ]);
}

/** Envoltorio hast mínimo (para depurar un plano). */
export function grupoPlano(pl: Plano): Element {
  return s('g', {}, pl.piezas.map((p) => p.el));
}
