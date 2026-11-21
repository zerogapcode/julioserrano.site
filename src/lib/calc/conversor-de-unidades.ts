/**
 * C04 «Conversor de unidades»: lógica pura (Node y navegador; sin dependencias externas ni
 * importaciones JSON).
 *
 * Seis conversiones (un «modo» cada una):
 *  - `potencia`     HP ↔ CV ↔ kW ↔ W, con 1 HP = 745,7 W y 1 CV = 735,5 W.
 *  - `calibre`      AWG/kcmil ↔ mm² con la Tabla 8 del Capítulo 9 del CEN, comprobada con la fórmula
 *                   AWG (ASTM B258: d = 0,127 mm · 92^((36 − N)/39)) y con la definición del circular mil.
 *  - `temperatura`  °C ↔ °F ↔ K.
 *  - `longitud`     m ↔ ft ↔ mm ↔ pulg (equivalencias exactas por definición).
 *  - `velocidad`    f, P y n → n_s = 120·f/P; s = (n_s − n)/n_s; f_r = s·f. Sin P, lo deduce de n.
 *  - `tuberia`      tamaño comercial ↔ designación métrica, con el diámetro y el área internos de la
 *                   Tabla 4 del Capítulo 9 (EMT, RMC y PVC cédula 40).
 *
 * Las tablas normativas NO se importan aquí: Calculadora.astro las importa de src/data/tablas/*.json,
 * las reduce con `calibresDesdeTabla` y `tubosDesdeTabla` y se las pasa al navegador. Cada dato
 * reducido conserva `verificado`; mientras sea false, las cifras y pasos que salen de la tabla llevan
 * `revision: true` y la interfaz les pone la insignia «En revisión técnica».
 *
 * API:
 *  - `convertir(modo, campos, datos)`  textos del formulario → Resultado listo para pintar
 *    (cifras, pasos «Cómo se calculó», avisos, filas a resaltar y resumen para aria-live).
 *  - Conversión: `convertirPotencia`, `convertirTemperatura`, `convertirLongitud`.
 *  - Motor: `velocidadSincronica`, `deslizamiento`, `polosDesdeVelocidad`.
 *  - Calibres: `calibresDesdeTabla`, `buscarCalibre`, `calibreDesdeArea`, `numeroAwg`,
 *    `diametroAwgMm`, `areaAwgMm2`, `awgDesdeArea`, `etiquetaCalibre`.
 *  - Tubería: `tubosDesdeTabla`, `leerTamanoTubo`, `buscarTubo`, `pulgadasComercial`.
 *  - Lectura y formato: `leerConUnidad`, `cifras`, `fmt`, `fmtDec`.
 *
 * Los textos que devuelve separan número y unidad con un espacio no separable (U+00A0). En los
 * pasos, «x_y» indica un subíndice (n_s, f_r, log_92): la interfaz lo pinta como <sub>.
 */
import { formatearNumero, leerNumero } from '../markdown/numeros.ts';

/* ================================================================== constantes */

/** Vatios por caballo de fuerza (HP): 550 lbf·ft/s = 745,699… W, redondeado a 745,7 W. */
export const W_POR_HP = 745.7;
/** Vatios por caballo de vapor (CV): 75 kgf·m/s = 735,498… W, redondeado a 735,5 W. */
export const W_POR_CV = 735.5;
/** Metros por pie: 0,3048 m exactos. */
export const M_POR_PIE = 0.3048;
/** Milímetros por pulgada: 25,4 mm exactos. */
export const MM_POR_PULGADA = 25.4;
/** Cero absoluto en grados Celsius. */
export const CERO_ABSOLUTO_C = -273.15;
/** mm² por circular mil: área de un círculo de 1 mil (0,001 pulg = 0,0254 mm) de diámetro = 5,067·10⁻⁴ mm². */
export const MM2_POR_CMIL = (Math.PI / 4) * 0.0254 ** 2;
/** Diámetro del 36 AWG en la fórmula AWG (0,005 pulg). */
export const D36_MM = 0.127;
/** Tolerancia relativa para dar por «igual» una sección escrita y la de la tabla. */
export const TOL_SECCION = 0.01;

const NBSP = ' ';

/* ================================================================== tipos */

export type Modo = 'potencia' | 'calibre' | 'temperatura' | 'longitud' | 'velocidad' | 'tuberia';
export const MODOS: readonly Modo[] = ['potencia', 'calibre', 'temperatura', 'longitud', 'velocidad', 'tuberia'];

export type UnidadPotencia = 'HP' | 'CV' | 'kW' | 'W';
export type UnidadTemperatura = 'C' | 'F' | 'K';
export type UnidadLongitud = 'm' | 'ft' | 'mm' | 'in';
export type TipoTubo = 'emt' | 'rmc' | 'pvc40';

export const UNIDADES_POTENCIA: readonly UnidadPotencia[] = ['HP', 'kW', 'CV', 'W'];
export const UNIDADES_TEMPERATURA: readonly UnidadTemperatura[] = ['C', 'F', 'K'];
export const UNIDADES_LONGITUD: readonly UnidadLongitud[] = ['m', 'ft', 'mm', 'in'];
export const TIPOS_TUBO: readonly TipoTubo[] = ['emt', 'rmc', 'pvc40'];

/** Símbolo que se muestra junto al número. */
export const SIMBOLO_TEMPERATURA: Readonly<Record<UnidadTemperatura, string>> = { C: '°C', F: '°F', K: 'K' };
export const SIMBOLO_LONGITUD: Readonly<Record<UnidadLongitud, string>> = { m: 'm', ft: 'ft', mm: 'mm', in: 'pulg' };
export const NOMBRE_TUBO: Readonly<Record<TipoTubo, string>> = {
  emt: 'tubería eléctrica metálica (EMT)',
  rmc: 'tubo metálico rígido (RMC)',
  pvc40: 'tubo rígido de PVC cédula 40',
};
export const CORTO_TUBO: Readonly<Record<TipoTubo, string>> = { emt: 'EMT', rmc: 'RMC', pvc40: 'PVC cédula 40' };

/** Forma mínima de una tabla de src/data/tablas/*.json (la que devuelve una importación JSON). */
export interface TablaJson {
  id: string;
  seccion: string;
  verificado: boolean;
  filas: ReadonlyArray<Readonly<Record<string, string | number | null>>>;
}

export interface Calibre {
  /** Texto de la 1.ª columna de la Tabla 8 (clave de fila): «12», «4/0», «250». */
  calibre: string;
  /** «12 AWG», «4/0 AWG», «250 kcmil». */
  etiqueta: string;
  kcmil: boolean;
  /** Sección nominal de la tabla, en mm². */
  mm2: number;
  /** Circular mils: de la tabla en los AWG; calibre × 1000 en los kcmil (definición). */
  cmil: number;
}

export interface DatosCalibres {
  tabla: string;
  seccion: string;
  verificado: boolean;
  calibres: Calibre[];
}

export interface Tubo {
  /** Tamaño comercial tal como lo guarda la tabla (clave de fila): «1/2», «1 1/4». */
  comercial: string;
  /** El mismo tamaño en pulgadas nominales: 0,5; 1,25. */
  pulgadas: number;
  /** Designación métrica: 16, 21, 27… */
  metrico: number;
  diametroMm: number;
  areaMm2: number;
}

export interface DatosTubo {
  tipo: TipoTubo;
  tabla: string;
  seccion: string;
  verificado: boolean;
  tubos: Tubo[];
}

export interface DatosConversor {
  calibres: DatosCalibres;
  tubos: Record<TipoTubo, DatosTubo>;
}

/**
 * Una cifra clave del resultado. `simbolo`: variable que la acompaña («n_s»; se pinta en cursiva y
 * sin pasar a mayúsculas). `revision`: sale de una tabla aún sin verificar.
 */
export interface Cifra {
  titulo: string;
  simbolo?: string;
  valor: string;
  detalle?: string;
  principal?: boolean;
  revision?: boolean;
}

/** Un paso de «Cómo se calculó»: líneas de cálculo en texto plano y una nota opcional. */
export interface Paso {
  titulo: string;
  lineas: string[];
  nota?: string;
  revision?: boolean;
}

export type Campos = Readonly<Partial<Record<string, string>>>;
export type Errores = Partial<Record<string, string>>;

export interface ResultadoOk {
  estado: 'ok';
  resumen: string;
  cifras: Cifra[];
  pasos: Paso[];
  avisos: string[];
  /** Claves de fila de la tabla de referencia del modo que hay que resaltar. */
  resaltar: string[];
}

export interface ResultadoFallo {
  estado: 'incompleto' | 'error';
  resumen: string;
  /** Mensaje por campo (nombre del control del formulario). */
  errores: Errores;
  /** Campos obligatorios vacíos (la interfaz los señala solo al pulsar «Calcular»). */
  faltan: string[];
}

export type Resultado = ResultadoOk | ResultadoFallo;

/** Valores del botón «Ejemplo» (los mismos con los que arranca el formulario). */
export const EJEMPLOS: Readonly<Record<Modo, Readonly<Record<string, string>>>> = {
  potencia: { 'pot-valor': '10', 'pot-unidad': 'HP' },
  calibre: { 'cal-sentido': 'awg', 'cal-calibre': '12', 'cal-mm2': '4' },
  temperatura: { 'tem-valor': '75', 'tem-unidad': 'C' },
  longitud: { 'lon-valor': '100', 'lon-unidad': 'm' },
  velocidad: { 'vel-f': '60', 'vel-polos': '4', 'vel-n': '1750' },
  tuberia: { 'tub-tipo': 'emt', 'tub-tamano': '3/4' },
};

/** Valores del botón «Limpiar»: los campos de texto que no aparecen quedan vacíos. */
export const LIMPIO: Readonly<Record<Modo, Readonly<Record<string, string>>>> = {
  potencia: {},
  calibre: { 'cal-mm2': '' },
  temperatura: {},
  longitud: {},
  velocidad: { 'vel-f': '60', 'vel-polos': '', 'vel-n': '' },
  tuberia: {},
};

/* ================================================================== formato */

/** Redondea a `n` cifras significativas. */
export function cifras(x: number, n = 4): number {
  if (!Number.isFinite(x) || x === 0) return x;
  return Number(x.toPrecision(n));
}

/** Número con coma decimal y `n` cifras significativas: 7457 → «7457»; 10,1405 → «10,14». */
export function fmt(x: number, n = 4): string {
  return formatearNumero(cifras(x, n));
}

/** Número con coma decimal y como máximo `dec` decimales (sin ceros finales): 348,15; 167. */
export function fmtDec(x: number, dec: number): string {
  return formatearNumero(Number(x.toFixed(dec)));
}

const cant = (texto: string, unidad: string): string => `${texto}${NBSP}${unidad}`;
const pct = (x: number): string => `${fmt(x * 100, 3)}${NBSP}%`;
const conSigno = (x: number): string => (x > 0 ? `+${pct(x)}` : `−${pct(-x)}`);

/* ================================================================== lectura */

export type Lectura<U extends string> =
  | { estado: 'vacio' }
  | { estado: 'ok'; valor: number; unidad?: U; aviso?: string }
  | { estado: 'error'; mensaje: string };

/** Sufijo escrito (sin espacios, en minúsculas) → unidad. */
export type Sufijos<U extends string> = Readonly<Record<string, U>>;

const SUF_POTENCIA: Sufijos<UnidadPotencia> = {
  hp: 'HP', cv: 'CV', kw: 'kW', w: 'W', vatios: 'W', vatio: 'W', watts: 'W', watt: 'W',
};
const SUF_TEMPERATURA: Sufijos<UnidadTemperatura> = {
  '°c': 'C', c: 'C', celsius: 'C', '°f': 'F', f: 'F', fahrenheit: 'F', k: 'K', '°k': 'K', kelvin: 'K',
};
const SUF_LONGITUD: Sufijos<UnidadLongitud> = {
  m: 'm', metro: 'm', metros: 'm', ft: 'ft', pie: 'ft', pies: 'ft', "'": 'ft', '′': 'ft', '’': 'ft',
  mm: 'mm', milimetros: 'mm', 'milímetros': 'mm', in: 'in', pulg: 'in', 'pulg.': 'in', pulgada: 'in', pulgadas: 'in',
  plg: 'in', '"': 'in', '″': 'in', '”': 'in', "''": 'in',
};
const SUF_FRECUENCIA: Sufijos<'Hz'> = { hz: 'Hz' };
const SUF_RPM: Sufijos<'rpm'> = { rpm: 'rpm', 'r/min': 'rpm', 'min-1': 'rpm', 'min⁻¹': 'rpm' };
const SUF_MM2: Sufijos<'mm2'> = { mm2: 'mm2', 'mm²': 'mm2', 'mm^2': 'mm2' };

/**
 * Lee un número con unidad opcional al final («10 HP», «7,5 kW», «-40 °F», «4 mm²», «100'»).
 * Acepta coma o punto decimal. El sufijo, si lo hay, debe estar en `sufijos`; si no hay, `unidad`
 * queda sin definir y manda el selector del formulario. «°» o «º» solos se ignoran.
 * Avisa cuando «1.500» pudo querer decir mil quinientos (se lee 1,5).
 */
export function leerConUnidad<U extends string>(texto: string | undefined, sufijos: Sufijos<U>): Lectura<U> {
  const t = (texto ?? '').trim();
  if (!t) return { estado: 'vacio' };
  const m = /^(.*?)\s*([\p{L}°º˚'"′″’”%].*)?$/u.exec(t);
  const num = (m?.[1] ?? '').trim();
  const suf = (m?.[2] ?? '').replace(/\s+/g, '').toLowerCase().replace(/[º˚]/g, '°');
  const valor = num ? leerNumero(num) : null;
  if (valor === null) return { estado: 'error', mensaje: `«${t}» no es un número.` };
  const aviso = /^[+\-−]?\d{1,3}\.\d{3}$/.test(num.replace(/\s+/g, ''))
    ? `Leí «${num}» como ${formatearNumero(valor)}. Si querías decir ${formatearNumero(valor * 1000)}, escríbelo sin punto.`
    : undefined;
  const base = aviso === undefined ? { estado: 'ok' as const, valor } : { estado: 'ok' as const, valor, aviso };
  if (suf === '' || suf === '°') return base;
  const unidad = sufijos[suf];
  if (unidad === undefined) return { estado: 'error', mensaje: `No reconozco la unidad «${(m?.[2] ?? '').trim()}».` };
  return { ...base, unidad };
}

function esUno<T extends string>(lista: readonly T[], v: string | undefined): v is T {
  return v !== undefined && (lista as readonly string[]).includes(v);
}

/* ================================================================== potencia */

const W_POR: Readonly<Record<UnidadPotencia, number>> = { W: 1, kW: 1000, HP: W_POR_HP, CV: W_POR_CV };

/** Convierte una potencia a las cuatro unidades. */
export function convertirPotencia(valor: number, de: UnidadPotencia): Record<UnidadPotencia, number> {
  const w = valor * W_POR[de];
  return { W: w, kW: w / 1000, HP: w / W_POR_HP, CV: w / W_POR_CV };
}

/* ================================================================== temperatura */

/** Convierte una temperatura a °C, °F y K. */
export function convertirTemperatura(valor: number, de: UnidadTemperatura): Record<UnidadTemperatura, number> {
  const c = de === 'C' ? valor : de === 'F' ? ((valor - 32) * 5) / 9 : valor + CERO_ABSOLUTO_C;
  return { C: c, F: (c * 9) / 5 + 32, K: c - CERO_ABSOLUTO_C };
}

/* ================================================================== longitud */

const M_POR: Readonly<Record<UnidadLongitud, number>> = { m: 1, ft: M_POR_PIE, mm: 0.001, in: MM_POR_PULGADA / 1000 };

/** Convierte una longitud a m, ft, mm y pulgadas. */
export function convertirLongitud(valor: number, de: UnidadLongitud): Record<UnidadLongitud, number> {
  const m = valor * M_POR[de];
  return { m, ft: m / M_POR_PIE, mm: m * 1000, in: (m * 1000) / MM_POR_PULGADA };
}

/* ================================================================== velocidad del motor */

/** Velocidad sincrónica en rpm: n_s = 120·f/P (P = número de polos, no pares). */
export function velocidadSincronica(f: number, polos: number): number {
  return (120 * f) / polos;
}

/** Deslizamiento como fracción: s = (n_s − n)/n_s. */
export function deslizamiento(ns: number, n: number): number {
  return (ns - n) / ns;
}

/**
 * Número de polos que corresponde a una velocidad de placa: el mayor P par cuya velocidad
 * sincrónica no es menor que n (1750 rpm a 60 Hz → 4). Null si n ≤ 0 o si n supera la velocidad
 * sincrónica de 2 polos.
 */
export function polosDesdeVelocidad(f: number, n: number): number | null {
  if (!(f > 0) || !(n > 0)) return null;
  const P = 2 * Math.floor((120 * f) / n / 2 + 1e-9);
  return P >= 2 ? P : null;
}

/* ================================================================== calibres */

/** «12» → «12 AWG»; «4/0» → «4/0 AWG»; «250» → «250 kcmil». */
export function etiquetaCalibre(calibre: string): string {
  return `${calibre}${NBSP}${esKcmil(calibre) ? 'kcmil' : 'AWG'}`;
}

/** Los calibres de la tabla desde 250 están en kcmil; los menores y los x/0, en AWG. */
export function esKcmil(calibre: string): boolean {
  return /^\d+$/.test(calibre) && Number(calibre) >= 100;
}

/** Número AWG para la fórmula: «12» → 12; «1/0» → 0; «2/0» → −1; «4/0» → −3. Null en kcmil. */
export function numeroAwg(calibre: string): number | null {
  const t = calibre.trim();
  const x0 = /^([1-4])\/0$/.exec(t);
  if (x0) return 1 - Number(x0[1]);
  if (/^\d+$/.test(t) && Number(t) < 100) return Number(t);
  return null;
}

/** Diámetro del alambre sólido AWG n (ASTM B258): d = 0,127 mm · 92^((36 − n)/39). */
export function diametroAwgMm(n: number): number {
  return D36_MM * 92 ** ((36 - n) / 39);
}

/** Sección del alambre sólido AWG n, en mm². */
export function areaAwgMm2(n: number): number {
  const d = diametroAwgMm(n);
  return (Math.PI / 4) * d * d;
}

/** Número AWG (fraccionario) que tendría un alambre de sección `mm2`: inversa de la fórmula AWG. */
export function awgDesdeArea(mm2: number): number {
  const d = Math.sqrt((4 * mm2) / Math.PI);
  return 36 - (39 * Math.log(d / D36_MM)) / Math.log(92);
}

function numero(v: string | number | null | undefined, donde: string): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  if (!Number.isFinite(n)) throw new Error(`${donde}: se esperaba un número y hay ${JSON.stringify(v)}.`);
  return n;
}

function texto(v: string | number | null | undefined, donde: string): string {
  if (typeof v === 'string' && v.trim()) return v.trim();
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  throw new Error(`${donde}: falta el texto de la fila.`);
}

/** Reduce la Tabla 8 del Capítulo 9 (cen-cap9-tabla-8.json) a lo que usa el conversor. */
export function calibresDesdeTabla(t: TablaJson): DatosCalibres {
  const calibres = t.filas.map((f, i): Calibre => {
    const donde = `${t.id}, fila ${i + 1}`;
    const calibre = texto(f['calibre'], donde);
    const kcmil = esKcmil(calibre);
    const mm2 = numero(f['area_mm2'], `${donde} (area_mm2)`);
    const cmil = kcmil ? Number(calibre) * 1000 : numero(f['area_cmil'], `${donde} (area_cmil)`);
    return { calibre, etiqueta: etiquetaCalibre(calibre), kcmil, mm2, cmil };
  });
  calibres.sort((a, b) => a.mm2 - b.mm2);
  return { tabla: t.id, seccion: t.seccion, verificado: t.verificado === true, calibres };
}

/**
 * Busca un calibre escrito a mano: «12», «12 AWG», «#12», «4/0», «0000», «250 kcmil», «250 MCM».
 * Devuelve null si no está en la tabla.
 */
export function buscarCalibre(datos: DatosCalibres, escrito: string): Calibre | null {
  let t = escrito.normalize('NFKC').trim().toLowerCase();
  const kc = /kcmil|mcm/.test(t);
  t = t.replace(/kcmil|mcm|awg|calibre|#|n\.?º|no\./g, '').replace(/\s+/g, '');
  if (/^0{1,4}$/.test(t)) t = `${t.length}/0`;
  if (!/^(?:\d+|[1-4]\/0)$/.test(t)) return null;
  if (kc && !esKcmil(t)) return null;
  return datos.calibres.find((c) => c.calibre === t) ?? null;
}

export interface UbicacionSeccion {
  /** Calibre cuya sección coincide (±1 %). */
  exacto?: Calibre;
  /** El mayor calibre con menos sección. */
  inferior?: Calibre;
  /** El menor calibre con más sección (el «inmediato superior»). */
  superior?: Calibre;
}

/** Ubica una sección en mm² entre los calibres de la tabla. */
export function calibreDesdeArea(datos: DatosCalibres, mm2: number): UbicacionSeccion {
  const exacto = datos.calibres.find((c) => Math.abs(c.mm2 - mm2) <= c.mm2 * TOL_SECCION);
  if (exacto) return { exacto };
  const inferior = [...datos.calibres].reverse().find((c) => c.mm2 < mm2);
  const superior = datos.calibres.find((c) => c.mm2 > mm2);
  const r: UbicacionSeccion = {};
  if (inferior) r.inferior = inferior;
  if (superior) r.superior = superior;
  return r;
}

/* ================================================================== tubería */

/** «1 1/4» → 1,25; «3/4» → 0,75; «2» → 2. NaN si no se entiende. */
export function pulgadasComercial(comercial: string): number {
  const t = comercial.trim().replace(/\s+/g, ' ');
  const mixto = /^(\d+) (\d+)\/(\d+)$/.exec(t);
  if (mixto) return Number(mixto[1]) + Number(mixto[2]) / Number(mixto[3]);
  const frac = /^(\d+)\/(\d+)$/.exec(t);
  if (frac) return Number(frac[1]) / Number(frac[2]);
  return /^\d+(?:\.\d+)?$/.test(t) ? Number(t) : NaN;
}

/** Reduce una sección de la Tabla 4 del Capítulo 9 (cen-cap9-tabla-4-*.json) a lo que usa el conversor. */
export function tubosDesdeTabla(t: TablaJson, tipo: TipoTubo): DatosTubo {
  const tubos = t.filas.map((f, i): Tubo => {
    const donde = `${t.id}, fila ${i + 1}`;
    const comercial = texto(f['tamano_comercial'], donde);
    const pulgadas = pulgadasComercial(comercial);
    if (!Number.isFinite(pulgadas)) throw new Error(`${donde}: tamaño comercial «${comercial}» ilegible.`);
    return {
      comercial,
      pulgadas,
      metrico: numero(f['designador_metrico'], `${donde} (designador_metrico)`),
      diametroMm: numero(f['diametro_interno_mm'], `${donde} (diametro_interno_mm)`),
      areaMm2: numero(f['area_total_mm2'], `${donde} (area_total_mm2)`),
    };
  });
  tubos.sort((a, b) => a.pulgadas - b.pulgadas);
  return { tipo, tabla: t.id, seccion: t.seccion, verificado: t.verificado === true, tubos };
}

export type LecturaTubo =
  | { estado: 'vacio' }
  | { estado: 'comercial'; pulgadas: number }
  | { estado: 'metrico'; designador: number }
  | { estado: 'numero'; valor: number }
  | { estado: 'error'; mensaje: string };

const FRACCIONES: Readonly<Record<string, string>> = { '¼': ' 1/4', '½': ' 1/2', '¾': ' 3/4' };

/**
 * Lee un tamaño de tubo: «3/4», «1 1/4», «1-1/4», «1¼», «1,25 pulg», «2"» (tamaño comercial) o
 * «21», «21 mm» (designación métrica). Un número sin unidad queda como `numero`: `buscarTubo` decide.
 */
export function leerTamanoTubo(escrito: string | undefined): LecturaTubo {
  let t = (escrito ?? '').trim();
  if (!t) return { estado: 'vacio' };
  t = t.replace(/[¼½¾]/g, (c) => FRACCIONES[c] ?? c).replace(/[⁄∕]/g, '/');
  let unidad: 'pulg' | 'mm' | undefined;
  const pulg = /\s*(?:pulgadas?|pulg\.?|plg\.?|in|"|″|”|'')\s*$/i;
  const mm = /\s*mm\s*$/i;
  if (pulg.test(t)) {
    unidad = 'pulg';
    t = t.replace(pulg, '');
  } else if (mm.test(t)) {
    unidad = 'mm';
    t = t.replace(mm, '');
  }
  t = t.trim().replace(/^(\d+)\s*-\s*(\d+\/\d+)$/, '$1 $2').replace(/\s+/g, ' ');
  if (/^\d+ \d+\/\d+$|^\d+\/\d+$/.test(t)) {
    if (unidad === 'mm') return { estado: 'error', mensaje: 'Una fracción es un tamaño en pulgadas, no en mm.' };
    const p = pulgadasComercial(t);
    return Number.isFinite(p) && p > 0 ? { estado: 'comercial', pulgadas: p } : { estado: 'error', mensaje: `«${escrito?.trim()}» no es un tamaño válido.` };
  }
  const n = leerNumero(t);
  if (n === null || /[^\d\s.,]/.test(t)) return { estado: 'error', mensaje: `«${escrito?.trim()}» no es un tamaño de tubo.` };
  if (!(n > 0)) return { estado: 'error', mensaje: 'El tamaño debe ser mayor que cero.' };
  if (unidad === 'pulg') return { estado: 'comercial', pulgadas: n };
  if (unidad === 'mm') return { estado: 'metrico', designador: n };
  return { estado: 'numero', valor: n };
}

export type BusquedaTubo = { ok: true; tubo: Tubo; desde: 'comercial' | 'metrico' } | { ok: false; mensaje: string };

/** Busca un tamaño leído con `leerTamanoTubo` en una sección de la Tabla 4. */
export function buscarTubo(datos: DatosTubo, l: LecturaTubo): BusquedaTubo {
  const porPulgadas = (p: number): Tubo | undefined => datos.tubos.find((x) => Math.abs(x.pulgadas - p) < 1e-6);
  const porMetrico = (d: number): Tubo | undefined => datos.tubos.find((x) => x.metrico === d);
  const primero = datos.tubos[0];
  const ultimo = datos.tubos[datos.tubos.length - 1];
  const rango = primero && ultimo
    ? `tamaños comerciales de ${primero.comercial} a ${ultimo.comercial} o designaciones métricas de ${primero.metrico} a ${ultimo.metrico}`
    : 'los tamaños de la tabla';
  const lista = `La tabla de ${CORTO_TUBO[datos.tipo]} tiene ${rango}.`;
  switch (l.estado) {
    case 'comercial': {
      const t = porPulgadas(l.pulgadas);
      return t ? { ok: true, tubo: t, desde: 'comercial' } : { ok: false, mensaje: `No hay tamaño comercial de ${formatearNumero(l.pulgadas)} pulg. ${lista}` };
    }
    case 'metrico': {
      const t = porMetrico(l.designador);
      return t ? { ok: true, tubo: t, desde: 'metrico' } : { ok: false, mensaje: `No hay designación métrica ${formatearNumero(l.designador)}. ${lista}` };
    }
    case 'numero': {
      const m = porMetrico(l.valor);
      if (m) return { ok: true, tubo: m, desde: 'metrico' };
      const p = porPulgadas(l.valor);
      if (p) return { ok: true, tubo: p, desde: 'comercial' };
      return { ok: false, mensaje: `${formatearNumero(l.valor)} no es un tamaño comercial ni una designación métrica. ${lista}` };
    }
    case 'vacio':
      return { ok: false, mensaje: 'Escribe un tamaño.' };
    case 'error':
      return { ok: false, mensaje: l.mensaje };
  }
}

/* ================================================================== resultado */

const REVISION_TXT = 'Valor de tabla en revisión técnica.';

function fallo(estado: 'incompleto' | 'error', resumen: string, errores: Errores = {}, faltan: string[] = []): ResultadoFallo {
  return { estado, resumen, errores, faltan };
}

function cifra(
  titulo: string,
  valor: string,
  opciones: { simbolo?: string; detalle?: string | undefined; principal?: boolean; revision?: boolean } = {},
): Cifra {
  const c: Cifra = { titulo, valor };
  if (opciones.simbolo) c.simbolo = opciones.simbolo;
  if (opciones.detalle) c.detalle = opciones.detalle;
  if (opciones.principal) c.principal = true;
  if (opciones.revision) c.revision = true;
  return c;
}

function paso(titulo: string, lineas: string[], opciones: { nota?: string | undefined; revision?: boolean } = {}): Paso {
  const p: Paso = { titulo, lineas };
  if (opciones.nota) p.nota = opciones.nota;
  if (opciones.revision) p.revision = true;
  return p;
}

function ok(resumen: string, cifrasRes: Cifra[], pasos: Paso[], avisos: string[] = [], resaltar: string[] = []): ResultadoOk {
  return { estado: 'ok', resumen, cifras: cifrasRes, pasos, avisos, resaltar };
}

/* ------------------------------------------------------------------ potencia */

const NOMBRE_POTENCIA: Readonly<Record<UnidadPotencia, string>> = {
  HP: 'Caballos de fuerza',
  CV: 'Caballos de vapor',
  kW: 'Kilovatios',
  W: 'Vatios',
};

function resolverPotencia(c: Campos): Resultado {
  const sel = c['pot-unidad'];
  const l = leerConUnidad(c['pot-valor'], SUF_POTENCIA);
  if (l.estado === 'vacio') return fallo('incompleto', 'Escribe una potencia y elige su unidad.', {}, ['pot-valor']);
  if (l.estado === 'error') return fallo('error', 'Revisa la potencia.', { 'pot-valor': l.mensaje });
  const de: UnidadPotencia = l.unidad ?? (esUno(UNIDADES_POTENCIA, sel) ? sel : 'HP');
  if (l.valor < 0) return fallo('error', 'Revisa la potencia.', { 'pot-valor': 'La potencia no puede ser negativa.' });
  const r = convertirPotencia(l.valor, de);
  const dato = formatearNumero(l.valor);
  const principal: UnidadPotencia = de === 'HP' || de === 'CV' ? 'kW' : 'HP';
  const cifrasRes = UNIDADES_POTENCIA.map((u) =>
    cifra(NOMBRE_POTENCIA[u], cant(u === de ? dato : fmt(r[u]), u), { detalle: u === de ? 'Dato' : undefined, principal: u === principal }),
  );
  const W = fmt(r.W);
  const pasos: Paso[] = [];
  if (de !== 'W') {
    const factor = de === 'kW' ? '1000 W/kW' : `${fmt(W_POR[de])} W/${de}`;
    pasos.push(paso('Pasa a vatios', [`P = ${cant(dato, de)} · ${factor} = ${cant(W, 'W')}`]));
  }
  const otras = UNIDADES_POTENCIA.filter((u) => u !== de && u !== 'W').map((u) =>
    u === 'kW' ? `P = ${cant(W, 'W')} / 1000 = ${cant(fmt(r.kW), 'kW')}` : `P = ${cant(W, 'W')} / ${fmt(W_POR[u])} W/${u} = ${cant(fmt(r[u]), u)}`,
  );
  pasos.push(
    paso('Pasa de vatios a las demás unidades', otras, {
      nota: `El HP (unidad inglesa, ${cant(fmt(W_POR_HP), 'W')}) y el CV (unidad métrica, ${cant(fmt(W_POR_CV), 'W')}) no son lo mismo: 1 HP = ${cant(fmt(W_POR_HP / W_POR_CV), 'CV')}.`,
    }),
  );
  pasos.push(
    paso('Ojo con la placa del motor', ['P_red = P_eje / η'], {
      nota: 'La potencia de placa de un motor es la mecánica en el eje (P_eje). La eléctrica que toma de la red (P_red) es mayor: la de placa dividida entre el rendimiento η.',
    }),
  );
  const resumen = `${cant(dato, de)} = ${UNIDADES_POTENCIA.filter((u) => u !== de).map((u) => cant(fmt(r[u]), u)).join(' = ')}.`;
  const avisos = l.aviso ? [l.aviso] : [];
  return ok(resumen, cifrasRes, pasos, avisos);
}

/* ------------------------------------------------------------------ temperatura */

const NOMBRE_TEMPERATURA: Readonly<Record<UnidadTemperatura, string>> = {
  C: 'Grados Celsius',
  F: 'Grados Fahrenheit',
  K: 'Kelvin',
};

function resolverTemperatura(c: Campos): Resultado {
  const sel = c['tem-unidad'];
  const l = leerConUnidad(c['tem-valor'], SUF_TEMPERATURA);
  if (l.estado === 'vacio') return fallo('incompleto', 'Escribe una temperatura y elige su unidad.', {}, ['tem-valor']);
  if (l.estado === 'error') return fallo('error', 'Revisa la temperatura.', { 'tem-valor': l.mensaje });
  const de: UnidadTemperatura = l.unidad ?? (esUno(UNIDADES_TEMPERATURA, sel) ? sel : 'C');
  const r = convertirTemperatura(l.valor, de);
  if (r.K < -1e-9) {
    return fallo('error', 'Revisa la temperatura.', { 'tem-valor': `Está por debajo del cero absoluto (${cant('−273,15', '°C')}, ${cant('−459,67', '°F')} o ${cant('0', 'K')}).` });
  }
  const t = (u: UnidadTemperatura): string => cant(u === de ? formatearNumero(l.valor) : fmtDec(r[u], 2), SIMBOLO_TEMPERATURA[u]);
  const cifrasRes = UNIDADES_TEMPERATURA.map((u) =>
    cifra(NOMBRE_TEMPERATURA[u], t(u), { detalle: u === de ? 'Dato' : undefined, principal: u !== de && (de === 'K' ? u === 'C' : u !== 'K') }),
  );
  const lineas: string[] = [];
  if (de === 'C') {
    lineas.push(`°F = ${t('C')} · 9/5 + 32 = ${t('F')}`, `K = ${t('C')} + 273,15 = ${t('K')}`);
  } else if (de === 'F') {
    lineas.push(`°C = (${t('F')} − 32) · 5/9 = ${t('C')}`, `K = ${t('C')} + 273,15 = ${t('K')}`);
  } else {
    lineas.push(`°C = ${t('K')} − 273,15 = ${t('C')}`, `°F = ${t('C')} · 9/5 + 32 = ${t('F')}`);
  }
  const deltaC = de === 'F' ? (l.valor * 5) / 9 : l.valor;
  const deltaF = de === 'F' ? l.valor : l.valor * 1.8;
  const pasos = [
    paso('Aplica las fórmulas', lineas),
    paso('Si el dato es una diferencia', [
      de === 'F'
        ? `ΔT = ${cant(formatearNumero(l.valor), '°F')} / 1,8 = ${cant(fmtDec(deltaC, 2), '°C')}`
        : `ΔT = ${cant(formatearNumero(l.valor), de === 'K' ? 'K' : '°C')} · 1,8 = ${cant(fmtDec(deltaF, 2), '°F')}`,
    ], {
      nota: 'Un calentamiento o una diferencia de temperatura no lleva el «+ 32»: 1 °C de diferencia = 1 K = 1,8 °F.',
    }),
  ];
  const resumen = `${t(de)} = ${UNIDADES_TEMPERATURA.filter((u) => u !== de).map(t).join(' = ')}.`;
  return ok(resumen, cifrasRes, pasos, l.aviso ? [l.aviso] : []);
}

/* ------------------------------------------------------------------ longitud */

const NOMBRE_LONGITUD: Readonly<Record<UnidadLongitud, string>> = {
  m: 'Metros',
  ft: 'Pies',
  mm: 'Milímetros',
  in: 'Pulgadas',
};

function resolverLongitud(c: Campos): Resultado {
  const sel = c['lon-unidad'];
  const l = leerConUnidad(c['lon-valor'], SUF_LONGITUD);
  if (l.estado === 'vacio') return fallo('incompleto', 'Escribe una longitud y elige su unidad.', {}, ['lon-valor']);
  if (l.estado === 'error') return fallo('error', 'Revisa la longitud.', { 'lon-valor': l.mensaje });
  const de: UnidadLongitud = l.unidad ?? (esUno(UNIDADES_LONGITUD, sel) ? sel : 'm');
  if (l.valor < 0) return fallo('error', 'Revisa la longitud.', { 'lon-valor': 'La longitud no puede ser negativa.' });
  const r = convertirLongitud(l.valor, de);
  const t = (u: UnidadLongitud): string => cant(u === de ? formatearNumero(l.valor) : fmt(r[u]), SIMBOLO_LONGITUD[u]);
  const principal: UnidadLongitud = de === 'm' ? 'ft' : de === 'ft' ? 'm' : de === 'in' ? 'mm' : 'in';
  const cifrasRes = UNIDADES_LONGITUD.map((u) =>
    cifra(NOMBRE_LONGITUD[u], t(u), { detalle: u === de ? 'Dato' : undefined, principal: u === principal }),
  );
  const pasos: Paso[] = [];
  if (de !== 'm') {
    const f = de === 'ft' ? `${fmt(M_POR_PIE)} m/ft` : de === 'mm' ? '0,001 m/mm' : '0,0254 m/pulg';
    pasos.push(paso('Pasa a metros', [`L = ${t(de)} · ${f} = ${cant(fmt(r.m), 'm')}`]));
  }
  const m = cant(fmt(r.m), 'm');
  const lineas = UNIDADES_LONGITUD.filter((u) => u !== de && u !== 'm').map((u) =>
    u === 'ft' ? `L = ${m} / ${fmt(M_POR_PIE)} m/ft = ${t('ft')}` : u === 'mm' ? `L = ${m} · 1000 mm/m = ${t('mm')}` : `L = ${m} / 0,0254 m/pulg = ${t('in')}`,
  );
  pasos.push(paso('Pasa de metros a las demás unidades', lineas, { nota: '1 ft = 0,3048 m y 1 pulg = 25,4 mm son equivalencias exactas por definición; 1 ft = 12 pulg.' }));
  const resumen = `${t(de)} = ${UNIDADES_LONGITUD.filter((u) => u !== de).map(t).join(' = ')}.`;
  return ok(resumen, cifrasRes, pasos, l.aviso ? [l.aviso] : []);
}

/* ------------------------------------------------------------------ velocidad */

function resolverVelocidad(c: Campos): Resultado {
  const errores: Errores = {};
  const avisos: string[] = [];
  const lf = leerConUnidad(c['vel-f'], SUF_FRECUENCIA);
  const ln = leerConUnidad(c['vel-n'], SUF_RPM);
  const polosTxt = (c['vel-polos'] ?? '').trim();
  let f: number | undefined;
  let n: number | undefined;
  let P: number | undefined;
  if (lf.estado === 'error') errores['vel-f'] = lf.mensaje;
  else if (lf.estado === 'ok') {
    if (!(lf.valor > 0)) errores['vel-f'] = 'La frecuencia debe ser mayor que cero.';
    else f = lf.valor;
    if (lf.aviso) avisos.push(lf.aviso);
  }
  if (ln.estado === 'error') errores['vel-n'] = ln.mensaje;
  else if (ln.estado === 'ok') {
    if (ln.valor < 0) errores['vel-n'] = 'La velocidad no puede ser negativa.';
    else n = ln.valor;
    if (ln.aviso) avisos.push(ln.aviso);
  }
  if (polosTxt) {
    const p = leerNumero(polosTxt);
    if (p === null || !Number.isInteger(p) || p < 2 || p % 2 !== 0) errores['vel-polos'] = 'El número de polos es par: 2, 4, 6, 8…';
    else P = p;
  }
  if (Object.keys(errores).length) return fallo('error', 'Revisa los datos del motor.', errores);
  if (f === undefined) return fallo('incompleto', 'Escribe la frecuencia de la red (60 Hz en Venezuela).', {}, ['vel-f']);
  if (P === undefined && n === undefined) {
    return fallo('incompleto', 'Elige el número de polos o escribe la velocidad de placa n.', {}, ['vel-polos', 'vel-n']);
  }

  const pasos: Paso[] = [];
  let deducido = false;
  if (P === undefined && n !== undefined) {
    const Pd = polosDesdeVelocidad(f, n);
    if (Pd === null) {
      const max = velocidadSincronica(f, 2);
      return fallo('error', 'Revisa la velocidad.', {
        'vel-n': n === 0
          ? 'Con el motor parado no se puede deducir el número de polos: elígelo en la lista.'
          : `Supera la velocidad sincrónica de un motor de 2 polos a ${cant(formatearNumero(f), 'Hz')} (${cant(fmt(max, 6), 'rpm')}).`,
      });
    }
    P = Pd;
    deducido = true;
    pasos.push(
      paso('Deduce el número de polos', [`120 · f / n = 120 · ${cant(formatearNumero(f), 'Hz')} / ${cant(formatearNumero(n), 'rpm')} = ${fmt((120 * f) / n)}`, `P = ${P} (el número par que no supera ese valor)`], {
        nota: 'Un motor de inducción gira un poco por debajo de su velocidad sincrónica: se toma el número par de polos cuya velocidad sincrónica queda justo por encima de la de placa.',
      }),
    );
  }
  if (P === undefined) return fallo('incompleto', 'Elige el número de polos.', {}, ['vel-polos']);

  const ns = velocidadSincronica(f, P);
  const fTxt = cant(formatearNumero(f), 'Hz');
  const nsTxt = cant(fmt(ns, 5), 'rpm');
  pasos.push(
    paso('Calcula la velocidad sincrónica', [`n_s = 120 · f / P = 120 · ${fTxt} / ${P} = ${nsTxt}`], {
      nota: `Forma IEC: n_s = 60 · f / p, con p = pares de polos (aquí p = ${P / 2}).`,
    }),
  );
  const cifrasRes: Cifra[] = [
    cifra('Velocidad sincrónica', nsTxt, { simbolo: 'n_s', principal: true, detalle: `${P} polos a ${fTxt}` }),
    cifra('Número de polos', String(P), {
      simbolo: 'P', detalle: `${deducido ? 'Deducido de n' : 'Dato'}; ${P / 2} ${P / 2 === 1 ? 'par' : 'pares'} de polos` }),
  ];
  let resumen = `Con ${P} polos a ${fTxt}, la velocidad sincrónica es ${nsTxt}.`;

  if (n !== undefined) {
    const s = deslizamiento(ns, n);
    const nTxt = cant(formatearNumero(n), 'rpm');
    const dif = ns - n;
    const fr = s * f;
    pasos.push(
      paso('Calcula el deslizamiento', [
        `s = (n_s − n) / n_s = (${nsTxt} − ${nTxt}) / ${nsTxt}`,
        `s = ${fmt(s)} = ${pct(s)}`,
      ]),
      paso('Frecuencia de las corrientes del rotor', [`f_r = s · f = ${fmt(s)} · ${fTxt} = ${cant(fmt(fr, 3), 'Hz')}`], {
        nota: 'Al arrancar (n = 0), s = 100 % y el rotor ve la frecuencia completa de la red; en marcha, solo unos pocos hercios.',
      }),
    );
    cifrasRes.splice(1, 0, cifra('Deslizamiento', pct(s), { simbolo: 's', principal: true, detalle: `${fmt(s)} en fracción` }));
    cifrasRes.push(
      cifra('Diferencia', cant(fmt(dif, 4), 'rpm'), { simbolo: 'n_s − n', detalle: `Velocidad de placa: ${nTxt}` }),
      cifra('Frecuencia del rotor', cant(fmt(fr, 3), 'Hz'), { simbolo: 'f_r' }),
    );
    resumen = `Con ${P} polos a ${fTxt}, la velocidad sincrónica es ${nsTxt}; a ${nTxt} el deslizamiento es ${pct(s)}.`;
    if (s < 0) avisos.push('La velocidad es mayor que la sincrónica: el deslizamiento sale negativo. Revisa el número de polos; un motor de inducción solo pasa de la sincrónica cuando la carga lo arrastra y trabaja como generador.');
    else if (s === 1) avisos.push('Con n = 0 el rotor está detenido: es el instante del arranque o un rotor bloqueado.');
    else if (s > 0.1) avisos.push('Un deslizamiento mayor que 10 % es raro en un motor de inducción a plena carga: revisa el número de polos y la lectura del tacómetro.');
  } else {
    resumen += ' Escribe la velocidad de placa n para obtener el deslizamiento.';
  }
  if (f !== 60) avisos.push('La red de Venezuela es de 60 Hz. Otra frecuencia (placa de 50 Hz o motor con variador) cambia la velocidad sincrónica en la misma proporción.');
  return ok(resumen, cifrasRes, pasos, avisos);
}

/* ------------------------------------------------------------------ calibre */

function referenciaTabla(datos: { seccion: string }): string {
  return `CEN, ${datos.seccion}`;
}

function resolverCalibre(c: Campos, d: DatosCalibres): Resultado {
  const rev = !d.verificado;
  const sentido = c['cal-sentido'] === 'mm2' ? 'mm2' : 'awg';
  const ref = referenciaTabla(d);
  const cmilMm2 = cant(fmt(MM2_POR_CMIL), 'mm²/cmil');

  if (sentido === 'awg') {
    const sel = (c['cal-calibre'] ?? '').trim();
    if (!sel) return fallo('incompleto', 'Elige un calibre.', {}, ['cal-calibre']);
    const cal = buscarCalibre(d, sel);
    if (!cal) return fallo('error', 'Revisa el calibre.', { 'cal-calibre': 'Elige un calibre de la lista.' });
    const mm2 = cant(formatearNumero(cal.mm2), 'mm²');
    const cmil = cant(formatearNumero(cal.cmil), 'cmil');
    const cifrasRes: Cifra[] = [
      cifra('Sección', mm2, { principal: true, revision: rev, detalle: `${cal.etiqueta}, según ${ref}` }),
      cifra('Circular mils', cmil, cal.kcmil ? { detalle: `${cal.calibre} kcmil · 1000 (definición)` } : { revision: rev, detalle: `${cal.etiqueta}, según la misma tabla` }),
    ];
    const pasos: Paso[] = [
      paso('Busca el calibre en la tabla', [`${ref}: ${cal.etiqueta} → ${mm2}${cal.kcmil ? '' : ` y ${cmil}`}`], {
        revision: rev,
        nota: 'La tabla da la sección nominal del conductor; vale igual para el sólido y para el cableado.',
      }),
    ];
    const nAwg = numeroAwg(cal.calibre);
    if (nAwg !== null) {
      const dmm = diametroAwgMm(nAwg);
      const a = areaAwgMm2(nAwg);
      cifrasRes.push(cifra('Diámetro sólido equivalente', cant(fmt(dmm), 'mm'), { detalle: 'Por la fórmula AWG; un cableado mide un poco más' }));
      const nTxt = nAwg < 0 ? `−${-nAwg}` : String(nAwg);
      pasos.push(
        paso('Comprueba con la fórmula AWG', [
          `d = 0,127 mm · 92^((36 − N) / 39), con N = ${nTxt}`,
          `d = 0,127 mm · 92^(${fmt((36 - nAwg) / 39)}) = ${cant(fmt(dmm), 'mm')}`,
          `A = π/4 · d² = π/4 · (${cant(fmt(dmm), 'mm')})² = ${cant(fmt(a), 'mm²')}`,
        ], {
          nota: nAwg <= 0
            ? 'En los calibres «ceros» N vale 0 para el 1/0, −1 para el 2/0, −2 para el 3/0 y −3 para el 4/0.'
            : 'Fórmula de la norma ASTM B258 para el alambre sólido: cada 6 números AWG el diámetro se reduce a la mitad.',
        }),
        paso('Comprueba con los circular mils', [`A = ${cmil} · ${cmilMm2} = ${cant(fmt(cal.cmil * MM2_POR_CMIL), 'mm²')}`], {
          nota: '1 cmil es el área de un círculo de 1 milésima de pulgada de diámetro: π/4 · (0,0254 mm)².',
        }),
      );
    } else {
      pasos.push(
        paso('Comprueba con la definición del kcmil', [
          `1 cmil = π/4 · (0,0254 mm)² = ${cant(fmt(MM2_POR_CMIL), 'mm²')}`,
          `A = ${cmil} · ${cmilMm2} = ${cant(fmt(cal.cmil * MM2_POR_CMIL, 4), 'mm²')}`,
        ], { nota: 'Desde el 250 los calibres se nombran por su área en miles de circular mils (kcmil; antes, MCM).' }),
      );
    }
    const resumen = `${cal.etiqueta} = ${mm2}${cal.kcmil ? '' : ` (${cmil})`}, según ${ref}.${rev ? ` ${REVISION_TXT}` : ''}`;
    return ok(resumen, cifrasRes, pasos, [], [cal.calibre]);
  }

  // mm² → calibre
  const l = leerConUnidad(c['cal-mm2'], SUF_MM2);
  if (l.estado === 'vacio') return fallo('incompleto', 'Escribe la sección en mm².', {}, ['cal-mm2']);
  if (l.estado === 'error') return fallo('error', 'Revisa la sección.', { 'cal-mm2': l.mensaje });
  if (!(l.valor > 0)) return fallo('error', 'Revisa la sección.', { 'cal-mm2': 'La sección debe ser mayor que cero.' });
  const A = l.valor;
  const ATxt = cant(formatearNumero(A), 'mm²');
  const cmilA = A / MM2_POR_CMIL;
  const u = calibreDesdeArea(d, A);
  const avisos: string[] = l.aviso ? [l.aviso] : [];
  const cifrasRes: Cifra[] = [];
  const resaltar: string[] = [];
  const secc = (x: Calibre): string => cant(formatearNumero(x.mm2), 'mm²');
  const pasos: Paso[] = [
    paso('Pasa la sección a circular mils', [`${ATxt} / ${cmilMm2} = ${cant(fmt(cmilA), 'cmil')} = ${cant(fmt(cmilA / 1000), 'kcmil')}`]),
  ];
  let resumen: string;
  if (u.exacto) {
    const x = u.exacto;
    cifrasRes.push(cifra('Calibre', x.etiqueta, { principal: true, revision: rev, detalle: `${secc(x)} en ${ref}` }));
    pasos.push(paso('Busca la sección en la tabla', [`${ref}: ${x.etiqueta} = ${secc(x)} ≈ ${ATxt}`], { revision: rev, nota: 'Coincide con la tabla (diferencia menor que 1 %).' }));
    resaltar.push(x.calibre);
    resumen = `${ATxt} corresponde a ${x.etiqueta} (${secc(x)} en la tabla).`;
  } else {
    if (u.superior) {
      const x = u.superior;
      cifrasRes.push(cifra('Inmediato superior', x.etiqueta, { principal: true, revision: rev, detalle: `${secc(x)} (${conSigno(x.mm2 / A - 1)})` }));
      resaltar.push(x.calibre);
    }
    if (u.inferior) {
      const x = u.inferior;
      cifrasRes.push(cifra('Inmediato inferior', x.etiqueta, { revision: rev, detalle: `${secc(x)} (${conSigno(x.mm2 / A - 1)})` }));
      resaltar.push(x.calibre);
    }
    const lineas: string[] = [];
    if (u.inferior && u.superior) lineas.push(`${ref}: ${u.inferior.etiqueta} = ${secc(u.inferior)} < ${ATxt} < ${u.superior.etiqueta} = ${secc(u.superior)}`);
    else if (u.superior) lineas.push(`${ref}: ${ATxt} < ${u.superior.etiqueta} = ${secc(u.superior)}, el calibre más fino de la tabla`);
    else if (u.inferior) lineas.push(`${ref}: ${ATxt} > ${u.inferior.etiqueta} = ${secc(u.inferior)}, el calibre más grueso de la tabla`);
    pasos.push(paso('Ubica la sección en la tabla', lineas, { revision: rev, nota: 'Ningún calibre tiene exactamente esa sección. Para reemplazar un conductor se toma el inmediato superior.' }));
    const nF = awgDesdeArea(A);
    if (u.inferior && u.superior && !u.inferior.kcmil && !u.superior.kcmil && nF >= 1) {
      const dA = Math.sqrt((4 * A) / Math.PI);
      pasos.push(
        paso('Calibre AWG por la fórmula', [
          `d = √(4 · A / π) = √(4 · ${ATxt} / π) = ${cant(fmt(dA), 'mm')}`,
          `N = 36 − 39 · log_92(d / 0,127 mm) = ${fmtDec(nF, 1)}`,
        ], { nota: `No es un calibre comercial: por eso la sección queda entre ${u.inferior.etiqueta} y ${u.superior.etiqueta}.` }),
      );
    }
    if (!u.superior) avisos.push(`Pasa del calibre más grueso de la tabla (${d.calibres[d.calibres.length - 1]?.etiqueta ?? ''}). Equivale a ${cant(fmt(cmilA / 1000), 'kcmil')}; en la práctica se usan conductores en paralelo.`);
    if (!u.inferior) avisos.push(`Es menor que el calibre más fino de la tabla (${d.calibres[0]?.etiqueta ?? ''}).`);
    resumen = u.superior && u.inferior
      ? `${ATxt} queda entre ${u.inferior.etiqueta} (${secc(u.inferior)}) y ${u.superior.etiqueta} (${secc(u.superior)}); el inmediato superior es ${u.superior.etiqueta}.`
      : u.superior
        ? `${ATxt} es menor que ${u.superior.etiqueta} (${secc(u.superior)}), el calibre más fino de la tabla.`
        : `${ATxt} pasa del calibre más grueso de la tabla; equivale a ${cant(fmt(cmilA / 1000), 'kcmil')}.`;
  }
  cifrasRes.push(cifra('En circular mils', cant(fmt(cmilA), 'cmil'), { detalle: `= ${cant(fmt(cmilA / 1000), 'kcmil')}, por definición` }));
  avisos.push('La sección no basta para elegir un conductor: su corriente admisible depende del aislamiento, la temperatura y la canalización (CEN, Tabla 310.16).');
  if (rev) resumen += ` ${REVISION_TXT}`;
  return ok(resumen, cifrasRes, pasos, avisos, resaltar);
}

/* ------------------------------------------------------------------ tubería */

function resolverTuberia(c: Campos, datos: Record<TipoTubo, DatosTubo>): Resultado {
  const sel = c['tub-tipo'];
  const tipo: TipoTubo = esUno(TIPOS_TUBO, sel) ? sel : 'emt';
  const d = datos[tipo];
  const rev = !d.verificado;
  const l = leerTamanoTubo(c['tub-tamano']);
  if (l.estado === 'vacio') return fallo('incompleto', 'Escribe un tamaño comercial (3/4) o una designación métrica (21).', {}, ['tub-tamano']);
  const b = buscarTubo(d, l);
  if (!b.ok) return fallo('error', 'Revisa el tamaño del tubo.', { 'tub-tamano': b.mensaje });
  const { tubo: t, desde } = b;
  const ref = referenciaTabla(d);
  const com = t.comercial.replace(/ /g, NBSP);
  const diam = cant(formatearNumero(t.diametroMm), 'mm');
  const area = cant(formatearNumero(t.areaMm2), 'mm²');
  const nominal = t.pulgadas * MM_POR_PULGADA;
  const cifrasRes: Cifra[] = [
    cifra('Tamaño comercial', com, { principal: desde === 'metrico', revision: rev && desde === 'metrico', detalle: desde === 'comercial' ? 'Dato, en pulgadas nominales' : 'En pulgadas nominales' }),
    cifra('Designación métrica', String(t.metrico), { principal: desde === 'comercial', revision: rev && desde === 'comercial', detalle: desde === 'metrico' ? 'Dato' : `Según ${ref}` }),
    cifra('Diámetro interno', diam, { revision: rev, detalle: `${CORTO_TUBO[tipo]} de ${com}` }),
    cifra('Área interna total', area, { revision: rev, detalle: 'Sección libre del tubo (100 %)' }),
  ];
  const pasos: Paso[] = [
    paso('Interpreta el dato', [
      desde === 'comercial'
        ? `Tamaño comercial ${com} = ${cant(formatearNumero(t.pulgadas), 'pulg')} nominales`
        : `Designación métrica ${t.metrico}`,
    ]),
    paso(`Busca la fila en la tabla de ${CORTO_TUBO[tipo]}`, [`${ref}: ${com} ↔ ${t.metrico}; diámetro interno ${diam}; área ${area}`], { revision: rev }),
    paso('Compara con la medida nominal', [
      `${com} pulg · 25,4 mm/pulg = ${cant(fmt(nominal), 'mm')}`,
      `Diámetro interno real del ${CORTO_TUBO[tipo]}: ${diam}`,
    ], {
      nota: 'Ni el tamaño comercial ni la designación métrica son medidas exactas: son nombres. El diámetro interno cambia con el tipo de tubo.',
    }),
    paso('Comprueba el área', [`A = π/4 · d² = π/4 · (${diam})² = ${cant(fmt((Math.PI / 4) * t.diametroMm ** 2, 4), 'mm²')}`], {
      nota: 'La tabla redondea el área al milímetro cuadrado.',
    }),
  ];
  const equivalencia = desde === 'comercial'
    ? `de tamaño comercial ${com} = designación métrica ${t.metrico}`
    : `de designación métrica ${t.metrico} = tamaño comercial ${com}`;
  const resumen = `${CORTO_TUBO[tipo]} ${equivalencia}; diámetro interno ${diam}.${rev ? ` ${REVISION_TXT}` : ''}`;
  return ok(resumen, cifrasRes, pasos, [], [t.comercial]);
}

/* ------------------------------------------------------------------ entrada única */

/**
 * Resuelve un modo con los textos del formulario. Nombres de los campos:
 *  - potencia:    pot-valor, pot-unidad (HP | CV | kW | W)
 *  - calibre:     cal-sentido (awg | mm2), cal-calibre (clave de la Tabla 8), cal-mm2
 *  - temperatura: tem-valor, tem-unidad (C | F | K)
 *  - longitud:    lon-valor, lon-unidad (m | ft | mm | in)
 *  - velocidad:   vel-f, vel-polos (vacío = deducir de n), vel-n
 *  - tuberia:     tub-tipo (emt | rmc | pvc40), tub-tamano
 * Una unidad escrita en el campo de valor («7,5 kW») manda sobre el selector.
 */
export function convertir(modo: Modo, campos: Campos, datos: DatosConversor): Resultado {
  switch (modo) {
    case 'potencia':
      return resolverPotencia(campos);
    case 'calibre':
      return resolverCalibre(campos, datos.calibres);
    case 'temperatura':
      return resolverTemperatura(campos);
    case 'longitud':
      return resolverLongitud(campos);
    case 'velocidad':
      return resolverVelocidad(campos);
    case 'tuberia':
      return resolverTuberia(campos, datos.tubos);
  }
}
