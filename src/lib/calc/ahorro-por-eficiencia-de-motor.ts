/**
 * C13 «Ahorro por eficiencia de motor» — lógica pura (Node y navegador).
 *
 *   P_eje  = P_placa · carga                    (kW; si la placa está en HP: HP · 0,7457)
 *   P_ent  = P_eje / η                          potencia que el motor toma de la red (kW)
 *   Pérd.  = P_ent − P_eje = P_eje · (1/η − 1)  (kW)
 *   ΔP     = P_eje · (1/η1 − 1/η2)              (kW)   [manifiesto C13]
 *   ΔE     = ΔP · h                             (kWh/año)
 *   Ahorro = ΔE · tarifa                        (USD o Bs. por año)
 *   Retorno simple = inversión / ahorro anual   (años)
 *
 * Tabla OPCIONAL: iec-60034-30-1-ie-60hz-4p (eficiencia nominal mínima de cada clase IE, motores de
 * 4 polos a 60 Hz). Este módulo NO importa JSON ni escribe valores de tabla: el componente importa la
 * tabla en el servidor y la reduce con `tablaIEDesdeJson`. Mientras la tabla tenga verificado:false,
 * las cifras, celdas y pasos que dependen de ella llevan `revision: true` y la interfaz les pone la
 * insignia «En revisión técnica». Potencias intermedias: regla del punto medio (IEC 60034-30-1,
 * apartado 5.4.5, descrita en las notas de la tabla).
 *
 * API:
 *  - `evaluarFormulario(form, datosIE)`  textos del formulario → Resultado listo para pintar
 *    (cifras, tabla comparativa, pasos «Cómo se calculó», avisos y resumen para aria-live).
 *  - `calcularAhorro(entrada, datosIE)`  lo mismo con números ya leídos (η y carga en fracción).
 *  - Fórmulas: `potenciaKw`, `potenciaEntrada`, `perdidas`, `diferenciaPotencia`, `energiaAnual`,
 *    `retornoSimple`.
 *  - Tabla IE: `tablaIEDesdeJson`, `eficienciaIE`.
 *  - Lectura y formato: `leerCampo`, `leerFraccion`, `leerPotencia`, `cifras`, `fijo`, `fmtPct`, `fmtDinero`.
 *
 * Caso de aceptación (fórmula del manifiesto y ejemplo de la página): placa 15 kW al 80 % de carga,
 * η1 = 88,0 %, η2 = 93,6 %, 6000 h/año, 0,10 USD/kWh, inversión 1200 USD →
 * P_eje = 12 kW; ΔP = 0,8159 kW; ΔE = 4895,1 kWh/año; ahorro = 489,51 USD/año; retorno = 2,45 años.
 *
 * Los textos separan número y unidad con un espacio no separable (U+00A0). El HTML de los pasos
 * lo genera solo esta biblioteca (únicamente <sub>, <strong> e <i>), nunca la persona.
 */
import { formatearNumero, leerNumero } from '../markdown/numeros.ts';

/* ================================================================== constantes y tipos */

/** kW por caballo de fuerza (HP): 745,7 W, igual que la calculadora C04. */
export const KW_POR_HP = 0.7457;
/** Horas de un año de 365 días (24 h · 365). */
export const HORAS_ANIO = 8760;
/** Potencia (kW) hasta la que se usa la última fila tabulada (notas de la tabla: 185 kW cubre hasta 200 kW). */
export const IE_KW_MAX = 200;
/** Una potencia a menos de 1 % de una fila tabulada se toma como esa fila (1 HP = 0,7457 kW → fila 0,75). */
export const TOL_FILA = 0.01;

export const CLASES_IE = ['ie1', 'ie2', 'ie3', 'ie4'] as const;
export type ClaseIE = (typeof CLASES_IE)[number];
/** De dónde sale la eficiencia: dato de placa (o de ensayo) o el mínimo de una clase IE. */
export type FuenteEficiencia = 'placa' | ClaseIE;
export type UnidadPotencia = 'kW' | 'HP';
export type Moneda = 'USD' | 'Bs';
export type Campo = 'P' | 'carga' | 'fuente1' | 'eta1' | 'fuente2' | 'eta2' | 'horas' | 'tarifa' | 'inversion';

export const NOMBRE_CLASE: Readonly<Record<ClaseIE, string>> = { ie1: 'IE1', ie2: 'IE2', ie3: 'IE3', ie4: 'IE4' };
export const SIMBOLO_MONEDA: Readonly<Record<Moneda, string>> = { USD: 'USD', Bs: 'Bs.' };

const NOMBRE_CAMPO: Readonly<Record<Campo, string>> = {
  P: 'la potencia de placa',
  carga: 'la carga',
  fuente1: 'de dónde sale la eficiencia del motor actual',
  eta1: 'la eficiencia del motor actual',
  fuente2: 'de dónde sale la eficiencia del motor nuevo',
  eta2: 'la eficiencia del motor nuevo',
  horas: 'las horas de trabajo al año',
  tarifa: 'el costo del kWh',
  inversion: 'la inversión',
};

/** Nombre del campo en minúscula, para «Falta …». */
export function nombreCampo(c: Campo): string {
  return NOMBRE_CAMPO[c];
}

/** Forma mínima de src/data/tablas/iec-60034-30-1-ie-60hz-4p.json (la que da una importación JSON). */
export interface TablaIEJson {
  id: string;
  norma?: string;
  verificado: boolean;
  filas: ReadonlyArray<Readonly<Record<string, string | number | null>>>;
}

/** Fila reducida: potencia (kW) y eficiencia mínima (%) de cada clase. */
export interface FilaIE {
  kw: number;
  ie1: number;
  ie2: number;
  ie3: number;
  ie4: number;
}

/** Lo que viaja al navegador (data-datos). */
export interface DatosIE {
  tabla: string;
  norma: string;
  verificado: boolean;
  /** Ordenadas por potencia creciente. */
  filas: FilaIE[];
}

export interface ConsultaIE {
  clase: ClaseIE;
  /** Potencia de placa consultada (kW). */
  kw: number;
  /** Valor de la tabla (%). */
  porcentaje: number;
  /** El mismo valor en fracción (0,93). */
  eta: number;
  /** Fila de la tabla de la que sale el valor. */
  fila: FilaIE;
  /**
   * exacta: la potencia coincide con una fila (± 1 %); menor/mayor: queda entre dos filas y la regla
   * del punto medio toma la eficiencia menor o la mayor; ultima: entre la última fila y IE_KW_MAX.
   */
  regla: 'exacta' | 'menor' | 'mayor' | 'ultima';
  /** Filas vecinas cuando regla es menor o mayor. */
  vecinas?: readonly [FilaIE, FilaIE] | undefined;
  verificado: boolean;
}

export interface EntradaAhorro {
  /** Potencia de placa en `unidad`. */
  P?: number | undefined;
  /** Defecto: kW. */
  unidad?: UnidadPotencia | undefined;
  /** Fracción de la potencia de placa que entrega el motor (0,8). Defecto: 1. */
  carga?: number | undefined;
  /** Defecto: placa. */
  fuente1?: FuenteEficiencia | undefined;
  /** Eficiencia del motor actual en fracción (0,88). Obligatoria si fuente1 = placa. */
  eta1?: number | undefined;
  fuente2?: FuenteEficiencia | undefined;
  /** Eficiencia del motor nuevo en fracción. Obligatoria si fuente2 = placa. */
  eta2?: number | undefined;
  /** Horas de trabajo al año. */
  horas?: number | undefined;
  /** Costo de la energía por kWh, en `moneda`. Opcional. */
  tarifa?: number | undefined;
  /** Inversión a recuperar (precio del motor nuevo, o la diferencia con rebobinar). Opcional. */
  inversion?: number | undefined;
  /** Defecto: USD. */
  moneda?: Moneda | undefined;
}

/** Textos y opciones tal como salen del formulario. */
export interface FormularioAhorro {
  P: string;
  unidad: UnidadPotencia;
  carga: string;
  fuente1: FuenteEficiencia;
  eta1: string;
  fuente2: FuenteEficiencia;
  eta2: string;
  horas: string;
  tarifa: string;
  inversion: string;
  moneda: Moneda;
}

export interface DatosMotor {
  fuente: FuenteEficiencia;
  /** Fracción. */
  eta: number;
  consulta?: ConsultaIE | undefined;
  /** Potencia que toma de la red (kW). */
  Pent: number;
  /** Pérdidas (kW). */
  perdidas: number;
  /** Energía que toma de la red en un año (kWh). */
  energia: number;
  /** Costo de esa energía en un año (moneda), si hay tarifa. */
  costo?: number | undefined;
  /** La eficiencia sale de una tabla sin verificar. */
  revision: boolean;
}

export interface Cifra {
  /** HTML corto generado aquí. */
  titulo: string;
  valor: string;
  detalle?: string | undefined;
  principal?: boolean | undefined;
  revision?: boolean | undefined;
}

export interface Celda {
  texto: string;
  revision?: boolean | undefined;
}

export interface FilaComparacion {
  /** HTML corto generado aquí. */
  magnitud: string;
  actual: Celda;
  nuevo: Celda;
  diferencia: Celda;
}

export interface PasoCalculo {
  titulo: string;
  /** HTML corto y seguro (solo <sub>, <strong>, <i>): lo genera esta biblioteca. */
  html: string;
  nota?: string | undefined;
  revision?: boolean | undefined;
}

export interface ResultadoAhorro {
  ok: true;
  unidad: UnidadPotencia;
  /** Potencia de placa tal como se escribió (en `unidad`). */
  Pescrita: number;
  /** Potencia de placa en kW. */
  Pplaca: number;
  /** Fracción. */
  carga: number;
  /** Potencia en el eje (kW). */
  Peje: number;
  actual: DatosMotor;
  nuevo: DatosMotor;
  /** Potencia que se deja de tomar de la red (kW). Negativa si el motor nuevo es menos eficiente. */
  dP: number;
  horas: number;
  /** Energía ahorrada en un año (kWh). */
  dE: number;
  moneda: Moneda;
  tarifa?: number | undefined;
  /** Dinero ahorrado en un año. */
  ahorro?: number | undefined;
  inversion?: number | undefined;
  /** Años; Infinity si no hay ahorro. Solo con tarifa e inversión. */
  retorno?: number | undefined;
  /** Fracción en que bajan las pérdidas: 1 − pérdidas2 / pérdidas1. */
  reduccionPerdidas: number;
  /** Algún valor depende de una tabla sin verificar. */
  revision: boolean;
  cifras: Cifra[];
  comparacion: FilaComparacion[];
  pasos: PasoCalculo[];
  avisos: string[];
  /** Una o dos frases para el <output aria-live>. */
  resumen: string;
}

export interface FalloAhorro {
  ok: false;
  /** Campos con un valor que no se puede usar (mensaje para la persona). */
  errores: Partial<Record<Campo, string>>;
  /** Campos obligatorios vacíos. */
  faltan: Campo[];
}

export type Resultado = ResultadoAhorro | FalloAhorro;

/** Datos del botón «Ejemplo» (los mismos del ejemplo resuelto de la página). */
export const EJEMPLO: Readonly<FormularioAhorro> = Object.freeze({
  P: '15',
  unidad: 'kW',
  carga: '80',
  fuente1: 'placa',
  eta1: '88',
  fuente2: 'placa',
  eta2: '93,6',
  horas: '6000',
  tarifa: '0,10',
  inversion: '1200',
  moneda: 'USD',
});

/* ================================================================== fórmulas */

/** Potencia de placa en kW. */
export function potenciaKw(P: number, unidad: UnidadPotencia): number {
  return unidad === 'HP' ? P * KW_POR_HP : P;
}

/** Potencia que toma de la red (kW) un motor que entrega Peje (kW) con eficiencia η (fracción). */
export function potenciaEntrada(Peje: number, eta: number): number {
  if (!(eta > 0 && eta < 1)) throw new RangeError(`eficiencia fuera de rango: ${eta}`);
  return Peje / eta;
}

/** Pérdidas (kW): P_eje · (1/η − 1). */
export function perdidas(Peje: number, eta: number): number {
  return potenciaEntrada(Peje, eta) - Peje;
}

/** ΔP = P_eje · (1/η1 − 1/η2), en kW. Positiva cuando el motor 2 es más eficiente. */
export function diferenciaPotencia(Peje: number, eta1: number, eta2: number): number {
  return potenciaEntrada(Peje, eta1) - potenciaEntrada(Peje, eta2);
}

/** Energía (kWh) de una potencia (kW) durante `horas`. */
export function energiaAnual(kw: number, horas: number): number {
  return kw * horas;
}

/** Retorno simple (años): inversión / ahorro anual. Infinity si no hay ahorro. */
export function retornoSimple(inversion: number, ahorroAnual: number): number {
  return ahorroAnual > 0 ? inversion / ahorroAnual : Number.POSITIVE_INFINITY;
}

/* ================================================================== tabla IE */

function numeroCelda(v: string | number | null | undefined, donde: string): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? leerNumero(v) : null;
  if (n === null || !Number.isFinite(n)) throw new Error(`${donde}: se esperaba un número y hay «${String(v)}».`);
  return n;
}

/** Reduce iec-60034-30-1-ie-60hz-4p.json a lo que usa la calculadora. */
export function tablaIEDesdeJson(t: TablaIEJson): DatosIE {
  const filas = t.filas.map((f, i): FilaIE => {
    const donde = `${t.id}, fila ${i + 1}`;
    return {
      kw: numeroCelda(f['kw'], `${donde} (kw)`),
      ie1: numeroCelda(f['ie1'], `${donde} (ie1)`),
      ie2: numeroCelda(f['ie2'], `${donde} (ie2)`),
      ie3: numeroCelda(f['ie3'], `${donde} (ie3)`),
      ie4: numeroCelda(f['ie4'], `${donde} (ie4)`),
    };
  });
  if (filas.length === 0) throw new Error(`${t.id}: la tabla no tiene filas.`);
  filas.sort((a, b) => a.kw - b.kw);
  return { tabla: t.id, norma: t.norma ?? t.id, verificado: t.verificado === true, filas };
}

/**
 * Eficiencia mínima de la clase `clase` para un motor de `kw` (potencia de placa).
 * Potencia intermedia (punto medio entre dos filas): en el punto medio o por encima se toma la
 * eficiencia mayor; por debajo, la menor. Devuelve null fuera del alcance de la tabla.
 */
export function eficienciaIE(d: DatosIE, kw: number, clase: ClaseIE): ConsultaIE | null {
  const filas = d.filas;
  if (!(kw > 0) || filas.length === 0) return null;
  const primera = filas[0]!;
  const ultima = filas[filas.length - 1]!;
  const base = { clase, kw, verificado: d.verificado };
  const con = (fila: FilaIE, regla: ConsultaIE['regla'], porcentaje: number, vecinas?: readonly [FilaIE, FilaIE]): ConsultaIE => ({
    ...base,
    porcentaje,
    eta: porcentaje / 100,
    fila,
    regla,
    vecinas,
  });

  const cercana = filas.find((f) => Math.abs(kw - f.kw) <= f.kw * TOL_FILA);
  if (cercana) return con(cercana, 'exacta', cercana[clase]);
  if (kw < primera.kw) return null;
  if (kw > ultima.kw) return kw <= IE_KW_MAX ? con(ultima, 'ultima', ultima[clase]) : null;

  for (let i = 0; i < filas.length - 1; i++) {
    const a = filas[i]!;
    const b = filas[i + 1]!;
    if (kw > a.kw && kw < b.kw) {
      const medio = (a.kw + b.kw) / 2;
      const ea = a[clase];
      const eb = b[clase];
      if (kw >= medio) return con(ea > eb ? a : b, 'mayor', Math.max(ea, eb), [a, b]);
      return con(ea < eb ? a : b, 'menor', Math.min(ea, eb), [a, b]);
    }
  }
  return null;
}

/* ================================================================== lectura de campos */

/** Número escrito por la persona (coma o punto). undefined si está vacío; null si no es un número. */
export function leerCampo(texto: string): number | null | undefined {
  if (texto.trim() === '') return undefined;
  return leerNumero(texto);
}

/**
 * Porcentaje o fracción → fracción: «88», «88 %» y «0,88» dan 0,88. Un valor mayor que 1 (o con «%»)
 * se lee como porcentaje; uno de 1 o menos, como fracción.
 */
export function leerFraccion(texto: string): number | null | undefined {
  const v = leerCampo(texto);
  if (v === undefined || v === null) return v;
  return /%\s*$/.test(texto) || v > 1 ? v / 100 : v;
}

/** Potencia con unidad opcional al final («20 HP», «15 kW»); sin unidad, la del selector. */
export function leerPotencia(texto: string, unidad: UnidadPotencia): { valor: number | null | undefined; unidad: UnidadPotencia } {
  const m = /(hp|kw)\s*$/i.exec(texto.trim());
  const u: UnidadPotencia = m ? (m[1]!.toLowerCase() === 'hp' ? 'HP' : 'kW') : unidad;
  return { valor: leerCampo(texto), unidad: u };
}

/* ================================================================== formato */

const NB = ' ';
const MENOS = '−';

/** Número con `d` decimales fijos y coma decimal: fijo(85.92, 1) → «85,9». */
export function fijo(x: number, d: number): string {
  return formatearNumero(x, { decimales: d }).replace(/^-/, MENOS);
}

/** Número con `n` cifras significativas, sin ceros sobrantes: cifras(0.815854) → «0,8159». */
export function cifras(x: number, n = 4): string {
  if (x === 0 || !Number.isFinite(x)) return fijo(x, 0);
  const d = Math.min(6, Math.max(0, n - 1 - Math.floor(Math.log10(Math.abs(x)))));
  const s = fijo(x, d);
  return s.includes(',') ? s.replace(/0+$/, '').replace(/,$/, '') : s;
}

/** Fracción → porcentaje con 1 decimal: 0.936 → «93,6 %». */
export function fmtPct(fraccion: number): string {
  return `${fijo(fraccion * 100, 1)}${NB}%`;
}

/** Dinero con 2 decimales (ninguno si es entero) y su moneda: «489,51 USD», «1200 USD». */
export function fmtDinero(x: number, moneda: Moneda): string {
  return `${fijo(x, Number.isInteger(x) ? 0 : 2)}${NB}${SIMBOLO_MONEDA[moneda]}`;
}

/** Costo del kWh con al menos 2 decimales (hasta 4): 0.1 → «0,10». */
export function fmtTarifa(x: number): string {
  const s = cifras(x, 4);
  const dec = s.includes(',') ? s.length - s.indexOf(',') - 1 : 0;
  return dec >= 2 ? s : fijo(x, 2);
}

const kw = (x: number): string => `${cifras(x, 4)}${NB}kW`;
const kwh = (x: number, n = 5): string => `${cifras(x, n)}${NB}kWh`;
const anios = (x: number): string => `${fijo(x, 1)}${NB}${fijo(x, 1) === '1,0' ? 'año' : 'años'}`;
const meses = (x: number): string => {
  const m = Math.round(x * 12);
  return `${m}${NB}${m === 1 ? 'mes' : 'meses'}`;
};
const eta = (n: 1 | 2): string => `η<sub>${n}</sub>`;
const etiquetaFila = (f: FilaIE): string => `${cifras(f.kw, 4)}${NB}kW`;

/* ================================================================== validación */

function validar(e: EntradaAhorro, datos: DatosIE | null | undefined): FalloAhorro | null {
  const errores: Partial<Record<Campo, string>> = {};
  const faltan: Campo[] = [];
  const unidad = e.unidad ?? 'kW';

  if (e.P === undefined) faltan.push('P');
  else if (!(e.P > 0)) errores.P = 'La potencia debe ser mayor que cero.';

  if (e.carga !== undefined && !(e.carga > 0 && e.carga <= 1.5))
    errores.carga = `Escribe una carga mayor que 0 y de hasta 150${NB}%.`;

  const Pkw = e.P !== undefined && e.P > 0 ? potenciaKw(e.P, unidad) : undefined;
  for (const n of [1, 2] as const) {
    const fuente = (n === 1 ? e.fuente1 : e.fuente2) ?? 'placa';
    const campoEta: Campo = n === 1 ? 'eta1' : 'eta2';
    const campoFuente: Campo = n === 1 ? 'fuente1' : 'fuente2';
    if (fuente === 'placa') {
      const v = n === 1 ? e.eta1 : e.eta2;
      if (v === undefined) faltan.push(campoEta);
      else if (!(v > 0 && v < 1)) errores[campoEta] = `La eficiencia va entre 0 y 100${NB}% (sin llegar a 100${NB}%).`;
    } else if (!datos) {
      errores[campoFuente] = 'La tabla de clases IE no está disponible: escribe la eficiencia de placa.';
    } else if (Pkw !== undefined && !eficienciaIE(datos, Pkw, fuente)) {
      errores[campoFuente] =
        `La tabla de clases IE cubre de ${cifras(datos.filas[0]!.kw)}${NB}kW a ${cifras(IE_KW_MAX)}${NB}kW ` +
        `y este motor tiene ${kw(Pkw)}: escribe la eficiencia de placa.`;
    }
  }

  if (e.horas === undefined) faltan.push('horas');
  else if (!(e.horas > 0)) errores.horas = 'Las horas deben ser más que cero.';
  else if (e.horas > HORAS_ANIO) errores.horas = `Un año tiene ${HORAS_ANIO}${NB}h (24${NB}h × 365 días).`;

  if (e.tarifa !== undefined && !(e.tarifa > 0)) errores.tarifa = 'El costo del kWh debe ser mayor que cero.';
  if (e.inversion !== undefined && !(e.inversion >= 0)) errores.inversion = 'La inversión no puede ser negativa.';

  return Object.keys(errores).length || faltan.length ? { ok: false, errores, faltan } : null;
}

/* ================================================================== cálculo */

function datosMotor(
  n: 1 | 2,
  e: EntradaAhorro,
  Pplaca: number,
  Peje: number,
  horas: number,
  datos: DatosIE | null | undefined,
): DatosMotor {
  const fuente = (n === 1 ? e.fuente1 : e.fuente2) ?? 'placa';
  let consulta: ConsultaIE | undefined;
  let valor: number;
  if (fuente === 'placa') {
    valor = (n === 1 ? e.eta1 : e.eta2)!;
  } else {
    consulta = eficienciaIE(datos!, Pplaca, fuente)!;
    valor = consulta.eta;
  }
  const Pent = potenciaEntrada(Peje, valor);
  const m: DatosMotor = {
    fuente,
    eta: valor,
    consulta,
    Pent,
    perdidas: Pent - Peje,
    energia: energiaAnual(Pent, horas),
    revision: consulta !== undefined && !consulta.verificado,
  };
  if (e.tarifa !== undefined) m.costo = m.energia * e.tarifa;
  return m;
}

/** Calcula el ahorro con números ya leídos (η y carga en fracción). */
export function calcularAhorro(e: EntradaAhorro, datos?: DatosIE | null): Resultado {
  const fallo = validar(e, datos);
  if (fallo) return fallo;
  const unidad = e.unidad ?? 'kW';
  const moneda = e.moneda ?? 'USD';
  const Pescrita = e.P!;
  const Pplaca = potenciaKw(Pescrita, unidad);
  const carga = e.carga ?? 1;
  const Peje = Pplaca * carga;
  const horas = e.horas!;

  const actual = datosMotor(1, e, Pplaca, Peje, horas, datos);
  const nuevo = datosMotor(2, e, Pplaca, Peje, horas, datos);
  const dP = diferenciaPotencia(Peje, actual.eta, nuevo.eta);
  const dE = energiaAnual(dP, horas);
  const ahorro = e.tarifa !== undefined ? dE * e.tarifa : undefined;
  const retorno = ahorro !== undefined && e.inversion !== undefined ? retornoSimple(e.inversion, ahorro) : undefined;
  const revision = actual.revision || nuevo.revision;

  const r: ResultadoAhorro = {
    ok: true,
    unidad,
    Pescrita,
    Pplaca,
    carga,
    Peje,
    actual,
    nuevo,
    dP,
    horas,
    dE,
    moneda,
    tarifa: e.tarifa,
    ahorro,
    inversion: e.inversion,
    retorno,
    reduccionPerdidas: 1 - nuevo.perdidas / actual.perdidas,
    revision,
    cifras: [],
    comparacion: [],
    pasos: [],
    avisos: [],
    resumen: '',
  };
  r.avisos = avisos(r, e);
  r.cifras = cifrasClave(r);
  r.comparacion = comparacion(r);
  r.pasos = pasos(r);
  r.resumen = resumen(r);
  return r;
}

/** Lee los textos del formulario y calcula. */
export function evaluarFormulario(f: FormularioAhorro, datos?: DatosIE | null): Resultado {
  const errores: Partial<Record<Campo, string>> = {};
  const NO_NUMERO = 'Escribe solo el número; puedes usar coma o punto decimal.';
  const leer = (c: Campo, v: number | null | undefined): number | undefined => {
    if (v === null) {
      errores[c] = NO_NUMERO;
      return undefined;
    }
    return v;
  };
  const pot = leerPotencia(f.P, f.unidad);
  const e: EntradaAhorro = {
    P: leer('P', pot.valor),
    unidad: pot.unidad,
    carga: leer('carga', leerFraccion(f.carga)),
    fuente1: f.fuente1,
    eta1: f.fuente1 === 'placa' ? leer('eta1', leerFraccion(f.eta1)) : undefined,
    fuente2: f.fuente2,
    eta2: f.fuente2 === 'placa' ? leer('eta2', leerFraccion(f.eta2)) : undefined,
    horas: leer('horas', leerCampo(f.horas)),
    tarifa: leer('tarifa', leerCampo(f.tarifa)),
    inversion: leer('inversion', leerCampo(f.inversion)),
    moneda: f.moneda,
  };
  const r = calcularAhorro(e, datos);
  if (Object.keys(errores).length === 0) return r;
  // Un campo ilegible no cuenta como «falta»: se informa como error.
  const base = r.ok ? { errores: {}, faltan: [] as Campo[] } : r;
  return {
    ok: false,
    errores: { ...base.errores, ...errores },
    faltan: base.faltan.filter((c) => !(c in errores)),
  };
}

/* ================================================================== presentación */

function avisos(r: ResultadoAhorro, e: EntradaAhorro): string[] {
  const a: string[] = [];
  if (r.dP < 0) {
    a.push(`El motor nuevo es menos eficiente que el actual: tomaría ${kw(-r.dP)} más de la red.`);
  } else if (r.dP === 0) {
    a.push('Las dos eficiencias son iguales: el cambio no ahorra energía.');
  }
  if (r.carga < 0.5) {
    a.push(
      `Con menos de 50${NB}% de carga, la eficiencia real de un motor suele quedar por debajo de la de placa: ` +
        'toma el resultado como aproximado y estudia si un motor más pequeño conviene más.',
    );
  } else if (r.carga > 1) {
    a.push(`Con más de 100${NB}% de carga el motor trabaja sobrecargado: revisa su factor de servicio y su protección.`);
  }
  for (const [n, m] of [[1, r.actual], [2, r.nuevo]] as const) {
    if (m.fuente === 'placa' && m.eta < 0.5) a.push(`La eficiencia ${n === 1 ? 'del motor actual' : 'del motor nuevo'} es muy baja para un motor trifásico: revisa el dato.`);
  }
  if (r.actual.fuente !== 'placa') {
    a.push(
      'Para el motor actual usaste el mínimo de su clase cuando era nuevo. Si lo han rebobinado o tiene muchos años, ' +
        'su eficiencia real puede ser menor y el ahorro, mayor.',
    );
  }
  if (e.inversion !== undefined && e.tarifa === undefined) a.push('Para calcular el retorno de la inversión escribe también el costo del kWh.');
  return a;
}

function textoRetorno(r: ResultadoAhorro): string {
  if (r.retorno === undefined) return '';
  if (!Number.isFinite(r.retorno)) return 'no se recupera';
  return `${anios(r.retorno)} (${meses(r.retorno)})`;
}

function cifrasClave(r: ResultadoAhorro): Cifra[] {
  const rev = r.revision;
  const out: Cifra[] = [];
  if (r.ahorro !== undefined && r.tarifa !== undefined) {
    out.push({
      titulo: 'Ahorro al año',
      valor: fmtDinero(r.ahorro, r.moneda),
      detalle: `${kwh(r.dE, 4)} × ${fmtTarifa(r.tarifa)}${NB}${SIMBOLO_MONEDA[r.moneda]}/kWh`,
      principal: true,
      revision: rev,
    });
  }
  out.push({
    titulo: 'Energía ahorrada al año',
    valor: kwh(r.dE, 4),
    detalle: `${kw(r.dP)} durante ${cifras(r.horas, 5)}${NB}h`,
    principal: r.ahorro === undefined,
    revision: rev,
  });
  out.push({
    titulo: 'Potencia que se deja de tomar, Δ<i>P</i>',
    valor: kw(r.dP),
    detalle: `de ${kw(r.actual.Pent)} a ${kw(r.nuevo.Pent)} de la red`,
    revision: rev,
  });
  if (r.retorno !== undefined && r.inversion !== undefined && r.ahorro !== undefined) {
    const finito = Number.isFinite(r.retorno);
    out.push({
      titulo: 'Retorno de la inversión',
      valor: finito ? anios(r.retorno) : textoRetorno(r),
      detalle: finito
        ? `${meses(r.retorno)}: ${fmtDinero(r.inversion, r.moneda)} ÷ ${fmtDinero(r.ahorro, r.moneda)}/año`
        : 'sin ahorro no hay retorno',
      revision: rev,
    });
  }
  return out;
}

/**
 * Comparación de los dos motores. La insignia va en las celdas de eficiencia que salen de la tabla;
 * el resto de la tabla depende de ellas y la interfaz pone la insignia en su título (r.revision).
 */
function comparacion(r: ResultadoAhorro): FilaComparacion[] {
  const c = (texto: string, revision = false): Celda => ({ texto, revision });
  const signo = (x: number): string => (x > 0 ? `${MENOS}${NB}` : x < 0 ? `+${NB}` : '');
  const filas: FilaComparacion[] = [
    { magnitud: 'Potencia en el eje', actual: c(kw(r.Peje)), nuevo: c(kw(r.Peje)), diferencia: c('—') },
    {
      magnitud: 'Eficiencia <i>η</i>',
      actual: c(fmtPct(r.actual.eta), r.actual.revision),
      nuevo: c(fmtPct(r.nuevo.eta), r.nuevo.revision),
      diferencia: c(`${r.nuevo.eta >= r.actual.eta ? '+' : MENOS}${NB}${fijo(Math.abs(r.nuevo.eta - r.actual.eta) * 100, 1)} puntos`),
    },
    {
      magnitud: 'Potencia de la red',
      actual: c(kw(r.actual.Pent)),
      nuevo: c(kw(r.nuevo.Pent)),
      diferencia: c(`${signo(r.dP)}${kw(Math.abs(r.dP))}`),
    },
    {
      magnitud: 'Pérdidas',
      actual: c(kw(r.actual.perdidas)),
      nuevo: c(kw(r.nuevo.perdidas)),
      diferencia: c(`${signo(r.dP)}${fijo(Math.abs(r.reduccionPerdidas) * 100, 1)}${NB}%`),
    },
    {
      magnitud: 'Energía al año',
      actual: c(kwh(r.actual.energia, 4)),
      nuevo: c(kwh(r.nuevo.energia, 4)),
      diferencia: c(`${signo(r.dE)}${kwh(Math.abs(r.dE), 4)}`),
    },
  ];
  if (r.actual.costo !== undefined && r.nuevo.costo !== undefined && r.ahorro !== undefined) {
    filas.push({
      magnitud: 'Costo de la energía al año',
      actual: c(fmtDinero(r.actual.costo, r.moneda)),
      nuevo: c(fmtDinero(r.nuevo.costo, r.moneda)),
      diferencia: c(`${signo(r.ahorro)}${fmtDinero(Math.abs(r.ahorro), r.moneda)}`),
    });
  }
  return filas;
}

function pasoEficiencia(n: 1 | 2, m: DatosMotor): PasoCalculo {
  const quien = n === 1 ? 'motor actual' : 'motor nuevo';
  if (!m.consulta) {
    return { titulo: `Eficiencia del ${quien}`, html: `${eta(n)} = <strong>${fmtPct(m.eta)}</strong> = ${cifras(m.eta, 4)} (dato de placa o de ensayo)` };
  }
  const q = m.consulta;
  const clase = NOMBRE_CLASE[q.clase];
  let nota: string;
  switch (q.regla) {
    case 'exacta':
      nota = `Fila de ${etiquetaFila(q.fila)} de la tabla de 4 polos a 60${NB}Hz.`;
      break;
    case 'ultima':
      nota = `Por encima de la última fila (${etiquetaFila(q.fila)}) y hasta ${cifras(IE_KW_MAX)}${NB}kW se toma esa fila, según las notas de la tabla.`;
      break;
    default: {
      const [a, b] = q.vecinas!;
      const medio = (a.kw + b.kw) / 2;
      nota =
        `${kw(q.kw)} queda entre las filas de ${etiquetaFila(a)} y ${etiquetaFila(b)}; el punto medio es ${kw(medio)}. ` +
        (q.regla === 'mayor' ? 'En el punto medio o por encima se toma la eficiencia mayor.' : 'Por debajo del punto medio se toma la eficiencia menor.');
    }
  }
  return {
    titulo: `Eficiencia del ${quien}: mínimo de la clase ${clase}`,
    html: `${eta(n)} = <strong>${fmtPct(m.eta)}</strong> = ${cifras(m.eta, 4)} (${clase}, motor de ${kw(q.kw)}, 4 polos, 60${NB}Hz)`,
    nota,
    revision: m.revision,
  };
}

function pasos(r: ResultadoAhorro): PasoCalculo[] {
  const rev = r.revision;
  const out: PasoCalculo[] = [];
  const eje = `<i>P</i><sub>eje</sub>`;
  let html = '';
  if (r.unidad === 'HP') {
    html += `<i>P</i><sub>placa</sub> = ${cifras(r.Pescrita, 5)}${NB}HP × ${fijo(KW_POR_HP, 4)}${NB}kW/HP = ${kw(r.Pplaca)}. `;
  }
  html += `${eje} = <i>P</i><sub>placa</sub> · carga = ${kw(r.Pplaca)} × ${cifras(r.carga, 4)} = <strong>${kw(r.Peje)}</strong>`;
  out.push({
    titulo: 'Potencia que entrega el motor en el eje',
    html,
    nota: r.carga === 1 ? `Con 100${NB}% de carga se supone que entrega toda su potencia de placa; si trabaja más descargado, el ahorro real es menor.` : `Carga de ${cifras(r.carga * 100, 4)}${NB}%: la fracción de la potencia de placa que entrega de verdad.`,
  });
  out.push(pasoEficiencia(1, r.actual));
  out.push(pasoEficiencia(2, r.nuevo));
  out.push({
    titulo: 'Potencia que toma cada motor de la red',
    html:
      `<i>P</i><sub>ent</sub> = ${eje} / <i>η</i>: ${cifras(r.Peje, 4)} / ${cifras(r.actual.eta, 4)} = ${kw(r.actual.Pent)} ` +
      `y ${cifras(r.Peje, 4)} / ${cifras(r.nuevo.eta, 4)} = ${kw(r.nuevo.Pent)}`,
    nota: `Lo que sobra sobre ${eje} son pérdidas (calor): ${kw(r.actual.perdidas)} en el actual y ${kw(r.nuevo.perdidas)} en el nuevo.`,
    revision: rev,
  });
  out.push({
    titulo: 'Potencia que se deja de tomar',
    html:
      `Δ<i>P</i> = ${eje} · (1/${eta(1)} − 1/${eta(2)}) = ${cifras(r.Peje, 4)} × (1/${cifras(r.actual.eta, 4)} − 1/${cifras(r.nuevo.eta, 4)}) = ` +
      `<strong>${kw(r.dP)}</strong>`,
    nota: r.dP < 0 ? 'Negativa: el motor nuevo tomaría más potencia que el actual.' : undefined,
    revision: rev,
  });
  out.push({
    titulo: 'Energía al año',
    html: `Δ<i>E</i> = Δ<i>P</i> · <i>h</i> = ${kw(r.dP)} × ${cifras(r.horas, 5)}${NB}h = <strong>${kwh(r.dE)}</strong>`,
    revision: rev,
  });
  if (r.ahorro !== undefined && r.tarifa !== undefined) {
    const m = SIMBOLO_MONEDA[r.moneda];
    out.push({
      titulo: 'Dinero al año',
      html: `Ahorro = Δ<i>E</i> · tarifa = ${kwh(r.dE)} × ${fmtTarifa(r.tarifa)}${NB}${m}/kWh = <strong>${fmtDinero(r.ahorro, r.moneda)}</strong>`,
      nota: 'Solo cuenta la energía (kWh). Los cargos por demanda o por potencia contratada de la factura no entran en la cuenta.',
      revision: rev,
    });
  }
  if (r.retorno !== undefined && r.inversion !== undefined && r.ahorro !== undefined) {
    out.push({
      titulo: 'Retorno simple de la inversión',
      html: Number.isFinite(r.retorno)
        ? `Retorno = inversión / ahorro = ${fmtDinero(r.inversion, r.moneda)} / ${fmtDinero(r.ahorro, r.moneda)} por año = ` +
          `${cifras(r.retorno, 3)} años ≈ <strong>${textoRetorno(r)}</strong>`
        : 'Sin ahorro anual, la inversión no se recupera con energía.',
      nota: 'Retorno simple: no cuenta intereses, inflación ni cambios de tarifa.',
      revision: rev,
    });
  }
  return out;
}

function resumen(r: ResultadoAhorro): string {
  let t: string;
  if (r.dP <= 0) {
    t =
      r.dP === 0
        ? 'Con estos datos el cambio no ahorra energía: las dos eficiencias son iguales.'
        : `Con estos datos el motor nuevo no ahorra: tomaría ${kw(-r.dP)} más y gastaría ${kwh(-r.dE, 4)} más al año.`;
  } else {
    t = `Ahorras ${kwh(r.dE, 4)} al año (${kw(r.dP)} menos de la red)`;
    t += r.ahorro !== undefined ? `, unos ${fmtDinero(r.ahorro, r.moneda)} al año.` : '.';
    if (r.retorno !== undefined) t += ` La inversión se recupera en ${textoRetorno(r)}.`;
  }
  if (r.revision) t += ' Usa eficiencias de una tabla en revisión técnica.';
  return t;
}
