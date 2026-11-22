/**
 * <TrianguloPotencias>: P horizontal, Q vertical (hacia arriba si es inductiva, Q > 0),
 * S hipotenusa; φ = atan(Q/P) y FP = P/S = cos φ (onda senoidal).
 * Con `corregido` (Q2) superpone el triángulo después de la corrección con capacitores:
 * Qc = Q − Q2, S2, φ2 y FP2. Solo con carga inductiva (Q > 0) y Q2 < Q; si Q2 < 0 la carga
 * queda capacitiva (sobrecorrección) y así se dice en el texto.
 */
import { formatearAngulo, formatearFijo, formatearValor } from './formato.ts';
import {
  type Caja, type Color, type Punto, anchoTexto, arco, ajustarCaja, c, cajaDentro, cajaJunto, el, escapar, linea,
  muestrear, muestrearArco, polarSvg, puntoEnCaja, puntosAttr, solapan, svgRaiz, texto,
} from './svg.ts';

export type UnidadPotencia = 'W' | 'kW' | 'MW';

export interface TrianguloOpciones {
  P: number;
  Q: number;
  unidad?: UnidadPotencia;
  /** Potencia reactiva después de la corrección (Q2), en la misma unidad que Q. Requiere Q > 0 y Q2 < Q. */
  corregido?: number;
  titulo?: string;
  descripcion?: string;
}

export interface Potencias {
  P: number;
  Q: number;
  S: number;
  /** Ángulo φ en grados (positivo = inductivo). */
  phi: number;
  /** Factor de potencia P/S (0…1). */
  fp: number;
  caracter: 'inductivo' | 'capacitivo' | 'resistivo';
}

export const TRIANGULO = { ancho: 480, alto: 300, zonaX0: 28, zonaX1: 300, zonaY0: 30, zonaY1: 262, columnaX: 318 } as const;
/** Zona donde pueden ir los rótulos del dibujo (a la izquierda de la columna de valores). */
export const LIMITES_ROTULOS: Caja = [4, 4, TRIANGULO.columnaX - 16, TRIANGULO.alto - 4];
/** Por debajo de este ángulo (grados), S2 se confunde con P: no se dibuja aparte y P se rotula «P ≈ S2». */
export const PHI2_MIN = 3;
/** Lado mínimo (unidades) del triángulo para dibujar la marca de ángulo recto. */
export const LADO_MIN = 14;

const TAM = 13;
const SUBE = 10; // altura del texto sobre la línea base
const BAJA = 4; // descendentes (φ)
const ALTO_TXT = SUBE + BAJA;
const HOLGURA = 3; // separación mínima entre un rótulo y las rectas de su cuña

function error(msg: string): never {
  throw new Error(`<TrianguloPotencias>: ${msg}`);
}

export function unidadesPotencia(u: UnidadPotencia): { P: string; Q: string; S: string } {
  const pre = u === 'W' ? '' : u[0];
  return { P: `${pre}W`, Q: `${pre}VAR`, S: `${pre}VA` };
}

export function calcularPotencias(P: number, Q: number): Potencias {
  if (!Number.isFinite(P) || P <= 0) error(`«P» debe ser positiva (recibido ${P}).`);
  if (!Number.isFinite(Q)) error(`«Q» no es un número (recibido ${Q}).`);
  const S = Math.hypot(P, Q);
  const phi = (Math.atan2(Q, P) * 180) / Math.PI;
  return { P, Q, S, phi, fp: P / S, caracter: Q > 0 ? 'inductivo' : Q < 0 ? 'capacitivo' : 'resistivo' };
}

/** Valida `corregido` frente a Q (lanza con un mensaje claro si no tiene sentido). */
export function validarCorregido(Q: number, corregido: number | undefined): void {
  if (corregido === undefined) return;
  if (!Number.isFinite(corregido)) error(`«corregido» no es un número (recibido ${String(corregido)}).`);
  if (!(Q > 0)) {
    error(`«corregido» solo se usa con carga inductiva (Q > 0), que es la que se corrige con capacitores (recibido Q = ${Q}).`);
  }
  if (corregido >= Q) error(`«corregido» (Q2) debe ser menor que Q (recibido Q2 = ${corregido} con Q = ${Q}).`);
}

export interface TrianguloGeometria {
  escala: number;
  O: Punto;
  A: Punto;
  B: Punto;
  B2?: Punto;
  antes: Potencias;
  despues?: Potencias;
  /** Potencia reactiva del banco de capacitores: Q − Q2. */
  Qc?: number;
}

/** Vértices del triángulo (coordenadas SVG) con la misma escala en ambos ejes. */
export function geometriaTriangulo(o: TrianguloOpciones): TrianguloGeometria {
  const antes = calcularPotencias(o.P, o.Q);
  validarCorregido(o.Q, o.corregido);
  const tieneCorr = o.corregido !== undefined;
  const Q2 = o.corregido ?? o.Q;
  const despues = tieneCorr ? calcularPotencias(o.P, Q2) : undefined;
  const ymax = Math.max(0, o.Q, Q2);
  const ymin = Math.min(0, o.Q, Q2);
  const margenDer = tieneCorr ? 70 : 34;
  const W = TRIANGULO.zonaX1 - TRIANGULO.zonaX0 - margenDer - 20;
  const H = TRIANGULO.zonaY1 - TRIANGULO.zonaY0 - 24;
  const bh = ymax - ymin;
  const escala = Math.min(W / o.P, bh > 1e-12 ? H / bh : Infinity);
  const anchoUsado = escala * o.P + margenDer;
  const x0 = TRIANGULO.zonaX0 + 20 + Math.max(0, (TRIANGULO.zonaX1 - TRIANGULO.zonaX0 - 20 - anchoUsado) / 2);
  // línea de P: centrado vertical del conjunto (incluido el rótulo de P, 24 unidades)
  const altoUsado = escala * bh;
  const y0 = TRIANGULO.zonaY0 + (TRIANGULO.zonaY1 - TRIANGULO.zonaY0 - 24 - altoUsado) / 2 + escala * ymax + (ymin < 0 && ymax <= 0 ? 24 : 0);
  const O: Punto = [x0, y0];
  const A: Punto = [x0 + escala * o.P, y0];
  const B: Punto = [A[0], y0 - escala * o.Q];
  const g: TrianguloGeometria = { escala, O, A, B, antes };
  if (despues) {
    g.B2 = [A[0], y0 - escala * Q2];
    g.despues = despues;
    g.Qc = o.Q - Q2;
  }
  return g;
}

function sentidoFP(p: Potencias): string {
  return p.caracter === 'inductivo' ? 'inductivo (en atraso)' : p.caracter === 'capacitivo' ? 'capacitivo (en adelanto)' : 'resistivo';
}

export function textosTriangulo(o: TrianguloOpciones): { titulo: string; descripcion: string } {
  const u = unidadesPotencia(o.unidad ?? 'kW');
  const a = calcularPotencias(o.P, o.Q);
  validarCorregido(o.Q, o.corregido);
  let d =
    `Triángulo de potencias: potencia activa P = ${formatearValor(a.P)} ${u.P} en el cateto horizontal, ` +
    `potencia reactiva Q = ${formatearValor(a.Q)} ${u.Q} en el cateto vertical y potencia aparente S = ${formatearValor(a.S)} ${u.S} en la hipotenusa. ` +
    `Ángulo φ = ${formatearAngulo(a.phi)}; factor de potencia FP = P/S = ${formatearFijo(a.fp, 2)}, ${sentidoFP(a)}.`;
  if (a.Q === 0) d += ' Con Q = 0 el triángulo se reduce a una recta: S = P.';
  let titulo = `Triángulo de potencias: P = ${formatearValor(a.P)} ${u.P}, Q = ${formatearValor(a.Q)} ${u.Q}, S = ${formatearValor(a.S)} ${u.S}`;
  if (o.corregido !== undefined) {
    const b = calcularPotencias(o.P, o.corregido);
    const qc = `con capacitores de Qc = ${formatearValor(o.Q - o.corregido)} ${u.Q}`;
    const cambio = b.Q > 0
      ? `la reactiva baja a Q2 = ${formatearValor(b.Q)} ${u.Q}`
      : b.Q === 0
        ? `la reactiva se anula (Q2 = 0 ${u.Q}) y S2 = P`
        : `la reactiva pasa a Q2 = ${formatearValor(b.Q)} ${u.Q}: la carga queda capacitiva (sobrecorrección)`;
    d +=
      ` Corrección superpuesta: ${qc} ${cambio}; ` +
      `la misma P da S2 = ${formatearValor(b.S)} ${u.S}, φ2 = ${formatearAngulo(b.phi)} y FP2 = ${formatearFijo(b.fp, 2)}, ${sentidoFP(b)}.`;
    titulo = `Triángulo de potencias con corrección del factor de potencia (FP ${formatearFijo(a.fp, 2)} → ${formatearFijo(b.fp, 2)}` +
      `${b.caracter === 'capacitivo' ? ' capacitivo' : ''})`;
  }
  return { titulo, descripcion: d };
}

/* ------------------------------------------------------------------ rótulos */

/**
 * Mejor caja de `w` × 14 (texto de 13 unidades) dentro de la cuña con vértice O entre los ángulos
 * a1 y a2 (grados, |a1| < |a2|, mismo sentido; a1 puede ser 0), sin tocar sus rectas (holgura 3),
 * fuera del círculo de radio `rMin`, con el borde derecho a ≤ `uMax` de O y el centro a ≤ `dMax`
 * de O. Devuelve la caja más cercana a O que cumpla además `libre`, o null si no hay ninguna.
 */
export function cajaEnCuna(
  O: Punto, a1: number, a2: number, w: number,
  op: { rMin: number; uMax: number; dMax: number; libre?: (k: Caja) => boolean },
): Caja | null {
  const s = a2 >= 0 ? 1 : -1;
  const t1 = (Math.abs(a1) * Math.PI) / 180;
  const t2 = (Math.abs(a2) * Math.PI) / 180;
  const [s1, c1, s2, c2] = [Math.sin(t1), Math.cos(t1), Math.sin(t2), Math.cos(t2)];
  const h = ALTO_TXT;
  const cand: Array<{ d: number; caja: Caja }> = [];
  for (let u0 = 0; u0 + w <= op.uMax; u0 += 1) {
    for (let v0 = 0; v0 <= op.dMax; v0 += 1) {
      if (Math.hypot(u0, v0) < op.rMin) continue;
      const d = Math.hypot(u0 + w / 2, v0 + h / 2);
      if (d > op.dMax) break;
      const esquinas: Punto[] = [[u0, v0], [u0 + w, v0], [u0, v0 + h], [u0 + w, v0 + h]];
      // dentro de la cuña: del lado de a2 respecto de a1 y del lado de a1 respecto de a2
      if (!esquinas.every(([u, v]) => -u * s1 + v * c1 >= HOLGURA && u * s2 - v * c2 >= HOLGURA)) continue;
      const y1 = s > 0 ? O[1] - v0 - h : O[1] + v0;
      cand.push({ d, caja: [O[0] + u0, y1, O[0] + u0 + w, y1 + h] });
    }
  }
  cand.sort((p, q) => p.d - q.d);
  for (const k of cand) if (!op.libre || op.libre(k.caja)) return k.caja;
  return null;
}

/**
 * Candidatas junto a la recta de ángulo `beta` que pasa por O, a distancias `rho0 ± k` de O,
 * del lado contrario al ángulo `gamma` (fuera de la cuña β–γ).
 */
function fueraDeRecta(O: Punto, beta: number, gamma: number, rho0: number, w: number): Caja[] {
  const b = (beta * Math.PI) / 180;
  const signo = Math.sin(((gamma - beta) * Math.PI) / 180) > 0 ? -1 : 1;
  const normal: Punto = [-Math.sin(b) * signo, -Math.cos(b) * signo];
  const out: Caja[] = [];
  for (const k of [0, 6, -6, 12, -12, 18, 24, -18, 30, 36, 42, 48]) {
    const rho = rho0 + k;
    if (rho < 4) continue;
    out.push(cajaJunto(polarSvg(O[0], O[1], rho, beta), normal, 4, w, ALTO_TXT));
  }
  return out;
}

/** Candidatas a un lado del segmento a→b (en los puntos `ts`, a las separaciones `seps`). */
function junto(a: Punto, b: Punto, normal: Punto, w: number, ts: readonly number[], seps: readonly number[]): Caja[] {
  const out: Caja[] = [];
  for (const sep of seps) {
    for (const t of ts) out.push(cajaJunto([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], normal, sep, w, ALTO_TXT));
  }
  return out;
}

function opuesto(p: Punto): Punto {
  return [-p[0], -p[1]];
}

/** Normal unitaria de a→b que apunta lejos de `lejosDe` (hacia `porDefecto` si el punto está sobre la recta). */
function normalFuera(a: Punto, b: Punto, lejosDe: Punto, porDefecto: Punto): Punto {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const L = Math.hypot(dx, dy) || 1;
  const n: Punto = [-dy / L, dx / L];
  const m: Punto = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const p = n[0] * (lejosDe[0] - m[0]) + n[1] * (lejosDe[1] - m[1]);
  if (Math.abs(p) < 1e-6) return porDefecto;
  return p > 0 ? opuesto(n) : n;
}

export interface RotuloTriangulo {
  clave: 'P' | 'Q' | 'S' | 'S2' | 'Q2' | 'Qc' | 'Qtotal' | 'phi' | 'phi2';
  partes: ReadonlyArray<{ texto: string; color: Color }>;
  /** Centro horizontal (text-anchor="middle") y línea base. */
  x: number;
  y: number;
  caja: Caja;
  /** Peso de la fuente (500 en los lados). */
  peso?: number;
}

export interface DisenoTriangulo {
  g: TrianguloGeometria;
  /** Radio del arco de φ y del de φ2. */
  rPhi: number;
  r2: number;
  /** S2 se dibuja como recta propia (|φ2| ≥ 3°); si no, P se rotula «P ≈ S2» o «P = S2». */
  conS2: boolean;
  /** Se dibuja la marca de ángulo recto (ambos catetos ≥ 14 unidades). */
  anguloRecto: boolean;
  /** x de la cota total de Q (solo con corrección). */
  xCotaQ?: number;
  rotulos: RotuloTriangulo[];
}

/**
 * Geometría completa del dibujo: vértices, arcos y posición de cada rótulo. Los rótulos se colocan
 * por candidatos, sin tocar ninguna recta, arco, marca u otro rótulo y dentro de LIMITES_ROTULOS.
 * φ y φ2 van dentro de su cuña junto al arco; si la cuña es demasiado estrecha, por fuera de ella
 * (φ: más allá de S; φ2: por debajo de P, o más allá de S2 si hay sobrecorrección).
 */
export function disenoTriangulo(o: TrianguloOpciones): DisenoTriangulo {
  const g = geometriaTriangulo(o);
  const { O, A, B } = g;
  const uA = A[0] - O[0];
  const alto = Math.abs(A[1] - B[1]);
  const arriba = o.Q >= 0;
  const phi = g.antes.phi;
  const phi2 = g.despues?.phi;
  const B2 = g.B2;
  const conS2 = B2 !== undefined && phi2 !== undefined && Math.abs(phi2) >= PHI2_MIN;
  const anguloRecto = alto >= LADO_MIN && uA >= LADO_MIN;
  const rPhi = Math.min(B2 ? 92 : 40, Math.max(18, 0.5 * uA));
  const r2 = Math.min(34, Math.max(12, 0.25 * uA));
  const xCotaQ = B2 ? A[0] + 46 : undefined;

  // Obstáculos: puntos de todo lo que se dibuja
  const obst: Punto[] = [...muestrear(O, A, 2), ...muestrear(A, B, 2), ...muestrear(O, B, 2)];
  if (Math.abs(phi) > 0.01) obst.push(...muestrearArco(O[0], O[1], rPhi, 0, phi, 2));
  if (conS2) obst.push(...muestrear(O, B2!, 2), ...muestrearArco(O[0], O[1], r2, 0, phi2!, 2));
  if (anguloRecto) {
    const sv = arriba ? -1 : 1;
    obst.push(...muestrear([A[0] - 9, A[1]], [A[0] - 9, A[1] + sv * 9], 2), ...muestrear([A[0] - 9, A[1] + sv * 9], [A[0], A[1] + sv * 9], 2));
  }
  if (B2 && xCotaQ !== undefined) {
    obst.push(
      ...muestrear([A[0] + 6, A[1]], [xCotaQ + 4, A[1]], 2),
      ...muestrear([A[0] + 6, B[1]], [xCotaQ + 4, B[1]], 2),
      ...muestrear([xCotaQ, A[1]], [xCotaQ, B[1]], 2),
      ...muestrear([A[0] - 5, B2[1]], [A[0] + 5, B2[1]], 2),
    );
  }

  const ocupadas: Caja[] = [];
  const libre = (k: Caja): boolean =>
    cajaDentro(k, LIMITES_ROTULOS) && !obst.some((p) => puntoEnCaja(p, k, 1.5)) && !ocupadas.some((q) => solapan(k, q, 2));
  const rotulos: RotuloTriangulo[] = [];
  const poner = (clave: RotuloTriangulo['clave'], partes: RotuloTriangulo['partes'], cands: readonly Caja[], peso?: number): void => {
    const k = cands.find(libre) ?? ajustarCaja(cands[0]!, LIMITES_ROTULOS);
    ocupadas.push(k);
    rotulos.push({ clave, partes, x: (k[0] + k[2]) / 2, y: k[3] - BAJA, caja: k, ...(peso ? { peso } : {}) });
  };
  const ancho = (partes: RotuloTriangulo['partes']): number => anchoTexto(partes.map((p) => p.texto).join(''), TAM);

  // φ: dentro de su cuña (entre P —o S2— y S) junto al arco; si no cabe, por fuera de S
  if (Math.abs(phi) > 0.01) {
    const desde = conS2 && Math.sign(phi2!) === Math.sign(phi) ? phi2! : 0;
    const partes = [{ texto: 'φ', color: 'fg' as Color }];
    const w = ancho(partes);
    // más cerca de O que de A: en triángulos empinados no debe parecer el rótulo del ángulo recto
    const cercaDeO = (k: Caja): boolean => {
      const m: Punto = [(k[0] + k[2]) / 2, (k[1] + k[3]) / 2];
      return Math.hypot(m[0] - O[0], m[1] - O[1]) <= Math.hypot(m[0] - A[0], m[1] - A[1]);
    };
    const enCuna = cajaEnCuna(O, desde, phi, w, { rMin: rPhi + 3, uMax: uA - 3, dMax: rPhi + 45, libre: (k) => libre(k) && cercaDeO(k) });
    poner('phi', partes, enCuna ? [enCuna] : fueraDeRecta(O, phi, desde, rPhi, w));
  }
  // φ2: dentro de su cuña (entre P y S2); si no cabe, debajo de P junto al arco
  // (con sobrecorrección, por fuera de S2, para no invadir la cuña de φ)
  if (conS2) {
    const partes = [{ texto: 'φ2', color: 'ok' as Color }];
    const w = ancho(partes);
    const enCuna = cajaEnCuna(O, 0, phi2!, w, { rMin: r2 + 3, uMax: uA - 3, dMax: r2 + 45, libre });
    const fuera = Math.sign(phi2!) === Math.sign(phi) ? fueraDeRecta(O, 0, phi2!, r2 + 2, w) : fueraDeRecta(O, phi2!, 0, r2, w);
    poner('phi2', partes, enCuna ? [enCuna] : fuera);
  }

  const T_LADO = [0.5, 0.6, 0.4, 0.7, 0.3, 0.8, 0.2] as const;
  // P: por fuera del triángulo (debajo si Q ≥ 0)
  {
    const partes: RotuloTriangulo['partes'] = B2 && !conS2
      ? [{ texto: 'P', color: 'fg' }, { texto: g.despues!.Q === 0 ? ' = ' : ' ≈ ', color: 'muted' }, { texto: 'S2', color: 'ok' }]
      : [{ texto: 'P', color: 'fg' }];
    const n: Punto = [0, arriba ? 1 : -1];
    const w = ancho(partes);
    poner('P', partes, [...junto(O, A, n, w, T_LADO, [5, 12, 20]), ...junto(O, A, opuesto(n), w, T_LADO, [5])], 500);
  }
  // S: por fuera de la hipotenusa (encima de la recta si Q = 0, con el texto «S = P»)
  {
    const partes: RotuloTriangulo['partes'] = o.Q === 0
      ? [{ texto: 'S', color: 'accent' }, { texto: ' = ', color: 'muted' }, { texto: 'P', color: 'fg' }]
      : [{ texto: 'S', color: 'accent' }];
    const n = normalFuera(O, B, A, [0, arriba ? -1 : 1]);
    const w = ancho(partes);
    poner('S', partes, [...junto(O, B, n, w, T_LADO, [5, 12, 20]), ...junto(O, B, opuesto(n), w, T_LADO, [5])], 500);
  }
  // S2: del lado con más espacio (entre S2 y S, o entre S2 y P); con sobrecorrección, por fuera
  if (conS2 && B2) {
    const partes = [{ texto: 'S2', color: 'ok' as Color }];
    const w = ancho(partes);
    const mismoSentido = Math.sign(phi2!) === Math.sign(phi);
    const haciaS = normalFuera(O, B2, A, [0, -1]); // lejos de A: hacia S (o hacia abajo si Q2 < 0)
    let n: Punto = haciaS;
    if (mismoSentido && Math.abs(B[1] - B2[1]) < Math.abs(B2[1] - A[1])) n = opuesto(haciaS);
    const ts = [0.72, 0.62, 0.82, 0.52, 0.9, 0.42] as const;
    poner('S2', partes, [...junto(O, B2, n, w, ts, [5, 10]), ...junto(O, B2, opuesto(n), w, ts, [5])], 500);
  }
  // Q (sin corrección): a la derecha del cateto vertical
  if (!B2 && o.Q !== 0) {
    const partes = [{ texto: 'Q', color: 'info' as Color }];
    poner('Q', partes, junto(A, B, [1, 0], ancho(partes), T_LADO, [7, 12]), 500);
  }
  // Corrección: Q2 y Qc junto al cateto; Q total a la derecha de su cota
  if (B2 && xCotaQ !== undefined) {
    const ts = [0.5, 0.35, 0.65, 0.2, 0.8] as const;
    // si el tramo es corto, el rótulo puede ir justo por encima o por debajo de él
    const extremos = (y1: number, y2: number, w: number, primeroArriba: boolean): Caja[] => {
      const sup = Math.min(y1, y2);
      const inf = Math.max(y1, y2);
      const k1: Caja = [A[0] + 8, sup - 3 - ALTO_TXT, A[0] + 8 + w, sup - 3];
      const k2: Caja = [A[0] + 8, inf + 3, A[0] + 8 + w, inf + 3 + ALTO_TXT];
      return primeroArriba ? [k1, k2] : [k2, k1];
    };
    if (Math.abs(A[1] - B2[1]) > 1) {
      const partes = [{ texto: 'Q2', color: 'ok' as Color }];
      const w = ancho(partes);
      poner('Q2', partes, [...junto(A, B2, [1, 0], w, ts, [8]), ...extremos(A[1], B2[1], w, false)]);
    }
    if (Math.abs(B2[1] - B[1]) > 1) {
      const partes = [{ texto: 'Qc', color: 'fault' as Color }];
      const w = ancho(partes);
      poner('Qc', partes, [...junto(B2, B, [1, 0], w, ts, [8]), ...extremos(B2[1], B[1], w, true)]);
    }
    const partes = [{ texto: 'Q', color: 'info' as Color }];
    poner('Qtotal', partes, junto([xCotaQ, A[1]], [xCotaQ, B[1]], [1, 0], ancho(partes), [0.5, 0.35, 0.65], [5]));
  }

  return { g, rPhi, r2, conS2, anguloRecto, ...(xCotaQ !== undefined ? { xCotaQ } : {}), rotulos };
}

/* ------------------------------------------------------------------ SVG */

function textoRotulo(r: RotuloTriangulo): string {
  const atributos = { x: r.x, y: r.y, 'text-anchor': 'middle', 'font-size': TAM, 'font-weight': r.peso };
  if (r.partes.length === 1) return el('text', { ...atributos, fill: c(r.partes[0]!.color) }, escapar(r.partes[0]!.texto));
  return el('text', atributos, ...r.partes.map((p) => el('tspan', { fill: c(p.color) }, escapar(p.texto))));
}

export function svgTrianguloPotencias(o: TrianguloOpciones, id: string): string {
  const u = unidadesPotencia(o.unidad ?? 'kW');
  if (o.unidad !== undefined && !['W', 'kW', 'MW'].includes(o.unidad)) error(`«unidad» debe ser W, kW o MW (recibido ${o.unidad}).`);
  const d = disenoTriangulo(o);
  const { g, rPhi, r2 } = d;
  const { O, A, B } = g;
  const partes: string[] = [];
  const arriba = o.Q >= 0;

  // Relleno suave del triángulo original
  partes.push(el('polygon', { points: puntosAttr([O, A, B]), fill: c('accent'), 'fill-opacity': 0.08 }));

  // Corrección: hipotenusa S2 discontinua, marca de Q2 y cota de Q total
  if (g.B2 && g.despues && d.xCotaQ !== undefined) {
    const B2 = g.B2;
    const xq = d.xCotaQ;
    if (d.conS2) {
      partes.push(linea(O, B2, { stroke: c('ok'), 'stroke-width': 2.5, 'stroke-dasharray': '8 5' }));
      partes.push(el('path', { d: arco(O[0], O[1], r2, 0, g.despues.phi), stroke: c('ok'), 'stroke-width': 1.5 }));
    }
    partes.push(linea([A[0] - 5, B2[1]], [A[0] + 5, B2[1]], { stroke: c('fg'), 'stroke-width': 2 }));
    partes.push(linea([A[0] + 6, A[1]], [xq + 4, A[1]], { stroke: c('muted'), 'stroke-width': 1, 'stroke-dasharray': '2 3' }));
    partes.push(linea([A[0] + 6, B[1]], [xq + 4, B[1]], { stroke: c('muted'), 'stroke-width': 1, 'stroke-dasharray': '2 3' }));
    partes.push(linea([xq, A[1]], [xq, B[1]], { stroke: c('muted'), 'stroke-width': 1.5 }));
  }

  // Lados
  partes.push(linea(O, A, { stroke: c('fg'), 'stroke-width': 2.5 }));
  if (o.Q !== 0) {
    partes.push(linea(A, B, { stroke: c('info'), 'stroke-width': 2.5 }));
    partes.push(linea(O, B, { stroke: c('accent'), 'stroke-width': 2.5 }));
  }
  if (d.anguloRecto) {
    const ra = 9;
    const sv = arriba ? -1 : 1;
    partes.push(el('path', { d: `M${A[0] - ra} ${A[1]} L${A[0] - ra} ${A[1] + sv * ra} L${A[0]} ${A[1] + sv * ra}`, stroke: c('muted'), 'stroke-width': 1 }));
  }
  if (Math.abs(g.antes.phi) > 0.01) {
    partes.push(el('path', { d: arco(O[0], O[1], rPhi, 0, g.antes.phi), stroke: c('fg-2'), 'stroke-width': 1.5 }));
  }

  // Rótulos del dibujo
  for (const r of d.rotulos) partes.push(textoRotulo(r));

  // Columna de valores
  const filas: Array<{ s: string; v: string; color: Color; tam?: number }> = [
    { s: 'P', v: `${formatearValor(g.antes.P)} ${u.P}`, color: 'fg' },
    { s: 'Q', v: `${formatearValor(g.antes.Q)} ${u.Q}`, color: 'info' },
    { s: 'S', v: `${formatearValor(g.antes.S)} ${u.S}`, color: 'accent' },
    { s: 'φ', v: formatearAngulo(g.antes.phi), color: 'fg' },
    { s: 'FP', v: formatearFijo(g.antes.fp, 2), color: 'fg' },
    { s: '', v: g.antes.caracter, color: 'muted', tam: 12 },
  ];
  if (g.despues && g.Qc !== undefined) {
    filas.push(
      { s: '', v: 'corregido:', color: 'muted', tam: 12 },
      { s: 'Qc', v: `${formatearValor(g.Qc)} ${u.Q}`, color: 'fault' },
      { s: 'Q2', v: `${formatearValor(g.despues.Q)} ${u.Q}`, color: 'ok' },
      { s: 'S2', v: `${formatearValor(g.despues.S)} ${u.S}`, color: 'ok' },
      { s: 'φ2', v: formatearAngulo(g.despues.phi), color: 'ok' },
      { s: 'FP2', v: formatearFijo(g.despues.fp, 2), color: 'ok' },
      { s: '', v: g.despues.caracter, color: g.despues.caracter === 'capacitivo' ? 'fault' : 'muted', tam: 12 },
    );
  }
  const x = TRIANGULO.columnaX;
  const paso = g.despues ? 19 : 22;
  const y0 = g.despues ? 38 : Math.max(48, (TRIANGULO.alto - paso * filas.length) / 2 + 10);
  partes.push(linea([x - 12, 20], [x - 12, TRIANGULO.alto - 20], { stroke: c('line-2'), 'stroke-width': 1 }));
  filas.forEach((f, i) => {
    const y = y0 + i * paso;
    if (f.s) {
      partes.push(texto(x, y, f.s, { fill: c(f.color), 'font-size': 13 }));
      partes.push(texto(x + 34, y, '=', { fill: c('muted'), 'font-size': 13 }));
      partes.push(texto(x + 50, y, f.v, { fill: c('fg'), 'font-size': 13 }));
    } else {
      partes.push(texto(f.v === 'corregido:' ? x : x + 50, y, f.v, { fill: c(f.color), 'font-size': f.tam ?? 13 }));
    }
  });

  const t = textosTriangulo(o);
  return svgRaiz(
    {
      ancho: TRIANGULO.ancho,
      alto: TRIANGULO.alto,
      id,
      titulo: o.titulo ?? t.titulo,
      descripcion: o.descripcion ?? t.descripcion,
      clase: 'grafico-svg grafico-triangulo-potencias',
    },
    partes.join(''),
  );
}
