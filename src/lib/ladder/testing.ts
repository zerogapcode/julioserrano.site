/**
 * Ayudas para construir netlists a mano en las pruebas (independiente del DSL del agente B).
 *
 * Mini sintaxis de una vía (de la barra de mando hasta N):
 *   'F2[95-96] {2} S1[11-12] {3} (S2[13-14] | K1[13-14]) K1'
 *   - `X[ab-cd]` contacto (NA/NC por el último dígito del segundo borne: 2/6 = NC, 4/8 = NA;
 *     temporizado si el dispositivo es un temporizador y el borne termina en 6 u 8);
 *   - `{n}` conductor numerado; si ya existe y abre la vía, la vía arranca en su extremo;
 *   - `( a b | c )` paralelo, anidable; espacio = serie;
 *   - la última etiqueta suelta es la carga (bobina A1-A2, lámpara X1-X2) hasta N;
 *     conductores `{n}` después de la carga = retorno numerado hasta N;
 *   - `@nodo` al inicio arranca la vía en un nodo existente.
 * La alimentación es una serie desde L1 hasta la barra: 'F3' o 'F3 {1} F4[11-14]'
 * (fusible → conductor 'fuse'; interruptor/guardamotor → 'breaker').
 *
 * Nodos: 'L1' (rails.live, antes del fusible de mando), 'N', 'B' (barra) y n1, n2…
 * Los conductores `{n}` dejan su número como `label` en el nodo de salida.
 */
import type { DeviceDecl, DeviceKind, Inputs, Netlist, NodeId, Programa } from './types.ts';
import { ROLES_PLANTILLA, resolverRoles } from './power/comun.ts';
import type { Fase, Plantilla } from './power/comun.ts';
import { entradasIniciales, initialState, nextEventIn, rearmar, settle, step, view } from './engine.ts';
import type { EstadoSim, OpcionesSim, VistaSim } from './engine.ts';
import type { FaultKind, Faults, MotorEstado, SimEvent } from './types.ts';

export type DefDispositivo = DeviceKind | Omit<DeviceDecl, 'tag'>;

export interface DefCircuito {
  dispositivos: Readonly<Record<string, DefDispositivo>>;
  alimentacion?: string;
  vias: readonly string[];
  /**
   * 'directo Q1 K1 F2 M1' | 'inversion Q1 K1 K2 F2 M1' | 'estrella-triangulo Q1 K1 K2 K3 F2 M1'
   * (también con fusibles de potencia: 'directo F1 K1 F2 M1', 'directo Q1 F1 K1 F2 M1').
   */
  potencia?: string;
  enclavamientos?: readonly (readonly [string, string])[];
  /**
   * Forma del mapa de potencia: por rol (defecto: los tags se clasifican por su tipo declarado
   * con `resolverRoles`), con la propia designación como clave, o con claves numéricas.
   */
  mapaPotencia?: 'roles' | 'etiquetas' | 'posicional';
}

type Tok = { t: '(' } | { t: ')' } | { t: '|' } | { t: 'contacto'; dev: string; a: string; b: string } | { t: 'cable'; n: string } | { t: 'tag'; dev: string } | { t: 'nodo'; id: string };
type Item = { t: 'contacto'; dev: string; a: string; b: string } | { t: 'cable'; n: string } | { t: 'tag'; dev: string } | { t: 'par'; ramas: Item[][] };

function tokens(src: string): Tok[] {
  const re = /\s*(?:(\()|(\))|(\|)|\{([^}]+)\}|@([\w:.-]+)|([A-Za-z][\w]*)\[([^\]-]+)-([^\]]+)\]|([A-Za-z][\w]*))/y;
  const r: Tok[] = [];
  let i = 0;
  const s = src.trim();
  while (i < s.length) {
    re.lastIndex = i;
    const m = re.exec(s);
    if (!m) throw new Error(`Sintaxis no válida cerca de «${s.slice(i)}»`);
    i = re.lastIndex;
    if (m[1]) r.push({ t: '(' });
    else if (m[2]) r.push({ t: ')' });
    else if (m[3]) r.push({ t: '|' });
    else if (m[4]) r.push({ t: 'cable', n: m[4] });
    else if (m[5]) r.push({ t: 'nodo', id: m[5] });
    else if (m[6] && m[7] && m[8]) r.push({ t: 'contacto', dev: m[6], a: m[7], b: m[8] });
    else if (m[9]) r.push({ t: 'tag', dev: m[9] });
    while (i < s.length && /\s/.test(s[i] ?? '')) i++;
  }
  return r;
}

function parsear(toks: Tok[]): Item[] {
  let i = 0;
  const serie = (): Item[] => {
    const items: Item[] = [];
    while (i < toks.length) {
      const k = toks[i];
      if (!k || k.t === ')' || k.t === '|') break;
      i++;
      if (k.t === '(') {
        const ramas: Item[][] = [serie()];
        while (toks[i]?.t === '|') {
          i++;
          ramas.push(serie());
        }
        if (toks[i]?.t !== ')') throw new Error('Falta «)»');
        i++;
        items.push({ t: 'par', ramas });
      } else if (k.t === 'nodo') {
        throw new Error('«@nodo» solo se admite al inicio de la vía');
      } else {
        items.push(k);
      }
    }
    return items;
  };
  const r = serie();
  if (i < toks.length) throw new Error('Paréntesis desbalanceados');
  return r;
}

function normalizar(def: DefDispositivo, tag: string): DeviceDecl {
  return typeof def === 'string' ? { tag, kind: def } : { ...def, tag };
}

const TIPO_CARGA: Partial<Record<DeviceKind, 'coil' | 'timer-coil' | 'lamp' | 'horn'>> = {
  'temporizador-on': 'timer-coil',
  'temporizador-off': 'timer-coil',
  lampara: 'lamp',
  bocina: 'horn',
};

/** Construye una Netlist a partir de la mini sintaxis. */
export function circuito(def: DefCircuito): Netlist {
  const devices: Record<string, DeviceDecl> = {};
  for (const [tag, d] of Object.entries(def.dispositivos)) devices[tag] = normalizar(d, tag);
  const nodes: { id: NodeId; label?: string }[] = [];
  const nodeSet = new Set<string>();
  const addNodo = (id: string, label?: string) => {
    if (nodeSet.has(id)) {
      if (label) {
        const x = nodes.find((y) => y.id === id);
        if (x) x.label = label;
      }
      return;
    }
    nodeSet.add(id);
    nodes.push(label ? { id, label } : { id });
  };
  addNodo('L1');
  addNodo('N');
  let k = 0;
  const nuevo = (): string => {
    const id = `n${++k}`;
    addNodo(id);
    return id;
  };
  const conductors: Netlist['conductors'] = [];
  const loads: Netlist['loads'] = [];
  const cables = new Map<string, string>();
  let puentes = 0;

  const emitir = (it: Item, de: string, a: string): void => {
    switch (it.t) {
      case 'contacto': {
        const kind = devices[it.dev]?.kind;
        const ult = it.b.slice(-1);
        const nc = ult === '2' || ult === '6';
        const temporizado = (kind === 'temporizador-on' || kind === 'temporizador-off') && (ult === '6' || ult === '8');
        const id = `${it.dev}:${it.a}-${it.b}`;
        if (conductors.some((c) => c.id === id)) throw new Error(`El contacto ${id} aparece dos veces`);
        conductors.push({
          id,
          kind: 'contact',
          dev: it.dev,
          nc,
          ...(temporizado ? { timed: kind === 'temporizador-off' ? ('off' as const) : ('on' as const) } : {}),
          a: de,
          b: a,
        });
        return;
      }
      case 'cable': {
        const id = `{${it.n}}`;
        conductors.push({ id, kind: 'wire', a: de, b: a });
        addNodo(a, it.n);
        cables.set(it.n, a);
        return;
      }
      case 'tag': {
        const kind = devices[it.dev]?.kind;
        if (kind === 'fusible') conductors.push({ id: it.dev, kind: 'fuse', dev: it.dev, a: de, b: a });
        else if (kind === 'interruptor' || kind === 'guardamotor') conductors.push({ id: it.dev, kind: 'breaker', dev: it.dev, a: de, b: a });
        else throw new Error(`-${it.dev} solo puede ir al final de la vía (es una carga)`);
        return;
      }
      case 'par':
        for (const r of it.ramas) serie(r, de, a);
        return;
    }
  };
  const serie = (items: Item[], de: string, a: string): void => {
    if (items.length === 0) {
      conductors.push({ id: `puente-${++puentes}`, kind: 'wire', a: de, b: a });
      return;
    }
    let cur = de;
    items.forEach((it, i) => {
      const sig = i === items.length - 1 ? a : nuevo();
      emitir(it, cur, sig);
      cur = sig;
    });
  };

  let barra = 'L1';
  if (def.alimentacion) {
    barra = 'B';
    addNodo('B');
    serie(parsear(tokens(def.alimentacion)), 'L1', 'B');
  }

  def.vias.forEach((src, v) => {
    const toks = tokens(src);
    let inicio = barra;
    const t0 = toks[0];
    if (t0?.t === 'nodo') {
      inicio = t0.id;
      addNodo(inicio);
      toks.shift();
    } else if (t0?.t === 'cable' && cables.has(t0.n)) {
      inicio = cables.get(t0.n) ?? barra;
      toks.shift();
    }
    const items = parsear(toks);
    // Conductores numerados tras la carga = retorno hasta N (p. ej. 'S2[13-14] K1 {7}').
    const retorno: Item[] = [];
    while (items.length && items[items.length - 1]?.t === 'cable') retorno.unshift(items.pop() as Item);
    const ultimo = items[items.length - 1];
    if (!ultimo || ultimo.t !== 'tag') throw new Error(`La vía ${v + 1} debe terminar en una carga`);
    items.pop();
    const kind = devices[ultimo.dev]?.kind;
    const fin = items.length ? nuevo() : inicio;
    if (items.length) serie(items, inicio, fin);
    if (loads.some((l) => l.id === ultimo.dev)) throw new Error(`La carga -${ultimo.dev} aparece dos veces`);
    const abajo = retorno.length ? nuevo() : 'N';
    if (retorno.length) serie(retorno, abajo, 'N');
    loads.push({ id: ultimo.dev, dev: ultimo.dev, kind: (kind && TIPO_CARGA[kind]) ?? 'coil', a: fin, b: abajo, order: v + 1 });
  });

  let power: Programa['potencia'];
  if (def.potencia) {
    const [plantilla, ...tags] = def.potencia.trim().split(/\s+/);
    const p = plantilla as Plantilla;
    if (!ROLES_PLANTILLA[p]) throw new Error(`Plantilla de potencia desconocida: ${plantilla}`);
    const posicional: Record<string, string> = Object.fromEntries(tags.map((tag, i) => [String(i), tag]));
    let map: Record<string, string>;
    if (def.mapaPotencia === 'etiquetas') map = Object.fromEntries(tags.map((tag) => [tag, tag]));
    else if (def.mapaPotencia === 'posicional') map = posicional;
    else {
      map = {};
      for (const [rol, tag] of Object.entries(resolverRoles({ plantilla: p, map: posicional }, devices))) if (tag) map[rol] = tag;
    }
    power = { plantilla: p, map };
  }
  return {
    rails: { live: 'L1', neutral: 'N' },
    nodes,
    conductors,
    loads,
    devices,
    ...(power ? { power } : {}),
    interlocks: (def.enclavamientos ?? []).map(([a, b]) => [a, b] as [string, string]),
  };
}

/** Netlist totalmente manual (nodos implícitos a partir de conductores y cargas). */
export function netlistManual(p: {
  dispositivos: Readonly<Record<string, DefDispositivo>>;
  conductores: Netlist['conductors'];
  cargas: Netlist['loads'];
  potencia?: Programa['potencia'];
  enclavamientos?: [string, string][];
  rails?: Netlist['rails'];
}): Netlist {
  const devices: Record<string, DeviceDecl> = {};
  for (const [tag, d] of Object.entries(p.dispositivos)) devices[tag] = normalizar(d, tag);
  const rails = p.rails ?? { live: 'L1', neutral: 'N' };
  const ids = new Set<string>([rails.live, rails.neutral]);
  for (const c of p.conductores) ids.add(c.a).add(c.b);
  for (const l of p.cargas) ids.add(l.a).add(l.b);
  return {
    rails,
    nodes: [...ids].map((id) => ({ id })),
    conductors: p.conductores,
    loads: p.cargas,
    devices,
    ...(p.potencia ? { power: p.potencia } : {}),
    interlocks: p.enclavamientos ?? [],
  };
}

export interface EntradasParciales {
  pressed?: readonly string[];
  latched?: readonly string[];
  breakersOn?: readonly string[];
  supplyOn?: boolean;
  lostPhases?: readonly Fase[];
  overloadCondition?: boolean;
}

/** Inputs a partir de listas. Sin `breakersOn`, cierra todos los interruptores de `n` (si se pasa). */
export function entradas(p: EntradasParciales = {}, n?: Netlist): Inputs {
  const base = n ? entradasIniciales(n) : undefined;
  return {
    pressed: new Set(p.pressed ?? []),
    latched: new Set(p.latched ?? []),
    breakersOn: new Set(p.breakersOn ?? (base ? [...base.breakersOn] : [])),
    supplyOn: p.supplyOn ?? true,
    lostPhases: new Set(p.lostPhases ?? []),
    overloadCondition: p.overloadCondition ?? false,
  };
}

/* ------------------------------------------------------------------ circuitos de referencia */

export interface OpcionesDirecto {
  /** Seta de emergencia -S0 (11-12, con retención). */
  seta?: boolean;
  /** Relé de supervisión -F4 (11-14 tras -F3: cerrado con la red sana) y lámpara -H3 «Falla de red» por su 11-12. */
  supervision?: boolean;
  /** Mando de 2 hilos con selector -S5 (13-14, con retención) en lugar de -S1/-S2. */
  dosHilos?: boolean;
}

/** SIM-01: arranque directo (3 hilos por defecto). */
export function arranqueDirecto(op: OpcionesDirecto = {}): Netlist {
  const dispositivos: Record<string, DefDispositivo> = {
    F3: 'fusible',
    F2: 'rele-termico',
    S1: { kind: 'pulsador', label: 'Paro' },
    S2: { kind: 'pulsador', label: 'Marcha' },
    K1: 'contactor',
    H1: { kind: 'lampara', color: 'verde', label: 'Marcha' },
    H2: { kind: 'lampara', color: 'ambar', label: 'Falla' },
  };
  if (op.seta) dispositivos.S0 = { kind: 'pulsador-emergencia', label: 'Emergencia', latching: true };
  if (op.supervision) {
    dispositivos.F4 = { kind: 'rele-supervision', presetMs: 5000 };
    dispositivos.H3 = { kind: 'lampara', color: 'ambar', label: 'Falla de red' };
  }
  if (op.dosHilos) dispositivos.S5 = { kind: 'selector', label: 'Marcha (2 hilos)', latching: true };
  const s0 = op.seta ? ' S0[11-12]' : '';
  const mando = op.dosHilos ? `S5[13-14] {4}` : `S1[11-12] {3} (S2[13-14] | K1[13-14]) {4}`;
  const vias = [`F2[95-96] {2}${s0} ${mando} K1`, 'K1[43-44] H1', 'F2[97-98] H2'];
  if (op.supervision) vias.push('{1} F4[11-12] H3');
  return circuito({
    dispositivos,
    alimentacion: op.supervision ? 'F3 {1} F4[11-14]' : 'F3',
    vias,
    potencia: 'directo Q1 K1 F2 M1',
  });
}

export interface OpcionesInversion {
  electrico?: boolean;
  mecanico?: boolean;
  pulsadores?: boolean;
}

/** SIM-03: inversión de giro con enclavamientos configurables. */
export function inversionDeGiro(op: OpcionesInversion = {}): Netlist {
  const electrico = op.electrico ?? true;
  const mecanico = op.mecanico ?? true;
  const pulsadores = op.pulsadores ?? false;
  return circuito({
    dispositivos: {
      F3: 'fusible',
      F2: 'rele-termico',
      S1: { kind: 'pulsador', label: 'Paro' },
      S2: { kind: 'pulsador', label: 'Adelante' },
      S3: { kind: 'pulsador', label: 'Atrás' },
      K1: 'contactor',
      K2: 'contactor',
      H1: { kind: 'lampara', color: 'verde', label: 'Adelante' },
      H3: { kind: 'lampara', color: 'blanco', label: 'Atrás' },
      H2: { kind: 'lampara', color: 'ambar', label: 'Falla' },
    },
    alimentacion: 'F3',
    vias: [
      `F2[95-96] {2} S1[11-12] {3} (S2[13-14] | K1[13-14])${pulsadores ? ' S3[21-22]' : ''}${electrico ? ' K2[21-22]' : ''} K1`,
      `{3} (S3[13-14] | K2[13-14])${pulsadores ? ' S2[21-22]' : ''}${electrico ? ' K1[21-22]' : ''} K2`,
      'K1[43-44] H1',
      'K2[43-44] H3',
      'F2[97-98] H2',
    ],
    potencia: 'inversion Q1 K1 K2 F2 M1',
    enclavamientos: mecanico ? [['K1', 'K2']] : [],
  });
}

/** SIM-04: estrella–triángulo (K1 línea, K2 estrella, K3 triángulo, K4 temporizador). */
export function arranqueEstrellaTriangulo(op: { presetMs?: number; enclavamientoElectrico?: boolean } = {}): Netlist {
  const e = op.enclavamientoElectrico ?? true;
  return circuito({
    dispositivos: {
      F3: 'fusible',
      F2: 'rele-termico',
      S1: { kind: 'pulsador', label: 'Paro' },
      S2: { kind: 'pulsador', label: 'Marcha' },
      K1: { kind: 'contactor', label: 'Línea' },
      K2: { kind: 'contactor', label: 'Estrella' },
      K3: { kind: 'contactor', label: 'Triángulo' },
      K4: { kind: 'temporizador-on', presetMs: op.presetMs ?? 6000 },
      H1: { kind: 'lampara', color: 'verde', label: 'Marcha' },
      H2: { kind: 'lampara', color: 'ambar', label: 'Falla' },
      H3: { kind: 'lampara', color: 'blanco', label: 'Estrella' },
    },
    alimentacion: 'F3',
    vias: [
      'F2[95-96] {2} S1[11-12] {3} (S2[13-14] | K1[13-14]) {4} K4',
      `{4} K4[15-16]${e ? ' K3[21-22]' : ''} K2`,
      '{4} (K2[13-14] | K1[43-44]) K1',
      `{4} K4[15-18]${e ? ' K2[21-22]' : ''} K3`,
      'K2[43-44] H3',
      'K3[43-44] H1',
      'F2[97-98] H2',
    ],
    potencia: 'estrella-triangulo Q1 K1 K2 K3 F2 M1',
  });
}

/* ------------------------------------------------------------------ banco de pruebas */

export interface Banco {
  readonly n: Netlist;
  s: EstadoSim;
  inputs: Inputs;
  faults: Faults;
  pulsar(dev: string): Banco;
  soltar(dev: string): Banco;
  enclavar(dev: string, on?: boolean): Banco;
  abrir(dev: string): Banco;
  cerrar(dev: string): Banco;
  red(on: boolean): Banco;
  perder(f: Fase): Banco;
  restaurar(f: Fase): Banco;
  sobrecarga(on: boolean): Banco;
  falla(objetivo: string, tipo: FaultKind): Banco;
  reparar(objetivo?: string): Banco;
  rearmar(dev: string): Banco;
  esperar(ms: number): Banco;
  bobina(dev: string): boolean;
  vista(): VistaSim;
  motor(): MotorEstado;
  encendida(dev: string): boolean;
  proximo(): number | null;
  /** Eventos emitidos desde la última llamada a `eventos()` (o desde el inicio). */
  eventos(): SimEvent[];
}

/** Arnés mutable para pruebas: cada acción vuelve a asentar el circuito. */
export function banco(n: Netlist, faults: Faults = {}, op: OpcionesSim = {}): Banco {
  let leidos = 0;
  const b: Banco = {
    n,
    s: initialState(n),
    inputs: entradasIniciales(n),
    faults,
    pulsar: (d) => mover({ pressed: con(b.inputs.pressed, d, true) }),
    soltar: (d) => mover({ pressed: con(b.inputs.pressed, d, false) }),
    enclavar: (d, on = true) => mover({ latched: con(b.inputs.latched, d, on) }),
    abrir: (d) => mover({ breakersOn: con(b.inputs.breakersOn, d, false) }),
    cerrar: (d) => mover({ breakersOn: con(b.inputs.breakersOn, d, true) }),
    red: (on) => mover({ supplyOn: on }),
    perder: (f) => mover({ lostPhases: con(b.inputs.lostPhases, f, true) }),
    restaurar: (f) => mover({ lostPhases: con(b.inputs.lostPhases, f, false) }),
    sobrecarga: (on) => mover({ overloadCondition: on }),
    falla: (o, t) => {
      b.faults = { ...b.faults, [o]: t };
      return mover({});
    },
    reparar: (o) => {
      const r: Record<string, FaultKind> = { ...b.faults };
      if (o === undefined) for (const k of Object.keys(r)) delete r[k];
      else delete r[o];
      b.faults = r;
      return mover({});
    },
    rearmar: (d) => {
      b.s = settle(n, rearmar(n, b.s, d, b.faults), b.inputs, b.faults, op);
      return b;
    },
    esperar: (ms) => {
      b.s = step(n, b.s, b.inputs, b.faults, ms, op);
      return b;
    },
    bobina: (d) => b.s.coils[d] === true,
    vista: () => view(n, b.s, b.inputs, b.faults, op),
    motor: () => view(n, b.s, b.inputs, b.faults, op).motor,
    encendida: (d) => view(n, b.s, b.inputs, b.faults, op).energized.has(d),
    proximo: () => nextEventIn(n, b.s, b.inputs, b.faults, op),
    eventos: () => {
      const r = b.s.events.slice(leidos);
      leidos = b.s.events.length;
      return r;
    },
  };
  function mover(cambio: Partial<Inputs>): Banco {
    b.inputs = { ...b.inputs, ...cambio };
    b.s = settle(n, b.s, b.inputs, b.faults, op);
    return b;
  }
  b.s = settle(n, b.s, b.inputs, b.faults, op);
  return b;
}

function con<T>(s: ReadonlySet<T>, x: T, on: boolean): Set<T> {
  const r = new Set(s);
  if (on) r.add(x);
  else r.delete(x);
  return r;
}
