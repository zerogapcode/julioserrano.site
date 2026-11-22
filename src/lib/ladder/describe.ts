/**
 * Descripción accesible en prosa española de un esquema (para <desc>, el <details> visible y la
 * revisión técnica):
 *   «Vía 1: desde L1, contacto NC 95-96 del relé térmico -F2, contacto NC 11-12 del pulsador -S1
 *    «Paro», en paralelo (contacto NA 13-14 del pulsador -S2 «Marcha» o contacto NA 13-14 del
 *    contactor -K1); carga: bobina A1-A2 del contactor -K1, hasta N.»
 */
import type { DeviceDecl, PathItem, Programa } from './types.ts';
import { INFO, NOMBRE_COLOR } from './dsl/dispositivos.ts';
import { espejos } from './crossref.ts';
import { NOMBRE_PLANTILLA } from './dsl/parser.ts';

/** 6000 → «6 s»; 1500 → «1,5 s»; 500 → «500 ms». */
export function textoTiempo(ms: number): string {
  if (ms < 1000) return `${ms} ms`;
  const s = Math.round(ms / 100) / 10;
  return `${String(s).replace('.', ',')} s`;
}

const d = (tag: string) => `-${tag}`;

function rotulo(dec: DeviceDecl | undefined): string {
  return dec?.label ? ` «${dec.label}»` : '';
}

/** «contacto NC 11-12 del pulsador -S1 «Paro»». */
export function textoContacto(p: Programa, dev: string, terms: readonly [string, string], nc: boolean, timed?: 'on' | 'off'): string {
  const dec = p.devices[dev];
  if (!dec) return `contacto ${nc ? 'NC' : 'NA'} ${terms[0]}-${terms[1]} de ${d(dev)}`;
  if (dec.kind === 'fusible') return `fusible ${d(dev)}${rotulo(dec)}`;
  if (dec.kind === 'interruptor' && terms[0] === '1' && terms[1] === '2') return `interruptor automático ${d(dev)}${rotulo(dec)}`;
  const info = INFO[dec.kind];
  const lab = info.entrada ? rotulo(dec) : '';
  return `contacto ${nc ? 'NC' : 'NA'}${timed ? ' temporizado' : ''} ${terms[0]}-${terms[1]} ${info.del} ${d(dev)}${lab}`;
}

/** «bobina A1-A2 del contactor -K1 «Línea»», «lámpara verde -H1 «Marcha»». */
export function textoCarga(p: Programa, dev: string): string {
  const dec = p.devices[dev];
  if (!dec) return `bobina A1-A2 de ${d(dev)}`;
  if (dec.kind === 'lampara') return `lámpara${dec.color ? ` ${NOMBRE_COLOR[dec.color]}` : ''} ${d(dev)}${rotulo(dec)}`;
  if (dec.kind === 'bocina') return `bocina ${d(dev)}${rotulo(dec)}`;
  const t = dec.presetMs !== undefined ? ` (${textoTiempo(dec.presetMs)})` : '';
  return `bobina A1-A2 ${INFO[dec.kind].del} ${d(dev)}${rotulo(dec)}${t}`;
}

function textoItem(p: Programa, it: PathItem, enRama: boolean): string {
  switch (it.t) {
    case 'contact':
      return textoContacto(p, it.dev, it.terms, it.nc, it.timed);
    case 'wire':
      return `conductor ${it.label}`;
    case 'series': {
      const partes = it.items.map((x) => textoItem(p, x, enRama));
      return enRama && partes.length > 1 ? `(${partes.join(' y ')})` : partes.join(', ');
    }
    case 'parallel':
      return `en paralelo (${it.branches.map((b) => textoItem(p, b, true)).join(' o ')})`;
  }
}

/** Vía donde aparece por primera vez el conductor {label}. */
function viaDeHilo(p: Programa, label: string, hasta: number): number | undefined {
  const tiene = (it: PathItem): boolean =>
    it.t === 'wire' ? it.label === label : it.t === 'series' ? it.items.some(tiene) : it.t === 'parallel' ? it.branches.some(tiene) : false;
  for (const v of p.vias) {
    if (v.n >= hasta) break;
    const items = v.body.t === 'series' ? v.body.items : [v.body];
    const propios = items[0]?.t === 'wire' ? items.slice(1) : items;
    if (propios.some(tiene)) return v.n;
  }
  return undefined;
}

export function describirVia(p: Programa, n: number): string {
  const v = p.vias.find((x) => x.n === n);
  if (!v) return '';
  let items = v.body.t === 'series' ? v.body.items : [v.body];
  let desde = 'desde L1';
  const p0 = items[0];
  if (p0?.t === 'wire') {
    const vh = viaDeHilo(p, p0.label, n);
    if (vh !== undefined) {
      desde = `desde el conductor ${p0.label} (vía ${vh})`;
      items = items.slice(1);
    }
  }
  const cuerpo = items.map((x) => textoItem(p, x, false)).join(', ');
  const carga = v.load ? `carga: ${textoCarga(p, v.load.dev)}, hasta N` : 'sin carga';
  return `Vía ${n}: ${desde}${cuerpo ? `, ${cuerpo}` : ''}; ${carga}.`;
}

export function describirPotencia(p: Programa): string | undefined {
  const pot = p.potencia;
  if (!pot) return undefined;
  const m = pot.map;
  const q = m['interruptor'] ? `${INFO[p.devices[m['interruptor']]?.kind ?? 'interruptor'].nombre} ${d(m['interruptor'])}` : 'el interruptor';
  const f = m['termico'] ? `, el relé térmico ${d(m['termico'])}` : '';
  const mo = d(m['motor'] ?? 'M1');
  const base = `Circuito de potencia (${NOMBRE_PLANTILLA[pot.plantilla]}): L1, L2 y L3 pasan por el ${q}`;
  if (pot.plantilla === 'directo') return `${base}, los contactos principales del contactor ${d(m['linea'] ?? 'K1')}${f} y llegan a U1, V1 y W1 del motor ${mo}.`;
  if (pot.plantilla === 'inversion') {
    return `${base}; el contactor ${d(m['adelante'] ?? 'K1')} conecta L1, L2 y L3 a U1, V1 y W1 (adelante) y el contactor ${d(m['atras'] ?? 'K2')} intercambia L1 y L3 (atrás)${f ? `; después${f.slice(1)}` : ''} y el motor ${mo}.`;
  }
  const linea = `el contactor de línea ${d(m['linea'] ?? 'K1')}`;
  return `${base}, ${f ? `${linea} y${f.slice(1)}` : linea} hasta U1, V1 y W1 del motor ${mo}; el contactor de estrella ${d(m['estrella'] ?? 'K2')} une U2, V2 y W2, y el contactor de triángulo ${d(m['triangulo'] ?? 'K3')} conecta U1 con W2, V1 con U2 y W1 con V2.`;
}

export interface Descripcion {
  /** Una frase por línea: alimentación, cada vía, enclavamientos, contactos por aparato, potencia. */
  lineas: string[];
  /** Todo en un párrafo (para <desc>). */
  texto: string;
}

export function describirEsquema(p: Programa): Descripcion {
  const lineas: string[] = [];
  const a = p.alimentacion;
  const partes = [a?.texto ? a.texto : 'entre L1 y N'];
  if (a?.transformador) partes.push(`desde el transformador ${d(a.transformador)}`);
  if (a?.fusible) partes.push(`protegida por el fusible ${d(a.fusible)}`);
  lineas.push(`Alimentación del mando: ${partes.join(', ')}.`);
  for (const v of p.vias) lineas.push(describirVia(p, v.n));
  for (const [x, y] of p.enclavamientos) lineas.push(`Enclavamiento mecánico entre ${d(x)} y ${d(y)}: no pueden cerrar a la vez.`);
  for (const r of espejos(p)) {
    const cs = r.contactos.map((c) => `${c.nc ? 'NC' : 'NA'}${c.timed ? ' temporizado' : ''} ${c.terms[0]}-${c.terms[1]} en la vía ${c.via}`);
    if (r.potencia) cs.push('contactos principales 1-2, 3-4 y 5-6 en el circuito de potencia');
    if (cs.length) lineas.push(`Contactos de ${d(r.tag)} (bobina en la vía ${r.viaCarga}): ${cs.join('; ')}.`);
  }
  const pot = describirPotencia(p);
  if (pot) lineas.push(pot);
  return { lineas, texto: lineas.join(' ') };
}
