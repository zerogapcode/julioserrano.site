/**
 * <Onda>: ondas senoidales (monofásica, dos ondas desfasadas o sistema trifásico).
 *
 * Convención de ángulos: v(θ) = Vp · sen(θ + desfase). Un desfase negativo ATRASA la onda
 * (p. ej., desfase = −30 → la corriente de una carga inductiva).
 * - fases = 1, desfase ≡ 0 (también ±360) → una onda.
 * - fases = 1, desfase ≠ 0 → dos ondas: la de referencia (0°) y la desfasada (desfase normalizado a (−180°, 180°]).
 * - fases = 3 → L1, L2 y L3 (L2 atrasa 120° a L1; L3 atrasa 240°); `desfase` es el ángulo inicial de L1.
 */
import { conUnidad, formatearAngulo, formatearValor, listaEs } from './formato.ts';
import {
  type Caja, type Color, type Punto, anchoTexto, c, el, linea, lineaConFlecha, ruta, solapan, svgRaiz, texto,
} from './svg.ts';

/** Unidades admitidas: la última letra decide el símbolo (V → v, Vp, Vrms; A → i, Ip, Irms). */
export const UNIDADES_ONDA = ['V', 'kV', 'mV', 'A', 'kA', 'mA'] as const;
export type UnidadOnda = (typeof UNIDADES_ONDA)[number];

export interface OndaOpciones {
  fases?: 1 | 3;
  ciclos?: number;
  desfase?: number;
  /** Valor pico (Vp). Si se da solo `valorEficaz`, Vp = Vrms·√2. */
  amplitud?: number;
  /** Valor eficaz (Vrms). Si se da solo `amplitud`, Vrms = Vp/√2. */
  valorEficaz?: number;
  frecuencia?: number;
  /** Muestra rótulos de ondas, valores (Vp, Vrms, f) y el ángulo entre ondas. */
  etiquetas?: boolean;
  /** Cota del período T bajo el eje. */
  mostrarPeriodo?: boolean;
  /** Unidad de la magnitud: 'V' (defecto), 'kV', 'mV', 'A', 'kA' o 'mA'. */
  unidad?: UnidadOnda;
  /** Nombres de las ondas (defecto: v; v1, v2; L1, L2, L3). */
  rotulos?: readonly string[];
  /** Amplitud de la 2.ª onda respecto de la 1.ª (solo fases = 1 con desfase), 0 < r ≤ 1. */
  amplitudRelativa?: number;
  /** Eje horizontal en milisegundos (defecto) o en grados eléctricos. */
  eje?: 'tiempo' | 'grados';
  titulo?: string;
  descripcion?: string;
}

export interface SerieOnda {
  rotulo: string;
  /** Ángulo de fase en grados (v = sen(θ + fase)). */
  fase: number;
  /** Amplitud relativa (1 = Vp). */
  escala: number;
  color: Color;
  guiones?: string;
}

export interface OndaNormal {
  fases: 1 | 3;
  ciclos: number;
  desfase: number;
  frecuencia: number;
  vp?: number;
  vrms?: number;
  etiquetas: boolean;
  mostrarPeriodo: boolean;
  unidad: UnidadOnda;
  /** 'V' para tensiones, 'I' para corrientes. */
  simbolo: 'V' | 'I';
  eje: 'tiempo' | 'grados';
  series: SerieOnda[];
}

export const ONDA = {
  ancho: 480,
  alto: 300,
  x0: 56,
  x1: 464,
  yTop: 56,
  yC: 142,
  amp: 86,
  yBot: 228,
} as const;

const ESTILOS: ReadonlyArray<{ color: Color; guiones?: string }> = [
  { color: 'accent' },
  { color: 'info', guiones: '9 5' },
  { color: 'ok', guiones: '2 4' },
];

function error(msg: string): never {
  throw new Error(`<Onda>: ${msg}`);
}

export function normalizarOnda(op: OndaOpciones = {}): OndaNormal {
  const fases = op.fases ?? 1;
  if (fases !== 1 && fases !== 3) error(`«fases» debe ser 1 o 3 (recibido ${String(fases)}).`);
  const ciclos = op.ciclos ?? 2;
  if (!Number.isFinite(ciclos) || ciclos < 1 || ciclos > 4) error(`«ciclos» debe estar entre 1 y 4 (recibido ${ciclos}).`);
  const desfase = op.desfase ?? 0;
  if (!Number.isFinite(desfase) || Math.abs(desfase) > 360) error(`«desfase» debe estar entre −360 y 360 grados (recibido ${desfase}).`);
  const frecuencia = op.frecuencia ?? 60;
  if (!Number.isFinite(frecuencia) || frecuencia <= 0 || frecuencia > 10000) error(`«frecuencia» no válida: ${frecuencia}.`);

  let vp = op.amplitud;
  let vrms = op.valorEficaz;
  if (vp !== undefined && (!Number.isFinite(vp) || vp <= 0)) error(`«amplitud» debe ser positiva (recibido ${vp}).`);
  if (vrms !== undefined && (!Number.isFinite(vrms) || vrms <= 0)) error(`«valorEficaz» debe ser positivo (recibido ${vrms}).`);
  if (vp !== undefined && vrms !== undefined) {
    if (Math.abs(vp - vrms * Math.SQRT2) / vp > 0.005) {
      error(`«amplitud» (${vp}) y «valorEficaz» (${vrms}) no cumplen Vp = Vrms·√2 (esperado ${(vrms * Math.SQRT2).toFixed(1)}).`);
    }
  } else if (vp !== undefined) vrms = vp / Math.SQRT2;
  else if (vrms !== undefined) vp = vrms * Math.SQRT2;

  const unidad = op.unidad ?? 'V';
  if (!(UNIDADES_ONDA as readonly string[]).includes(unidad)) {
    error(`«unidad» debe ser una de ${UNIDADES_ONDA.join(', ')} (recibido ${String(unidad)}).`);
  }
  const simbolo = unidad.endsWith('A') ? 'I' : 'V';
  const minus = simbolo.toLowerCase();

  const relativa = op.amplitudRelativa ?? 1;
  if (!Number.isFinite(relativa) || relativa <= 0 || relativa > 1) error(`«amplitudRelativa» debe estar en (0, 1] (recibido ${relativa}).`);

  let base: Array<{ fase: number; escala: number; defecto: string }>;
  if (fases === 3) {
    base = [
      { fase: desfase, escala: 1, defecto: 'L1' },
      { fase: desfase - 120, escala: 1, defecto: 'L2' },
      { fase: desfase - 240, escala: 1, defecto: 'L3' },
    ];
  } else if (normalizar180(desfase) !== 0) {
    base = [
      { fase: 0, escala: 1, defecto: `${minus}1` },
      { fase: normalizar180(desfase), escala: relativa, defecto: `${minus}2` },
    ];
  } else {
    base = [{ fase: 0, escala: 1, defecto: minus }];
  }
  if (op.rotulos && op.rotulos.length < base.length) {
    error(`«rotulos» necesita ${base.length} nombres (recibidos ${op.rotulos.length}).`);
  }
  const series: SerieOnda[] = base.map((b, i) => {
    const estilo = ESTILOS[i] ?? ESTILOS[0]!;
    return {
      rotulo: op.rotulos?.[i] ?? b.defecto,
      fase: b.fase,
      escala: b.escala,
      color: estilo.color,
      ...(estilo.guiones ? { guiones: estilo.guiones } : {}),
    };
  });

  return {
    fases,
    ciclos,
    desfase: fases === 1 ? normalizar180(desfase) : desfase,
    frecuencia,
    ...(vp !== undefined ? { vp } : {}),
    ...(vrms !== undefined ? { vrms } : {}),
    etiquetas: op.etiquetas ?? false,
    mostrarPeriodo: op.mostrarPeriodo ?? false,
    unidad,
    simbolo,
    eje: op.eje ?? 'tiempo',
    series,
  };
}

/** Período en milisegundos: 60 Hz → 16,67 ms. */
export function periodoMs(frecuencia: number): number {
  return 1000 / frecuencia;
}

/** Valor relativo (−1…1) de una onda de fase `fase` en el ángulo eléctrico θ (grados). */
export function valorRelativo(theta: number, fase: number, escala = 1): number {
  return escala * Math.sin(((theta + fase) * Math.PI) / 180);
}

function mod360(a: number): number {
  const r = a % 360;
  return r < 0 ? r + 360 : r;
}

/** Ángulos θ ∈ [0, total] donde sen(θ + fase) cruza por cero hacia arriba. */
export function crucesAscendentes(fase: number, total: number): number[] {
  const out: number[] = [];
  for (let t = mod360(-fase); t <= total + 1e-9; t += 360) out.push(t);
  return out;
}

/** Ángulos θ ∈ [0, total] de los picos positivos de sen(θ + fase). */
export function picos(fase: number, total: number): number[] {
  const out: number[] = [];
  for (let t = mod360(90 - fase); t <= total + 1e-9; t += 360) out.push(t);
  return out;
}

export function xDeGrados(theta: number, ciclos: number): number {
  return ONDA.x0 + (theta / (ciclos * 360)) * (ONDA.x1 - ONDA.x0);
}

export function yDeRelativo(v: number): number {
  return ONDA.yC - ONDA.amp * v;
}

/** Puntos SVG de una serie (72 muestras por ciclo). */
export function puntosSerie(serie: SerieOnda, ciclos: number, muestrasPorCiclo = 72): Punto[] {
  const total = ciclos * 360;
  const m = Math.max(2, Math.ceil(muestrasPorCiclo * ciclos));
  const pts: Punto[] = [];
  for (let i = 0; i <= m; i++) {
    const theta = (total * i) / m;
    pts.push([xDeGrados(theta, ciclos), yDeRelativo(valorRelativo(theta, serie.fase, serie.escala))]);
  }
  return pts;
}

/** Marcas del eje horizontal: cada medio período (tiempo) o cada 90°/180° (grados). */
export function marcasEje(o: Pick<OndaNormal, 'ciclos' | 'frecuencia' | 'eje'>): Array<{ x: number; etiqueta: string }> {
  const total = o.ciclos * 360;
  const anchoCiclo = (ONDA.x1 - ONDA.x0) / o.ciclos;
  let paso = 180;
  if (o.eje === 'grados') paso = anchoCiclo / 4 >= 40 ? 90 : 180;
  const T = periodoMs(o.frecuencia);
  const out: Array<{ x: number; etiqueta: string }> = [];
  for (let g = 0; g <= total + 1e-9; g += paso) {
    const etiqueta = o.eje === 'grados' ? `${formatearValor(g, 0)}°` : formatearValor((g / 360) * T, 1);
    out.push({ x: xDeGrados(g, o.ciclos), etiqueta });
  }
  return out;
}

/** Tramo (en grados) para acotar el ángulo entre la onda de referencia y la siguiente. */
export function tramoDesfase(o: OndaNormal): { desde: number; hasta: number; grados: number } | null {
  const total = o.ciclos * 360;
  if (o.fases === 1) {
    if (o.series.length < 2) return null;
    const d = normalizar180(o.desfase);
    if (d === 0) return null;
    // atraso a: la 2.ª onda cruza por cero a grados después de la referencia (θ = a);
    // adelanto d: la 2.ª cruza en θ = 360 − d, antes del cruce de la referencia en θ = 360.
    if (d < 0) return { desde: 0, hasta: -d, grados: -d };
    if (total < 360 - 1e-9) return null;
    return { desde: 360 - d, hasta: 360, grados: d };
  }
  // trifásico: primer par de cruces consecutivos L(i) → L(i+1) separados 120° dentro del rango
  const cruces: Array<{ t: number; i: number }> = [];
  o.series.forEach((s, i) => crucesAscendentes(s.fase, total).forEach((t) => cruces.push({ t, i })));
  cruces.sort((a, b) => a.t - b.t);
  for (const a of cruces) {
    const b = cruces.find((k) => k.i === (a.i + 1) % 3 && Math.abs(k.t - a.t - 120) < 1e-6);
    if (b) return { desde: a.t, hasta: b.t, grados: 120 };
  }
  return null;
}

/** Ángulo normalizado a (−180, 180]. */
export function normalizar180(a: number): number {
  const r = ((a % 360) + 360) % 360;
  const n = r > 180 ? r - 360 : r;
  return Object.is(n, -0) ? 0 : n;
}

export interface RotuloOnda {
  rotulo: string;
  color: Color;
  /** Centro horizontal y línea base del texto (13 unidades). */
  x: number;
  y: number;
  /** Caja ocupada [x1, y1, x2, y2]. */
  caja: Caja;
}

function cajaLibre(caja: Caja, curvas: Punto[][], otras: readonly Caja[]): boolean {
  const [a, b, c2, d] = caja;
  if (a < ONDA.x0 + 2 || c2 > ONDA.x1 + 6 || b < ONDA.yTop - 22 || d > ONDA.yBot + 2) return false;
  for (const curva of curvas) {
    for (const [x, y] of curva) if (x >= a - 3 && x <= c2 + 3 && y >= b - 3 && y <= d + 3) return false;
  }
  return otras.every((k) => !solapan(caja, k));
}

/**
 * Obstáculos (cajas) que no son curvas: cota del ángulo entre ondas (flecha, texto y líneas
 * verticales punteadas), guía de Vrms y líneas verticales de la cota del período.
 */
export function obstaculosOnda(o: OndaNormal): Caja[] {
  const out: Caja[] = [];
  if (o.etiquetas) {
    const yRms = ONDA.yC - ONDA.amp / Math.SQRT2;
    out.push([ONDA.x0, yRms - 1, ONDA.x1, yRms + 1]);
    const c = cotaDesfase(o);
    if (c) {
      out.push([Math.min(c.xa, c.xb) - 4, c.y - 6, Math.max(c.xa, c.xb) + 4, c.y + 6]);
      out.push(c.cajaTexto);
      for (const x of [c.xa, c.xb]) out.push([x - 2, c.y - 4, x + 2, ONDA.yC]);
    }
  }
  if (o.mostrarPeriodo) {
    const p = cotaPeriodo(o);
    for (const x of [p.xa, p.xb]) out.push([x - 2, ONDA.yC, x + 2, ONDA.yBot]);
  }
  return out;
}

/** Cota del ángulo entre ondas (encima del gráfico), o null si no corresponde. */
export function cotaDesfase(o: OndaNormal): { xa: number; xb: number; y: number; etiqueta: string; xTexto: number; ancla: 'start' | 'end'; cajaTexto: Caja } | null {
  const tramo = o.etiquetas ? tramoDesfase(o) : null;
  if (!tramo) return null;
  const xa = xDeGrados(tramo.desde, o.ciclos);
  const xb = xDeGrados(tramo.hasta, o.ciclos);
  const y = 32;
  const etiqueta = formatearAngulo(tramo.grados);
  const w = anchoTexto(etiqueta, 12);
  const derecha = xb + 6 + w <= ONDA.ancho - 4;
  const xTexto = derecha ? xb + 6 : xa - 6;
  const x1 = derecha ? xTexto : xTexto - w;
  return { xa, xb, y, etiqueta, xTexto, ancla: derecha ? 'start' : 'end', cajaTexto: [x1, y + 4.5 - 10, x1 + w, y + 4.5 + 2] };
}

/** Cota del período T (bajo el gráfico): un período completo desde el primer cruce ascendente de la 1.ª onda. */
export function cotaPeriodo(o: OndaNormal): { xa: number; xb: number } {
  const total = o.ciclos * 360;
  const cruce = crucesAscendentes(o.series[0]!.fase, total)[0] ?? 0;
  const desde = cruce + 360 <= total + 1e-9 ? cruce : 0;
  return { xa: xDeGrados(desde, o.ciclos), xb: xDeGrados(desde + 360, o.ciclos) };
}

/**
 * Coloca el rótulo de cada onda junto a su curva sin pisar ninguna curva, otro rótulo ni los
 * `obstaculos` (por defecto, los de `obstaculosOnda`: cotas y guía de Vrms).
 * Prefiere encima de un pico; si no, debajo de un valle; si no, cualquier punto libre.
 */
export function colocarRotulos(o: OndaNormal, obstaculos: readonly Caja[] = obstaculosOnda(o)): RotuloOnda[] {
  const total = o.ciclos * 360;
  const curvas = o.series.map((s) => puntosSerie(s, o.ciclos, 180));
  const ocupadas: Caja[] = [...obstaculos];
  const out: RotuloOnda[] = [];
  for (const s of o.series) {
    const w = anchoTexto(s.rotulo, 13);
    const candidatos: Array<{ theta: number; arriba: boolean }> = [];
    for (const t of picos(s.fase, total)) candidatos.push({ theta: t, arriba: true });
    for (const t of picos(s.fase + 180, total)) candidatos.push({ theta: t, arriba: false });
    for (let t = 0; t <= total; t += 5) candidatos.push({ theta: t, arriba: true }, { theta: t, arriba: false });
    let elegido: RotuloOnda | undefined;
    for (const k of candidatos) {
      const x = xDeGrados(k.theta, o.ciclos);
      const yCurva = yDeRelativo(valorRelativo(k.theta, s.fase, s.escala));
      const y = k.arriba ? yCurva - 8 : yCurva + 18;
      const caja: Caja = [x - w / 2, y - 10, x + w / 2, y + 1];
      if (cajaLibre(caja, curvas, ocupadas)) {
        elegido = { rotulo: s.rotulo, color: s.color, x, y, caja };
        break;
      }
    }
    if (!elegido) {
      const t = picos(s.fase, total)[0] ?? 90;
      const x = xDeGrados(t, o.ciclos);
      const y = yDeRelativo(s.escala) - 8;
      elegido = { rotulo: s.rotulo, color: s.color, x, y, caja: [x - w / 2, y - 10, x + w / 2, y + 1] };
    }
    ocupadas.push(elegido.caja);
    out.push(elegido);
  }
  return out;
}

function relacion(desfase: number, r1: string, r2: string): string {
  const d = normalizar180(desfase);
  if (d === 0) return `${r2} está en fase con ${r1}`;
  if (d === 180) return `${r2} está en oposición (180°) respecto de ${r1}`;
  return d < 0 ? `${r2} atrasa ${formatearAngulo(-d)} respecto de ${r1}` : `${r2} adelanta ${formatearAngulo(d)} respecto de ${r1}`;
}

export function textosOnda(o: OndaNormal): { titulo: string; descripcion: string } {
  const f = `${formatearValor(o.frecuencia)} Hz`;
  const T = `${formatearValor(periodoMs(o.frecuencia))} ms`;
  const cic = `${formatearValor(o.ciclos)} ${o.ciclos === 1 ? 'ciclo' : 'ciclos'}`;
  const valores =
    o.vp !== undefined && o.vrms !== undefined
      ? ` Valor pico ${o.simbolo}p = ${conUnidad(o.vp, o.unidad)}; valor eficaz ${o.simbolo}rms = ${conUnidad(o.vrms, o.unidad)} (${o.simbolo}rms = ${o.simbolo}p/√2).`
      : '';
  const nombres = o.series.map((s) => s.rotulo);
  if (o.fases === 3) {
    return {
      titulo: `Sistema trifásico: ondas ${listaEs(nombres)} de ${f}`,
      descripcion: `Tres ondas senoidales de ${f} (${listaEs(nombres)}) desfasadas 120° entre sí, en secuencia ${nombres.join('-')}: cada una alcanza su pico un tercio de período después de la anterior. Período T = ${T}; se muestran ${cic}.${valores}`,
    };
  }
  if (o.series.length === 2) {
    const [a, b] = o.series as [SerieOnda, SerieOnda];
    const amp = b.escala < 1 ? ` La amplitud de ${b.rotulo} es ${formatearValor(b.escala * 100, 0)} % de la de ${a.rotulo}.` : '';
    return {
      titulo: `Dos ondas senoidales desfasadas ${formatearAngulo(Math.abs(normalizar180(o.desfase)))}`,
      descripcion: `Dos ondas senoidales de ${f}: ${a.rotulo} (referencia) y ${b.rotulo}; ${relacion(o.desfase, a.rotulo, b.rotulo)}.${amp} Período T = ${T}; se muestran ${cic}.${valores}`,
    };
  }
  return {
    titulo: `Onda senoidal de ${f}`,
    descripcion: `Onda senoidal ${o.series[0]?.rotulo ?? ''} de ${f}: se repite cada período T = ${T}; se muestran ${cic}.${valores}`,
  };
}

export function svgOnda(op: OndaOpciones, id: string): string {
  const o = normalizarOnda(op);
  const { x0, x1, yTop, yC, yBot, amp } = ONDA;
  const partes: string[] = [];

  // Rejilla vertical y marcas de tiempo / grados
  const marcas = marcasEje(o);
  for (const m of marcas) {
    partes.push(linea([m.x, yTop], [m.x, yBot], { stroke: c('line-2'), 'stroke-width': 1 }));
  }
  // Guías horizontales ±Vp y Vrms
  partes.push(linea([x0, yTop], [x1, yTop], { stroke: c('line-2'), 'stroke-width': 1 }));
  partes.push(linea([x0, yBot], [x1, yBot], { stroke: c('line-2'), 'stroke-width': 1 }));
  const yRms = yC - amp / Math.SQRT2;
  if (o.etiquetas) {
    partes.push(linea([x0, yRms], [x1, yRms], { stroke: c('muted'), 'stroke-width': 1, 'stroke-dasharray': '5 4' }));
  }
  // Ejes
  partes.push(linea([x0, yTop - 6], [x0, yBot + 6], { stroke: c('muted'), 'stroke-width': 1.5 }));
  partes.push(lineaConFlecha([x0, yC], [x1 + 10, yC], 'muted', { ancho: 1.5, largo: 8, mitad: 3.5 }));

  // Rótulos del eje vertical
  const rotY: string[] = [texto(x0 - 6, yC + 4.5, '0', { 'text-anchor': 'end', fill: c('muted'), 'font-size': 12 })];
  if (o.etiquetas) {
    rotY.push(texto(x0 - 6, yTop + 4.5, `${o.simbolo}p`, { 'text-anchor': 'end', fill: c('fg-2'), 'font-size': 12 }));
    rotY.push(texto(x0 - 6, yRms + 4.5, `${o.simbolo}rms`, { 'text-anchor': 'end', fill: c('fg-2'), 'font-size': 12 }));
    rotY.push(texto(x0 - 6, yBot + 4.5, `−${o.simbolo}p`, { 'text-anchor': 'end', fill: c('fg-2'), 'font-size': 12 }));
  }
  partes.push(el('g', {}, ...rotY));
  partes.push(texto(x0 - 6, 44, `${o.simbolo.toLowerCase()} (${o.unidad})`, { 'text-anchor': 'end', fill: c('muted'), 'font-size': 12 }));

  // Marcas del eje horizontal
  partes.push(
    el('g', { fill: c('muted'), 'font-size': 12, 'text-anchor': 'middle' },
      ...marcas.map((m) => el('text', { x: m.x, y: yBot + 18 }, m.etiqueta))),
  );
  partes.push(texto(ONDA.ancho - 4, 284, o.eje === 'grados' ? 'ωt (°)' : 't (ms)', { 'text-anchor': 'end', fill: c('muted'), 'font-size': 12 }));

  // Ondas
  for (const s of o.series) {
    partes.push(
      el('path', {
        d: ruta(puntosSerie(s, o.ciclos)),
        stroke: c(s.color),
        'stroke-width': 2.5,
        'stroke-linejoin': 'round',
        'stroke-linecap': s.guiones === '2 4' ? 'round' : undefined,
        'stroke-dasharray': s.guiones,
        'data-onda': s.rotulo,
      }),
    );
  }

  // Ángulo entre ondas (cota superior)
  const cota = cotaDesfase(o);
  if (cota) {
    const { xa, xb, y: yCota } = cota;
    partes.push(linea([xa, yC], [xa, yCota - 4], { stroke: c('muted'), 'stroke-width': 1, 'stroke-dasharray': '2 3' }));
    partes.push(linea([xb, yC], [xb, yCota - 4], { stroke: c('muted'), 'stroke-width': 1, 'stroke-dasharray': '2 3' }));
    partes.push(lineaConFlecha([xa, yCota], [xb, yCota], 'fg-2', { ancho: 1.5, ambas: true, largo: 7, mitad: 3 }));
    partes.push(texto(cota.xTexto, yCota + 4.5, cota.etiqueta, { 'text-anchor': cota.ancla, fill: c('fg'), 'font-size': 12 }));
  }

  // Rótulos de cada onda (sin pisar curvas, cotas, la guía de Vrms ni otro rótulo)
  if (o.etiquetas || o.series.length > 1) {
    for (const r of colocarRotulos(o)) {
      partes.push(texto(r.x, r.y, r.rotulo, { 'text-anchor': 'middle', fill: c(r.color), 'font-size': 13, 'font-weight': 500 }));
    }
  }

  // Cabecera con valores
  if (o.etiquetas) {
    const cab: string[] = [];
    if (o.vp !== undefined && o.vrms !== undefined) {
      cab.push(`${o.simbolo}p = ${conUnidad(o.vp, o.unidad)}`, `${o.simbolo}rms = ${conUnidad(o.vrms, o.unidad)}`);
    }
    cab.push(`f = ${formatearValor(o.frecuencia)} Hz`);
    partes.push(texto(x0, 18, cab.join(' · '), { fill: c('fg-2'), 'font-size': 12 }));
  }

  // Cota del período
  if (o.mostrarPeriodo) {
    const { xa, xb } = cotaPeriodo(o);
    const yCota = 264;
    for (const x of [xa, xb]) {
      partes.push(linea([x, yC], [x, yBot], { stroke: c('muted'), 'stroke-width': 1, 'stroke-dasharray': '2 3' }));
      partes.push(linea([x, yBot + 24], [x, yCota + 6], { stroke: c('muted'), 'stroke-width': 1 }));
    }
    partes.push(lineaConFlecha([xa, yCota], [xb, yCota], 'fg', { ancho: 1.5, ambas: true, largo: 8, mitad: 3.5 }));
    partes.push(texto((xa + xb) / 2, 284, `T = ${formatearValor(periodoMs(o.frecuencia))} ms`, { 'text-anchor': 'middle', fill: c('fg'), 'font-size': 13 }));
  }

  const textos = textosOnda(o);
  return svgRaiz(
    {
      ancho: ONDA.ancho,
      alto: ONDA.alto,
      id,
      titulo: op.titulo ?? textos.titulo,
      descripcion: op.descripcion ?? textos.descripcion,
      clase: 'grafico-svg grafico-onda',
    },
    partes.join(''),
  );
}
