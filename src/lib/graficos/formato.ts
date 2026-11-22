/**
 * Formato de números para los rótulos de los gráficos (convención del sitio):
 * coma decimal, signo menos tipográfico (−), miles con espacio fino solo a partir de 5 cifras
 * (1800, pero 13 800), ángulos sin espacio (30°).
 */

export const MENOS = '−';
export const ESPACIO_FINO = ' ';

/** Número con `decimales` fijos y coma decimal: formatearFijo(0.8, 2) → "0,80". */
export function formatearFijo(x: number, decimales: number): string {
  if (!Number.isFinite(x)) throw new RangeError(`Número no finito: ${x}`);
  const s = Math.abs(x).toFixed(decimales);
  const negativo = x < 0 && Number(s) !== 0;
  const [entero = '0', fraccion] = s.split('.');
  const ent = entero.length >= 5 ? entero.replace(/\B(?=(\d{3})+(?!\d))/g, ESPACIO_FINO) : entero;
  return (negativo ? MENOS : '') + ent + (fraccion ? `,${fraccion}` : '');
}

/**
 * Número «legible» (3–4 cifras significativas) sin ceros sobrantes:
 * 169.7056 → "169,7"; 16.667 → "16,7"; 50 → "50"; 1.414 → "1,41"; 0.005 → "0,005"; 13800 → "13 800".
 * `maxDecimales` limita los decimales (p. ej., 1 para ángulos).
 */
export function formatearValor(x: number, maxDecimales?: number): string {
  if (!Number.isFinite(x)) throw new RangeError(`Número no finito: ${x}`);
  const a = Math.abs(x);
  let d = a >= 1000 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : 3;
  if (maxDecimales !== undefined) d = Math.min(d, maxDecimales);
  const s = formatearFijo(x, d);
  return s.includes(',') ? s.replace(/0+$/, '').replace(/,$/, '') : s;
}

/** Ángulo en grados con 1 decimal como máximo: 36.87 → "36,9°"; −30 → "−30°". */
export function formatearAngulo(grados: number): string {
  return `${formatearValor(grados, 1)}°`;
}

/** Valor con unidad separada por espacio: (40, 'kW') → "40 kW". */
export function conUnidad(x: number, unidad: string, maxDecimales?: number): string {
  return `${formatearValor(x, maxDecimales)} ${unidad}`;
}

/** Une una lista en español: ['L1','L2','L3'] → "L1, L2 y L3". */
export function listaEs(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}
