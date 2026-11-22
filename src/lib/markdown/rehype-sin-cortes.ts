/**
 * Tipografía sin cortes feos (contenido.md §8.4):
 *  - designaciones IEC («-K1», «-F2», «-S12») y pares de bornes («13-14», «A1-A2», «95-96») van en un
 *    <span class="nw"> (white-space: nowrap): el navegador ya no deja «-» al final de una línea y «F2» en la
 *    siguiente, ni «11-» / «12»;
 *  - entre un número y su unidad («460 V», «12,4 A», «75 °C», «3 %») se pone un espacio no separable.
 *
 * `partirSinCortes(texto)` es la función pura (también la usan componentes con textos en props, vía
 * src/components/site/SinCortes.astro); `rehypeSinCortes` la aplica a los nodos de texto del HTML de
 * lecciones, prácticas y fichas, salvo dentro de código, fórmulas (KaTeX), SVG y tablas de datos crudos.
 */
import type { Element, ElementContent, Root, Text } from 'hast';

/** Espacio no separable (U+00A0). */
export const NBSP = ' ';

const DESIGNACION = String.raw`(?<![\p{L}\p{N}_-])-[A-Z]{1,3}\d{1,3}(?![\p{L}\p{N}_])`;
const BORNES = String.raw`(?<![\p{L}\p{N}_.,:/-])[A-Z]?\d{1,2}-[A-Z]?\d{1,2}(?![\p{L}\p{N}_-])`;
/** Unidades tras un número (con prefijo opcional). «°C» y «%» incluidos; «°» de ángulos va pegado y no aplica. */
const UNIDAD = String.raw`(?:[kMmµ]?(?:VA|VAR|var|kvar|V|A|W|Hz|Ω|Wh)|HP|°C|%|ms|min|rpm|mm²|m²|AWG|kcmil|lx|s|h|m)`;
const NUM_UNIDAD = new RegExp(String.raw`(\d) (?=${UNIDAD}(?![\p{L}\p{N}_]))`, 'gu');
const JUNTOS = new RegExp(`${DESIGNACION}|${BORNES}`, 'gu');

export interface Parte {
  /** true = va en un <span class="nw"> (sin cortes de línea dentro). */
  junto: boolean;
  valor: string;
}

/** Pone espacios no separables entre número y unidad («460 V» → «460 V»). */
export function unidadesSinCorte(texto: string): string {
  return texto.replace(NUM_UNIDAD, `$1${NBSP}`);
}

/** Separa el texto en tramos normales y tramos que no deben cortarse (designaciones y pares de bornes). */
export function partirSinCortes(texto: string): Parte[] {
  const t = unidadesSinCorte(texto);
  const out: Parte[] = [];
  let i = 0;
  for (const m of t.matchAll(JUNTOS)) {
    const ini = m.index ?? 0;
    if (ini > i) out.push({ junto: false, valor: t.slice(i, ini) });
    out.push({ junto: true, valor: m[0] });
    i = ini + m[0].length;
  }
  if (i < t.length) out.push({ junto: false, valor: t.slice(i) });
  return out;
}

const SALTAR_ETIQUETAS = new Set(['code', 'pre', 'kbd', 'samp', 'script', 'style', 'svg', 'math', 'textarea', 'title']);
const SALTAR_CLASES = ['katex', 'katex-display', 'nw', 'mx-esquema', 'esquema'];

function clases(e: Element): string[] {
  const c: unknown = e.properties?.['className'];
  return Array.isArray(c) ? c.map(String) : typeof c === 'string' ? c.split(/\s+/) : [];
}

function saltar(n: { type: string; tagName?: string; name?: string | null }): boolean {
  if (n.type === 'element') {
    const e = n as Element;
    return SALTAR_ETIQUETAS.has(e.tagName) || clases(e).some((c) => SALTAR_CLASES.includes(c));
  }
  // Componentes MDX que dibujan SVG o código propio (sus hijos no son prosa).
  if (n.type === 'mdxJsxFlowElement' || n.type === 'mdxJsxTextElement') return n.name === 'Esquema';
  return false;
}

function transformarHijos(padre: { children: unknown[] }): void {
  const nuevos: unknown[] = [];
  let cambio = false;
  for (const h of padre.children as { type: string; children?: unknown[] }[]) {
    if (h.type === 'text') {
      const partes = partirSinCortes((h as Text).value);
      if (partes.length === 1 && !partes[0]!.junto) {
        if (partes[0]!.valor !== (h as Text).value) cambio = true;
        nuevos.push({ ...h, value: partes[0]!.valor });
        continue;
      }
      cambio = true;
      for (const p of partes)
        nuevos.push(
          p.junto
            ? ({ type: 'element', tagName: 'span', properties: { className: ['nw'] }, children: [{ type: 'text', value: p.valor }] } satisfies Element)
            : ({ type: 'text', value: p.valor } satisfies Text),
        );
      continue;
    }
    if (Array.isArray(h.children) && !saltar(h as { type: string })) transformarHijos(h as { children: unknown[] });
    nuevos.push(h);
  }
  if (cambio) padre.children = nuevos as ElementContent[];
}

/** Plugin rehype (sin opciones). Va DESPUÉS de rehype-katex para no tocar las fórmulas. */
export default function rehypeSinCortes() {
  return (arbol: Root) => {
    transformarHijos(arbol as unknown as { children: unknown[] });
  };
}
