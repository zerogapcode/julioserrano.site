/**
 * Motor de simulación de circuitos de mando (puro, determinista, sin reloj del sistema).
 *
 *   initialState(n) → settle(n, s, i, f) → step(n, s, i, f, dt) … → view(n, s, i, f)
 *
 * Reglas (docs/plan/arquitectura.md §4):
 *  - Conducción de un contacto: NA conduce si su dispositivo está accionado; NC si no lo está.
 *    Accionamiento: pulsador/seta/selector/sensores = pulsado o enclavado; contactor/relé =
 *    bobina (contactos temporizados: `timers[dev].done`); térmico = disparado; interruptor =
 *    cerrado; relé de supervisión = red sana (seguridad positiva: su NA 11-14 conduce solo con la
 *    red sana y su NC 11-12 solo con falla de red o durante el retardo de reconexión).
 *  - Unión–búsqueda sobre los conductores que conducen: nodos vivos (unidos a L1 con fuente) y
 *    neutros (unidos a N). Una carga se energiza con un borne vivo y el otro neutro.
 *    Un nodo vivo y neutro a la vez = cortocircuito: se funde el primer fusible aguas arriba
 *    (o dispara -Q1) y se vuelve a asentar.
 *  - Asentamiento: un solo cambio por micropaso; máx. 64 (evento «oscilacion»). Primero la
 *    primera DESENERGIZACIÓN pendiente en el orden de las vías y, si no hay ninguna, la primera
 *    energización («abre antes de cerrar», como el NC de un pulsador que abre antes de que
 *    cierre su NA). Las carreras desde el reposo son deterministas: gana la vía de la izquierda.
 *  - Bornes de las cargas: cada carga tiene dos nodos propios unidos a sus nodos externos; un
 *    «cable-abierto» en 'K1:A2' separa el borne del conductor pero lo deja unido a la bobina.
 *  - El tiempo es explícito: `step` avanza temporizadores, el modelo térmico, el retardo de
 *    reconexión del relé de supervisión y la velocidad del motor; `nextEventIn` da el próximo evento.
 *
 * El estado devuelto es un `SimState` con un campo opcional `ext` (ver `EstadoSim`) que guarda
 * la mecánica del motor y lo necesario para emitir eventos una sola vez.
 */
import type {
  DeviceKind, FaultKind, Faults, Inputs, MotorEstado, Netlist, NodeId, SimEvent, SimState, View,
} from './types.ts';
import {
  bornesCarga, bornesConductor, bornesSueltosCarga, cargaAbierta, contactorRetenido, efectoConductor, fallaPolo, fallaPrincipal,
  fasesPerdidas, pulsadorTrabado, termicoForzado,
} from './faults.ts';
import {
  FASES, SIN_FASES, TAU_PARADA_MS, corrienteConPico, evaluarPlantilla, integrarVelocidad, picoConmutacion, resolverRoles,
} from './power/index.ts';
import type { Carga, EntradaPotencia, EtapaMotor, Fase, Plantilla, ResultadoPotencia, Rol, Roles } from './power/index.ts';

/* ------------------------------------------------------------------ constantes */

export const MAX_MICROPASOS = 64;
/** Pausa (ms) entre la apertura del NC temporizado y el cierre del NA temporizado de un mismo temporizador. */
export const PAUSA_CONMUTACION_MS = 50;
/** Retardo de reconexión por defecto del relé de supervisión (si no trae `presetMs`). */
export const RETARDO_RECONEXION_MS = 5000;
/** Retardo por defecto de un temporizador sin `presetMs`. */
export const PRESET_DEFECTO_MS = 5000;
/** Enfriamiento (ms) del térmico desde el disparo hasta permitir el rearme. */
export const T_ENFRIAMIENTO_MS = 5000;
/** Tensión del mando (V) por defecto. */
export const TENSION_MANDO = 120;
/** Máximo de eventos guardados en `SimState.events` (se descartan los más viejos). */
export const MAX_EVENTOS = 500;
/** Pseudoobjetivo de protección cuando no hay fusible ni interruptor: la protección aguas arriba. */
export const RED = 'red';

const EPS = 1e-9;
/** Duración (ms) de una pulsación breve (clic sin puntero, «pulsar y soltar»). */
export const PULSO_MS = 300;
/** Máximo de eventos temporizados que `step` procesa uno a uno en una sola llamada. */
export const MAX_EVENTOS_POR_PASO = 100000;

/* ------------------------------------------------------------------ tipos públicos */

export interface OpcionesSim {
  /** Carga mecánica del motor (velocidad, corriente, calentamiento en estrella). Defecto 'nominal'. */
  carga?: Carga;
  /** Rearme automático del relé térmico al enfriarse (defecto: manual). */
  rearmeAutomatico?: boolean;
  /** Fases que alimentan el mando. Defecto ['L1'] (L1–N), o ['L1','L2'] si hay transformador. */
  fasesMando?: readonly Fase[];
  /**
   * Máximo de eventos temporizados que `step` resuelve uno a uno (defecto MAX_EVENTOS_POR_PASO).
   * Si se agota, avanza el resto del paso de una vez y emite un «aviso».
   */
  maxEventosPorPaso?: number;
}

export interface CortoPendiente {
  ambito: 'mando' | 'potencia';
  causa: string;
  /** Fusible fundido o interruptor disparado que hay que reponer/rearmar. */
  protector: string;
}

/** Datos extra del estado (opcionales: cualquier SimState válido sirve de entrada). */
export interface ExtraSim {
  /** Velocidad del eje (fracción de la síncrona, −1…1). */
  vel: number;
  /** Pico de corriente (múltiplos de In) de la última conmutación y su instante. */
  pico: number;
  tPico: number | null;
  corto: CortoPendiente | null;
  bloqueadas: readonly string[];
  encendidas: readonly string[];
  motor: MotorEstado;
  etapa: EtapaMotor;
  /** Red sana en el último asentamiento (para detectar el retorno de la red). */
  red: boolean;
}

export interface EstadoSim extends SimState {
  ext?: ExtraSim;
}

export interface VistaSim extends View {
  /** El mando tiene fuente (red, -Q1, fase del mando, fusibles de alimentación). */
  fuente: boolean;
  /** Cargas con tensión en bornes (aunque estén abiertas o bloqueadas). */
  tension: ReadonlySet<string>;
  /** Bobinas con tensión pero frenadas por el enclavamiento mecánico. */
  bloqueadas: ReadonlySet<string>;
  /** elId de los conductores que conducen ahora (con fallas aplicadas). */
  conducen: ReadonlySet<string>;
  /** Térmicos e interruptores disparados, fusibles fundidos (por el circuito o por una falla inyectada). */
  disparados: ReadonlySet<string>;
  fundidos: ReadonlySet<string>;
  /**
   * De los anteriores, los que lo están por una falla inyectada (`termico-disparado`, `fusible-fundido`).
   * En modo diagnóstico la interfaz puede ocultar los fusibles de esta lista (un cartucho no se ve fundido).
   */
  forzados: ReadonlySet<string>;
  /** Calor de cada térmico (0…1; 1 = disparo). */
  calor: Readonly<Record<string, number>>;
  /** Relés de supervisión: true = red sana (relé energizado: 11-14 cerrado, 11-12 abierto). */
  redSana: Readonly<Record<string, boolean>>;
  /** Circuito de potencia (null si el esquema no tiene `potencia:`). */
  potencia: (ResultadoPotencia & { velocidad: number; corriente: number }) | null;
  corto: CortoPendiente | null;
}

/* ------------------------------------------------------------------ contexto precalculado */

export interface Cond {
  id: string;
  kind: 'contact' | 'fuse' | 'wire' | 'breaker';
  dev: string;
  nc: boolean;
  /** Contacto temporizado de un temporizador. */
  temporizado: boolean;
  bornes: readonly [string, string] | null;
  a: number;
  b: number;
  raw: Netlist['conductors'][number];
}

export interface Carg {
  id: string;
  dev: string;
  kind: 'coil' | 'timer-coil' | 'lamp' | 'horn';
  /** Nodos externos (los de la netlist). */
  a: number;
  b: number;
  /** Nodos propios de los bornes (A1/A2, X1/X2): unidos a `a`/`b` salvo borne suelto. */
  va: number;
  vb: number;
  bornes: readonly [string, string];
  order: number;
  /** Bobina que gobierna el estado de un dispositivo (contactor, relé, temporizador). */
  mando: boolean;
  raw: Netlist['loads'][number];
}

export interface Contexto {
  n: Netlist;
  ids: NodeId[];
  idx: ReadonlyMap<NodeId, number>;
  /** Nodos de la netlist: índices 0…nReales−1; después vienen los bornes propios de las cargas. */
  nReales: number;
  live: number;
  neutral: number;
  cond: Cond[];
  cargas: Carg[];
  bobinas: Carg[];
  plantilla: Plantilla | null;
  roles: Roles;
  interruptor: string | null;
  interruptores: ReadonlySet<string>;
  fasesMando: readonly Fase[];
  fusiblesFuente: readonly string[];
  supervisores: readonly string[];
  temporizadores: ReadonlyMap<string, 'on' | 'off'>;
  conmutados: ReadonlySet<string>;
  termicos: readonly string[];
  termicoMotor: string | null;
  enclavamientos: ReadonlyMap<string, readonly string[]>;
  tipos: ReadonlyMap<string, DeviceKind>;
}

const cache = new WeakMap<Netlist, Contexto>();

function inferirTipo(n: Netlist, tag: string): DeviceKind | undefined {
  const d = n.devices[tag];
  if (d) return d.kind;
  const l = n.loads.find((x) => x.dev === tag);
  if (l) return l.kind === 'lamp' ? 'lampara' : l.kind === 'horn' ? 'bocina' : l.kind === 'timer-coil' ? 'temporizador-on' : 'contactor';
  const c = n.conductors.find((x) => (x.dev ?? x.id) === tag);
  if (c?.kind === 'fuse') return 'fusible';
  if (c?.kind === 'breaker') return 'interruptor';
  if (c?.timed) return c.timed === 'off' ? 'temporizador-off' : 'temporizador-on';
  if (/^Q/i.test(tag)) return 'interruptor';
  if (/^M/i.test(tag)) return 'motor';
  if (/^H/i.test(tag)) return 'lampara';
  if (/^S/i.test(tag)) return 'pulsador';
  return undefined;
}

const CON_BOBINA = new Set<DeviceKind>(['contactor', 'rele', 'temporizador-on', 'temporizador-off', 'rele-nivel']);

/** Precalcula índices de la netlist (memorizado por objeto). */
export function contexto(n: Netlist, op: OpcionesSim = {}): Contexto {
  const enCache = cache.get(n);
  if (enCache && !op.fasesMando) return enCache;

  const ids: NodeId[] = [];
  const idx = new Map<NodeId, number>();
  const nodo = (id: NodeId): number => {
    let i = idx.get(id);
    if (i === undefined) {
      i = ids.length;
      ids.push(id);
      idx.set(id, i);
    }
    return i;
  };
  nodo(n.rails.live);
  nodo(n.rails.neutral);
  for (const x of n.nodes) nodo(x.id);

  const tipos = new Map<string, DeviceKind>();
  const tipo = (tag: string): DeviceKind | undefined => {
    if (!tipos.has(tag)) {
      const k = inferirTipo(n, tag);
      if (k) tipos.set(tag, k);
    }
    return tipos.get(tag);
  };
  for (const tag of Object.keys(n.devices)) tipo(tag);

  const temporizadores = new Map<string, 'on' | 'off'>();
  for (const [tag, d] of Object.entries(n.devices)) {
    if (d.kind === 'temporizador-on') temporizadores.set(tag, 'on');
    if (d.kind === 'temporizador-off') temporizadores.set(tag, 'off');
  }
  for (const l of n.loads) if (l.kind === 'timer-coil' && !temporizadores.has(l.dev)) temporizadores.set(l.dev, 'on');
  for (const c of n.conductors) {
    if (c.kind === 'contact' && c.timed && c.dev && !temporizadores.has(c.dev)) temporizadores.set(c.dev, c.timed);
  }

  const cond: Cond[] = n.conductors.map((c) => {
    const dev = c.dev ?? (c.kind === 'contact' ? (c.id.split(':')[0] ?? c.id) : c.id);
    tipo(dev);
    const bornes = bornesConductor(c);
    const ult = bornes?.[1]?.slice(-1) ?? '';
    const nc = c.nc ?? (ult === '2' || ult === '6');
    const temporizado = c.kind === 'contact' && temporizadores.has(dev) && (c.timed !== undefined || ult === '6' || ult === '8');
    return { id: c.id, kind: c.kind, dev, nc, temporizado, bornes, a: nodo(c.a), b: nodo(c.b), raw: c };
  });
  const conmutados = new Set<string>();
  for (const [dev] of temporizadores) {
    const t = cond.filter((c) => c.dev === dev && c.temporizado);
    if (t.some((c) => c.nc) && t.some((c) => !c.nc)) conmutados.add(dev);
  }

  const cargas: Carg[] = n.loads
    .map((l) => {
      const k = tipo(l.dev);
      const mando = l.kind === 'timer-coil' || (l.kind === 'coil' && (k === undefined || CON_BOBINA.has(k)));
      return { id: l.id, dev: l.dev, kind: l.kind, a: nodo(l.a), b: nodo(l.b), va: -1, vb: -1, bornes: bornesCarga(l.kind), order: l.order, mando, raw: l };
    })
    .sort((x, y) => x.order - y.order || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  // Bornes propios de cada carga (después de todos los nodos reales).
  const nReales = ids.length;
  for (const c of cargas) {
    c.va = nodo(`\u0000${c.id}\u0000${c.bornes[0]}`);
    c.vb = nodo(`\u0000${c.id}\u0000${c.bornes[1]}`);
  }
  const vistos = new Set<string>();
  const bobinas = cargas.filter((c) => {
    if (!c.mando || vistos.has(c.dev)) return false;
    vistos.add(c.dev);
    return true;
  });

  const plantilla = n.power?.plantilla ?? null;
  const roles = resolverRoles(n.power, n.devices);
  for (const tag of Object.values(roles)) if (tag) tipo(tag);
  const interruptores = new Set<string>();
  if (roles.interruptor) interruptores.add(roles.interruptor);
  for (const [tag, d] of Object.entries(n.devices)) if (d.kind === 'interruptor' || d.kind === 'guardamotor') interruptores.add(tag);
  for (const c of cond) if (c.kind === 'breaker') interruptores.add(c.dev);

  const conConductor = new Set(cond.map((c) => c.dev));
  const valoresPotencia = new Set(Object.values(roles));
  const fusiblesFuente = Object.entries(n.devices)
    .filter(([tag, d]) => d.kind === 'fusible' && !conConductor.has(tag) && !valoresPotencia.has(tag))
    .map(([tag]) => tag);

  const supervisores = Object.entries(n.devices).filter(([, d]) => d.kind === 'rele-supervision').map(([t]) => t);
  const termicos = new Set<string>();
  for (const [tag, d] of Object.entries(n.devices)) if (d.kind === 'rele-termico' || d.kind === 'guardamotor') termicos.add(tag);
  if (roles.termico) termicos.add(roles.termico);
  let termicoMotor: string | null = null;
  if (plantilla) {
    termicoMotor =
      roles.termico ??
      (roles.interruptor && n.devices[roles.interruptor]?.kind === 'guardamotor' ? roles.interruptor : null) ??
      [...termicos].find((t) => n.devices[t]?.kind === 'rele-termico') ??
      null;
  }

  const enclavamientos = new Map<string, string[]>();
  for (const [x, y] of n.interlocks) {
    enclavamientos.set(x, [...(enclavamientos.get(x) ?? []), y]);
    enclavamientos.set(y, [...(enclavamientos.get(y) ?? []), x]);
  }

  const hayTransformador = Object.values(n.devices).some((d) => d.kind === 'transformador');
  const ctx: Contexto = {
    n,
    ids,
    idx,
    nReales,
    live: nodo(n.rails.live),
    neutral: nodo(n.rails.neutral),
    cond,
    cargas,
    bobinas,
    plantilla,
    roles,
    interruptor: roles.interruptor ?? null,
    interruptores,
    fasesMando: op.fasesMando ?? (hayTransformador ? ['L1', 'L2'] : ['L1']),
    fusiblesFuente,
    supervisores,
    temporizadores,
    conmutados,
    termicos: [...termicos],
    termicoMotor,
    enclavamientos,
    tipos,
  };
  if (!op.fasesMando) cache.set(n, ctx);
  return ctx;
}

/* ------------------------------------------------------------------ estado */

const EXTRA_INICIAL: ExtraSim = Object.freeze({
  vel: 0,
  pico: 0,
  tPico: null,
  corto: null,
  bloqueadas: [],
  encendidas: [],
  motor: 'parado',
  etapa: 'parado',
  red: true,
});

export function extra(s: SimState): ExtraSim {
  return (s as EstadoSim).ext ?? EXTRA_INICIAL;
}

/** Estado inicial: todo en reposo, térmicos fríos, relés de supervisión con la red sana. */
export function initialState(n: Netlist): EstadoSim {
  const ctx = contexto(n);
  const coils: Record<string, boolean> = {};
  for (const b of ctx.bobinas) coils[b.dev] = false;
  const timers: Record<string, { since: number | null; done: boolean }> = {};
  for (const [dev] of ctx.temporizadores) timers[dev] = { since: null, done: false };
  for (const dev of ctx.supervisores) timers[dev] = { since: null, done: true };
  const overloads: Record<string, { heat: number; tripped: boolean }> = {};
  for (const dev of ctx.termicos) overloads[dev] = { heat: 0, tripped: false };
  return { t: 0, coils, timers, overloads, blown: new Set<string>(), events: [], ext: { ...EXTRA_INICIAL } };
}

/** Entradas de partida típicas: red presente, interruptores cerrados, nada pulsado. */
export function entradasIniciales(n: Netlist): Inputs {
  return {
    pressed: new Set<string>(),
    latched: new Set<string>(),
    breakersOn: new Set(contexto(n).interruptores),
    supplyOn: true,
    lostPhases: new Set<'L1' | 'L2' | 'L3'>(),
    overloadCondition: false,
  };
}

interface Trabajo {
  t: number;
  coils: Record<string, boolean>;
  timers: Record<string, { since: number | null; done: boolean }>;
  overloads: Record<string, { heat: number; tripped: boolean }>;
  blown: Set<string>;
  events: SimEvent[];
  ext: ExtraSim;
}

function clonar(s: SimState): Trabajo {
  const timers: Trabajo['timers'] = {};
  for (const [k, v] of Object.entries(s.timers)) timers[k] = { since: v.since, done: v.done };
  const overloads: Trabajo['overloads'] = {};
  for (const [k, v] of Object.entries(s.overloads)) overloads[k] = { heat: v.heat, tripped: v.tripped };
  return {
    t: s.t,
    coils: { ...s.coils },
    timers,
    overloads,
    blown: new Set(s.blown),
    events: [...s.events],
    ext: { ...extra(s) },
  };
}

function congelar(w: Trabajo): EstadoSim {
  const events = w.events.length > MAX_EVENTOS ? w.events.slice(w.events.length - MAX_EVENTOS) : w.events;
  return { t: w.t, coils: w.coils, timers: w.timers, overloads: w.overloads, blown: w.blown, events, ext: w.ext };
}

function evento(w: Trabajo, tipo: SimEvent['tipo'], texto: string, dev?: string): void {
  w.events.push(dev === undefined ? { t: w.t, tipo, texto } : { t: w.t, tipo, dev, texto });
}

/* ------------------------------------------------------------------ consultas */

function preset(ctx: Contexto, dev: string, defecto = PRESET_DEFECTO_MS): number {
  const p = ctx.n.devices[dev]?.presetMs;
  return typeof p === 'number' && Number.isFinite(p) ? Math.max(0, p) : defecto;
}

type Lectura = Pick<SimState, 't' | 'coils' | 'timers' | 'overloads' | 'blown'>;

function termicoDisparado(s: Lectura, f: Faults, dev: string): boolean {
  return (s.overloads[dev]?.tripped ?? false) || termicoForzado(f, dev);
}

/** Interruptor efectivamente cerrado: palanca en I, sin disparo magnético ni térmico. */
export function interruptorCerrado(s: Lectura, inp: Inputs, f: Faults, tag: string): boolean {
  return inp.breakersOn.has(tag) && !s.blown.has(tag) && !termicoDisparado(s, f, tag);
}

function fusibleFundido(s: Lectura, f: Faults, tag: string): boolean {
  return s.blown.has(tag) || f[tag] === 'fusible-fundido';
}

/** Red presente aguas abajo de la protección de potencia (-Q1 cerrado y fusibles de potencia sanos). */
function alimentacion(ctx: Contexto, s: Lectura, inp: Inputs, f: Faults): boolean {
  if (!inp.supplyOn || s.blown.has(RED)) return false;
  if (ctx.interruptor !== null && !interruptorCerrado(s, inp, f, ctx.interruptor)) return false;
  const pr = ctx.roles.proteccion;
  return pr === undefined || !fusibleFundido(s, f, pr);
}

/** Fases con tensión aguas abajo de -Q1 (y de los fusibles de potencia). */
function fasesRed(ctx: Contexto, s: Lectura, inp: Inputs, f: Faults): Record<Fase, boolean> {
  const red = alimentacion(ctx, s, inp, f);
  const perdidas = fasesPerdidas(inp, f);
  return { L1: red && !perdidas.has('L1'), L2: red && !perdidas.has('L2'), L3: red && !perdidas.has('L3') };
}

/** Red sana para los relés de supervisión: red presente, -Q1 cerrado y las tres fases. */
function redSana(ctx: Contexto, s: Lectura, inp: Inputs, f: Faults): boolean {
  const fs = fasesRed(ctx, s, inp, f);
  return fs.L1 && fs.L2 && fs.L3;
}

/** ¿Llega tensión al mando? (red, fase(s) del mando, -Q1, fusibles de potencia y de alimentación sin conductor). */
function fuenteMando(ctx: Contexto, s: Lectura, inp: Inputs, f: Faults): boolean {
  if (!alimentacion(ctx, s, inp, f)) return false;
  const perdidas = fasesPerdidas(inp, f);
  if (ctx.fasesMando.some((p) => perdidas.has(p))) return false;
  for (const fu of ctx.fusiblesFuente) if (fusibleFundido(s, f, fu)) return false;
  return true;
}

function manual(inp: Inputs, f: Faults, dev: string): boolean {
  return inp.pressed.has(dev) || inp.latched.has(dev) || pulsadorTrabado(f, dev);
}

/** Accionamiento del dispositivo que mueve un contacto (sin fallas del propio contacto). */
function accionado(ctx: Contexto, s: Lectura, inp: Inputs, f: Faults, c: Cond): boolean {
  const dev = c.dev;
  if (c.temporizado) {
    const tm = s.timers[dev];
    if (!tm || !tm.done) return false;
    if (!c.nc && ctx.conmutados.has(dev) && ctx.temporizadores.get(dev) === 'on') {
      return tm.since !== null && s.t - tm.since >= preset(ctx, dev) + PAUSA_CONMUTACION_MS - EPS;
    }
    return true;
  }
  const k = ctx.tipos.get(dev);
  switch (k) {
    case 'contactor':
    case 'rele':
    case 'temporizador-on':
    case 'temporizador-off':
      return s.coils[dev] === true;
    case 'rele-termico':
      return termicoDisparado(s, f, dev);
    case 'interruptor':
      return interruptorCerrado(s, inp, f, dev);
    case 'guardamotor': {
      const senal = (c.bornes?.[0] ?? '').startsWith('9');
      return senal ? termicoDisparado(s, f, dev) || s.blown.has(dev) : interruptorCerrado(s, inp, f, dev);
    }
    case 'rele-supervision':
      // Seguridad positiva: el relé de salida está energizado (accionado) con la red sana:
      // 11-14 cerrado, 11-12 abierto. Con falla de red, o durante el retardo de reconexión, cae.
      return s.timers[dev]?.done ?? true;
    case 'rele-nivel':
      return (ctx.bobinas.some((b) => b.dev === dev) ? s.coils[dev] === true : true) && manual(inp, f, dev);
    case 'lampara':
    case 'bocina':
    case 'motor':
    case 'transformador':
    case 'fusible':
      return false;
    default:
      return ctx.bobinas.some((b) => b.dev === dev) ? s.coils[dev] === true : manual(inp, f, dev);
  }
}

function conduce(ctx: Contexto, s: Lectura, inp: Inputs, f: Faults, c: Cond): boolean {
  const efecto = efectoConductor(f, c.raw);
  if (efecto === true || efecto === false) return efecto;
  switch (c.kind) {
    case 'wire':
      return true;
    case 'fuse':
      return !s.blown.has(c.id) && !s.blown.has(c.dev);
    case 'breaker':
      return interruptorCerrado(s, inp, f, c.dev);
    default: {
      const act = efecto === 'reposo' ? false : accionado(ctx, s, inp, f, c);
      const cerrado = c.nc ? !act : act;
      return efecto === 'invertir' ? !cerrado : cerrado;
    }
  }
}

/* ------------------------------------------------------------------ análisis eléctrico */

export interface Analisis {
  fuente: boolean;
  conduce: readonly boolean[];
  /** Representante de componente (conductores que conducen) por índice de nodo. */
  raiz: readonly number[];
  vivo: readonly boolean[];
  neutro: readonly boolean[];
  corto: boolean;
  /** Por carga (índice en ctx.cargas): tensión en bornes y circuito abierto por falla. */
  tension: readonly boolean[];
  abierta: readonly boolean[];
}

function uf(nNodos: number): { find: (x: number) => number; union: (a: number, b: number) => void } {
  const p = Array.from({ length: nNodos }, (_, i) => i);
  const find = (x: number): number => {
    let r = x;
    while (p[r] !== r) r = p[r] ?? r;
    let y = x;
    while (p[y] !== r) {
      const nx = p[y] ?? r;
      p[y] = r;
      y = nx;
    }
    return r;
  };
  return {
    find,
    union: (a, b) => {
      const ra = find(a);
      const rb = find(b);
      if (ra !== rb) p[Math.max(ra, rb)] = Math.min(ra, rb);
    },
  };
}

function analizarCtx(ctx: Contexto, s: Lectura, inp: Inputs, f: Faults): Analisis {
  const N = ctx.ids.length;
  const fuente = fuenteMando(ctx, s, inp, f);
  const cond = ctx.cond.map((c) => conduce(ctx, s, inp, f, c));
  const u = uf(N);
  ctx.cond.forEach((c, i) => {
    if (cond[i]) u.union(c.a, c.b);
  });
  for (const l of ctx.cargas) {
    const [sa, sb] = bornesSueltosCarga(f, l.raw);
    if (!sa) u.union(l.va, l.a);
    if (!sb) u.union(l.vb, l.b);
  }
  const raiz = Array.from({ length: N }, (_, i) => u.find(i));
  const rl = raiz[ctx.live];
  const rn = raiz[ctx.neutral];
  const corto = fuente && rl === rn;
  const vivo = raiz.map((r) => fuente && r === rl);
  const neutro = raiz.map((r) => r === rn);
  const tension = ctx.cargas.map(
    (l) => fuente && !corto && (((vivo[l.va] ?? false) && (neutro[l.vb] ?? false)) || ((vivo[l.vb] ?? false) && (neutro[l.va] ?? false))),
  );
  const abierta = ctx.cargas.map((l) => cargaAbierta(f, l.raw));
  return { fuente, conduce: cond, raiz, vivo, neutro, corto, tension, abierta };
}

/** Análisis eléctrico del mando para un estado dado (lo usa probe.ts). */
export function analizar(n: Netlist, s: SimState, inp: Inputs, f: Faults, op: OpcionesSim = {}): Analisis {
  return analizarCtx(contexto(n, op), s, inp, f);
}

function bloqueadoPor(ctx: Contexto, s: Lectura, f: Faults, dev: string): string | null {
  for (const p of ctx.enclavamientos.get(dev) ?? []) {
    if (s.coils[p] === true || fallaPrincipal(f, p) === 'contacto-soldado') return p;
  }
  return null;
}

/* ------------------------------------------------------------------ potencia */

/**
 * Cierre de cada polo principal de un contactor: sigue a la bobina; un polo con
 * «contacto-abierto» no cierra; un polo soldado retiene el portacontactos (los tres quedan cerrados).
 */
function polosCerrados(s: Lectura, f: Faults, tag: string): Record<Fase, boolean> {
  const cerrado = s.coils[tag] === true || contactorRetenido(f, tag);
  const r: Record<Fase, boolean> = { L1: false, L2: false, L3: false };
  for (const p of FASES) r[p] = cerrado && fallaPolo(f, tag, p) !== 'contacto-abierto';
  return r;
}

function evaluarPotencia(ctx: Contexto, s: Trabajo | Lectura, vel: number, inp: Inputs, f: Faults, op: OpcionesSim): ResultadoPotencia | null {
  if (!ctx.plantilla) return null;
  const fases = fasesRed(ctx, s, inp, f);
  const cerrado: Partial<Record<Rol, boolean>> = {};
  const polos: Partial<Record<Rol, Record<Fase, boolean>>> = {};
  const errorCableado: Partial<Record<Rol, boolean>> = {};
  for (const r of ['linea', 'adelante', 'atras', 'estrella', 'triangulo'] as const) {
    const tag = ctx.roles[r];
    if (!tag) continue;
    const pc = polosCerrados(s, f, tag);
    polos[r] = pc;
    cerrado[r] = pc.L1 && pc.L2 && pc.L3;
    if (fallaPrincipal(f, tag) === 'error-de-cableado') errorCableado[r] = true;
  }
  const e: EntradaPotencia = {
    fases,
    cerrado,
    polos,
    errorCableado,
    tags: ctx.roles,
    vel,
    carga: op.carga ?? 'nominal',
    sobrecarga: inp.overloadCondition,
  };
  return evaluarPlantilla(ctx.plantilla, e);
}

const EN_MARCHA = new Set<EtapaMotor>(['marcha', 'adelante', 'atras', 'estrella', 'triangulo', 'dos-fases']);

/* ------------------------------------------------------------------ protección contra cortocircuito */

function conectados(ctx: Contexto, cond: readonly boolean[], omitir: number): boolean {
  const adj: number[][] = ctx.ids.map(() => []);
  ctx.cond.forEach((c, i) => {
    if (i === omitir || !cond[i]) return;
    adj[c.a]?.push(c.b);
    adj[c.b]?.push(c.a);
  });
  const visto = new Uint8Array(ctx.ids.length);
  const cola = [ctx.live];
  visto[ctx.live] = 1;
  while (cola.length) {
    const x = cola.pop() as number;
    if (x === ctx.neutral) return true;
    for (const y of adj[x] ?? []) if (!visto[y]) { visto[y] = 1; cola.push(y); }
  }
  return false;
}

function distancias(ctx: Contexto, cond: readonly boolean[]): number[] {
  const adj: number[][] = ctx.ids.map(() => []);
  ctx.cond.forEach((c, i) => {
    if (!cond[i]) return;
    adj[c.a]?.push(c.b);
    adj[c.b]?.push(c.a);
  });
  const d = ctx.ids.map(() => Infinity);
  d[ctx.live] = 0;
  const cola = [ctx.live];
  for (let h = 0; h < cola.length; h++) {
    const x = cola[h] as number;
    for (const y of adj[x] ?? []) if ((d[y] ?? 0) === Infinity) { d[y] = (d[x] ?? 0) + 1; cola.push(y); }
  }
  return d;
}

/** Actúa la protección ante un cortocircuito en el mando. */
function protegerMando(ctx: Contexto, w: Trabajo, an: Analisis): void {
  const dist = distancias(ctx, an.conduce);
  const candidatos = (kind: 'fuse' | 'breaker') =>
    ctx.cond
      .map((c, i) => ({ c, i }))
      .filter(({ c, i }) => c.kind === kind && an.conduce[i] && !conectados(ctx, an.conduce, i))
      .sort((x, y) => Math.max(dist[y.c.a] ?? 0, dist[y.c.b] ?? 0) - Math.max(dist[x.c.a] ?? 0, dist[x.c.b] ?? 0));
  const causa = 'Cortocircuito en el mando: un camino sin carga une L1 con N';
  const fus = candidatos('fuse')[0];
  let protector: string;
  if (fus) {
    protector = fus.c.id;
    w.blown.add(protector);
    evento(w, 'cortocircuito', `${causa}.`);
    evento(w, 'funde', `-${protector} se funde por el cortocircuito`, protector);
  } else {
    const br = candidatos('breaker')[0];
    protector = br?.c.dev ?? ctx.fusiblesFuente[0] ?? ctx.interruptor ?? ctx.roles.proteccion ?? RED;
    w.blown.add(protector);
    evento(w, 'cortocircuito', `${causa}.`);
    if (ctx.fusiblesFuente.includes(protector) || protector === ctx.roles.proteccion) evento(w, 'funde', `-${protector} se funde por el cortocircuito`, protector);
    else if (protector === RED) evento(w, 'dispara', 'La protección aguas arriba dispara: el esquema no tiene fusible de mando', RED);
    else evento(w, 'dispara', `-${protector} dispara por el cortocircuito`, protector);
  }
  w.ext.corto = { ambito: 'mando', causa, protector };
}

/* ------------------------------------------------------------------ asentamiento */

function texto(dev: string): string {
  return `-${dev}`;
}

function segundos(ms: number): string {
  const s = ms / 1000;
  return (Number.isInteger(s) ? String(s) : s.toFixed(1)).replace('.', ',');
}

function cambiarBobina(ctx: Contexto, w: Trabajo, dev: string, on: boolean): void {
  w.coils[dev] = on;
  const tt = ctx.temporizadores.get(dev);
  if (tt === 'on') {
    const p = preset(ctx, dev);
    w.timers[dev] = on ? { since: w.t, done: p <= 0 } : { since: null, done: false };
  } else if (tt === 'off') {
    const p = preset(ctx, dev);
    w.timers[dev] = on ? { since: null, done: true } : p <= 0 ? { since: null, done: false } : { since: w.t, done: true };
  }
  if (on) {
    const extra = tt === 'on' ? ` (cuenta ${segundos(preset(ctx, dev))} s)` : tt === 'off' ? ' (contactos temporizados accionados)' : '';
    evento(w, 'energiza', `${texto(dev)} energizado${extra}`, dev);
  } else {
    const extra = tt === 'off' ? ` (los temporizados vuelven en ${segundos(preset(ctx, dev))} s)` : '';
    evento(w, 'desenergiza', `${texto(dev)} desenergizado${extra}`, dev);
  }
}

/** Un micropaso de los relés de supervisión (pérdida instantánea; inicio del retardo al volver la red). */
function pasoSupervisores(ctx: Contexto, w: Trabajo, inp: Inputs, f: Faults): boolean {
  if (ctx.supervisores.length === 0) return false;
  const sana = redSana(ctx, w, inp, f);
  for (const dev of ctx.supervisores) {
    const tm = w.timers[dev] ?? { since: null, done: true };
    if (!sana && (tm.done || tm.since !== null)) {
      w.timers[dev] = { since: null, done: false };
      evento(w, 'aviso', `${texto(dev)}: falla de red detectada: cae, abre 11-14 y cierra 11-12`, dev);
      return true;
    }
    if (sana && !tm.done && tm.since === null) {
      const p = preset(ctx, dev, RETARDO_RECONEXION_MS);
      if (p <= 0) {
        w.timers[dev] = { since: null, done: true };
        evento(w, 'aviso', `${texto(dev)}: red normal: se energiza y cierra 11-14`, dev);
      } else {
        w.timers[dev] = { since: w.t, done: false };
        evento(w, 'aviso', `${texto(dev)}: red normal; reconexión en ${segundos(p)} s`, dev);
      }
      return true;
    }
  }
  return false;
}

/**
 * Asienta el circuito. `automatico` = el asentamiento sigue a un evento que puede arrancar el
 * motor sin orden del operador (reconexión del relé de supervisión, rearme automático del térmico).
 */
function asentar(ctx: Contexto, w: Trabajo, inp: Inputs, f: Faults, op: OpcionesSim, automatico: boolean): void {
  const etapaInicial = w.ext.etapa;
  // Interruptores disparados con la palanca en 0: quedan rearmados.
  for (const b of [...w.blown]) {
    if (ctx.interruptores.has(b) && !inp.breakersOn.has(b)) {
      w.blown.delete(b);
      evento(w, 'rearma', `${texto(b)} rearmado al llevar la palanca a 0`, b);
    }
  }
  if (w.ext.corto && !w.blown.has(w.ext.corto.protector)) w.ext.corto = null;

  let pasos = 0;
  for (;;) {
    if (pasos >= MAX_MICROPASOS) {
      evento(w, 'oscilacion', `El circuito no se estabiliza: ${MAX_MICROPASOS} cambios seguidos (oscilación)`);
      break;
    }
    const an = analizarCtx(ctx, w, inp, f);
    if (an.corto) {
      protegerMando(ctx, w, an);
      pasos++;
      continue;
    }
    const pot = evaluarPotencia(ctx, w, w.ext.vel, inp, f, op);
    if (pot?.corto) {
      // Protección de la potencia: fusibles de potencia si los hay, si no -Q1, si no la de la red.
      const fusible = ctx.roles.proteccion;
      const protector = fusible ?? ctx.interruptor ?? RED;
      w.blown.add(protector);
      w.ext.corto = { ambito: 'potencia', causa: pot.corto, protector };
      evento(w, 'cortocircuito', `${pot.corto}.`);
      if (fusible) evento(w, 'funde', `${texto(fusible)} se funde por el cortocircuito`, fusible);
      else evento(w, 'dispara', protector === RED ? 'La protección aguas arriba dispara' : `${texto(protector)} dispara por cortocircuito`, protector);
      pasos++;
      continue;
    }
    if (pasoSupervisores(ctx, w, inp, f)) {
      pasos++;
      continue;
    }
    // Un cambio por micropaso: primero la primera bobina que debe caer (en el orden de las vías);
    // si ninguna, la primera que debe entrar.
    let cae: string | null = null;
    let entra: string | null = null;
    for (const b of ctx.bobinas) {
      const j = ctx.cargas.indexOf(b);
      const objetivo = (an.tension[j] ?? false) && !(an.abierta[j] ?? false) && bloqueadoPor(ctx, w, f, b.dev) === null;
      const actual = w.coils[b.dev] === true;
      if (actual && !objetivo) {
        cae = b.dev;
        break;
      }
      if (!actual && objetivo) entra ??= b.dev;
    }
    if (cae !== null) cambiarBobina(ctx, w, cae, false);
    else if (entra !== null) cambiarBobina(ctx, w, entra, true);
    else break;
    pasos++;
  }
  postAsentar(ctx, w, inp, f, op, automatico, etapaInicial);
}

function postAsentar(
  ctx: Contexto, w: Trabajo, inp: Inputs, f: Faults, op: OpcionesSim, automatico: boolean, etapaInicial: EtapaMotor,
): void {
  const an = analizarCtx(ctx, w, inp, f);
  // Lámparas y bocinas.
  const encendidas: string[] = [];
  const bloqueadas: string[] = [];
  ctx.cargas.forEach((l, j) => {
    const corriente = (an.tension[j] ?? false) && !(an.abierta[j] ?? false);
    if ((l.kind === 'lamp' || l.kind === 'horn') && corriente) encendidas.push(l.id);
    if (l.mando && corriente && w.coils[l.dev] !== true && bloqueadoPor(ctx, w, f, l.dev) !== null) bloqueadas.push(l.dev);
  });
  const antes = new Set(w.ext.encendidas);
  for (const id of encendidas) {
    if (!antes.has(id)) {
      const l = ctx.cargas.find((x) => x.id === id);
      evento(w, 'energiza', `${texto(l?.dev ?? id)} ${l?.kind === 'horn' ? 'suena' : 'encendida'}`, l?.dev ?? id);
    }
  }
  const ahora = new Set(encendidas);
  for (const id of w.ext.encendidas) {
    if (!ahora.has(id)) {
      const l = ctx.cargas.find((x) => x.id === id);
      evento(w, 'desenergiza', `${texto(l?.dev ?? id)} ${l?.kind === 'horn' ? 'calla' : 'apagada'}`, l?.dev ?? id);
    }
  }
  const bloqAntes = new Set(w.ext.bloqueadas);
  for (const dev of bloqueadas) {
    if (!bloqAntes.has(dev)) {
      const p = bloqueadoPor(ctx, w, f, dev) ?? '';
      evento(w, 'aviso', `${texto(dev)}: bobina bloqueada por el enclavamiento mecánico con ${texto(p)} (zumbido, riesgo de quemarse)`, dev);
    }
  }
  w.ext.encendidas = encendidas;
  w.ext.bloqueadas = bloqueadas;

  // Motor.
  const pot = evaluarPotencia(ctx, w, w.ext.vel, inp, f, op);
  const etapa: EtapaMotor = w.ext.corto?.ambito === 'potencia' ? 'cortocircuito' : (pot?.etapa ?? 'parado');
  const motor: MotorEstado = w.ext.corto?.ambito === 'potencia' ? 'cortocircuito' : (pot?.motor ?? 'parado');
  const red = redSana(ctx, w, inp, f);
  const m = texto(ctx.roles.motor ?? 'M1');
  if (pot && etapa !== etapaInicial) {
    if (etapa === 'triangulo' && (etapaInicial === 'estrella' || etapaInicial === 'conmutacion')) {
      const v = Math.abs(w.ext.vel);
      w.ext.pico = picoConmutacion(v);
      w.ext.tPico = w.t;
      evento(w, 'aviso', `Conmutación a triángulo con ${m} al ${Math.round(v * 100)} % de velocidad: pico ≈ ${String(w.ext.pico).replace('.', ',')} × In`, ctx.roles.motor);
    } else if (etapa === 'estrella' || etapa === 'marcha' || etapa === 'adelante' || etapa === 'atras') {
      w.ext.pico = 0;
      w.ext.tPico = null;
    }
    if ((etapa === 'adelante' || etapa === 'atras') && w.ext.vel * pot.sentido < -0.2) {
      evento(w, 'aviso', `Inversión con ${m} girando: contracorriente, pico ≈ 2 × la corriente de arranque y esfuerzo mecánico`, ctx.roles.motor);
    }
    if (etapa === 'dos-fases') {
      evento(w, 'aviso', `${m} en dos fases: zumbido, corriente alta; el relé térmico debe disparar`, ctx.roles.motor);
    } else if (etapa !== 'cortocircuito') {
      evento(w, 'aviso', pot.texto, ctx.roles.motor);
    }
    // Aviso de peligro solo si el arranque sigue al retorno de la red, a la reconexión de un relé
    // de supervisión o a un rearme automático del térmico (no a un arranque temporizado ordenado).
    const arranca = EN_MARCHA.has(etapa) && !EN_MARCHA.has(etapaInicial) && etapaInicial !== 'conmutacion';
    if (arranca && (automatico || (red && !w.ext.red))) {
      evento(w, 'aviso', 'Rearranque automático sin orden del operador: peligro para el personal', ctx.roles.motor);
    }
  }
  w.ext.etapa = etapa;
  w.ext.motor = motor;
  w.ext.red = red;
}

/**
 * Asienta el circuito para unas entradas: aplica cambios de bobina uno a uno (en el orden de
 * las vías) hasta que nada cambie, actuando las protecciones ante cortocircuitos.
 */
export function settle(n: Netlist, s: SimState, inputs: Inputs, faults: Faults, op: OpcionesSim = {}): EstadoSim {
  const ctx = contexto(n, op);
  const w = clonar(s);
  asentar(ctx, w, inputs, faults, op, false);
  return congelar(w);
}

/* ------------------------------------------------------------------ tiempo */

function tasaCalor(ctx: Contexto, dev: string, pot: ResultadoPotencia | null): number {
  return dev === ctx.termicoMotor && pot ? pot.calentamiento : 0;
}

/** Milisegundos hasta el próximo evento discreto (temporizador, disparo, enfriamiento, reconexión), o null. */
export function nextEventIn(n: Netlist, s: SimState, inputs: Inputs, faults: Faults, op: OpcionesSim = {}): number | null {
  return proximoEvento(contexto(n, op), s, inputs, faults, op);
}

function proximoEvento(ctx: Contexto, s: SimState, inputs: Inputs, faults: Faults, op: OpcionesSim): number | null {
  let min = Infinity;
  const ver = (dt: number) => {
    if (dt < min) min = dt;
  };
  for (const [dev, tt] of ctx.temporizadores) {
    const tm = s.timers[dev];
    if (!tm || tm.since === null) continue;
    const p = preset(ctx, dev);
    if (tt === 'on' && s.coils[dev] === true) {
      if (!tm.done) ver(tm.since + p - s.t);
      else if (ctx.conmutados.has(dev) && s.t - tm.since < p + PAUSA_CONMUTACION_MS - EPS) ver(tm.since + p + PAUSA_CONMUTACION_MS - s.t);
    } else if (tt === 'off' && s.coils[dev] !== true && tm.done) {
      ver(tm.since + p - s.t);
    }
  }
  for (const dev of ctx.supervisores) {
    const tm = s.timers[dev];
    if (tm && tm.since !== null && !tm.done) ver(tm.since + preset(ctx, dev, RETARDO_RECONEXION_MS) - s.t);
  }
  const pot = evaluarPotencia(ctx, s, extra(s).vel, inputs, faults, op);
  for (const dev of ctx.termicos) {
    const o = s.overloads[dev];
    if (!o) continue;
    const r = tasaCalor(ctx, dev, pot);
    if (!o.tripped && r > 0) ver((1 - o.heat) / r);
    else if (o.tripped && r === 0 && o.heat > EPS) ver(o.heat * T_ENFRIAMIENTO_MS);
  }
  return min === Infinity ? null : Math.max(0, min);
}

/** Eventos vencidos en un `avanzar` que pueden arrancar el motor sin orden del operador. */
interface Vencidos {
  reconexion: boolean;
  rearmeAutomatico: boolean;
}

/** Avanza h ms (sin cruzar eventos) y procesa los que vencen al final. */
function avanzar(ctx: Contexto, w: Trabajo, inp: Inputs, f: Faults, op: OpcionesSim, h: number): Vencidos {
  const vencidos: Vencidos = { reconexion: false, rearmeAutomatico: false };
  const pot = evaluarPotencia(ctx, w, w.ext.vel, inp, f, op);
  const calorPrevio = new Map<string, number>();
  if (h > 0) {
    if (pot) w.ext.vel = integrarVelocidad(w.ext.vel, pot.velObjetivo, pot.tauMs, h);
    else w.ext.vel = integrarVelocidad(w.ext.vel, 0, TAU_PARADA_MS[op.carga ?? 'nominal'], h);
    for (const dev of ctx.termicos) {
      const o = w.overloads[dev];
      if (!o) continue;
      calorPrevio.set(dev, o.heat);
      const r = tasaCalor(ctx, dev, pot);
      if (r > 0) {
        if (!o.tripped) o.heat = Math.min(1, o.heat + r * h);
      } else {
        o.heat = Math.max(0, o.heat - h / T_ENFRIAMIENTO_MS);
      }
    }
    w.t += h;
  }
  // Eventos que vencen ahora.
  for (const [dev, tt] of ctx.temporizadores) {
    const tm = w.timers[dev];
    if (!tm || tm.since === null) continue;
    const p = preset(ctx, dev);
    if (tt === 'on' && w.coils[dev] === true && !tm.done && w.t - tm.since >= p - EPS) {
      w.timers[dev] = { since: tm.since, done: true };
      evento(w, 'aviso', `${texto(dev)}: tiempo cumplido (${segundos(p)} s); conmutan sus contactos temporizados`, dev);
    } else if (tt === 'off' && w.coils[dev] !== true && tm.done && w.t - tm.since >= p - EPS) {
      w.timers[dev] = { since: null, done: false };
      evento(w, 'aviso', `${texto(dev)}: tiempo cumplido (${segundos(p)} s); vuelven sus contactos temporizados`, dev);
    }
  }
  for (const dev of ctx.supervisores) {
    const tm = w.timers[dev];
    if (tm && tm.since !== null && !tm.done && w.t - tm.since >= preset(ctx, dev, RETARDO_RECONEXION_MS) - EPS) {
      w.timers[dev] = { since: null, done: true };
      vencidos.reconexion = true;
      evento(w, 'aviso', `${texto(dev)}: reconexión: la red está estable, se energiza y cierra 11-14`, dev);
    }
  }
  for (const dev of ctx.termicos) {
    const o = w.overloads[dev];
    if (!o) continue;
    if (!o.tripped && o.heat >= 1 - EPS) {
      o.heat = 1;
      o.tripped = true;
      const causa =
        pot?.causaCalor === 'dos-fases'
          ? 'por falta de fase'
          : pot?.causaCalor === 'estrella-prolongada'
            ? 'por arranque prolongado en estrella'
            : pot?.causaCalor === 'desequilibrio'
              ? 'por corriente desequilibrada'
              : 'por sobrecarga';
      evento(w, 'dispara', `${texto(dev)} disparado ${causa}`, dev);
    } else if (o.tripped && o.heat <= EPS && (calorPrevio.get(dev) ?? 0) > EPS) {
      o.heat = 0;
      if (op.rearmeAutomatico && !termicoForzado(f, dev)) {
        o.tripped = false;
        vencidos.rearmeAutomatico = true;
        evento(w, 'rearma', `${texto(dev)} se rearma solo (rearme automático)`, dev);
      } else {
        evento(w, 'aviso', `${texto(dev)} se enfrió: ya puedes rearmarlo`, dev);
      }
    }
  }
  return vencidos;
}

/**
 * Avanza el tiempo `dtMs` ms, deteniéndose en cada evento (temporizadores, disparos,
 * reconexión) para volver a asentar. Determinista e independiente del tamaño del paso.
 * Si hay más de `op.maxEventosPorPaso` eventos (defecto MAX_EVENTOS_POR_PASO), avanza el resto
 * de una vez y emite un «aviso»: el tiempo devuelto siempre es t + dtMs.
 */
export function step(n: Netlist, s: SimState, inputs: Inputs, faults: Faults, dtMs: number, op: OpcionesSim = {}): EstadoSim {
  const ctx = contexto(n, op);
  const w = clonar(s);
  asentar(ctx, w, inputs, faults, op, false);
  let restante = Number.isFinite(dtMs) ? Math.max(0, dtMs) : 0;
  const maxEventos = Math.max(1, Math.floor(op.maxEventosPorPaso ?? MAX_EVENTOS_POR_PASO));
  const auto = (v: Vencidos) => v.reconexion || v.rearmeAutomatico;
  let ceros = 0;
  let terminado = false;
  let truncado = false;
  for (let guarda = 0; guarda < maxEventos; guarda++) {
    const prox = proximoEvento(ctx, w, inputs, faults, op);
    if (prox !== null && prox <= restante) {
      asentar(ctx, w, inputs, faults, op, auto(avanzar(ctx, w, inputs, faults, op, prox)));
      restante -= prox;
      if (prox <= EPS) {
        if (++ceros > 1000) {
          evento(w, 'oscilacion', 'Los temporizadores conmutan sin fin en el mismo instante (oscilación)');
          truncado = true;
          break;
        }
      } else ceros = 0;
      continue;
    }
    asentar(ctx, w, inputs, faults, op, auto(avanzar(ctx, w, inputs, faults, op, restante)));
    terminado = true;
    break;
  }
  if (!terminado) {
    // Se agotó la guarda (p. ej. un intermitente muy rápido en un paso muy largo): el resto del
    // paso se avanza de una vez, para que el tiempo siempre llegue a t + dtMs.
    if (!truncado) {
      evento(w, 'aviso', `Demasiados eventos en un solo paso (${maxEventos}): los últimos ${segundos(restante)} s se avanzan de una vez, sin detalle`);
    }
    asentar(ctx, w, inputs, faults, op, auto(avanzar(ctx, w, inputs, faults, op, restante)));
  }
  return congelar(w);
}

/* ------------------------------------------------------------------ rearme */

export interface Rearmable {
  ok: boolean;
  /** ms que faltan de enfriamiento (térmico). */
  faltaMs: number;
  motivo: string;
}

function esFusible(ctx: Contexto, tag: string): boolean {
  return (
    ctx.cond.some((c) => c.kind === 'fuse' && (c.id === tag || c.dev === tag)) ||
    ctx.fusiblesFuente.includes(tag) ||
    ctx.roles.proteccion === tag ||
    ctx.n.devices[tag]?.kind === 'fusible'
  );
}

/**
 * ¿Se puede rearmar/reponer ahora este elemento (térmico, interruptor o fusible)?
 * `faults`: fallas activas; un térmico o fusible forzado por una falla no se puede rearmar/reponer.
 */
export function puedeRearmar(n: Netlist, s: SimState, tag: string, faults: Faults = {}): Rearmable {
  const ctx = contexto(n);
  if (termicoForzado(faults, tag)) {
    return { ok: false, faltaMs: 0, motivo: `${texto(tag)} está disparado por la falla inyectada: no se puede rearmar en esta práctica` };
  }
  if (esFusible(ctx, tag) && faults[tag] === 'fusible-fundido') {
    return { ok: false, faltaMs: 0, motivo: `${texto(tag)} está fundido por la falla inyectada: no se puede reponer en esta práctica` };
  }
  const o = s.overloads[tag];
  if (o?.tripped) {
    if (o.heat > EPS) {
      const falta = Math.ceil(o.heat * T_ENFRIAMIENTO_MS);
      return { ok: false, faltaMs: falta, motivo: `${texto(tag)} aún está caliente: espera ${segundos(falta)} s para rearmarlo` };
    }
    return { ok: true, faltaMs: 0, motivo: `${texto(tag)} está frío: se puede rearmar` };
  }
  const fusible = esFusible(ctx, tag);
  if (s.blown.has(tag)) {
    return { ok: true, faltaMs: 0, motivo: fusible ? `Reponer ${texto(tag)} (fusible nuevo del mismo valor)` : `Rearmar ${texto(tag)}` };
  }
  return {
    ok: false,
    faltaMs: 0,
    motivo: tag === RED ? 'La protección de la red no está disparada' : `${texto(tag)} no está ${fusible ? 'fundido' : 'disparado'}`,
  };
}

/**
 * Rearma un térmico (si ya se enfrió), un interruptor disparado o repone un fusible fundido.
 * Devuelve el estado con el evento correspondiente; hay que volver a asentar (`settle`).
 */
export function rearmar(n: Netlist, s: SimState, tag: string, faults: Faults = {}): EstadoSim {
  const w = clonar(s);
  const r = puedeRearmar(n, s, tag, faults);
  if (!r.ok) {
    evento(w, 'aviso', `${r.motivo}.`, tag);
    return congelar(w);
  }
  const o = w.overloads[tag];
  if (o?.tripped) {
    o.tripped = false;
    o.heat = 0;
    evento(w, 'rearma', `${texto(tag)} rearmado`, tag);
  }
  if (w.blown.has(tag)) {
    w.blown.delete(tag);
    evento(w, 'rearma', r.motivo.startsWith('Reponer') ? `${texto(tag)} repuesto` : tag === RED ? 'Protección de la red rearmada' : `${texto(tag)} rearmado`, tag);
  }
  if (w.ext.corto && w.ext.corto.protector === tag) w.ext.corto = null;
  return congelar(w);
}

/* ------------------------------------------------------------------ vista */

/** Aristas de algún camino simple entre `fuente` y cualquiera de `terminales` (bloques de Tarjan). */
function aristasEnCamino(N: number, aristas: readonly (readonly [number, number])[], fuente: number, terminales: readonly number[]): boolean[] {
  const m = aristas.length;
  const res = new Array<boolean>(m).fill(false);
  if (terminales.length === 0) return res;
  const T = N;
  const E: [number, number][] = aristas.map(([a, b]) => [a, b]);
  for (const t of terminales) E.push([t, T]);
  const R = E.length;
  E.push([fuente, T]);
  const adj: [number, number][][] = Array.from({ length: N + 1 }, () => []);
  E.forEach(([a, b], e) => {
    if (a === b) return;
    adj[a]?.push([b, e]);
    adj[b]?.push([a, e]);
  });
  const disc = new Array<number>(N + 1).fill(-1);
  const low = new Array<number>(N + 1).fill(0);
  const pila: number[] = [];
  let reloj = 0;
  const dfs = (u: number, pe: number): void => {
    disc[u] = low[u] = reloj++;
    for (const [v, e] of adj[u] ?? []) {
      if (e === pe) continue;
      if ((disc[v] ?? -1) === -1) {
        pila.push(e);
        dfs(v, e);
        low[u] = Math.min(low[u] ?? 0, low[v] ?? 0);
        if ((low[v] ?? 0) >= (disc[u] ?? 0)) {
          const bloque: number[] = [];
          let x: number | undefined;
          do {
            x = pila.pop();
            if (x !== undefined) bloque.push(x);
          } while (x !== undefined && x !== e);
          if (bloque.includes(R)) for (const y of bloque) if (y < m) res[y] = true;
        }
      } else if ((disc[v] ?? 0) < (disc[u] ?? 0)) {
        pila.push(e);
        low[u] = Math.min(low[u] ?? 0, disc[v] ?? 0);
      }
    }
  };
  dfs(fuente, -1);
  return res;
}

/** Vista para el renderizado: nodos con potencial, nodos con corriente, contactos accionados… */
export function view(n: Netlist, s: SimState, inputs: Inputs, faults: Faults, op: OpcionesSim = {}): VistaSim {
  const ctx = contexto(n, op);
  const an = analizarCtx(ctx, s, inputs, faults);
  const ex = extra(s);
  const liveNodes = new Set<NodeId>();
  if (an.fuente) an.vivo.forEach((v, i) => v && i < ctx.nReales && liveNodes.add(ctx.ids[i] as NodeId));

  const energized = new Set<string>();
  const tension = new Set<string>();
  const bloqueadas = new Set<string>();
  const vivos: number[] = [];
  const neutros: number[] = [];
  ctx.cargas.forEach((l, j) => {
    if (!an.tension[j]) return;
    tension.add(l.id);
    if (an.abierta[j]) return;
    energized.add(l.id);
    if (l.mando && s.coils[l.dev] !== true && bloqueadoPor(ctx, s, faults, l.dev) !== null) bloqueadas.add(l.dev);
    const aVivo = an.vivo[l.a] ?? false;
    vivos.push(aVivo ? l.a : l.b);
    neutros.push(aVivo ? l.b : l.a);
  });

  const currentNodes = new Set<NodeId>();
  if (energized.size > 0 && !an.corto) {
    const N = ctx.ids.length;
    for (const lado of ['vivo', 'neutro'] as const) {
      const marca = lado === 'vivo' ? an.vivo : an.neutro;
      const idxs: number[] = [];
      const aristas: [number, number][] = [];
      ctx.cond.forEach((c, i) => {
        if (an.conduce[i] && marca[c.a] && marca[c.b]) {
          idxs.push(i);
          aristas.push([c.a, c.b]);
        }
      });
      const term = lado === 'vivo' ? vivos : neutros;
      const raiz = lado === 'vivo' ? ctx.live : ctx.neutral;
      const usadas = aristasEnCamino(N, aristas, raiz, term);
      usadas.forEach((u, k) => {
        if (!u) return;
        const c = ctx.cond[idxs[k] ?? -1];
        if (c) {
          currentNodes.add(ctx.ids[c.a] as NodeId);
          currentNodes.add(ctx.ids[c.b] as NodeId);
        }
      });
      currentNodes.add(ctx.ids[raiz] as NodeId);
      for (const t of term) currentNodes.add(ctx.ids[t] as NodeId);
    }
  }

  const actuated = new Set<string>();
  const conducen = new Set<string>();
  ctx.cond.forEach((c, i) => {
    if (an.conduce[i]) conducen.add(c.id);
    if (c.kind === 'contact' && accionado(ctx, s, inputs, faults, c)) actuated.add(c.id);
  });

  const disparados = new Set<string>();
  const forzados = new Set<string>();
  const calor: Record<string, number> = {};
  for (const [dev, o] of Object.entries(s.overloads)) {
    calor[dev] = o.heat;
    if (o.tripped || termicoForzado(faults, dev)) disparados.add(dev);
    if (termicoForzado(faults, dev)) forzados.add(dev);
  }
  const fundidos = new Set<string>();
  for (const b of s.blown) {
    if (ctx.interruptores.has(b) || b === RED) disparados.add(b);
    else fundidos.add(b);
  }
  for (const [obj, k] of Object.entries(faults)) {
    if (k === 'fusible-fundido' && esFusible(ctx, obj)) {
      fundidos.add(obj);
      forzados.add(obj);
    }
  }
  const redSanaRec: Record<string, boolean> = {};
  for (const dev of ctx.supervisores) redSanaRec[dev] = s.timers[dev]?.done ?? true;

  const potencia = potenciaCtx(ctx, s, inputs, faults, op);
  const motor: MotorEstado = potencia?.motor ?? (ex.corto?.ambito === 'potencia' ? 'cortocircuito' : 'parado');

  return {
    liveNodes,
    currentNodes,
    actuated,
    energized,
    motor,
    short: ex.corto !== null || an.corto,
    fuente: an.fuente,
    tension,
    bloqueadas,
    conducen,
    disparados,
    fundidos,
    forzados,
    calor,
    redSana: redSanaRec,
    potencia,
    corto: ex.corto,
  };
}

function potenciaCtx(ctx: Contexto, s: SimState, inputs: Inputs, faults: Faults, op: OpcionesSim): VistaSim['potencia'] {
  const ex = extra(s);
  const pot = evaluarPotencia(ctx, s, ex.vel, inputs, faults, op);
  if (!pot) return null;
  const corriente = pot.etapa === 'triangulo' && ex.tPico !== null ? corrienteConPico(pot.corrienteRel, ex.pico, s.t - ex.tPico) : pot.corrienteRel;
  const potencia = { ...pot, velocidad: ex.vel, corriente };
  if (ex.corto?.ambito === 'potencia') {
    return { ...potencia, motor: 'cortocircuito', etapa: 'cortocircuito', texto: ex.corto.causa, fasesMotor: SIN_FASES };
  }
  return potencia;
}

/** Circuito de potencia en este estado (lo mismo que `view(...).potencia`, sin calcular el mando). */
export function estadoPotencia(n: Netlist, s: SimState, inputs: Inputs, faults: Faults, op: OpcionesSim = {}): VistaSim['potencia'] {
  return potenciaCtx(contexto(n, op), s, inputs, faults, op);
}

/** Fases con tensión aguas abajo de -Q1 y de los fusibles de potencia (antes de los contactores). */
export function fasesAguasArriba(n: Netlist, s: SimState, inputs: Inputs, faults: Faults, op: OpcionesSim = {}): Readonly<Record<Fase, boolean>> {
  return fasesRed(contexto(n, op), s, inputs, faults);
}

/**
 * Índice (en `Contexto.ids`) del borne propio de una carga ('K1', 'A2' → borne A2 de la bobina),
 * o undefined si no hay tal carga. Con el borne suelto, ese nodo queda unido solo a la carga.
 */
export function indiceBorneCarga(ctx: Contexto, dev: string, borne: string): number | undefined {
  const l = ctx.cargas.find((c) => (c.dev === dev || c.id === dev) && c.bornes.includes(borne));
  if (!l) return undefined;
  return l.bornes[0] === borne ? l.va : l.vb;
}

/* ------------------------------------------------------------------ utilidades para la interfaz */

/** «00:02,1»: tiempo de simulación para el registro de eventos (redondeado a décimas). */
export function tiempoTexto(ms: number): string {
  const d = Math.round(Math.max(0, Number.isFinite(ms) ? ms : 0) / 100);
  const min = Math.floor(d / 600);
  const seg = (d % 600) / 10;
  return `${String(min).padStart(2, '0')}:${seg.toFixed(1).padStart(4, '0').replace('.', ',')}`;
}

/** Tipo de dispositivo (declarado o inferido). */
export function tipoDispositivo(n: Netlist, tag: string): DeviceKind | undefined {
  return contexto(n).tipos.get(tag) ?? inferirTipo(n, tag);
}

/** Roles del circuito de potencia resueltos (interruptor, línea, estrella…). */
export function rolesPotencia(n: Netlist): Roles {
  return contexto(n).roles;
}

export type { Carga, Fase, Plantilla, EtapaMotor, ResultadoPotencia, Roles, FaultKind };
