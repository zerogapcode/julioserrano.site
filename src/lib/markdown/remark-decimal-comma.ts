/**
 * remark-decimal-comma — dentro de los nodos `math` y `inlineMath` (remark-math) reescribe
 * «1,5» como «1{,}5» para que KaTeX no deje espacio tras la coma decimal.
 * Así el redactor puede escribir `$I = 12,5\ \text{A}$` con naturalidad.
 *
 * Idempotente: «3{,}5» no cambia. Las listas con espacio («1, 2») no se tocan.
 * Debe ir DESPUÉS de remark-math en la lista de plugins.
 */
import type { Root } from 'mdast';
import type {} from 'remark-math'; // tipos `math` / `inlineMath` (mdast-util-math)
import { visit } from 'unist-util-visit';

/** «12,5» → «12{,}5» (también «1,2,3» → «1{,}2{,}3»). */
export function comaDecimal(tex: string): string {
  return tex.replace(/(\d),(?=\d)/g, '$1{,}');
}

/** remark-math copia el TeX en data.hChildren al parsear: hay que actualizarlo también. */
function actualizarTextos(nodos: unknown): void {
  if (!Array.isArray(nodos)) return;
  for (const n of nodos as Array<{ type?: string; value?: unknown; children?: unknown }>) {
    if (n && n.type === 'text' && typeof n.value === 'string') n.value = comaDecimal(n.value);
    if (n && Array.isArray(n.children)) actualizarTextos(n.children);
  }
}

export default function remarkDecimalComma() {
  return (tree: Root): void => {
    visit(tree, (node) => {
      if (node.type !== 'math' && node.type !== 'inlineMath') return;
      const nuevo = comaDecimal(node.value);
      if (nuevo === node.value) return;
      node.value = nuevo;
      actualizarTextos((node.data as { hChildren?: unknown } | undefined)?.hChildren);
    });
  };
}
