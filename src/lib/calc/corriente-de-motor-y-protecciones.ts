/**
 * C05 «Corriente de motor y protecciones» — lógica pura (Node y navegador).
 *
 * Circuito ramal de UN motor de inducción (jaula de ardilla o rotor devanado), según la Sección 430 del CEN:
 *   1. I_tabla (FLC): Tabla 430.248 (monofásicos) o 430.250 (trifásicos), por potencia (HP) y tensión del motor.
 *      Se usa la tabla y no la placa para conductores, cortocircuito y desconectador (430.6(A)(1)).
 *   2. Conductores: I_mín = 1,25 · I_tabla (430.22) → menor calibre de la Tabla 310.16 cuya ampacidad, en la
 *      columna de 60 °C o 75 °C según 110.14(C), sea ≥ I_mín.
 *   3. Sobrecarga: ≤ 1,25 · I_placa si FS ≥ 1,15 o elevación ≤ 40 °C; ≤ 1,15 · I_placa en los demás (430.32(A)(1)).
 *   4. Cortocircuito y falla a tierra: ≤ % de la Tabla 430.52 · I_tabla; si no es un valor normalizado (240.6(A)),
 *      se permite el inmediato superior (430.52(C)(1), Excepción 1). Disparo instantáneo: ajuste, sin redondeo.
 *   5. Desconectador: corriente nominal ≥ 1,15 · I_tabla (430.110(A)).
 *   6. Conductor de puesta a tierra de equipos: Tabla 250.122 con el dispositivo de cortocircuito (250.122(D)(1));
 *      con disparo instantáneo, con el fusible de elemento dual máximo (250.122(D)(2)); nunca mayor que los
 *      conductores del circuito (250.122(A)).
 *   7. Opcional: corriente de rotor bloqueado con la letra de código (Tabla 430.7(B)).
 *
 * TODOS los valores de tabla vienen de src/data/tablas/*.json, que el componente (o la prueba) importa y pasa
 * por `prepararDatos()`. Este módulo no importa JSON: así el navegador recibe solo los datos compactos.
 * Los factores 1,25 / 1,15 / 1,15 y el límite de 100 A son reglas del texto del CEN (no tablas): van como
 * constantes con nombre, marcadas para revisión en la página de la calculadora.
 */
import { formatearNumero, leerNumero } from '../markdown/numeros.ts';

/* ------------------------------------------------------------------ tablas usadas */

/** Tablas de src/data/tablas que usa la calculadora (deben ir TODAS en el frontmatter `tablas`). */
export const TABLAS_C05 = [
  'cen-430-248',
  'cen-430-250',
  'cen-430-52',
  'cen-240-6-a',
  'cen-310-16',
  'cen-250-122',
  'cen-430-7-b',
] as const;
export type IdTablaC05 = (typeof TABLAS_C05)[number];

/** Subconjunto del esquema de tabla (src/lib/content/schemas.ts → tablaSchema) que hace falta aquí. */
export interface TablaFuente {
  id: string;
  titulo?: string | undefined;
  columnas: readonly { id: string; titulo?: string | undefined; unidad?: string | undefined }[];
  filas: readonly Readonly<Record<string, string | number | null>>[];
  notas?: readonly string[] | undefined;
  verificado: boolean;
}
export type TablasFuente = Readonly<Record<IdTablaC05, TablaFuente>>;

/* ------------------------------------------------------------------ reglas (texto del CEN, no tablas) */

/** 430.22: conductores de un motor ≥ 125 % de la corriente de tabla. */
export const FACTOR_CONDUCTOR = 1.25;
/** 430.32(A)(1): sobrecarga ≤ 125 % de la corriente de placa (FS ≥ 1,15 o elevación ≤ 40 °C). */
export const FACTOR_SOBRECARGA_ALTO = 1.25;
/** 430.32(A)(1): sobrecarga ≤ 115 % de la corriente de placa (demás motores). */
export const FACTOR_SOBRECARGA_BAJO = 1.15;
/** 430.32(A)(1): factor de servicio desde el que se admite el 125 %. */
export const FS_MINIMO_ALTO = 1.15;
/** 430.32(A)(1): elevación de temperatura marcada hasta la que se admite el 125 % (°C). */
export const ELEVACION_MAXIMA_ALTO = 40;
/** 430.110(A): desconectador ≥ 115 % de la corriente de tabla. */
export const FACTOR_DESCONECTADOR = 1.15;
/** 110.14(C)(1): hasta esta corriente (A), terminales sin marca → columna de 60 °C. */
export const LIMITE_60C = 100;
/** 1 HP = 745,7 W (conversión, para mostrar kW al lado). */
export const W_POR_HP = 745.7;

/* ------------------------------------------------------------------ tipos */

export type Fases = 'monofasico' | 'trifasico';
/** Fila de la Tabla 430.52 para motores trifásicos de inducción. */
export type TipoMotor = 'jaula' | 'diseno-b' | 'rotor-devanado';
export type FilaPorcentaje = 'monofasico' | TipoMotor;
export type Dispositivo = 'fusible-sin-retardo' | 'fusible-elemento-dual' | 'interruptor-instantaneo' | 'interruptor-tiempo-inverso';
export type Material = 'cobre' | 'aluminio';
/** «sin-marca»: 60 °C hasta 100 A y 75 °C por encima (110.14(C)); «75»: terminales marcados para 75 °C. */
export type Terminales = 'sin-marca' | '75';
export type Campo = 'hp' | 'tension' | 'fla' | 'fs' | 'elevacion' | 'letra';

export const DISPOSITIVOS: readonly Dispositivo[] = [
  'fusible-elemento-dual',
  'fusible-sin-retardo',
  'interruptor-tiempo-inverso',
  'interruptor-instantaneo',
];
export const TIPOS_MOTOR: readonly TipoMotor[] = ['jaula', 'diseno-b', 'rotor-devanado'];
/** Columnas de tensión que ofrece la calculadora (tensiones nominales del motor). */
export const TENSIONES_C05: readonly number[] = [115, 200, 208, 230, 460, 575];

export interface TablaFLC {
  /** Tensiones nominales del motor (V), en el orden de las columnas. */
  tensiones: number[];
  filas: { hp: string; I: (number | null)[] }[];
}

/** Datos compactos (lo único que viaja al navegador). */
export interface DatosC05 {
  flc: Record<Fases, TablaFLC>;
  /** % de la corriente de tabla (Tabla 430.52). */
  porcentajes: Record<FilaPorcentaje, Record<Dispositivo, number>>;
  /** Valores normalizados de 240.6(A) (filas de la tabla). */
  normalizados: number[];
  /** Valores normalizados adicionales SOLO para fusibles (leídos de la nota de la tabla 240.6(A)). */
  soloFusibles: number[];
  /** Tabla 310.16, en orden de calibre creciente. */
  ampacidad: { calibre: string; cu60: number | null; cu75: number | null; al60: number | null; al75: number | null }[];
  /** Tabla 250.122. */
  tierra: { amperios: number; cobre: string; aluminio: string }[];
  /** Tabla 430.7(B). */
  letras: { letra: string; min: number; max: number | null }[];
  /** Ids de las tablas usadas con verificado:false. */
  sinVerificar: string[];
}

export interface EntradaC05 {
  fases: Fases;
  /** Fila de potencia tal como está en la tabla: «10», «1 1/2», «1/3». */
  hp: string;
  /** Tensión nominal del motor (columna de la tabla), en V. */
  tension: number;
  /** Corriente de placa (A). Sin ella no se calcula la sobrecarga. */
  fla?: number | undefined;
  /** Factor de servicio de la placa. */
  fs?: number | undefined;
  /** Elevación de temperatura marcada en la placa (°C). */
  elevacion?: number | undefined;
  dispositivo: Dispositivo;
  /** Solo trifásicos (defecto: jaula). */
  tipoMotor?: TipoMotor | undefined;
  /** Defecto: cobre. */
  material?: Material | undefined;
  /** Defecto: sin-marca. */
  terminales?: Terminales | undefined;
  /** Letra de código de rotor bloqueado (opcional). */
  letra?: string | undefined;
}

export interface PasoCalculo {
  titulo: string;
  /** HTML corto y seguro (solo <sub>, <strong>, <i>): lo genera esta biblioteca, nunca la persona. */
  html: string;
  nota?: string | undefined;
}

export interface Conductor {
  /** Ampacidad mínima = 1,25 · I_tabla (A). */
  Imin: number;
  temperatura: 60 | 75;
  material: Material;
  /** undefined si ningún calibre de la tabla alcanza. */
  calibre?: string | undefined;
  ampacidad?: number | undefined;
}

export interface Sobrecarga {
  factor: number;
  /** Por qué ese factor. */
  motivo: string;
  /** Ajuste o valor nominal máximo (A). */
  max: number;
}

export interface Cortocircuito {
  dispositivo: Dispositivo;
  fila: FilaPorcentaje;
  porcentaje: number;
  /** I_tabla · % (A). */
  calculado: number;
  /** Disparo instantáneo: el resultado es un AJUSTE máximo, sin redondeo. */
  esAjuste: boolean;
  /** Valor normalizado permitido (A); undefined en disparo instantáneo o fuera de la tabla. */
  normalizado?: number | undefined;
}

export interface Tierra {
  /** Corriente del dispositivo que fija el conductor (A). */
  base: number;
  /** Fila de la Tabla 250.122 usada («hasta … A»). */
  fila: number;
  calibreTabla: string;
  /** Calibre final (limitado al de los conductores del circuito). */
  calibre: string;
  limitado: boolean;
  /** true si la base es el fusible de elemento dual máximo (250.122(D)(2)). */
  porFusibleDual: boolean;
}

export interface RotorBloqueado {
  letra: string;
  kvaMin: number;
  kvaMax: number | null;
  Imin: number;
  Imax: number | null;
}

export interface ResultadoC05 {
  ok: true;
  fases: Fases;
  hp: string;
  hpNum: number;
  kW: number;
  tension: number;
  /** Corriente de tabla (A). */
  flc: number;
  fla?: number | undefined;
  conductor: Conductor;
  sobrecarga?: Sobrecarga | undefined;
  cortocircuito: Cortocircuito;
  /** Corriente nominal mínima del desconectador (A). */
  desconectador: number;
  tierra?: Tierra | undefined;
  rotorBloqueado?: RotorBloqueado | undefined;
  pasos: PasoCalculo[];
  avisos: string[];
}

export interface FalloC05 {
  ok: false;
  errores: Partial<Record<Campo, string>>;
}

/* ------------------------------------------------------------------ utilidades */

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Quita el ruido de coma flotante antes de comparar (14 · 1,75 = 24,5 exacto). */
const limpio = (x: number): number => Math.round(x * 1e9) / 1e9;

/** «10» → 10; «1 1/2» → 1,5; «1/6» → 0,1667. NaN si no se entiende. */
export function hpANumero(hp: string): number {
  const m = /^\s*(?:(\d+(?:\.\d+)?)\s+)?(\d+)\s*\/\s*(\d+)\s*$/.exec(hp);
  if (m) return (m[1] ? Number(m[1]) : 0) + Number(m[2]) / Number(m[3]);
  const n = Number(hp.trim());
  return Number.isFinite(n) && hp.trim() !== '' ? n : Number.NaN;
}

/** Corriente con 0,1 A: 17.5 → «17,5»; 16 → «16». Sin unidad. */
export function fmtI(x: number): string {
  return formatearNumero(Math.round(x * 10) / 10);
}

/** Valor intermedio con hasta 4 decimales significativos: 16.875 → «16,875». */
export function fmtExacto(x: number): string {
  return formatearNumero(Number(x.toPrecision(6)));
}

/**
 * Límite redondeado hacia el lado seguro, a 0,01 A: un máximo hacia abajo (16,875 → «16,87») y un mínimo
 * hacia arriba (19,205 → «19,21»). Así el valor mostrado nunca pasa el límite del CEN.
 */
export function fmtCota(x: number, tipo: 'max' | 'min'): string {
  const c = limpio(x) * 100;
  return formatearNumero((tipo === 'max' ? Math.floor(limpio(c)) : Math.ceil(limpio(c))) / 100);
}

/** Potencia en kW con 3 cifras significativas: 7.457 → «7,46». */
export function fmtKW(x: number): string {
  return formatearNumero(Number(x.toPrecision(3)));
}

/** Factor como «1,25». */
const fmtF = (x: number): string => formatearNumero(x);

/** Texto del campo → número, undefined (vacío) o null (no es un número). */
export function leerCampo(texto: string | null | undefined): number | undefined | null {
  if (texto === null || texto === undefined || texto.trim() === '') return undefined;
  return leerNumero(texto);
}

/** Orden de calibres: 14 AWG < … < 1 AWG < 1/0 < … < 4/0 < 250 kcmil < … */
export function rangoCalibre(calibre: string): number {
  const s = calibre.trim().toLowerCase();
  const aught = /^(\d)\/0/.exec(s);
  if (aught) return Number(aught[1]) - 1; // 1/0 → 0 … 4/0 → 3
  const n = Number.parseFloat(s);
  if (!Number.isFinite(n)) return Number.NaN;
  if (/kcmil/.test(s) || (!/awg/.test(s) && n >= 250)) return n; // kcmil: 250 en adelante
  return -n; // AWG: 14 → -14 … 1 → -1
}

/** «10» → «10 AWG»; «1/0» → «1/0 AWG»; «250» → «250 kcmil» (la Tabla 250.122 da solo el número). */
export function calibreConUnidad(s: string): string {
  const t = s.trim();
  if (/awg|kcmil/i.test(t)) return t;
  if (/^\d\/0$/.test(t)) return `${t} AWG`;
  const n = Number(t);
  return n >= 250 ? `${t} kcmil` : `${t} AWG`;
}

/** Menor valor de `lista` (ordenada o no) que sea ≥ valor. */
export function siguienteNormalizado(valor: number, lista: readonly number[]): number | undefined {
  const v = limpio(valor);
  let mejor: number | undefined;
  for (const s of lista) if (s >= v && (mejor === undefined || s < mejor)) mejor = s;
  return mejor;
}

export const NOMBRE_DISPOSITIVO: Readonly<Record<Dispositivo, string>> = {
  'fusible-sin-retardo': 'fusible sin retardo',
  'fusible-elemento-dual': 'fusible de elemento dual',
  'interruptor-instantaneo': 'interruptor automático de disparo instantáneo',
  'interruptor-tiempo-inverso': 'interruptor automático de tiempo inverso',
};

export const NOMBRE_FILA: Readonly<Record<FilaPorcentaje, string>> = {
  monofasico: 'motor monofásico',
  jaula: 'jaula de ardilla (no Diseño B de alta eficiencia)',
  'diseno-b': 'Diseño B de alta eficiencia',
  'rotor-devanado': 'rotor devanado',
};

export const NOMBRE_TABLA_FLC: Readonly<Record<Fases, string>> = {
  monofasico: 'Tabla 430.248',
  trifasico: 'Tabla 430.250',
};

/** Red habitual de cada tensión nominal de motor (ayuda para elegir la columna). */
const RED_DE_TENSION: Readonly<Record<number, string>> = { 115: '120', 230: '240', 460: '480', 575: '600' };

/** «460 V (red de 480 V)», «208 V». */
export function etiquetaTension(v: number): string {
  const red = RED_DE_TENSION[v];
  return red ? `${v} V (red de ${red} V)` : `${v} V`;
}

/** «10 HP (7,46 kW)», «1 1/2 HP (1,12 kW)». */
export function etiquetaHP(hp: string): string {
  const n = hpANumero(hp);
  return Number.isFinite(n) ? `${hp} HP (${fmtKW((n * W_POR_HP) / 1000)} kW)` : `${hp} HP`;
}

const NOMBRE_CAMPO: Readonly<Record<Campo, string>> = {
  hp: 'la potencia',
  tension: 'la tensión',
  fla: 'la corriente de placa',
  fs: 'el factor de servicio',
  elevacion: 'la elevación de temperatura',
  letra: 'la letra de código',
};
export const nombreCampo = (c: Campo): string => NOMBRE_CAMPO[c];

/* ------------------------------------------------------------------ preparación de datos (build y pruebas) */

const normTxt = (s: unknown): string =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function tablaFLC(t: TablaFuente): TablaFLC {
  const cols: { id: string; v: number }[] = [];
  for (const c of t.columnas) {
    const m = /^v(\d+)$/.exec(c.id);
    if (m && TENSIONES_C05.includes(Number(m[1]))) cols.push({ id: c.id, v: Number(m[1]) });
  }
  if (!cols.length) throw new Error(`${t.id}: no tiene columnas de tensión vNNN`);
  const filas = t.filas.map((f) => {
    const hp = f['hp'];
    if (typeof hp !== 'string' && typeof hp !== 'number') throw new Error(`${t.id}: fila sin «hp»`);
    return { hp: String(hp), I: cols.map((c) => num(f[c.id])) };
  });
  return { tensiones: cols.map((c) => c.v), filas };
}

const COLUMNA_DISPOSITIVO: Readonly<Record<Dispositivo, string>> = {
  'fusible-sin-retardo': 'fusible_sin_retardo',
  'fusible-elemento-dual': 'fusible_elemento_dual',
  'interruptor-instantaneo': 'interruptor_disparo_instantaneo',
  'interruptor-tiempo-inverso': 'interruptor_tiempo_inverso',
};

/** Cómo se reconoce cada fila de la Tabla 430.52 por su texto (sin tildes ni mayúsculas). */
const FILA_430_52: Readonly<Record<FilaPorcentaje, (txt: string) => boolean>> = {
  monofasico: (s) => s.startsWith('motores monofasicos'),
  jaula: (s) => s.startsWith('jaula de ardilla'),
  'diseno-b': (s) => s.startsWith('diseno b'),
  'rotor-devanado': (s) => s.startsWith('rotor devanado'),
};

function tablaPorcentajes(t: TablaFuente): DatosC05['porcentajes'] {
  const salida = {} as DatosC05['porcentajes'];
  for (const fila of Object.keys(FILA_430_52) as FilaPorcentaje[]) {
    const halladas = t.filas.filter((f) => FILA_430_52[fila](normTxt(f['tipo_motor'])));
    if (halladas.length !== 1) throw new Error(`${t.id}: se esperaba 1 fila para «${fila}» y hay ${halladas.length}`);
    const f = halladas[0]!;
    const pct = {} as Record<Dispositivo, number>;
    for (const d of DISPOSITIVOS) {
      const v = num(f[COLUMNA_DISPOSITIVO[d]]);
      if (v === null) throw new Error(`${t.id}: falta el % de «${fila}» en la columna ${COLUMNA_DISPOSITIVO[d]}`);
      pct[d] = v;
    }
    salida[fila] = pct;
  }
  return salida;
}

/**
 * Valores normalizados adicionales solo para fusibles, leídos de la nota de la tabla 240.6(A)
 * («Valores normalizados adicionales solo para fusibles: 1, 3, 6, 10 y 601 A.»). [] si la nota no está.
 */
export function extraerSoloFusibles(t: TablaFuente): number[] {
  const nota = (t.notas ?? []).find((n) => /adicionales solo para fusibles/i.test(n));
  if (!nota) return [];
  const lista = /fusibles:\s*([^.]*?)\s*A\b/i.exec(nota)?.[1] ?? '';
  return lista
    .split(/,|\by\b/)
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0)
    .sort((a, b) => a - b);
}

/** Convierte las tablas completas (JSON de src/data/tablas) en los datos compactos de la calculadora. */
export function prepararDatos(t: TablasFuente): DatosC05 {
  for (const id of TABLAS_C05) if (!t[id]) throw new Error(`falta la tabla ${id}`);
  const normalizados = t['cen-240-6-a'].filas
    .map((f) => num(f['amperios']))
    .filter((n): n is number => n !== null)
    .sort((a, b) => a - b);
  const ampacidad = t['cen-310-16'].filas.map((f) => ({
    calibre: String(f['calibre']),
    cu60: num(f['cu60']),
    cu75: num(f['cu75']),
    al60: num(f['al60']),
    al75: num(f['al75']),
  }));
  const tierra = t['cen-250-122'].filas.map((f) => {
    const a = num(f['amperios']);
    if (a === null) throw new Error('cen-250-122: fila sin «amperios»');
    return { amperios: a, cobre: String(f['cobre']), aluminio: String(f['aluminio']) };
  });
  const letras = t['cen-430-7-b'].filas.map((f) => {
    const min = num(f['kva_hp_min']);
    if (min === null) throw new Error('cen-430-7-b: fila sin «kva_hp_min»');
    return { letra: String(f['letra']), min, max: num(f['kva_hp_max']) };
  });
  return {
    flc: { monofasico: tablaFLC(t['cen-430-248']), trifasico: tablaFLC(t['cen-430-250']) },
    porcentajes: tablaPorcentajes(t['cen-430-52']),
    normalizados,
    soloFusibles: extraerSoloFusibles(t['cen-240-6-a']),
    ampacidad,
    tierra,
    letras,
    sinVerificar: TABLAS_C05.filter((id) => t[id].verificado !== true),
  };
}

/* ------------------------------------------------------------------ consultas */

/** Corriente de tabla; lanza RangeError con un mensaje para la persona si no existe. */
export function corrienteTabla(datos: DatosC05, fases: Fases, hp: string, tension: number): number {
  const tabla = datos.flc[fases];
  const nombre = NOMBRE_TABLA_FLC[fases];
  const col = tabla.tensiones.indexOf(tension);
  if (col < 0)
    throw new RangeError(`La ${nombre} no tiene columna de ${tension} V; usa ${tabla.tensiones.map((v) => `${v}`).join(', ')} V.`);
  const fila = tabla.filas.find((f) => f.hp === hp);
  if (!fila) throw new RangeError(`La ${nombre} no trae motores de ${hp} HP.`);
  const I = fila.I[col];
  if (I === null || I === undefined) throw new RangeError(`La ${nombre} no da corriente para ${hp} HP a ${tension} V (celda con raya).`);
  return I;
}

/** Menor calibre con ampacidad ≥ Imin en la columna pedida. */
export function elegirConductor(datos: DatosC05, Imin: number, material: Material, temperatura: 60 | 75): { calibre: string; ampacidad: number } | undefined {
  const col = `${material === 'cobre' ? 'cu' : 'al'}${temperatura}` as 'cu60' | 'cu75' | 'al60' | 'al75';
  const objetivo = limpio(Imin);
  for (const f of datos.ampacidad) {
    const a = f[col];
    if (a !== null && a >= objetivo) return { calibre: f.calibre, ampacidad: a };
  }
  return undefined;
}

/** Fila de la Tabla 250.122 para un dispositivo de `amperios` (cada fila es «sin exceder de»). */
export function filaTierra(datos: DatosC05, amperios: number): DatosC05['tierra'][number] | undefined {
  const v = limpio(amperios);
  let mejor: DatosC05['tierra'][number] | undefined;
  for (const f of datos.tierra) if (f.amperios >= v && (!mejor || f.amperios < mejor.amperios)) mejor = f;
  return mejor;
}

/** Lista de normalizados que vale para el dispositivo (los fusibles suman sus valores propios). */
export function listaNormalizados(datos: DatosC05, d: Dispositivo): number[] {
  const esFusible = d === 'fusible-sin-retardo' || d === 'fusible-elemento-dual';
  return esFusible ? [...new Set([...datos.normalizados, ...datos.soloFusibles])].sort((a, b) => a - b) : [...datos.normalizados];
}

/* ------------------------------------------------------------------ cálculo */

export function calcularC05(entrada: EntradaC05, datos: DatosC05): ResultadoC05 | FalloC05 {
  const errores: Partial<Record<Campo, string>> = {};
  const { fases, hp, tension, dispositivo } = entrada;
  const material: Material = entrada.material ?? 'cobre';
  const terminales: Terminales = entrada.terminales ?? 'sin-marca';
  const filaPct: FilaPorcentaje = fases === 'monofasico' ? 'monofasico' : (entrada.tipoMotor ?? 'jaula');

  let flc = Number.NaN;
  try {
    flc = corrienteTabla(datos, fases, hp, tension);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (!datos.flc[fases].tensiones.includes(tension)) errores.tension = msg;
    else errores.hp = msg;
  }

  const { fla, fs, elevacion } = entrada;
  if (fla !== undefined && !(fla > 0)) errores.fla = 'La corriente de placa tiene que ser mayor que 0.';
  if (fs !== undefined && !(fs >= 1 && fs <= 2)) errores.fs = 'El factor de servicio suele ir de 1,0 a 1,5; escribe el de la placa.';
  if (elevacion !== undefined && !(elevacion > 0 && elevacion <= 200)) errores.elevacion = 'Escribe la elevación de temperatura en °C (por ejemplo, 40 u 80).';
  const letra = entrada.letra?.trim().toUpperCase() || undefined;
  const filaLetra = letra ? datos.letras.find((l) => l.letra === letra) : undefined;
  if (letra && !filaLetra) errores.letra = `La Tabla 430.7(B) no tiene la letra «${letra}».`;
  if (Object.keys(errores).length) return { ok: false, errores };

  const hpNum = hpANumero(hp);
  const kW = (hpNum * W_POR_HP) / 1000;
  const avisos: string[] = [];
  const pasos: PasoCalculo[] = [];
  const tabla = NOMBRE_TABLA_FLC[fases];
  const tri = fases === 'trifasico';

  // 1. Corriente de tabla
  pasos.push({
    titulo: 'Corriente de tabla del motor',
    html: `${tabla} · ${esc(hp)} HP · ${tension} V → <i>I</i><sub>tabla</sub> = <strong>${fmtI(flc)} A</strong>`,
    nota:
      'Para conductores, cortocircuito y desconectador se usa la corriente de la tabla, no la de placa (430.6(A)(1)).' +
      (fla !== undefined ? ` La placa dice ${fmtI(fla)} A: esa se usa solo para la sobrecarga.` : ''),
  });
  if (fla !== undefined && (fla > flc * 1.3 || fla < flc * 0.6))
    avisos.push(
      `La corriente de placa (${fmtI(fla)} A) se aleja mucho de la de tabla (${fmtI(flc)} A). Revisa la potencia, la tensión y el número de fases; si el motor es de baja velocidad, de alto par o de varias velocidades, usa los datos de placa (430.6(A)(1)).`,
    );

  // 2. Conductores
  const Imin = FACTOR_CONDUCTOR * flc;
  const temperatura: 60 | 75 = terminales === '75' || limpio(Imin) > LIMITE_60C ? 75 : 60;
  const elegido = elegirConductor(datos, Imin, material, temperatura);
  const conductor: Conductor = { Imin, temperatura, material, calibre: elegido?.calibre, ampacidad: elegido?.ampacidad };
  const motivoTemp =
    terminales === '75'
      ? 'Terminales marcados para 75 °C: columna de 75 °C (110.14(C)).'
      : temperatura === 60
        ? `Terminales sin marca y circuito de ${LIMITE_60C} A o menos: columna de 60 °C (110.14(C)).`
        : `Más de ${LIMITE_60C} A: columna de 75 °C (110.14(C)).`;
  pasos.push({
    titulo: 'Conductores del circuito ramal',
    html:
      `<i>I</i><sub>mín</sub> = ${fmtF(FACTOR_CONDUCTOR)} × ${fmtI(flc)} A = <strong>${fmtCota(Imin, 'min')} A</strong>` +
      (elegido
        ? ` → ${material} ${temperatura} °C: <strong>${esc(elegido.calibre)}</strong> (${fmtI(elegido.ampacidad)} A)`
        : ` → ningún calibre de la Tabla 310.16 alcanza`),
    nota: `430.22 y Tabla 310.16. ${motivoTemp} Supone 30 °C de ambiente y hasta tres conductores portadores.`,
  });
  if (!elegido)
    avisos.push('Ningún conductor de la Tabla 310.16 (hasta 1000 kcmil) alcanza esa corriente: hacen falta conductores en paralelo, fuera del alcance de esta herramienta.');

  // 3. Sobrecarga
  let sobrecarga: Sobrecarga | undefined;
  if (fla !== undefined) {
    const alto = (fs !== undefined && limpio(fs) >= FS_MINIMO_ALTO) || (elevacion !== undefined && elevacion <= ELEVACION_MAXIMA_ALTO);
    const factor = alto ? FACTOR_SOBRECARGA_ALTO : FACTOR_SOBRECARGA_BAJO;
    const motivo = alto
      ? fs !== undefined && limpio(fs) >= FS_MINIMO_ALTO
        ? `factor de servicio ${fmtF(fs)} ≥ ${fmtF(FS_MINIMO_ALTO)}`
        : `elevación de ${fmtF(elevacion ?? 0)} °C ≤ ${ELEVACION_MAXIMA_ALTO} °C`
      : fs === undefined && elevacion === undefined
        ? 'sin factor de servicio ni elevación de temperatura: caso general'
        : `factor de servicio menor que ${fmtF(FS_MINIMO_ALTO)} y elevación mayor que ${ELEVACION_MAXIMA_ALTO} °C o sin dato`;
    sobrecarga = { factor, motivo, max: factor * fla };
    pasos.push({
      titulo: 'Protección contra sobrecarga (relé térmico)',
      html: `${esc(motivo)} → ${fmtF(factor * 100)} % · ${fmtF(factor)} × ${fmtI(fla)} A = ${fmtExacto(sobrecarga.max)} A → <strong>${fmtCota(sobrecarga.max, 'max')} A</strong> como máximo`,
      nota: '430.32(A)(1): se dimensiona con la corriente de PLACA. El ajuste del relé no debe pasar de este máximo.',
    });
  } else {
    pasos.push({
      titulo: 'Protección contra sobrecarga (relé térmico)',
      html: 'Falta la corriente de placa: la sobrecarga se calcula con ella, no con la de tabla.',
    });
  }

  // 4. Cortocircuito y falla a tierra
  const porcentaje = datos.porcentajes[filaPct][dispositivo];
  const calculado = (porcentaje / 100) * flc;
  const esAjuste = dispositivo === 'interruptor-instantaneo';
  const lista = listaNormalizados(datos, dispositivo);
  const normalizado = esAjuste ? undefined : siguienteNormalizado(calculado, lista);
  const cortocircuito: Cortocircuito = { dispositivo, fila: filaPct, porcentaje, calculado, esAjuste, normalizado };
  const base = `Tabla 430.52 · ${NOMBRE_FILA[filaPct]} · ${NOMBRE_DISPOSITIVO[dispositivo]}: ${fmtF(porcentaje)} % · ${fmtF(porcentaje / 100)} × ${fmtI(flc)} A = ${fmtExacto(calculado)} A`;
  if (esAjuste) {
    pasos.push({
      titulo: 'Protección contra cortocircuito y falla a tierra',
      html: `${base} → ajuste máximo <strong>${fmtCota(calculado, 'max')} A</strong>`,
      nota: '430.52(C)(3). Es un ajuste máximo: no se redondea a un valor normalizado. Si no deja arrancar el motor, la Excepción 1 de 430.52(C)(3) permite subirlo con límites: consulta el CEN.',
    });
    avisos.push('El interruptor de disparo instantáneo solo se permite si es ajustable y forma parte de un controlador combinado listado con protección coordinada (430.52(C)(3)).');
  } else if (normalizado !== undefined) {
    const exacto = limpio(normalizado) === limpio(calculado);
    pasos.push({
      titulo: 'Protección contra cortocircuito y falla a tierra',
      html: `${base} → ${exacto ? 'es un valor normalizado' : 'valor normalizado inmediato superior'}: <strong>${fmtI(normalizado)} A</strong> como máximo`,
      nota: `430.52(C)(1) y su Excepción 1; valores normalizados de 240.6(A)${lista.length > datos.normalizados.length ? ', con los propios de los fusibles' : ''}. Es un MÁXIMO: puede superar la ampacidad del conductor porque la sobrecarga protege al conductor (240.4(G)). Si no deja arrancar el motor, la Excepción 2 permite subirlo con límites: consulta el CEN.`,
    });
  } else {
    pasos.push({ titulo: 'Protección contra cortocircuito y falla a tierra', html: `${base} → supera el mayor valor normalizado de 240.6(A)` });
    avisos.push('La protección calculada supera el mayor valor normalizado de 240.6(A); este caso queda fuera del alcance de la herramienta.');
  }

  // 5. Desconectador
  const desconectador = FACTOR_DESCONECTADOR * flc;
  pasos.push({
    titulo: 'Medio de desconexión',
    html: `${fmtF(FACTOR_DESCONECTADOR)} × ${fmtI(flc)} A = <strong>${fmtCota(desconectador, 'min')} A</strong> como mínimo, y potencia nominal de al menos ${esc(hp)} HP`,
    nota: '430.110(A) y 430.109: el desconectador va con la corriente de tabla y la potencia del motor.',
  });

  // 6. Conductor de puesta a tierra de equipos
  let tierra: Tierra | undefined;
  const porFusibleDual = esAjuste;
  const baseTierra = porFusibleDual
    ? siguienteNormalizado((datos.porcentajes[filaPct]['fusible-elemento-dual'] / 100) * flc, listaNormalizados(datos, 'fusible-elemento-dual'))
    : normalizado;
  if (baseTierra !== undefined) {
    const f = filaTierra(datos, baseTierra);
    if (f) {
      const calibreTabla = calibreConUnidad(material === 'cobre' ? f.cobre : f.aluminio);
      const limitado = conductor.calibre !== undefined && rangoCalibre(calibreTabla) > rangoCalibre(conductor.calibre);
      const calibre = limitado && conductor.calibre ? conductor.calibre : calibreTabla;
      tierra = { base: baseTierra, fila: f.amperios, calibreTabla, calibre, limitado, porFusibleDual };
      const origen = porFusibleDual
        ? `Fusible de elemento dual máximo: ${fmtI(baseTierra)} A`
        : `Dispositivo de cortocircuito de ${fmtI(baseTierra)} A`;
      pasos.push({
        titulo: 'Conductor de puesta a tierra de equipos',
        html:
          `${origen} → Tabla 250.122, fila de hasta ${fmtI(f.amperios)} A → ${esc(calibreTabla)} de ${material}` +
          (limitado ? `; no necesita ser mayor que los conductores del circuito → <strong>${esc(calibre)}</strong>` : ` → <strong>${esc(calibre)}</strong>`),
        nota: porFusibleDual
          ? '250.122(D)(2): con disparo instantáneo se toma el fusible de elemento dual máximo de 430.52(C)(1), Excepción 1.'
          : '250.122(D)(1) y 250.122(A).',
      });
    }
  }

  // 7. Rotor bloqueado (opcional)
  let rotorBloqueado: RotorBloqueado | undefined;
  if (filaLetra) {
    const k = tri ? Math.sqrt(3) : 1;
    const I = (kva: number): number => (kva * hpNum * 1000) / (k * tension);
    rotorBloqueado = {
      letra: filaLetra.letra,
      kvaMin: filaLetra.min,
      kvaMax: filaLetra.max,
      Imin: I(filaLetra.min),
      Imax: filaLetra.max === null ? null : I(filaLetra.max),
    };
    const den = tri ? `√3 × ${tension} V` : `${tension} V`;
    pasos.push({
      titulo: 'Corriente de rotor bloqueado (estimada)',
      html:
        `Letra ${esc(filaLetra.letra)}: ${fmtF(filaLetra.min)}${filaLetra.max === null ? ' kVA/HP o más' : ` a ${fmtF(filaLetra.max)} kVA/HP`} · ` +
        `<i>I</i><sub>RB</sub> = kVA/HP × ${esc(hp)} HP × 1000 / (${den}) = <strong>${fmtI(rotorBloqueado.Imin)} A</strong>` +
        (rotorBloqueado.Imax === null ? ' o más' : ` a <strong>${fmtI(rotorBloqueado.Imax)} A</strong>`),
      nota: 'Tabla 430.7(B). Sirve para estimar el pico de arranque directo y comprobar que la protección lo deje pasar.',
    });
  }

  if (datos.sinVerificar.length)
    avisos.push('Los valores de tabla están transcritos y aún no se han cotejado con el CEN impreso: úsalos solo para estudiar.');

  return {
    ok: true,
    fases,
    hp,
    hpNum,
    kW,
    tension,
    flc,
    fla,
    conductor,
    sobrecarga,
    cortocircuito,
    desconectador,
    tierra,
    rotorBloqueado,
    pasos,
    avisos,
  };
}

/** Resumen de una línea para el <output aria-live>. */
export function resumenC05(r: ResultadoC05): string {
  const partes = [`${r.hp} HP a ${r.tension} V: corriente de tabla ${fmtI(r.flc)} A`];
  if (r.conductor.calibre) partes.push(`conductores ${r.conductor.calibre} de ${r.conductor.material} (${r.conductor.temperatura} °C)`);
  if (r.sobrecarga) partes.push(`sobrecarga hasta ${fmtCota(r.sobrecarga.max, 'max')} A`);
  const cc = r.cortocircuito;
  if (cc.esAjuste) partes.push(`disparo instantáneo ajustado a ${fmtCota(cc.calculado, 'max')} A como máximo`);
  else if (cc.normalizado !== undefined) partes.push(`${NOMBRE_DISPOSITIVO[cc.dispositivo]} de ${fmtI(cc.normalizado)} A como máximo`);
  partes.push(`desconectador de ${fmtCota(r.desconectador, 'min')} A o más`);
  if (r.tierra) partes.push(`puesta a tierra ${r.tierra.calibre}`);
  return `${partes.join('; ')}.`;
}
