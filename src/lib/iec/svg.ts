/**
 * Utilidades SVG (hast) de la biblioteca de símbolos IEC 60617.
 *
 * - Todo se construye con hastscript `s()` y se serializa con `hast-util-to-html`.
 * - NUNCA colores literales: el color sale de clases `iec-*` y de las variables CSS de
 *   src/styles/iec.css (--wire, --wire-live, --wire-fault, --ink, --term). Como respaldo sin CSS
 *   solo se usan `currentColor` y `none`.
 * - Puro y ejecutable en Node (sin APIs del navegador).
 */
import { s } from 'hastscript';
import { toHtml } from 'hast-util-to-html';
import type { Element, ElementContent, Root } from 'hast';
import type { Properties } from 'hastscript';
import { GRID, type Pt, type RenderOpts, type SymbolDef } from './types.ts';

export { GRID };

/** Tamaños de texto en px de viewBox (contrato: designación ≥ 12, bornes ≥ 11). */
export const TAM = { tag: 12, borne: 11, rotulo: 11, simbolo: 12 } as const;
/** Distancia horizontal del eje del conductor al rótulo de designación «-K1». */
export const DX_TAG = 20;
/** Separación entre polos de los símbolos tripolares (L1, L2, L3). */
export const PASO_POLOS = 30;
/** Radio de los puntos de unión. */
export const R_PUNTO = 4;
/** Trazo del enlace mecánico discontinuo. */
export const ENLACE = { dash: '3 3', ancho: 1.5 } as const;

export type Hijo = ElementContent;
export type Ancla = 'start' | 'middle' | 'end';
type Clase = string | readonly string[];

/** Redondea a 2 decimales para que el SVG sea estable y legible. */
export function r(v: number): number {
  const x = Math.round(v * 100) / 100;
  return Object.is(x, -0) ? 0 : x;
}

function clases(c: Clase | undefined): string[] {
  if (!c) return [];
  return (typeof c === 'string' ? c.split(/\s+/) : [...c]).filter(Boolean);
}

function conClase(c: Clase | undefined, extra?: Properties): Properties {
  const p: Properties = { ...(extra ?? {}) };
  const cs = clases(c);
  if (cs.length) p['className'] = cs;
  return p;
}

// ───────────────────────── primitivas ─────────────────────────

export function linea(x1: number, y1: number, x2: number, y2: number, clase: Clase = 'iec-w', extra?: Properties): Element {
  return s('line', { ...conClase(clase, extra), x1: r(x1), y1: r(y1), x2: r(x2), y2: r(y2) });
}

export function polilinea(puntos: ReadonlyArray<readonly [number, number]>, clase: Clase = 'iec-w', extra?: Properties): Element {
  return s('polyline', { ...conClase(clase, extra), points: puntos.map(([x, y]) => `${r(x)},${r(y)}`).join(' ') });
}

export function poligono(puntos: ReadonlyArray<readonly [number, number]>, clase: Clase = 'iec-w', extra?: Properties): Element {
  return s('polygon', { ...conClase(clase, extra), points: puntos.map(([x, y]) => `${r(x)},${r(y)}`).join(' ') });
}

/** Trayectoria SVG. Usa solo comandos M L H V A Z (absolutos o relativos) para que `medir()` la entienda. */
export function ruta(d: string, clase: Clase = 'iec-w', extra?: Properties): Element {
  return s('path', { ...conClase(clase, extra), d });
}

export function rect(x: number, y: number, w: number, h: number, clase: Clase = 'iec-w', extra?: Properties): Element {
  return s('rect', { ...conClase(clase, extra), x: r(x), y: r(y), width: r(w), height: r(h) });
}

export function circulo(cx: number, cy: number, radio: number, clase: Clase = 'iec-w', extra?: Properties): Element {
  return s('circle', { ...conClase(clase, extra), cx: r(cx), cy: r(cy), r: r(radio) });
}

/** Texto con relleno de respaldo `currentColor` (sin CSS sigue siendo visible). */
export function texto(x: number, y: number, contenido: string, clase: Clase, tam: number, ancla: Ancla = 'start', extra?: Properties): Element {
  const p: Properties = { ...conClase(clase, extra), x: r(x), y: r(y), fontSize: tam, fill: 'currentColor', stroke: 'none' };
  if (ancla !== 'start') p['textAnchor'] = ancla;
  return s('text', p, contenido);
}

export function grupo(props: Properties, hijos: ReadonlyArray<Hijo | null | undefined | false>): Element {
  return s('g', props, hijos.filter((h): h is Hijo => Boolean(h)));
}

// ───────────────────────── piezas de rótulo ─────────────────────────

/** Designación «-K1» (12 px). Acepta «K1» o «-K1». */
export function designacion(x: number, y: number, tag: string): Element {
  return texto(x, y, `-${tag.replace(/^-/, '')}`, 'iec-tag', TAM.tag);
}

/** Número de borne (11 px, clase iec-term). Por defecto alineado a la derecha (a la izquierda del conductor). */
export function borneTxt(x: number, y: number, t: string, ancla: Ancla = 'end'): Element {
  return texto(x, y, t, 'iec-term', TAM.borne, ancla);
}

/** Rótulo secundario («Marcha», «verde», «480/120 V»), 11 px. */
export function rotuloTxt(x: number, y: number, t: string, ancla: Ancla = 'start'): Element {
  return texto(x, y, t, 'iec-rotulo', TAM.rotulo, ancla);
}

/** Texto interior de un símbolo («M», «3~», «A», «I>»). */
export function simboloTxt(x: number, y: number, t: string, tam: number = TAM.simbolo): Element {
  return texto(x, y, t, 'iec-txt', tam, 'middle');
}

/** Enlace mecánico discontinuo horizontal (3 3, trazo 1,5). */
export function enlace(x1: number, x2: number, y: number, extra?: Properties): Element {
  return linea(x1, y, x2, y, 'iec-ink iec-link', { strokeDasharray: ENLACE.dash, strokeWidth: ENLACE.ancho, ...(extra ?? {}) });
}

// ───────────────────────── piezas para esquemas (agente B) ─────────────────────────

/** Punto de unión (r = 4). `nodo` añade data-node para los estados .is-live/.is-current. */
export function punto(x: number, y: number, nodo?: string): Element {
  return circulo(x, y, R_PUNTO, 'iec-dot', nodo ? { dataNode: nodo, fill: 'currentColor', stroke: 'none' } : { fill: 'currentColor', stroke: 'none' });
}

/** Tramo de conductor. `nodo` añade data-node. */
export function cable(x1: number, y1: number, x2: number, y2: number, nodo?: string): Element {
  return linea(x1, y1, x2, y2, 'iec-w', nodo ? { dataNode: nodo } : undefined);
}

/** Conductor en varios tramos. */
export function cableP(puntos: ReadonlyArray<readonly [number, number]>, nodo?: string): Element {
  return polilinea(puntos, 'iec-w', nodo ? { dataNode: nodo } : undefined);
}

// ───────────────────────── raíz de símbolo ─────────────────────────

/** Identificador de elemento de un contacto: elId, o «K1:13-14», o «K1». */
export function idContacto(o: RenderOpts): string | undefined {
  if (o.elId) return o.elId;
  if (o.tag && o.terms) return `${o.tag.replace(/^-/, '')}:${o.terms[0]}-${o.terms[1]}`;
  return o.tag ? o.tag.replace(/^-/, '') : undefined;
}

/** Identificador de una carga o dispositivo: elId o la designación («K1», «H1», «F3»). */
export function idCarga(o: RenderOpts): string | undefined {
  if (o.elId) return o.elId;
  return o.tag ? o.tag.replace(/^-/, '') : undefined;
}

/**
 * `<g>` raíz de un símbolo: clases `iec-sym iec-<id>`, data-sym, traslación al origen y
 * atributos de presentación de respaldo (fill none, stroke currentColor, trazo 2).
 */
export function raiz(id: string, o: RenderOpts, attrs: Properties, hijos: ReadonlyArray<Hijo | null | undefined | false>): Element {
  const p: Properties = {
    className: ['iec-sym', `iec-${id}`],
    dataSym: id,
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    ...attrs,
  };
  if (o.x || o.y) p['transform'] = `translate(${r(o.x)} ${r(o.y)})`;
  return grupo(p, hijos);
}

// ───────────────────────── serialización ─────────────────────────

/** Serializa un nodo hast (g, svg o raíz) a texto SVG. */
export function aHtml(nodo: Element | Root): string {
  return toHtml(nodo, { space: 'svg' });
}

export interface Caja {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface OpcionesMedir {
  /** Qué textos incluir: todos (true), ninguno (false) o un filtro por clase. */
  textos?: boolean | ((clases: string[]) => boolean);
}

const num = (v: unknown, def = 0): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number.parseFloat(v) : Number.NaN;
  return Number.isFinite(n) ? n : def;
};

function parsePuntos(v: unknown): Array<[number, number]> {
  const nums = String(v ?? '')
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number);
  const out: Array<[number, number]> = [];
  for (let i = 0; i + 1 < nums.length; i += 2) out.push([nums[i]!, nums[i + 1]!]);
  return out;
}

/** Puntos de un arco SVG (conversión extremo→centro, SVG 1.1 F.6.5), muestreados. */
function puntosArco(x1: number, y1: number, rx0: number, ry0: number, fa: number, fs: number, x2: number, y2: number): Array<[number, number]> {
  let rx = Math.abs(rx0);
  let ry = Math.abs(ry0);
  if (rx === 0 || ry === 0) return [[x2, y2]];
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const lam = (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry);
  if (lam > 1) {
    rx *= Math.sqrt(lam);
    ry *= Math.sqrt(lam);
  }
  const sign = fa === fs ? -1 : 1;
  const num2 = rx * rx * ry * ry - rx * rx * dy * dy - ry * ry * dx * dx;
  const den = rx * rx * dy * dy + ry * ry * dx * dx;
  const co = sign * Math.sqrt(Math.max(0, num2 / den));
  const cxp = (co * rx * dy) / ry;
  const cyp = (-co * ry * dx) / rx;
  const cx = cxp + (x1 + x2) / 2;
  const cy = cyp + (y1 + y2) / 2;
  const ang = (ux: number, uy: number, vx: number, vy: number) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const t1 = ang(1, 0, (dx - cxp) / rx, (dy - cyp) / ry);
  let dt = ang((dx - cxp) / rx, (dy - cyp) / ry, (-dx - cxp) / rx, (-dy - cyp) / ry);
  if (!fs && dt > 0) dt -= 2 * Math.PI;
  if (fs && dt < 0) dt += 2 * Math.PI;
  const out: Array<[number, number]> = [];
  const pasos = 24;
  for (let i = 1; i <= pasos; i++) {
    const t = t1 + (dt * i) / pasos;
    out.push([cx + rx * Math.cos(t), cy + ry * Math.sin(t)]);
  }
  return out;
}

/** Puntos que recorre una trayectoria con comandos M L H V A Z (absolutos y relativos). */
export function puntosRuta(d: string): Array<[number, number]> {
  const toks = d.match(/[MLHVAZmlhvaz]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  const out: Array<[number, number]> = [];
  let i = 0;
  let cmd = '';
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  const sig = () => Number(toks[i++]);
  while (i < toks.length) {
    const t = toks[i]!;
    if (/[A-Za-z]/.test(t)) {
      cmd = t;
      i++;
      if (cmd === 'Z' || cmd === 'z') {
        x = sx;
        y = sy;
        out.push([x, y]);
        continue;
      }
    }
    const rel = cmd === cmd.toLowerCase();
    switch (cmd.toUpperCase()) {
      case 'M': {
        const a = sig();
        const b = sig();
        x = rel ? x + a : a;
        y = rel ? y + b : b;
        sx = x;
        sy = y;
        out.push([x, y]);
        cmd = rel ? 'l' : 'L';
        break;
      }
      case 'L': {
        const a = sig();
        const b = sig();
        x = rel ? x + a : a;
        y = rel ? y + b : b;
        out.push([x, y]);
        break;
      }
      case 'H': {
        const a = sig();
        x = rel ? x + a : a;
        out.push([x, y]);
        break;
      }
      case 'V': {
        const b = sig();
        y = rel ? y + b : b;
        out.push([x, y]);
        break;
      }
      case 'A': {
        const rx = sig();
        const ry = sig();
        sig(); // rotación del eje (siempre 0 en esta biblioteca)
        const fa = sig();
        const fs = sig();
        const a = sig();
        const b = sig();
        const nx = rel ? x + a : a;
        const ny = rel ? y + b : b;
        out.push(...puntosArco(x, y, rx, ry, fa, fs, nx, ny));
        x = nx;
        y = ny;
        break;
      }
      default:
        i++; // comando no soportado: se ignora el token
    }
  }
  return out;
}

function trasladar(transform: unknown): [number, number] {
  const m = /translate\(\s*(-?[\d.]+)[\s,]+(-?[\d.]+)\s*\)/.exec(String(transform ?? ''));
  return m ? [Number(m[1]), Number(m[2])] : [0, 0];
}

/**
 * Caja envolvente aproximada de un árbol hast (líneas, rectángulos, círculos, polilíneas,
 * trayectorias y, si se pide, textos con ancho estimado de fuente monoespaciada 0,6 em).
 * Respeta `translate()` en los grupos. Sirve para ajustar viewBox y para las pruebas.
 */
export function medir(nodo: Element, op: OpcionesMedir = {}): Caja {
  const caja: Caja = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  const add = (x: number, y: number) => {
    caja.minX = Math.min(caja.minX, x);
    caja.minY = Math.min(caja.minY, y);
    caja.maxX = Math.max(caja.maxX, x);
    caja.maxY = Math.max(caja.maxY, y);
  };
  const filtroTxt = op.textos ?? true;
  const visitar = (n: Element, ox: number, oy: number) => {
    const p = n.properties;
    const [tx, ty] = trasladar(p['transform']);
    const bx = ox + tx;
    const by = oy + ty;
    const cls = Array.isArray(p['className']) ? (p['className'] as Array<string | number>).map(String) : [];
    switch (n.tagName) {
      case 'line':
        add(bx + num(p['x1']), by + num(p['y1']));
        add(bx + num(p['x2']), by + num(p['y2']));
        break;
      case 'rect':
        add(bx + num(p['x']), by + num(p['y']));
        add(bx + num(p['x']) + num(p['width']), by + num(p['y']) + num(p['height']));
        break;
      case 'circle': {
        const cx = bx + num(p['cx']);
        const cy = by + num(p['cy']);
        const rr = num(p['r']);
        add(cx - rr, cy - rr);
        add(cx + rr, cy + rr);
        break;
      }
      case 'polyline':
      case 'polygon':
        for (const [x, y] of parsePuntos(p['points'])) add(bx + x, by + y);
        break;
      case 'path':
        for (const [x, y] of puntosRuta(String(p['d'] ?? ''))) add(bx + x, by + y);
        break;
      case 'text': {
        const incluir = typeof filtroTxt === 'function' ? filtroTxt(cls) : filtroTxt;
        if (!incluir) break;
        const contenido = n.children.map((c) => (c.type === 'text' ? c.value : '')).join('');
        const tam = num(p['fontSize'], 12);
        const w = anchoTexto(contenido, tam);
        const x = bx + num(p['x']);
        const y = by + num(p['y']);
        const ancla = String(p['textAnchor'] ?? 'start');
        const x0 = ancla === 'middle' ? x - w / 2 : ancla === 'end' ? x - w : x;
        add(x0, y - tam * 0.75);
        add(x0 + w, y + tam * 0.22);
        break;
      }
      default:
        break;
    }
    if (n.tagName === 'title' || n.tagName === 'desc') return;
    for (const c of n.children) if (c.type === 'element') visitar(c, bx, by);
  };
  visitar(nodo, 0, 0);
  return caja;
}

/** Ancho estimado de un texto en JetBrains Mono (avance ≈ 0,6 em). */
export function anchoTexto(t: string, tam: number): number {
  return [...t].length * tam * 0.6;
}

export interface OpcionesSvg {
  /** Texto del <title> (nombre accesible). */
  titulo: string;
  /** id del <title> (para aria-labelledby). Debe ser único en la página. */
  id?: string;
  /** <desc> opcional. */
  descripcion?: string;
  /** Escala de los atributos width/height respecto del viewBox (por defecto 1). */
  escala?: number;
  /** Margen alrededor del contenido, en px de viewBox (por defecto 6). */
  margen?: number;
  /** Clases extra del <svg> (siempre lleva `iec`). */
  clase?: string;
}

/** Envuelve hijos en un <svg class="iec" role="img"> con viewBox ajustado al contenido. */
export function svgAjustado(hijos: Element[], op: OpcionesSvg): Element {
  const cont = grupo({}, hijos);
  const c = medir(cont);
  const m = op.margen ?? 6;
  const x = Math.floor(c.minX - m);
  const y = Math.floor(c.minY - m);
  const w = Math.ceil(c.maxX + m) - x;
  const h = Math.ceil(c.maxY + m) - y;
  const esc = op.escala ?? 1;
  const tid = op.id ?? undefined;
  const props: Properties = {
    className: ['iec', ...clases(op.clase)],
    viewBox: `${x} ${y} ${w} ${h}`,
    width: r(w * esc),
    height: r(h * esc),
    role: 'img',
    fontFamily: 'JetBrains Mono, monospace',
  };
  if (tid) props['ariaLabelledby'] = tid;
  const titulo = s('title', tid ? { id: tid } : {}, op.titulo);
  const extra: Element[] = op.descripcion ? [s('desc', {}, op.descripcion)] : [];
  return s('svg', props, [titulo, ...extra, ...hijos]);
}

/** Dibuja un símbolo suelto (para /recursos/simbologia/ y vistas previas) y lo devuelve como texto SVG. */
export function svgDeSimbolo(def: SymbolDef, opts: Partial<RenderOpts> = {}, op: Partial<OpcionesSvg> = {}): string {
  const el = def.render({ ...opts, x: 0, y: 0 });
  return aHtml(svgAjustado([el], { titulo: op.titulo ?? def.nombre, ...op }));
}

/** Anclajes absolutos de un símbolo colocado en (x, y). */
export function anclajesAbs(def: SymbolDef, x: number, y: number): { top: Pt; bottom: Pt; left?: Pt; right?: Pt } {
  const t = (p: Pt): Pt => ({ x: x + p.x, y: y + p.y });
  const out: { top: Pt; bottom: Pt; left?: Pt; right?: Pt } = { top: t(def.anchors.top), bottom: t(def.anchors.bottom) };
  if (def.anchors.left) out.left = t(def.anchors.left);
  if (def.anchors.right) out.right = t(def.anchors.right);
  return out;
}
