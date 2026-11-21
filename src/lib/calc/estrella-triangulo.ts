/**
 * C07 «Arranque estrella–triángulo» — lógica pura (Node y navegador, sin dependencias externas).
 *
 * Esquema de referencia (SIM-04): -K1 de línea alimenta U1-V1-W1; -K2 une U2-V2-W2 (estrella);
 * -K3 cierra el triángulo (U1–W2, V1–U2, W1–V2). En triángulo cada devanado lleva I_n/√3.
 *
 *   Corriente de devanado en marcha:  I_dev = I_n / √3  (≈ 0,58 · I_n)
 *   -K3 (AC-3)                     ≥ I_n / √3          (≈ 0,58 · I_n)
 *   -K1 (AC-3): si -K3 se deriva a la salida de -K1 (esquema del curso, SIM-04, M5-L06, P13),
 *               -K1 lleva la corriente de línea completa: ≥ I_n. Si -K3 se deriva antes de -K1,
 *               -K1 lleva un devanado: ≥ I_n / √3.
 *   -K2 (estrella, AC-3)           ≥ I_n / 3           (≈ 0,33 · I_n)
 *   -F2 en las fases del devanado  =  I_n / √3;   -F2 en la línea  =  I_n
 *   Arranque directo   I_a = k · I_n;   en estrella   I_Y = I_a / 3   (y el par también baja a 1/3)
 *   Aptitud: motor de 6 o 12 puntas cuya tensión de placa en triángulo es la de la red (±10 %).
 *   Coherencia (opcional): η·FP = P / (√3 · V · I_n); fuera de 0,45…0,95 se avisa.
 *
 * Unidades de la API: corrientes en A, tensiones en V, potencia en kW (o HP con `unidadP`),
 * par en múltiplos del par nominal. Los factores 1/√3 y 1/3 para contactores son reglas generales
 * que confirman las tablas de cada fabricante (la página lo marca con <Revision tipo="fabricante">).
 * Sin tablas normativas.
 *
 * Prueba de aceptación (manifiesto C07): I_n = 28 A da -F2 = 16,2 A (posición en el devanado).
 */
import { formatearNumero, leerNumero } from '../markdown/numeros.ts';

export type PosicionF2 = 'devanado' | 'linea';
/** Dónde se deriva -K3: a la salida de -K1 (esquema del curso) o antes de -K1. */
export type DerivacionK3 = 'salida-k1' | 'antes-k1';
export type UnidadPotencia = 'kW' | 'HP';
export type Puntas = 6 | 9 | 12;
export type Campo = 'In' | 'V' | 'P' | 'k' | 'par' | 'Udelta';
export type EstadoAptitud = 'apto' | 'no-apto' | 'sin-datos';

export interface EntradaET {
  /** Corriente de placa del motor a la tensión de la red (A). Obligatoria. */
  In?: number | undefined;
  /** Tensión entre fases de la red (V). */
  V?: number | undefined;
  /** Potencia de salida del motor, en `unidadP` (opcional: solo para la comprobación de coherencia). */
  P?: number | undefined;
  /** Unidad de P (defecto: HP). */
  unidadP?: UnidadPotencia | undefined;
  /** Multiplicador de arranque directo I_a/I_n (defecto: 6). */
  k?: number | undefined;
  /** Par de arranque en directo, en múltiplos del par nominal (catálogo). Opcional. */
  par?: number | undefined;
  /** Número de puntas del motor (defecto: 6). */
  puntas?: Puntas | undefined;
  /** Tensión de placa en triángulo (V), de la conexión que se va a usar. */
  Udelta?: number | undefined;
  /** Dónde va el relé térmico -F2 (defecto: en las fases del devanado). */
  posicionF2?: PosicionF2 | undefined;
  /** Dónde se deriva -K3 (defecto: a la salida de -K1, como en el curso). Solo cambia el mínimo de -K1. */
  derivacionK3?: DerivacionK3 | undefined;
}

export interface Contactores {
  /** Contactor de línea: corriente mínima AC-3 (A). */
  K1: number;
  /** Contactor de estrella: corriente mínima AC-3 (A). */
  K2: number;
  /** Contactor de triángulo: corriente mínima AC-3 (A). */
  K3: number;
}

export interface Aptitud {
  estado: EstadoAptitud;
  /** Frases para la persona (texto plano). */
  motivos: string[];
  /** V / U_Δ, si se conocen ambas. */
  relacion?: number | undefined;
}

export interface PasoCalculo {
  titulo: string;
  /** HTML corto y seguro (solo <i>, <sub>, <strong>): lo genera esta biblioteca, nunca la persona. */
  html: string;
  /** HTML corto y seguro, como `html`. */
  nota?: string | undefined;
}

export interface ResultadoET {
  ok: true;
  In: number;
  V?: number | undefined;
  k: number;
  posicionF2: PosicionF2;
  derivacionK3: DerivacionK3;
  puntas: Puntas;
  /** Corriente de cada devanado en triángulo (A). */
  Idev: number;
  /** Ajuste del relé térmico -F2 (A). */
  F2: number;
  contactores: Contactores;
  arranque: {
    /** Arranque directo (A). */
    directo: number;
    /** Arranque en estrella (A). */
    estrella: number;
    /** Múltiplos de I_n en estrella (k/3). */
    multiplosEstrella: number;
  };
  /** Par de arranque en directo y en estrella (múltiplos del nominal), si se dio. */
  par?: { directo: number; estrella: number } | undefined;
  /** Potencia del motor en kW y HP, y η·FP implícito si se conoce V. */
  potencia?: { kW: number; HP: number; etaFp?: number | undefined } | undefined;
  aptitud: Aptitud;
  pasos: PasoCalculo[];
  avisos: string[];
}

export interface FalloET {
  ok: false;
  /** Campos con un valor fuera de rango (mensaje para la persona). */
  errores: Partial<Record<Campo, string>>;
  /** Campos obligatorios vacíos. */
  faltan: Campo[];
}

export const RAIZ3 = Math.sqrt(3);
/** I_dev / I_n en triángulo = 1/√3 ≈ 0,577 (se redondea a 0,58). */
export const FACTOR_DEVANADO = 1 / RAIZ3;
/** I_K2 / I_n (regla general de fabricantes) = 1/3 ≈ 0,33. */
export const FACTOR_ESTRELLA = 1 / 3;
/** Multiplicador de arranque directo por defecto (I_a / I_n). */
export const MULTIPLICADOR_DEFECTO = 6;
/** Diferencia admitida entre la tensión de la red y la de placa en triángulo (fracción). */
export const TOLERANCIA_TENSION = 0.1;
/** Vatios por HP (C04). */
export const W_POR_HP = 745.7;
/** Intervalo de η·FP que se considera coherente para un motor de inducción. */
export const ETA_FP_MIN = 0.45;
export const ETA_FP_MAX = 0.95;

const NBSP = ' ';

/* ------------------------------------------------------------------ fórmulas */

function positivo(x: number, nombre: string): void {
  if (!(Number.isFinite(x) && x > 0)) throw new RangeError(`${nombre} debe ser mayor que cero: ${x}`);
}

/** Corriente de cada devanado con el motor en triángulo: I_n / √3. */
export function corrienteDevanado(In: number): number {
  positivo(In, 'I_n');
  return In / RAIZ3;
}

/** Ajuste de -F2: I_n/√3 en las fases del devanado; I_n en la línea. */
export function ajusteF2(In: number, posicion: PosicionF2 = 'devanado'): number {
  if (posicion === 'devanado') return corrienteDevanado(In);
  positivo(In, 'I_n');
  return In;
}

/**
 * Corriente mínima AC-3 de los contactores: -K3 ≥ I_n/√3; -K2 ≥ I_n/3.
 * -K1 depende de la disposición: con -K3 derivado a su salida (esquema del curso) lleva la
 * corriente de línea completa (≥ I_n); con -K3 derivado antes de -K1, un devanado (≥ I_n/√3).
 */
export function contactoresMinimos(In: number, derivacion: DerivacionK3 = 'salida-k1'): Contactores {
  const dev = corrienteDevanado(In);
  return { K1: derivacion === 'salida-k1' ? In : dev, K2: In * FACTOR_ESTRELLA, K3: dev };
}

/** Corriente de arranque directo (k · I_n) y en estrella (k · I_n / 3). */
export function corrientesArranque(In: number, k: number = MULTIPLICADOR_DEFECTO): { directo: number; estrella: number } {
  positivo(In, 'I_n');
  positivo(k, 'k');
  const directo = k * In;
  return { directo, estrella: directo / 3 };
}

/** HP → kW y kW → HP (745,7 W por HP). */
export const hpAKw = (hp: number): number => (hp * W_POR_HP) / 1000;
export const kwAHp = (kw: number): number => (kw * 1000) / W_POR_HP;

/** η·FP implícito: P (kW) / (√3 · V · I_n). */
export function etaPorFp(PkW: number, V: number, In: number): number {
  positivo(PkW, 'P');
  positivo(V, 'V');
  positivo(In, 'I_n');
  return (PkW * 1000) / (RAIZ3 * V * In);
}

/**
 * ¿Admite el motor arranque estrella–triángulo en esta red?
 * Necesita 6 o 12 puntas y que su tensión de placa en triángulo sea la de la red (±10 %).
 */
export function aptitudMotor(puntas: Puntas, V?: number, Udelta?: number): Aptitud {
  if (puntas === 9) {
    return {
      estado: 'no-apto',
      motivos: [
        'Un motor de 9 puntas trae unidos por dentro algunos extremos de los devanados: no se pueden separar los seis que hacen falta para pasar de estrella a triángulo.',
      ],
    };
  }
  if (V === undefined || Udelta === undefined) {
    const falta = V === undefined && Udelta === undefined ? 'la tensión de la red y la de placa en triángulo' : V === undefined ? 'la tensión de la red' : 'la tensión de placa en triángulo';
    return { estado: 'sin-datos', motivos: [`Para comprobar el motor, escribe ${falta}.`] };
  }
  const r = V / Udelta;
  const doce = puntas === 12 ? ' En 12 puntas, compara con la tensión en triángulo de la conexión que vas a usar (paralelo o serie).' : '';
  if (Math.abs(r - 1) <= TOLERANCIA_TENSION + 1e-9) {
    return {
      estado: 'apto',
      relacion: r,
      motivos: [
        `${puntas} puntas y tensión en triángulo de ${formatearNumero(Udelta)}${NBSP}V para una red de ${formatearNumero(V)}${NBSP}V: en marcha cada devanado recibe su tensión de placa y en estrella, la red dividida entre √3.${doce}`,
      ],
    };
  }
  if (r > 1) {
    const raiz3 = Math.abs(r - RAIZ3) <= TOLERANCIA_TENSION * RAIZ3;
    return {
      estado: 'no-apto',
      relacion: r,
      motivos: [
        raiz3
          ? `La red (${formatearNumero(V)}${NBSP}V) es √3 veces la tensión en triángulo (${formatearNumero(Udelta)}${NBSP}V): a esta tensión el motor se conecta fijo en estrella. En triángulo, cada devanado recibiría 73${NBSP}% más tensión de la que soporta.${doce}`
          : `La red (${formatearNumero(V)}${NBSP}V) supera en más de 10${NBSP}% la tensión en triángulo de la placa (${formatearNumero(Udelta)}${NBSP}V): en triángulo los devanados quedarían sobrealimentados.${doce}`,
      ],
    };
  }
  return {
    estado: 'no-apto',
    relacion: r,
    motivos: [
      `La red (${formatearNumero(V)}${NBSP}V) queda más de 10${NBSP}% por debajo de la tensión en triángulo de la placa (${formatearNumero(Udelta)}${NBSP}V): el motor no recibiría su tensión en marcha y en estrella tendría muy poco par.${doce}`,
    ],
  };
}

/* ------------------------------------------------------------------ lectura y formato */

/** Lee un campo del formulario: undefined si está vacío, null si no es un número. */
export function leerCampo(texto: string): number | null | undefined {
  if (texto.trim() === '') return undefined;
  return leerNumero(texto);
}

/** Número con coma decimal y d decimales fijos. */
export function fijo(x: number, d: number): string {
  return formatearNumero(x, { decimales: d });
}

/** Corriente redondeada a 0,1 A, con unidad (espacio no separable). */
export function fmtA(x: number): string {
  return `${fijo(x, 1)}${NBSP}A`;
}

/** Cantidad con unidad, separadas por un espacio no separable. */
const u = (texto: string, unidad: string): string => `${texto}${NBSP}${unidad}`;

/** Hasta n cifras significativas, sin ceros sobrantes («7,457», «16,17», «168»). */
export function cifras(x: number, n = 4): string {
  if (x === 0) return '0';
  const d = Math.max(0, n - 1 - Math.floor(Math.log10(Math.abs(x))));
  return formatearNumero(Number(x.toFixed(d)));
}

const NOMBRES: Readonly<Record<Campo, string>> = {
  In: 'la corriente de placa',
  V: 'la tensión de la red',
  P: 'la potencia del motor',
  k: 'el multiplicador de arranque',
  par: 'el par de arranque',
  Udelta: 'la tensión de placa en triángulo',
};

export function nombreCampo(c: Campo): string {
  return NOMBRES[c];
}

/* ------------------------------------------------------------------ cálculo completo */

export function calcularET(e: EntradaET): ResultadoET | FalloET {
  const errores: Partial<Record<Campo, string>> = {};
  const faltan: Campo[] = [];

  const rango = (c: Campo, v: number | undefined, min: number, max: number, msg: string): void => {
    if (v !== undefined && !(Number.isFinite(v) && v > min && v <= max)) errores[c] = msg;
  };
  if (e.In === undefined) faltan.push('In');
  rango('In', e.In, 0, 10000, 'La corriente de placa debe ser mayor que 0 A.');
  rango('V', e.V, 0, 50000, 'La tensión debe ser mayor que 0 V.');
  rango('P', e.P, 0, 100000, 'La potencia debe ser mayor que cero.');
  rango('k', e.k, 1, 20, 'El multiplicador debe ser mayor que 1 (la corriente de arranque supera a la nominal).');
  rango('par', e.par, 0, 10, 'Escribe el par en veces el nominal (por ejemplo, 2,2).');
  rango('Udelta', e.Udelta, 0, 50000, 'La tensión de placa debe ser mayor que 0 V.');
  if (faltan.length || Object.keys(errores).length || e.In === undefined) return { ok: false, errores, faltan };

  const In = e.In;
  const k = e.k ?? MULTIPLICADOR_DEFECTO;
  const posicionF2: PosicionF2 = e.posicionF2 ?? 'devanado';
  const puntas: Puntas = e.puntas ?? 6;
  const Idev = corrienteDevanado(In);
  const F2 = ajusteF2(In, posicionF2);
  const derivacionK3: DerivacionK3 = e.derivacionK3 ?? 'salida-k1';
  const cont = contactoresMinimos(In, derivacionK3);
  const arr = corrientesArranque(In, k);
  const avisos: string[] = [];
  const pasos: PasoCalculo[] = [];

  pasos.push({
    titulo: 'Corriente de cada devanado en marcha (triángulo)',
    html: `<i>I</i><sub>dev</sub> = <i>I</i><sub>n</sub> / √3 = ${u(cifras(In), 'A')} / 1,732 = <strong>${u(cifras(Idev), 'A')}</strong>`,
    nota: 'En triángulo, la corriente de línea se reparte entre dos devanados desfasados 120°: cada uno lleva la de línea dividida entre √3 (factor 0,577, que se redondea a 0,58).',
  });

  pasos.push(
    posicionF2 === 'devanado'
      ? {
          titulo: 'Ajuste de -F2 en las fases del devanado',
          html: `<i>I</i><sub>F2</sub> = 0,577 · <i>I</i><sub>n</sub> = 0,577 · ${u(cifras(In), 'A')} = <strong>${fmtA(F2)}</strong>`,
          nota: '-F2 va después de -K1 y lleva la corriente de un devanado, no la de línea. Si lo ajustas a <i>I</i><sub>n</sub>, los devanados se recalientan sin que dispare.',
        }
      : {
          titulo: 'Ajuste de -F2 en la línea',
          html: `<i>I</i><sub>F2</sub> = <i>I</i><sub>n</sub> = <strong>${fmtA(F2)}</strong>`,
          nota: '-F2 va antes de que la línea se reparta entre -K1 y -K3: lleva la corriente de línea completa. El relé resulta más grande que en las fases del devanado.',
        },
  );

  pasos.push({
    titulo: 'Corriente mínima AC-3 de los contactores',
    html:
      (derivacionK3 === 'salida-k1'
        ? `-K1 (con -K3 derivado a su salida, lleva la línea): <i>I</i><sub>n</sub> = <strong>${fmtA(cont.K1)}</strong>; `
        : `-K1 (con -K3 derivado antes de -K1): <i>I</i><sub>n</sub> / √3 = <strong>${fmtA(cont.K1)}</strong>; `) +
      `-K3: <i>I</i><sub>n</sub> / √3 = <strong>${fmtA(cont.K3)}</strong>; ` +
      `-K2: <i>I</i><sub>n</sub> / 3 = ${u(cifras(In), 'A')} / 3 = <strong>${fmtA(cont.K2)}</strong>`,
    nota: '-K3 lleva la corriente de un devanado en marcha; -K1 depende de dónde se derive -K3 (a su salida, lleva toda la línea; antes de -K1, un devanado); -K2 solo trabaja unos segundos, en estrella. Elige en el catálogo el tamaño inmediato superior en categoría AC-3.',
  });

  pasos.push({
    titulo: 'Corriente de arranque',
    html:
      `Directo: <i>I</i><sub>a</sub> = <i>k</i> · <i>I</i><sub>n</sub> = ${cifras(k, 3)} · ${u(cifras(In), 'A')} = ${u(cifras(arr.directo), 'A')}. ` +
      `Estrella: <i>I</i><sub>Y</sub> = <i>I</i><sub>a</sub> / 3 = <strong>${u(cifras(arr.estrella), 'A')}</strong>`,
    nota: 'En estrella cada devanado recibe V/√3, y su corriente baja √3 veces; además la línea ya no suma dos devanados (otro √3). En total, un tercio.',
  });

  let par: ResultadoET['par'];
  if (e.par !== undefined) {
    par = { directo: e.par, estrella: e.par / 3 };
    pasos.push({
      titulo: 'Par de arranque',
      html: `<i>T</i><sub>Y</sub> = <i>T</i><sub>a</sub> / 3 = ${cifras(e.par, 3)} / 3 = <strong>${cifras(par.estrella, 3)} veces el par nominal</strong>`,
      nota: 'El par crece con el cuadrado de la tensión: con V/√3 en cada devanado queda un tercio.',
    });
    if (par.estrella < 1)
      avisos.push(
        `En estrella el motor arranca con ${cifras(par.estrella, 2)} veces su par nominal: alcanza para cargas que arrancan casi en vacío (bombas centrífugas, ventiladores), no para un compresor cargado o una cinta llena.`,
      );
  }

  const aptitud = aptitudMotor(puntas, e.V, e.Udelta);
  pasos.push({
    titulo: 'Aptitud del motor',
    html:
      aptitud.relacion !== undefined && e.V !== undefined && e.Udelta !== undefined
        ? `<i>V</i> / <i>U</i><sub>Δ</sub> = ${u(cifras(e.V), 'V')} / ${u(cifras(e.Udelta), 'V')} = <strong>${fijo(aptitud.relacion, 3)}</strong> (se admite de 0,900 a 1,100)`
        : puntas === 9
          ? '<strong>9 puntas</strong>: no admite estrella–triángulo.'
          : 'Sin datos de tensión: no se comprobó.',
    nota: aptitud.motivos.join(' '),
  });
  if (aptitud.estado === 'no-apto') avisos.unshift('Este motor no sirve para arranque estrella–triángulo en esta red. Los valores de abajo solo valen para un motor apto con la misma corriente de placa.');

  let potencia: ResultadoET['potencia'];
  if (e.P !== undefined) {
    const unidad = e.unidadP ?? 'HP';
    const kW = unidad === 'kW' ? e.P : hpAKw(e.P);
    const HP = unidad === 'HP' ? e.P : kwAHp(e.P);
    let etaFp: number | undefined;
    if (e.V !== undefined) {
      etaFp = etaPorFp(kW, e.V, In);
      pasos.push({
        titulo: 'Coherencia de la placa',
        html: `η · FP = <i>P</i> / (√3 · <i>V</i> · <i>I</i><sub>n</sub>) = ${u(cifras(kW * 1000), 'W')} / (1,732 · ${u(cifras(e.V), 'V')} · ${u(cifras(In), 'A')}) = <strong>${fijo(etaFp, 2)}</strong>`,
        nota: 'En un motor de inducción a plena carga, el producto del rendimiento por el FP suele quedar entre 0,45 y 0,95.',
      });
      if (etaFp > ETA_FP_MAX)
        avisos.push('La corriente parece baja para esa potencia y esa tensión. ¿Es la corriente de placa de la tensión mayor (por ejemplo, la de 460 V en una placa 230/460 V)?');
      else if (etaFp < ETA_FP_MIN)
        avisos.push('La corriente parece alta para esa potencia y esa tensión. ¿Es la corriente de placa de la tensión menor, o la potencia está en otra unidad?');
    }
    potencia = { kW, HP, etaFp };
  }

  if (e.k !== undefined && (k < 3 || k > 10))
    avisos.push(`Un multiplicador de ${cifras(k, 3)} es poco usual: los motores de jaula suelen arrancar en directo con 5 a 8 veces su corriente de placa. Revisa el catálogo del fabricante.`);

  return {
    ok: true,
    In,
    V: e.V,
    k,
    posicionF2,
    derivacionK3,
    puntas,
    Idev,
    F2,
    contactores: cont,
    arranque: { directo: arr.directo, estrella: arr.estrella, multiplosEstrella: k / 3 },
    par,
    potencia,
    aptitud,
    pasos,
    avisos,
  };
}
