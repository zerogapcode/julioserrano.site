/**
 * C09 «Ampacidad de conductores» — lógica pura (Node y navegador).
 *
 *   A_c = A_t · F_t · F_a
 *     A_t: ampacidad de la Tabla 310.16 en la columna de la temperatura del AISLAMIENTO (60, 75 o 90 °C);
 *     F_t: factor de corrección por temperatura ambiente (al pie de la Tabla 310.16), en esa misma columna;
 *     F_a: factor de ajuste por más de tres conductores portadores de corriente (Tabla 310.15(B)(2)(a)).
 *   Límite de los terminales (110.14(C)): A = mín(A_c, A_term), donde A_term es el valor SIN corregir de la
 *   columna de la temperatura más baja entre aislamiento y terminales. Terminales sin marca: 60 °C con
 *   calibres de 14 a 1 AWG o circuitos de 100 A o menos; 75 °C en los demás.
 *   Conductores pequeños (240.4(D)): protección máxima contra sobrecorriente; la corriente máxima del
 *   circuito es mín(A, protección máxima).
 *
 * Dos modos:
 *   «ampacidad»: calibre → ampacidad corregida y corriente máxima.
 *   «calibre»:   corriente (× 1,25 si es carga continua, del lado seguro) → menor calibre cuya corriente
 *                máxima, con todos los límites, la alcanza.
 *
 * Aquí NO hay valores de tablas: prepararDatos() los toma de los JSON de src/data/tablas (el componente los
 * importa en el build y pasa al navegador solo lo que usa; la prueba los lee del disco).
 * Los factores 1,25 y el límite de 100 A son reglas del texto del CEN, no tablas: van como constantes con
 * nombre y se marcan para revisión en la página de la calculadora.
 */
import { formatearNumero, leerNumero } from '../markdown/numeros.ts';

/* ------------------------------------------------------------------ tablas usadas */

/** Tablas de src/data/tablas que usa la calculadora (deben ir TODAS en el frontmatter `tablas`). */
export const TABLAS_C09 = [
  'cen-310-16',
  'cen-310-16-correccion-temperatura',
  'cen-310-15-b-2-a',
  'cen-240-4-d',
  'cen-cap9-tabla-8',
] as const;
export type IdTablaC09 = (typeof TABLAS_C09)[number];

type Celda = string | number | null;

/** Subconjunto del esquema de tabla (src/lib/content/schemas.ts → tablaSchema) que hace falta aquí. */
export interface TablaFuente {
  id: string;
  seccion?: string | undefined;
  columnas: readonly { id: string; titulo?: string | undefined; unidad?: string | undefined }[];
  filas: readonly Readonly<Record<string, Celda>>[];
  verificado: boolean;
}
export type TablasFuente = Readonly<Record<IdTablaC09, TablaFuente>>;

/* ------------------------------------------------------------------ reglas (texto del CEN, no tablas) */

/** Carga continua: el conductor se elige con el 125 % de la corriente (del lado seguro: sobre la ampacidad final). */
export const FACTOR_CONTINUA = 1.25;
/** 110.14(C)(1): terminales sin marca en circuitos de hasta esta corriente (A) → columna de 60 °C. */
export const LIMITE_60C = 100;
/** Temperatura ambiente de la Tabla 310.16 (°C): sin dato se usa esta (F_t = 1). */
export const AMBIENTE_DEFECTO = 30;
/** Hasta 3 portadores la Tabla 310.16 vale sin ajuste. */
export const PORTADORES_DEFECTO = 3;
/** Límites de los campos (fuera de ellos, la persona recibe un mensaje). */
export const AMBIENTE_MIN = 0;
export const PORTADORES_MAX = 500;

/* ------------------------------------------------------------------ tipos */

export type Material = 'cobre' | 'aluminio';
export type Temperatura = 60 | 75 | 90;
/** «sin-marca»: regla de 110.14(C)(1); «60» o «75»: terminales marcados. */
export type Terminales = 'sin-marca' | '60' | '75';
export type Modo = 'ampacidad' | 'calibre';
export type Campo = 'calibre' | 'corriente' | 'ambiente' | 'portadores';

export const TEMPERATURAS: readonly Temperatura[] = [60, 75, 90];
export const MATERIALES: readonly Material[] = ['cobre', 'aluminio'];

type Trio = [number | null, number | null, number | null];

export interface ConductorC09 {
  /** Como en la Tabla 310.16: «12 AWG», «1/0 AWG», «250 kcmil». */
  calibre: string;
  /** Sección (Capítulo 9, Tabla 8); null si la tabla no la trae. */
  mm2: number | null;
  /** Ampacidad a 60, 75 y 90 °C (Tabla 310.16); null = «—». */
  amp: Record<Material, Trio>;
  /** Protección máxima de 240.4(D) (A), solo en los conductores pequeños. */
  max240: Partial<Record<Material, number>>;
}

export interface RangoTemperatura {
  min: number;
  /** null = «y más». */
  max: number | null;
  /** Rótulo de la fila tal como está en la tabla («36–40»). */
  texto: string;
  /** Factor para 60, 75 y 90 °C; null = conductor no permitido a esa temperatura ambiente. */
  f: Trio;
}

export interface RangoAgrupamiento {
  min: number;
  max: number | null;
  texto: string;
  /** Porcentaje (80 = 80 %). */
  pct: number;
}

/** Datos compactos (lo único que viaja al navegador). */
export interface DatosC09 {
  /** En orden de calibre creciente, como la Tabla 310.16. */
  conductores: ConductorC09[];
  temperatura: RangoTemperatura[];
  agrupamiento: RangoAgrupamiento[];
  /** Tipos de aislamiento de cada columna (títulos de la Tabla 310.16), por material: 60, 75, 90 °C. */
  tipos: Record<Material, [string[], string[], string[]]>;
  /** Ids de las tablas usadas con verificado:false. */
  sinVerificar: string[];
}

export interface EntradaC09 {
  modo: Modo;
  material: Material;
  /** Temperatura nominal del aislamiento: columna de la Tabla 310.16 que se corrige. */
  aislamiento: Temperatura;
  terminales: Terminales;
  /** Modo «ampacidad»: calibre tal como está en la tabla («12 AWG»). */
  calibre?: string | undefined;
  /** Modo «calibre»: corriente de la carga (A). */
  corriente?: number | undefined;
  /** Modo «calibre»: carga continua (3 h o más) → 125 %. */
  continua?: boolean | undefined;
  /** Temperatura ambiente (°C). Defecto 30 °C. */
  ambiente?: number | undefined;
  /** Conductores portadores de corriente en la canalización o cable. Defecto 3. */
  portadores?: number | undefined;
}

export interface PasoCalculo {
  titulo: string;
  /** HTML corto y seguro (solo <sub>, <strong>, <i>): lo genera esta biblioteca, nunca la persona. */
  html: string;
  nota?: string | undefined;
}

export interface Factores {
  ambiente: number;
  /** true si no se escribió y se usó 30 °C. */
  ambientePorDefecto: boolean;
  /** Fila de la tabla de corrección usada («36–40»). */
  filaT: string;
  /** true si el ambiente es menor que la primera fila (se usa esa fila). */
  bajoTabla: boolean;
  Ft: number;
  portadores: number;
  /** Fila de la Tabla 310.15(B)(2)(a) («4–6»), o «1–3» si no hay ajuste. */
  filaA: string;
  pct: number;
  Fa: number;
}

export interface Evaluacion {
  calibre: string;
  mm2: number | null;
  /** Ampacidad de tabla en la columna del aislamiento (A). */
  At: number;
  /** Ampacidad corregida A_t · F_t · F_a (A). */
  Ac: number;
  /** Temperatura de los terminales que se aplicó (la de la entrada o la que da la regla de 110.14(C)). */
  tTerminales: 60 | 75;
  /** Columna que limita: la más baja entre aislamiento y terminales. */
  tLimite: Temperatura;
  /** Valor sin corregir de la columna que limita (A). */
  Aterm: number;
  /** Ampacidad admisible: mín(A_c, A_term) (A). */
  A: number;
  /** true si los terminales recortan la ampacidad corregida. */
  limitaTerminales: boolean;
  /** Protección máxima de 240.4(D) (A), si el calibre la tiene. */
  maxProteccion?: number | undefined;
  /** Corriente máxima del circuito: mín(A, protección máxima) (A). */
  Imax: number;
}

export interface ResultadoC09 {
  ok: true;
  modo: Modo;
  material: Material;
  aislamiento: Temperatura;
  terminales: Terminales;
  factores: Factores;
  /** Modo «calibre»: corriente de la carga y corriente que debe alcanzar el conductor (A). */
  I?: number | undefined;
  Ireq?: number | undefined;
  continua: boolean;
  /** Calibre pedido (modo «ampacidad») o elegido (modo «calibre»); undefined si ninguno alcanza. */
  evaluacion?: Evaluacion | undefined;
  /** Modo «calibre»: el calibre anterior, que no alcanzó. */
  anterior?: Evaluacion | undefined;
  pasos: PasoCalculo[];
  avisos: string[];
}

export interface FalloC09 {
  ok: false;
  /** Campos con un valor que no se puede usar (mensaje para la persona). */
  errores: Partial<Record<Campo, string>>;
  /** Campos obligatorios vacíos. */
  faltan: Campo[];
}

/* ------------------------------------------------------------------ utilidades */

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Quita el ruido de coma flotante antes de comparar (40 · 0,91 · 0,8 = 29,12 exacto). */
const limpio = (x: number): number => Math.round(x * 1e9) / 1e9;

const idx = (t: Temperatura): 0 | 1 | 2 => (t === 60 ? 0 : t === 75 ? 1 : 2);

function num(v: Celda | undefined): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** «12 AWG» → «12»; «250 kcmil» → «250»; «1/0 AWG» → «1/0». */
export function claveCalibre(texto: string): string {
  return texto.replace(/\s*(AWG|kcmil)\s*$/i, '').trim();
}

/** Orden de calibres: 14 AWG < … < 1 AWG < 1/0 < … < 4/0 < 250 kcmil < … (NaN si no se entiende). */
export function rangoCalibre(calibre: string): number {
  const s = calibre.trim().toLowerCase();
  const ceros = /^(\d)\/0/.exec(s);
  if (ceros) return Number(ceros[1]) - 1; // 1/0 → 0 … 4/0 → 3
  const n = Number.parseFloat(s);
  if (!Number.isFinite(n)) return Number.NaN;
  if (/kcmil/.test(s) || (!/awg/.test(s) && n >= 250)) return n;
  return -n; // AWG: 14 → -14 … 1 → -1
}

/** true para los calibres de 14 a 1 AWG (regla de 60 °C de 110.14(C)(1)(a)). */
export function esHasta1AWG(calibre: string): boolean {
  const r = rangoCalibre(calibre);
  return Number.isFinite(r) && r < 0;
}

/** «21–25» → {21, 25}; «41 y más» → {41, null}. Lanza Error si no lo entiende. */
export function leerRango(texto: string): { min: number; max: number | null } {
  const t = texto.trim();
  const y = /^(\d+)\s*y\s+m[aá]s$/i.exec(t);
  if (y) return { min: Number(y[1]), max: null };
  const r = /^(\d+)\s*[-–—]\s*(\d+)$/.exec(t);
  if (r) return { min: Number(r[1]), max: Number(r[2]) };
  throw new Error(`rango no reconocido: «${texto}»`);
}

/** «Cobre 60 °C (tipos TW, UF)» → ['TW', 'UF']. */
export function tiposDeTitulo(titulo: string | undefined): string[] {
  const m = /\(tipos\s+([^)]*)\)/i.exec(titulo ?? '');
  return m ? m[1]!.split(',').map((s) => s.trim()).filter(Boolean) : [];
}

/** Texto del campo → número, undefined (vacío) o null (no es un número). */
export function leerCampo(texto: string | null | undefined): number | undefined | null {
  if (texto === null || texto === undefined || texto.trim() === '') return undefined;
  return leerNumero(texto);
}

/** Valor de tabla con coma decimal: 0.91 → «0,91»; 30 → «30». */
export const fmtTabla = (x: number): string => formatearNumero(x);

/** Factor con dos decimales al menos: 0.8 → «0,80»; 1 → «1,00»; 0.875 → «0,875». */
export function fmtFactor(x: number): string {
  const s = formatearNumero(Number(x.toPrecision(6)));
  if (!s.includes(',')) return `${s},00`;
  return s.split(',')[1]!.length === 1 ? `${s}0` : s;
}

/** Intermedio con 4 cifras significativas: 21.84 → «21,84»; 54.6 → «54,6»; 109.2 → «109,2». */
export function fmtExacto(x: number): string {
  if (x === 0 || !Number.isFinite(x)) return formatearNumero(x);
  const d = Math.min(6, Math.max(0, 3 - Math.floor(Math.log10(Math.abs(x)))));
  return formatearNumero(Number(limpio(x).toFixed(d)));
}

/**
 * Ampacidad (un MÁXIMO) a 0,1 A, redondeada hacia abajo para no pasar el límite:
 * 21.84 → «21,8»; 29.12 → «29,1»; 20 → «20».
 */
export function fmtAmp(x: number): string {
  return formatearNumero(Math.floor(limpio(limpio(x) * 10)) / 10);
}

/** Corriente pedida (un MÍNIMO) a 0,1 A, redondeada hacia arriba: 56.25 → «56,3». */
export function fmtMin(x: number): string {
  return formatearNumero(Math.ceil(limpio(limpio(x) * 10)) / 10);
}

/** Sección con 3 cifras significativas: 5.261 → «5,26»; 13.3 → «13,3»; 127 → «127». */
export function fmtMm2(x: number): string {
  return formatearNumero(Number(x.toPrecision(3)));
}

/** «12 AWG (3,31 mm²)»; sin sección, solo el calibre. */
export function etiquetaCalibre(c: Pick<ConductorC09, 'calibre' | 'mm2'>): string {
  return c.mm2 === null ? c.calibre : `${c.calibre} (${fmtMm2(c.mm2)} mm²)`;
}

const NOMBRE_CAMPO: Readonly<Record<Campo, string>> = {
  calibre: 'el calibre',
  corriente: 'la corriente',
  ambiente: 'la temperatura ambiente',
  portadores: 'el número de conductores portadores',
};
export const nombreCampo = (c: Campo): string => NOMBRE_CAMPO[c];

/* ------------------------------------------------------------------ preparación de datos (build y pruebas) */

function exigir(t: TablaFuente | undefined, id: IdTablaC09): TablaFuente {
  if (!t || t.id !== id) throw new Error(`C09: se esperaba la tabla «${id}» y llegó «${t?.id ?? 'nada'}».`);
  if (!Array.isArray(t.filas) || t.filas.length === 0) throw new Error(`C09: la tabla «${id}» no tiene filas.`);
  return t;
}

/** Convierte las tablas completas (JSON de src/data/tablas) en los datos compactos de la calculadora. */
export function prepararDatos(t: TablasFuente): DatosC09 {
  const t16 = exigir(t['cen-310-16'], 'cen-310-16');
  const tT = exigir(t['cen-310-16-correccion-temperatura'], 'cen-310-16-correccion-temperatura');
  const tA = exigir(t['cen-310-15-b-2-a'], 'cen-310-15-b-2-a');
  const tD = exigir(t['cen-240-4-d'], 'cen-240-4-d');
  const t8 = exigir(t['cen-cap9-tabla-8'], 'cen-cap9-tabla-8');

  const areas = new Map(t8.filas.map((f) => [claveCalibre(String(f['calibre'] ?? '')), num(f['area_mm2'])]));
  const conductores: ConductorC09[] = t16.filas.map((f) => {
    const calibre = String(f['calibre'] ?? '').trim();
    if (!calibre) throw new Error('C09: fila de cen-310-16 sin «calibre».');
    const clave = claveCalibre(calibre);
    const max240: Partial<Record<Material, number>> = {};
    for (const p of tD.filas) {
      if (claveCalibre(String(p['calibre'] ?? '')) !== clave) continue;
      const v = num(p['maximo_a']);
      const m = String(p['material'] ?? '');
      if (v !== null && (m === 'cobre' || m === 'aluminio')) max240[m] = v;
    }
    return {
      calibre,
      mm2: areas.get(clave) ?? null,
      amp: {
        cobre: [num(f['cu60']), num(f['cu75']), num(f['cu90'])],
        aluminio: [num(f['al60']), num(f['al75']), num(f['al90'])],
      },
      max240,
    };
  });
  conductores.sort((a, b) => rangoCalibre(a.calibre) - rangoCalibre(b.calibre));

  const temperatura: RangoTemperatura[] = tT.filas.map((f) => {
    const texto = String(f['rango'] ?? '');
    return { ...leerRango(texto), texto, f: [num(f['f60']), num(f['f75']), num(f['f90'])] };
  });
  temperatura.sort((a, b) => a.min - b.min);
  if (!temperatura.some((r) => r.f.every((x) => x === 1))) throw new Error('C09: la tabla de corrección no tiene la fila de 30 °C (factor 1).');

  const agrupamiento: RangoAgrupamiento[] = tA.filas.map((f) => {
    const texto = String(f['conductores'] ?? '');
    const pct = num(f['porcentaje']);
    if (pct === null) throw new Error(`C09: porcentaje vacío en cen-310-15-b-2-a (${texto}).`);
    return { ...leerRango(texto), texto, pct };
  });
  agrupamiento.sort((a, b) => a.min - b.min);

  const titulo = (id: string): string | undefined => t16.columnas.find((c) => c.id === id)?.titulo;
  const tipos: DatosC09['tipos'] = {
    cobre: [tiposDeTitulo(titulo('cu60')), tiposDeTitulo(titulo('cu75')), tiposDeTitulo(titulo('cu90'))],
    aluminio: [tiposDeTitulo(titulo('al60')), tiposDeTitulo(titulo('al75')), tiposDeTitulo(titulo('al90'))],
  };

  return { conductores, temperatura, agrupamiento, tipos, sinVerificar: TABLAS_C09.filter((id) => t[id].verificado !== true) };
}

/* ------------------------------------------------------------------ consultas */

/** Calibres que la tabla trae para el material (con valor en las tres columnas). */
export function calibresDe(d: DatosC09, material: Material): ConductorC09[] {
  return d.conductores.filter((c) => c.amp[material].every((a) => a !== null));
}

/**
 * Factor de corrección por temperatura ambiente en la columna `t`.
 * Rangos de grados enteros: 30,4 °C cae en «31–35» (lado seguro). Por debajo de la primera fila se usa esa fila.
 * undefined si el ambiente pasa de la última fila; f null si la tabla no permite ese conductor a ese ambiente.
 */
export function factorTemperatura(d: DatosC09, ambiente: number, t: Temperatura): { f: number | null; texto: string; bajoTabla: boolean } | undefined {
  const primera = d.temperatura[0];
  if (!primera) return undefined;
  if (ambiente < primera.min) return { f: primera.f[idx(t)], texto: primera.texto, bajoTabla: true };
  const fila = d.temperatura.find((r) => r.max === null || ambiente <= r.max);
  return fila ? { f: fila.f[idx(t)], texto: fila.texto, bajoTabla: false } : undefined;
}

/** Ambiente más alto que admite la tabla de corrección (°C). */
export function ambienteMaximo(d: DatosC09): number {
  const u = d.temperatura[d.temperatura.length - 1];
  return u?.max ?? u?.min ?? AMBIENTE_DEFECTO;
}

/** Porcentaje de ajuste por agrupamiento (100 con 3 o menos portadores). */
export function factorAgrupamiento(d: DatosC09, portadores: number): { pct: number; texto: string } {
  const fila = d.agrupamiento.find((r) => portadores >= r.min && (r.max === null || portadores <= r.max));
  if (fila) return { pct: fila.pct, texto: fila.texto };
  const primera = d.agrupamiento[0];
  return { pct: 100, texto: primera && primera.min > 1 ? `1–${primera.min - 1}` : String(portadores) };
}

/**
 * Temperatura de los terminales según la entrada. Con terminales sin marca (110.14(C)(1)): 60 °C si el
 * calibre es de 14 a 1 AWG o el circuito es de 100 A o menos; 75 °C en los demás casos.
 */
export function temperaturaTerminales(terminales: Terminales, calibre: string, circuitoMayor100: boolean): 60 | 75 {
  if (terminales === '60') return 60;
  if (terminales === '75') return 75;
  return esHasta1AWG(calibre) || !circuitoMayor100 ? 60 : 75;
}

/**
 * Evalúa un calibre con los factores ya calculados. `circuito`: corriente del circuito (modo «calibre»),
 * para la regla de 100 A de los terminales sin marca; sin ella se usa la propia ampacidad con 75 °C.
 * undefined si la tabla no trae ese calibre en ese material.
 */
export function evaluarCalibre(
  d: DatosC09,
  calibre: string,
  material: Material,
  aislamiento: Temperatura,
  terminales: Terminales,
  Ft: number,
  Fa: number,
  circuito?: number,
): Evaluacion | undefined {
  const c = d.conductores.find((x) => x.calibre === calibre);
  if (!c) return undefined;
  const amp = c.amp[material];
  const At = amp[idx(aislamiento)];
  if (At === null) return undefined;
  const Ac = At * Ft * Fa;
  const conT = (tT: 60 | 75): { tLimite: Temperatura; Aterm: number | null } => {
    const tLimite = (Math.min(aislamiento, tT) as Temperatura);
    return { tLimite, Aterm: amp[idx(tLimite)] };
  };
  let mayor100: boolean;
  if (circuito !== undefined) mayor100 = limpio(circuito) > LIMITE_60C;
  else {
    const p = conT(75);
    mayor100 = p.Aterm !== null && limpio(Math.min(Ac, p.Aterm)) > LIMITE_60C;
  }
  const tTerminales = temperaturaTerminales(terminales, calibre, mayor100);
  const { tLimite, Aterm } = conT(tTerminales);
  if (Aterm === null) return undefined;
  const A = Math.min(Ac, Aterm);
  const maxProteccion = c.max240[material];
  const Imax = maxProteccion !== undefined ? Math.min(A, maxProteccion) : A;
  return {
    calibre: c.calibre,
    mm2: c.mm2,
    At,
    Ac,
    tTerminales,
    tLimite,
    Aterm,
    A,
    limitaTerminales: limpio(Aterm) < limpio(Ac),
    maxProteccion,
    Imax,
  };
}

/* ------------------------------------------------------------------ validación */

function validar(e: EntradaC09, d: DatosC09): FalloC09 | null {
  const errores: Partial<Record<Campo, string>> = {};
  const faltan: Campo[] = [];
  const mat = e.material;

  if (e.modo === 'ampacidad') {
    if (!e.calibre) faltan.push('calibre');
    else {
      const c = d.conductores.find((x) => x.calibre === e.calibre);
      if (!c) errores.calibre = `La Tabla 310.16 no trae el calibre «${e.calibre}».`;
      else if (c.amp[mat].some((a) => a === null))
        errores.calibre = `La Tabla 310.16 no da ampacidad para ${c.calibre} de ${mat}: elige otro calibre.`;
    }
  } else if (e.corriente === undefined) faltan.push('corriente');
  else if (!(e.corriente > 0) || !Number.isFinite(e.corriente)) errores.corriente = 'La corriente tiene que ser mayor que 0.';

  if (e.ambiente !== undefined) {
    const max = ambienteMaximo(d);
    if (!Number.isFinite(e.ambiente) || e.ambiente < AMBIENTE_MIN || e.ambiente > max)
      errores.ambiente = `La tabla de corrección llega hasta ${max} °C: escribe una temperatura ambiente entre ${AMBIENTE_MIN} y ${max} °C.`;
    else {
      const ft = factorTemperatura(d, e.ambiente, e.aislamiento);
      if (ft && ft.f === null)
        errores.ambiente = `La tabla no permite un aislamiento de ${e.aislamiento} °C con ${fmtExacto(e.ambiente)} °C de ambiente (fila ${ft.texto} °C): usa un conductor de mayor temperatura.`;
    }
  }
  if (e.portadores !== undefined && (!Number.isInteger(e.portadores) || e.portadores < 1 || e.portadores > PORTADORES_MAX))
    errores.portadores = `Escribe un número entero de conductores, de 1 a ${PORTADORES_MAX}.`;

  return Object.keys(errores).length || faltan.length ? { ok: false, errores, faltan } : null;
}

/* ------------------------------------------------------------------ cálculo */

const sub = (s: string): string => `<sub>${s}</sub>`;
const it = (s: string): string => `<i>${s}</i>`;
const A_ = (s: string): string => `${it('A')}${sub(s)}`;

/** Texto de la regla de terminales que se aplicó a un calibre. */
function motivoTerminales(e: EntradaC09, ev: Evaluacion): string {
  let t: string;
  if (e.terminales === 'sin-marca')
    t =
      ev.tTerminales === 60
        ? esHasta1AWG(ev.calibre)
          ? 'terminales sin marca y calibre de 14 a 1 AWG: 60 °C'
          : `terminales sin marca y circuito de ${LIMITE_60C} A o menos: 60 °C`
        : `terminales sin marca, calibre mayor que 1 AWG y circuito de más de ${LIMITE_60C} A: 75 °C`;
  else t = `terminales marcados para ${e.terminales} °C`;
  if (e.aislamiento < ev.tTerminales) t += `; el aislamiento es de ${e.aislamiento} °C y manda su propia columna`;
  return t;
}

/** Cadena A_t · F_t · F_a = A_c de un calibre. */
function cadena(ev: Evaluacion, f: Factores): string {
  const partes = [`${fmtTabla(ev.At)} A`];
  if (f.Ft !== 1) partes.push(fmtTabla(f.Ft));
  if (f.Fa !== 1) partes.push(fmtFactor(f.Fa));
  return partes.length > 1 ? `${partes.join(' · ')} = ${fmtExacto(ev.Ac)} A` : `${fmtExacto(ev.Ac)} A`;
}

/**
 * Calcula la ampacidad de un calibre (modo «ampacidad») o el menor calibre para una corriente
 * (modo «calibre»). No lanza: los valores que no se pueden usar vuelven en `errores` o `faltan`.
 */
export function calcularC09(e: EntradaC09, d: DatosC09): ResultadoC09 | FalloC09 {
  const fallo = validar(e, d);
  if (fallo) return fallo;
  const { modo, material, aislamiento, terminales } = e;
  const pasos: PasoCalculo[] = [];
  const avisos: string[] = [];
  const mat = material;

  // Factores
  const ambiente = e.ambiente ?? AMBIENTE_DEFECTO;
  const ft = factorTemperatura(d, ambiente, aislamiento);
  const Ft = ft?.f ?? 1;
  const portadores = e.portadores ?? PORTADORES_DEFECTO;
  const fa = factorAgrupamiento(d, portadores);
  const factores: Factores = {
    ambiente,
    ambientePorDefecto: e.ambiente === undefined,
    filaT: ft?.texto ?? '',
    bajoTabla: ft?.bajoTabla ?? false,
    Ft,
    portadores,
    filaA: fa.texto,
    pct: fa.pct,
    Fa: fa.pct / 100,
  };

  // Modo «calibre»: corriente que debe alcanzar el conductor
  const continua = modo === 'calibre' && e.continua === true;
  let I: number | undefined;
  let Ireq: number | undefined;
  if (modo === 'calibre') {
    I = e.corriente as number;
    Ireq = continua ? FACTOR_CONTINUA * I : I;
    pasos.push({
      titulo: 'Corriente que debe llevar el conductor',
      html: continua
        ? `Carga continua: ${it('I')}${sub('req')} = ${fmtTabla(FACTOR_CONTINUA)} · ${fmtExacto(I)} A = <strong>${fmtExacto(Ireq)} A</strong>`
        : `${it('I')}${sub('req')} = ${it('I')} = <strong>${fmtExacto(I)} A</strong>`,
      nota: continua
        ? 'Carga que dura 3 horas o más: el 125 % se compara aquí con la ampacidad ya corregida, del lado seguro.'
        : undefined,
    });
  }

  // 1. Factores
  const notaT: string[] = [];
  if (factores.ambientePorDefecto) notaT.push('Sin dato de ambiente se usa el de la tabla: 30 °C.');
  if (factores.bajoTabla) notaT.push(`La tabla empieza en la fila ${factores.filaT} °C: por debajo se usa esa fila (lado seguro).`);
  else if (!Number.isInteger(ambiente)) notaT.push('Las filas son de grados enteros: un ambiente con decimales se lee en la fila siguiente (lado seguro).');
  pasos.push({
    titulo: 'Factor de corrección por temperatura ambiente',
    html: `${fmtExacto(ambiente)} °C → fila ${esc(factores.filaT)} °C, columna de ${aislamiento} °C → ${it('F')}${sub('t')} = <strong>${fmtTabla(Ft)}</strong>`,
    nota: ['Factores al pie de la Tabla 310.16, en la columna de la temperatura del aislamiento.', ...notaT].join(' '),
  });
  pasos.push({
    titulo: 'Factor de ajuste por agrupamiento',
    html:
      portadores <= PORTADORES_DEFECTO || fa.pct === 100
        ? `${portadores} conductor${portadores === 1 ? '' : 'es'} portador${portadores === 1 ? '' : 'es'}: sin ajuste → ${it('F')}${sub('a')} = <strong>1,00</strong>`
        : `${portadores} conductores portadores → fila ${esc(fa.texto)}: ${fmtTabla(fa.pct)} % → ${it('F')}${sub('a')} = <strong>${fmtFactor(factores.Fa)}</strong>`,
    nota: 'Tabla 310.15(B)(2)(a). Cuentan los conductores de fase y los neutros que llevan corriente de carga; el de puesta a tierra no cuenta.',
  });

  // 2. Calibre
  let evaluacion: Evaluacion | undefined;
  let anterior: Evaluacion | undefined;
  if (modo === 'ampacidad') {
    evaluacion = evaluarCalibre(d, e.calibre as string, mat, aislamiento, terminales, Ft, factores.Fa);
  } else {
    const req = Ireq as number;
    for (const c of calibresDe(d, mat)) {
      const ev = evaluarCalibre(d, c.calibre, mat, aislamiento, terminales, Ft, factores.Fa, req);
      if (!ev) continue;
      if (limpio(ev.Imax) >= limpio(req)) {
        evaluacion = ev;
        break;
      }
      anterior = ev;
    }
  }

  if (evaluacion) {
    const ev = evaluacion;
    pasos.push({
      titulo: 'Ampacidad corregida',
      html:
        `Tabla 310.16 · ${esc(ev.calibre)} · ${mat} ${aislamiento} °C: ${A_('t')} = ${fmtTabla(ev.At)} A → ` +
        `${A_('c')} = ${A_('t')} · ${it('F')}${sub('t')} · ${it('F')}${sub('a')} = ${cadena(ev, factores)} → <strong>${fmtAmp(ev.Ac)} A</strong>`,
    });
    pasos.push({
      titulo: 'Límite de los terminales',
      html:
        `${esc(motivoTerminales(e, ev))} → Tabla 310.16, ${mat} ${ev.tLimite} °C: ${A_('term')} = ${fmtTabla(ev.Aterm)} A → ` +
        `${it('A')} = mín(${fmtExacto(ev.Ac)}; ${fmtTabla(ev.Aterm)}) = <strong>${fmtAmp(ev.A)} A</strong>`,
      nota: ev.limitaTerminales
        ? '110.14(C): los terminales recortan la ampacidad corregida. El valor de los terminales se toma sin factores.'
        : '110.14(C): los terminales no recortan la ampacidad corregida.',
    });
    if (ev.maxProteccion !== undefined) {
      pasos.push({
        titulo: 'Conductores pequeños (240.4(D))',
        html:
          `${esc(ev.calibre)} de ${mat}: protección máxima ${fmtTabla(ev.maxProteccion)} A → ` +
          `corriente máxima del circuito = mín(${fmtExacto(ev.A)}; ${fmtTabla(ev.maxProteccion)}) = <strong>${fmtAmp(ev.Imax)} A</strong>`,
        nota: 'El límite rige después de aplicar los factores. No rige en los casos de 240.4(E) a (G), como los circuitos de motores (usa la calculadora de corriente de motor).',
      });
    } else {
      pasos.push({
        titulo: 'Conductores pequeños (240.4(D))',
        html: `${esc(ev.calibre)}: sin límite de 240.4(D) → corriente máxima del circuito = <strong>${fmtAmp(ev.Imax)} A</strong>`,
        nota: 'La protección se elige con 240.4(B) y (C) y los valores normalizados de 240.6(A), fuera del alcance de esta herramienta.',
      });
    }
    if (modo === 'calibre') {
      pasos.push({
        titulo: 'Calibre elegido',
        html:
          (anterior ? `${esc(anterior.calibre)}: ${fmtAmp(anterior.Imax)} A &lt; ${fmtExacto(Ireq as number)} A (no alcanza). ` : '') +
          `${esc(ev.calibre)}: ${fmtAmp(ev.Imax)} A ≥ ${fmtExacto(Ireq as number)} A → <strong>${esc(ev.calibre)}</strong>`,
        nota: 'Calibre siempre al inmediato superior que cumple todos los límites.',
      });
    }
    if (ev.Ac > ev.At && factores.Ft > 1)
      avisos.push('Con ambiente menor que 30 °C la ampacidad corregida sube, pero los terminales y 240.4(D) siguen limitando el circuito.');
  } else if (modo === 'calibre') {
    pasos.push({
      titulo: 'Calibre elegido',
      html: `Ningún calibre de ${mat} de la Tabla 310.16 alcanza ${fmtExacto(Ireq as number)} A con estos factores.`,
    });
    avisos.push('Ningún calibre de la Tabla 310.16 (hasta 1000 kcmil) alcanza esa corriente: harían falta conductores en paralelo o menos conductores en la canalización, fuera del alcance de esta herramienta.');
  }

  if (factores.bajoTabla)
    avisos.push(`La tabla de corrección empieza en ${factores.filaT} °C: se usó esa fila, del lado seguro.`);
  if (mat === 'aluminio')
    avisos.push('Con aluminio, los terminales y empalmes deben estar identificados para ese material.');
  if (d.sinVerificar.length)
    avisos.push('Los valores de tabla están transcritos y aún no se han cotejado con el CEN impreso: úsalos solo para estudiar.');

  return { ok: true, modo, material, aislamiento, terminales, factores, I, Ireq, continua, evaluacion, anterior, pasos, avisos };
}

/** Resumen de una línea para el <output aria-live>. */
export function resumenC09(r: ResultadoC09): string {
  const f = r.factores;
  const cond = `${f.ambiente === AMBIENTE_DEFECTO ? '30' : fmtExacto(f.ambiente)} °C y ${f.portadores} portador${f.portadores === 1 ? '' : 'es'}`;
  const ev = r.evaluacion;
  if (r.modo === 'calibre') {
    if (!ev) return `Para ${fmtExacto(r.Ireq ?? 0)} A no alcanza ningún calibre de ${r.material} de la Tabla 310.16 con ${cond}.`;
    return `Para ${fmtExacto(r.Ireq ?? 0)} A: ${ev.calibre} de ${r.material} (${r.aislamiento} °C), que con ${cond} admite ${fmtAmp(ev.Imax)} A.`;
  }
  if (!ev) return 'No se pudo evaluar el calibre.';
  const partes = [`${ev.calibre} de ${r.material} (${r.aislamiento} °C) con ${cond}: ampacidad corregida ${fmtAmp(ev.Ac)} A`];
  if (ev.limitaTerminales) partes.push(`limitada a ${fmtAmp(ev.A)} A por los terminales de ${ev.tLimite} °C`);
  if (ev.maxProteccion !== undefined) partes.push(`protección máxima ${fmtTabla(ev.maxProteccion)} A (240.4(D))`);
  partes.push(`corriente máxima del circuito ${fmtAmp(ev.Imax)} A`);
  return `${partes.join('; ')}.`;
}
