/**
 * Puntos de prueba del multímetro y opciones del formulario de diagnóstico del banco.
 */
import type { FaultKind, Netlist } from '../../ladder/types.ts';
import { rolesPotencia, tipoDispositivo } from '../../ladder/engine.ts';
import { bornesCarga, bornesConductor, objetivosDeFalla } from '../../ladder/faults.ts';
import { puntosDePrueba, resolverPunto } from '../../ladder/probe.ts';
import type { OpcionDx, PuntoBanco } from './tipos.ts';

const FASES = ['L1', 'L2', 'L3'] as const;
const SALIDA_Q = ['2', '4', '6'] as const;
const BORNES_MOTOR = ['U1', 'V1', 'W1'] as const;

/** Designación del interruptor del circuito de potencia (o null). */
export function interruptorDe(n: Netlist): string | null {
  return n.power ? (rolesPotencia(n).interruptor ?? 'Q1') : null;
}

/** Puntos del mando (bornes, conductores numerados, barras) y, si hay potencia, la red, la salida de -Q1 y el motor. */
export function puntosBanco(n: Netlist): PuntoBanco[] {
  const r: PuntoBanco[] = puntosDePrueba(n).map((p) => ({
    id: p.id,
    etiqueta: p.id === 'L1' ? 'L1, antes de -F3' : p.id === 'N' ? 'Neutro N' : p.etiqueta,
    ambito: 'mando' as const,
  }));
  if (n.power) {
    const q = interruptorDe(n) ?? 'Q1';
    const m = rolesPotencia(n).motor ?? 'M1';
    FASES.forEach((f) => r.push({ id: `pot:${f}`, etiqueta: `Red ${f}, antes de -${q}`, ambito: 'potencia' }));
    FASES.forEach((f, i) => r.push({ id: `pot:${f}:${q}`, etiqueta: `-${q}, borne ${SALIDA_Q[i]} (${f})`, ambito: 'potencia' }));
    BORNES_MOTOR.forEach((b) => r.push({ id: `pot:${b}`, etiqueta: `-${m}, borne ${b}`, ambito: 'potencia' }));
  }
  return r;
}

/** Etiqueta corta de un punto: «-F2:96», «{3}», «N», «-Q1:2 (L1)». */
export function nombreCorto(p: string): string {
  const pot = /^pot:(L[123])(?::(.+))?$/.exec(p);
  if (pot) return pot[2] ? `-${pot[2]}:${SALIDA_Q[FASES.indexOf(pot[1] as 'L1')]} (${pot[1]})` : `red ${pot[1]}`;
  const mot = /^pot:([UVW]1)$/.exec(p);
  if (mot) return `-M1:${mot[1]}`;
  if (/^[A-Za-z]+\d+:/.test(p)) return `-${p}`;
  return p;
}

/**
 * Clave eléctrica de un punto para comparar mediciones: el nodo de la netlist, salvo los bornes
 * propios de las cargas ('K1:A2'), que con un borne suelto no son el conductor, y los de potencia.
 */
export function claveNodo(n: Netlist, p: string): string {
  if (p.startsWith('pot:')) return p;
  if (/^[A-Za-z]+\d+:[AX][12]$/.test(p) && n.loads.some((l) => l.dev === p.split(':')[0])) return p;
  return resolverPunto(n, p) ?? p;
}

/** Clave de un par de puntos sin importar el orden de las puntas. */
export function clavePar(n: Netlist, a: string, b: string): string {
  return [claveNodo(n, a), claveNodo(n, b)].sort().join('|');
}

const NOMBRE_GRUPO_FASES = 'Red de alimentación';

/**
 * Opciones del formulario «Tu diagnóstico», agrupadas por aparato: cada contacto, cada borne
 * (cable suelto), cada conductor numerado, las cargas, los aparatos completos, los contactos
 * principales y los polos del contactor, y las fases. Así no se delata qué bornes tienen falla.
 */
export function opcionesDx(n: Netlist): OpcionDx[] {
  const r: OpcionDx[] = [];
  const vistos = new Set<string>();
  const add = (o: OpcionDx) => {
    if (vistos.has(o.valor)) return;
    vistos.add(o.valor);
    r.push(o);
  };
  const objetivos = new Map(objetivosDeFalla(n).map((o) => [o.objetivo, o]));
  const tiposDe = (obj: string, def: readonly FaultKind[]): FaultKind[] => [...(objetivos.get(obj)?.tipos ?? def)];
  const grupoDe = (dev: string) => {
    const k = tipoDispositivo(n, dev);
    const rot = n.devices[dev]?.label;
    return `-${dev}${rot ? ` «${rot}»` : k === 'rele-termico' ? ' (relé térmico)' : k === 'fusible' ? ' (fusible)' : k === 'contactor' ? ' (contactor)' : ''}`;
  };
  const borne = (dev: string, b: string) =>
    add({ valor: `${dev}:${b}`, objetivo: `${dev}:${b}`, etiqueta: `-${dev}, borne ${b} (suelto)`, grupo: grupoDe(dev), tipos: ['cable-abierto'] });

  for (const c of n.conductors) {
    const dev = c.dev ?? (c.kind === 'contact' ? (c.id.split(':')[0] ?? c.id) : c.id);
    const b = bornesConductor(c);
    if (c.kind === 'wire') {
      add({ valor: c.id, objetivo: c.id, etiqueta: `Conductor ${c.id}`, grupo: 'Conductores numerados', tipos: ['cable-abierto'] });
      continue;
    }
    if (c.kind === 'fuse') {
      add({ valor: c.id, objetivo: c.id, etiqueta: `-${c.id} (cartucho)`, grupo: grupoDe(dev), tipos: tiposDe(c.id, ['fusible-fundido']) });
    } else if (c.kind === 'contact' && b) {
      add({ valor: c.id, objetivo: c.id, etiqueta: `-${dev}, contacto ${b[0]}-${b[1]}`, grupo: grupoDe(dev), tipos: tiposDe(c.id, ['contacto-abierto']) });
    }
    if (b) {
      borne(dev, b[0]);
      borne(dev, b[1]);
    }
  }
  for (const l of n.loads) {
    const luz = l.kind === 'lamp' || l.kind === 'horn';
    add({
      valor: `${l.id}|carga`,
      objetivo: l.id,
      etiqueta: luz ? `-${l.dev}, lámpara` : `-${l.dev}, bobina A1-A2`,
      grupo: grupoDe(l.dev),
      tipos: luz ? ['lampara-fundida'] : ['bobina-abierta'],
    });
    for (const b of bornesCarga(l.kind)) borne(l.dev, b);
  }
  for (const o of objetivos.values()) {
    if (vistos.has(o.objetivo) || n.loads.some((l) => l.id === o.objetivo)) continue;
    if (/^L[123]$/.test(o.objetivo)) continue;
    const polo = /^([^:]+):(\d-\d)$/.exec(o.objetivo);
    if (polo && polo[1] && polo[2]) {
      add({ valor: o.objetivo, objetivo: o.objetivo, etiqueta: `-${polo[1]}, polo principal ${polo[2]}`, grupo: grupoDe(polo[1]), tipos: [...o.tipos] });
      continue;
    }
    const k = tipoDispositivo(n, o.objetivo);
    const etiqueta =
      k === 'contactor' ? `-${o.objetivo}, contactos principales` : k === 'rele-termico' || k === 'guardamotor' ? `-${o.objetivo}, relé completo` : `-${o.objetivo}, pulsador completo`;
    add({ valor: o.objetivo, objetivo: o.objetivo, etiqueta, grupo: grupoDe(o.objetivo), tipos: [...o.tipos].filter((t) => t !== 'bobina-abierta') });
  }
  // Bobina del contactor de potencia: 'K1' admite bobina abierta y contactos principales; se separan en dos opciones.
  for (const l of n.loads) {
    const o = objetivos.get(l.id);
    const principales = (o?.tipos ?? []).filter((t) => t !== 'bobina-abierta');
    if (principales.length && !vistos.has(`${l.id}|principales`)) {
      add({ valor: `${l.id}|principales`, objetivo: l.id, etiqueta: `-${l.dev}, contactos principales`, grupo: grupoDe(l.dev), tipos: principales });
    }
  }
  for (const f of FASES) add({ valor: f, objetivo: f, etiqueta: `Fase ${f}`, grupo: NOMBRE_GRUPO_FASES, tipos: ['perdida-de-fase'] });
  return r;
}
