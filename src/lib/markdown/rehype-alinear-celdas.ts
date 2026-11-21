/**
 * El atributo `align` de <th>/<td> está obsoleto en HTML (html-validate: no-deprecated-attr) pero llega
 * así desde markdown (`---:`) y desde tablas HTML escritas a mano en MDX. Este plugin lo cambia por una
 * clase (`al-d` derecha, `al-c` centro; la izquierda es la alineación por defecto y no necesita nada).
 */
import type { Element, Root, RootContent } from 'hast';

const CLASE: Record<string, string | undefined> = { right: 'al-d', center: 'al-c', left: undefined, justify: undefined };

function visitar(nodo: Root | Element): void {
  for (const hijo of nodo.children as RootContent[]) {
    if (hijo.type !== 'element') continue;
    if ((hijo.tagName === 'th' || hijo.tagName === 'td') && 'align' in hijo.properties) {
      const alinea = String(hijo.properties['align']).toLowerCase();
      delete hijo.properties['align'];
      const clase = CLASE[alinea];
      if (clase) {
        const actual = hijo.properties['className'];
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
