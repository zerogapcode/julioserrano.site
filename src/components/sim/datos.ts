/**
 * Datos del simulador interactivo compartidos entre el build (SimPanel.astro) y el navegador
 * (sim-element.ts). Puro y sin APIs del navegador: se puede importar desde Node.
 *
 *   controlesDe(netlist)      → controles generados a partir de los dispositivos del esquema
 *   puntosMultimetro(...)     → puntos de prueba del mando y de la potencia para el multímetro
 *   objetivosDiagnostico(...) → elementos y modos de falla que se ofrecen al diagnosticar
 */
import type { DeviceKind, FaultKind, Netlist } from '../../lib/ladder/types.ts';
import { entradasIniciales, rolesPotencia, tipoDispositivo } from '../../lib/ladder/engine.ts';
import { objetivosDeFalla, describirFalla } from '../../lib/ladder/faults.ts';
import { puntosDePrueba } from '../../lib/ladder/probe.ts';

export type ModoSim = 'libre' | 'guiado' | 'diagnostico';
export type NivelFalla = 'basico' | 'intermedio' | 'avanzado';

export type TipoControl = 'pulsador' | 'enclavable' | 'interruptor' | 'termico' | 'fusible';

export interface ControlDef {
  tipo: TipoControl;
  /** Designación sin guion: 'S2', 'Q1', 'F2'. */
  dev: string;
  /** Rótulo del aparato («Marcha», «Paro»…) o un nombre genérico («Selector»). */
  rotulo: string;
  /** Tipo del dispositivo (declarado o inferido). */
  kind: DeviceKind | 'desconocido';
  /** Para el color del botón: marcha (verde/ámbar), paro (rojo), emergencia (seta). */
  rol: 'marcha' | 'paro' | 'emergencia' | 'otro';
}

export interface PuntoMultimetro {
  id: string;
  etiqueta: string;
  /** 'mando' (nodo de la netlist) o 'potencia' (bornes del circuito de potencia, solo voltímetro). */
  ambito: 'mando' | 'potencia';
}

export interface ObjetivoDiagnostico {
  objetivo: string;
  etiqueta: string;
  tipos: readonly FaultKind[];
}

/** Circuito de entrada de <SimPanel> (la primera variante es la principal). */
export interface VarianteEntrada {
  id: string;
  titulo: string;
  /** Circuito en el DSL ```esquema```. */
  circuito: string;
}

/** Falla del catálogo tal como la recibe <SimPanel>. */
export interface FallaEntrada {
  id: string;
  nivel: NivelFalla;
  tipo: FaultKind;
  objetivo: string;
  sintoma: string;
  explicacion: string;
  medicionClave?: string | undefined;
  /** Circuito realmente cableado (DSL) para errores de diseño que la superposición no expresa (p. ej. D11). */
  cableado?: string | undefined;
}

/** Variante del circuito tal como viaja al navegador (JSON). */
export interface VarianteCliente {
  id: string;
  titulo: string;
  netlist: Netlist;
  puntos: PuntoMultimetro[];
  objetivos: ObjetivoDiagnostico[];
  /** Hay circuito de potencia (vista de potencia y motor). */
  potencia: boolean;
  /** Designación del motor ('M1') y del interruptor principal ('Q1'), si los hay. */
  motor: string | null;
  interruptor: string | null;
  /** Tipos de todos los dispositivos (declarados o inferidos) para la tabla de estados. */
  tipos: Record<string, DeviceKind>;
}

export interface FallaCliente {
  id: string;
  nivel: NivelFalla;
  tipo: FaultKind;
  objetivo: string;
  sintoma: string;
  explicacion: string;
  medicionClave?: string;
  /** Circuito realmente cableado (errores de diseño que la superposición de fallas no expresa). */
  cableado?: number;
}

export interface PasoCliente {
  accion: string;
  espera: Record<string, boolean | string | number>;
  texto?: string;
}

export interface EscenarioCliente {
  id: string;
  titulo: string;
  pasos: PasoCliente[];
}

export interface ConfigSim {
  id: string;
  codigo: string;
  titulo: string;
  compacto: boolean;
  modos: ModoSim[];
  variantes: VarianteCliente[];
  /** Circuitos ocultos para fallas de cableado (índice = FallaCliente.cableado). */
  cableados: VarianteCliente[];
  fallas: FallaCliente[];
  escenarios: EscenarioCliente[];
  estadoInicial: string[];
}

/* ------------------------------------------------------------------ controles */

const MOMENTANEOS = new Set<DeviceKind>(['pulsador', 'final-de-carrera', 'sensor']);
const ENCLAVABLES = new Set<DeviceKind>(['pulsador-emergencia', 'selector', 'flotador', 'presostato', 'rele-nivel']);

const GENERICO: Partial<Record<DeviceKind, string>> = {
  pulsador: 'Pulsador',
  'pulsador-emergencia': 'Emergencia',
  selector: 'Selector',
  flotador: 'Flotador',
  presostato: 'Presostato',
  'rele-nivel': 'Relé de nivel',
  'final-de-carrera': 'Final de carrera',
  sensor: 'Sensor',
  interruptor: 'Interruptor',
  guardamotor: 'Guardamotor',
  'rele-termico': 'Relé térmico',
  fusible: 'Fusible',
};

function rolDe(kind: DeviceKind | undefined, rotulo: string): ControlDef['rol'] {
  if (kind === 'pulsador-emergencia') return 'emergencia';
  if (/\bparo\b|\bstop\b|\bparada\b/i.test(rotulo)) return 'paro';
  if (/marcha|arranque|adelante|atr[aá]s|subir|bajar/i.test(rotulo)) return 'marcha';
  return 'otro';
}

/** Orden de aparición de cada designación en la netlist (vías de izquierda a derecha). */
function ordenDeAparicion(n: Netlist): Map<string, number> {
  const orden = new Map<string, number>();
  const ver = (tag: string | undefined) => {
    if (tag && !orden.has(tag)) orden.set(tag, orden.size);
  };
  for (const c of n.conductors) ver(c.dev ?? (c.kind === 'contact' ? c.id.split(':')[0] : c.id));
  for (const l of n.loads) ver(l.dev);
  for (const t of Object.keys(n.devices)) ver(t);
  return orden;
}

/**
 * Controles del panel a partir de los dispositivos del esquema:
 *  - pulsadores, finales de carrera y sensores sin retención → botón momentáneo;
 *  - setas, selectores, flotadores, presostatos y relés de nivel (o con `retencion`) → conmutador;
 *  - interruptores (-Q1 de la potencia incluido) → abrir/cerrar; térmicos → rearmar; fusibles → reponer.
 */
export function controlesDe(n: Netlist): ControlDef[] {
  const orden = ordenDeAparicion(n);
  const tags = new Set<string>([...Object.keys(n.devices)]);
  for (const c of n.conductors) if (c.dev) tags.add(c.dev);
  for (const t of entradasIniciales(n).breakersOn) tags.add(t);
  const roles = rolesPotencia(n);
  if (roles.termico) tags.add(roles.termico);
  const r: ControlDef[] = [];
  for (const dev of tags) {
    const decl = n.devices[dev];
    const kind = tipoDispositivo(n, dev);
    const rotulo = decl?.label ?? (kind ? (GENERICO[kind] ?? dev) : dev);
    const base = { dev, rotulo, kind: kind ?? ('desconocido' as const), rol: rolDe(kind, rotulo) };
    const enPotencia = Object.values(n.power?.map ?? {}).includes(dev);
    if (kind === 'interruptor' || kind === 'guardamotor' || entradasIniciales(n).breakersOn.has(dev)) {
      r.push({ ...base, tipo: 'interruptor' });
      if (kind === 'guardamotor') r.push({ ...base, tipo: 'termico' });
    } else if (kind === 'rele-termico') r.push({ ...base, tipo: 'termico' });
    else if (kind === 'fusible') r.push({ ...base, tipo: 'fusible' });
    else if (kind && (ENCLAVABLES.has(kind) || MOMENTANEOS.has(kind))) {
      r.push({ ...base, tipo: (decl?.latching ?? ENCLAVABLES.has(kind)) ? 'enclavable' : 'pulsador' });
    } else if (!kind && /^S/i.test(dev) && !enPotencia) r.push({ ...base, tipo: 'pulsador' });
  }
  const peso: Record<TipoControl, number> = { pulsador: 0, enclavable: 1, interruptor: 2, termico: 3, fusible: 4 };
  return r.sort((a, b) => peso[a.tipo] - peso[b.tipo] || (orden.get(a.dev) ?? 99) - (orden.get(b.dev) ?? 99));
}

/** Nombre accesible de un control: «Marcha (-S2)», «Interruptor (-Q1)». */
export function nombreControl(c: Pick<ControlDef, 'dev' | 'rotulo'>): string {
  return c.rotulo === c.dev ? `-${c.dev}` : `${c.rotulo} (-${c.dev})`;
}

/* ------------------------------------------------------------------ multímetro */

const FASES = ['L1', 'L2', 'L3'] as const;
const BORNES_MOTOR = ['U1', 'V1', 'W1'] as const;
const SALIDA_Q = ['2', '4', '6'] as const;

/** Puntos de prueba: los del mando (bornes, conductores, barras) y, si hay potencia, los de -Q1 y del motor. */
export function puntosMultimetro(n: Netlist): PuntoMultimetro[] {
  const r: PuntoMultimetro[] = puntosDePrueba(n).map((p) => ({ id: p.id, etiqueta: p.id === 'L1' ? 'L1 (barra del mando, antes de -F3)' : p.etiqueta, ambito: 'mando' as const }));
  if (n.power) {
    const roles = rolesPotencia(n);
    const q = roles.interruptor ?? 'Q1';
    const m = roles.motor ?? 'M1';
    FASES.forEach((f) => r.push({ id: `pot:${f}`, etiqueta: `Red ${f} (antes de -${q})`, ambito: 'potencia' }));
    FASES.forEach((f, i) => r.push({ id: `pot:${f}:${q}`, etiqueta: `-${q}, borne ${SALIDA_Q[i]} (${f})`, ambito: 'potencia' }));
    BORNES_MOTOR.forEach((b) => r.push({ id: `pot:${b}`, etiqueta: `-${m}, borne ${b}`, ambito: 'potencia' }));
  }
  return r;
}

/* ------------------------------------------------------------------ diagnóstico */

function etiquetaObjetivo(objetivo: string): string {
  const m = /^([^:{}]+):([A-Za-z]*\d+)$/.exec(objetivo);
  if (m && m[1] && m[2]) return `-${m[1]}, borne ${m[2]}`;
  return describirFalla(objetivo, 'cable-abierto').replace(/: .*$/, '');
}

/** Elementos y modos que se ofrecen al diagnosticar: todos los objetivos del esquema más los del catálogo. */
export function objetivosDiagnostico(n: Netlist, catalogo: readonly { objetivo: string; tipo: FaultKind }[] = []): ObjetivoDiagnostico[] {
  const r: ObjetivoDiagnostico[] = objetivosDeFalla(n).map((o) => ({ objetivo: o.objetivo, etiqueta: o.etiqueta, tipos: [...o.tipos] }));
  for (const f of catalogo) {
    const o = r.find((x) => x.objetivo === f.objetivo);
    if (!o) r.push({ objetivo: f.objetivo, etiqueta: etiquetaObjetivo(f.objetivo), tipos: [f.tipo] });
    else if (!o.tipos.includes(f.tipo)) o.tipos = [...o.tipos, f.tipo];
  }
  return r;
}

/** Tipos de dispositivo (declarados o inferidos) de todas las designaciones de la netlist. */
export function tiposDe(n: Netlist): Record<string, DeviceKind> {
  const r: Record<string, DeviceKind> = {};
  const tags = new Set<string>(Object.keys(n.devices));
  for (const c of n.conductors) if (c.dev) tags.add(c.dev);
  for (const l of n.loads) tags.add(l.dev);
  for (const t of Object.values(n.power?.map ?? {})) tags.add(t);
  for (const t of tags) {
    const k = tipoDispositivo(n, t);
    if (k) r[t] = k;
  }
  return r;
}

/** Variante lista para el navegador. */
export function varianteCliente(id: string, titulo: string, n: Netlist, catalogo: readonly { objetivo: string; tipo: FaultKind }[] = []): VarianteCliente {
  const roles = rolesPotencia(n);
  return {
    id,
    titulo,
    netlist: n,
    puntos: puntosMultimetro(n),
    objetivos: objetivosDiagnostico(n, catalogo),
    potencia: !!n.power,
    motor: n.power ? (roles.motor ?? 'M1') : null,
    interruptor: roles.interruptor ?? null,
    tipos: tiposDe(n),
  };
}

/* ------------------------------------------------------------------ textos */

/** 0,5 → «0,5»; coma decimal. */
export function coma(x: number, decimales = 1): string {
  return x.toFixed(decimales).replace('.', ',');
}

export const NOMBRE_NIVEL: Readonly<Record<NivelFalla, string>> = { basico: 'Básico', intermedio: 'Intermedio', avanzado: 'Avanzado' };

/** Texto de una acción de escenario para la lista de pasos del modo guiado. */
export function textoAccion(accion: string): string {
  const a = accion.trim();
  const tag = (x: string) => `-${x.replace(/^-/, '').toUpperCase()}`;
  let m: RegExpExecArray | null;
  if ((m = /^(?:pulsar y soltar|tocar|pulso)\s+(\S+)$/i.exec(a))) return `Pulsa y suelta ${tag(m[1] ?? '')}.`;
  if ((m = /^(?:pulsar|presionar|mantener)\s+(\S+)$/i.exec(a))) return `Pulsa y mantén ${tag(m[1] ?? '')}.`;
  if ((m = /^soltar\s+(\S+)$/i.exec(a))) return `Suelta ${tag(m[1] ?? '')}.`;
  if ((m = /^esperar\s+(.+)$/i.exec(a))) return `Espera ${m[1]}.`;
  if ((m = /^(?:rearmar|reponer)\s+(\S+)$/i.exec(a))) return `Rearma ${tag(m[1] ?? '')}.`;
  if ((m = /^abrir\s+(\S+)$/i.exec(a))) return `Abre ${tag(m[1] ?? '')}.`;
  if ((m = /^cerrar\s+(\S+)$/i.exec(a))) return `Cierra ${tag(m[1] ?? '')}.`;
  if (/^(?:corte|corte de red|corte de energ[ií]a|apag[oó]n)$/i.test(a)) return 'Provoca un corte de red.';
  if (/^retorno/i.test(a)) return 'Haz que vuelva la red.';
  if ((m = /^perder\s+(L[123])$/i.exec(a))) return `Provoca la pérdida de ${m[1]?.toUpperCase()}.`;
  if ((m = /^(?:restaurar|recuperar)\s+(L[123])$/i.exec(a))) return `Restablece ${m[1]?.toUpperCase()}.`;
  if (/^sobrecarga$/i.test(a)) return 'Aplica la sobrecarga mecánica.';
  if (/^fin-sobrecarga$/i.test(a)) return 'Quita la sobrecarga.';
  if ((m = /^selector\s+(\S+)\s+(on|off)$/i.exec(a))) return `Gira ${tag(m[1] ?? '')} a ${m[2]?.toLowerCase() === 'on' ? 'I' : '0'}.`;
  if ((m = /^enclavar\s+(\S+)$/i.exec(a))) return `Acciona ${tag(m[1] ?? '')} (queda enclavado).`;
  if ((m = /^(?:desenclavar|liberar)\s+(\S+)$/i.exec(a))) return `Libera ${tag(m[1] ?? '')}.`;
  if (/^falla\s+/i.test(a)) return 'El simulador introduce una falla.';
  if (/^(?:reparar|sin fallas)/i.test(a)) return 'El simulador repara la falla.';
  if (/^observar$/i.test(a)) return 'Observa el circuito.';
  return a;
}
