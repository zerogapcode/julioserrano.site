/**
 * Utilidades numéricas PURAS (sin dependencias): las usan los componentes MDX en el build
 * y el elemento <respuesta-numerica> en el navegador.
 *
 *  - leerNumero('6,25 A') → 6.25   (acepta coma o punto decimal, espacios y unidad al final)
 *  - formatearNumero(13800.5) → '13 800,5'  (coma decimal; espacio fino de miles a partir de 5 cifras)
 *  - dentroDeTolerancia(6.3, 6.25, { abs: 0.05 }) → true
 */

export interface Tolerancia {
  /** Tolerancia absoluta, en la misma unidad que el valor. */
  abs?: number;
  /** Tolerancia relativa (0,02 = 2 %). */
  rel?: number;
}

/** Tolerancia por defecto de las respuestas numéricas (igual que en los quizzes). */
export const TOLERANCIA_DEFECTO: Readonly<Tolerancia> = Object.freeze({ rel: 0.02 });

/** Espacio fino no separable (U+202F) para agrupar miles. */
export const ESPACIO_MILES = '\u202F';

/**
 * Lee un número escrito por una persona. Acepta:
 *  - coma o punto decimal («6,25», «6.25»);
 *  - signo «-», «−» o «+»; espacios en cualquier parte;
 *  - una unidad o texto al final («25 A», «0,85 %»);
 *  - separadores de miles si hay ambos signos («1.234,5», «1,234.5») o si el mismo signo se repite («1.000.000»).
 * Devuelve null si no es un número.
 */
export function leerNumero(texto: string | number | null | undefined): number | null {
  if (typeof texto === 'number') return Number.isFinite(texto) ? texto : null;
  if (typeof texto !== 'string') return null;
  let s = texto.normalize('NFKC').replace(/[\s\u00A0\u202F\u2009]+/g, '');
  s = s.replace(/^[\u2212\u2013]/, '-').replace(/^\+/, '');
  // Unidad o texto al final (todo lo que no sea dígito, coma o punto).
  s = s.replace(/[^\d.,]+$/u, '');
  if (!/^-?(?:\d[\d.,]*|[.,]\d+)$/.test(s)) return null;
  const comas = (s.match(/,/g) ?? []).length;
  const puntos = (s.match(/\./g) ?? []).length;
  if (comas > 0 && puntos > 0) {
    const decimal = s.lastIndexOf(',') > s.lastIndexOf('.') ? ',' : '.';
    const miles = decimal === ',' ? /\./g : /,/g;
    s = s.replace(miles, '');
    if ((s.match(decimal === ',' ? /,/g : /\./g) ?? []).length > 1) return null;
    s = s.replace(',', '.');
  } else if (comas > 1 || puntos > 1) {
    // Mismo signo repetido → separador de miles.
    s = s.replace(/[.,]/g, '');
  } else {
    s = s.replace(',', '.');
  }
  if (s.endsWith('.')) s = s.slice(0, -1);
  if (s === '' || s === '-') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/**
 * Decimales ESCRITOS en un número dado como texto, con la misma lectura que `leerNumero`
 * («6.20» → 2, «6,25 A» → 2, «1.234,5» → 1, «1.000.000» → 0, «12» → 0).
 * Para un número (no texto) devuelve undefined: sus decimales no se pueden saber.
 */
export function decimalesEscritos(texto: string | number | null | undefined): number | undefined {
  if (typeof texto !== 'string') return undefined;
  const s = texto
    .normalize('NFKC')
    .replace(/[\s\u00A0\u202F\u2009]+/g, '')
    .replace(/[^\d.,]+$/u, '');
  const comas = (s.match(/,/g) ?? []).length;
  const puntos = (s.match(/\./g) ?? []).length;
  let decimal: ',' | '.';
  if (comas > 0 && puntos > 0) decimal = s.lastIndexOf(',') > s.lastIndexOf('.') ? ',' : '.';
  else if (comas > 1 || puntos > 1) return 0;
  else if (comas === 1) decimal = ',';
  else if (puntos === 1) decimal = '.';
  else return 0;
  return s.length - s.lastIndexOf(decimal) - 1;
}

/** ¿`valor` coincide con `esperado` dentro de la tolerancia? (abs tiene prioridad sobre rel). */
export function dentroDeTolerancia(valor: number, esperado: number, tol: Tolerancia = TOLERANCIA_DEFECTO): boolean {
  if (!Number.isFinite(valor) || !Number.isFinite(esperado)) return false;
  const dif = Math.abs(valor - esperado);
  if (tol.abs !== undefined) return dif <= tol.abs + 1e-12;
  const rel = tol.rel ?? TOLERANCIA_DEFECTO.rel ?? 0.02;
  return dif <= Math.abs(esperado) * rel + 1e-12;
}

/**
 * Interpreta la prop `tolerancia` de <Paso>:
 *  - número o «0.05» / «0,05» → absoluta (misma unidad que la respuesta);
 *  - «2 %» / «2%» → relativa (0,02);
 *  - objeto { abs } | { rel } → tal cual;
 *  - ausente → `defecto`.
 * Lanza Error si no se puede interpretar.
 */
export function parsearTolerancia(
  t: string | number | Tolerancia | null | undefined,
  defecto: Tolerancia = TOLERANCIA_DEFECTO,
): Tolerancia {
  if (t === undefined || t === null || t === '') return { ...defecto };
  if (typeof t === 'object') {
    if (typeof t.abs === 'number' && t.abs >= 0) return { abs: t.abs };
    if (typeof t.rel === 'number' && t.rel >= 0) return { rel: t.rel };
    throw new Error(`tolerancia inválida: ${JSON.stringify(t)} (usa { abs: n } o { rel: n })`);
  }
  if (typeof t === 'number') {
    if (!(t >= 0)) throw new Error(`tolerancia inválida: ${t}`);
    return { abs: t };
  }
  const txt = t.trim();
  if (/%\s*$/.test(txt)) {
    const n = leerNumero(txt.replace(/%\s*$/, ''));
    if (n === null || n < 0) throw new Error(`tolerancia inválida: «${t}»`);
    return { rel: n / 100 };
  }
  const n = leerNumero(txt);
  if (n === null || n < 0) throw new Error(`tolerancia inválida: «${t}»`);
  return { abs: n };
}

/** Agrupa la parte entera con espacio fino solo si tiene 5 cifras o más (1800 → «1800»; 13800 → «13 800»). */
function agruparMiles(entero: string): string {
  if (entero.length < 5) return entero;
  return entero.replace(/\B(?=(\d{3})+(?!\d))/g, ESPACIO_MILES);
}

export interface OpcionesFormato {
  /** Decimales fijos. Si se omite, se usan los necesarios (máx. 12 cifras significativas). */
  decimales?: number;
  /** Agrupar miles con espacio fino (defecto: true). */
  miles?: boolean;
}

/** Formatea un número con coma decimal y la convención de miles de la guía de estilo. */
export function formatearNumero(n: number, opciones: OpcionesFormato = {}): string {
  if (!Number.isFinite(n)) return String(n);
  const { decimales, miles = true } = opciones;
  let s: string;
  if (decimales !== undefined) {
    s = n.toFixed(decimales);
  } else {
    const limpio = Number(n.toPrecision(12));
    s = String(limpio);
    if (/e/i.test(s)) s = limpio.toFixed(Math.min(20, Math.max(0, -Math.floor(Math.log10(Math.abs(limpio))) + 11))).replace(/\.?0+$/, '');
  }
  if (Object.is(n, -0) || /^-0(?:\.0*)?$/.test(s)) s = s.replace(/^-/, '');
  const negativo = s.startsWith('-');
  if (negativo) s = s.slice(1);
  const [entero = '0', frac] = s.split('.');
  const parteEntera = miles ? agruparMiles(entero) : entero;
  return `${negativo ? '-' : ''}${parteEntera}${frac !== undefined && frac !== '' ? `,${frac}` : ''}`;
}

/**
 * Si un texto es un número con punto decimal («0.5», «-12.25»), lo pasa a coma («0,5»).
 * Cualquier otro texto se devuelve igual.
 */
export function comaEnTexto(texto: string): string {
  return /^-?\d+\.\d+$/.test(texto.trim()) ? texto.trim().replace('.', ',') : texto;
}
