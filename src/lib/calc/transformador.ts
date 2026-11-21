/**
 * C08 «Transformador» — lógica pura (Node y navegador).
 *
 *   a = V1 / V2                                    (relación de tensiones; en trifásico, de tensiones de línea)
 *   I = S / V (monofásico) | S / (√3 · V_L) (trifásico)     [S en VA]
 *   I_cc ≈ I / (%Z / 100)                          (cortocircuito en bornes, red de potencia infinita)
 *   S_cc = S / (%Z / 100)
 *   Trifásico, por devanado: Δ → V_dev = V_L, I_dev = I_L / √3; Y → V_dev = V_L / √3, I_dev = I_L.
 *   Relación de espiras N1/N2 = V_dev1 / V_dev2.
 *
 * Protección (solo transformadores de 600 V o menos): porcentajes de la Tabla 450.3(B) del CEN, que se leen
 * de src/data/tablas/cen-450-3-b.json con `prepararProteccion()`; el valor normalizado inmediato superior
 * (Nota 1 de la tabla) sale de cen-240-6-a.json. Este módulo NO importa JSON: el componente (o la prueba)
 * lo importa y le pasa los datos compactos. Retención: `datosProteccionPublicables()` devuelve null
 * mientras la Tabla 450.3(B) tenga verificado:false, y entonces la calculadora no calcula la protección.
 *
 * Unidades de la API: S en kVA, V en V, I en A, %Z en porcentaje (2.5 = 2,5 %), S_cc en kVA.
 * Prueba de aceptación (manifiesto C08): 25 kVA, 13 800/240 V → I1 = 1,81 A, I2 = 104,2 A, a = 57,5.
 */
import { formatearNumero, leerNumero } from '../markdown/numeros.ts';

/* ------------------------------------------------------------------ tipos */

export type Sistema = 'monofasico' | 'trifasico';
/** Conexión trifásica primario–secundario: d = triángulo (Δ), y = estrella (Y). */
export type Conexion = 'dy' | 'yy' | 'dd' | 'yd';
export type Campo = 'S' | 'V1' | 'V2' | 'Z';
export type TipoDevanado = 'triangulo' | 'estrella';

export const CONEXIONES: readonly Conexion[] = ['dy', 'yy', 'dd', 'yd'];
export const NOMBRE_CONEXION: Readonly<Record<Conexion, string>> = {
  dy: 'Δ–Y (triángulo–estrella)',
  yy: 'Y–Y (estrella–estrella)',
  dd: 'Δ–Δ (triángulo–triángulo)',
  yd: 'Y–Δ (estrella–triángulo)',
};
const DEVANADOS: Readonly<Record<Conexion, readonly [TipoDevanado, TipoDevanado]>> = {
  dy: ['triangulo', 'estrella'],
  yy: ['estrella', 'estrella'],
  dd: ['triangulo', 'triangulo'],
  yd: ['estrella', 'triangulo'],
};

export interface EntradaTransformador {
  sistema: Sistema;
  /** Potencia nominal (kVA). */
  S?: number | undefined;
  /** Tensión nominal del primario (V; entre fases si es trifásico). */
  V1?: number | undefined;
  /** Tensión nominal del secundario (V; entre fases si es trifásico). */
  V2?: number | undefined;
  /** Impedancia de placa en % (opcional: sin ella no se calcula el cortocircuito). */
  Z?: number | undefined;
  /** Solo trifásico (defecto: Δ–Y). */
  conexion?: Conexion | undefined;
}

export interface Devanado {
  tipo: TipoDevanado;
  /** Tensión de cada devanado (V). */
  V: number;
  /** Corriente de cada devanado (A). */
  I: number;
}

export interface DevanadosTrifasicos {
  conexion: Conexion;
  primario: Devanado;
  secundario: Devanado;
  /** N1/N2 = V_dev1 / V_dev2. */
  espiras: number;
  /** true en Δ–Y e Y–Δ: el secundario queda desfasado 30° del primario. */
  desfase30: boolean;
}

export interface Cortocircuito {
  /** Corriente de cortocircuito en bornes del secundario (A). */
  I2: number;
  /** La misma falla vista desde el primario (A). */
  I1: number;
  /** Potencia de cortocircuito (kVA). */
  S: number;
}

/** Condición de corriente de una columna de la Tabla 450.3(B). */
export interface Condicion {
  tipo: 'mayor-igual' | 'menor' | 'cualquiera';
  umbral: number | null;
}
export interface ReglaPct extends Condicion {
  /** Porcentaje máximo de la corriente nominal. */
  pct: number;
  /** Texto de la condición, tal como está en la tabla («9 A o más»). */
  texto: string;
}

/** Datos compactos de la protección (lo único de las tablas que viaja al navegador). */
export interface DatosProteccion {
  /** Tensión máxima del alcance de la tabla (V), leída de su título. */
  limiteV: number;
  /** Método «solo protección primaria», por corriente nominal del primario. */
  soloPrimario: ReglaPct[];
  /** Método «protección primaria y secundaria». */
  primarioSecundario: { primario: ReglaPct[]; secundario: ReglaPct[] };
  /** Valores normalizados de 240.6(A); null si esa tabla no está verificada. */
  normalizados: number[] | null;
}

export interface Limite {
  devanado: 'primario' | 'secundario';
  /** Corriente nominal del devanado protegido (A). */
  I: number;
  regla: ReglaPct;
  /** pct/100 · I (A). */
  maximo: number;
  /** Nota 1 de la tabla: se permite el valor normalizado inmediato superior. */
  siguiente: boolean;
  /** Valor normalizado de 240.6(A) que se permite (solo si `siguiente` y hay normalizados). */
  normalizado?: number | undefined;
}

export interface Proteccion {
  soloPrimario: Limite;
  primarioSecundario: { primario: Limite; secundario: Limite };
}

export type EstadoProteccion =
  | { estado: 'calculada'; proteccion: Proteccion; conNormalizados: boolean }
  /** Alguna tensión pasa del alcance de la Tabla 450.3(B). */
  | { estado: 'fuera-de-alcance'; limiteV: number }
  /** Sin datos publicables (tabla sin verificar): no se calcula. */
  | { estado: 'sin-datos' };

export interface PasoCalculo {
  titulo: string;
  /** HTML corto y seguro (<sub>, <strong>): lo genera esta biblioteca, nunca la persona. */
  html: string;
  nota?: string | undefined;
}

export interface ResultadoTransformador {
  ok: true;
  sistema: Sistema;
  S: number;
  V1: number;
  V2: number;
  Z?: number | undefined;
  /** a = V1 / V2. */
  a: number;
  tipo: 'reductor' | 'elevador' | 'aislamiento';
  I1: number;
  I2: number;
  devanados?: DevanadosTrifasicos | undefined;
  cortocircuito?: Cortocircuito | undefined;
  proteccion: EstadoProteccion;
  pasos: PasoCalculo[];
  avisos: string[];
}

export interface FalloTransformador {
  ok: false;
  errores: Partial<Record<Campo, string>>;
  faltan: Campo[];
}

/** Subconjunto del esquema de tabla (src/lib/content/schemas.ts → tablaSchema) que hace falta aquí. */
export interface TablaFuente {
  id: string;
  titulo?: string | undefined;
  columnas?: readonly { id: string }[] | undefined;
  filas: readonly Readonly<Record<string, string | number | null>>[];
  verificado: boolean;
}

export const RAIZ3 = Math.sqrt(3);

/* ------------------------------------------------------------------ fórmulas */

/** a = V1 / V2. */
export function relacionTransformacion(V1: number, V2: number): number {
  return V1 / V2;
}

/** Corriente nominal (A) de un devanado de tensión V (V) en un transformador de S (kVA). */
export function corrienteNominal(sistema: Sistema, S: number, V: number): number {
  return (S * 1000) / ((sistema === 'trifasico' ? RAIZ3 : 1) * V);
}

/** Corriente de cortocircuito en bornes (A) con red de potencia infinita: I / (%Z / 100). */
export function corrienteCortocircuito(I: number, Z: number): number {
  return I / (Z / 100);
}

/** Tensión y corriente de cada devanado a partir de los valores de línea. */
export function devanado(tipo: TipoDevanado, VL: number, IL: number): Devanado {
  return tipo === 'triangulo' ? { tipo, V: VL, I: IL / RAIZ3 } : { tipo, V: VL / RAIZ3, I: IL };
}

export function devanadosTrifasicos(conexion: Conexion, V1: number, V2: number, I1: number, I2: number): DevanadosTrifasicos {
  const [t1, t2] = DEVANADOS[conexion];
  const primario = devanado(t1, V1, I1);
  const secundario = devanado(t2, V2, I2);
  return { conexion, primario, secundario, espiras: primario.V / secundario.V, desfase30: t1 !== t2 };
}

/* ------------------------------------------------------------------ Tabla 450.3(B) */

/**
 * Lee la condición de corriente de una celda de la tabla: «9 A o más» → ≥ 9; «Menor de 9 A» → < 9;
 * «Cualquier corriente» → sin condición. Lanza Error si no la entiende (rompe el build: nunca adivina).
 */
export function parsearCondicion(texto: string): Condicion {
  const t = texto.trim();
  if (/^cualquier/i.test(t)) return { tipo: 'cualquiera', umbral: null };
  const n = /(\d+(?:[.,]\d+)?)\s*A\b/.exec(t);
  const umbral = n ? leerNumero(n[1]) : null;
  if (umbral !== null && /\bo\s+más/i.test(t)) return { tipo: 'mayor-igual', umbral };
  if (umbral !== null && /^menor\s+de\b/i.test(t)) return { tipo: 'menor', umbral };
  throw new Error(`cen-450-3-b: no se entiende la condición de corriente «${texto}»`);
}

/** ¿La corriente I cumple la condición? */
export function cumple(c: Condicion, I: number): boolean {
  if (c.tipo === 'cualquiera') return true;
  const u = c.umbral as number;
  return c.tipo === 'mayor-igual' ? I >= u : I < u;
}

/**
 * Regla que rige para la corriente I. Si cumplen varias, rige la más específica: «menor de 2 A» antes que
 * «menor de 9 A» (nota de la tabla cen-450-3-b), luego «9 A o más», luego «cualquier corriente».
 */
export function elegirRegla(reglas: readonly ReglaPct[], I: number): ReglaPct {
  const peso = (r: ReglaPct): number =>
    r.tipo === 'menor' ? (r.umbral as number) : r.tipo === 'mayor-igual' ? 1e9 - (r.umbral as number) : 2e9;
  const r = reglas.filter((x) => cumple(x, I)).sort((x, y) => peso(x) - peso(y))[0];
  if (!r) throw new Error(`Tabla 450.3(B): ninguna columna corresponde a ${I} A`);
  return r;
}

/** Menor valor normalizado ≥ x (con margen para el redondeo); undefined si pasa del último. */
export function siguienteNormalizado(x: number, lista: readonly number[]): number | undefined {
  return lista.find((n) => n >= x - 1e-9);
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const txt = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);

function regla(t: TablaFuente, fila: Readonly<Record<string, string | number | null>>, colI: string, colPct: string): ReglaPct {
  const texto = txt(fila[colI]);
  const pct = num(fila[colPct]);
  if (texto === null || pct === null) throw new Error(`${t.id}: fila «${String(fila['caso'])}» sin ${colI} o ${colPct}`);
  return { ...parsearCondicion(texto), pct, texto };
}

/**
 * Convierte la tabla cen-450-3-b (y, si se da, cen-240-6-a) en los datos compactos de la protección.
 * NO mira `verificado` (para eso está `datosProteccionPublicables`). Lanza Error si la estructura no es la esperada.
 */
export function prepararProteccion(t4503b: TablaFuente, t2406a?: TablaFuente | null): DatosProteccion {
  const limite = /(\d+)\s*V\b/.exec(t4503b.titulo ?? '');
  if (!limite) throw new Error(`${t4503b.id}: el título no indica la tensión máxima («… 600 V nominales o menos»)`);
  const solo = t4503b.filas.filter((f) => /^solo/i.test(String(f['metodo'] ?? '')));
  const ambos = t4503b.filas.filter((f) => /primaria\s+y\s+secundaria/i.test(String(f['metodo'] ?? '')));
  if (!solo.length || !ambos.length) throw new Error(`${t4503b.id}: faltan filas de alguno de los dos métodos de protección`);
  const soloPrimario = solo.map((f) => regla(t4503b, f, 'corriente_primario', 'pct_primario'));
  const prim = ambos.map((f) => regla(t4503b, f, 'corriente_primario', 'pct_primario'));
  const primario = prim.filter((r, i) => prim.findIndex((o) => o.texto === r.texto && o.pct === r.pct) === i);
  if (new Set(primario.map((r) => r.texto)).size !== primario.length) {
    throw new Error(`${t4503b.id}: el primario del método «primaria y secundaria» tiene porcentajes distintos para la misma corriente`);
  }
  const secundario = ambos.map((f) => regla(t4503b, f, 'corriente_secundario', 'pct_secundario'));
  const normalizados = t2406a
    ? t2406a.filas
        .map((f) => num(f['amperios']))
        .filter((n): n is number => n !== null)
        .sort((a, b) => a - b)
    : null;
  return { limiteV: Number(limite[1]), soloPrimario, primarioSecundario: { primario, secundario }, normalizados };
}

/**
 * Datos de protección que se pueden PUBLICAR: null mientras la Tabla 450.3(B) tenga verificado:false.
 * Los valores normalizados solo se incluyen si la tabla 240.6(A) también está verificada.
 */
export function datosProteccionPublicables(t4503b: TablaFuente, t2406a: TablaFuente): DatosProteccion | null {
  if (t4503b.verificado !== true) return null;
  return prepararProteccion(t4503b, t2406a.verificado === true ? t2406a : null);
}

/**
 * Límite de un dispositivo. La Nota 1 de la tabla (valor normalizado inmediato superior) solo vale en las
 * celdas de «9 A o más»: en las demás (167 %, 250 %, 300 %) el porcentaje es un máximo estricto.
 */
export function limiteProteccion(
  dev: 'primario' | 'secundario',
  I: number,
  reglas: readonly ReglaPct[],
  normalizados: readonly number[] | null,
): Limite {
  const r = elegirRegla(reglas, I);
  const maximo = (r.pct / 100) * I;
  const siguiente = r.tipo === 'mayor-igual';
  const l: Limite = { devanado: dev, I, regla: r, maximo, siguiente };
  if (siguiente && normalizados) l.normalizado = siguienteNormalizado(maximo, normalizados);
  return l;
}

export function calcularProteccion(I1: number, I2: number, d: DatosProteccion): Proteccion {
  return {
    soloPrimario: limiteProteccion('primario', I1, d.soloPrimario, d.normalizados),
    primarioSecundario: {
      primario: limiteProteccion('primario', I1, d.primarioSecundario.primario, d.normalizados),
      secundario: limiteProteccion('secundario', I2, d.primarioSecundario.secundario, d.normalizados),
    },
  };
}

/* ------------------------------------------------------------------ lectura de campos */

/** Número escrito por la persona (coma o punto). undefined si está vacío; null si no es un número. */
export function leerCampo(texto: string): number | null | undefined {
  if (texto.trim() === '') return undefined;
  return leerNumero(texto);
}

/**
 * Tensión escrita por la persona, en V. Además de leerCampo acepta:
 *  - «13,8 kV» → 13 800;
 *  - «13.800» (punto de miles: 1 a 3 cifras sin cero inicial y grupos de 3; sin «kV») → 13 800;
 *  - «208Y/120» o «120/240» → la mayor de las dos (la tensión entre fases o la de los extremos).
 */
export function leerTension(texto: string): number | null | undefined {
  const t = texto.normalize('NFKC').trim();
  if (t === '') return undefined;
  if (t.includes('/')) {
    const partes = t.split('/').map((p) => leerTension(p.replace(/\s*[Yy]\s*$/, '')));
    if (partes.length !== 2 || partes.some((p) => typeof p !== 'number')) return null;
    return Math.max(...(partes as number[]));
  }
  const kV = /k\s*V\s*$/i.test(t);
  const sinUnidad = t.replace(/\s*k?\s*V\s*$/i, '');
  const compacto = sinUnidad.replace(/\s/g, '');
  const v = !kV && /^[1-9]\d{0,2}(?:\.\d{3})+$/.test(compacto) ? Number(compacto.replace(/\./g, '')) : leerNumero(sinUnidad);
  if (v === null || !Number.isFinite(v)) return null;
  return kV ? v * 1000 : v;
}

/* ------------------------------------------------------------------ formato */

const MENOS = '−';

/** Número con `d` decimales fijos y coma decimal: fijo(104.1667, 1) → «104,2». */
export function fijo(x: number, d: number): string {
  return formatearNumero(x, { decimales: d }).replace(/^-/, MENOS);
}

/**
 * `n` cifras significativas: cifras(57.5) → «57,5»; cifras(13800) → «13 800». Con `recortar` (defecto) quita
 * los ceros sobrantes; sin él los deja (cifras(2.6, 3, false) → «2,60»).
 */
export function cifras(x: number, n = 4, recortar = true): string {
  if (x === 0 || !Number.isFinite(x)) return fijo(x, 0);
  const d = Math.min(6, Math.max(0, n - 1 - Math.floor(Math.log10(Math.abs(x)))));
  const s = fijo(x, d);
  return recortar && s.includes(',') ? s.replace(/0+$/, '').replace(/,$/, '') : s;
}

/** Corriente: 3 cifras por debajo de 10 A («1,81», «2,60»), 0,1 A hasta 1000 A («104,2»), entera desde 1000 A («4167»). */
export function fmtI(I: number): string {
  if (I >= 1000) return fijo(I, 0);
  if (I >= 10) return fijo(I, 1);
  return cifras(I, 3, false);
}

/** Tensión tal como se escribe: «13 800», «277,1». */
export function fmtV(V: number): string {
  return cifras(V, 4);
}

/** Relación a o N1/N2: 4 cifras significativas («57,5», «2,308»). */
export function fmtRelacion(a: number): string {
  return cifras(a, 4);
}

/** Potencia en kVA (o MVA desde 10 000 kVA). */
export function fmtPotencia(kVA: number): string {
  return kVA >= 10000 ? `${cifras(kVA / 1000, 4)} MVA` : `${cifras(kVA, 4)} kVA`;
}

/** Valor normalizado de un dispositivo (A), sin decimales sobrantes: «70». */
export function fmtNormalizado(I: number): string {
  return cifras(I, 6);
}

/** Porcentaje tal como está en la tabla: «125 %». */
export function fmtPct(p: number): string {
  return `${cifras(p, 4)} %`;
}

/* ------------------------------------------------------------------ cálculo completo */

const NOMBRE: Readonly<Record<Campo, string>> = {
  S: 'la potencia nominal',
  V1: 'la tensión del primario',
  V2: 'la tensión del secundario',
  Z: 'la impedancia',
};

/** Nombre del campo para mensajes («la tensión del primario»). */
export function nombreCampo(c: Campo): string {
  return NOMBRE[c];
}

function validar(e: EntradaTransformador): FalloTransformador | null {
  const errores: Partial<Record<Campo, string>> = {};
  const faltan: Campo[] = [];
  for (const c of ['S', 'V1', 'V2'] as const) {
    const v = e[c];
    if (v === undefined || Number.isNaN(v)) faltan.push(c);
    else if (!Number.isFinite(v) || v <= 0) errores[c] = `Escribe ${NOMBRE[c]} como un número mayor que 0.`;
  }
  if (e.Z !== undefined && !Number.isNaN(e.Z) && !(e.Z > 0 && e.Z < 100)) {
    errores.Z = 'La impedancia va en porcentaje, mayor que 0 y menor que 100 (por ejemplo, 2,5).';
  }
  return Object.keys(errores).length || faltan.length ? { ok: false, errores, faltan } : null;
}

const sub = (s: string): string => `<sub>${s}</sub>`;
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** «9 A o más» → «9 A o más»; «Menor de 9 A» → «menor de 9 A». */
export const textoRegla = (r: ReglaPct): string => r.texto.charAt(0).toLowerCase() + r.texto.slice(1);

function htmlLimite(l: Limite, nombreI: string): string {
  let h = `${nombreI} = ${fmtI(l.I)} A, ${esc(textoRegla(l.regla))}: ${fmtPct(l.regla.pct)} · ${fmtI(l.I)} A = <strong>${fmtI(l.maximo)} A</strong>`;
  if (l.normalizado !== undefined && l.normalizado > l.maximo + 1e-9) h += ` → normalizado inmediato superior: <strong>${fmtNormalizado(l.normalizado)} A</strong>`;
  return h;
}

/**
 * Calcula relación, corrientes nominales, devanados (trifásico), cortocircuito (si hay %Z) y, si se dan
 * datos de protección publicables, el máximo de la Tabla 450.3(B). No lanza.
 */
export function calcularTransformador(
  e: EntradaTransformador,
  proteccion?: DatosProteccion | null,
): ResultadoTransformador | FalloTransformador {
  const fallo = validar(e);
  if (fallo) return fallo;
  const S = e.S as number;
  const V1 = e.V1 as number;
  const V2 = e.V2 as number;
  const tri = e.sistema === 'trifasico';
  const pasos: PasoCalculo[] = [];
  const avisos: string[] = [];
  /** Denominador de I = S / (√3 · V): sin paréntesis en monofásico. */
  const den = (nombre: string, V: number): string => (tri ? `(√3 · ${nombre})` : nombre) + ' = ' + VA + ' VA / ' + (tri ? `(√3 · ${fmtV(V)} V)` : `${fmtV(V)} V`);
  const VA = cifras(S * 1000, 6);

  // 1. Relación
  const a = relacionTransformacion(V1, V2);
  const tipo = Math.abs(a - 1) < 1e-9 ? 'aislamiento' : a > 1 ? 'reductor' : 'elevador';
  pasos.push({
    titulo: 'Relación de transformación',
    html: `a = V${sub('1')} / V${sub('2')} = ${fmtV(V1)} V / ${fmtV(V2)} V = <strong>${fmtRelacion(a)}</strong>`,
    nota:
      tipo === 'reductor'
        ? `Reductor: el secundario tiene ${fmtRelacion(a)} veces menos tensión y ${fmtRelacion(a)} veces más corriente.`
        : tipo === 'elevador'
          ? `Elevador (a menor que 1): el secundario tiene ${fmtRelacion(1 / a)} veces más tensión y otro tanto menos corriente.`
          : 'Misma tensión en los dos lados: es un transformador de aislamiento.',
  });

  // 2 y 3. Corrientes nominales
  const I1 = corrienteNominal(e.sistema, S, V1);
  const I2 = corrienteNominal(e.sistema, S, V2);
  pasos.push({
    titulo: 'Corriente nominal del primario',
    html: `I${sub('1')} = S / ${den(`V${sub('1')}`, V1)} = <strong>${fmtI(I1)} A</strong>`,
    nota: 'Se multiplica la potencia por 1000 para pasar de kVA a VA.',
  });
  pasos.push({
    titulo: 'Corriente nominal del secundario',
    html: `I${sub('2')} = S / ${den(`V${sub('2')}`, V2)} = <strong>${fmtI(I2)} A</strong>`,
    nota: `Comprobación: I${sub('2')} / I${sub('1')} = ${fmtRelacion(I2 / I1)} = a. Las corrientes van al revés que las tensiones.`,
  });

  const r: ResultadoTransformador = {
    ok: true,
    sistema: e.sistema,
    S,
    V1,
    V2,
    a,
    tipo,
    I1,
    I2,
    proteccion: { estado: 'sin-datos' },
    pasos,
    avisos,
  };

  // 4. Devanados (trifásico)
  if (tri) {
    const d = devanadosTrifasicos(e.conexion ?? 'dy', V1, V2, I1, I2);
    r.devanados = d;
    const ladoV = (x: Devanado, VL: number): string =>
      x.tipo === 'triangulo' ? `${fmtV(VL)} V (Δ: la de línea)` : `${fmtV(VL)} V / √3 = ${fmtV(x.V)} V (Y)`;
    pasos.push({
      titulo: `Devanados en ${NOMBRE_CONEXION[d.conexion]}`,
      html:
        `V${sub('dev1')} = ${ladoV(d.primario, V1)}; V${sub('dev2')} = ${ladoV(d.secundario, V2)}; ` +
        `N${sub('1')}/N${sub('2')} = V${sub('dev1')} / V${sub('dev2')} = <strong>${fmtRelacion(d.espiras)}</strong>`,
      nota:
        `Corriente por devanado: ${fmtI(d.primario.I)} A en el primario y ${fmtI(d.secundario.I)} A en el secundario ` +
        '(en Δ, la de línea entre √3).' +
        (d.desfase30 ? ' Esta conexión desfasa 30° el secundario respecto del primario; el grupo de conexión de la placa (por ejemplo, Dyn11) dice hacia dónde.' : ''),
    });
  }

  // 5. Cortocircuito
  if (e.Z !== undefined) {
    const Z = e.Z;
    r.Z = Z;
    const cc: Cortocircuito = { I2: corrienteCortocircuito(I2, Z), I1: corrienteCortocircuito(I1, Z), S: S / (Z / 100) };
    r.cortocircuito = cc;
    pasos.push({
      titulo: 'Cortocircuito en bornes del secundario',
      html: `I${sub('cc')} ≈ I${sub('2')} / (%Z / 100) = ${fmtI(I2)} A / ${cifras(Z / 100, 4)} = <strong>${fmtI(cc.I2)} A</strong>`,
      nota:
        `Supone una red de potencia infinita en el primario: es el máximo. La misma falla toma ${fmtI(cc.I1)} A del primario; ` +
        `potencia de cortocircuito S / (%Z/100) = ${fmtPotencia(cc.S)}.`,
    });
    if (Z < 0.5) avisos.push(`Una impedancia de ${cifras(Z, 3)} % es muy baja: si la placa dice 2,5 %, escribe 2,5 y no 0,025.`);
    else if (Z > 25) avisos.push(`Una impedancia de ${cifras(Z, 3)} % es muy alta para un transformador de potencia: revisa la placa.`);
  }

  // 6. Protección (Tabla 450.3(B))
  if (proteccion) {
    if (V1 > proteccion.limiteV || V2 > proteccion.limiteV) {
      r.proteccion = { estado: 'fuera-de-alcance', limiteV: proteccion.limiteV };
    } else {
      const p = calcularProteccion(I1, I2, proteccion);
      r.proteccion = { estado: 'calculada', proteccion: p, conNormalizados: proteccion.normalizados !== null };
      const notaSig = (quien: string, l: Limite): string =>
        l.siguiente
          ? proteccion.normalizados
            ? `${quien}: con ${esc(textoRegla(l.regla))}, si el resultado no es un valor normalizado, la Nota 1 de la tabla permite el inmediato superior de 240.6(A).`
            : `${quien}: con ${esc(textoRegla(l.regla))}, la Nota 1 de la tabla permite el valor normalizado inmediato superior; los de 240.6(A) se mostrarán cuando se verifique esa tabla.`
          : `${quien}: es un máximo; con esta corriente no se sube al valor normalizado siguiente.`;
      pasos.push({
        titulo: 'Protección solo en el primario (Tabla 450.3(B))',
        html: htmlLimite(p.soloPrimario, `I${sub('1')}`),
        nota: `${notaSig('Primario', p.soloPrimario)} El secundario no lleva protección por esta tabla, pero sus conductores sí tienen sus propias reglas (CEN, 240.4 y 240.21).`,
      });
      const ps = p.primarioSecundario;
      pasos.push({
        titulo: 'Protección en primario y secundario (Tabla 450.3(B))',
        html: `Primario: ${htmlLimite(ps.primario, `I${sub('1')}`)}. Secundario: ${htmlLimite(ps.secundario, `I${sub('2')}`)}`,
        nota: `${notaSig('Primario', ps.primario)} ${notaSig('Secundario', ps.secundario)}`,
      });
    }
  }

  if ((V1 < 50 && !Number.isInteger(V1)) || (V2 < 50 && !Number.isInteger(V2))) {
    avisos.push('Las tensiones van en voltios: para 13,8 kV escribe 13800 o «13,8 kV».');
  }
  return r;
}

/** Texto para el <output aria-live>. */
export function resumenTransformador(r: ResultadoTransformador): string {
  let t = `Relación ${fmtRelacion(r.a)}. Corriente nominal: ${fmtI(r.I1)} A en el primario y ${fmtI(r.I2)} A en el secundario.`;
  if (r.cortocircuito) t += ` Cortocircuito en bornes del secundario: hasta ${fmtI(r.cortocircuito.I2)} A.`;
  if (r.proteccion.estado === 'calculada') {
    const p = r.proteccion.proteccion;
    const v = (l: Limite): string => (l.normalizado !== undefined ? `${fmtNormalizado(l.normalizado)} A` : `${fmtI(l.maximo)} A`);
    t += ` Protección máxima solo en el primario: ${v(p.soloPrimario)}.`;
  }
  return t;
}
