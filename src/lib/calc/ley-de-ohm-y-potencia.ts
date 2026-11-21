/**
 * C01 «Ley de Ohm y potencia»: lógica pura (Node y navegador, sin dependencias externas).
 *
 * Con dos de las cuatro magnitudes V, I, R, P halla las otras dos y, en CA, las potencias
 * aparente y reactiva, el ángulo de desfase y las partes resistiva y reactiva de la carga.
 *
 *  - Modo `cc`  (corriente continua o carga resistiva pura en CA, valores eficaces):
 *      V = I · R;  P = V · I = I² · R = V² / R.
 *  - Modo `ca1` (CA monofásica, con FP): la tercera magnitud es la impedancia |Z| = V / I.
 *      S = V · I;  P = S · FP;  Q = S · sen φ;  R = Z · FP;  X = Z · sen φ.
 *  - Modo `ca3` (CA trifásica equilibrada, con FP): V y I son de LÍNEA; la tercera magnitud es la
 *      impedancia POR FASE de la carga, conectada en estrella o en triángulo.
 *      S = √3 · V_L · I_L;  P = S · FP.  Estrella: V_f = V_L / √3, I_f = I_L.  Triángulo: V_f = V_L, I_f = I_L / √3.
 *
 * API:
 *  - `resolver(entradas)`        textos del formulario → Calculo (lee coma o punto, prefijos k/m/M, «85 %»).
 *  - `calcular(datos)`           números en unidades base (V, A, Ω, W) → Calculo.
 *  - `leerCantidad(texto, campo, multiplicador)`  lectura de un campo.
 *  - `formatearCantidad(valor, unidad)`  «28,27 kW» (coma decimal, prefijo automático, 4 cifras significativas).
 *
 * Los textos que devuelve separan número y unidad con un espacio no separable (U+00A0) para que
 * no se partan en pantallas estrechas.
 */
import { formatearNumero, leerNumero } from '../markdown/numeros.ts';

export type Modo = 'cc' | 'ca1' | 'ca3';
export type Conexion = 'estrella' | 'triangulo';
/** Las cuatro magnitudes de la «rueda»: en CA, `R` es la impedancia |Z| (por fase en trifásica). */
export type Magnitud = 'V' | 'I' | 'R' | 'P';
export type Campo = Magnitud | 'fp';
export type Unidad = 'V' | 'A' | 'Ω' | 'W' | 'VA' | 'VAR';

export const MODOS: readonly Modo[] = ['cc', 'ca1', 'ca3'];
export const MAGNITUDES: readonly Magnitud[] = ['V', 'I', 'R', 'P'];

const RAIZ3 = Math.sqrt(3);
const NBSP = ' ';

/** Nombre (en minúscula) de cada campo según el modo; lo usan los mensajes y el resumen. */
export const NOMBRES: Readonly<Record<Modo, Readonly<Record<Campo, string>>>> = {
  cc: { V: 'tensión', I: 'corriente', R: 'resistencia', P: 'potencia', fp: 'factor de potencia' },
  ca1: { V: 'tensión', I: 'corriente', R: 'impedancia', P: 'potencia activa', fp: 'factor de potencia' },
  ca3: {
    V: 'tensión de línea',
    I: 'corriente de línea',
    R: 'impedancia por fase',
    P: 'potencia activa total',
    fp: 'factor de potencia',
  },
};

/** Símbolo de cada magnitud según el modo («_x» = subíndice). */
export const SIMBOLOS: Readonly<Record<Modo, Readonly<Record<Magnitud, string>>>> = {
  cc: { V: 'V', I: 'I', R: 'R', P: 'P' },
  ca1: { V: 'V', I: 'I', R: 'Z', P: 'P' },
  ca3: { V: 'V_L', I: 'I_L', R: 'Z_f', P: 'P' },
};

const UNIDAD: Readonly<Record<Magnitud, Unidad>> = { V: 'V', I: 'A', R: 'Ω', P: 'W' };

const mayus = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/* ================================================================== formato */

/** Redondea a `n` cifras significativas. */
export function cifras(x: number, n = 4): number {
  if (!Number.isFinite(x) || x === 0) return x;
  return Number(x.toPrecision(n));
}

/**
 * Cantidad con coma decimal, prefijo automático y `n` cifras significativas:
 * 28 267,2 W → «28,27 kW»; 12,5 A → «12,5 A»; 13 800 V → «13,8 kV»; 0,0125 A → «12,5 mA».
 * El prefijo k entra desde 10 000 (1500 W se queda en «1500 W», como en las placas); M desde 10 000 000;
 * m por debajo de 0,1 y µ por debajo de 0,0001.
 */
export function formatearCantidad(valor: number, unidad: Unidad, n = 4): string {
  if (!Number.isFinite(valor)) return '—';
  const r = cifras(valor, n);
  const a = Math.abs(r);
  let f = 1;
  let p = '';
  if (a >= 1e7) [f, p] = [1e6, 'M'];
  else if (a >= 1e4) [f, p] = [1e3, 'k'];
  else if (a > 0 && a < 1e-4) [f, p] = [1e-6, 'µ'];
  else if (a > 0 && a < 0.1) [f, p] = [1e-3, 'm'];
  return `${formatearNumero(cifras(r / f, n))}${NBSP}${p}${unidad}`;
}

/** Factor de potencia con 3 cifras significativas: 0,85 → «0,85». */
export function formatearFp(fp: number): string {
  return formatearNumero(cifras(fp, 3));
}

/** Ángulo en grados con un decimal y sin espacio: «31,8°». */
export function formatearAngulo(grados: number): string {
  return `${formatearNumero(Number(grados.toFixed(1)))}°`;
}

/* ================================================================== lectura */

export type Lectura =
  | { estado: 'vacio' }
  | { estado: 'ok'; valor: number; aviso?: string }
  | { estado: 'error'; mensaje: string };

const PREFIJOS: Readonly<Record<string, number>> = { k: 1e3, K: 1e3, M: 1e6, m: 1e-3, 'μ': 1e-6, u: 1e-6 };
const RE_UNIDAD: Readonly<Record<Magnitud, RegExp>> = {
  V: /^(?:v|voltios?)$/i,
  I: /^(?:a|amperios?)$/i,
  R: /^(?:Ω|ω|ohm|ohms|ohmios?)$/i,
  P: /^(?:w|vatios?|watts?)$/i,
};

/** Multiplicador de un sufijo escrito a mano («kW», «mA», «k», «Ω»), o null si no vale para el campo. */
function factorSufijo(suf: string, campo: Magnitud): number | null {
  const re = RE_UNIDAD[campo];
  if (re.test(suf)) return 1;
  const pref = PREFIJOS[suf.charAt(0)];
  if (pref === undefined) return null;
  const resto = suf.slice(1);
  return resto === '' || re.test(resto) ? pref : null;
}

/**
 * Lee un campo del formulario. Acepta coma o punto decimal, espacios, y un sufijo opcional con
 * prefijo y unidad («1,5 kW», «250 mA», «4,7 kΩ», «13,8 kV»); el sufijo escrito manda sobre el
 * selector de unidad (`multiplicador`). El FP admite «85 %».
 * Avisa cuando «1.500» pudo querer decir mil quinientos (se toma como 1,5).
 */
export function leerCantidad(texto: string | null | undefined, campo: Campo, multiplicador = 1): Lectura {
  const t = (texto ?? '').normalize('NFKC').trim();
  if (!t) return { estado: 'vacio' };
  const m = /^([^\p{L}%]*?)\s*([\p{L}%].*)?$/u.exec(t);
  const num = (m?.[1] ?? '').trim();
  const suf = (m?.[2] ?? '').replace(/\s+/g, '');
  const n = num ? leerNumero(num) : null;
  if (n === null) return { estado: 'error', mensaje: `«${t}» no es un número.` };

  if (campo === 'fp') {
    if (suf === '') return { estado: 'ok', valor: n };
    if (suf === '%') return { estado: 'ok', valor: n / 100 };
    return { estado: 'error', mensaje: `no reconozco «${suf}»: escribe un número entre 0 y 1 o un porcentaje («85 %»).` };
  }

  let mult = multiplicador;
  if (suf) {
    const f = factorSufijo(suf, campo);
    if (f === null) return { estado: 'error', mensaje: `no reconozco la unidad «${suf}».` };
    mult = f;
  }
  const valor = n * mult;
  const compacto = num.replace(/[\s  ]/g, '');
  // En Venezuela es costumbre escribir «1.500» por mil quinientos; «6,928» (coma) es siempre decimal.
  if (/^[1-9]\d{0,2}\.\d{3}$/.test(compacto)) {
    const miles = Number(compacto.replace('.', ''));
    return {
      estado: 'ok',
      valor,
      aviso: `«${compacto}» se tomó como ${formatearNumero(n)}, porque el punto se lee como coma decimal. Si querías ${formatearNumero(miles)}, escríbelo sin punto.`,
    };
  }
  return { estado: 'ok', valor };
}

/* ================================================================== cálculo */

export interface Datos {
  modo: Modo;
  /** CC y 1φ: tensión (V). 3φ: tensión de línea V_L (V). */
  V?: number | null | undefined;
  /** CC y 1φ: corriente (A). 3φ: corriente de línea I_L (A). */
  I?: number | null | undefined;
  /** CC: resistencia R (Ω). 1φ: impedancia |Z| (Ω). 3φ: impedancia por fase |Z_f| (Ω). */
  R?: number | null | undefined;
  /** Potencia activa total (W). */
  P?: number | null | undefined;
  /** Factor de potencia, 0 < FP ≤ 1 (obligatorio en CA; en CC no se usa). */
  fp?: number | null | undefined;
  /** 3φ: conexión de la carga (defecto: estrella). Solo cambia los valores por fase. */
  conexion?: Conexion | undefined;
}

export interface ErrorCampo {
  /** Campo culpable (para marcarlo con aria-invalid); sin campo si el error es del conjunto. */
  campo?: Campo;
  mensaje: string;
}

/** Un paso de «Cómo se calculó»: `formula = sustitucion = resultado` («_x» = subíndice). */
export interface Paso {
  que: string;
  formula: string;
  /** Vacío cuando la fórmula es una igualdad directa (I_f = I_L). */
  sustitucion: string;
  resultado: string;
}

/** Una fila de la tabla de resultados. */
export interface Fila {
  clave: string;
  simbolo: string;
  nombre: string;
  valor: string;
  /** true si es un dato escrito por la persona; false si se calculó. */
  dato: boolean;
}

export interface Resultado {
  modo: Modo;
  conexion: Conexion | null;
  conocidas: readonly Magnitud[];
  /** Unidades base. En 3φ, V e I son de línea; Z, R y X son por fase; P, Q y S son totales. */
  V: number;
  I: number;
  /** |Z|: en CC es la resistencia. */
  Z: number;
  P: number;
  fp: number;
  /** Ángulo de desfase φ = arccos FP, en grados. */
  phi: number;
  S: number;
  Q: number;
  /** Parte resistiva R = Z · FP (en CC, igual a Z). */
  R: number;
  /** Parte reactiva X = Z · sen φ (en CC, 0). */
  X: number;
  /** 3φ: tensión y corriente de fase; null en CC y 1φ. */
  Vf: number | null;
  If: number | null;
  filas: Fila[];
  pasos: Paso[];
  /** Otra fórmula que confirma el resultado: «P = I² · R = … = 1500 W ✓». */
  comprobacion: string;
  /** Frase corta con lo calculado, para la región aria-live. */
  resumen: string;
  avisos: string[];
}

export type Calculo = { ok: true; resultado: Resultado } | { ok: false; errores: ErrorCampo[] };

/** «12,5 A» para una magnitud de la rueda. */
const q = (v: number, m: Magnitud): string => formatearCantidad(v, UNIDAD[m]);
const qS = (v: number): string => formatearCantidad(v, 'VA');
const qQ = (v: number): string => formatearCantidad(v, 'VAR');
const fpT = formatearFp;
const angT = formatearAngulo;

function valorDado(v: number | null | undefined): v is number {
  return typeof v === 'number';
}

/** Valida y calcula con números en unidades base. Nunca lanza. */
export function calcular(d: Datos): Calculo {
  const modo = d.modo;
  if (!MODOS.includes(modo)) return { ok: false, errores: [{ mensaje: `Modo desconocido «${String(modo)}».` }] };
  const nombres = NOMBRES[modo];
  const errores: ErrorCampo[] = [];
  const conocidas: Magnitud[] = [];
  for (const m of MAGNITUDES) {
    const v = d[m];
    if (!valorDado(v)) continue;
    conocidas.push(m);
    if (!Number.isFinite(v)) errores.push({ campo: m, mensaje: `${mayus(nombres[m])}: no es un número válido.` });
    else if (v <= 0) errores.push({ campo: m, mensaje: `${mayus(nombres[m])}: debe ser mayor que cero.` });
  }
  if (conocidas.length === 0) errores.push({ mensaje: 'Escribe dos de los cuatro valores; la calculadora halla los otros dos.' });
  else if (conocidas.length === 1) errores.push({ mensaje: 'Falta un dato: escribe dos de los cuatro valores.' });
  else if (conocidas.length > 2)
    errores.push({ mensaje: `Escribiste ${conocidas.length} valores: deja solo dos y borra los demás; la calculadora halla el resto.` });

  let fp = 1;
  if (modo !== 'cc') {
    if (!valorDado(d.fp)) errores.push({ campo: 'fp', mensaje: 'Factor de potencia: escríbelo (entre 0 y 1; para una carga resistiva pura, 1).' });
    else if (!(Number.isFinite(d.fp) && d.fp > 0 && d.fp <= 1))
      errores.push({ campo: 'fp', mensaje: 'Factor de potencia: debe ser mayor que 0 y no mayor que 1 (por ejemplo, 0,85 u 85 %).' });
    else fp = d.fp;
  }
  if (errores.length) return { ok: false, errores };

  const conexion: Conexion | null = modo === 'ca3' ? (d.conexion ?? 'estrella') : null;
  const clave = conocidas.join('');
  const pasos: Paso[] = [];
  const paso = (que: string, formula: string, sustitucion: string, resultado: string): void => {
    pasos.push({ que, formula, sustitucion, resultado });
  };

  let V = d.V ?? NaN;
  let I = d.I ?? NaN;
  let Z = d.R ?? NaN;
  let P = d.P ?? NaN;
  let S = NaN;
  let Vf: number | null = null;
  let If: number | null = null;

  if (modo === 'cc') {
    switch (clave) {
      case 'VI':
        Z = V / I;
        paso('Resistencia', 'R = V / I', `${q(V, 'V')} / ${q(I, 'I')}`, q(Z, 'R'));
        P = V * I;
        paso('Potencia', 'P = V · I', `${q(V, 'V')} · ${q(I, 'I')}`, q(P, 'P'));
        break;
      case 'VR':
        I = V / Z;
        paso('Corriente', 'I = V / R', `${q(V, 'V')} / ${q(Z, 'R')}`, q(I, 'I'));
        P = (V * V) / Z;
        paso('Potencia', 'P = V² / R', `(${q(V, 'V')})² / ${q(Z, 'R')}`, q(P, 'P'));
        break;
      case 'VP':
        I = P / V;
        paso('Corriente', 'I = P / V', `${q(P, 'P')} / ${q(V, 'V')}`, q(I, 'I'));
        Z = (V * V) / P;
        paso('Resistencia', 'R = V² / P', `(${q(V, 'V')})² / ${q(P, 'P')}`, q(Z, 'R'));
        break;
      case 'IR':
        V = I * Z;
        paso('Tensión', 'V = I · R', `${q(I, 'I')} · ${q(Z, 'R')}`, q(V, 'V'));
        P = I * I * Z;
        paso('Potencia', 'P = I² · R', `(${q(I, 'I')})² · ${q(Z, 'R')}`, q(P, 'P'));
        break;
      case 'IP':
        V = P / I;
        paso('Tensión', 'V = P / I', `${q(P, 'P')} / ${q(I, 'I')}`, q(V, 'V'));
        Z = P / (I * I);
        paso('Resistencia', 'R = P / I²', `${q(P, 'P')} / (${q(I, 'I')})²`, q(Z, 'R'));
        break;
      default: // 'RP'
        V = Math.sqrt(P * Z);
        paso('Tensión', 'V = √(P · R)', `√(${q(P, 'P')} · ${q(Z, 'R')})`, q(V, 'V'));
        I = Math.sqrt(P / Z);
        paso('Corriente', 'I = √(P / R)', `√(${q(P, 'P')} / ${q(Z, 'R')})`, q(I, 'I'));
        break;
    }
    S = P;
  } else if (modo === 'ca1') {
    const pasoS_VI = () => {
      S = V * I;
      paso('Potencia aparente', 'S = V · I', `${q(V, 'V')} · ${q(I, 'I')}`, qS(S));
    };
    const pasoP_S = () => {
      P = S * fp;
      paso('Potencia activa', 'P = S · FP', `${qS(S)} · ${fpT(fp)}`, q(P, 'P'));
    };
    const pasoS_P = () => {
      S = P / fp;
      paso('Potencia aparente', 'S = P / FP', `${q(P, 'P')} / ${fpT(fp)}`, qS(S));
    };
    const pasoZ_VI = () => {
      Z = V / I;
      paso('Impedancia', 'Z = V / I', `${q(V, 'V')} / ${q(I, 'I')}`, q(Z, 'R'));
    };
    switch (clave) {
      case 'VI':
        pasoS_VI();
        pasoP_S();
        pasoZ_VI();
        break;
      case 'VR':
        I = V / Z;
        paso('Corriente', 'I = V / Z', `${q(V, 'V')} / ${q(Z, 'R')}`, q(I, 'I'));
        pasoS_VI();
        pasoP_S();
        break;
      case 'VP':
        pasoS_P();
        I = S / V;
        paso('Corriente', 'I = S / V', `${qS(S)} / ${q(V, 'V')}`, q(I, 'I'));
        pasoZ_VI();
        break;
      case 'IR':
        V = I * Z;
        paso('Tensión', 'V = I · Z', `${q(I, 'I')} · ${q(Z, 'R')}`, q(V, 'V'));
        pasoS_VI();
        pasoP_S();
        break;
      case 'IP':
        pasoS_P();
        V = S / I;
        paso('Tensión', 'V = S / I', `${qS(S)} / ${q(I, 'I')}`, q(V, 'V'));
        pasoZ_VI();
        break;
      default: // 'RP'
        pasoS_P();
        I = Math.sqrt(S / Z);
        paso('Corriente', 'I = √(S / Z)', `√(${qS(S)} / ${q(Z, 'R')})`, q(I, 'I'));
        V = I * Z;
        paso('Tensión', 'V = I · Z', `${q(I, 'I')} · ${q(Z, 'R')}`, q(V, 'V'));
        break;
    }
  } else {
    const Y = conexion === 'estrella';
    const con = Y ? 'estrella' : 'triángulo';
    const qVf = (v: number) => q(v, 'V');
    const qIf = (v: number) => q(v, 'I');
    const faseDesdeLinea = () => {
      Vf = Y ? V / RAIZ3 : V;
      paso(`Tensión de fase (${con})`, Y ? 'V_f = V_L / √3' : 'V_f = V_L', Y ? `${q(V, 'V')} / √3` : '', qVf(Vf));
      If = Y ? I : I / RAIZ3;
      paso(`Corriente de fase (${con})`, Y ? 'I_f = I_L' : 'I_f = I_L / √3', Y ? '' : `${q(I, 'I')} / √3`, qIf(If));
    };
    const lineaDesdeFase = (vf: number, i_f: number) => {
      V = Y ? RAIZ3 * vf : vf;
      paso(`Tensión de línea (${con})`, Y ? 'V_L = √3 · V_f' : 'V_L = V_f', Y ? `√3 · ${qVf(vf)}` : '', q(V, 'V'));
      I = Y ? i_f : RAIZ3 * i_f;
      paso(`Corriente de línea (${con})`, Y ? 'I_L = I_f' : 'I_L = √3 · I_f', Y ? '' : `√3 · ${qIf(i_f)}`, q(I, 'I'));
    };
    const pasoS_VI = () => {
      S = RAIZ3 * V * I;
      paso('Potencia aparente total', 'S = √3 · V_L · I_L', `√3 · ${q(V, 'V')} · ${q(I, 'I')}`, qS(S));
    };
    const pasoP_S = () => {
      P = S * fp;
      paso('Potencia activa total', 'P = S · FP', `${qS(S)} · ${fpT(fp)}`, q(P, 'P'));
    };
    const pasoS_P = () => {
      S = P / fp;
      paso('Potencia aparente total', 'S = P / FP', `${q(P, 'P')} / ${fpT(fp)}`, qS(S));
    };
    const pasoZ = (vf: number, i_f: number) => {
      Z = vf / i_f;
      paso('Impedancia por fase', 'Z_f = V_f / I_f', `${qVf(vf)} / ${qIf(i_f)}`, q(Z, 'R'));
    };
    switch (clave) {
      case 'VI':
        pasoS_VI();
        pasoP_S();
        faseDesdeLinea();
        pasoZ(Vf ?? NaN, If ?? NaN);
        break;
      case 'VP':
        pasoS_P();
        I = S / (RAIZ3 * V);
        paso('Corriente de línea', 'I_L = S / (√3 · V_L)', `${qS(S)} / (√3 · ${q(V, 'V')})`, q(I, 'I'));
        faseDesdeLinea();
        pasoZ(Vf ?? NaN, If ?? NaN);
        break;
      case 'IP':
        pasoS_P();
        V = S / (RAIZ3 * I);
        paso('Tensión de línea', 'V_L = S / (√3 · I_L)', `${qS(S)} / (√3 · ${q(I, 'I')})`, q(V, 'V'));
        faseDesdeLinea();
        pasoZ(Vf ?? NaN, If ?? NaN);
        break;
      case 'VR': {
        const vf = Y ? V / RAIZ3 : V;
        paso(`Tensión de fase (${con})`, Y ? 'V_f = V_L / √3' : 'V_f = V_L', Y ? `${q(V, 'V')} / √3` : '', qVf(vf));
        const i_f = vf / Z;
        paso('Corriente de fase', 'I_f = V_f / Z_f', `${qVf(vf)} / ${q(Z, 'R')}`, qIf(i_f));
        I = Y ? i_f : RAIZ3 * i_f;
        paso(`Corriente de línea (${con})`, Y ? 'I_L = I_f' : 'I_L = √3 · I_f', Y ? '' : `√3 · ${qIf(i_f)}`, q(I, 'I'));
        [Vf, If] = [vf, i_f];
        pasoS_VI();
        pasoP_S();
        break;
      }
      case 'IR': {
        const i_f = Y ? I : I / RAIZ3;
        paso(`Corriente de fase (${con})`, Y ? 'I_f = I_L' : 'I_f = I_L / √3', Y ? '' : `${q(I, 'I')} / √3`, qIf(i_f));
        const vf = i_f * Z;
        paso('Tensión de fase', 'V_f = I_f · Z_f', `${qIf(i_f)} · ${q(Z, 'R')}`, qVf(vf));
        V = Y ? RAIZ3 * vf : vf;
        paso(`Tensión de línea (${con})`, Y ? 'V_L = √3 · V_f' : 'V_L = V_f', Y ? `√3 · ${qVf(vf)}` : '', q(V, 'V'));
        [Vf, If] = [vf, i_f];
        pasoS_VI();
        pasoP_S();
        break;
      }
      default: {
        // 'RP'
        pasoS_P();
        const i_f = Math.sqrt(S / (3 * Z));
        paso('Corriente de fase', 'I_f = √(S / (3 · Z_f))', `√(${qS(S)} / (3 · ${q(Z, 'R')}))`, qIf(i_f));
        const vf = i_f * Z;
        paso('Tensión de fase', 'V_f = I_f · Z_f', `${qIf(i_f)} · ${q(Z, 'R')}`, qVf(vf));
        lineaDesdeFase(vf, i_f);
        [Vf, If] = [vf, i_f];
        break;
      }
    }
  }

  // Desfase, reactiva y partes R y X (solo CA).
  const phi = (Math.acos(Math.min(1, fp)) * 180) / Math.PI;
  const sen = Math.sqrt(Math.max(0, 1 - fp * fp));
  const Q = S * sen;
  const R = Z * fp;
  const X = Z * sen;
  if (modo !== 'cc') {
    const tot = modo === 'ca3' ? ' total' : '';
    const pf = modo === 'ca3' ? ' por fase' : '';
    const zs = modo === 'ca3' ? 'Z_f' : 'Z';
    const rs = modo === 'ca3' ? 'R_f' : 'R';
    const xs = modo === 'ca3' ? 'X_f' : 'X';
    // «sen» y «arccos» no se separan de su argumento (espacio no separable).
    paso('Ángulo de desfase', `φ = arccos${NBSP}FP`, `arccos${NBSP}${fpT(fp)}`, angT(phi));
    paso(`Potencia reactiva${tot}`, `Q = S · sen${NBSP}φ`, `${qS(S)} · sen${NBSP}${angT(phi)}`, qQ(Q));
    paso(`Resistencia${pf}`, `${rs} = ${zs} · FP`, `${q(Z, 'R')} · ${fpT(fp)}`, q(R, 'R'));
    paso(`Reactancia${pf}`, `${xs} = ${zs} · sen${NBSP}φ`, `${q(Z, 'R')} · sen${NBSP}${angT(phi)}`, q(X, 'R'));
  }

  // Comprobación con otra fórmula.
  let comprobacion: string;
  if (modo === 'cc') {
    comprobacion =
      clave === 'VI'
        ? `P = I² · R = (${q(I, 'I')})² · ${q(Z, 'R')} = ${q(I * I * Z, 'P')} ✓`
        : clave === 'VR' || clave === 'IR'
          ? `P = V · I = ${q(V, 'V')} · ${q(I, 'I')} = ${q(V * I, 'P')} ✓`
          : `V = I · R = ${q(I, 'I')} · ${q(Z, 'R')} = ${q(I * Z, 'V')} ✓`;
  } else if (modo === 'ca1') {
    comprobacion = `P = I² · R = (${q(I, 'I')})² · ${q(R, 'R')} = ${q(I * I * R, 'P')} ✓`;
  } else {
    const i_f = If ?? NaN;
    comprobacion = `P = 3 · I_f² · R_f = 3 · (${q(i_f, 'I')})² · ${q(R, 'R')} = ${q(3 * i_f * i_f * R, 'P')} ✓`;
  }

  // Tabla de resultados.
  const sim = SIMBOLOS[modo];
  const valores: Record<Magnitud, number> = { V, I, R: Z, P };
  const filas: Fila[] = MAGNITUDES.map((m) => ({
    clave: m,
    simbolo: sim[m],
    nombre: mayus(nombres[m]),
    valor: q(valores[m], m),
    dato: conocidas.includes(m),
  }));
  if (modo !== 'cc') {
    const t3 = modo === 'ca3';
    filas.push(
      { clave: 'fp', simbolo: 'FP', nombre: 'Factor de potencia', valor: fpT(fp), dato: true },
      { clave: 'S', simbolo: 'S', nombre: t3 ? 'Potencia aparente total' : 'Potencia aparente', valor: qS(S), dato: false },
      { clave: 'Q', simbolo: 'Q', nombre: t3 ? 'Potencia reactiva total' : 'Potencia reactiva', valor: qQ(Q), dato: false },
      { clave: 'phi', simbolo: 'φ', nombre: 'Ángulo de desfase', valor: angT(phi), dato: false },
    );
    if (t3)
      filas.push(
        { clave: 'Vf', simbolo: 'V_f', nombre: 'Tensión de fase', valor: q(Vf ?? NaN, 'V'), dato: false },
        { clave: 'If', simbolo: 'I_f', nombre: 'Corriente de fase', valor: q(If ?? NaN, 'I'), dato: false },
      );
    filas.push(
      { clave: 'Rr', simbolo: t3 ? 'R_f' : 'R', nombre: t3 ? 'Resistencia por fase' : 'Resistencia', valor: q(R, 'R'), dato: false },
      { clave: 'X', simbolo: t3 ? 'X_f' : 'X', nombre: t3 ? 'Reactancia por fase' : 'Reactancia', valor: q(X, 'R'), dato: false },
    );
  }

  const ORDEN_RESUMEN: readonly Magnitud[] = ['P', 'I', 'V', 'R'];
  const partes = ORDEN_RESUMEN.filter((m) => !conocidas.includes(m)).map((m) => `${mayus(nombres[m])}: ${q(valores[m], m)}`);
  if (modo !== 'cc') partes.push(`${modo === 'ca3' ? 'Potencia aparente total' : 'Potencia aparente'}: ${qS(S)}`);
  const resumen = `${partes.join(' · ')}.`;

  const avisos: string[] = [];
  if (modo !== 'cc' && fp === 1) avisos.push('Con FP = 1 la carga es resistiva pura: Z = R, X = 0 y Q = 0, como en CC.');
  if (modo !== 'cc' && fp < 0.5) avisos.push('Revisa el factor de potencia: un FP menor que 0,5 es poco habitual en una carga en servicio normal.');

  return {
    ok: true,
    resultado: {
      modo,
      conexion,
      conocidas,
      V,
      I,
      Z,
      P,
      fp,
      phi,
      S,
      Q,
      R: modo === 'cc' ? Z : R,
      X: modo === 'cc' ? 0 : X,
      Vf,
      If,
      filas,
      pasos,
      comprobacion,
      resumen,
      avisos,
    },
  };
}

/* ================================================================== desde el formulario */

export interface EntradasTexto {
  modo: Modo;
  conexion?: Conexion | undefined;
  V?: string | undefined;
  I?: string | undefined;
  R?: string | undefined;
  P?: string | undefined;
  fp?: string | undefined;
  /** Multiplicador del selector de unidad de cada campo (1, 1000, 0.001…). Defecto 1. */
  unidades?: Partial<Record<Magnitud, number>> | undefined;
}

/** Lee los textos del formulario y calcula. Nunca lanza. Los avisos de lectura se suman a los del cálculo. */
export function resolver(e: EntradasTexto): Calculo {
  const modo: Modo = MODOS.includes(e.modo) ? e.modo : 'cc';
  const nombres = NOMBRES[modo];
  const errores: ErrorCampo[] = [];
  const avisos: string[] = [];
  const datos: Datos = { modo, conexion: e.conexion };
  const campos: Campo[] = modo === 'cc' ? [...MAGNITUDES] : [...MAGNITUDES, 'fp'];
  for (const c of campos) {
    const mult = c === 'fp' ? 1 : (e.unidades?.[c] ?? 1);
    const l = leerCantidad(e[c], c, mult);
    if (l.estado === 'error') errores.push({ campo: c, mensaje: `${mayus(nombres[c])}: ${l.mensaje}` });
    else if (l.estado === 'ok') {
      datos[c] = l.valor;
      if (l.aviso) avisos.push(`${mayus(nombres[c])}: ${l.aviso}`);
    }
  }
  if (errores.length) return { ok: false, errores };
  const r = calcular(datos);
  if (r.ok) r.resultado.avisos.unshift(...avisos);
  return r;
}
