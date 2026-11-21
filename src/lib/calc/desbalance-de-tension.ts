/**
 * C14 «Desbalance de tensión y reducción de potencia»: lógica pura (Node y navegador; sin
 * dependencias externas ni importaciones JSON).
 *
 * Definición de NEMA MG 1 (14.36), la misma para tensiones entre fases y para corrientes de línea:
 *   promedio     X_prom = (X1 + X2 + X3) / 3
 *   desviación   ΔX_i = X_i − X_prom;   ΔX_máx = máx |ΔX_i|
 *   desbalance   D = 100 · ΔX_máx / X_prom   (%; se redondea a 0,1 %)
 *
 * Reducción de potencia (solo con tensiones): factor f de la curva de NEMA MG 1 (Figura 14-1),
 * transcrita en src/data/tablas/nema-mg1-desbalance.json. La tabla NO se importa aquí:
 * Calculadora.astro la importa, la reduce con `curvaDesdeTabla` y se la pasa al navegador.
 *   - Se busca con D redondeado a 0,1 % (el mismo valor que ve la persona).
 *   - Entre filas, interpolación lineal; f se redondea a 0,01 (la precisión de la lectura).
 *   - Zonas tomadas de la propia curva: hasta la última fila con f = 1 (1 %), sin reducción;
 *     más allá de la última fila (5 %), fuera de la curva: no se recomienda operar el motor.
 *   - P_adm = f · P (con f ya redondeado, para que el cálculo se pueda repetir a mano).
 * Mientras la tabla tenga `verificado: false`, todo lo que sale de ella lleva `revision: true` y la
 * interfaz le pone la insignia «En revisión técnica».
 *
 * API:
 *  - `curvaDesdeTabla(tabla)`        JSON de la tabla → CurvaReduccion { puntos, verificado, fuente }.
 *  - `analizarTrio([a, b, c])`       promedio, desviaciones, desviación máxima y desbalance (%).
 *  - `factorReduccion(pct, curva)`   zona, factor (exacto e interpolado) y filas que lo encierran.
 *  - `calcularDesbalance(entrada, curva)`  campos del formulario → Resultado listo para pintar
 *    (cifras, dictamen, barras de desviación, pasos «Cómo se calculó», avisos y resumen aria-live)
 *    o Fallo (errores por campo y campos que faltan).
 *  - Gráfica de la curva: `escalaGrafica`, `xGrafica`, `yGrafica`, `GRAFICA`.
 *  - Lectura y formato: `leerCampo`, `nombreCampo`, `redondear`, `cifras`, `fijo`, `fmtPct`, `fmtFactor`.
 *
 * Los textos separan número y unidad con un espacio no separable (U+00A0). `pasos[].html` y
 * `pasos[].nota` son HTML corto y seguro (solo <i>, <sub>, <strong>, <span class="nw">) que genera
 * esta biblioteca con números, nunca con texto de la persona. El resto es texto plano.
 *
 * Pruebas de aceptación (manifiesto C14 y ejercicios del módulo 2):
 *  - 462, 463 y 455 V → promedio 460 V, desviación máxima 5 V, 1,1 % (ejemplo del U.S. DOE).
 *  - 468, 487 y 485 V → 480 V, 12 V, 2,5 % → f de la fila 2,5 % (0,92) → 50 HP dan 46 HP (34,3 kW).
 *  - 194, 204 y 202 V → 200 V, 6 V, 3,0 % → f de la fila 3 % (0,88) → 10 HP dan 8,8 HP (ejemplo de la página).
 *  - 34, 38 y 33 A → 35 A, 3 A, 8,6 % de desbalance de corriente.
 */
import { formatearNumero, leerNumero } from '../markdown/numeros.ts';

/* ================================================================== constantes y tipos */

export type UnidadPotencia = 'HP' | 'kW';
export type Campo = 'V1' | 'V2' | 'V3' | 'I1' | 'I2' | 'I3' | 'P';
export type Trio = readonly [number, number, number];

export const CAMPOS_V = ['V1', 'V2', 'V3'] as const;
export const CAMPOS_I = ['I1', 'I2', 'I3'] as const;
export const CAMPOS: readonly Campo[] = [...CAMPOS_V, ...CAMPOS_I, 'P'];
/** Tensiones entre fases, en el orden de los campos V1, V2 y V3. */
export const ETIQUETAS_V = ['L1-L2', 'L2-L3', 'L3-L1'] as const;
/** Corrientes de línea, en el orden de los campos I1, I2 e I3. */
export const ETIQUETAS_I = ['L1', 'L2', 'L3'] as const;

/** Vatios por HP (C04). */
export const W_POR_HP = 745.7;
/** Una corriente por debajo de esta fracción de la mayor se toma como «fase sin corriente». */
export const UMBRAL_SIN_CORRIENTE = 0.05;
/** Desbalance de tensión (%) por encima del cual se pide revisar las lecturas. */
export const DESBALANCE_SOSPECHOSO = 10;
/** Relación mayor/menor entre tensiones que delata una lectura entre fase y neutro (√3 ≈ 1,73). */
export const RELACION_FASE_NEUTRO = 1.5;
/** Tope de los campos (V, A, HP o kW): solo descarta errores de tecleo. */
export const MAXIMO_CAMPO = 1_000_000;

const NBSP = '\u00A0';
const MENOS = '\u2212';
const EPS = 1e-9;

export interface PuntoCurva {
  /** Desbalance de tensión (%). */
  pct: number;
  /** Factor que multiplica la potencia de placa. */
  factor: number;
}

export interface CurvaReduccion {
  /** Puntos de la curva ordenados por desbalance creciente. */
  puntos: PuntoCurva[];
  /** Copia de `verificado` de la tabla: false → insignia «En revisión técnica». */
  verificado: boolean;
  /** «NEMA MG 1, Parte 14.36 (Figura 14-1)». */
  fuente: string;
}

/** Forma mínima del JSON de src/data/tablas/nema-mg1-desbalance.json. */
export interface TablaCruda {
  norma?: string | undefined;
  seccion?: string | undefined;
  verificado?: boolean | undefined;
  filas: ReadonlyArray<Readonly<Record<string, unknown>>>;
}

export interface AnalisisTrio {
  valores: Trio;
  promedio: number;
  /** Desviación con signo de cada lectura respecto del promedio. */
  desviaciones: [number, number, number];
  desviacionMax: number;
  /** Índices (0, 1, 2) de las lecturas con la desviación máxima; vacío si las tres son iguales. */
  maximas: number[];
  /** Desbalance (%), sin redondear. */
  pct: number;
  /** Desbalance redondeado a 0,1 % (el que se muestra y el que se busca en la curva). */
  pctRedondeado: number;
}

export type Zona = 'sin-reduccion' | 'reducir' | 'fuera';

export interface Reduccion {
  zona: Zona;
  /** Desbalance con el que se buscó en la curva (redondeado a 0,1 %). */
  pct: number;
  /** Factor redondeado a 0,01; null fuera de la curva. */
  factor: number | null;
  /** Factor de la fila o interpolado, sin redondear; null fuera de la curva. */
  factorExacto: number | null;
  /** Filas que encierran el desbalance (la misma dos veces si coincide con una fila). */
  inferior: PuntoCurva | null;
  superior: PuntoCurva | null;
  /** El desbalance coincide con una fila de la tabla. */
  exacto: boolean;
  /** Última fila con factor 1 (1 %). */
  limiteSinReduccion: number;
  /** Última fila de la curva (5 %). */
  limiteCurva: number;
  /** La tabla no está verificada. */
  revision: boolean;
}

export interface Entrada {
  V1?: number | undefined;
  V2?: number | undefined;
  V3?: number | undefined;
  I1?: number | undefined;
  I2?: number | undefined;
  I3?: number | undefined;
  /** Potencia de placa del motor, en `unidadP` (opcional). */
  P?: number | undefined;
  /** Unidad de P (defecto: HP). */
  unidadP?: UnidadPotencia | undefined;
}

export interface Cifra {
  titulo: string;
  valor: string;
  detalle: string;
  principal?: boolean | undefined;
  /** Valor derivado de la tabla sin verificar. */
  revision?: boolean | undefined;
}

export interface Paso {
  titulo: string;
  /** HTML corto y seguro (ver cabecera). */
  html: string;
  /** HTML corto y seguro (ver cabecera). */
  nota?: string | undefined;
  revision?: boolean | undefined;
}

export interface FilaBarra {
  etiqueta: string;
  /** Lectura con unidad («194 V»). */
  valor: string;
  /** Desviación con signo y unidad («−6 V»). */
  desviacion: string;
  /** Desviación entre la desviación máxima del trío: de −1 a 1. */
  relativa: number;
  maxima: boolean;
}

export interface GrupoBarras {
  titulo: string;
  filas: FilaBarra[];
}

export type EstadoDictamen = 'normal' | 'reducir' | 'no-operar' | 'informativo';

export interface Dictamen {
  estado: EstadoDictamen;
  titulo: string;
  texto: string;
  revision: boolean;
}

export interface PotenciaAdmisible {
  nominal: number;
  unidad: UnidadPotencia;
  /** Potencia admisible en la unidad de placa. */
  admisible: number;
  admisibleKW: number;
  admisibleHP: number;
}

export interface Resultado {
  ok: true;
  tension?: (AnalisisTrio & { reduccion: Reduccion }) | undefined;
  corriente?: (AnalisisTrio & { sinCorriente: number[] }) | undefined;
  /** Desbalance de corriente / desbalance de tensión, si hay los dos (y el de tensión no es cero). */
  relacion?: number | undefined;
  potencia?: PotenciaAdmisible | undefined;
  /** Campos que faltan en un trío a medias (el otro trío está completo y se calculó). */
  faltan: Campo[];
  dictamen: Dictamen;
  cifras: Cifra[];
  barras: GrupoBarras[];
  pasos: Paso[];
  avisos: string[];
  /** Texto plano para la región aria-live. */
  resumen: string;
}

export interface Fallo {
  ok: false;
  /** Campos con un valor que no se puede usar (mensaje para la persona). */
  errores: Partial<Record<Campo, string>>;
  /** Campos que faltan para completar un trío. */
  faltan: Campo[];
  /** No se escribió ninguna lectura. */
  vacio: boolean;
}

/* ================================================================== números y formato */

/** Redondeo decimal sin el error binario de x.5 (1,05 → 1,1; 0,965 → 0,97). */
export function redondear(x: number, d: number): number {
  const k = 10 ** d;
  return Math.round(Number((x * k).toPrecision(12))) / k;
}

/** Número con coma decimal y d decimales fijos («3,0», «0,88»). */
export function fijo(x: number, d: number): string {
  return formatearNumero(redondear(x, d), { decimales: d });
}

/** Hasta n cifras significativas, sin ceros sobrantes («460», «1,087», «27,67»). */
export function cifras(x: number, n = 4): string {
  if (x === 0 || !Number.isFinite(x)) return formatearNumero(x === 0 ? 0 : x);
  const d = Math.max(0, n - 1 - Math.floor(Math.log10(Math.abs(x))));
  return formatearNumero(redondear(x, d));
}

/** Lectura o resultado a 0,1 como máximo, sin ceros sobrantes («460», «460,7»). */
const corto = (x: number): string => formatearNumero(redondear(x, 1));
/** Potencias: 3 cifras significativas, para no redondear 0,95 HP a «1 HP». */
const cifras3 = (x: number): string => cifras(x, 3);
const conUnidad = (texto: string, unidad: string): string => `${texto}${NBSP}${unidad}`;
const conSigno = (x: number, texto: string): string => `${x > EPS ? '+' : x < -EPS ? MENOS : ''}${texto}`;

/** Porcentaje con un decimal y unidad («3,0 %»). */
export const fmtPct = (p: number): string => conUnidad(fijo(p, 1), '%');
/** Factor de reducción con dos decimales («0,88»). */
export const fmtFactor = (f: number): string => fijo(f, 2);
/** Porcentaje de la curva sin ceros sobrantes («1 %», «2,5 %»). */
const pctFila = (p: number): string => conUnidad(formatearNumero(p), '%');

/** Etiqueta que no se parte en el guion («L1-L2»). */
const nw = (s: string): string => `<span class="nw">${s}</span>`;

/** Lee un campo del formulario: undefined si está vacío, null si no es un número. */
export function leerCampo(texto: string): number | null | undefined {
  if (texto.trim() === '') return undefined;
  return leerNumero(texto);
}

const NOMBRES: Readonly<Record<Campo, string>> = {
  V1: 'la tensión L1-L2',
  V2: 'la tensión L2-L3',
  V3: 'la tensión L3-L1',
  I1: 'la corriente de L1',
  I2: 'la corriente de L2',
  I3: 'la corriente de L3',
  P: 'la potencia de placa',
};

export function nombreCampo(c: Campo): string {
  return NOMBRES[c];
}

/* ================================================================== curva de NEMA MG 1 */

/** Reduce la tabla nema-mg1-desbalance a los puntos de la curva. Lanza Error si está mal formada. */
export function curvaDesdeTabla(t: TablaCruda): CurvaReduccion {
  const puntos = t.filas
    .map((f, i): PuntoCurva => {
      const pct = f['desbalance_pct'];
      const factor = f['factor'];
      if (typeof pct !== 'number' || typeof factor !== 'number' || !Number.isFinite(pct) || !Number.isFinite(factor))
        throw new Error(`nema-mg1-desbalance: la fila ${i} no tiene desbalance_pct y factor numéricos`);
      return { pct, factor };
    })
    .sort((a, b) => a.pct - b.pct);
  if (puntos.length < 2) throw new Error('nema-mg1-desbalance: la curva necesita al menos dos filas');
  for (let i = 1; i < puntos.length; i++)
    if (puntos[i]!.pct - puntos[i - 1]!.pct < EPS) throw new Error(`nema-mg1-desbalance: desbalance repetido (${puntos[i]!.pct} %)`);
  return {
    puntos,
    verificado: t.verificado === true,
    fuente: [t.norma, t.seccion].filter((s): s is string => typeof s === 'string' && s.trim() !== '').join(', '),
  };
}

/** Último desbalance de la curva con factor 1 (sin reducción). */
export function limiteSinReduccion(c: CurvaReduccion): number {
  let lim = 0;
  for (const p of c.puntos) {
    if (p.factor >= 1 - EPS) lim = p.pct;
    else break;
  }
  return lim;
}

/** Último desbalance de la curva. */
export function limiteCurva(c: CurvaReduccion): number {
  return c.puntos[c.puntos.length - 1]!.pct;
}

/** Factor de reducción para un desbalance de tensión (%), con la zona y las filas usadas. */
export function factorReduccion(pctMedido: number, c: CurvaReduccion): Reduccion {
  if (!(Number.isFinite(pctMedido) && pctMedido >= 0)) throw new RangeError(`desbalance inválido: ${pctMedido}`);
  const pct = redondear(pctMedido, 1);
  const lim1 = limiteSinReduccion(c);
  const lim2 = limiteCurva(c);
  const base = { pct, limiteSinReduccion: lim1, limiteCurva: lim2, revision: !c.verificado };
  if (pct > lim2 + EPS) {
    return { ...base, zona: 'fuera', factor: null, factorExacto: null, inferior: c.puntos[c.puntos.length - 1]!, superior: null, exacto: false };
  }
  const zona: Zona = pct <= lim1 + EPS ? 'sin-reduccion' : 'reducir';
  const fila = c.puntos.find((p) => Math.abs(p.pct - pct) < EPS);
  if (fila) return { ...base, zona, factor: redondear(fila.factor, 2), factorExacto: fila.factor, inferior: fila, superior: fila, exacto: true };
  const primero = c.puntos[0]!;
  if (pct < primero.pct)
    return { ...base, zona, factor: redondear(primero.factor, 2), factorExacto: primero.factor, inferior: primero, superior: primero, exacto: false };
  let i = 0;
  while (i < c.puntos.length - 2 && c.puntos[i + 1]!.pct < pct) i++;
  const a = c.puntos[i]!;
  const b = c.puntos[i + 1]!;
  const f = a.factor + ((pct - a.pct) / (b.pct - a.pct)) * (b.factor - a.factor);
  return { ...base, zona, factor: redondear(f, 2), factorExacto: f, inferior: a, superior: b, exacto: false };
}

/* ================================================================== desbalance de un trío */

/** Promedio, desviaciones y desbalance (%) de tres lecturas (definición de NEMA MG 1). */
export function analizarTrio(v: Trio): AnalisisTrio {
  if (!v.every((x) => Number.isFinite(x) && x >= 0)) throw new RangeError(`lecturas inválidas: ${v.join(', ')}`);
  const promedio = (v[0] + v[1] + v[2]) / 3;
  if (!(promedio > 0)) throw new RangeError('el promedio de las lecturas debe ser mayor que cero');
  const desviaciones: [number, number, number] = [v[0] - promedio, v[1] - promedio, v[2] - promedio];
  const tol = EPS * promedio;
  let desviacionMax = Math.max(...desviaciones.map(Math.abs));
  if (desviacionMax <= tol) desviacionMax = 0;
  const maximas = desviacionMax === 0 ? [] : [0, 1, 2].filter((i) => Math.abs(Math.abs(desviaciones[i]!) - desviacionMax) <= tol);
  const pct = (100 * desviacionMax) / promedio;
  return { valores: v, promedio, desviaciones, desviacionMax, maximas, pct, pctRedondeado: redondear(pct, 1) };
}

/* ================================================================== gráfica de la curva */

/** Marco de la gráfica (unidades del viewBox de Calculadora.astro). */
export const GRAFICA = { ancho: 400, alto: 250, x0: 52, x1: 388, yArriba: 32, yAbajo: 192 } as const;

export interface Escala {
  /** Eje x de 0 a pctMax (%). */
  pctMax: number;
  /** Eje y de fMin a fMax. */
  fMin: number;
  fMax: number;
}

/** Ejes de la gráfica a partir de la curva: x hasta 1 % más allá de su final; y en pasos de 0,05. */
export function escalaGrafica(c: CurvaReduccion): Escala {
  const fMin = Math.floor(redondear(Math.min(...c.puntos.map((p) => p.factor)) / 0.05, 6) - EPS) * 0.05;
  return { pctMax: Math.ceil(limiteCurva(c)) + 1, fMin: redondear(Math.min(fMin, 0.95), 2), fMax: 1 };
}

export function xGrafica(pct: number, e: Escala): number {
  const p = Math.min(Math.max(pct, 0), e.pctMax);
  return GRAFICA.x0 + (p / e.pctMax) * (GRAFICA.x1 - GRAFICA.x0);
}

export function yGrafica(f: number, e: Escala): number {
  const v = Math.min(Math.max(f, e.fMin), e.fMax);
  return GRAFICA.yAbajo - ((v - e.fMin) / (e.fMax - e.fMin)) * (GRAFICA.yAbajo - GRAFICA.yArriba);
}

/* ================================================================== cálculo completo */

function barras(a: AnalisisTrio, etiquetas: readonly string[], unidad: string, titulo: string): GrupoBarras {
  return {
    titulo,
    filas: a.valores.map((x, i) => {
      const d = a.desviaciones[i]!;
      const cero = a.desviacionMax === 0 || Math.abs(d) <= EPS * a.promedio;
      return {
        etiqueta: etiquetas[i]!,
        valor: conUnidad(corto(x), unidad),
        desviacion: conUnidad(cero ? '0' : conSigno(d, corto(Math.abs(d))), unidad),
        relativa: cero ? 0 : d / a.desviacionMax,
        maxima: a.maximas.includes(i),
      };
    }),
  };
}

/** «L1-L2» o «L1-L2 y L3-L1». */
function cuales(a: AnalisisTrio, etiquetas: readonly string[]): string {
  const n = a.maximas.map((i) => etiquetas[i]!);
  return n.length <= 1 ? n.join('') : `${n.slice(0, -1).join(', ')} y ${n[n.length - 1]}`;
}

/** Pasos comunes a tensiones y corrientes: promedio, desviaciones y desbalance. */
function pasosTrio(a: AnalisisTrio, simbolo: string, etiquetas: readonly string[], unidad: string, nombre: string, sub: string): Paso[] {
  const u = (x: number): string => conUnidad(cifras(x), unidad);
  const [x1, x2, x3] = a.valores;
  const lista = a.valores
    .map((x, i) => {
      const d = a.desviaciones[i]!;
      const txt = `${nw(etiquetas[i]!)}: ${cifras(x)} ${MENOS} ${cifras(a.promedio)} = ${conUnidad(conSigno(d, cifras(Math.abs(d))), unidad)}`;
      return a.maximas.includes(i) ? `<strong>${txt}</strong>` : txt;
    })
    .join('; ');
  return [
    {
      titulo: `Promedio de las ${nombre}`,
      html: `<i>${simbolo}</i><sub>prom</sub> = (${cifras(x1)} + ${cifras(x2)} + ${cifras(x3)}) / 3 = ${u(x1 + x2 + x3)} / 3 = <strong>${u(a.promedio)}</strong>`,
    },
    {
      titulo: 'Desviación de cada lectura respecto del promedio',
      html: lista,
      nota:
        a.desviacionMax === 0
          ? 'Las tres lecturas son iguales: no hay desbalance.'
          : `La mayor, sin importar el signo: <strong>${u(a.desviacionMax)}</strong> (${a.maximas.map((i) => nw(etiquetas[i]!)).join(' y ')}).`,
    },
    {
      titulo: simbolo === 'V' ? 'Desbalance de tensión (NEMA MG 1)' : `Desbalance de ${sub} (misma fórmula)`,
      html:
        `<i>D</i><sub>${simbolo}</sub> = 100 · ${u(a.desviacionMax)} / ${u(a.promedio)} = ` +
        (Math.abs(a.pct - a.pctRedondeado) < EPS ? '' : `${conUnidad(cifras(a.pct), '%')} ≈ `) +
        `<strong>${fmtPct(a.pctRedondeado)}</strong>`,
      nota: 'Se divide entre el promedio de las lecturas, no entre el valor nominal. El resultado se redondea a 0,1 %.',
    },
  ];
}

function pasoFactor(r: Reduccion): Paso {
  const D = `<i>D</i><sub>V</sub>`;
  if (r.zona === 'fuera') {
    return {
      titulo: 'Factor de reducción (curva de NEMA MG 1)',
      html: `${D} = ${fmtPct(r.pct)}: la curva termina en ${pctFila(r.limiteCurva)}. <strong>Sin factor</strong>.`,
      nota: 'Por encima del final de la curva no se recomienda operar el motor: hay que corregir el desbalance.',
      revision: r.revision,
    };
  }
  const f = r.factor!;
  if (r.exacto) {
    return {
      titulo: 'Factor de reducción (curva de NEMA MG 1)',
      html: `Fila de ${pctFila(r.inferior!.pct)}: <i>f</i> = <strong>${fmtFactor(f)}</strong>`,
      nota:
        r.zona === 'sin-reduccion'
          ? `Hasta ${pctFila(r.limiteSinReduccion)} de desbalance la curva no reduce la potencia.`
          : 'El factor multiplica la potencia de placa del motor.',
      revision: r.revision,
    };
  }
  const a = r.inferior!;
  const b = r.superior!;
  if (a === b) {
    return {
      titulo: 'Factor de reducción (curva de NEMA MG 1)',
      html: `${D} = ${fmtPct(r.pct)}, antes de la primera fila: <i>f</i> = <strong>${fmtFactor(f)}</strong>`,
      revision: r.revision,
    };
  }
  return {
    titulo: 'Factor de reducción (curva de NEMA MG 1, interpolado)',
    html:
      `${fmtPct(r.pct)} está entre ${pctFila(a.pct)} (${fmtFactor(a.factor)}) y ${pctFila(b.pct)} (${fmtFactor(b.factor)}): ` +
      `<i>f</i> = ${fmtFactor(a.factor)} + (${fijo(r.pct, 1)} ${MENOS} ${formatearNumero(a.pct)}) / (${formatearNumero(b.pct)} ${MENOS} ${formatearNumero(a.pct)}) · ` +
      `(${fmtFactor(b.factor)} ${MENOS} ${fmtFactor(a.factor)}) = ${fijo(r.factorExacto!, 3)} ≈ <strong>${fmtFactor(f)}</strong>`,
    nota:
      r.zona === 'sin-reduccion'
        ? `Hasta ${pctFila(r.limiteSinReduccion)} de desbalance la curva no reduce la potencia.`
        : 'Entre dos filas de la curva se interpola en línea recta. El factor se redondea a 0,01, la precisión con que se leyó la curva.',
    revision: r.revision,
  };
}

/** Potencia de placa → potencia admisible con el factor ya redondeado. */
export function potenciaAdmisible(P: number, unidad: UnidadPotencia, factor: number): PotenciaAdmisible {
  if (!(Number.isFinite(P) && P > 0)) throw new RangeError(`potencia inválida: ${P}`);
  const admisible = P * factor;
  const admisibleKW = unidad === 'kW' ? admisible : (admisible * W_POR_HP) / 1000;
  const admisibleHP = unidad === 'HP' ? admisible : (admisible * 1000) / W_POR_HP;
  return { nominal: P, unidad, admisible, admisibleKW, admisibleHP };
}

/** Equivalente entre paréntesis: a 0,1, salvo por debajo de 1 (0,95 HP no es «1 HP»). */
const secundaria = (x: number): string => (Math.abs(x) < 1 ? cifras3(x) : corto(x));

const otraUnidad = (p: PotenciaAdmisible): string =>
  p.unidad === 'HP' ? conUnidad(secundaria(p.admisibleKW), 'kW') : conUnidad(secundaria(p.admisibleHP), 'HP');

/** Calcula todo a partir de los campos del formulario y la curva de reducción. */
export function calcularDesbalance(e: Entrada, curva: CurvaReduccion): Resultado | Fallo {
  const errores: Partial<Record<Campo, string>> = {};
  const faltan: Campo[] = [];

  const revisar = (c: Campo, min: number, inclusivo: boolean, msg: string): void => {
    const v = e[c];
    if (v === undefined) return;
    if (!(Number.isFinite(v) && (inclusivo ? v >= min : v > min) && v <= MAXIMO_CAMPO)) errores[c] = msg;
  };
  for (const c of CAMPOS_V) revisar(c, 0, false, 'La tensión debe ser mayor que 0 V.');
  for (const c of CAMPOS_I) revisar(c, 0, true, 'La corriente no puede ser negativa.');
  revisar('P', 0, false, 'La potencia debe ser mayor que cero.');

  const dados = (cs: readonly Campo[]): number => cs.filter((c) => e[c] !== undefined).length;
  const nV = dados(CAMPOS_V);
  const nI = dados(CAMPOS_I);
  if (nV > 0 && nV < 3) faltan.push(...CAMPOS_V.filter((c) => e[c] === undefined));
  if (nI > 0 && nI < 3) faltan.push(...CAMPOS_I.filter((c) => e[c] === undefined));
  const vacio = nV === 0 && nI === 0;
  if (nI === 3 && !Object.keys(errores).some((c) => c.startsWith('I')) && CAMPOS_I.every((c) => e[c] === 0))
    errores.I1 = 'Las tres corrientes no pueden ser cero: mide con el motor en marcha.';
  if (Object.keys(errores).length) return { ok: false, errores, faltan, vacio };
  // Sin ningún trío completo no hay nada que calcular; con uno completo, el otro a medias solo se avisa.
  if (nV !== 3 && nI !== 3) return { ok: false, errores, faltan: vacio ? [...CAMPOS_V] : faltan, vacio };

  const cifrasOut: Cifra[] = [];
  const grupos: GrupoBarras[] = [];
  const pasos: Paso[] = [];
  const avisos: string[] = [];
  /** Resumen aria-live por partes: alerta, tensión, dictamen, corriente y lo que falta. */
  const resumen = { alerta: '', tension: '', dictamen: '', corriente: '', falta: '' };

  /* ---------- tensiones */
  let tension: Resultado['tension'];
  let potencia: PotenciaAdmisible | undefined;
  if (nV === 3) {
    const a = analizarTrio([e.V1!, e.V2!, e.V3!]);
    const red = factorReduccion(a.pct, curva);
    tension = { ...a, reduccion: red };
    const donde = a.maximas.length ? `en ${cuales(a, ETIQUETAS_V)}` : 'tensiones iguales';

    cifrasOut.push({
      titulo: 'Desbalance de tensión',
      valor: fmtPct(a.pctRedondeado),
      detalle: `Desviación máxima ${conUnidad(corto(a.desviacionMax), 'V')} sobre un promedio de ${conUnidad(corto(a.promedio), 'V')}`,
      principal: true,
    });
    cifrasOut.push({
      titulo: 'Factor de reducción',
      valor: red.factor === null ? 'Sin factor' : fmtFactor(red.factor),
      detalle:
        red.zona === 'fuera'
          ? `La curva termina en ${pctFila(red.limiteCurva)}`
          : red.zona === 'sin-reduccion'
            ? `Sin reducción hasta ${pctFila(red.limiteSinReduccion)}`
            : red.exacto
              ? `Fila de ${pctFila(red.pct)} de la curva`
              : `Interpolado entre ${pctFila(red.inferior!.pct)} y ${pctFila(red.superior!.pct)}`,
      revision: red.revision,
    });
    grupos.push(barras(a, ETIQUETAS_V, 'V', 'Tensiones entre fases'));
    pasos.push(...pasosTrio(a, 'V', ETIQUETAS_V, 'V', 'tensiones entre fases', 'tensión'));
    pasos.push(pasoFactor(red));

    resumen.tension = (
      a.maximas.length
        ? `Desbalance de tensión: ${fmtPct(a.pctRedondeado)} (promedio ${conUnidad(corto(a.promedio), 'V')}; desviación máxima ${conUnidad(corto(a.desviacionMax), 'V')} ${donde}).`
        : 'Desbalance de tensión: 0,0 % (las tres tensiones son iguales).'
    );

    if (e.P !== undefined) {
      const unidad: UnidadPotencia = e.unidadP ?? 'HP';
      if (red.factor !== null) {
        potencia = potenciaAdmisible(e.P, unidad, red.factor);
        cifrasOut.push({
          titulo: 'Potencia admisible',
          valor: conUnidad(cifras3(potencia.admisible), unidad),
          detalle: `De ${conUnidad(cifras3(e.P), unidad)} de placa (${otraUnidad(potencia)})`,
          revision: red.revision,
        });
        pasos.push({
          titulo: 'Potencia admisible',
          html: `<i>P</i><sub>adm</sub> = <i>f</i> · <i>P</i> = ${fmtFactor(red.factor)} · ${conUnidad(cifras(e.P), unidad)} = <strong>${conUnidad(cifras3(potencia.admisible), unidad)}</strong> (${otraUnidad(potencia)})`,
          nota: 'Es la potencia que el motor puede dar sin sobrecalentarse mientras dure el desbalance.',
          revision: red.revision,
        });
      } else {
        cifrasOut.push({
          titulo: 'Potencia admisible',
          valor: 'No operar',
          detalle: `Con más de ${pctFila(red.limiteCurva)} no hay factor de reducción`,
          revision: red.revision,
        });
      }
    }

    // Avisos sobre las lecturas
    const mayor = Math.max(...a.valores);
    const menor = Math.min(...a.valores);
    if (mayor / menor >= RELACION_FASE_NEUTRO)
      avisos.push(
        'Una tensión es mucho menor que las otras. ¿La mediste entre fase y neutro? Usa las tres tensiones entre fases (L1-L2, L2-L3 y L3-L1).',
      );
    else if (a.pctRedondeado > DESBALANCE_SOSPECHOSO)
      avisos.push(
        `Un desbalance de más de ${DESBALANCE_SOSPECHOSO} % es poco común con el motor trabajando: revisa las lecturas y comprueba que no falte una fase.`,
      );
  } else if (e.P !== undefined) {
    avisos.push('La potencia admisible se calcula con el desbalance de tensión: escribe también las tres tensiones entre fases.');
  }

  /* ---------- corrientes */
  let corriente: Resultado['corriente'];
  if (nI === 3) {
    const a = analizarTrio([e.I1!, e.I2!, e.I3!]);
    const mayor = Math.max(...a.valores);
    const sinCorriente = [0, 1, 2].filter((i) => a.valores[i]! < UMBRAL_SIN_CORRIENTE * mayor);
    corriente = { ...a, sinCorriente };
    cifrasOut.push({
      titulo: 'Desbalance de corriente',
      valor: fmtPct(a.pctRedondeado),
      detalle: `Desviación máxima ${conUnidad(corto(a.desviacionMax), 'A')} sobre un promedio de ${conUnidad(corto(a.promedio), 'A')}`,
      principal: !tension,
    });
    grupos.push(barras(a, ETIQUETAS_I, 'A', 'Corrientes de línea'));
    pasos.push(...pasosTrio(a, 'I', ETIQUETAS_I, 'A', 'corrientes de línea', 'corriente'));
    resumen.corriente = `Desbalance de corriente: ${fmtPct(a.pctRedondeado)} (promedio ${conUnidad(corto(a.promedio), 'A')}).`;
  }

  /* ---------- relación entre los dos desbalances */
  let relacion: number | undefined;
  if (tension && corriente && tension.pct > 0) {
    relacion = corriente.pct / tension.pct;
    cifrasOut.push({
      titulo: 'Corriente frente a tensión',
      valor: `${cifras(relacion, 2)} veces`,
      detalle: 'El desbalance de corriente dividido entre el de tensión',
    });
    pasos.push({
      titulo: 'Relación entre los dos desbalances',
      html: `<i>D</i><sub>I</sub> / <i>D</i><sub>V</sub> = ${conUnidad(cifras(corriente.pct), '%')} / ${conUnidad(cifras(tension.pct), '%')} = <strong>${cifras(relacion, 2)}</strong>`,
      nota: 'Un desbalance de tensión pequeño produce uno de corriente varias veces mayor: por eso el motor se calienta.',
    });
  }

  /* ---------- dictamen */
  let dictamen: Dictamen;
  if (corriente && corriente.sinCorriente.length) {
    const fases = corriente.sinCorriente.map((i) => ETIQUETAS_I[i]!).join(' y ');
    dictamen = {
      estado: 'no-operar',
      titulo: 'Pérdida de fase',
      texto: `${corriente.sinCorriente.length > 1 ? 'Las fases' : 'La fase'} ${fases} casi no ${corriente.sinCorriente.length > 1 ? 'llevan' : 'lleva'} corriente: el motor está trabajando con dos fases. Detenlo y busca la causa (fusible, borne flojo o contacto del contactor).`,
      revision: false,
    };
    resumen.alerta = `Atención: pérdida de fase en ${fases}.`;
  } else if (tension) {
    const r = tension.reduccion;
    if (r.zona === 'fuera') {
      dictamen = {
        estado: 'no-operar',
        titulo: 'No operar',
        texto: `Pasa de ${pctFila(r.limiteCurva)}, donde termina la curva de NEMA MG 1: no se recomienda operar el motor. Corrige el desbalance antes de seguir.`,
        revision: r.revision,
      };
      resumen.dictamen = `Pasa de ${pctFila(r.limiteCurva)}: no se recomienda operar el motor.`;
    } else if (r.zona === 'sin-reduccion') {
      dictamen = {
        estado: 'normal',
        titulo: 'Sin reducción',
        texto: `No pasa de ${pctFila(r.limiteSinReduccion)}: el motor puede dar su potencia de placa.`,
        revision: r.revision,
      };
      resumen.dictamen = `No pasa de ${pctFila(r.limiteSinReduccion)}: sin reducción de potencia.`;
    } else {
      const f = r.factor!;
      const cuanto = potencia
        ? `${conUnidad(cifras3(potencia.admisible), potencia.unidad)} de sus ${conUnidad(cifras3(potencia.nominal), potencia.unidad)} de placa`
        : `el ${conUnidad(formatearNumero(redondear(f * 100, 0)), '%')} de su potencia de placa`;
      const enRevision = r.revision ? ' (en revisión técnica)' : '';
      if (f >= 1) {
        dictamen = {
          estado: 'reducir',
          titulo: 'Busca la causa',
          texto: `Pasa de ${pctFila(r.limiteSinReduccion)}, aunque la curva todavía no reduce la potencia de forma apreciable (factor ${fmtFactor(f)}). Corrige el desbalance antes de que crezca.`,
          revision: r.revision,
        };
        resumen.dictamen = `Pasa de ${pctFila(r.limiteSinReduccion)}; factor de reducción ${fmtFactor(f)}${enRevision}.`;
      } else {
        dictamen = {
          estado: 'reducir',
          titulo: 'Reducir la carga',
          texto: `Pasa de ${pctFila(r.limiteSinReduccion)}: mientras corriges la causa, el motor solo debe dar ${cuanto} (factor ${fmtFactor(f)}).`,
          revision: r.revision,
        };
        resumen.dictamen = `Factor de reducción ${fmtFactor(f)}${enRevision}: el motor solo debe dar ${cuanto}.`;
      }
    }
  } else {
    dictamen = {
      estado: 'informativo',
      titulo: 'Solo corrientes',
      texto: 'La reducción de potencia se calcula con el desbalance de tensión. Mide también las tres tensiones entre fases en los bornes del motor.',
      revision: false,
    };
  }

  if (faltan.length) {
    const lista = faltan.map(nombreCampo);
    const texto = lista.length <= 1 ? lista.join('') : `${lista.slice(0, -1).join(', ')} y ${lista[lista.length - 1]}`;
    resumen.falta = `Para el desbalance de ${nV === 3 ? 'corriente' : 'tensión'}, falta ${texto}.`;
  }

  return {
    ok: true,
    tension,
    corriente,
    relacion,
    potencia,
    faltan,
    dictamen,
    cifras: cifrasOut,
    barras: grupos,
    pasos,
    avisos,
    resumen: [resumen.alerta, resumen.tension, resumen.dictamen, resumen.corriente, resumen.falta].filter(Boolean).join(' '),
  };
}
