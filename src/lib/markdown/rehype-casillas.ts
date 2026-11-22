/**
 * Las listas de verificación de markdown (`- [ ] texto`) generan <input type="checkbox" disabled> sin
 * nombre accesible (axe: «label»). Este plugin le pone `aria-label` con el texto del elemento de la lista.
 */
import type { Element, Root, RootContent } from 'hast';

function texto(nodo: RootContent | Element): string {
  if (nodo.type === 'text') return nodo.value;
  if (nodo.type === 'element') {
    if (nodo.tagName === 'input') return '';
    // KaTeX: usa solo la versión MathML/anotación si existe; si no, el texto visible.
    return (nodo.children as RootContent[]).map(texto).join('');
  }
  return '';
}

function visitar(nodo: Root | Element): void {
  for (const hijo of nodo.children as RootContent[]) {
    if (hijo.type !== 'element') continue;
    if (hijo.tagName === 'li') {
      const input = (hijo.children as RootContent[]).find(
        (c): c is Element => c.type === 'element' && c.tagName === 'input' && c.properties?.type === 'checkbox',
      ) ?? (hijo.children as RootContent[])
        .filter((c): c is Element => c.type === 'element' && c.tagName === 'p')
        .flatMap((p) => p.children as RootContent[])
        .find((c): c is Element => c.type === 'element' && c.tagName === 'input' && c.properties?.type === 'checkbox');
      if (input && !input.properties['ariaLabel']) {
        const t = texto(hijo).replace(/\s+/g, ' ').trim();
        input.properties['ariaLabel'] = t.length > 120 ? `${t.slice(0, 117)}…` : t || 'Casilla de verificación';
      }
    }
    visitar(hijo);
  }
}

export default function rehypeCasillas() {
  return (arbol: Root) => visitar(arbol);
}
