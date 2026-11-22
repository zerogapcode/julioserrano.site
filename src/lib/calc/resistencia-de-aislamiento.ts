/**
 * C10 «Resistencia de aislamiento e índice de polarización» — lógica pura (Node y navegador).
 *
 * Prueba de aislamiento de máquinas rotativas (motores y generadores de 750 W o más) según IEEE 43:
 *   1. Tensión de prueba recomendada: fila de la «tension-prueba» (IEEE 43-2013, Tabla 1) según la tensión
 *      nominal del devanado; se compara con la que se aplicó.
 *   2. Corrección a 40 °C con la regla aproximada de IEEE 43-2000 (la IR se reduce a la mitad por cada 10 °C):
 *      K_T = 0,5^((40 − T)/10); R40 = K_T · IR1.
 *   3. Mínimo de IR1 corregida («ir-minimo», Tabla 4) según el tipo de devanado: valor fijo o «kV + 1».
 *   4. Índice de polarización IP = IR10 / IR1 (sin corrección: K_T se cancela) frente al mínimo de la clase
 *      térmica («ip-minimo», Tabla 3). Si R40 supera el límite de la nota de la cláusula 12.2.2, el IP no se
 *      usa como criterio.
 *
 * TODOS los valores de tabla vienen de src/data/tablas/ieee-43-aislamiento.json, que el componente (o la prueba)
 * importa y pasa por `prepararDatos()`. Este módulo no importa JSON: el navegador recibe solo los datos compactos.
 * La temperatura de referencia (40 °C) y el intervalo de la regla de la mitad (10 °C) son la fórmula escrita en
 * las notas de la tabla (no una fila): van como constantes con nombre y la prueba comprueba que coinciden.
 */
import { formatearNumero, leerNumero } from '../markdown/numeros.ts';

/* ------------------------------------------------------------------ tablas usadas */

/** Tablas de src/data/tablas que usa la calculadora (deben ir TODAS en el frontmatter `tablas`). */
export const TABLAS_C10 = ['ieee-43-aislamiento'] as const;
export type IdTablaC10 = (typeof TABLAS_C10)[number];

/** Subconjunto del esquema de tabla (src/lib/content/schemas.ts → tablaSchema) que hace falta aquí. */
export interface TablaFuente {
  id: string;
  norma?: string | undefined;
  columnas: readonly { id: string; titulo?: string | undefined }[];
  filas: readonly Readonly<Record<string, string | number | null>>[];
  notas?: readonly string[] | undefined;
  verificado: boolean;
}
export type TablasFuente = Readonly<Record<IdTablaC10, TablaFuente>>;

/* ------------------------------------------------------------------ reglas (fórmula de las notas, no filas) */

/** Temperatura a la que están referidos los mínimos de IR (°C). */
export const T_REF = 40;
/** Regla aproximada: la IR se reduce a la mitad por cada PASO_MITAD °C de aumento. */
export const PASO_MITAD = 10;

/* Límites de sensatez de la calculadora (no son valores de la norma). */
/** Diferencia con 40 °C desde la que se avisa de que la corrección es grande (°C). */
export const DIF_GRANDE = 30;
export const T_MIN = -20;
export const T_MAX = 150;
/** Por debajo de esta tensión nominal se sospecha que se escribió en kV (V). */
export const V_SOSPECHOSA = 100;

/* ------------------------------------------------------------------ tipos */

/** Fila de la «ir-minimo»: clave de la tabla = `ir-${TipoDevanado}`. */
export type TipoDevanado = 'aleatorio-bt' | 'preformadas-ca' | 'antes-1970';
export const TIPOS_DEVANADO: readonly TipoDevanado[] = ['aleatorio-bt', 'preformadas-ca', 'antes-1970'];
/** Rótulos cortos para la lista (la condición completa sale de la tabla). */
export const NOMBRE_TIPO: Readonly<Record<TipoDevanado, string>> = {
  'aleatorio-bt': 'Alambre redondo o menos de 1 kV',
  'preformadas-ca': 'Preformado de c.a., después de 1970',
  'antes-1970': 'Anterior a 1970, de campo u otro',
};

export type Unidad = 'MΩ' | 'GΩ';
export type Campo = 'tension' | 'tipo' | 'clase' | 'prueba' | 'temperatura' | 'ir1' | 'ir10';
export const CAMPOS_C10: readonly Campo[] = ['tension', 'tipo', 'clase', 'prueba', 'temperatura', 'ir1', 'ir10'];
/** Campos sin los que no se puede calcular. */
export const OBLIGATORIOS: readonly Campo[] = ['tension', 'temperatura', 'ir1'];

export interface FilaPrueba {
  clave: string;
  condicion: string;
  /** Límite superior de la tensión nominal (V); null = sin límite (fila «> 12 000 V»). */
  hasta: number | null;
  /** true: tensión ≤ hasta; false: tensión menor que hasta (fila «< 1000 V»). */
  incluye: boolean;
  /** Tensión continua de prueba recomendada (V): extremos del rango (iguales si es un solo valor). */
  min: number;
  max: number;
}

export interface FilaMinimo {
  clave: string;
  condicion: string;
  /** Mínimo fijo (MΩ); null si depende de la tensión («kV + 1»). */
  fijo: number | null;
  /** Sumando de «kV + n» (MΩ); null si el mínimo es fijo. */
  sumaKV: number | null;
}

export interface FilaIP {
  clave: string;
  /** Letra de la clase térmica: A, B, F, H. */
  clase: string;
  condicion: string;
  minimo: number;
}

/** Datos compactos (lo único que viaja al navegador). */
export interface DatosC10 {
  /** «IEEE 43-2013». */
  norma: string;
  prueba: FilaPrueba[];
  minimos: Record<TipoDevanado, FilaMinimo>;
  ip: FilaIP[];
  /** Límite de R40 (MΩ) por encima del cual el IP no se usa como criterio (nota de la tabla); null si no está. */
  limiteIP: number | null;
  /** Número de cada parte en IEEE 43-2013 según las notas («Tabla 1»…); «tabla» si no está. */
  numTabla: { prueba: string; minimo: string; ip: string };
  /** Ids de las tablas usadas con verificado:false. */
  sinVerificar: string[];
}

export interface EntradaC10 {
  /** Tensión nominal del devanado (V). */
  tension?: number | undefined;
  tipo: TipoDevanado;
  /** Letra de la clase térmica (A, B, F, H). */
  clase: string;
  /** Tensión continua de prueba aplicada (V). Opcional. */
  prueba?: number | undefined;
  /** Temperatura del devanado durante la prueba (°C). */
  temperatura?: number | undefined;
  /** Lectura a 1 minuto (MΩ). */
  ir1?: number | undefined;
  /** Lectura a 10 minutos (MΩ). Opcional. */
  ir10?: number | undefined;
}

export interface PasoCalculo {
  titulo: string;
  /** HTML corto y seguro (solo <i>, <sub>, <sup>, <strong>): lo genera esta biblioteca, nunca la persona. */
  html: string;
  nota?: string | undefined;
}

export interface ResultadoIP {
  valor: number;
  minimo: number;
  fila: FilaIP;
  /** false si R40 supera el límite: el IP se muestra pero no cuenta en el veredicto. */
  aplica: boolean;
  cumple: boolean;
}

export type EstadoPrueba = 'baja' | 'ok' | 'alta';

export interface ResultadoC10 {
  ok: true;
  tension: number;
  tipo: TipoDevanado;
  clase: string;
  temperatura: number;
  ir1: number;
  ir10?: number | undefined;
  prueba?: number | undefined;
  filaPrueba: FilaPrueba;
  /** Comparación de la tensión aplicada con la recomendada; undefined si no se escribió. */
  estadoPrueba?: EstadoPrueba | undefined;
  /** Factor de corrección a 40 °C. */
  kT: number;
  /** IR1 corregida a 40 °C (MΩ). */
  r40: number;
  filaMinimo: FilaMinimo;
  /** Mínimo recomendado de R40 (MΩ). */
  minimo: number;
  cumpleIR: boolean;
  /** undefined sin lectura a 10 min. */
  ip?: ResultadoIP | undefined;
  veredicto: 'cumple' | 'no-cumple';
  pasos: PasoCalculo[];
  avisos: string[];
}

export interface FalloC10 {
  ok: false;
  /** Valores que no se pueden usar. */
  errores: Partial<Record<Campo, string>>;
  /** Campos obligatorios vacíos. */
  faltan: Campo[];
}

/* ------------------------------------------------------------------ utilidades */

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Quita el ruido de coma flotante antes de comparar o mostrar (4,16 + 1 = 5,16 exacto). */
const limpio = (x: number): number => Math.round(x * 1e9) / 1e9;

/** Número con signo menos tipográfico: −5. */
const fmtN = (x: number): string => formatearNumero(limpio(x)).replace(/^-/, '−');

/** 3 cifras significativas: 60 → «60»; 0,8754 → «0,875»; 12 534 → «12 500». */
export function fmt3(x: number): string {
  return formatearNumero(Number(x.toPrecision(3))).replace(/^-/, '−');
}

/** Factor de corrección con 4 cifras significativas: 0,353553 → «0,3536»; 0,5 → «0,5». */
export function fmtK(x: number): string {
  return formatearNumero(Number(x.toPrecision(4)));
}

/**
 * Valor que se compara con un mínimo: 3 cifras significativas, o más si el redondeo lo hiciera parecer del otro
 * lado del mínimo (4,996 frente a 5 → «4,996», no «5»).
 */
export function fmtVs(x: number, minimo: number): string {
  const lado = limpio(x) >= limpio(minimo);
  for (let p = 3; p <= 12; p++) {
    const y = Number(x.toPrecision(p));
    if ((limpio(y) >= limpio(minimo)) === lado) return formatearNumero(y);
  }
  return formatearNumero(x);
}

/** Resistencia en MΩ con su equivalente en GΩ desde 1000 MΩ: «60 MΩ», «12 500 MΩ (12,5 GΩ)». */
export function fmtR(mohm: number, minimo?: number): string {
  const txt = minimo === undefined ? fmt3(mohm) : fmtVs(mohm, minimo);
  return mohm >= 1000 ? `${txt} MΩ (${fmt3(mohm / 1000)} GΩ)` : `${txt} MΩ`;
}

/** Mínimo de la tabla tal cual (sin redondear): 5 → «5»; 5,16 → «5,16». */
export function fmtMin(x: number): string {
  return formatearNumero(limpio(x));
}

/** Rango de prueba: «500», «500–1000», «5000–10 000». */
export function fmtRango(f: Pick<FilaPrueba, 'min' | 'max'>): string {
  return f.min === f.max ? fmtN(f.min) : `${fmtN(f.min)}–${fmtN(f.max)}`;
}

const sinEspacios = (s: string): string => s.normalize('NFKC').replace(/[\s\u00A0\u202F\u2009]+/g, '');

/** Multiplicador de cada prefijo a MΩ. «m» minúscula se lee como mega: en un megóhmetro no hay miliohmios. */
const PREFIJO_A_MOHM: Readonly<Record<string, number>> = { k: 1e-3, m: 1, g: 1e3, t: 1e6 };
const A_MOHM: Readonly<Record<Unidad, number>> = { 'MΩ': 1, 'GΩ': 1e3 };

/**
 * Lectura del megóhmetro → MΩ. Acepta coma o punto decimal y, opcionalmente, la unidad escrita
 * («2,5 G», «2,5 GΩ», «800 M», «300 kΩ»), que manda sobre la lista `unidad`.
 * undefined si está vacío; null si no es un número.
 */
export function leerResistencia(texto: string | null | undefined, unidad: Unidad = 'MΩ'): number | undefined | null {
  if (texto === null || texto === undefined) return undefined;
  const s = texto.normalize('NFKC').trim();
  if (s === '') return undefined;
  const conPrefijo = /^([^\p{L}]*?)\s*([kmgt])\s*(?:Ω|ohm(?:io)?s?)?$/iu.exec(s);
  if (conPrefijo) {
    const n = leerNumero(conPrefijo[1] ?? '');
    const k = PREFIJO_A_MOHM[(conPrefijo[2] ?? '').toLowerCase()];
    return n === null || k === undefined ? null : n * k;
  }
  const soloOhm = /^([^\p{L}]*?)\s*(?:Ω|ohm(?:io)?s?)$/iu.exec(s);
  if (soloOhm) {
    const n = leerNumero(soloOhm[1] ?? '');
    return n === null ? null : n * 1e-6;
  }
  if (/\p{L}/u.test(s)) return null;
  const n = leerNumero(s);
  return n === null ? null : n * A_MOHM[unidad];
}

/** Tensión → V. Acepta «460», «460 V», «4,16 kV». undefined si está vacío; null si no es un número. */
export function leerTension(texto: string | null | undefined): number | undefined | null {
  if (texto === null || texto === undefined) return undefined;
  const s = texto.normalize('NFKC').trim();
  if (s === '') return undefined;
  const m = /^([^\p{L}]*?)\s*(k)?\s*V(?:\s*c\.?\s*c\.?|\s*cc|\s*dc)?$/iu.exec(s);
  if (m) {
    const n = leerNumero(m[1] ?? '');
    return n === null ? null : n * (m[2] ? 1000 : 1);
  }
  if (/\p{L}/u.test(s)) return null;
  return leerNumero(s);
}

/** Temperatura → °C. Acepta «30», «30 °C», «−5». undefined si está vacío; null si no es un número. */
export function leerTemperatura(texto: string | null | undefined): number | undefined | null {
  if (texto === null || texto === undefined) return undefined;
  const s = texto.normalize('NFKC').trim();
  if (s === '') return undefined;
  const m = /^([^\p{L}]*?)\s*°?\s*C?$/iu.exec(s);
  if (!m) return null;
  return leerNumero((m[1] ?? '').replace(/°/g, ''));
}

const NOMBRE_CAMPO: Readonly<Record<Campo, string>> = {
  tension: 'la tensión nominal',
  tipo: 'el tipo de devanado',
  clase: 'la clase térmica',
  prueba: 'la tensión de prueba',
  temperatura: 'la temperatura',
  ir1: 'la lectura a 1 minuto',
  ir10: 'la lectura a 10 minutos',
};
export const nombreCampo = (c: Campo): string => NOMBRE_CAMPO[c];

/* ------------------------------------------------------------------ preparación de datos (build y pruebas) */

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** «500» → [500, 500]; «500–1000» → [500, 1000]; «5000–10 000» → [5000, 10000]. */
export function leerRango(v: unknown): [number, number] {
  const n = num(v);
  if (n !== null) return [n, n];
  if (typeof v === 'string') {
    const m = /^(\d+(?:[.,]\d+)?)[–—-](\d+(?:[.,]\d+)?)$/.exec(sinEspacios(v));
    const a = m ? leerNumero(m[1]) : null;
    const b = m ? leerNumero(m[2]) : null;
    if (a !== null && b !== null && a <= b) return [a, b];
  }
  throw new Error(`ieee-43-aislamiento: rango de tensión de prueba ilegible: ${JSON.stringify(v)}`);
}

/** Límites de la fila a partir de su clave: tp-menor-1000, tp-1000-2500, tp-mayor-12000. */
function limitesPrueba(clave: string): Pick<FilaPrueba, 'hasta' | 'incluye'> {
  let m = /^tp-menor-(\d+)$/.exec(clave);
  if (m) return { hasta: Number(m[1]), incluye: false };
  m = /^tp-\d+-(\d+)$/.exec(clave);
  if (m) return { hasta: Number(m[1]), incluye: true };
  if (/^tp-mayor-\d+$/.test(clave)) return { hasta: null, incluye: true };
  throw new Error(`ieee-43-aislamiento: clave de tensión de prueba desconocida «${clave}»`);
}

/** «kV + 1» → 1. null si no tiene esa forma. */
export function sumandoKV(v: unknown): number | null {
  if (typeof v !== 'string') return null;
  const m = /^kV\+(\d+(?:[.,]\d+)?)$/i.exec(sinEspacios(v));
  return m ? leerNumero(m[1]) : null;
}

/** Límite de R40 para usar el IP, leído de la nota «Limitación del IP … supera 5000 MΩ». null si no está. */
export function extraerLimiteIP(t: TablaFuente): number | null {
  for (const n of t.notas ?? []) {
    if (!/limitaci[oó]n del IP/i.test(n)) continue;
    const m = /supera\s+([\d.,\s\u00A0\u202F\u2009]+?)\s*MΩ/u.exec(n.normalize('NFKC'));
    const v = m ? leerNumero(m[1]) : null;
    if (v !== null && v > 0) return v;
  }
  return null;
}

/** Número de tabla de IEEE 43-2013 de cada parte, leído de la nota de correspondencia («tension-prueba» = Tabla 1). */
export function extraerNumTabla(t: TablaFuente): DatosC10['numTabla'] {
  const buscar = (parte: string): string => {
    for (const n of t.notas ?? []) {
      const m = new RegExp(`«${parte}»\\s*=\\s*(Tabla\\s+\\d+)`).exec(n);
      if (m?.[1]) return m[1].replace(/\s+/g, ' ');
    }
    return 'tabla';
  };
  return { prueba: buscar('tension-prueba'), minimo: buscar('ir-minimo'), ip: buscar('ip-minimo') };
}

/** Convierte la tabla completa (JSON de src/data/tablas) en los datos compactos de la calculadora. */
export function prepararDatos(t: TablasFuente): DatosC10 {
  for (const id of TABLAS_C10) if (!t[id]) throw new Error(`falta la tabla ${id}`);
  const tb = t['ieee-43-aislamiento'];
  const texto = (v: unknown): string => (typeof v === 'string' ? v : String(v ?? ''));

  const prueba: FilaPrueba[] = tb.filas
    .filter((f) => f['tabla'] === 'tension-prueba')
    .map((f) => {
      const clave = texto(f['clave']);
      const [min, max] = leerRango(f['valor']);
      return { clave, condicion: texto(f['condicion']), ...limitesPrueba(clave), min, max };
    })
    .sort((a, b) => (a.hasta ?? Number.POSITIVE_INFINITY) - (b.hasta ?? Number.POSITIVE_INFINITY));
  if (prueba.length === 0) throw new Error('ieee-43-aislamiento: no hay filas «tension-prueba»');
  if (prueba.filter((f) => f.hasta === null).length !== 1)
    throw new Error('ieee-43-aislamiento: falta la fila sin límite superior de «tension-prueba»');

  const minimos = {} as Record<TipoDevanado, FilaMinimo>;
  for (const tipo of TIPOS_DEVANADO) {
    const clave = `ir-${tipo}`;
    const f = tb.filas.find((x) => x['clave'] === clave);
    if (!f) throw new Error(`ieee-43-aislamiento: falta la fila «${clave}»`);
    const fijo = num(f['valor']);
    const sumaKV = fijo === null ? sumandoKV(f['valor']) : null;
    if (fijo === null && sumaKV === null) throw new Error(`ieee-43-aislamiento: valor ilegible en «${clave}»: ${JSON.stringify(f['valor'])}`);
    minimos[tipo] = { clave, condicion: texto(f['condicion']), fijo, sumaKV };
  }

  const ip: FilaIP[] = tb.filas
    .filter((f) => f['tabla'] === 'ip-minimo')
    .map((f) => {
      const clave = texto(f['clave']);
      const clase = /^ip-clase-([a-z])$/.exec(clave)?.[1]?.toUpperCase();
      const minimo = num(f['valor']);
      if (!clase || minimo === null) throw new Error(`ieee-43-aislamiento: fila de IP ilegible «${clave}»`);
      return { clave, clase, condicion: texto(f['condicion']), minimo };
    });
  if (ip.length === 0) throw new Error('ieee-43-aislamiento: no hay filas «ip-minimo»');

  return {
    norma: tb.norma ?? 'IEEE 43',
    prueba,
    minimos,
    ip,
    limiteIP: extraerLimiteIP(tb),
    numTabla: extraerNumTabla(tb),
    sinVerificar: TABLAS_C10.filter((id) => t[id].verificado !== true),
  };
}

/* ------------------------------------------------------------------ consultas */

/** Fila de tensión de prueba que corresponde a la tensión nominal del devanado (V). */
export function filaPrueba(datos: DatosC10, tension: number): FilaPrueba {
  const v = limpio(tension);
  for (const f of datos.prueba) if (f.hasta === null || (f.incluye ? v <= f.hasta : v < f.hasta)) return f;
  // prepararDatos garantiza una fila sin límite; esto no debería ocurrir.
  throw new RangeError(`sin fila de tensión de prueba para ${tension} V`);
}

/** Mínimo recomendado de R40 (MΩ) para una fila y una tensión nominal (V). */
export function minimoIR(fila: FilaMinimo, tension: number): number {
  if (fila.fijo !== null) return fila.fijo;
  return limpio(tension / 1000 + (fila.sumaKV ?? 0));
}

/** K_T = 0,5^((40 − T)/10). */
export function factorKT(temperatura: number): number {
  return 0.5 ** ((T_REF - temperatura) / PASO_MITAD);
}

/** Lectura a T °C llevada a 40 °C (MΩ). */
export function corregirA40(lectura: number, temperatura: number): number {
  return limpio(lectura * factorKT(temperatura));
}

export function estadoPrueba(fila: FilaPrueba, aplicada: number): EstadoPrueba {
  const v = limpio(aplicada);
  return v < fila.min ? 'baja' : v > fila.max ? 'alta' : 'ok';
}

/* ------------------------------------------------------------------ cálculo */

export function calcularC10(entrada: EntradaC10, datos: DatosC10): ResultadoC10 | FalloC10 {
  const errores: Partial<Record<Campo, string>> = {};
  const faltan: Campo[] = [];
  const { tension, prueba, temperatura, ir1, ir10, tipo } = entrada;
  const clase = entrada.clase.trim().toUpperCase();

  if (tension === undefined) faltan.push('tension');
  else if (!(tension > 0)) errores.tension = 'La tensión nominal tiene que ser mayor que 0.';
  if (temperatura === undefined) faltan.push('temperatura');
  else if (!(temperatura >= T_MIN && temperatura <= T_MAX))
    errores.temperatura = `Escribe la temperatura del devanado en °C, entre ${fmtN(T_MIN)} y ${fmtN(T_MAX)}.`;
  if (ir1 === undefined) faltan.push('ir1');
  else if (!(ir1 > 0)) errores.ir1 = 'La lectura tiene que ser mayor que 0.';
  if (ir10 !== undefined && !(ir10 > 0)) errores.ir10 = 'La lectura tiene que ser mayor que 0, o deja el campo vacío.';
  if (prueba !== undefined && !(prueba > 0)) errores.prueba = 'La tensión de prueba tiene que ser mayor que 0, o deja el campo vacío.';
  const filaMinimo = datos.minimos[tipo];
  if (!filaMinimo) errores.tipo = 'Elige el tipo de devanado de la lista.';
  const filaIP = datos.ip.find((f) => f.clase === clase);
  if (!filaIP) errores.clase = `La tabla no tiene la clase térmica «${clase}».`;

  if (Object.keys(errores).length || faltan.length || !filaMinimo || !filaIP) return { ok: false, errores, faltan };
  // Desde aquí los obligatorios existen y son válidos.
  const V = tension as number;
  const T = temperatura as number;
  const R1 = ir1 as number;

  const avisos: string[] = [];
  const pasos: PasoCalculo[] = [];
  const norma = esc(datos.norma);
  const nt = datos.numTabla;

  // 1. Tensión de prueba recomendada.
  const fp = filaPrueba(datos, V);
  const rango = fmtRango(fp);
  const ep = prueba === undefined ? undefined : estadoPrueba(fp, prueba);
  let notaPrueba: string;
  if (prueba === undefined) notaPrueba = 'No escribiste la tensión que aplicaste: no se comprobó.';
  else if (ep === 'ok') notaPrueba = `Aplicaste ${fmtN(prueba)} V: dentro de lo recomendado.`;
  else if (ep === 'alta') {
    notaPrueba = `Aplicaste ${fmtN(prueba)} V: más de lo recomendado.`;
    avisos.push(
      `Aplicaste ${fmtN(prueba)} V y para ${fmtN(V)} V se recomiendan ${rango} V c.c. Una tensión de prueba mayor puede dañar un aislamiento débil.`,
    );
  } else {
    notaPrueba = `Aplicaste ${fmtN(prueba ?? 0)} V: menos de lo recomendado.`;
    avisos.push(
      `Aplicaste ${fmtN(prueba ?? 0)} V y para ${fmtN(V)} V se recomiendan ${rango} V c.c. Con menos tensión, la prueba puede no revelar algunos defectos.`,
    );
  }
  pasos.push({
    titulo: 'Tensión de prueba recomendada',
    html: `${norma}, ${esc(nt.prueba)} · fila «${esc(fp.condicion)}»: <strong>${rango} V c.c.</strong>`,
    nota: notaPrueba,
  });
  if (V < V_SOSPECHOSA) avisos.push(`¿Escribiste la tensión en kV? Va en voltios: 4160 V, no 4,16. Si es correcta (${fmtN(V)} V), ignora este aviso.`);

  // 2. Factor de corrección y 3. IR corregida.
  const kT = factorKT(T);
  const r40 = corregirA40(R1, T);
  const exponente = (T_REF - T) / PASO_MITAD;
  const tTxt = T < 0 ? `(${fmtN(T)})` : fmtN(T);
  pasos.push({
    titulo: `Factor de corrección a ${T_REF} °C`,
    html:
      `<i>K</i><sub>T</sub> = 0,5<sup>(${T_REF} − <i>T</i>)/${PASO_MITAD}</sup> = 0,5<sup>(${T_REF} − ${tTxt})/${PASO_MITAD}</sup>` +
      ` = 0,5<sup>${fmtN(exponente)}</sup> = <strong>${fmtK(kT)}</strong>`,
    nota:
      'Regla aproximada de IEEE 43-2000: la resistencia se reduce a la mitad por cada 10 °C de aumento. ' +
      'La edición 2013 la mantiene para aislamientos termoplásticos; en devanados de epoxi o poliéster es una aproximación. ' +
      'No corrijas lecturas tomadas con el devanado por debajo del punto de rocío.',
  });
  pasos.push({
    titulo: `Resistencia corregida a ${T_REF} °C`,
    html: `<i>R</i><sub>40</sub> = <i>K</i><sub>T</sub> · <i>IR</i><sub>1</sub> = ${fmtK(kT)} · ${fmt3(R1)} MΩ = <strong>${fmtR(r40)}</strong>`,
  });
  if (Math.abs(T - T_REF) >= DIF_GRANDE)
    avisos.push(
      `El devanado estaba a ${fmtN(T)} °C, lejos de ${T_REF} °C: el factor ${fmtK(kT)} es grande y el resultado es solo orientativo. Para seguir la tendencia, mide a una temperatura parecida.`,
    );

  // 4. Mínimo y comparación.
  const minimo = minimoIR(filaMinimo, V);
  const cumpleIR = r40 >= limpio(minimo);
  const calculoMin =
    filaMinimo.fijo !== null
      ? `<strong>${fmtMin(minimo)} MΩ</strong>`
      : `kV + ${fmtN(filaMinimo.sumaKV ?? 0)} = ${fmtN(V / 1000)} + ${fmtN(filaMinimo.sumaKV ?? 0)} = <strong>${fmtMin(minimo)} MΩ</strong>`;
  pasos.push({
    titulo: 'Mínimo recomendado y comparación',
    html:
      `${norma}, ${esc(nt.minimo)} · fila «${esc(filaMinimo.condicion)}»: ${calculoMin}. ` +
      `${fmtR(r40, minimo)} ${cumpleIR ? '≥' : '&lt;'} ${fmtMin(minimo)} MΩ → <strong>${cumpleIR ? 'cumple' : 'no cumple'}</strong>`,
    nota: 'El mínimo vale para el devanado completo contra la carcasa, medido a 1 minuto y corregido a 40 °C.',
  });
  if (tipo === 'preformadas-ca' && V < 1000) {
    const bt = datos.minimos['aleatorio-bt'];
    avisos.push(
      `Para menos de 1 kV, la tabla pone las bobinas preformadas en la fila «${bt.condicion}»` +
        (bt.fijo !== null ? ` (${fmtMin(bt.fijo)} MΩ)` : '') +
        '. Revisa el tipo de devanado.',
    );
  }
  if (!cumpleIR)
    avisos.push(
      'Por debajo del mínimo recomendado: no energices la máquina ni le hagas pruebas de alta tensión sin investigar la causa (humedad, suciedad o daño del aislamiento).',
    );

  // 5. Índice de polarización.
  let ip: ResultadoIP | undefined;
  if (ir10 !== undefined) {
    const valor = ir10 / R1;
    const aplica = datos.limiteIP === null || r40 <= datos.limiteIP;
    const cumple = limpio(valor) >= limpio(filaIP.minimo);
    ip = { valor, minimo: filaIP.minimo, fila: filaIP, aplica, cumple };
    pasos.push({
      titulo: 'Índice de polarización',
      html: `<i>IP</i> = <i>IR</i><sub>10</sub> / <i>IR</i><sub>1</sub> = ${fmt3(ir10)} / ${fmt3(R1)} = <strong>${fmtVs(valor, filaIP.minimo)}</strong>`,
      nota: 'No se corrige por temperatura: las dos lecturas se toman a la misma temperatura y el factor se cancela.',
    });
    pasos.push({
      titulo: 'Mínimo del índice de polarización',
      html: aplica
        ? `${norma}, ${esc(nt.ip)} · fila «${esc(filaIP.condicion)}»: <strong>${fmtMin(filaIP.minimo)}</strong>. ` +
          `${fmtVs(valor, filaIP.minimo)} ${cumple ? '≥' : '&lt;'} ${fmtMin(filaIP.minimo)} → <strong>${cumple ? 'cumple' : 'no cumple'}</strong>`
        : `<i>R</i><sub>40</sub> = ${fmtR(r40)} supera ${fmtMin(datos.limiteIP ?? 0)} MΩ: el IP puede no indicar el estado del aislamiento y <strong>no se usa como criterio</strong>.`,
    });
    if (valor < 1)
      avisos.push('La lectura a 10 minutos es menor que la de 1 minuto (IP menor que 1): la corriente de fuga crece con el tiempo, señal típica de humedad o suciedad.');
    else if (aplica && !cumple)
      avisos.push('El IP está por debajo del mínimo recomendado: es señal típica de humedad o suciedad en el devanado.');
  }

  const veredicto = cumpleIR && (!ip || !ip.aplica || ip.cumple) ? 'cumple' : 'no-cumple';
  return {
    ok: true,
    tension: V,
    tipo,
    clase,
    temperatura: T,
    ir1: R1,
    ir10,
    prueba,
    filaPrueba: fp,
    estadoPrueba: ep,
    kT,
    r40,
    filaMinimo,
    minimo,
    cumpleIR,
    ip,
    veredicto,
    pasos,
    avisos,
  };
}

/** Frase para la región aria-live. */
export function resumenC10(r: ResultadoC10): string {
  const ir = `IR corregida a ${T_REF} °C: ${fmtR(r.r40, r.minimo)}, mínimo ${fmtMin(r.minimo)} MΩ (${r.cumpleIR ? 'cumple' : 'no cumple'})`;
  let ip: string;
  if (!r.ip) ip = 'sin la lectura a 10 minutos no se calcula el índice de polarización';
  else if (!r.ip.aplica) ip = `índice de polarización ${fmtVs(r.ip.valor, r.ip.minimo)}, que no se usa como criterio porque la resistencia es muy alta`;
  else ip = `índice de polarización ${fmtVs(r.ip.valor, r.ip.minimo)}, mínimo ${fmtMin(r.ip.minimo)} (${r.ip.cumple ? 'cumple' : 'no cumple'})`;
  const cabeza = r.veredicto === 'no-cumple' ? 'No cumple los mínimos recomendados' : r.ip?.aplica ? 'Cumple los mínimos recomendados' : 'Cumple el mínimo de resistencia';
  return `${cabeza}. ${ir}; ${ip}.`;
}
