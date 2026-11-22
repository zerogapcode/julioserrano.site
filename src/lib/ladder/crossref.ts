/**
 * Referencias cruzadas (espejo de contactos IEC): para cada aparato, la vía de su bobina y la
 * vía de cada uno de sus contactos. Bajo cada bobina se dibuja la tabla NA | NC con estos datos.
 */
import type { DeviceKind, PathItem, Programa } from './types.ts';
import { tieneBobina } from './dsl/dispositivos.ts';

export interface RefContacto {
  elId: string;
  terms: [string, string];
  nc: boolean;
  timed?: 'on' | 'off';
  /** Número de vía donde está el contacto. */
  via: number;
}

export interface RefAparato {
  tag: string;
  kind: DeviceKind;
  /** Vía de la bobina (o carga), si la tiene. */
  viaCarga?: number;
  contactos: RefContacto[];
  /** Sus contactos principales están en el circuito de potencia. */
  potencia: boolean;
}

function recorrer(it: PathItem, via: number, out: Map<string, RefContacto[]>, p: Programa): void {
  switch (it.t) {
    case 'contact': {
      const kind = p.devices[it.dev]?.kind;
      if (kind === 'fusible' || (kind === 'interruptor' && it.terms[0] === '1' && it.terms[1] === '2')) return;
      const r: RefContacto = { elId: `${it.dev}:${it.terms[0]}-${it.terms[1]}`, terms: it.terms, nc: it.nc, via };
      if (it.timed) r.timed = it.timed;
      out.set(it.dev, [...(out.get(it.dev) ?? []), r]);
      return;
    }
    case 'series':
      for (const x of it.items) recorrer(x, via, out, p);
      return;
    case 'parallel':
      for (const x of it.branches) recorrer(x, via, out, p);
      return;
    default:
      return;
  }
}

/** Orden de la tabla: NA antes que NC; dentro, por borne. */
function orden(a: RefContacto, b: RefContacto): number {
  return Number(a.nc) - Number(b.nc) || Number(a.terms[0]) - Number(b.terms[0]) || a.via - b.via;
}

/** Referencias de todos los aparatos declarados (en el orden de declaración). */
export function referenciasCruzadas(p: Programa): Record<string, RefAparato> {
  const contactos = new Map<string, RefContacto[]>();
  for (const v of p.vias) recorrer(v.body, v.n, contactos, p);
  const enPotencia = new Set(
    Object.entries(p.potencia?.map ?? {})
      .filter(([rol]) => rol !== 'interruptor' && rol !== 'termico' && rol !== 'motor')
      .map(([, t]) => t),
  );
  const out: Record<string, RefAparato> = {};
  for (const [tag, d] of Object.entries(p.devices)) {
    const r: RefAparato = { tag, kind: d.kind, contactos: [...(contactos.get(tag) ?? [])].sort(orden), potencia: enPotencia.has(tag) };
    const v = p.vias.find((x) => x.load?.dev === tag);
    if (v) r.viaCarga = v.n;
    out[tag] = r;
  }
  return out;
}

/** Aparatos con bobina en el esquema y su tabla de contactos (para dibujarla bajo la bobina). */
export function espejos(p: Programa): RefAparato[] {
  return Object.values(referenciasCruzadas(p)).filter((r) => r.viaCarga !== undefined && tieneBobina(r.kind));
}
