/**
 * Compilador: Programa (salida del parser) → Netlist (contrato en types.ts).
 *
 * Nodos: 'L1' (rails.live, origen del mando), 'N' (rails.neutral) y n1, n2… en orden de creación.
 * Si `alimentacion` tiene fusible, este va de L1 a la barra de mando (n1). Ids de elementos:
 *   contacto 'K1:13-14' · fusible o interruptor en serie 'F3' · conductor '{3}' · carga 'K1'.
 * Un conductor {n} une dos nodos (a arriba, b abajo); el nodo b lleva la etiqueta n. Una vía que
 * empieza con un {n} ya usado arranca en ese nodo b.
 * Determinista: mismo Programa → misma Netlist (mismo orden de nodos y conductores).
 */
import type { DeviceKind, Netlist, NodeId, PathItem, Programa } from './types.ts';
import { bornesCarga, INFO, type TipoCarga } from './dsl/dispositivos.ts';

export type ItemC =
  | {
      t: 'contacto';
      dev: string;
      kind: DeviceKind | undefined;
      terms: [string, string];
      nc: boolean;
      timed?: 'on' | 'off';
      /** Tipo de conductor en la netlist. */
      cond: 'contact' | 'fuse' | 'breaker';
      elId: string;
      a: NodeId;
      b: NodeId;
      line: number;
      col: number;
    }
  | { t: 'hilo'; label: string; elId: string; a: NodeId; b: NodeId }
  | { t: 'serie'; items: ItemC[]; a: NodeId; b: NodeId }
  | { t: 'paralelo'; ramas: Extract<ItemC, { t: 'serie' }>[]; a: NodeId; b: NodeId };

export type SerieC = Extract<ItemC, { t: 'serie' }>;

export interface CargaC {
  id: string;
  dev: string;
  kind: TipoCarga;
  terms: [string, string];
  a: NodeId;
  b: NodeId;
}

export interface ViaC {
  n: number;
  /** Nodo donde arranca la vía (la barra o el extremo de un conductor {n}). */
  inicio: NodeId;
  /** Si arranca en un conductor numerado: su etiqueta («4»). */
  desdeHilo?: string;
  cuerpo: SerieC;
  carga: CargaC | null;
}

export interface Compilado {
  programa: Programa;
  netlist: Netlist;
  /** Nodo de la barra de mando (después del fusible de alimentación, si lo hay). */
  barra: NodeId;
  vias: ViaC[];
  /** Conductor numerado → nodo de su extremo inferior. */
  hilos: ReadonlyMap<string, NodeId>;
}

const TIPO_CARGA: Readonly<Partial<Record<DeviceKind, TipoCarga>>> = (() => {
  const r: Partial<Record<DeviceKind, TipoCarga>> = {};
  for (const [k, v] of Object.entries(INFO) as [DeviceKind, (typeof INFO)[DeviceKind]][]) if (v.carga) r[k] = v.carga;
  return r;
})();

/** Programa → Netlist. */
export function compilar(programa: Programa): Netlist {
  return compilarDetallado(programa).netlist;
}

/** Programa → Netlist + estructura por vía con los nodos de cada elemento (para la disposición). */
export function compilarDetallado(programa: Programa): Compilado {
  const nodes: Netlist['nodes'] = [{ id: 'L1' }, { id: 'N' }];
  const conductors: Netlist['conductors'] = [];
  const loads: Netlist['loads'] = [];
  const hilos = new Map<string, NodeId>();
  let k = 0;
  let puentes = 0;
  const nuevo = (): NodeId => {
    const id = `n${++k}`;
    nodes.push({ id });
    return id;
  };
  const etiquetar = (id: NodeId, label: string) => {
    const n = nodes.find((x) => x.id === id);
    if (n) n.label = label;
  };

  let barra: NodeId = 'L1';
  const fus = programa.alimentacion?.fusible;
  if (fus) {
    barra = nuevo();
    conductors.push({ id: fus, kind: 'fuse', dev: fus, a: 'L1', b: barra });
  }

  const item = (it: PathItem, a: NodeId, b: NodeId): ItemC => {
    switch (it.t) {
      case 'contact': {
        const kind = programa.devices[it.dev]?.kind;
        const enSerie = kind === 'fusible' || (kind === 'interruptor' && it.terms[0] === '1' && it.terms[1] === '2');
        if (enSerie) {
          const cond = kind === 'fusible' ? 'fuse' : 'breaker';
          conductors.push({ id: it.dev, kind: cond, dev: it.dev, a, b });
          return { t: 'contacto', dev: it.dev, kind, terms: it.terms, nc: false, cond, elId: it.dev, a, b, line: it.line, col: it.col };
        }
        const elId = `${it.dev}:${it.terms[0]}-${it.terms[1]}`;
        const c: Netlist['conductors'][number] = { id: elId, kind: 'contact', dev: it.dev, nc: it.nc, a, b };
        if (it.timed) c.timed = it.timed;
        conductors.push(c);
        const r: ItemC = { t: 'contacto', dev: it.dev, kind, terms: it.terms, nc: it.nc, cond: 'contact', elId, a, b, line: it.line, col: it.col };
        if (it.timed) r.timed = it.timed;
        return r;
      }
      case 'wire': {
        const elId = `{${it.label}}`;
        conductors.push({ id: elId, kind: 'wire', a, b });
        etiquetar(b, it.label);
        hilos.set(it.label, b);
        return { t: 'hilo', label: it.label, elId, a, b };
      }
      case 'series':
        return serie(it.items, a, b);
      case 'parallel':
        return { t: 'paralelo', ramas: it.branches.map((r) => serie(r.t === 'series' ? r.items : [r], a, b)), a, b };
    }
  };

  const serie = (items: readonly PathItem[], a: NodeId, b: NodeId): SerieC => {
    if (!items.length) {
      if (a !== b) conductors.push({ id: `puente-${++puentes}`, kind: 'wire', a, b });
      return { t: 'serie', items: [], a, b };
    }
    const out: ItemC[] = [];
    let cur = a;
    items.forEach((it, i) => {
      const sig = i === items.length - 1 ? b : nuevo();
      out.push(item(it, cur, sig));
      cur = sig;
    });
    return { t: 'serie', items: out, a, b };
  };

  const vias: ViaC[] = programa.vias.map((v) => {
    let items = v.body.t === 'series' ? v.body.items : [v.body];
    let inicio = barra;
    let desdeHilo: string | undefined;
    const p0 = items[0];
    if (p0?.t === 'wire' && hilos.has(p0.label)) {
      inicio = hilos.get(p0.label) ?? barra;
      desdeHilo = p0.label;
      items = items.slice(1);
    }
    const fin = items.length ? nuevo() : inicio;
    const cuerpo = serie(items, inicio, fin);
    let carga: CargaC | null = null;
    if (v.load) {
      const kind = TIPO_CARGA[programa.devices[v.load.dev]?.kind ?? 'contactor'] ?? 'coil';
      carga = { id: v.load.dev, dev: v.load.dev, kind, terms: v.load.terms ?? bornesCarga(kind), a: fin, b: 'N' };
      loads.push({ id: v.load.dev, dev: v.load.dev, kind, a: fin, b: 'N', order: v.n });
    }
    const vc: ViaC = { n: v.n, inicio, cuerpo, carga };
    if (desdeHilo !== undefined) vc.desdeHilo = desdeHilo;
    return vc;
  });

  const netlist: Netlist = {
    rails: { live: 'L1', neutral: 'N' },
    nodes,
    conductors,
    loads,
    devices: programa.devices,
    interlocks: programa.enclavamientos.map(([a, b]) => [a, b] as [string, string]),
  };
  if (programa.potencia) netlist.power = programa.potencia;
  return { programa, netlist, barra, vias, hilos };
}
