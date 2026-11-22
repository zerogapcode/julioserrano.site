/**
 * SIM-09 «variador-de-frecuencia»: modelo didáctico de un variador de frecuencia (VFD) con control V/f.
 * TypeScript puro (se ejecuta en Node y en el navegador): sin DOM ni APIs del navegador.
 *
 * Instalación modelada (designaciones IEC 81346 / IEC 60617, como en SIM-01):
 *   red 480 V 60 Hz → -Q1 (interruptor automático) → -T1 variador (rectificador → bus de CC → inversor IGBT)
 *   → -K2 (contactor de salida) → -M1 motor 7,5 kW (10 HP), 460 V, 12,5 A, 60 Hz, 1765 r/min.
 *   Bornes de control: DI1 adelante (-S1), DI2 atrás (-S2), DI3 rearme (-S3), AI1 0-10 V (potenciómetro -R1),
 *   RO1 falla (-H2 ámbar), RO2 marcha (-H1 verde). Resistencia de frenado -R2 opcional en el bus de CC.
 *
 * Todo es un MODELO DIDÁCTICO con valores aproximados: los umbrales (OC, OV, UV), la descarga del bus y la
 * protección térmica dependen del fabricante. El tiempo de descarga del bus está comprimido (≈ 30 s del
 * modelo representan los 5 min del rótulo «espera 5 min» de este variador de ejemplo).
 *
 * Unidades internas: tiempo en ms (t) y s (dts); par y potencia en p.u. del motor (1 = nominal);
 * velocidad mecánica w en p.u. de la sincrónica a 60 Hz (con signo: + adelante, − atrás).
 */

/* ------------------------------------------------------------------ constantes */

/** Paso fijo de integración (ms). */
export const DT_MS = 10;
/** Tensión nominal de la red (V, entre fases). */
export const RED_V = 480;
/** Placa del motor de ejemplo -M1. */
export const MOTOR = { V: 460, I: 12.5, f: 60, rpm: 1765, kW: 7.5, HP: 10, polos: 4 } as const;
/** Datos del variador de ejemplo -T1. */
export const VARIADOR = { I: 14, kW: 7.5, V: 480, esperaMin: 5 } as const;
/** Bus de CC en vacío con la red nominal: √2 · 480 V. */
export const BUS_NOMINAL_V = Math.SQRT2 * RED_V;
/** Disparo instantáneo por sobrecorriente (A): 2 × la corriente del variador. */
export const UMBRAL_OC_A = 28;
/** Disparo por sobretensión en el bus de CC (V). */
export const UMBRAL_OV_V = 810;
/** Por debajo de esta tensión se puede rearmar una falla OV (V). */
export const REARME_OV_V = 760;
/** Tensión a la que el chopper descarga el bus en la resistencia de frenado (V). */
export const CHOPPER_V = 765;
/** Disparo por subtensión con el inversor activo (V). */
export const UMBRAL_UV_V = 440;
/** Bus mínimo para declararse «listo» (V). */
export const LISTO_V = 480;
/** La electrónica de control enciende por encima de… y se apaga por debajo de… (V). */
export const CONTROL_ON_V = 300;
export const CONTROL_OFF_V = 250;
/** Por debajo de este valor el bus se considera descargado (V). */
export const BUS_SEGURO_V = 50;
/** Variación del bus por cada p.u. de potencia que sale (o entra) del bus (V/s). */
export const K_BUS = 600;
/** Constante de tiempo de la precarga y del rectificador ya precargado (s). */
export const TAU_PRECARGA_S = 0.15;
export const TAU_RECTIFICADOR_S = 0.01;
/** Constante de tiempo de las resistencias de descarga del bus (s, comprimida para el modelo). */
export const TAU_DESCARGA_S = 11;
/** Protección térmica electrónica del motor (I²t): constantes de calentamiento y enfriamiento (s). */
export const TAU_TERMICO_S = 8;
export const TAU_ENFRIAR_S = 16;
/** Disparo OL cuando el estado térmico llega a (1,2)² = 1,44 (1,2 × P02 sostenido). */
export const DISPARO_TERMICO = 1.44;
/** Se puede rearmar OL cuando el estado térmico baja de 1 (corriente de ajuste). */
export const REARME_TERMICO = 1;
/** Hueco de tensión: duración (ms) y tensión remanente (p.u.). */
export const HUECO_MS = 500;
export const HUECO_NIVEL = 0.6;
/** Deslizamiento (p.u.) por encima del cual conectar el motor equivale a un arranque directo: OC. */
export const DESLIZ_OC = 0.08;
/** Retardo con que cierra -K2 en la falla de secuencia D04 (ms). */
export const RETARDO_K2_MS = 1500;
/** Deslizamiento nominal (p.u.): (1800 − 1765) / 1800. */
export const DESLIZ_NOMINAL = (1800 - MOTOR.rpm) / 1800;
/** Par máximo del motor con flujo nominal (p.u.). */
export const PAR_MAXIMO = 2.6;
/** Frecuencia por debajo de la cual una parada por rampa apaga el inversor (Hz). */
export const F_PARADA = 0.1;

/* ------------------------------------------------------------------ tipos */

export type CodigoFalla = 'OC' | 'OV' | 'UV' | 'OL' | 'OPL';
export type TipoCarga = 'ligera' | 'nominal' | 'pesada' | 'inercia';
export type NivelRed = 'normal' | 'baja' | 'hundimiento' | 'corte';
export type Fase = 'L1' | 'L2' | 'L3';
export type EstadoVariador =
  | 'apagado' | 'cargando' | 'subtension' | 'listo' | 'acelerando' | 'marcha' | 'desacelerando' | 'falla';
export type Sentido = 1 | -1;
export type IdParametro = 'P01' | 'P02' | 'P03' | 'P04' | 'P05' | 'P06' | 'P07' | 'P08' | 'P09' | 'P10' | 'P11';
export type Parametros = Record<IdParametro, number>;

export interface DefParametro {
  id: IdParametro;
  nombre: string;
  /** Nombre corto para la pantalla del teclado. */
  corto: string;
  unidad: string;
  min: number;
  max: number;
  decimales: number;
  defecto: number;
  /** Paso de ajuste con ▲/▼ para el valor actual. */
  paso: (v: number) => number;
  /** Textos de las opciones (parámetros de selección). */
  opciones?: readonly string[];
  /** No se puede cambiar con el inversor activo. */
  bloqueadoEnMarcha: boolean;
  ayuda: string;
}

const pasoRampa = (v: number): number => (v < 10 ? 0.5 : 1);

/** Lista de parámetros (genérica: no corresponde a ninguna marca). */
export const PARAMETROS: readonly DefParametro[] = [
  { id: 'P01', nombre: 'Tensión nominal del motor', corto: 'Tensión motor', unidad: 'V', min: 200, max: 480, decimales: 0, defecto: 460, paso: () => 5, bloqueadoEnMarcha: true, ayuda: 'Dato de placa. Fija la relación V/f: a la frecuencia nominal el variador entrega esta tensión.' },
  { id: 'P02', nombre: 'Corriente nominal del motor', corto: 'Corriente motor', unidad: 'A', min: 2, max: 20, decimales: 1, defecto: 14, paso: () => 0.1, bloqueadoEnMarcha: true, ayuda: 'Dato de placa. Es la referencia de la protección térmica electrónica del motor (I²t). De fábrica trae la corriente del variador.' },
  { id: 'P03', nombre: 'Frecuencia nominal del motor', corto: 'Frec. motor', unidad: 'Hz', min: 40, max: 90, decimales: 0, defecto: 60, paso: () => 1, bloqueadoEnMarcha: true, ayuda: 'Dato de placa (60 Hz en Venezuela).' },
  { id: 'P04', nombre: 'Velocidad nominal del motor', corto: 'Veloc. motor', unidad: 'r/min', min: 500, max: 3600, decimales: 0, defecto: 1750, paso: () => 5, bloqueadoEnMarcha: true, ayuda: 'Dato de placa. Sirve para mostrar la velocidad estimada.' },
  { id: 'P05', nombre: 'Tiempo de aceleración', corto: 'Aceleración', unidad: 's', min: 0.5, max: 120, decimales: 1, defecto: 10, paso: pasoRampa, bloqueadoEnMarcha: false, ayuda: 'Tiempo para subir de 0 Hz a la frecuencia máxima (P08).' },
  { id: 'P06', nombre: 'Tiempo de desaceleración', corto: 'Desaceleración', unidad: 's', min: 0.5, max: 120, decimales: 1, defecto: 10, paso: pasoRampa, bloqueadoEnMarcha: false, ayuda: 'Tiempo para bajar de la frecuencia máxima (P08) a 0 Hz.' },
  { id: 'P07', nombre: 'Frecuencia mínima', corto: 'Frec. mínima', unidad: 'Hz', min: 0, max: 60, decimales: 0, defecto: 0, paso: () => 1, bloqueadoEnMarcha: false, ayuda: 'Con orden de marcha, el variador nunca baja de esta frecuencia (AI1 = 0 V equivale a P07).' },
  { id: 'P08', nombre: 'Frecuencia máxima', corto: 'Frec. máxima', unidad: 'Hz', min: 10, max: 90, decimales: 0, defecto: 60, paso: () => 1, bloqueadoEnMarcha: false, ayuda: 'Límite superior (AI1 = 10 V equivale a P08). Por encima de la frecuencia nominal el motor pierde par.' },
  { id: 'P09', nombre: 'Fuente de mando', corto: 'Mando', unidad: '', min: 0, max: 1, decimales: 0, defecto: 0, paso: () => 1, opciones: ['Teclado', 'Bornes'], bloqueadoEnMarcha: true, ayuda: '0 = teclado (I / O / ⇄); 1 = bornes (DI1 adelante, DI2 atrás).' },
  { id: 'P10', nombre: 'Fuente de referencia', corto: 'Referencia', unidad: '', min: 0, max: 1, decimales: 0, defecto: 0, paso: () => 1, opciones: ['Teclado', 'AI1 0-10 V'], bloqueadoEnMarcha: true, ayuda: '0 = teclado (▲/▼ en la pantalla de referencia); 1 = entrada analógica AI1 (0-10 V).' },
  { id: 'P11', nombre: 'Modo de parada', corto: 'Parada', unidad: '', min: 0, max: 1, decimales: 0, defecto: 0, paso: () => 1, opciones: ['Rampa', 'Libre'], bloqueadoEnMarcha: false, ayuda: '0 = por rampa (P06); 1 = libre: el inversor se apaga y el motor para por inercia.' },
];

export const DEF_PARAMETRO: Readonly<Record<IdParametro, DefParametro>> = Object.fromEntries(
  PARAMETROS.map((p) => [p.id, p]),
) as Record<IdParametro, DefParametro>;

export function parametrosDeFabrica(): Parametros {
  return Object.fromEntries(PARAMETROS.map((p) => [p.id, p.defecto])) as Parametros;
}

/** Configuración de la planta del modo diagnóstico: placa cargada, mando por bornes y referencia por AI1. */
export const PLANTA: Readonly<Partial<Parametros>> = { P02: 12.5, P04: 1765, P09: 1, P10: 1 };

export interface DefCarga {
  nombre: string;
  /** Par resistente constante (p.u.). */
  tau0: number;
  /** Par resistente cuadrático: + cuad · w² (ventiladores y bombas centrífugas). */
  cuad: number;
  /** Constante de inercia H (s): tiempo para acelerar a velocidad nominal con par nominal. */
  H: number;
}

export const CARGAS: Readonly<Record<TipoCarga, DefCarga>> = {
  ligera: { nombre: 'Cinta vacía (carga ligera)', tau0: 0.3, cuad: 0, H: 0.6 },
  nominal: { nombre: 'Cinta con carga normal', tau0: 0.8, cuad: 0, H: 1 },
  pesada: { nombre: 'Cinta muy cargada (carga pesada)', tau0: 1, cuad: 0, H: 2 },
  inercia: { nombre: 'Ventilador grande (alta inercia)', tau0: 0.1, cuad: 0.7, H: 6 },
};
/** Par adicional de la sobrecarga mecánica (p.u.). */
export const PAR_SOBRECARGA = 0.6;

export const NIVELES_RED: Readonly<Record<NivelRed, number>> = { normal: 1, baja: 0.9, hundimiento: 0.6, corte: 0 };

export const FALLAS_VARIADOR: Readonly<Record<CodigoFalla, string>> = {
  OC: 'Sobrecorriente',
  OV: 'Sobretensión en el bus de CC',
  UV: 'Subtensión en el bus de CC',
  OL: 'Sobrecarga del motor',
  OPL: 'Falta de fase en la salida',
};

/** Tipos de falla oculta del catálogo (mismos nombres que fallaSchema). */
export type TipoFallaOculta =
  | 'contacto-abierto' | 'contacto-soldado' | 'bobina-abierta' | 'cable-abierto' | 'fusible-fundido'
  | 'lampara-fundida' | 'termico-disparado' | 'pulsador-trabado' | 'perdida-de-fase' | 'error-de-cableado';

export interface FallaOculta {
  tipo: TipoFallaOculta;
  objetivo: string;
}

export interface Entradas {
  /** Interruptor automático de entrada -Q1 cerrado. */
  q1: boolean;
  red: NivelRed;
  /** Fase de la red que falta aguas arriba (o null). */
  faseFalta: Fase | null;
  /** Orden del contactor de salida -K2 (cerrado = conectado). */
  k2: boolean;
  /** Resistencia de frenado -R2 instalada. */
  frenado: boolean;
  carga: TipoCarga;
  sobrecarga: boolean;
  /** Selectores -S1 (DI1 adelante) y -S2 (DI2 atrás), pulsador -S3 (DI3 rearme). */
  s1: boolean;
  s2: boolean;
  s3: boolean;
  /** Tensión en el cursor del potenciómetro -R1 (0-10 V). */
  ai1: number;
}

export interface Evento {
  t: number;
  tipo: 'info' | 'marcha' | 'paro' | 'falla' | 'aviso' | 'peligro' | 'parametro' | 'red';
  texto: string;
}

export type ModoTeclado = 'monitor' | 'ref' | 'menu' | 'edicion';

export interface Teclado {
  modo: ModoTeclado;
  /** Índice en MONITORES. */
  monitor: number;
  /** Índice en PARAMETROS. */
  param: number;
  /** Valor en edición (modo «edicion»). */
  valor: number;
  /** Mensaje temporal en la pantalla. */
  mensaje: string;
  mensajeHasta: number;
}

export interface EstadoVfd {
  t: number;
  p: Parametros;
  e: Entradas;
  tec: Teclado;
  /** Referencia del teclado (Hz), sentido del teclado y orden de marcha del teclado. */
  refTeclado: number;
  sentidoTeclado: Sentido;
  marchaTeclado: boolean;
  /** Hay que retirar la orden de marcha por bornes antes de volver a arrancar (flanco). */
  requiereFlanco: boolean;
  /** Ms restantes del hueco de tensión. */
  hueco: number;
  /** Frecuencia de salida con signo (Hz). */
  f: number;
  /** Velocidad mecánica del rotor (p.u. de la sincrónica a 60 Hz, con signo). */
  w: number;
  /** Par electromagnético (p.u.) y potencia que sale del bus (p.u.; negativa = regeneración). */
  par: number;
  pot: number;
  /** Tensión del bus de CC, de salida (V) y corriente del motor (A). */
  bus: number;
  vout: number;
  i: number;
  /** Flujo del motor (p.u.). */
  flujo: number;
  /** Estado térmico calculado por el variador con P02 y estado real del devanado (placa). */
  termico: number;
  devanado: number;
  falla: CodigoFalla | null;
  /** Texto de la causa de la última falla. */
  causa: string;
  control: boolean;
  precargado: boolean;
  inversor: boolean;
  /** Ms desde que arrancó el inversor (para la falla de secuencia de -K2). */
  tInversor: number;
  /** Ms que lleva la parada por rampa en 0 Hz esperando que el rotor se detenga. */
  tCero: number;
  chopper: boolean;
  /** -K2 realmente cerrado (orden y fallas). */
  k2: boolean;
  /** Mensaje de alarma activo (no es falla): «orden contradictoria», «subtensión»… */
  alarma: string;
  fallas: FallaOculta[];
  eventos: Evento[];
  /** Eventos registrados desde el inicio (el arreglo guarda solo los últimos 400). */
  nEv: number;
  /** Acciones hechas (para el modo guiado): 'marcha', 'paro', 'rearme', 'tecla:menu'… */
  hechos: Set<string>;
}

/* ------------------------------------------------------------------ utilidades */

export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

/** Número con coma decimal: num(3.456, 1) → «3,5». */
export function num(x: number, dec = 1): string {
  const v = Number.isFinite(x) ? x : 0;
  const s = v.toFixed(dec);
  return (s === `-${(0).toFixed(dec)}` ? (0).toFixed(dec) : s).replace('.', ',');
}

/** «mm:ss,d» del tiempo de simulación. */
export function tiempoTexto(ms: number): string {
  const d = Math.round(Math.max(0, ms) / 100);
  const min = Math.floor(d / 600);
  const seg = (d % 600) / 10;
  return `${String(min).padStart(2, '0')}:${seg.toFixed(1).padStart(4, '0').replace('.', ',')}`;
}

/** Redondea al paso del parámetro (evita 0,30000000004). */
export function redondear(v: number, dec: number): number {
  const k = 10 ** dec;
  return Math.round(v * k) / k;
}

/** Valor del parámetro como texto («10,0 s», «Bornes»). */
export function textoParametro(id: IdParametro, v: number): string {
  const d = DEF_PARAMETRO[id];
  if (d.opciones) return `${v} = ${d.opciones[v] ?? '?'}`;
  return `${num(v, d.decimales)}${d.unidad ? ` ${d.unidad}` : ''}`;
}

/** Comprueba un valor de parámetro: null si es válido; si no, el motivo. */
export function validarParametro(s: Pick<EstadoVfd, 'p'>, id: IdParametro, v: number): string | null {
  const d = DEF_PARAMETRO[id];
  if (!Number.isFinite(v)) return `${id}: valor no numérico.`;
  if (v < d.min - 1e-9 || v > d.max + 1e-9) return `${id} admite de ${num(d.min, d.decimales)} a ${num(d.max, d.decimales)}${d.unidad ? ` ${d.unidad}` : ''}.`;
  if (d.opciones && !Number.isInteger(v)) return `${id} es una selección: 0 o 1.`;
  if (id === 'P07' && v >= s.p.P08) return `La frecuencia mínima (P07) debe ser menor que la máxima (P08 = ${num(s.p.P08, 0)} Hz).`;
  if (id === 'P08' && v <= s.p.P07) return `La frecuencia máxima (P08) debe ser mayor que la mínima (P07 = ${num(s.p.P07, 0)} Hz).`;
  return null;
}

/* ------------------------------------------------------------------ estado inicial */

export function entradasIniciales(): Entradas {
  return { q1: true, red: 'normal', faseFalta: null, k2: true, frenado: false, carga: 'nominal', sobrecarga: false, s1: false, s2: false, s3: false, ai1: 0 };
}

export function tecladoInicial(): Teclado {
  return { modo: 'monitor', monitor: 0, param: 0, valor: 0, mensaje: '', mensajeHasta: 0 };
}

/**
 * Estado inicial: red presente, -Q1 cerrado, bus cargado, variador «listo», parámetros de fábrica,
 * motor parado y frío. `opciones.parametros` pisa los de fábrica; `opciones.fallas` instala fallas ocultas.
 */
export function crearEstado(opciones: { parametros?: Partial<Parametros>; entradas?: Partial<Entradas>; fallas?: FallaOculta[] } = {}): EstadoVfd {
  const p = { ...parametrosDeFabrica(), ...(opciones.parametros ?? {}) };
  const e = { ...entradasIniciales(), ...(opciones.entradas ?? {}) };
  const s: EstadoVfd = {
    t: 0,
    p,
    e,
    tec: tecladoInicial(),
    refTeclado: 30,
    sentidoTeclado: 1,
    marchaTeclado: false,
    requiereFlanco: false,
    hueco: 0,
    f: 0,
    w: 0,
    par: 0,
    pot: 0,
    bus: 0,
    vout: 0,
    i: 0,
    flujo: 0,
    termico: 0,
    devanado: 0,
    falla: null,
    causa: '',
    control: false,
    precargado: false,
    inversor: false,
    tInversor: 0,
    tCero: 0,
    chopper: false,
    k2: e.k2,
    alarma: '',
    fallas: [],
    eventos: [],
    nEv: 0,
    hechos: new Set(),
  };
  for (const f of opciones.fallas ?? []) {
    const err = instalarFalla(s, f);
    if (err) throw new Error(err);
  }
  // Bus ya cargado (el variador lleva rato energizado).
  const vr = tensionRed(s);
  if (vr > 0) {
    s.bus = Math.SQRT2 * vr * (1 - 0.045 * 0.005);
    s.control = s.bus >= CONTROL_ON_V;
    s.precargado = s.control;
  }
  s.k2 = k2Real(s);
  if (s.control && hayOrdenBornes(s)) s.requiereFlanco = true;
  s.eventos = [];
  s.nEv = 0;
  return s;
}

/* ------------------------------------------------------------------ fallas ocultas */

const OBJETIVOS_DI: Readonly<Record<string, 's1' | 's2' | 's3'>> = { 'S1:13-14': 's1', 'S2:13-14': 's2', 'S3:13-14': 's3' };

/** Instala una falla oculta. Devuelve un mensaje si el par (tipo, objetivo) no existe en este simulador. */
export function instalarFalla(s: EstadoVfd, f: FallaOculta): string | null {
  const o = f.objetivo.trim().replace(/^-/, '');
  const ok = (() => {
    switch (f.tipo) {
      case 'cable-abierto':
        return o === 'AI1' || o in OBJETIVOS_DI;
      case 'contacto-abierto':
      case 'contacto-soldado':
        return o in OBJETIVOS_DI || o === 'K2';
      case 'perdida-de-fase':
        return o === 'L1' || o === 'L2' || o === 'L3';
      case 'error-de-cableado':
      case 'bobina-abierta':
        return o === 'K2';
      case 'termico-disparado':
        return o === 'P02';
      case 'lampara-fundida':
        return o === 'H1' || o === 'H2';
      default:
        return false;
    }
  })();
  if (!ok) return `La falla «${f.tipo}» en «${f.objetivo}» no existe en el simulador del variador.`;
  s.fallas.push({ tipo: f.tipo, objetivo: o });
  // P02 mal ajustado: el parámetro queda con un valor equivocado (el técnico lo puede leer y corregir).
  if (f.tipo === 'termico-disparado') s.p.P02 = 8;
  if (f.tipo === 'perdida-de-fase') s.e.faseFalta = o as Fase;
  return null;
}

export function quitarFallas(s: EstadoVfd): void {
  if (s.fallas.some((f) => f.tipo === 'perdida-de-fase')) s.e.faseFalta = null;
  s.fallas = [];
}

function tieneFalla(s: EstadoVfd, tipo: TipoFallaOculta, objetivo: string): boolean {
  return s.fallas.some((f) => f.tipo === tipo && f.objetivo === objetivo);
}

/* ------------------------------------------------------------------ entradas efectivas */

/** Tensión de la red que llega a -T1 (V, entre fases; 0 si -Q1 está abierto). */
export function tensionRed(s: EstadoVfd): number {
  if (!s.e.q1) return 0;
  const nivel = s.hueco > 0 ? Math.min(NIVELES_RED[s.e.red], HUECO_NIVEL) : NIVELES_RED[s.e.red];
  return RED_V * nivel;
}

/** Tensiones entre fases en la entrada de -T1 (L1-L2, L2-L3, L3-L1). */
export function tensionesEntrada(s: EstadoVfd): [number, number, number] {
  const v = tensionRed(s);
  const falta = s.e.faseFalta;
  // Con una fase perdida aguas arriba, las dos tensiones en que interviene quedan prácticamente en 0 V
  // (el variador no realimenta la fase que falta).
  return [falta === 'L1' || falta === 'L2' ? 0 : v, falta === 'L2' || falta === 'L3' ? 0 : v, falta === 'L3' || falta === 'L1' ? 0 : v];
}

/** Estado de una entrada digital (DI1, DI2, DI3) visto por el variador. */
export function entradaDigital(s: EstadoVfd, n: 1 | 2 | 3): boolean {
  const dev = n === 1 ? 'S1:13-14' : n === 2 ? 'S2:13-14' : 'S3:13-14';
  const fisico = n === 1 ? s.e.s1 : n === 2 ? s.e.s2 : s.e.s3;
  if (!s.control) return false;
  if (tieneFalla(s, 'contacto-soldado', dev)) return true;
  if (tieneFalla(s, 'contacto-abierto', dev) || tieneFalla(s, 'cable-abierto', dev)) return false;
  return fisico;
}

/** Tensión en el borne AI1 (V). */
export function entradaAnalogica(s: EstadoVfd): number {
  if (!s.control || tieneFalla(s, 'cable-abierto', 'AI1')) return 0;
  return clamp(s.e.ai1, 0, 10);
}

/** -K2 realmente cerrado. */
export function k2Real(s: EstadoVfd): boolean {
  if (tieneFalla(s, 'contacto-soldado', 'K2')) return true;
  if (tieneFalla(s, 'bobina-abierta', 'K2') || tieneFalla(s, 'contacto-abierto', 'K2')) return false;
  if (tieneFalla(s, 'error-de-cableado', 'K2')) return s.e.k2 && s.inversor && s.tInversor >= RETARDO_K2_MS;
  return s.e.k2;
}

/** Lámparas: -H1 marcha (RO2) y -H2 falla (RO1). */
export function lamparas(s: EstadoVfd): { H1: boolean; H2: boolean } {
  return {
    H1: s.control && s.inversor && !tieneFalla(s, 'lampara-fundida', 'H1'),
    H2: s.control && s.falla !== null && !tieneFalla(s, 'lampara-fundida', 'H2'),
  };
}

function hayOrdenBornes(s: EstadoVfd): boolean {
  return s.p.P09 === 1 && entradaDigital(s, 1) !== entradaDigital(s, 2);
}

/** Orden de marcha efectiva y sentido pedido. */
export function ordenMarcha(s: EstadoVfd): { marcha: boolean; sentido: Sentido; contradictoria: boolean } {
  if (s.p.P09 === 0) return { marcha: s.marchaTeclado, sentido: s.sentidoTeclado, contradictoria: false };
  const d1 = entradaDigital(s, 1);
  const d2 = entradaDigital(s, 2);
  if (d1 && d2) return { marcha: false, sentido: 1, contradictoria: true };
  const marcha = (d1 || d2) && !s.requiereFlanco;
  return { marcha, sentido: d2 ? -1 : 1, contradictoria: false };
}

/** Referencia de frecuencia (Hz, sin signo) según P10, limitada a [P07, P08]. */
export function referencia(s: EstadoVfd): number {
  const { P07, P08 } = s.p;
  if (s.p.P10 === 1) return P07 + ((P08 - P07) * entradaAnalogica(s)) / 10;
  return clamp(s.refTeclado, P07, P08);
}

/** Velocidad estimada que muestra el variador (r/min): f · P04 / P03. */
export function rpmEstimada(s: EstadoVfd): number {
  return (Math.abs(s.f) * s.p.P04) / s.p.P03;
}

/** Velocidad real del eje (r/min): la del rotor, con su deslizamiento. */
export function rpmEje(s: EstadoVfd): number {
  return (Math.abs(s.w) * 120 * MOTOR.f) / MOTOR.polos;
}

/** Estado del variador para la pantalla y los escenarios. */
export function estadoVariador(s: EstadoVfd): EstadoVariador {
  if (!s.control) return 'apagado';
  if (s.falla) return 'falla';
  if (!s.precargado) return 'cargando';
  if (!s.inversor) return s.bus < LISTO_V ? 'subtension' : 'listo';
  const objetivo = objetivoFrecuencia(s);
  if (Math.abs(s.f - objetivo) < 0.05) return 'marcha';
  const mismoLado = s.f === 0 || Math.sign(objetivo) === Math.sign(s.f);
  return mismoLado && Math.abs(objetivo) > Math.abs(s.f) ? 'acelerando' : 'desacelerando';
}

function objetivoFrecuencia(s: EstadoVfd): number {
  const o = ordenMarcha(s);
  return o.marcha ? o.sentido * referencia(s) : 0;
}

/** Bus con tensión peligrosa (indicador CHARGE). */
export function busCargado(s: EstadoVfd): boolean {
  return s.bus > BUS_SEGURO_V;
}

/** Rotor girando (p. ej. por inercia, aunque el variador no entregue frecuencia). */
export function girando(s: EstadoVfd): boolean {
  return Math.abs(s.w) > 0.003;
}

/* ------------------------------------------------------------------ eventos */

export function registrar(s: EstadoVfd, tipo: Evento['tipo'], texto: string): void {
  s.eventos.push({ t: s.t, tipo, texto });
  s.nEv++;
  if (s.eventos.length > 400) s.eventos.splice(0, s.eventos.length - 400);
}

function disparar(s: EstadoVfd, codigo: CodigoFalla, causa: string): void {
  if (s.falla) return;
  s.falla = codigo;
  s.causa = causa;
  s.inversor = false;
  s.marchaTeclado = false;
  s.f = 0;
  s.vout = 0;
  s.i = 0;
  s.par = 0;
  registrar(s, 'falla', `Falla ${codigo} (${FALLAS_VARIADOR[codigo]}): ${causa}`);
}

/* ------------------------------------------------------------------ rearme */

/** ¿Se puede rearmar la falla activa? null si sí; si no, el motivo. */
export function motivoNoRearme(s: EstadoVfd): string | null {
  if (!s.falla) return 'No hay ninguna falla que rearmar.';
  if (s.falla === 'OV' && s.bus >= REARME_OV_V) return `El bus de CC todavía está alto (${num(s.bus, 0)} V): espera a que baje de ${REARME_OV_V} V.`;
  if (s.falla === 'UV' && s.bus < LISTO_V) return 'La red todavía no se ha recuperado: el bus de CC sigue bajo.';
  if (s.falla === 'OL' && s.termico >= REARME_TERMICO) return `El motor se está enfriando (térmico ${num(porcentajeTermico(s), 0)} %): espera unos segundos.`;
  return null;
}

/** Rearma la falla (tecla O/RESET o DI3). Devuelve el motivo si no se puede. */
export function rearmar(s: EstadoVfd, origen: string): string | null {
  const m = motivoNoRearme(s);
  if (m) {
    registrar(s, 'aviso', `Rearme rechazado (${origen}): ${m}`);
    return m;
  }
  const f = s.falla;
  s.falla = null;
  s.causa = '';
  s.marchaTeclado = false;
  s.hechos.add('rearme');
  const flanco = s.p.P09 === 1 && (entradaDigital(s, 1) || entradaDigital(s, 2));
  if (flanco) s.requiereFlanco = true;
  registrar(s, 'info', `Falla ${f} rearmada (${origen}).${flanco ? ' La orden de marcha sigue presente en los bornes: abre y vuelve a cerrar el selector para arrancar (el variador no arranca solo).' : ''}`);
  return null;
}

export function porcentajeTermico(s: EstadoVfd): number {
  return (100 * s.termico) / DISPARO_TERMICO;
}

/* ------------------------------------------------------------------ paso de simulación */

/** Avanza `ms` de simulación en pasos fijos de DT_MS (y resuelve la lógica al final). */
export function avanzar(s: EstadoVfd, ms: number): void {
  let resto = Math.max(0, ms);
  while (resto > 1e-6) {
    const dt = Math.min(DT_MS, resto);
    paso(s, dt);
    resto -= dt;
  }
  paso(s, 0);
}

/** Resuelve la lógica sin que pase el tiempo (después de una acción del usuario). */
export function resolver(s: EstadoVfd): void {
  paso(s, 0);
}

function paso(s: EstadoVfd, dt: number): void {
  const dts = dt / 1000;
  s.t += dt;
  if (s.hueco > 0 && dt > 0) {
    s.hueco = Math.max(0, s.hueco - dt);
    if (s.hueco === 0) registrar(s, 'red', 'Fin del hueco de tensión: la red vuelve a su valor.');
  }
  const vRed = tensionRed(s);

  /* 1. Electrónica de control (alimentada desde el bus). */
  if (!s.control && s.bus >= CONTROL_ON_V) {
    s.control = true;
    s.precargado = false;
    s.tec.modo = 'monitor';
    registrar(s, 'red', 'El bus de CC se carga: enciende la pantalla del variador.');
    if (hayOrdenBornes(s)) {
      s.requiereFlanco = true;
      registrar(s, 'aviso', 'Hay orden de marcha en los bornes al energizar: el variador no arranca solo; abre y vuelve a cerrar el selector.');
    }
  } else if (s.control && s.bus < CONTROL_OFF_V) {
    s.control = false;
    s.precargado = false;
    s.inversor = false;
    s.marchaTeclado = false;
    s.f = 0;
    if (s.falla) registrar(s, 'info', `La pantalla se apaga y la falla ${s.falla} se borra al quedar sin alimentación. El bus de CC sigue con ${num(s.bus, 0)} V.`);
    else registrar(s, 'red', `La pantalla del variador se apaga, pero el bus de CC sigue con ${num(s.bus, 0)} V.`);
    s.falla = null;
    s.causa = '';
  }
  if (s.control && !s.precargado && vRed > 0 && s.bus >= 0.9 * Math.SQRT2 * vRed) {
    s.precargado = true;
    registrar(s, 'info', `Precarga terminada: bus de CC en ${num(s.bus, 0)} V.${s.bus >= LISTO_V ? ' Variador listo.' : ''}`);
  }

  /* 2. Contactor de salida -K2. */
  const k2Antes = s.k2;
  s.k2 = k2Real(s);
  if (s.k2 !== k2Antes) {
    if (!s.k2 && s.inversor && s.i > 0.5) {
      registrar(s, 'peligro', '¡-K2 se abrió con el motor en marcha! El arco y las sobretensiones de la apertura castigan los IGBT del variador.');
      disparar(s, 'OPL', 'se abrió el contactor de salida -K2 con corriente: el variador pierde las fases de salida.');
    } else if (s.k2 && s.inversor && Math.abs(s.f / MOTOR.f - s.w) > DESLIZ_OC) {
      registrar(s, 'peligro', `-K2 cerró con el variador entregando ${num(Math.abs(s.f), 1)} Hz al motor parado: recibe tensión de golpe, como en un arranque directo.`);
      disparar(s, 'OC', `-K2 conectó el motor con el variador ya en ${num(Math.abs(s.f), 1)} Hz: corriente de arranque directo.`);
    } else registrar(s, 'info', s.k2 ? '-K2 cerrado: el motor queda conectado a la salida U-V-W.' : '-K2 abierto: el motor queda desconectado de la salida.');
  }

  /* 3. Orden de marcha y arranque/parada del inversor. */
  if (s.p.P09 === 1 && s.requiereFlanco && !entradaDigital(s, 1) && !entradaDigital(s, 2)) s.requiereFlanco = false;
  const orden = ordenMarcha(s);
  const listo = s.control && s.precargado && !s.falla && s.bus >= LISTO_V;
  if (s.p.P09 === 1 && orden.marcha && !s.inversor && s.control && !s.falla && !listo) {
    // Orden por bornes con el variador sin poder arrancar (red baja, precarga): no se guarda para después.
    s.requiereFlanco = true;
    registrar(s, 'aviso', 'Orden de marcha rechazada: el variador no está listo. Cuando lo esté, abre y vuelve a cerrar el selector.');
  }
  const alarma = !s.control
    ? ''
    : orden.contradictoria
      ? 'Orden contradictoria: DI1 y DI2 activas a la vez'
      : s.precargado && !s.inversor && s.bus < LISTO_V && !s.falla
        ? 'Subtensión: la red está baja'
        : '';
  if (alarma !== s.alarma) {
    if (alarma) registrar(s, 'aviso', `${alarma}.${orden.contradictoria ? ' El variador no arranca (o se detiene).' : ' El variador no está listo.'}`);
    s.alarma = alarma;
  }
  if (!s.inversor && orden.marcha && listo) {
    s.inversor = true;
    s.tInversor = 0;
    // El inversor arranca a la velocidad del rotor si este apenas se mueve; si gira rápido, ver abajo.
    s.f = Math.abs(s.w) <= DESLIZ_OC ? s.w * MOTOR.f : 0;
    const ref = referencia(s);
    s.hechos.add('arranque');
    registrar(s, 'marcha', `Marcha ${orden.sentido > 0 ? 'adelante' : 'atrás'} (${s.p.P09 === 0 ? 'teclado' : `bornes, DI${orden.sentido > 0 ? 1 : 2}`}): rampa hacia ${num(ref, 1)} Hz en ${num((s.p.P05 * ref) / s.p.P08, 1)} s.`);
    if (!s.k2) registrar(s, 'aviso', '-K2 está abierto: el variador entrega tensión, pero el motor no está conectado.');
    else if (Math.abs(s.w) > DESLIZ_OC) {
      registrar(s, 'peligro', 'El motor todavía gira por inercia: arrancar desde 0 Hz lo frena de golpe (un variador real usa la función de arranque al vuelo).');
      disparar(s, 'OC', 'arranque con el motor girando por inercia: el deslizamiento es enorme y la corriente se dispara.');
    }
  } else if (s.inversor && !orden.marcha) {
    if (s.p.P11 === 1) {
      s.inversor = false;
      s.f = 0;
      s.hechos.add('parada');
      registrar(s, 'paro', 'Parada libre (P11 = 1): el inversor deja de conmutar y el motor para por inercia.');
    } else if (Math.abs(s.f) <= F_PARADA) {
      // Fin de la rampa: mantiene 0 Hz hasta que el rotor se detiene (o como mucho 1 s) y apaga el inversor.
      s.tCero += dt;
      if (!s.k2 || Math.abs(s.w) < 0.005 || s.tCero >= 1000) {
        s.inversor = false;
        s.f = 0;
        s.hechos.add('parada');
        registrar(s, 'paro', 'Rampa terminada: 0 Hz, el inversor deja de conmutar.');
      }
    }
  }

  if (dt <= 0) {
    tensionSalida(s);
    if (!s.inversor || !s.k2) {
      s.i = 0;
      s.par = 0;
    }
    return;
  }
  if (s.inversor) s.tInversor += dt;
  if (!s.inversor || Math.abs(s.f) > F_PARADA) s.tCero = 0;

  /* 4. Rampa de frecuencia. */
  let rampa: 'acel' | 'desacel' | 'fija' = 'fija';
  if (s.inversor) {
    const objetivo = orden.marcha ? orden.sentido * referencia(s) : 0;
    const alejandose = objetivo !== 0 && (s.f === 0 || Math.sign(objetivo) === Math.sign(s.f)) && Math.abs(objetivo) > Math.abs(s.f);
    const rate = (s.p.P08 / (alejandose ? s.p.P05 : s.p.P06)) * dts;
    if (Math.abs(objetivo - s.f) > 1e-9) rampa = alejandose ? 'acel' : 'desacel';
    s.f = Math.abs(objetivo - s.f) <= rate ? objetivo : s.f + Math.sign(objetivo - s.f) * rate;
  }
  tensionSalida(s);

  /* 5. Mecánica: par motor proporcional al deslizamiento (hasta el par máximo), integración implícita. */
  const c = CARGAS[s.e.carga];
  const conectado = s.inversor && s.k2;
  const phi = conectado ? s.flujo : 0;
  const k = (phi * phi) / DESLIZ_NOMINAL;
  const tMax = PAR_MAXIMO * phi * phi;
  const ws = conectado ? s.f / MOTOR.f : 0;
  const tL = c.tau0 + c.cuad * s.w * s.w + (s.e.sobrecarga ? PAR_SOBRECARGA : 0);
  const w0 = s.w;
  let w1 = 0;
  let tm = 0;
  let calado = false;
  let dir = Math.sign(w0);
  if (Math.abs(w0) < 1e-6) {
    // Rotor quieto: solo arranca si el par motor vence al par resistente.
    const tEst = clamp(k * ws, -tMax, tMax);
    if (Math.abs(tEst) <= tL) {
      w1 = 0;
      tm = tEst;
      dir = 0;
      // Rotor bloqueado con el par máximo del motor por debajo del par resistente: pierde el paso.
      calado = Math.abs(k * ws) > tMax;
    } else dir = Math.sign(tEst);
  }
  if (dir !== 0) {
    w1 = (w0 + (dts / c.H) * (k * ws - dir * tL)) / (1 + (dts * k) / c.H);
    tm = k * (ws - w1);
    if (Math.abs(tm) > tMax) {
      calado = true;
      tm = Math.sign(tm) * tMax;
      w1 = w0 + (dts / c.H) * (tm - dir * tL);
    }
    // El par resistente frena, pero no invierte el giro.
    if (w1 !== 0 && Math.sign(w1) !== dir && Math.sign(tm) !== Math.sign(w1)) w1 = 0;
  }
  s.w = Math.abs(w1) < 1e-6 ? 0 : w1;
  s.par = tm;

  /* 6. Corriente del motor y potencia que sale del bus. */
  if (conectado) {
    const imag = 0.3 * (phi <= 1 ? phi : phi ** 3);
    let ipu = Math.hypot(imag, (0.95 * Math.abs(tm)) / phi);
    // Par pedido mayor que el par máximo con este flujo: el motor pierde el paso y la corriente se dispara.
    if (calado) ipu = Math.max(ipu, 2.6 + 2 * Math.min(1, Math.abs(ws - w1) / 0.2));
    s.i = ipu * MOTOR.I;
    s.pot = tm * s.w + 0.1 + 0.15 * ipu * ipu;
  } else {
    s.i = 0;
    s.pot = s.inversor ? 0.06 : s.control ? 0.005 : 0;
  }

  /* 7. Bus de CC: sale potencia (o entra, si el motor regenera); el rectificador lo sostiene si la red alcanza. */
  const kRect = s.e.faseFalta ? 0.4 : 0.045;
  const vRect = vRed > 0 ? Math.SQRT2 * vRed * (1 - kRect * clamp(s.pot, 0, 2)) : 0;
  let bus = s.bus - K_BUS * s.pot * dts - (s.bus / TAU_DESCARGA_S) * dts;
  if (vRect > 0 && bus < vRect) bus += (vRect - bus) * Math.min(1, dts / (s.precargado ? TAU_RECTIFICADOR_S : TAU_PRECARGA_S));
  const chopperAntes = s.chopper;
  s.chopper = false;
  if (s.e.frenado && bus > CHOPPER_V) {
    bus = CHOPPER_V;
    s.chopper = true;
  }
  if (s.chopper && !chopperAntes) registrar(s, 'info', `Chopper de frenado activo: la energía que devuelve el motor se quema en -R2 (bus limitado a ${CHOPPER_V} V).`);
  s.bus = Math.max(0, bus);

  /* 8. Térmicos: el que calcula el variador (con P02) y el real del devanado (con la placa). */
  const termico = (x: number, ref: number) => {
    const q = (s.i / ref) ** 2;
    return x + ((q - x) * dts) / (q > x ? TAU_TERMICO_S : TAU_ENFRIAR_S);
  };
  s.termico = termico(s.termico, s.p.P02);
  const devAntes = s.devanado;
  s.devanado = termico(s.devanado, MOTOR.I);
  if (devAntes < DISPARO_TERMICO && s.devanado >= DISPARO_TERMICO)
    registrar(s, 'peligro', `El devanado de -M1 pasa de su temperatura admisible (${num(s.i, 1)} A con placa de ${num(MOTOR.I, 1)} A): el aislamiento envejece.${s.termico < DISPARO_TERMICO ? ' El variador no dispara: revisa P02.' : ''}`);

  /* 9. Protecciones (solo con la electrónica alimentada). */
  if (!s.control) return;
  if (s.inversor && s.i > UMBRAL_OC_A) disparar(s, 'OC', `la corriente llegó a ${num(s.i, 1)} A (límite ${UMBRAL_OC_A} A). ${causaOC(s, rampa)}`);
  else if (s.bus > UMBRAL_OV_V)
    disparar(s, 'OV', `el bus de CC subió a ${num(s.bus, 0)} V (límite ${UMBRAL_OV_V} V): el motor devuelve energía al frenar y el rectificador no la puede regresar a la red.`);
  else if (s.inversor && s.bus < UMBRAL_UV_V)
    disparar(s, 'UV', `el bus de CC bajó a ${num(s.bus, 0)} V (mínimo ${UMBRAL_UV_V} V): ${s.e.faseFalta ? 'con una fase de entrada perdida el rectificador no sostiene la carga.' : 'la red no alcanza para sostener la carga.'}`);
  else if (s.inversor && s.termico >= DISPARO_TERMICO) disparar(s, 'OL', `la protección térmica electrónica (I²t con P02 = ${num(s.p.P02, 1)} A) llegó al 100 %.`);
}

/** Tensión de salida (V/f, limitada por el bus) y flujo del motor. */
function tensionSalida(s: EstadoVfd): void {
  if (!s.inversor) {
    s.vout = 0;
    s.flujo = 0;
    return;
  }
  const fa = Math.abs(s.f);
  const vf = s.p.P01 / s.p.P03;
  const base = MOTOR.V / MOTOR.f;
  s.vout = Math.min(vf * fa, s.p.P01, s.bus / Math.SQRT2);
  s.flujo = fa >= 1 ? clamp(s.vout / fa / base, 0.2, 1.5) : clamp(vf / base, 0.2, 1.5);
}

function causaOC(s: EstadoVfd, rampa: 'acel' | 'desacel' | 'fija'): string {
  if (s.flujo < 0.8) return 'El motor no tiene flujo suficiente para mover la carga: revisa P01 y P03 con la placa.';
  if (rampa === 'acel') return `Aceleración demasiado rápida para esta carga (P05 = ${num(s.p.P05, 1)} s): el motor tendría que dar más par del que puede.`;
  if (rampa === 'desacel') return `Desaceleración demasiado rápida (P06 = ${num(s.p.P06, 1)} s): el motor no puede frenar la carga tan rápido.`;
  return 'La carga pide más par del que el motor puede dar.';
}

/* ------------------------------------------------------------------ acciones */

export function ajustarEntrada<K extends keyof Entradas>(s: EstadoVfd, k: K, v: Entradas[K]): void {
  if (s.e[k] === v) return;
  s.e[k] = v;
  const textos: Partial<Record<keyof Entradas, () => string>> = {
    q1: () => (v ? '-Q1 cerrado: llega la red a -T1.' : '-Q1 abierto: -T1 queda sin red. ¡El bus de CC sigue cargado un buen rato!'),
    red: () => `Red: ${({ normal: 'normal (480 V)', baja: 'baja, −10 % (432 V)', hundimiento: 'hundimiento sostenido, −40 % (288 V)', corte: 'corte de energía (0 V)' } as const)[v as NivelRed]}.`,
    faseFalta: () => (v ? `Pérdida de la fase ${String(v)} aguas arriba de -Q1.` : 'Fase de entrada restablecida.'),
    k2: () => (v ? 'Orden de cierre de -K2.' : 'Orden de apertura de -K2.'),
    frenado: () => (v ? 'Resistencia de frenado -R2 conectada al chopper del bus de CC.' : 'Resistencia de frenado -R2 retirada.'),
    carga: () => `Carga: ${CARGAS[v as TipoCarga].nombre}.`,
    sobrecarga: () => (v ? `Sobrecarga mecánica: +${num(PAR_SOBRECARGA * 100, 0)} % de par.` : 'Sobrecarga mecánica retirada.'),
    s1: () => `-S1 (adelante) ${v ? 'cerrado: DI1 recibe 24 V' : 'abierto'}.`,
    s2: () => `-S2 (atrás) ${v ? 'cerrado: DI2 recibe 24 V' : 'abierto'}.`,
  };
  const t = textos[k];
  if (t) registrar(s, k === 'red' || k === 'faseFalta' || k === 'q1' ? 'red' : 'info', t());
  if (k === 's3' && v && s.falla) rearmar(s, 'DI3, pulsador -S3');
  resolver(s);
}

/** Hueco de tensión de 0,5 s al 60 %. */
export function hueco(s: EstadoVfd): void {
  s.hueco = HUECO_MS;
  s.hechos.add('hueco');
  registrar(s, 'red', 'Hueco de tensión: la red cae al 60 % durante 0,5 s.');
  resolver(s);
}

/** Cambia un parámetro (ya validado o validándolo). Devuelve el motivo si no se puede. */
export function ajustarParametro(s: EstadoVfd, id: IdParametro, v: number, origen = 'teclado'): string | null {
  const d = DEF_PARAMETRO[id];
  const valor = redondear(v, d.decimales);
  if (d.bloqueadoEnMarcha && s.inversor) return `${id} no se puede cambiar con el motor en marcha: detén el variador.`;
  const err = validarParametro(s, id, valor);
  if (err) return err;
  if (s.p[id] === valor) return null;
  s.p[id] = valor;
  if (id === 'P09') s.marchaTeclado = false;
  if (id === 'P07' || id === 'P08') s.refTeclado = clamp(s.refTeclado, s.p.P07, s.p.P08);
  registrar(s, 'parametro', `${id} ${d.nombre} = ${textoParametro(id, valor)} (${origen}).`);
  resolver(s);
  return null;
}
