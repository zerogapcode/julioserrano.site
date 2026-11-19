/**
 * <CurvaDisparo>: curva tiempo–corriente ESQUEMÁTICA de un interruptor automático (IEC 60898-1),
 * en escalas logarítmicas. No sustituye la curva del fabricante.
 *
 * Banda de disparo entre una curva inferior (disparo más rápido posible) y una superior
 * (disparo más lento admisible):
 * - Zona térmica (sobrecarga, tiempo inverso): t = k / (x − x0)², con x = I/In.
 *   Inferior: x0 = 1,1, k = 10,5 → a 1,13 In no dispara antes de 1 h; a 2,55 In ≈ 5 s.
 *   Superior: x0 = 1,3, k = 78 → a 1,45 In dispara antes de 1 h; a 2,55 In ≈ 50 s (≤ 60 s).
 * - Zona magnética (cortocircuito, instantánea): B 3–5 In, C 5–10 In, D 10–20 In.
 *   Por debajo del umbral inferior no hay disparo instantáneo (t ≥ 0,1 s); en el superior, t < 0,1 s.
 */
import { formatearValor } from './formato.ts';
import { type Punto, anchoTexto, c, el, linea, puntosAttr, ruta, svgRaiz, texto } from './svg.ts';

export type TipoCurva = 'B' | 'C' | 'D';

export interface CurvaDisparoOpciones {
  tipo: TipoCurva;
  /** Sombrea y rotula las zonas térmica y magnética, y las regiones «Dispara» / «No dispara». */
  mostrarZonas?: boolean;
  titulo?: string;
  descripcion?: string;
}

/** Umbrales del disparo magnético (múltiplos de In). */
export const UMBRAL_MAGNETICO: Readonly<Record<TipoCurva, readonly [number, number]>> = {
  B: [3, 5],
  C: [5, 10],
  D: [10, 20],
};

/** Parámetros de la zona térmica esquemática: t = k / (x − x0)². */
export const TERMICA = {
  inferior: { x0: 1.1, k: 10.5 },
  superior: { x0: 1.3, k: 78 },
} as const;

/** Tiempos (s) del tramo instantáneo esquemático. */
export const T_INSTANTANEO = { inferior: 0.005, superior: 0.02 } as const;

/** Corrientes convencionales (IEC 60898-1): no disparo y disparo en 1 h. */
export const CONVENCIONAL = { noDisparo: 1.13, disparo: 1.45, horaS: 3600 } as const;

export const EJES = { xMin: 1, xMax: 100, tMin: 0.001, tMax: 10000 } as const;
export const CURVA = { ancho: 480, alto: 320, x0: 64, x1: 462, yTop: 50, yBot: 240 } as const;

function error(msg: string): never {
  throw new Error(`<CurvaDisparo>: ${msg}`);
}

/** Tiempo de disparo térmico (s) para x = I/In; Infinity si x ≤ x0 (nunca dispara). */
export function tiempoTermico(x: number, banda: 'inferior' | 'superior'): number {
  const { x0, k } = TERMICA[banda];
  return x <= x0 ? Infinity : k / (x - x0) ** 2;
}

/** Corriente (múltiplo de In) a la que la curva térmica vale t segundos. */
export function corrienteTermica(t: number, banda: 'inferior' | 'superior'): number {
  const { x0, k } = TERMICA[banda];
  return x0 + Math.sqrt(k / t);
}

/**
 * Tiempo de la banda (s) para x = I/In.
 * inferior: térmica hasta el umbral magnético inferior; desde ahí, instantáneo.
 * superior: térmica hasta el umbral magnético superior; desde ahí, instantáneo.
 */
export function tiempoDisparo(tipo: TipoCurva, x: number, banda: 'inferior' | 'superior'): number {
  const [imMin, imMax] = UMBRAL_MAGNETICO[tipo];
  const umbral = banda === 'inferior' ? imMin : imMax;
  if (x >= umbral) return T_INSTANTANEO[banda];
  return tiempoTermico(x, banda);
}

/** Puntos (x = I/In, t en s) de una curva, desde el borde superior del gráfico hasta xMax. */
export function puntosCurva(tipo: TipoCurva, banda: 'inferior' | 'superior', muestras = 60): Array<[number, number]> {
  const [imMin, imMax] = UMBRAL_MAGNETICO[tipo];
  const umbral = banda === 'inferior' ? imMin : imMax;
  const xIni = corrienteTermica(EJES.tMax, banda);
  const out: Array<[number, number]> = [];
  const la = Math.log10(xIni);
  const lb = Math.log10(umbral);
  for (let i = 0; i <= muestras; i++) {
    const x = 10 ** (la + ((lb - la) * i) / muestras);
    out.push([x, tiempoTermico(x, banda)]);
  }
  out.push([umbral, T_INSTANTANEO[banda]]);
  out.push([EJES.xMax, T_INSTANTANEO[banda]]);
  return out;
}

export function xDeCorriente(x: number): number {
  const f = (Math.log10(x) - Math.log10(EJES.xMin)) / (Math.log10(EJES.xMax) - Math.log10(EJES.xMin));
  return CURVA.x0 + f * (CURVA.x1 - CURVA.x0);
}

export function yDeTiempo(t: number): number {
  const lt = Math.log10(Math.min(Math.max(t, EJES.tMin), EJES.tMax));
  const f = (Math.log10(EJES.tMax) - lt) / (Math.log10(EJES.tMax) - Math.log10(EJES.tMin));
  return CURVA.yTop + f * (CURVA.yBot - CURVA.yTop);
}

function aSvg(p: readonly [number, number]): Punto {
  return [xDeCorriente(p[0]), yDeTiempo(p[1])];
}

function rangoIn(tipo: TipoCurva): string {
  const [a, b] = UMBRAL_MAGNETICO[tipo];
  return `${a}–${b}·In`;
}

export function textosCurva(o: CurvaDisparoOpciones): { titulo: string; descripcion: string } {
  const [a, b] = UMBRAL_MAGNETICO[o.tipo];
  return {
    titulo: `Curva de disparo ${o.tipo} de un interruptor automático (esquemática)`,
    descripcion:
      `Curva tiempo–corriente esquemática de un interruptor automático curva ${o.tipo} (IEC 60898-1), con ambos ejes en escala logarítmica: ` +
      `corriente en múltiplos de la nominal (I/In) y tiempo de disparo en segundos. ` +
      `Zona térmica (sobrecarga): a ${formatearValor(CONVENCIONAL.noDisparo)} In no dispara en 1 h; a ${formatearValor(CONVENCIONAL.disparo)} In dispara antes de 1 h, ` +
      `y cuanto mayor es la corriente, más rápido dispara. Zona magnética (cortocircuito), desde ${a} veces In hasta el final del eje: ` +
      `entre ${a} y ${b} veces In está la franja de tolerancia del umbral (puede disparar de forma instantánea o no), ` +
      `y a partir de ${b} veces In el disparo instantáneo (menos de 0,1 s) está garantizado. ` +
      `La franja entre las dos curvas es la tolerancia de disparo; los tiempos reales dependen del fabricante.`,
  };
}

export function svgCurvaDisparo(o: CurvaDisparoOpciones, id: string): string {
  if (!(o.tipo in UMBRAL_MAGNETICO)) error(`«tipo» debe ser B, C o D (recibido ${String(o.tipo)}).`);
  const [imMin, imMax] = UMBRAL_MAGNETICO[o.tipo];
  const { x0, x1, yTop, yBot } = CURVA;
  const partes: string[] = [];

  // Zonas
  if (o.mostrarZonas) {
    const xa = xDeCorriente(CONVENCIONAL.noDisparo);
    const xb = xDeCorriente(imMin);
    const xc = xDeCorriente(imMax);
    partes.push(el('rect', { x: xa, y: yTop, width: xb - xa, height: yBot - yTop, fill: c('info'), 'fill-opacity': 0.1 }));
    // magnética: desde Im mín. hasta el final del eje; más intensa en la franja de tolerancia del umbral
    partes.push(el('rect', { x: xb, y: yTop, width: xc - xb, height: yBot - yTop, fill: c('fault'), 'fill-opacity': 0.14, 'data-zona': 'umbral-magnetico' }));
    partes.push(el('rect', { x: xc, y: yTop, width: x1 - xc, height: yBot - yTop, fill: c('fault'), 'fill-opacity': 0.06, 'data-zona': 'disparo-magnetico' }));
    // llaves superiores
    const yl = 26;
    for (const [p, q, txt, col] of [[xa, xb, 'Térmica', 'info'], [xb, x1, 'Magnética', 'fault']] as const) {
      partes.push(el('path', { d: `M${p + 1} ${yl + 6} V${yl} H${q - 1} V${yl + 6}`, stroke: c(col), 'stroke-width': 1.5 }));
      partes.push(texto(p + 3, yl - 6, txt, { fill: c(col), 'font-size': 12 }));
    }
  }

  // Rejilla logarítmica
  const rejilla: string[] = [];
  for (let dec = 1; dec < EJES.xMax; dec *= 10) {
    for (let m = 1; m <= 9; m++) {
      const x = dec * m;
      if (x > EJES.xMax) break;
      const px = xDeCorriente(x);
      rejilla.push(linea([px, yTop], [px, yBot], { stroke: c(m === 1 ? 'muted' : 'line-2'), 'stroke-width': 1, 'stroke-opacity': m === 1 ? 0.5 : undefined }));
    }
  }
  for (let e = Math.log10(EJES.tMin); e <= Math.log10(EJES.tMax); e++) {
    const py = yDeTiempo(10 ** e);
    rejilla.push(linea([x0, py], [x1, py], { stroke: c('line-2'), 'stroke-width': 1 }));
  }
  partes.push(el('g', {}, ...rejilla));
  partes.push(el('rect', { x: x0, y: yTop, width: x1 - x0, height: yBot - yTop, stroke: c('muted'), 'stroke-width': 1.5 }));

  // 1 h
  const yHora = yDeTiempo(CONVENCIONAL.horaS);
  partes.push(linea([x0, yHora], [x1, yHora], { stroke: c('muted'), 'stroke-width': 1, 'stroke-dasharray': '5 4' }));
  partes.push(texto(x1 - 4, yHora + 14, '1 h', { 'text-anchor': 'end', fill: c('muted'), 'font-size': 12 }));

  // Umbrales magnéticos
  for (const im of [imMin, imMax]) {
    const px = xDeCorriente(im);
    partes.push(linea([px, yTop], [px, yBot], { stroke: c('fg-2'), 'stroke-width': 1, 'stroke-dasharray': '3 3' }));
    partes.push(texto(px, yTop - 6, `${im}·In`, { 'text-anchor': 'middle', fill: c('fg'), 'font-size': 12 }));
  }

  // Banda y curvas
  const inf = puntosCurva(o.tipo, 'inferior').map(aSvg);
  const sup = puntosCurva(o.tipo, 'superior').map(aSvg);
  partes.push(el('polygon', { points: puntosAttr([...inf, ...[...sup].reverse()]), fill: c('accent'), 'fill-opacity': 0.2 }));
  partes.push(el('path', { d: ruta(inf), stroke: c('accent'), 'stroke-width': 2.5, 'stroke-linejoin': 'round', 'data-curva': 'inferior' }));
  partes.push(el('path', { d: ruta(sup), stroke: c('accent'), 'stroke-width': 2.5, 'stroke-linejoin': 'round', 'data-curva': 'superior' }));

  // Rótulo de la curva
  const rango = rangoIn(o.tipo);
  const xr = Math.max(xDeCorriente(imMax) + 8, Math.min(xDeCorriente(imMax * 1.3), x1 - 6 - anchoTexto('magnético', 12)));
  const yr = yDeTiempo(3);
  partes.push(texto(xr, yr, `Curva ${o.tipo}`, { fill: c('accent'), 'font-size': 14, 'font-weight': 500 }));
  partes.push(texto(xr, yr + 17, 'magnético', { fill: c('fg-2'), 'font-size': 12 }));
  partes.push(texto(xr, yr + 32, rango, { fill: c('fg-2'), 'font-size': 12 }));

  if (o.mostrarZonas) {
    partes.push(texto(xDeCorriente(40), yDeTiempo(300), 'Dispara', { 'text-anchor': 'middle', fill: c('fg'), 'font-size': 13 }));
    partes.push(texto(xDeCorriente(1.12) + 4, yDeTiempo(0.006), 'No dispara', { fill: c('fg'), 'font-size': 13 }));
  }

  // Ejes
  const marcasX = [1, 2, 3, 5, 10, 20, 30, 50, 100];
  partes.push(
    el('g', { fill: c('muted'), 'font-size': 12, 'text-anchor': 'middle' },
      ...marcasX.map((x) => el('text', { x: xDeCorriente(x), y: yBot + 17 }, String(x)))),
  );
  const marcasT: Array<[number, string]> = [];
  for (let e = Math.log10(EJES.tMin); e <= Math.log10(EJES.tMax); e++) marcasT.push([10 ** e, formatearValor(10 ** e)]);
  partes.push(
    el('g', { fill: c('muted'), 'font-size': 12, 'text-anchor': 'end' },
      ...marcasT.map(([t, s]) => el('text', { x: x0 - 6, y: yDeTiempo(t) + 4 }, s))),
  );
  partes.push(texto(x0 - 6, 36, 't (s)', { 'text-anchor': 'end', fill: c('fg-2'), 'font-size': 12 }));
  partes.push(texto((x0 + x1) / 2, yBot + 36, 'I / In (múltiplos de la corriente nominal)', { 'text-anchor': 'middle', fill: c('fg-2'), 'font-size': 12 }));
  partes.push(texto((x0 + x1) / 2, CURVA.alto - 8, 'Esquemática: consulta la curva del fabricante.', { 'text-anchor': 'middle', fill: c('muted'), 'font-size': 12 }));

  const t = textosCurva(o);
  return svgRaiz(
    {
      ancho: CURVA.ancho,
      alto: CURVA.alto,
      id,
      titulo: o.titulo ?? t.titulo,
      descripcion: o.descripcion ?? t.descripcion,
      clase: 'grafico-svg grafico-curva-disparo',
    },
    partes.join(''),
  );
}
