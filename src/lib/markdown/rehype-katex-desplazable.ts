/**
 * rehype-katex-desplazable — hace accesibles con teclado las fórmulas en bloque ($$ … $$).
 *
 * Una fórmula larga no cabe a 320 px y se desplaza en horizontal; una zona desplazable debe poder
 * enfocarse (WCAG 2.1.1, regla axe «scrollable-region-focusable»). Este plugin envuelve cada
 * `.katex-display` que produce rehype-katex en:
 *
 *   <div class="mx-katex-desplazable" tabindex="0" role="group" aria-label="Fórmula">…</div>
 *
 * (en un contexto de texto en línea, un <span> con los mismos atributos). prose.css pone el
 * desplazamiento en el envoltorio.
 *
 *  - Registrar DESPUÉS de rehype-katex: `rehypePlugins: [[rehypeKatex, {…}], rehypeKatexDesplazable]`.
 *  - No toca las fórmulas dentro de <Formula> (el componente ya tiene su propio contenedor enfocable).
 *  - Idempotente: no vuelve a envolver una fórmula ya envuelta.
 *  - role="group" (no "region"): no crea un punto de referencia por fórmula ni exige nombres únicos.
 *
 * Puro y ejecutable en Node.
 */
import type { Element, ElementContent, Root, RootContent } from 'hast';

export interface OpcionesKatexDesplazable {
  /** Nombre accesible del contenedor (defecto «Fórmula»). */
  etiqueta?: string;
  /** Clase del contenedor (defecto «mx-katex-desplazable»). */
  clase?: string;
  /** Componentes MDX cuyo contenido no se toca (defecto ['Formula']). */
  omitirEn?: readonly string[];
}

export const CLASE_DESPLAZABLE = 'mx-katex-desplazable';

/** Elementos cuyo contenido es solo de texto en línea (no admiten <div>). */
const EN_LINEA = new Set([
  'p', 'span', 'a', 'em', 'strong', 'b', 'i', 'u', 's', 'small', 'sub', 'sup', 'mark', 'abbr', 'cite', 'q', 'code',
  'kbd', 'samp', 'var', 'label', 'button', 'summary', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'caption', 'legend', 'time',
  'data', 'dfn', 'bdi', 'bdo', 'output', 'figcaption',
]);

type Nodo = Root | RootContent | ElementContent;
interface NodoMdx {
  type: 'mdxJsxFlowElement' | 'mdxJsxTextElement';
  name?: string | null;
  children?: Nodo[];
}

function clases(n: Element): string[] {
  const c: unknown = n.properties?.['className'];
  return Array.isArray(c) ? c.map(String) : typeof c === 'string' ? c.split(/\s+/) : [];
}

const esElemento = (n: Nodo): n is Element => n.type === 'element';

export default function rehypeKatexDesplazable(opciones: OpcionesKatexDesplazable = {}) {
  const etiqueta = opciones.etiqueta ?? 'Fórmula';
  const clase = opciones.clase ?? CLASE_DESPLAZABLE;
  const omitir = new Set(opciones.omitirEn ?? ['Formula']);

  const envolver = (formula: Element, enLinea: boolean): Element => ({
    type: 'element',
    tagName: enLinea ? 'span' : 'div',
    properties: { className: [clase], tabIndex: 0, role: 'group', ariaLabel: etiqueta },
    children: [formula],
  });

  const recorrer = (padre: Nodo, enLinea: boolean): void => {
    const hijos = (padre as { children?: Nodo[] }).children;
    if (!Array.isArray(hijos)) return;
    for (let i = 0; i < hijos.length; i++) {
      const hijo = hijos[i]!;
      const tipo = hijo.type as string;
      if (tipo === 'mdxJsxFlowElement' || tipo === 'mdxJsxTextElement') {
        const mdx = hijo as unknown as NodoMdx;
        if (mdx.name && omitir.has(mdx.name)) continue;
        recorrer(hijo, tipo === 'mdxJsxTextElement' || enLinea);
        continue;
      }
      if (!esElemento(hijo)) continue;
      const cl = clases(hijo);
      if (cl.includes(clase)) continue; // ya envuelta
      if (cl.includes('katex-display')) {
        hijos[i] = envolver(hijo, enLinea);
        continue;
      }
      if (cl.includes('katex')) continue; // KaTeX en línea: nada que hacer dentro
      recorrer(hijo, enLinea || EN_LINEA.has(hijo.tagName));
    }
  };

  return (tree: Root): void => {
    recorrer(tree, false);
  };
}
