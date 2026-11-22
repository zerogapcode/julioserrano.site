/**
 * Respuestas numéricas del quiz (es-VE). Puro: se usa en el build, en las pruebas y en el navegador.
 *
 * Acepta «12,5», «12.5», «1.234,5», «1,234.5», «13 800», «,5», «1,5e3», con unidad opcional
 * y prefijo SI (p n µ/u m k M G): «12,5 A», «0,0125 kA», «12500 mA».
 * Regla de separadores: si aparecen «.» y «,», el ÚLTIMO es la marca decimal; si solo hay uno, es decimal;
 * si un mismo separador se repite, es de miles (grupos de 3).
 * Una COMA sola siempre es decimal («12,500» = 12,5). Un PUNTO solo seguido de 3 cifras («12.500») es ambiguo
 * (hábito venezolano del punto de miles): si solo la lectura de miles es correcta, se pregunta (estado «ambigua»).
 */

export type Tolerancia = { abs: number } | { rel: number };
export interface RespuestaNumerica {
  valor: number;
  unidad: string;
  tolerancia: Tolerancia;
  decimales: number;
}
export interface ErrorComun {
  valor: number;
  tolerancia?: Tolerancia | undefined;
}

/** Prefijos SI admitidos (µ = U+00B5; la μ griega se normaliza). */
export const PREFIJOS: Readonly<Record<string, number>> = {
  p: 1e-12, n: 1e-9, '\u00B5': 1e-6, u: 1e-6, m: 1e-3, k: 1e3, M: 1e6, G: 1e9,
};

/** [canónica, alias…]; «*» al inicio = admite prefijo; «²» al final = unidad al cuadrado (mm² = 1e-6 m²). */
const TABLA: string[][] = [
  ['*A', 'amp', 'amperio', 'amperios', 'ampere', 'amperes'],
  ['*V', 'voltio', 'voltios'],
  ['*W', 'vatio', 'vatios', 'watt', 'watts'],
  ['*VA'],
  ['*var', 'VAR', 'VAr', 'Var'],
  ['*Ω', 'ohm', 'ohms', 'ohmio', 'ohmios', 'Ohm', 'Ohms', 'Ohmios'],
  ['*Hz'],
  ['*F', 'faradio', 'faradios'],
  ['*H', 'henrio', 'henrios'],
  ['*S', 'siemens'],
  ['*s', 'seg', 'segundo', 'segundos'],
  ['min', 'minuto', 'minutos'],
  ['h', 'hora', 'horas'],
  ['*J'],
  ['*Wh'],
  ['*C', 'culombio', 'culombios'],
  ['°C', 'ºC', '° C', 'grados C', 'grados centígrados', 'grados celsius'],
  ['%', 'por ciento', 'porciento'],
  ['°', 'º', 'grados'],
  ['rpm', 'RPM', 'r/min'],
  ['HP', 'hp'],
  ['*m', 'metro', 'metros'],
  ['*m²', 'm2', 'm^2'],
  ['*T'],
  ['*Wb'],
  ['*lx', 'lux'],
  ['*lm'],
  ['*N'],
  ['N·m', 'Nm', 'N.m', 'N m'],
  ['*Pa'],
  ['bar'],
  ['psi'],
  ['kcmil', 'MCM'],
  ['AWG'],
];

interface Def { canon: string; pref: boolean; exp: number }
const ALIAS = new Map<string, Def>();
const ALIAS_MIN = new Map<string, Def>();
for (const fila of TABLA) {
  const pref = fila[0]!.startsWith('*');
  const canon = fila[0]!.replace('*', '');
  const def: Def = { canon, pref, exp: canon.endsWith('²') ? 2 : 1 };
  for (const a of [canon, ...fila.slice(1)]) {
    ALIAS.set(a, def);
    if (!ALIAS_MIN.has(a.toLowerCase())) ALIAS_MIN.set(a.toLowerCase(), def);
  }
}

const normUnidad = (u: string) =>
  u
    .trim()
    .replace(/\.$/, '')
    .replace(/\u03BC/g, '\u00B5')
    .replace(/\u2126/g, '\u03A9')
    .replace(/º/g, '°')
    .replace(/\s+/g, ' ');

/** Unidad → { canon, factor } respecto a la canónica sin prefijo; null si no se reconoce. */
export function parseUnidad(texto: string): { canon: string; factor: number } | null {
  const u = normUnidad(texto);
  if (!u) return null;
  const directo = ALIAS.get(u);
  if (directo) return { canon: directo.canon, factor: 1 };
  const conPrefijo = (p: string, resto: Def | undefined) => {
    const f = PREFIJOS[p === 'K' ? 'k' : p];
    return f && resto?.pref ? { canon: resto.canon, factor: f ** resto.exp } : null;
  };
  const p = u[0]!;
  const rest = u.slice(1);
  return (
    conPrefijo(p, ALIAS.get(rest)) ??
    (ALIAS_MIN.get(u.toLowerCase()) && { canon: ALIAS_MIN.get(u.toLowerCase())!.canon, factor: 1 }) ??
    conPrefijo(p, ALIAS_MIN.get(rest.toLowerCase())) ??
    null
  );
}

export interface NumeroLeido {
  valor: number;
  /**
   * Lectura alternativa con PUNTO de miles («1.234» → 1234): solo con un único punto seguido de exactamente
   * 3 cifras y parte entera de 1 a 3 cifras sin cero inicial. Con coma nunca hay alternativa. Si no, null.
   */
  alternativa: number | null;
  /** Texto que sigue al número (la unidad), sin espacios sobrantes. */
  unidad: string;
}

const RE_NUM = /^([+-])?\s*(\d[\d.,]*(?: \d{3}(?!\d))*(?:[.,]\d+)?|[.,]\d+)(?:[eE]([+-]?\d+))?\s*(.*)$/;
const grupos = (s: string, sep: string) => s.split(sep).every((g, i) => (i ? /^\d{3}$/ : /^\d{1,3}$/).test(g));

/** Lee número + unidad de lo que escribió la persona. null si no empieza por un número válido. */
export function leerNumero(entrada: string): NumeroLeido | null {
  const s = entrada
    .replace(/[\u00A0\u2009\u202F]/g, ' ')
    .replace(/[\u2212\u2013]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.,]$/, '');
  const m = RE_NUM.exec(s);
  if (!m) return null;
  const [, signo, crudo = '', expo, resto = ''] = m;
  if (/^[\d.,]/.test(resto)) return null;
  const conEspacios = crudo.includes(' ');
  const t = crudo.replace(/ /g, '');
  const k = Math.max(t.lastIndexOf('.'), t.lastIndexOf(','));
  let valor: number;
  let alternativa: number | null = null;
  if (k < 0) valor = Number(t);
  else {
    const dec = t[k]!;
    const otro = dec === '.' ? ',' : '.';
    const ent = t.slice(0, k);
    const frac = t.slice(k + 1);
    const veces = t.split(dec).length - 1;
    if (t.includes(otro)) {
      if (ent.includes(dec) || conEspacios || !grupos(ent, otro)) return null;
      valor = Number(`${ent.split(otro).join('')}.${frac}`);
    } else if (veces === 1) {
      valor = Number(`${ent || '0'}.${frac}`);
      if (dec === '.' && !conEspacios && frac.length === 3 && /^[1-9]\d{0,2}$/.test(ent)) alternativa = Number(ent + frac);
    } else {
      if (conEspacios || !grupos(t, dec)) return null;
      valor = Number(t.split(dec).join(''));
    }
  }
  const mult = (signo === '-' ? -1 : 1) * (expo ? 10 ** Number(expo) : 1);
  const v = valor * mult;
  // Después del exponente: «1e400» = Infinity y «0e400» = NaN no son números válidos.
  if (!Number.isFinite(v)) return null;
  const alt = alternativa === null ? null : alternativa * mult;
  return { valor: v, alternativa: alt !== null && Number.isFinite(alt) ? alt : null, unidad: normUnidad(resto) };
}

/** Factor para pasar de la unidad escrita a la esperada; null = dimensión distinta. */
export function factorUnidad(escrita: string, esperada: string): number | null {
  const e = normUnidad(esperada);
  const w = normUnidad(escrita);
  if (!w) return 1;
  if (!e) return w === '%' ? 0.01 : null;
  const pe = parseUnidad(e);
  const pw = parseUnidad(w);
  if (!pe || !pw) return w.toLowerCase().replace(/ /g, '') === e.toLowerCase().replace(/ /g, '') ? 1 : null;
  return pe.canon === pw.canon ? pw.factor / pe.factor : null;
}

export function dentroDeTolerancia(x: number, v: number, t: Tolerancia): boolean {
  const lim = 'abs' in t ? t.abs : t.rel * Math.abs(v);
  return Math.abs(x - v) <= lim + 1e-9 * Math.max(1, Math.abs(v));
}

/**
 * Número con coma decimal; miles con espacio fino solo desde 5 cifras (13 800; 1800).
 * Sin `decimales`: hasta 12 cifras significativas, sin ceros sobrantes (quita el ruido de coma flotante
 * sin alterar lo que escribió la persona: 1 234 567, no 1 234 570).
 */
export function formatearNumero(x: number, decimales?: number): string {
  let s = decimales === undefined ? String(Number(Math.abs(x).toPrecision(12))) : Math.abs(x).toFixed(decimales);
  if (/e/i.test(s)) s = Math.abs(x).toFixed(12).replace(/\.?0+$/, '');
  const [ent = '0', dec] = s.split('.');
  const e = ent.length >= 5 ? ent.replace(/\B(?=(\d{3})+(?!\d))/g, '\u202F') : ent;
  return (x < 0 && Number(s) !== 0 ? '-' : '') + e + (dec ? `,${dec}` : '');
}

/** «12,5 A», «3 %», «30°», «0,85» (sin unidad). Espacio no separable entre número y unidad. */
export function formatearCantidad(x: number, unidad: string, decimales?: number): string {
  const n = formatearNumero(x, decimales);
  if (!unidad) return n;
  return unidad === '°' ? n + unidad : `${n}\u00A0${unidad}`;
}

export type EstadoNumerica =
  | 'vacia' | 'formato' | 'unidad' | 'ambigua' | 'correcta' | 'error-comun' | 'cerca' | 'incorrecta';
export interface ResultadoNumerica {
  estado: EstadoNumerica;
  correcta: boolean;
  /** false si no se pudo calificar (vacía, formato, unidad o ambigua): no cuenta como intento. */
  completa: boolean;
  mensaje: string;
  /** Valor convertido a la unidad esperada (null si no se pudo leer). */
  valor: number | null;
  /** Índice en `erroresComunes` si coincide con uno. */
  errorComun: number | null;
  /**
   * Nota adicional en respuestas calificadas: si la entrada admitía la lectura con punto de miles
   * («1.200») y ninguna lectura es correcta, se explica cómo se leyó. Si no, null.
   */
  aviso: string | null;
}

export function calificarNumerica(
  entrada: string,
  r: RespuestaNumerica,
  errores: readonly ErrorComun[] = [],
): ResultadoNumerica {
  const res = (estado: EstadoNumerica, mensaje: string, valor: number | null = null, extra: Partial<ResultadoNumerica> = {}): ResultadoNumerica => ({
    estado,
    correcta: estado === 'correcta',
    completa: !['vacia', 'formato', 'unidad', 'ambigua'].includes(estado),
    mensaje,
    valor,
    errorComun: null,
    aviso: null,
    ...extra,
  });
  const nota: Partial<ResultadoNumerica> = {};
  if (!entrada.trim()) return res('vacia', 'Escribe tu respuesta antes de comprobar.');
  const n = leerNumero(entrada);
  const ejemplo = formatearCantidad(12.5, r.unidad);
  if (!n) return res('formato', `Escribe un número, por ejemplo ${ejemplo}.`);
  const f = factorUnidad(n.unidad, r.unidad);
  if (f === null)
    return res('unidad', r.unidad ? `Revisa la unidad: se esperaba ${r.unidad}.` : 'Revisa la unidad: esta respuesta no lleva unidad.');
  const x = n.valor * f;
  const fmt = (v: number) => formatearCantidad(v, r.unidad);
  if (dentroDeTolerancia(x, r.valor, r.tolerancia)) return res('correcta', `Tu resultado: ${fmt(x)}.`, x);
  if (n.alternativa !== null) {
    // «1.500» con 1500 esperado: la lectura con coma decimal (1,5) es incorrecta y la de punto de miles es correcta.
    // No se adivina (ni se da por buena ni se marca como error frecuente): se pregunta y no cuenta como intento.
    const u = n.unidad ? `\u00A0${n.unidad}` : '';
    const leida = `${formatearNumero(n.valor)}${u}`;
    const miles = `${formatearNumero(n.alternativa)}${u}`;
    if (dentroDeTolerancia(n.alternativa * f, r.valor, r.tolerancia))
      return res('ambigua', `¿Quisiste decir ${miles} o ${leida}? Usa coma decimal y no uses separador de miles.`);
    nota.aviso = `Leímos «${entrada.trim()}» como ${leida}. Si querías escribir ${miles}, escríbelo sin punto: no se usa separador de miles.`;
  }
  const tolDe = (e: ErrorComun): Tolerancia =>
    e.tolerancia ?? ('abs' in r.tolerancia ? { abs: r.tolerancia.abs } : { rel: r.tolerancia.rel });
  const k = errores.findIndex((e) => dentroDeTolerancia(x, e.valor, tolDe(e)));
  if (k >= 0) return res('error-comun', `Tu resultado: ${fmt(x)}. Es un error frecuente.`, x, { ...nota, errorComun: k });
  if (r.valor !== 0 && Math.abs(x - r.valor) <= 0.1 * Math.abs(r.valor))
    return res('cerca', `Tu resultado: ${fmt(x)}. Cerca: revisa el redondeo.`, x, nota);
  return res('incorrecta', `Tu resultado: ${fmt(x)}.`, x, nota);
}
