/**
 * <Fasores>: diagrama fasorial. Ángulos en grados, positivos en sentido antihorario
 * (convención matemática); 0° = eje de referencia horizontal hacia la derecha.
 * Un fasor con ángulo negativo ATRASA respecto de la referencia.
 */
import { formatearAngulo, formatearValor, listaEs } from './formato.ts';
import {
  type Caja, type Color, type Punto, ajustarCaja, anclaje, anchoTexto, arco, c, cajaDentro, cajaJunto, diferenciaAngular, el,
  linea, lineaConFlecha, muestrear, muestrearArco, normalizarColor, polarSvg, puntoEnCaja, solapan, svgRaiz, texto,
} from './svg.ts';

export interface VectorFasor {
  /** Módulo (cualquier unidad; se escala al dibujo). */
  mod: number;
  /** Ángulo en grados (antihorario). */
  ang: number;
  /** Rótulo, p. ej. 'V', 'I', 'V L1'. */
  rot: string;
  /** Color: 'accent' | 'info' | 'ok' | 'fault' | 'fg' | 'fg-2' | 'muted' (también '--accent' o 'var(--accent)'). */
  color?: string;
}

export interface FasoresOpciones {
  vectores: readonly VectorFasor[];
  /** Eje de referencia (0°). `true` (defecto) lo dibuja rotulado «0°»; un texto lo usa como rótulo; `false` lo oculta. */
  referencia?: boolean | string;
  /**
   * Arcos de ángulo: `true` = entre el 1.er fasor y cada uno de los demás; o pares de índices [[0, 1], …];
   * `false` = ninguno. Por defecto: `true` si hay exactamente 2 fasores, `false` en otro caso.
   */
  mostrarAngulo?: boolean | ReadonlyArray<readonly [number, number]>;
  /**
   * Símbolo delante del valor de cada arco («φ = 30°»). Por defecto se usa «φ» solo cuando hay un único
   * arco y une una tensión (rótulo que empieza por V o U) con una corriente (rótulo que empieza por I);
   * en otro caso se muestra solo el ángulo («30°»). Un texto lo fuerza en todos los arcos; `false` lo quita.
   */
  simboloAngulo?: string | false;
  titulo?: string;
  descripcion?: string;
}

export const FASORES = { ancho: 480, alto: 300, altoMin: 200, margenX: 44, margenY: 36, radioMax: 200 } as const;

const PALETA: readonly Color[] = ['accent', 'info', 'ok', 'fault', 'fg-2', 'muted'];

function error(msg: string): never {
  throw new Error(`<Fasores>: ${msg}`);
}

export interface FasorDibujo {
  rot: string;
  mod: number;
  ang: number;
  color: Color;
  punta: Punto;
}

export interface FasoresGeometria {
  origen: Punto;
  escala: number;
  alto: number;
  fasores: FasorDibujo[];
  arcos: ArcoFasores[];
}

export interface ArcoFasores {
  i: number;
  j: number;
  desde: number;
  barrido: number;
  radio: number;
  d: string;
  rotulo: string;
  /** Posición del rótulo (text-anchor="middle", línea base) y caja que ocupa. */
  posRotulo: Punto;
  ancla: 'middle';
  caja: Caja;
}

/** Límites del lienzo para cualquier rótulo (4 unidades de margen). */
function limites(alto: number): Caja {
  return [4, 4, FASORES.ancho - 4, alto - 4];
}

/** Caja del rótulo del eje de referencia («0°» o el texto dado), anclado a la derecha. */
export function cajaReferencia(origenY: number, rot: string): Caja {
  const x = FASORES.ancho - 16;
  const y = origenY + 17;
  return [x - anchoTexto(rot, 12), y - 10, x, y + 2];
}

/** Componentes cartesianas (matemáticas, y hacia arriba) de un fasor. */
export function cartesiano(mod: number, ang: number): Punto {
  const a = (ang * Math.PI) / 180;
  return [mod * Math.cos(a), mod * Math.sin(a)];
}

/**
 * Escala y origen que encajan el origen y todas las puntas en el área útil,
 * con la MISMA escala en x e y (los ángulos se ven reales).
 */
export function encajar(vectores: ReadonlyArray<Pick<VectorFasor, 'mod' | 'ang'>>): { origen: Punto; escala: number; alto: number } {
  const pts: Punto[] = [[0, 0], ...vectores.map((v) => cartesiano(v.mod, v.ang))];
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const xmin = Math.min(...xs);
  const xmax = Math.max(...xs);
  const ymin = Math.min(...ys);
  const ymax = Math.max(...ys);
  const W = FASORES.ancho - 2 * FASORES.margenX;
  const H = FASORES.alto - 2 * FASORES.margenY;
  const bw = xmax - xmin;
  const bh = ymax - ymin;
  const maxMod = Math.max(...vectores.map((v) => v.mod));
  const escala = Math.min(bw > 1e-12 ? W / bw : Infinity, bh > 1e-12 ? H / bh : Infinity, FASORES.radioMax / maxMod);
  // alto del lienzo ajustado al contenido (entre altoMin y alto)
  const alto = Math.min(FASORES.alto, Math.max(FASORES.altoMin, Math.ceil(escala * bh + 2 * FASORES.margenY)));
  const origen: Punto = [FASORES.ancho / 2 - (escala * (xmin + xmax)) / 2, alto / 2 + (escala * (ymin + ymax)) / 2];
  return { origen, escala, alto };
}

function paresAngulo(o: FasoresOpciones): Array<[number, number]> {
  const m = o.mostrarAngulo ?? o.vectores.length === 2;
  if (!m) return [];
  if (m === true) return o.vectores.slice(1).map((_, k) => [0, k + 1] as [number, number]);
  return m.map(([i, j]) => {
    if (!o.vectores[i] || !o.vectores[j] || i === j) error(`par de ángulo no válido: [${i}, ${j}].`);
    return [i, j] as [number, number];
  });
}

export function validarFasores(o: FasoresOpciones): void {
  if (!Array.isArray(o.vectores) || o.vectores.length === 0) error('«vectores» debe tener al menos un fasor.');
  if (o.vectores.length > 6) error('admite como máximo 6 fasores.');
  o.vectores.forEach((v, i) => {
    if (!Number.isFinite(v.mod) || v.mod <= 0) error(`vectores[${i}].mod debe ser positivo (recibido ${v.mod}).`);
    if (!Number.isFinite(v.ang)) error(`vectores[${i}].ang no es un número.`);
    if (typeof v.rot !== 'string' || v.rot.trim() === '') error(`vectores[${i}].rot es obligatorio.`);
    if (v.color !== undefined) normalizarColor(v.color);
  });
}

export function geometriaFasores(o: FasoresOpciones): FasoresGeometria {
  validarFasores(o);
  const { origen, escala, alto } = encajar(o.vectores);
  const fasores: FasorDibujo[] = o.vectores.map((v, i) => ({
    rot: v.rot,
    mod: v.mod,
    ang: v.ang,
    color: v.color ? normalizarColor(v.color) : (PALETA[i % PALETA.length] ?? 'fg'),
    punta: polarSvg(origen[0], origen[1], escala * v.mod, v.ang),
  }));
  const pares = paresAngulo(o).filter(([i, j]) => Math.abs(diferenciaAngular(o.vectores[i]!.ang, o.vectores[j]!.ang)) > 1e-9);
  const simbolo = simboloArcos(o, pares);
  const base = pares.map(([i, j], k) => {
    const vi = o.vectores[i]!;
    const vj = o.vectores[j]!;
    const barrido = diferenciaAngular(vi.ang, vj.ang);
    const radio = Math.min(Math.max(0.3 * escala * Math.min(vi.mod, vj.mod), 26), 70) + 18 * k;
    const valor = formatearAngulo(Math.abs(barrido));
    return { i, j, desde: vi.ang, barrido, radio, d: arco(origen[0], origen[1], radio, vi.ang, barrido), rotulo: simbolo ? `${simbolo} = ${valor}` : valor };
  });
  const arcos = colocarRotulosArcos(base, fasores, origen, alto, (o.referencia ?? true) !== false ? referenciaTexto(o) : null);
  return { origen, escala, alto, fasores, arcos };
}

function referenciaTexto(o: FasoresOpciones): string {
  return typeof o.referencia === 'string' ? o.referencia : '0°';
}

const ES_TENSION = /^\s*[VvUu]/;
const ES_CORRIENTE = /^\s*[Ii]/;

/** Símbolo de los rótulos de arco (ver `simboloAngulo`), o '' si no lleva. */
export function simboloArcos(o: FasoresOpciones, pares: ReadonlyArray<readonly [number, number]>): string {
  if (o.simboloAngulo === false) return '';
  if (typeof o.simboloAngulo === 'string') return o.simboloAngulo.trim();
  if (pares.length !== 1) return '';
  const [i, j] = pares[0]!;
  const a = o.vectores[i]!.rot;
  const b = o.vectores[j]!.rot;
  const vi = (ES_TENSION.test(a) && ES_CORRIENTE.test(b)) || (ES_CORRIENTE.test(a) && ES_TENSION.test(b));
  return vi ? 'φ' : '';
}

/** Puntos de todo lo que se dibuja (fasores, eje de referencia y arcos), para evitar que los rótulos los pisen. */
function obstaculosFasores(fasores: readonly FasorDibujo[], origen: Punto, arcos: ReadonlyArray<{ radio: number; desde: number; barrido: number }>, conReferencia: boolean): Punto[] {
  const [ox, oy] = origen;
  const out: Punto[] = [];
  for (const f of fasores) out.push(...muestrear([ox, oy], f.punta, 2));
  if (conReferencia) out.push(...muestrear([16, oy], [FASORES.ancho - 16, oy], 3));
  for (const a of arcos) out.push(...muestrearArco(ox, oy, a.radio, a.desde, a.barrido, 2));
  return out;
}

/**
 * Rótulo de cada arco: en la bisectriz a radio + 5, + 14 o + 26; si no cabe, por fuera de la cuña junto
 * a uno de sus extremos; si no, en la bisectriz más allá del fasor más largo. Cada candidato se comprueba
 * contra los fasores, el eje de referencia y su rótulo, todos los arcos, los rótulos ya puestos y los
 * límites del lienzo; si ninguno sirve, se usa el primero ajustado al lienzo.
 */
function colocarRotulosArcos(
  arcos: ReadonlyArray<Omit<ArcoFasores, 'posRotulo' | 'ancla' | 'caja'>>,
  fasores: readonly FasorDibujo[], origen: Punto, alto: number, referencia: string | null,
): ArcoFasores[] {
  const [ox, oy] = origen;
  const obst = obstaculosFasores(fasores, origen, arcos, referencia !== null);
  const lim = limites(alto);
  const ocupadas: Caja[] = referencia !== null ? [cajaReferencia(oy, referencia)] : [];
  const h = 12;
  return arcos.map((a) => {
    const w = anchoTexto(a.rotulo, 12);
    const medio = a.desde + a.barrido / 2;
    const dirMedio = polarSvg(0, 0, 1, medio);
    const candidatos: Caja[] = [];
    for (const sep of [5, 14, 26]) candidatos.push(cajaJunto(polarSvg(ox, oy, a.radio, medio), dirMedio, sep, w, h));
    // por fuera de la cuña, junto a cada extremo del arco (normal que se aleja del otro extremo)
    for (const [extremo, otro] of [[a.desde, a.desde + a.barrido], [a.desde + a.barrido, a.desde]] as const) {
      const s = Math.sin(((otro - extremo) * Math.PI) / 180) > 0 ? -1 : 1;
      const e = (extremo * Math.PI) / 180;
      const normal: Punto = [-Math.sin(e) * s, -Math.cos(e) * s];
      for (const dr of [0, 10, -8, 20]) candidatos.push(cajaJunto(polarSvg(ox, oy, a.radio + dr, extremo), normal, 5, w, h));
    }
    const largo = Math.max(...[a.i, a.j].map((k) => Math.hypot(fasores[k]!.punta[0] - ox, fasores[k]!.punta[1] - oy)));
    for (const sep of [12, 24]) candidatos.push(cajaJunto(polarSvg(ox, oy, largo, medio), dirMedio, sep, w, h));
    const libre = (k: Caja): boolean =>
      cajaDentro(k, lim) && !obst.some((p) => puntoEnCaja(p, k, 2)) && !ocupadas.some((q) => solapan(k, q, 2));
    const caja = candidatos.find(libre) ?? ajustarCaja(candidatos[0]!, lim);
    ocupadas.push(caja);
    return { ...a, posRotulo: [(caja[0] + caja[2]) / 2, caja[3] - 2] as Punto, ancla: 'middle' as const, caja };
  });
}


/** Caja de un texto de 12–13 unidades según su anclaje. */
function cajaTexto(x: number, y: number, ancla: 'start' | 'middle' | 'end', w: number): Caja {
  const x1 = ancla === 'start' ? x : ancla === 'end' ? x - w : x - w / 2;
  return [x1, y - 10, x1 + w, y + 2];
}

export interface RotuloFasor { rot: string; color: Color; x: number; y: number; ancla: 'start' | 'middle' | 'end'; caja: Caja }

/**
 * Rótulo de cada fasor: más allá de la punta si está libre; si no, a un lado de la punta
 * o del tramo final, sin pisar otros fasores, arcos, rótulos de arco, el eje de referencia
 * ni su rótulo. `referencia`: true (eje rotulado «0°»), un texto (rótulo del eje) o false.
 */
export function colocarRotulosFasores(g: FasoresGeometria, referencia: boolean | string): RotuloFasor[] {
  const [ox, oy] = g.origen;
  const rotRef = referencia === false ? null : referencia === true ? '0°' : referencia;
  const obstaculos = obstaculosFasores(g.fasores, g.origen, g.arcos, rotRef !== null);
  const lim = limites(g.alto);
  const cajas: Caja[] = [...g.arcos.map((a) => a.caja), ...(rotRef !== null ? [cajaReferencia(oy, rotRef)] : [])];
  const out: RotuloFasor[] = [];
  for (const f of g.fasores) {
    const w = anchoTexto(f.rot, 13);
    const largo = Math.hypot(f.punta[0] - ox, f.punta[1] - oy);
    const candidatos: Array<{ base: Punto; dir: number; dist: number }> = [
      { base: f.punta, dir: f.ang, dist: 10 },
      { base: f.punta, dir: f.ang + 90, dist: 12 },
      { base: f.punta, dir: f.ang - 90, dist: 12 },
      { base: polarSvg(ox, oy, largo * 0.8, f.ang), dir: f.ang + 90, dist: 12 },
      { base: polarSvg(ox, oy, largo * 0.8, f.ang), dir: f.ang - 90, dist: 12 },
      { base: polarSvg(ox, oy, largo * 0.55, f.ang), dir: f.ang + 90, dist: 12 },
      { base: polarSvg(ox, oy, largo * 0.55, f.ang), dir: f.ang - 90, dist: 12 },
      { base: f.punta, dir: f.ang, dist: 22 },
    ];
    const opciones = candidatos.map((k) => {
      const anc = anclaje(k.dir);
      const [lx, ly] = polarSvg(k.base[0], k.base[1], k.dist, k.dir);
      const y = ly + anc.dy;
      return { x: lx, y, ancla: anc['text-anchor'], caja: cajaTexto(lx, y, anc['text-anchor'], w) };
    });
    const libre = opciones.find((k) =>
      cajaDentro(k.caja, lim) && !obstaculos.some((p) => puntoEnCaja(p, k.caja, 3)) && !cajas.some((q) => solapan(k.caja, q, 1)));
    let elegido: RotuloFasor;
    if (libre) elegido = { rot: f.rot, color: f.color, ...libre };
    else {
      const k = opciones[0]!;
      const caja = ajustarCaja(k.caja, lim);
      const dx = caja[0] - k.caja[0];
      const dy = caja[1] - k.caja[1];
      elegido = { rot: f.rot, color: f.color, x: k.x + dx, y: k.y + dy, ancla: k.ancla, caja };
    }
    cajas.push(elegido.caja);
    out.push(elegido);
  }
  return out;
}

export function relacionFasores(a: Pick<VectorFasor, 'ang' | 'rot'>, b: Pick<VectorFasor, 'ang' | 'rot'>): string {
  const d = diferenciaAngular(a.ang, b.ang);
  if (Math.abs(d) < 1e-9) return `${b.rot} está en fase con ${a.rot}`;
  if (Math.abs(Math.abs(d) - 180) < 1e-9) return `${b.rot} está en oposición (180°) respecto de ${a.rot}`;
  return d < 0
    ? `${b.rot} atrasa ${formatearAngulo(-d)} respecto de ${a.rot}`
    : `${b.rot} adelanta ${formatearAngulo(d)} respecto de ${a.rot}`;
}

export function textosFasores(o: FasoresOpciones): { titulo: string; descripcion: string } {
  const v = o.vectores;
  const lista = v.map((x) => `${x.rot}: módulo ${formatearValor(x.mod)}, ángulo ${formatearAngulo(x.ang)}`);
  const relaciones = v.slice(1).map((x) => relacionFasores(v[0]!, x));
  const titulo = `Diagrama fasorial: ${listaEs(v.map((x) => x.rot))}`;
  const descripcion =
    `Diagrama fasorial con ${v.length} ${v.length === 1 ? 'fasor' : 'fasores'} (ángulos medidos desde la referencia horizontal, positivos en sentido antihorario). ` +
    `${lista.join('; ')}.` +
    (relaciones.length ? ` ${relaciones.map((r) => r.charAt(0).toUpperCase() + r.slice(1)).join('. ')}.` : '');
  return { titulo, descripcion };
}

export function svgFasores(o: FasoresOpciones, id: string): string {
  const g = geometriaFasores(o);
  const [ox, oy] = g.origen;
  const partes: string[] = [];

  const referencia = o.referencia ?? true;
  if (referencia !== false) {
    partes.push(linea([16, oy], [FASORES.ancho - 16, oy], { stroke: c('muted'), 'stroke-width': 1, 'stroke-dasharray': '6 4' }));
    const rot = typeof referencia === 'string' ? referencia : '0°';
    partes.push(texto(FASORES.ancho - 16, oy + 17, rot, { 'text-anchor': 'end', fill: c('muted'), 'font-size': 12 }));
  }

  for (const a of g.arcos) {
    partes.push(el('path', { d: a.d, stroke: c('fg-2'), 'stroke-width': 1.5 }));
    partes.push(texto(a.posRotulo[0], a.posRotulo[1], a.rotulo, { 'text-anchor': a.ancla, fill: c('fg'), 'font-size': 12 }));
  }

  for (const f of g.fasores) {
    partes.push(lineaConFlecha([ox, oy], f.punta, f.color, { ancho: 2.5, largo: 12, mitad: 5 }));
  }
  for (const r of colocarRotulosFasores(g, referencia)) {
    partes.push(texto(r.x, r.y, r.rot, { 'text-anchor': r.ancla, fill: c(r.color), 'font-size': 13, 'font-weight': 500 }));
  }
  partes.push(el('circle', { cx: ox, cy: oy, r: 3.5, fill: c('fg') }));

  const t = textosFasores(o);
  return svgRaiz(
    {
      ancho: FASORES.ancho,
      alto: g.alto,
      id,
      titulo: o.titulo ?? t.titulo,
      descripcion: o.descripcion ?? t.descripcion,
      clase: 'grafico-svg grafico-fasores',
    },
    partes.join(''),
  );
}
