/**
 * CONTRATO del lenguaje de esquemas (DSL) y del motor de simulación (congelado en la fase 0).
 * DSL → (parser) → Programa → (compile) → Netlist → (layout+render) SVG
 *                                          Netlist → (engine) estados → (view) clases CSS
 * Ver docs/escritura/esquemas-dsl.md para la gramática.
 */

export type NodeId = string;

export type DeviceKind =
  | 'fusible' | 'interruptor' | 'guardamotor' | 'rele-termico' | 'pulsador' | 'pulsador-emergencia'
  | 'selector' | 'contactor' | 'rele' | 'temporizador-on' | 'temporizador-off' | 'lampara' | 'bocina'
  | 'rele-supervision' | 'rele-nivel' | 'final-de-carrera' | 'presostato' | 'flotador' | 'sensor'
  | 'motor' | 'transformador';

export interface DeviceDecl {
  tag: string; // 'K1'
  kind: DeviceKind;
  label?: string; // «Marcha», «Paro»
  color?: 'verde' | 'ambar' | 'rojo' | 'blanco' | 'azul';
  /** Retardo en ms para temporizadores. */
  presetMs?: number;
  /** Pulsador/selector con retención (seta de emergencia, selector). */
  latching?: boolean;
}

/** Árbol serie/paralelo de una vía (current path). */
export type PathItem =
  | { t: 'contact'; dev: string; terms: [string, string]; nc: boolean; timed?: 'on' | 'off'; line: number; col: number }
  | { t: 'wire'; label: string } // {3}
  | { t: 'series'; items: PathItem[] }
  | { t: 'parallel'; branches: PathItem[] };

export interface Via {
  n: number; // número de vía (columna), empezando en 1
  body: PathItem; // series
  load: { dev: string; terms: [string, string] } | null;
}

export interface Programa {
  titulo?: string;
  alimentacion?: { texto: string; fusible?: string; transformador?: string };
  devices: Record<string, DeviceDecl>;
  vias: Via[];
  potencia?: { plantilla: 'directo' | 'inversion' | 'estrella-triangulo'; map: Record<string, string> };
  enclavamientos: [string, string][]; // enclavamiento mecánico entre bobinas
}

export interface DslError {
  linea: number;
  columna: number;
  mensaje: string; // en español
}

export interface Netlist {
  rails: { live: NodeId; neutral: NodeId };
  nodes: { id: NodeId; label?: string }[];
  conductors: {
    id: string; // elId: 'K1:13-14', 'F3', '{3}'
    kind: 'contact' | 'fuse' | 'wire' | 'breaker';
    dev?: string;
    nc?: boolean;
    timed?: 'on' | 'off';
    a: NodeId;
    b: NodeId;
  }[];
  loads: { id: string; dev: string; kind: 'coil' | 'timer-coil' | 'lamp' | 'horn'; a: NodeId; b: NodeId; order: number }[];
  devices: Record<string, DeviceDecl>;
  power?: Programa['potencia'];
  interlocks: [string, string][];
}

export interface Inputs {
  pressed: ReadonlySet<string>; // pulsadores mantenidos
  latched: ReadonlySet<string>; // setas/selectores enclavados
  breakersOn: ReadonlySet<string>; // Q1… cerrados
  supplyOn: boolean; // red presente
  lostPhases: ReadonlySet<'L1' | 'L2' | 'L3'>;
  overloadCondition: boolean; // sobrecarga mecánica del motor
}

export type FaultKind =
  | 'contacto-abierto' | 'contacto-soldado' | 'bobina-abierta' | 'cable-abierto' | 'fusible-fundido'
  | 'lampara-fundida' | 'termico-disparado' | 'pulsador-trabado' | 'perdida-de-fase' | 'error-de-cableado';
/** clave = objetivo: 'K1:13-14' | 'K1' | '{3}' | 'F3' | 'L3' */
export type Faults = Readonly<Record<string, FaultKind>>;

export interface SimEvent {
  t: number;
  tipo: 'energiza' | 'desenergiza' | 'dispara' | 'rearma' | 'funde' | 'cortocircuito' | 'oscilacion' | 'aviso';
  dev?: string;
  texto: string; // español, para el registro de eventos
}

export interface SimState {
  t: number; // ms
  coils: Record<string, boolean>;
  timers: Record<string, { since: number | null; done: boolean }>;
  overloads: Record<string, { heat: number; tripped: boolean }>;
  blown: ReadonlySet<string>;
  events: SimEvent[];
}

export type MotorEstado = 'parado' | 'marcha' | 'adelante' | 'atras' | 'estrella' | 'triangulo' | 'dos-fases' | 'cortocircuito';

export interface View {
  liveNodes: ReadonlySet<NodeId>; // conectados a L1 a través de elementos cerrados (modo «potencial»)
  currentNodes: ReadonlySet<NodeId>; // en un camino completo L1→carga→N (modo «corriente»)
  actuated: ReadonlySet<string>; // elId de contactos accionados
  energized: ReadonlySet<string>; // ids de cargas energizadas
  motor: MotorEstado;
  short: boolean;
}
