/**
 * Semántica común de las plantillas de potencia (modelo didáctico, valores aproximados).
 *
 * Una plantilla recibe qué contactos principales están cerrados y qué fases llegan
 * aguas abajo de -Q1, y devuelve el estado del motor, la corriente relativa (múltiplos
 * de In) para las gráficas, la tasa de calentamiento del relé térmico y, si lo hay,
 * el cortocircuito que debe disparar -Q1. Todo es puro y determinista.
 */
import type { DeviceDecl, MotorEstado, Programa } from '../types.ts';

export type Fase = 'L1' | 'L2' | 'L3';
export const FASES: readonly Fase[] = ['L1', 'L2', 'L3'];

export type Plantilla = 'directo' | 'inversion' | 'estrella-triangulo';
export type Carga = 'ligera' | 'nominal' | 'pesada';

/**
 * Papel de cada designación en el circuito de potencia. `proteccion` = fusibles de potencia
 * (p. ej. NH) en lugar de, o además de, -Q1.
 */
export type Rol = 'interruptor' | 'proteccion' | 'linea' | 'adelante' | 'atras' | 'estrella' | 'triangulo' | 'termico' | 'motor';
export type Roles = Partial<Record<Rol, string>>;

/** Orden posicional de `potencia: <plantilla> <tags…>` (también el de las claves por rol). */
export const ROLES_PLANTILLA: Readonly<Record<Plantilla, readonly Rol[]>> = {
  directo: ['interruptor', 'linea', 'termico', 'motor'],
  inversion: ['interruptor', 'adelante', 'atras', 'termico', 'motor'],
  'estrella-triangulo': ['interruptor', 'linea', 'estrella', 'triangulo', 'termico', 'motor'],
};

/** Contactores de cada plantilla, en el orden en que se escriben. */
export const CONTACTORES_PLANTILLA: Readonly<Record<Plantilla, readonly Rol[]>> = {
  directo: ['linea'],
  inversion: ['adelante', 'atras'],
  'estrella-triangulo': ['linea', 'estrella', 'triangulo'],
};

/** Etapa detallada (más fina que MotorEstado: incluye la conmutación estrella→triángulo). */
export type EtapaMotor =
  | 'parado' | 'marcha' | 'adelante' | 'atras' | 'estrella' | 'conmutacion' | 'triangulo' | 'dos-fases' | 'cortocircuito';

export interface EntradaPotencia {
  /** Fases con tensión aguas abajo de -Q1 (red presente, -Q1 cerrado y fase no perdida). */
  fases: Readonly<Record<Fase, boolean>>;
  /** Contactos principales cerrados, por rol (bobina + fallas de soldadura/apertura ya aplicadas). */
  cerrado: Readonly<Partial<Record<Rol, boolean>>>;
  /**
   * Cierre de cada polo principal (1-2 = 'L1', 3-4 = 'L2', 5-6 = 'L3'), por rol. Si falta un rol,
   * sus tres polos siguen a `cerrado`. Permite modelar un polo que no cierra (falla 'K1:1-2').
   */
  polos?: Readonly<Partial<Record<Rol, Readonly<Record<Fase, boolean>>>>>;
  /** Contactor de potencia con error de cableado (p. ej. triángulo mal conectado). */
  errorCableado: Readonly<Partial<Record<Rol, boolean>>>;
  /** Designaciones (para los textos): { linea: 'K1', … }. */
  tags: Roles;
  /** Velocidad del eje en fracción de la síncrona (−1…1; negativa = atrás). */
  vel: number;
  carga: Carga;
  sobrecarga: boolean;
}

export interface ResultadoPotencia {
  motor: MotorEstado;
  etapa: EtapaMotor;
  /** Sentido del campo giratorio aplicado: 1 adelante, −1 atrás, 0 sin campo. */
  sentido: 1 | -1 | 0;
  /** Texto del cortocircuito si lo hay (el motor de simulación dispara -Q1). */
  corto: string | null;
  /** Velocidad a la que tiende el eje y constante de tiempo (ms) del modelo de primer orden. */
  velObjetivo: number;
  tauMs: number;
  /** Corriente de línea estacionaria en múltiplos de In (sin el pico transitorio de conmutación). */
  corrienteRel: number;
  /** Tasa de calentamiento del térmico, en fracción del disparo por ms (0 = se enfría). */
  calentamiento: number;
  causaCalor: 'sobrecarga' | 'dos-fases' | 'estrella-prolongada' | 'desequilibrio' | null;
  /** Fases que llegan a los bornes del motor. */
  fasesMotor: Readonly<Record<Fase, boolean>>;
  /** Estado en español para la línea de estado. */
  texto: string;
}

/* ------------------------------------------------------------------ constantes didácticas */

/** Tiempo (ms) hasta el disparo del térmico con sobrecarga mecánica. */
export const T_DISPARO_SOBRECARGA_MS = 4000;
/** Tiempo (ms) hasta el disparo del térmico con el motor en dos fases. */
export const T_DISPARO_DOS_FASES_MS = 3000;
/** Tiempo (ms) hasta el disparo si el motor se queda en estrella con carga pesada. */
export const T_DISPARO_ESTRELLA_PESADA_MS = 10000;

export const CALOR_SOBRECARGA = 1 / T_DISPARO_SOBRECARGA_MS;
export const CALOR_DOS_FASES = 1 / T_DISPARO_DOS_FASES_MS;
export const CALOR_ESTRELLA_PESADA = 1 / T_DISPARO_ESTRELLA_PESADA_MS;

/** Corriente de arranque directo en múltiplos de In. */
export const I_ARRANQUE = 6;
/** Constante de tiempo (ms) del decaimiento del pico de conmutación. */
export const TAU_PICO_MS = 250;

/** Velocidad de régimen (fracción de la síncrona) en conexión plena. */
export const VEL_NOMINAL: Readonly<Record<Carga, number>> = { ligera: 0.98, nominal: 0.96, pesada: 0.93 };
/** Velocidad a la que llega en estrella: la carga pesada se estanca cerca del 75 %. */
export const VEL_ESTRELLA: Readonly<Record<Carga, number>> = { ligera: 0.97, nominal: 0.94, pesada: 0.75 };
/** Tiempo (ms) para llegar a ~90 % de velocidad: en directo y en estrella (spec SIM-04: 2, 4 u 8 s). */
export const T90_DIRECTO_MS: Readonly<Record<Carga, number>> = { ligera: 800, nominal: 1500, pesada: 3000 };
export const T90_ESTRELLA_MS: Readonly<Record<Carga, number>> = { ligera: 2000, nominal: 4000, pesada: 8000 };
/** Constante de tiempo (ms) de la parada por inercia. */
export const TAU_PARADA_MS: Readonly<Record<Carga, number>> = { ligera: 2500, nominal: 1800, pesada: 1200 };
/** Corriente en régimen (múltiplos de In) según la carga. */
export const I_REGIMEN: Readonly<Record<Carga, number>> = { ligera: 0.6, nominal: 1, pesada: 1 };

/* ------------------------------------------------------------------ utilidades */

export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

function redondear(x: number, d = 2): number {
  const k = 10 ** d;
  return Math.round(x * k) / k;
}

/** Constante de tiempo para llegar a 0,9 en `t90` ms con un modelo de primer orden hacia `vObj`. */
export function tauPara(t90: number, vObj: number): number {
  return vObj > 0.9 ? t90 / Math.log(vObj / (vObj - 0.9)) : t90 / Math.LN10;
}

/** Integra exactamente v' = (vObj − v)/τ durante h ms. */
export function integrarVelocidad(v: number, vObj: number, tauMs: number, h: number): number {
  if (h <= 0) return v;
  if (tauMs <= 0) return vObj;
  const r = vObj + (v - vObj) * Math.exp(-h / tauMs);
  return Math.abs(r) < 1e-6 ? 0 : r;
}

/**
 * Corriente de línea estacionaria con el devanado en triángulo (o arranque directo).
 * `vel` con signo; `sentido` el del campo. Si el eje gira al revés (contracorriente),
 * la corriente sube hasta ≈ 2× la de arranque.
 */
export function corrienteDirecta(vel: number, sentido: 1 | -1, carga: Carga, sobrecarga: boolean): number {
  const v = vel * sentido;
  if (v < 0) return redondear(I_ARRANQUE + I_ARRANQUE * Math.min(1, -v));
  const base = I_REGIMEN[carga] * (sobrecarga ? 1.4 : 1);
  const vNom = VEL_NOMINAL[carga];
  const x = clamp((vNom - v) / vNom, 0, 1);
  return redondear(base + (I_ARRANQUE - base) * Math.sqrt(x));
}

/** En estrella la corriente de línea es un tercio de la de triángulo (≈ 2× In al arrancar). */
export function corrienteEstrella(vel: number, carga: Carga, sobrecarga: boolean): number {
  return redondear(corrienteDirecta(vel, 1, carga, sobrecarga) / 3);
}

/**
 * Pico de corriente al pasar de estrella a triángulo según la velocidad alcanzada
 * (spec SIM-04: ≈2,5× si ≥ 90 %, ≈4,5× hacia 70 %, ≈6× por debajo de 60 %).
 */
export function picoConmutacion(vel: number): number {
  const v = Math.abs(vel);
  if (v >= 0.9) return 2.5;
  if (v >= 0.7) return redondear(4.5 + ((v - 0.7) / 0.2) * (2.5 - 4.5));
  if (v >= 0.6) return redondear(6 + ((v - 0.6) / 0.1) * (4.5 - 6));
  return I_ARRANQUE;
}

/** Corriente con el pico transitorio superpuesto (decae con TAU_PICO_MS). */
export function corrienteConPico(base: number, pico: number, msDesdePico: number): number {
  if (msDesdePico < 0 || pico <= 0) return base;
  return redondear(Math.max(base, pico * Math.exp(-msDesdePico / TAU_PICO_MS)));
}

export function fasesPresentes(f: Readonly<Record<Fase, boolean>>): number {
  return FASES.reduce((k, p) => k + (f[p] ? 1 : 0), 0);
}

export const SIN_FASES: Readonly<Record<Fase, boolean>> = Object.freeze({ L1: false, L2: false, L3: false });

/** «-K1»: designación IEC con guion (usa `def` si el rol no está asignado). */
export function designacion(tag: string | undefined, def: string): string {
  return `-${tag ?? def}`;
}
const d = designacion;

/** Motor parado (sin corriente): el eje se detiene por inercia. `fasesMotor`: fases que igual llegan a sus bornes. */
export function parado(e: EntradaPotencia, texto?: string, fasesMotor: Readonly<Record<Fase, boolean>> = SIN_FASES): ResultadoPotencia {
  return {
    motor: 'parado',
    etapa: 'parado',
    sentido: 0,
    corto: null,
    velObjetivo: 0,
    tauMs: TAU_PARADA_MS[e.carga],
    corrienteRel: 0,
    calentamiento: 0,
    causaCalor: null,
    fasesMotor,
    texto: texto ?? `Motor ${d(e.tags.motor, 'M1')} detenido`,
  };
}

/** Motor alimentado con dos fases: zumbido, corriente alta y el térmico debe disparar. */
export function dosFases(e: EntradaPotencia, sentido: 1 | -1, fasesMotor: Readonly<Record<Fase, boolean>>): ResultadoPotencia {
  const girando = e.vel * sentido >= 0.5;
  return {
    motor: 'dos-fases',
    etapa: 'dos-fases',
    sentido,
    corto: null,
    velObjetivo: girando ? 0.85 * sentido : 0,
    tauMs: girando ? tauPara(T90_DIRECTO_MS[e.carga], 0.95) : TAU_PARADA_MS[e.carga],
    corrienteRel: girando ? 1.75 : 5.2,
    calentamiento: CALOR_DOS_FASES,
    causaCalor: 'dos-fases',
    fasesMotor,
    texto: `Motor ${d(e.tags.motor, 'M1')} en dos fases: zumbido y corriente alta`,
  };
}

/** Motor en marcha con la conexión plena (directo, adelante, atrás o triángulo). */
export function enMarcha(
  e: EntradaPotencia,
  motor: MotorEstado,
  etapa: EtapaMotor,
  sentido: 1 | -1,
  texto: string,
  fasesMotor: Readonly<Record<Fase, boolean>> = e.fases,
): ResultadoPotencia {
  const vObj = (VEL_NOMINAL[e.carga] - (e.sobrecarga ? 0.04 : 0)) * sentido;
  return {
    motor,
    etapa,
    sentido,
    corto: null,
    velObjetivo: vObj,
    tauMs: tauPara(T90_DIRECTO_MS[e.carga], Math.abs(vObj)),
    corrienteRel: corrienteDirecta(e.vel, sentido, e.carga, e.sobrecarga),
    calentamiento: e.sobrecarga ? CALOR_SOBRECARGA : 0,
    causaCalor: e.sobrecarga ? 'sobrecarga' : null,
    fasesMotor,
    texto,
  };
}

/**
 * Motor girando con un devanado sin corriente (p. ej. triángulo abierto por un polo que no
 * cierra): sigue girando, la corriente de línea se desequilibra y el térmico debe disparar.
 */
export function desequilibrado(
  e: EntradaPotencia,
  motor: MotorEstado,
  etapa: EtapaMotor,
  sentido: 1 | -1,
  texto: string,
  fasesMotor: Readonly<Record<Fase, boolean>>,
): ResultadoPotencia {
  const r = enMarcha(e, motor, etapa, sentido, texto, fasesMotor);
  return {
    ...r,
    velObjetivo: r.velObjetivo * 0.97,
    corrienteRel: redondear(r.corrienteRel * 1.5),
    calentamiento: CALOR_DOS_FASES,
    causaCalor: 'desequilibrio',
  };
}

/** Cortocircuito en la potencia: el motor de simulación dispara -Q1 al verlo. */
export function cortocircuito(e: EntradaPotencia, causa: string): ResultadoPotencia {
  return { ...parado(e, causa), motor: 'cortocircuito', etapa: 'cortocircuito', corto: causa };
}

/* ------------------------------------------------------------------ roles */

const ROLES_TODOS: readonly Rol[] = ['interruptor', 'proteccion', 'linea', 'adelante', 'atras', 'estrella', 'triangulo', 'termico', 'motor'];

/**
 * Traduce `Programa['potencia'].map` a roles. Acepta tres formas:
 *  1. claves por rol: `{ interruptor: 'Q1', linea: 'K1', termico: 'F2', motor: 'M1' }` (recomendada);
 *  2. claves numéricas posicionales: `{ '0': 'Q1', '1': 'K1', … }`;
 *  3. cualquier otra clave (p. ej. la propia designación) en el orden en que se escribieron.
 * En 2 y 3 cada valor se clasifica por el tipo DECLARADO del dispositivo:
 *  - interruptor / guardamotor → interruptor; fusible → proteccion (fusibles de potencia);
 *  - relé térmico → termico; motor → motor;
 *  - contactor / relé → contactores, en el orden de la plantilla
 *    (`estrella-triangulo Q1 K1 K2 K3 F2 M1` = línea, estrella, triángulo);
 *  - cualquier otro tipo declarado (transformador, temporizador…) se ignora.
 * Sin tipo declarado se usa la letra: -Q interruptor, -M motor, -K contactor; de las -F sin tipo,
 * la última (la más cercana al motor) es el térmico si no hay uno declarado y las anteriores son
 * fusibles de potencia (`Q1 F1 K1 F2 M1`); otras letras se ignoran.
 * En la forma 1, un «interruptor» declarado como fusible pasa a `proteccion`.
 */
export function resolverRoles(potencia: Programa['potencia'] | undefined, devices: Record<string, DeviceDecl>): Roles {
  if (!potencia) return {};
  const map = potencia.map;
  const roles: Roles = {};
  const claves = Object.keys(map);
  if (claves.some((k) => (ROLES_TODOS as readonly string[]).includes(k))) {
    for (const r of ROLES_TODOS) {
      const v = map[r];
      if (v) roles[r] = v;
    }
    if (roles.interruptor && devices[roles.interruptor]?.kind === 'fusible') {
      roles.proteccion ??= roles.interruptor;
      delete roles.interruptor;
    }
    return roles;
  }
  const numericas = claves.length > 0 && claves.every((k) => /^\d+$/.test(k));
  const orden = numericas ? [...claves].sort((a, b) => Number(a) - Number(b)) : claves;
  const valores = orden.map((k) => map[k]).filter((v): v is string => typeof v === 'string' && v.length > 0);
  const contactores: string[] = [];
  const efesSinTipo: string[] = [];
  for (const tag of valores) {
    const kind = devices[tag]?.kind;
    if (kind) {
      if (kind === 'interruptor' || kind === 'guardamotor') roles.interruptor ??= tag;
      else if (kind === 'fusible') roles.proteccion ??= tag;
      else if (kind === 'rele-termico') roles.termico ??= tag;
      else if (kind === 'motor') roles.motor ??= tag;
      else if (kind === 'contactor' || kind === 'rele') contactores.push(tag);
    } else if (/^Q/i.test(tag)) roles.interruptor ??= tag;
    else if (/^F/i.test(tag)) efesSinTipo.push(tag);
    else if (/^M/i.test(tag)) roles.motor ??= tag;
    else if (/^K/i.test(tag)) contactores.push(tag);
  }
  if (!roles.termico) {
    const ultima = efesSinTipo.pop();
    if (ultima) roles.termico = ultima;
  }
  if (efesSinTipo[0]) roles.proteccion ??= efesSinTipo[0];
  const papeles = CONTACTORES_PLANTILLA[potencia.plantilla];
  papeles.forEach((r, i) => {
    const tag = contactores[i];
    if (tag) roles[r] = tag;
  });
  return roles;
}

/* ------------------------------------------------------------------ red de potencia por polos */

/** Bornes del motor (caja de 6 bornes) y punto común de la estrella (-K2 o estrella interna). */
export type Borne = 'U1' | 'V1' | 'W1' | 'U2' | 'V2' | 'W2' | 'Y';
export type NodoRed = Fase | Borne;
const NODOS_RED: readonly NodoRed[] = ['L1', 'L2', 'L3', 'U1', 'V1', 'W1', 'U2', 'V2', 'W2', 'Y'];
const BORNES_LINEA: readonly Borne[] = ['U1', 'V1', 'W1'];

/** Un polo principal: une `a` con `b` si el polo `fase` (1-2 = L1, 3-4 = L2, 5-6 = L3) del contactor `rol` está cerrado. */
export interface Polo {
  rol: Rol;
  fase: Fase;
  a: NodoRed;
  b: NodoRed;
}

/** ¿Está cerrado el polo `fase` del contactor `rol`? */
export function polo(e: EntradaPotencia, rol: Rol, fase: Fase): boolean {
  return e.polos?.[rol]?.[fase] ?? e.cerrado[rol] === true;
}

export function algunPolo(e: EntradaPotencia, rol: Rol): boolean {
  return FASES.some((p) => polo(e, rol, p));
}

export function todosLosPolos(e: EntradaPotencia, rol: Rol): boolean {
  return FASES.every((p) => polo(e, rol, p));
}

export interface AnalisisRed {
  /** Fases unidas sin carga por polos cerrados (cortocircuito entre fases), o null. */
  corto: readonly Fase[] | null;
  /** Fase presente en cada borne (null = sin fase directa). */
  fase: Readonly<Record<Borne, Fase | null>>;
  /** Fases que llegan a U1, V1, W1. */
  fasesMotor: Readonly<Record<Fase, boolean>>;
  /** Máximo de fases distintas unidas entre sí a través de los devanados (3 = gira, 2 = dos fases). */
  fasesConectadas: number;
  /** Devanados entre dos fases distintas (conexión triángulo) … */
  triangulo: number;
  /** … y devanados entre una fase y un punto común sin fase al que llegan otras fases (estrella). */
  estrella: number;
  /** Secuencia en U1-V1-W1: 1 directa (L1-L2-L3), −1 inversa, 0 si falta alguna. */
  secuencia: 1 | -1 | 0;
}

/**
 * Analiza la red de potencia: polos cerrados (unión–búsqueda), fases por borne, cortocircuitos
 * entre fases y cómo quedan alimentados los devanados `devanados` ([extremo1, extremo2]).
 */
export function analizarRed(e: EntradaPotencia, polos: readonly Polo[], devanados: readonly (readonly [Borne, Borne])[]): AnalisisRed {
  const ix = new Map<NodoRed, number>(NODOS_RED.map((x, i) => [x, i]));
  const i = (x: NodoRed): number => ix.get(x) ?? 0;
  const p = NODOS_RED.map((_, k) => k);
  const find = (x: number): number => {
    let r = x;
    while (p[r] !== r) r = p[r] ?? r;
    return r;
  };
  const union = (a: number, b: number): void => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) p[Math.max(ra, rb)] = Math.min(ra, rb);
  };
  for (const q of polos) if (polo(e, q.rol, q.fase)) union(i(q.a), i(q.b));
  const fasesDe = new Map<number, Fase[]>();
  for (const f of FASES) {
    if (!e.fases[f]) continue;
    const r = find(i(f));
    fasesDe.set(r, [...(fasesDe.get(r) ?? []), f]);
  }
  const fase: Record<Borne, Fase | null> = { U1: null, V1: null, W1: null, U2: null, V2: null, W2: null, Y: null };
  const fasesMotor: Record<Fase, boolean> = { L1: false, L2: false, L3: false };
  const vacio: AnalisisRed = { corto: null, fase, fasesMotor, fasesConectadas: 0, triangulo: 0, estrella: 0, secuencia: 0 };
  for (const fs of fasesDe.values()) if (fs.length >= 2) return { ...vacio, corto: fs };
  const comp = NODOS_RED.map((_, k) => find(k));
  const faseComp = (c: number): Fase | null => fasesDe.get(c)?.[0] ?? null;
  for (const b of Object.keys(fase) as Borne[]) fase[b] = faseComp(comp[i(b)] ?? -1);
  for (const b of BORNES_LINEA) {
    const f = fase[b];
    if (f) fasesMotor[f] = true;
  }
  // Grupos unidos por devanados.
  for (const [a, b] of devanados) union(i(a), i(b));
  const grupos = new Map<number, Set<Fase>>();
  NODOS_RED.forEach((_, k) => {
    const f = faseComp(comp[k] ?? -1);
    if (!f) return;
    const g = find(k);
    const set = grupos.get(g) ?? new Set<Fase>();
    set.add(f);
    grupos.set(g, set);
  });
  let fasesConectadas = 0;
  for (const s of grupos.values()) fasesConectadas = Math.max(fasesConectadas, s.size);
  // Tipo de conexión de cada devanado.
  let triangulo = 0;
  const alPunto = new Map<number, Fase[]>();
  for (const [a, b] of devanados) {
    const fa = fase[a];
    const fb = fase[b];
    if (fa && fb && fa !== fb) triangulo++;
    else if ((fa === null) !== (fb === null)) {
      const flotante = comp[i(fa === null ? a : b)] ?? -1;
      alPunto.set(flotante, [...(alPunto.get(flotante) ?? []), (fa ?? fb) as Fase]);
    }
  }
  let estrella = 0;
  for (const fs of alPunto.values()) if (new Set(fs).size >= 2) estrella += fs.length;
  const u = fase.U1;
  const v = fase.V1;
  const w = fase.W1;
  let secuencia: 1 | -1 | 0 = 0;
  if (u && v && w && new Set([u, v, w]).size === 3) {
    const k = FASES.indexOf(u);
    secuencia = FASES[(k + 1) % 3] === v ? 1 : -1;
  }
  return { corto: null, fase, fasesMotor, fasesConectadas, triangulo, estrella, secuencia };
}

/** Polos de un contactor que une L1-L2-L3 con tres bornes (en orden de polo 1-2, 3-4, 5-6). */
export function polosDe(rol: Rol, bornes: readonly [NodoRed, NodoRed, NodoRed], desde: readonly [NodoRed, NodoRed, NodoRed] = ['L1', 'L2', 'L3']): Polo[] {
  return FASES.map((f, k) => ({ rol, fase: f, a: desde[k] as NodoRed, b: bornes[k] as NodoRed }));
}

/** Estrella interna del motor (directo e inversión: la caja de bornes ya viene puenteada). */
export const ESTRELLA_INTERNA: readonly (readonly [Borne, Borne])[] = [
  ['U1', 'Y'],
  ['V1', 'Y'],
  ['W1', 'Y'],
];
