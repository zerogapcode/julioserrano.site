/**
 * C06 «Caída de tensión y calibre» — lógica pura (Node y navegador).
 *
 *   Monofásico de 2 hilos, o de 3 hilos 120/240 V con carga equilibrada:  ΔV = 2 · I · L · Z
 *   Trifásico (carga equilibrada):                                       ΔV = √3 · I · L · Z
 *   Método de la Tabla 9:   Z = Z_ef = R · cos φ + X_L · sen φ   (CEN, Capítulo 9, Tabla 9, Nota 2), en Ω/km
 *   Método simplificado:    Z = R en c.c. a 75 °C de la Tabla 8 (sin reactancia ni FP)
 *   ΔV % = ΔV / V · 100;   I = P / (V · FP) | P / (√3 · V_L · FP)
 *   Ampacidad útil = A(Tabla 310.16) · F_t (temperatura ambiente) · F_a (más de 3 portadores),
 *   sin pasar del máximo de 240.4(D) en los conductores pequeños.
 *   Resultado: el calibre más pequeño que cumple a la vez la ampacidad (≥ I, o ≥ 1,25 · I si es carga
 *   continua o motor) y la caída (≤ límite elegido, 3 % o 5 %).
 *
 * Aquí NO hay valores de tablas: compactarTablas() los toma de los JSON de src/data/tablas (el componente
 * los importa en el build y pasa al navegador solo las columnas que usa). Unidades de la API: V en V, I en A,
 * P en kW, longitud en m o ft (en un sentido), R/X/Z en Ω/km, temperaturas en °C.
 *
 * Prueba de aceptación (ejemplo de la página): trifásico 480 V, 45 kW, FP 0,85, 120 m, cobre en tubo de acero,
 * columna de 75 °C, límite 3 % → I = 63,7 A; por ampacidad 6 AWG (ΔV 19,58 V = 4,1 %); resultado 4 AWG (ΔV 12,85 V = 2,7 %).
 */
import { formatearNumero, leerNumero } from '../markdown/numeros.ts';

/* ------------------------------------------------------------------ tipos */

/** mono2: monofásico de 2 hilos · mono3: monofásico de 3 hilos 120/240 V · tri: trifásico. */
export type Sistema = 'mono2' | 'mono3' | 'tri';
export type Material = 'cu' | 'al';
/** Tubo (conduit) donde van los tres conductores sencillos. */
export type Tubo = 'pvc' | 'aluminio' | 'acero';
/** tabla9: R en c.a. y X_L de la Tabla 9 · simplificado: R en c.c. de la Tabla 8. */
export type Metodo = 'tabla9' | 'simplificado';
export type ModoCarga = 'corriente' | 'potencia';
export type UnidadLongitud = 'm' | 'ft';
/** Columna de la Tabla 310.16 (temperatura nominal más baja entre conductor y terminales). */
export type Columna = 60 | 75 | 90;
export type Campo = 'V' | 'I' | 'P' | 'fp' | 'L' | 'ambiente' | 'portadores' | 'calibre';

export interface EntradaCaida {
  sistema: Sistema;
  /** Tensión nominal: del circuito (mono2), entre L1 y L2 (mono3) o entre fases (tri), en V. */
  V?: number | undefined;
  modo: ModoCarga;
  /** Corriente de la carga (A). Obligatoria en modo «corriente». */
  I?: number | undefined;
  /** Potencia activa de la carga (kW). Obligatoria en modo «potencia». */
  P?: number | undefined;
  /** Factor de potencia (0 < FP ≤ 1). Obligatorio con el método de la Tabla 9 o en modo «potencia». */
  fp?: number | undefined;
  /** Longitud del recorrido en un sentido (del tablero a la carga). */
  L?: number | undefined;
  unidad?: UnidadLongitud | undefined;
  material: Material;
  tubo: Tubo;
  /** Caída máxima en % (3 o 5). */
  limite: number;
  metodo: Metodo;
  columna: Columna;
  /** Temperatura ambiente (°C). Defecto 30 °C (factor 1). */
  ambiente?: number | undefined;
  /** Conductores portadores de corriente en la canalización. Defecto 3 (sin ajuste). */
  portadores?: number | undefined;
  /** Carga continua (3 h o más) o motor: la ampacidad se compara con 1,25 · I. */
  continua?: boolean | undefined;
  /** Calibre que se quiere comprobar («8», «1/0», «250»), además del mínimo. */
  calibre?: string | undefined;
}

/** Un calibre con los datos de las tablas que usa la calculadora (Ω/km y A). */
export interface Conductor {
  /** Como en las Tablas 8 y 9: «12», «1/0», «250». */
  clave: string;
  /** Como en la Tabla 310.16: «12 AWG», «250 kcmil». */
  nombre: string;
  /** Sección (Tabla 8), mm². */
  mm2: number | null;
  /** Resistencia en c.c. a 75 °C (Tabla 8). */
  rcc: Record<Material, number | null>;
  /** Resistencia en c.a. a 75 °C por tipo de tubo (Tabla 9); null si la Tabla 9 no trae el calibre. */
  rca: Record<Material, Record<Tubo, number | null>> | null;
  /** Reactancia X_L: tubo no magnético (PVC o aluminio) y tubo de acero (Tabla 9). */
  xl: { noMagnetico: number | null; acero: number | null } | null;
  /** Ampacidad (Tabla 310.16) en las columnas de 60, 75 y 90 °C. */
  amp: Record<Material, [number | null, number | null, number | null]>;
  /** Máximo del dispositivo de protección según 240.4(D), si el calibre lo tiene. */
  maxProteccion: Partial<Record<Material, number>>;
}

export interface RangoFactor {
  /** Temperatura ambiente (°C) o número de conductores; max null = «y más». */
  min: number;
  max: number | null;
  texto: string;
}

export interface DatosCaida {
  conductores: Conductor[];
  /** Factores de corrección por temperatura ambiente (60, 75 y 90 °C). */
  temperatura: Array<RangoFactor & { f: [number | null, number | null, number | null] }>;
  /** Porcentaje de ajuste por número de conductores portadores de corriente. */
  agrupamiento: Array<RangoFactor & { pct: number }>;
  /** id de tabla → sección del CEN y si el dueño ya la verificó. */
  tablas: Record<string, { seccion: string; verificado: boolean }>;
}

export interface FilaCalibre {
  clave: string;
  nombre: string;
  mm2: number | null;
  /** Resistencia usada (Ω/km): en c.a. (Tabla 9) o en c.c. (Tabla 8). */
  R: number;
  /** Reactancia usada (Ω/km); undefined en el método simplificado. */
  X?: number | undefined;
  /** Impedancia (Ω/km) con la que se calcula la caída. */
  Z: number;
  /** Ampacidad de la Tabla 310.16 en la columna elegida (A). */
  ampTabla: number;
  /** Ampacidad corregida por temperatura y agrupamiento (A). */
  ampCorregida: number;
  /** Máximo de 240.4(D), si aplica (A). */
  maxProteccion?: number | undefined;
  /** min(ampCorregida, maxProteccion) (A). */
  ampUtil: number;
  /** Caída (V) y porcentaje sobre V. */
  dV: number;
  pct: number;
  /** Tensión en la carga (V). */
  Vcarga: number;
  /** Longitud en un sentido con la que la caída llega al límite, en la unidad de la entrada. */
  Lmax: number;
  cumpleAmp: boolean;
  cumpleCaida: boolean;
}

export interface PasoCalculo {
  titulo: string;
  /** HTML corto y seguro (solo <sub>, <sup>, <i>, <strong>): lo genera esta biblioteca, nunca la persona. */
  html: string;
  nota?: string | undefined;
}

export interface ResultadoCaida {
  ok: true;
  sistema: Sistema;
  metodo: Metodo;
  material: Material;
  tubo: Tubo;
  columna: Columna;
  V: number;
  /** Corriente de la carga (A). */
  I: number;
  /** Corriente con la que se compara la ampacidad (1,25 · I si es continua). */
  Iamp: number;
  fp?: number | undefined;
  /** Longitud en un sentido, en m. */
  Lm: number;
  L: number;
  unidad: UnidadLongitud;
  limite: number;
  /** Factor del sistema: 2 o √3. */
  k: number;
  ft: number;
  fa: number;
  ambiente: number;
  portadores: number;
  /** Todos los calibres evaluados, de menor a mayor. */
  filas: FilaCalibre[];
  /** Calibre más pequeño que cumple la ampacidad. */
  porAmpacidad?: FilaCalibre | undefined;
  /** Calibre más pequeño que cumple la caída. */
  porCaida?: FilaCalibre | undefined;
  /** Calibre más pequeño que cumple las dos condiciones (el resultado). */
  recomendado?: FilaCalibre | undefined;
  /** Calibre que pidió comprobar la persona. */
  comprobado?: FilaCalibre | undefined;
  /** Caída con la Tabla 9 del calibre recomendado, para comparar cuando se usa el método simplificado (%). */
  pctTabla9?: number | undefined;
  pasos: PasoCalculo[];
  avisos: string[];
}

export interface FalloCaida {
  ok: false;
  /** Campos con un valor fuera de rango (mensaje para la persona). */
  errores: Partial<Record<Campo, string>>;
  /** Campos obligatorios vacíos. */
  faltan: Campo[];
}

/* ------------------------------------------------------------------ tablas */

/** Ids de las tablas de src/data/tablas que usa la calculadora (van en `tablas` del frontmatter). */
export const TABLAS = {
  tabla8: 'cen-cap9-tabla-8',
  tabla9: 'cen-cap9-tabla-9',
  ampacidad: 'cen-310-16',
  temperatura: 'cen-310-16-correccion-temperatura',
  agrupamiento: 'cen-310-15-b-2-a',
  pequenos: 'cen-240-4-d',
} as const;

type Celda = string | number | null;

/** Subconjunto del JSON de una tabla de src/data/tablas. */
export interface TablaCruda {
  id: string;
  seccion?: string | undefined;
  verificado: boolean;
  filas: ReadonlyArray<Readonly<Record<string, Celda>>>;
}

export type TablasCrudas = Record<keyof typeof TABLAS, TablaCruda>;

const RAIZ3 = Math.sqrt(3);
/** Pies → metros (definición exacta del pie internacional). */
export const METROS_POR_PIE = 0.3048;
export const AMBIENTE_DEFECTO = 30;
export const PORTADORES_DEFECTO = 3;
export const FACTOR_CONTINUA = 1.25;

const indiceColumna = (c: Columna): 0 | 1 | 2 => (c === 60 ? 0 : c === 75 ? 1 : 2);
const TUBO_COL: Record<Tubo, string> = { pvc: 'pvc', aluminio: 'al', acero: 'acero' };

function num(v: Celda | undefined): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** «12 AWG» → «12»; «250 kcmil» → «250»; «1/0» → «1/0». */
export function claveCalibre(texto: string): string {
  return texto.replace(/\s*(AWG|kcmil)\s*$/i, '').trim();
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

function exigir(t: TablaCruda | undefined, id: string): TablaCruda {
  if (!t || t.id !== id) throw new Error(`C06: se esperaba la tabla «${id}» y llegó «${t?.id ?? 'nada'}».`);
  if (!Array.isArray(t.filas) || t.filas.length === 0) throw new Error(`C06: la tabla «${id}» no tiene filas.`);
  return t;
}

/**
 * Reúne en una estructura compacta lo que la calculadora necesita de las seis tablas (solo números).
 * Lanza Error si falta una tabla o una columna: así el build se detiene en lugar de calcular con huecos.
 */
export function compactarTablas(crudas: TablasCrudas): DatosCaida {
  const t8 = exigir(crudas.tabla8, TABLAS.tabla8);
  const t9 = exigir(crudas.tabla9, TABLAS.tabla9);
  const t16 = exigir(crudas.ampacidad, TABLAS.ampacidad);
  const tT = exigir(crudas.temperatura, TABLAS.temperatura);
  const tA = exigir(crudas.agrupamiento, TABLAS.agrupamiento);
  const tP = exigir(crudas.pequenos, TABLAS.pequenos);

  const por = (t: TablaCruda, col: string): Map<string, Readonly<Record<string, Celda>>> =>
    new Map(t.filas.map((f) => [claveCalibre(String(f[col] ?? '')), f]));
  const f8 = por(t8, 'calibre');
  const f9 = por(t9, 'calibre');

  const conductores: Conductor[] = [];
  for (const fa of t16.filas) {
    const nombre = String(fa['calibre'] ?? '').trim();
    const clave = claveCalibre(nombre);
    const r8 = f8.get(clave);
    if (!r8) continue; // sin resistencia no hay caída que calcular
    const r9 = f9.get(clave);
    const rcaDe = (m: Material): Record<Tubo, number | null> => ({
      pvc: num(r9?.[`r_${m}_${TUBO_COL.pvc}`]),
      aluminio: num(r9?.[`r_${m}_${TUBO_COL.aluminio}`]),
      acero: num(r9?.[`r_${m}_${TUBO_COL.acero}`]),
    });
    const maxProteccion: Partial<Record<Material, number>> = {};
    for (const p of tP.filas) {
      if (claveCalibre(String(p['calibre'] ?? '')) !== clave) continue;
      const v = num(p['maximo_a']);
      if (v === null) continue;
      if (p['material'] === 'cobre') maxProteccion.cu = v;
      else if (p['material'] === 'aluminio') maxProteccion.al = v;
    }
    conductores.push({
      clave,
      nombre,
      mm2: num(r8['area_mm2']),
      rcc: { cu: num(r8['cu_ohm_km']), al: num(r8['al_ohm_km']) },
      rca: r9 ? { cu: rcaDe('cu'), al: rcaDe('al') } : null,
      xl: r9 ? { noMagnetico: num(r9['xl_pvc_al']), acero: num(r9['xl_acero']) } : null,
      amp: {
        cu: [num(fa['cu60']), num(fa['cu75']), num(fa['cu90'])],
        al: [num(fa['al60']), num(fa['al75']), num(fa['al90'])],
      },
      maxProteccion,
    });
  }
  if (conductores.length < 10) throw new Error('C06: las Tablas 8 y 310.16 no comparten calibres suficientes.');
  if (!conductores.some((c) => c.rca !== null)) throw new Error('C06: la Tabla 9 no aporta ningún calibre.');

  const temperatura = tT.filas.map((f) => {
    const texto = String(f['rango'] ?? '');
    return { ...leerRango(texto), texto, f: [num(f['f60']), num(f['f75']), num(f['f90'])] as [number | null, number | null, number | null] };
  });
  const agrupamiento = tA.filas.map((f) => {
    const texto = String(f['conductores'] ?? '');
    const pct = num(f['porcentaje']);
    if (pct === null) throw new Error(`C06: porcentaje vacío en ${TABLAS.agrupamiento} (${texto}).`);
    return { ...leerRango(texto), texto, pct };
  });
  temperatura.sort((a, b) => a.min - b.min);
  agrupamiento.sort((a, b) => a.min - b.min);

  const tablas: DatosCaida['tablas'] = {};
  for (const t of [t8, t9, t16, tT, tA, tP]) tablas[t.id] = { seccion: t.seccion ?? '', verificado: t.verificado === true };
  return { conductores, temperatura, agrupamiento, tablas };
}

/* ------------------------------------------------------------------ fórmulas */

/** Factor del sistema: 2 en monofásico (ida y vuelta), √3 en trifásico. */
export function factorSistema(s: Sistema): number {
  return s === 'tri' ? RAIZ3 : 2;
}

/** Corriente (A) de una carga de P (kW) con FP a la tensión V (V). */
export function corrienteDesdePotencia(s: Sistema, P: number, V: number, fp: number): number {
  return (P * 1000) / ((s === 'tri' ? RAIZ3 : 1) * V * fp);
}

/** Impedancia eficaz (Ω/km): Z_ef = R · FP + X_L · sen(arccos FP). */
export function impedanciaEficaz(R: number, X: number, fp: number): number {
  return R * fp + X * Math.sqrt(Math.max(0, 1 - fp * fp));
}

/** Caída de tensión (V): k · I · L · Z, con L en m y Z en Ω/km. */
export function caidaTension(s: Sistema, I: number, Lm: number, Z: number): number {
  return (factorSistema(s) * I * Lm * Z) / 1000;
}

/** Longitud en un sentido (m) con la que la caída llega a `limite` %: (limite/100 · V) / (k · I · Z/1000). */
export function longitudMaxima(s: Sistema, V: number, I: number, Z: number, limite: number): number {
  return ((limite / 100) * V * 1000) / (factorSistema(s) * I * Z);
}

/** Factor de corrección por temperatura ambiente; undefined si fuera de tabla, null si no se permite. */
export function factorTemperatura(d: DatosCaida, ambiente: number, columna: Columna): { f: number | null; texto: string } | undefined {
  const filas = d.temperatura;
  if (filas.length === 0) return undefined;
  const primera = filas[0]!;
  if (ambiente < primera.min) return { f: primera.f[indiceColumna(columna)] ?? null, texto: primera.texto };
  // Rangos de grados enteros: 30,4 °C cae en «31–35» (lado seguro).
  const fila = filas.find((r) => r.max === null || ambiente <= r.max);
  return fila ? { f: fila.f[indiceColumna(columna)] ?? null, texto: fila.texto } : undefined;
}

/** Porcentaje de ajuste por agrupamiento (100 con 3 o menos portadores). */
export function factorAgrupamiento(d: DatosCaida, portadores: number): { pct: number; texto: string } {
  const fila = d.agrupamiento.find((r) => portadores >= r.min && (r.max === null || portadores <= r.max));
  if (fila) return { pct: fila.pct, texto: fila.texto };
  return { pct: 100, texto: `${portadores}` };
}

/** Calibres disponibles para el material y el método (los que tienen datos en las tablas). */
export function calibresDisponibles(d: DatosCaida, material: Material, metodo: Metodo): Conductor[] {
  return d.conductores.filter((c) => {
    if (c.rcc[material] === null) return false;
    if (!c.amp[material].some((a) => a !== null)) return false;
    if (metodo === 'tabla9') return c.rca !== null && c.xl !== null && c.rca[material].pvc !== null;
    return true;
  });
}

/* ------------------------------------------------------------------ lectura y formato */

/**
 * Lee un número escrito por la persona (coma o punto decimal, unidad al final).
 * Devuelve undefined si el texto está vacío y null si no es un número.
 */
export function leerCampo(texto: string): number | null | undefined {
  if (texto.trim() === '') return undefined;
  return leerNumero(texto);
}

/** Como leerCampo, pero «85 %» se lee como 0,85. */
export function leerFP(texto: string): number | null | undefined {
  const v = leerCampo(texto);
  if (v === undefined || v === null) return v;
  return /%\s*$/.test(texto) ? v / 100 : v;
}

const MENOS = '−';

/** Número con `d` decimales fijos y coma decimal: fijo(2.677, 2) → «2,68». */
export function fijo(x: number, d: number): string {
  return formatearNumero(x, { decimales: d }).replace(/^-/, MENOS);
}

/** Número con `n` cifras significativas, sin ceros sobrantes: cifras(0.970776) → «0,9708». */
export function cifras(x: number, n = 4): string {
  if (x === 0 || !Number.isFinite(x)) return fijo(x, 0);
  const d = Math.min(6, Math.max(0, n - 1 - Math.floor(Math.log10(Math.abs(x)))));
  const s = fijo(x, d);
  return s.includes(',') ? s.replace(/0+$/, '').replace(/,$/, '') : s;
}

/** Valor tal como está en la tabla, con coma decimal: 1.02 → «1,02». */
export function deTabla(x: number): string {
  return formatearNumero(x);
}

/**
 * Porcentaje con 1 decimal; con 2 si al redondear quedaría igual al límite sin serlo
 * (3,04 % con límite 3 % → «3,04 %», para que no parezca que cumple).
 */
export function fmtPct(p: number, limite?: number): string {
  let s = fijo(p, 1);
  if (limite !== undefined && s === fijo(limite, 1) && Math.abs(p - limite) > 1e-9) s = fijo(p, 2);
  return `${s} %`;
}

/** Corriente a 0,1 A: «63,7 A». */
export function fmtCorriente(I: number): string {
  return `${fijo(I, 1)} A`;
}

/** Tensión: «12,85 V» (2 decimales hasta 100 V, 1 decimal por encima). */
export function fmtTension(V: number): string {
  return `${fijo(V, Math.abs(V) < 100 ? 2 : 1)} V`;
}

/** Longitud: «134 m», «12,5 m». */
export function fmtLongitud(L: number, u: UnidadLongitud): string {
  return `${L >= 100 ? fijo(L, 0) : cifras(L, 3)} ${u}`;
}

export const NOMBRE_SISTEMA: Record<Sistema, string> = {
  mono2: 'monofásico de 2 hilos',
  mono3: 'monofásico de 3 hilos 120/240 V',
  tri: 'trifásico',
};
export const NOMBRE_TUBO: Record<Tubo, string> = { pvc: 'tubo de PVC', aluminio: 'tubo de aluminio', acero: 'tubo de acero' };
export const NOMBRE_MATERIAL: Record<Material, string> = { cu: 'cobre', al: 'aluminio' };

const NOMBRE_CAMPO: Record<Campo, string> = {
  V: 'la tensión',
  I: 'la corriente',
  P: 'la potencia',
  fp: 'el factor de potencia',
  L: 'la longitud',
  ambiente: 'la temperatura ambiente',
  portadores: 'el número de conductores portadores',
  calibre: 'el calibre a comprobar',
};

/** Nombre del campo para mensajes («la tensión»). */
export function nombreCampo(c: Campo): string {
  return NOMBRE_CAMPO[c];
}

/* ------------------------------------------------------------------ cálculo completo */

function validar(e: EntradaCaida, d: DatosCaida): FalloCaida | null {
  const errores: Partial<Record<Campo, string>> = {};
  const faltan: Campo[] = [];
  const positivo = (c: Campo, v: number | undefined, obligatorio: boolean): void => {
    if (v === undefined || Number.isNaN(v)) {
      if (obligatorio) faltan.push(c);
      return;
    }
    if (!Number.isFinite(v) || v <= 0) errores[c] = `Escribe ${NOMBRE_CAMPO[c]} como un número mayor que 0.`;
  };
  positivo('V', e.V, true);
  if (e.V !== undefined && e.V > 0 && e.V < 12) errores.V = 'La tensión parece muy baja: escríbela en voltios (por ejemplo, 120, 240 o 480).';
  if (e.modo === 'corriente') positivo('I', e.I, true);
  else positivo('P', e.P, true);
  const fpNecesario = e.metodo === 'tabla9' || e.modo === 'potencia';
  if (e.fp === undefined || Number.isNaN(e.fp)) {
    if (fpNecesario) faltan.push('fp');
  } else if (!(e.fp > 0 && e.fp <= 1)) {
    errores.fp = 'El FP va de 0 a 1 (por ejemplo, 0,85). Si lo tienes en porcentaje, escribe «85 %».';
  }
  positivo('L', e.L, true);
  if (e.ambiente !== undefined && !Number.isNaN(e.ambiente)) {
    const ft = factorTemperatura(d, e.ambiente, e.columna);
    if (!Number.isFinite(e.ambiente) || e.ambiente < 0 || ft === undefined) {
      errores.ambiente = 'La tabla de corrección llega hasta 80 °C: escribe una temperatura ambiente entre 0 y 80 °C.';
    } else if (ft.f === null) {
      errores.ambiente = `Con la columna de ${e.columna} °C la tabla no permite trabajar a ${cifras(e.ambiente, 3)} °C de ambiente: elige un conductor y terminales de mayor temperatura.`;
    }
  }
  if (e.portadores !== undefined && !Number.isNaN(e.portadores)) {
    if (!(Number.isInteger(e.portadores) && e.portadores >= 1 && e.portadores <= 200)) {
      errores.portadores = 'Escribe un número entero de conductores (por ejemplo, 3).';
    }
  }
  if (e.calibre && !d.conductores.some((c) => c.clave === e.calibre)) errores.calibre = 'Ese calibre no está en las tablas.';
  return Object.keys(errores).length || faltan.length ? { ok: false, errores, faltan } : null;
}

const sub = (s: string): string => `<sub>${s}</sub>`;
const it = (s: string): string => `<i>${s}</i>`;

/**
 * Calcula la corriente, la caída de cada calibre disponible y el calibre más pequeño que cumple la ampacidad
 * y la caída. Si se indica `calibre`, también lo comprueba. No lanza.
 */
export function calcularCaida(e: EntradaCaida, d: DatosCaida): ResultadoCaida | FalloCaida {
  const fallo = validar(e, d);
  if (fallo) return fallo;
  const s = e.sistema;
  const V = e.V as number;
  const k = factorSistema(s);
  const kTxt = s === 'tri' ? '√3' : '2';
  const vNom = s === 'tri' ? `${it('V')}${sub('L')}` : it('V');
  const unidad: UnidadLongitud = e.unidad ?? 'm';
  const L = e.L as number;
  const Lm = unidad === 'ft' ? L * METROS_POR_PIE : L;
  const fp = e.fp;
  const sen = fp !== undefined ? Math.sqrt(Math.max(0, 1 - fp * fp)) : 0;
  const ambiente = e.ambiente ?? AMBIENTE_DEFECTO;
  const portadores = e.portadores ?? PORTADORES_DEFECTO;
  const pasos: PasoCalculo[] = [];
  const avisos: string[] = [];
  const mat = NOMBRE_MATERIAL[e.material];

  // 1. Corriente
  let I: number;
  if (e.modo === 'potencia') {
    const P = e.P as number;
    I = corrienteDesdePotencia(s, P, V, fp as number);
    const raiz = s === 'tri' ? '√3 · ' : '';
    pasos.push({
      titulo: 'Corriente de la carga',
      html:
        `${it('I')} = ${it('P')} / (${raiz}${vNom} · FP) = ${cifras(P * 1000, 6)} W / (${raiz}${cifras(V, 6)} V · ${cifras(fp as number, 3)}) ` +
        `= <strong>${fmtCorriente(I)}</strong>`,
      nota: s === 'mono3' ? 'Con la carga repartida por igual entre L1 y L2, cada fase lleva esa corriente y el neutro casi nada.' : undefined,
    });
  } else {
    I = e.I as number;
    pasos.push({ titulo: 'Corriente de la carga', html: `${it('I')} = <strong>${cifras(I, 6)} A</strong> (dato)` });
  }

  // 2. Ampacidad requerida y factores
  const Iamp = e.continua ? FACTOR_CONTINUA * I : I;
  const ftInfo = factorTemperatura(d, ambiente, e.columna);
  const ft = ftInfo?.f ?? 1;
  const faInfo = factorAgrupamiento(d, portadores);
  const fa = faInfo.pct / 100;
  const factores: string[] = [];
  if (ft !== 1 || ambiente !== AMBIENTE_DEFECTO) {
    factores.push(`${it('F')}${sub('t')} = ${deTabla(ft)} (ambiente de ${cifras(ambiente, 3)} °C, rango ${ftInfo?.texto ?? ''} °C, columna de ${e.columna} °C)`);
  }
  if (fa !== 1) factores.push(`${it('F')}${sub('a')} = ${deTabla(faInfo.pct)} % (${portadores} conductores portadores, rango ${faInfo.texto})`);
  pasos.push({
    titulo: 'Corriente para la ampacidad',
    html:
      (e.continua
        ? `${it('I')}${sub('amp')} = 1,25 · ${it('I')} = 1,25 · ${fmtCorriente(I)} = <strong>${fmtCorriente(Iamp)}</strong>`
        : `${it('I')}${sub('amp')} = ${it('I')} = <strong>${fmtCorriente(Iamp)}</strong>`) +
      (factores.length ? `; ${factores.join('; ')}` : '; sin factores de corrección (30 °C y hasta 3 portadores)'),
    nota: e.continua ? 'Carga continua o motor: el conductor se elige con el 125 % de la corriente.' : undefined,
  });

  // 3. Evaluar cada calibre
  const disponibles = calibresDisponibles(d, e.material, e.metodo);
  const filas: FilaCalibre[] = [];
  for (const c of disponibles) {
    const ampTabla = c.amp[e.material][indiceColumna(e.columna)];
    if (ampTabla === null || ampTabla === undefined) continue;
    let R: number;
    let X: number | undefined;
    let Z: number;
    if (e.metodo === 'tabla9') {
      const r = c.rca?.[e.material][e.tubo];
      const x = e.tubo === 'acero' ? c.xl?.acero : c.xl?.noMagnetico;
      if (r === null || r === undefined || x === null || x === undefined) continue;
      R = r;
      X = x;
      Z = impedanciaEficaz(r, x, fp as number);
    } else {
      R = c.rcc[e.material] as number;
      Z = R;
    }
    const ampCorregida = ampTabla * ft * fa;
    const maxProteccion = c.maxProteccion[e.material];
    const ampUtil = maxProteccion !== undefined ? Math.min(ampCorregida, maxProteccion) : ampCorregida;
    const dV = caidaTension(s, I, Lm, Z);
    const pct = (dV / V) * 100;
    const LmaxM = longitudMaxima(s, V, I, Z, e.limite);
    filas.push({
      clave: c.clave,
      nombre: c.nombre,
      mm2: c.mm2,
      R,
      X,
      Z,
      ampTabla,
      ampCorregida,
      maxProteccion,
      ampUtil,
      dV,
      pct,
      Vcarga: V - dV,
      Lmax: unidad === 'ft' ? LmaxM / METROS_POR_PIE : LmaxM,
      cumpleAmp: ampUtil >= Iamp - 1e-9,
      cumpleCaida: pct <= e.limite + 1e-9,
    });
  }

  const porAmpacidad = filas.find((f) => f.cumpleAmp);
  const porCaida = filas.find((f) => f.cumpleCaida);
  const recomendado = filas.find((f) => f.cumpleAmp && f.cumpleCaida);
  const comprobado = e.calibre ? filas.find((f) => f.clave === e.calibre) : undefined;

  const ampTexto = (f: FilaCalibre): string => {
    let t = `${cifras(f.ampTabla, 4)} A`;
    if (ft !== 1) t += ` · ${deTabla(ft)}`;
    if (fa !== 1) t += ` · ${deTabla(fa)}`;
    if (ft !== 1 || fa !== 1) t += ` = ${cifras(f.ampCorregida, 4)} A`;
    if (f.maxProteccion !== undefined && f.maxProteccion < f.ampCorregida) t += `, limitada a ${cifras(f.maxProteccion, 4)} A por 240.4(D)`;
    return t;
  };

  // 3a. Calibre por ampacidad
  if (porAmpacidad) {
    const i = filas.indexOf(porAmpacidad);
    const anterior = i > 0 ? filas[i - 1] : undefined;
    pasos.push({
      titulo: 'Calibre por ampacidad (Tabla 310.16)',
      html:
        (anterior ? `${anterior.nombre}: ${ampTexto(anterior)} &lt; ${fmtCorriente(Iamp)} (no alcanza). ` : '') +
        `${porAmpacidad.nombre}: ${ampTexto(porAmpacidad)} ≥ ${fmtCorriente(Iamp)} → <strong>${porAmpacidad.nombre}</strong>`,
      nota: `Columna de ${e.columna} °C, ${mat}.`,
    });
  } else {
    pasos.push({
      titulo: 'Calibre por ampacidad (Tabla 310.16)',
      html: `Ningún calibre de la tabla, hasta ${filas.at(-1)?.nombre ?? '1000 kcmil'}, llega a ${fmtCorriente(Iamp)}.`,
    });
  }

  // 3b. Caída del calibre por ampacidad y, si no cumple, del que sí
  const pasoZ = (f: FilaCalibre): string =>
    e.metodo === 'tabla9'
      ? `${it('Z')}${sub('ef')} = ${it('R')} · cos φ + ${it('X')}${sub('L')} · sen φ = ${deTabla(f.R)} · ${cifras(fp as number, 3)} + ${deTabla(f.X as number)} · ${fijo(sen, 4)} = <strong>${cifras(f.Z, 4)} Ω/km</strong>`
      : `${it('Z')} = ${it('R')}${sub('cc')} = <strong>${deTabla(f.R)} Ω/km</strong> (Tabla 8, ${mat}, 75 °C)`;
  const Ltxt = `${cifras(Lm / 1000, 4)} km`;
  const zNom = e.metodo === 'tabla9' ? `${it('Z')}${sub('ef')}` : it('Z');
  const pasoDV = (f: FilaCalibre): string =>
    `Δ${it('V')} = ${kTxt} · ${it('I')} · ${it('L')} · ${zNom} = ${kTxt} · ${fmtCorriente(I)} · ${Ltxt} · ${cifras(f.Z, 4)} Ω/km = ` +
    `<strong>${fmtTension(f.dV)}</strong> → ${fmtTension(f.dV)} / ${cifras(V, 6)} V · 100 = <strong>${fmtPct(f.pct, e.limite)}</strong> ` +
    (f.cumpleCaida ? `≤ ${cifras(e.limite, 3)} %: cumple` : `&gt; ${cifras(e.limite, 3)} %: no cumple`);
  if (unidad === 'ft') {
    pasos.push({ titulo: 'Longitud en metros', html: `${it('L')} = ${cifras(L, 6)} ft · 0,3048 = <strong>${cifras(Lm, 5)} m</strong>` });
  }
  if (e.metodo === 'tabla9' && fp !== undefined) {
    pasos.push({
      titulo: 'Ángulo de la carga',
      html: `cos φ = FP = ${cifras(fp, 3)}; sen φ = √(1 − ${cifras(fp, 3)}²) = <strong>${fijo(sen, 4)}</strong>`,
    });
  }
  const mostrados = new Set<FilaCalibre>();
  const pasoCalibre = (f: FilaCalibre, titulo: string): void => {
    if (mostrados.has(f)) return;
    mostrados.add(f);
    pasos.push({
      titulo,
      html: `${pasoZ(f)}<br />${pasoDV(f)}`,
      nota:
        e.metodo === 'tabla9'
          ? `${it('R')} y ${it('X')}${sub('L')} de la Tabla 9 (${mat}, ${NOMBRE_TUBO[e.tubo]}, 75 °C, Ω/km al neutro).`
          : undefined,
    });
  };
  if (porAmpacidad) pasoCalibre(porAmpacidad, `Caída con ${porAmpacidad.nombre}`);
  if (recomendado && recomendado !== porAmpacidad) {
    const i = filas.indexOf(recomendado);
    const anterior = filas[i - 1];
    if (anterior && anterior !== porAmpacidad && anterior.cumpleAmp) pasoCalibre(anterior, `Caída con ${anterior.nombre}`);
    pasoCalibre(recomendado, `Caída con ${recomendado.nombre}`);
  }

  // 4. Resultado
  if (recomendado) {
    pasos.push({
      titulo: 'Calibre mínimo',
      html:
        `<strong>${recomendado.nombre}</strong>: ampacidad útil ${cifras(recomendado.ampUtil, 4)} A ≥ ${fmtCorriente(Iamp)} y caída ${fmtPct(recomendado.pct, e.limite)} ≤ ${cifras(e.limite, 3)} %. ` +
        `Tensión en la carga: ${vNom} − Δ${it('V')} = ${fmtTension(recomendado.Vcarga)}.`,
      nota:
        recomendado !== porAmpacidad
          ? 'Manda la caída de tensión: el calibre que bastaba por ampacidad deja una caída mayor que el límite.'
          : 'Manda la ampacidad: el calibre que aguanta la corriente ya deja la caída dentro del límite.',
    });
  }
  if (comprobado && comprobado !== recomendado) pasoCalibre(comprobado, `Calibre comprobado: ${comprobado.nombre}`);

  // Avisos
  if (!recomendado) {
    avisos.push(
      porAmpacidad
        ? `Ningún calibre hasta ${filas.at(-1)?.nombre ?? '1000 kcmil'} deja la caída en ${cifras(e.limite, 3)} % o menos. Acorta el recorrido, sube la tensión de distribución o usa conductores en paralelo (esta calculadora no los calcula).`
        : `Ningún calibre de la tabla tiene ampacidad suficiente para ${fmtCorriente(Iamp)}: hacen falta conductores en paralelo, que esta calculadora no calcula.`,
    );
  }
  if (comprobado && comprobado !== recomendado) {
    if (!comprobado.cumpleAmp) avisos.push(`El ${comprobado.nombre} no tiene ampacidad suficiente: ${cifras(comprobado.ampUtil, 4)} A frente a ${fmtCorriente(Iamp)} necesarios.`);
    if (!comprobado.cumpleCaida) avisos.push(`Con el ${comprobado.nombre} la caída es ${fmtPct(comprobado.pct, e.limite)}, mayor que el ${cifras(e.limite, 3)} % recomendado.`);
  }
  if (s === 'mono3') {
    avisos.push('Supone la carga repartida por igual entre L1 y L2. Si casi toda va entre una fase y el neutro a 120 V, calcula como monofásico de 2 hilos a 120 V.');
  }
  if (V > 600) avisos.push('Las Tablas 8 y 9 son para cables de 600 V: en media tensión usa los datos del fabricante del cable.');
  let pctTabla9: number | undefined;
  if (e.metodo === 'simplificado' && recomendado && fp !== undefined && fp < 1) {
    const c = d.conductores.find((x) => x.clave === recomendado.clave);
    const r = c?.rca?.[e.material][e.tubo];
    const x = e.tubo === 'acero' ? c?.xl?.acero : c?.xl?.noMagnetico;
    if (r !== null && r !== undefined && x !== null && x !== undefined) {
      pctTabla9 = (caidaTension(s, I, Lm, impedanciaEficaz(r, x, fp)) / V) * 100;
      if (pctTabla9 > recomendado.pct * 1.05) {
        avisos.push(
          `El método simplificado ignora la reactancia: con la Tabla 9 el ${recomendado.nombre} da ${fmtPct(pctTabla9, e.limite)} y no ${fmtPct(recomendado.pct, e.limite)}. En calibres grandes usa el método de la Tabla 9.`,
        );
      }
    }
  }
  const primeraT = d.temperatura[0];
  if (primeraT && ambiente < primeraT.min) {
    avisos.push(`La tabla de corrección empieza en ${primeraT.texto} °C: para ${cifras(ambiente, 3)} °C se usa el factor de ese rango.`);
  }

  return {
    ok: true,
    sistema: s,
    metodo: e.metodo,
    material: e.material,
    tubo: e.tubo,
    columna: e.columna,
    V,
    I,
    Iamp,
    fp,
    Lm,
    L,
    unidad,
    limite: e.limite,
    k,
    ft,
    fa,
    ambiente,
    portadores,
    filas,
    porAmpacidad,
    porCaida,
    recomendado,
    comprobado,
    pctTabla9,
    pasos,
    avisos,
  };
}
