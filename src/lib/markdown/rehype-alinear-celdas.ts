/**
 * El atributo `align` de <th>/<td> está obsoleto en HTML (html-validate: no-deprecated-attr) pero llega
 * así desde markdown (`---:`) y desde tablas HTML escritas a mano en MDX. Este plugin lo cambia por una
 * clase (`al-d` derecha, `al-c` centro; la izquierda es la alineación por defecto y no necesita nada).
 */
import type { Element, Root, RootContent } from 'hast';

const CLASE: Record<string, string | undefined> = { right: 'al-d', center: 'al-c', left: undefined, justify: undefined };

/** Nodo JSX de MDX (<th align="right">): sus atributos son una lista, no propiedades hast. */
interface NodoJsx {
  type: string;
  name?: string | null;
  attributes?: { type: string; name?: string; value?: unknown }[];
  children?: RootContent[];
}

function jsx(hijo: NodoJsx): void {
  if ((hijo.type !== 'mdxJsxFlowElement' && hijo.type !== 'mdxJsxTextElement') || (hijo.name !== 'th' && hijo.name !== 'td')) return;
  const attrs = hijo.attributes ?? [];
  const i = attrs.findIndex((a) => a.type === 'mdxJsxAttribute' && a.name === 'align');
  if (i < 0) return;
  const alinea = String(attrs[i]?.value ?? '').toLowerCase();
  attrs.splice(i, 1);
  const clase = CLASE[alinea];
  if (!clase) return;
  const c = attrs.find((a) => a.type === 'mdxJsxAttribute' && a.name === 'className');
  if (c) c.value = `${String(c.value ?? '')} ${clase}`.trim();
  else attrs.push({ type: 'mdxJsxAttribute', name: 'className', value: clase });
}

function visitar(nodo: Root | Element): void {
  for (const hijo of nodo.children as RootContent[]) {
    jsx(hijo as unknown as NodoJsx);
    if (!(hijo.type === 'element')) {
      const h = hijo as unknown as NodoJsx;
      if (h.children) visitar(h as unknown as Element);
      continue;
    }
    if ((hijo.tagName === 'th' || hijo.tagName === 'td') && 'align' in hijo.properties) {
      const alinea = String(hijo.properties['align']).toLowerCase();
      delete hijo.properties['align'];
      const clase = CLASE[alinea];
      if (clase) {
        const actual: unknown = hijo.properties['className'];
        const lista = Array.isArray(actual) ? actual.map(String) : typeof actual === 'string' ? actual.split(/\s+/) : [];
        hijo.properties['className'] = [...lista, clase];
      }
    }
    visitar(hijo);
  }
}

export default function rehypeAlinearCeldas() {
  return (arbol: Root): void => visitar(arbol);
}
