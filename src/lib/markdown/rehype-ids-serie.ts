/**
 * Las tres series de un módulo (A, B y C) se montan en una misma página (/cursos/<módulo>/ejercicios/) y
 * repiten títulos de tema: los ids de los encabezados saldrían duplicados. En los archivos serie-x.mdx de
 * src/content/ejercicios este plugin da a cada encabezado un id con prefijo `serie-x-` (el resto del id es
 * el de siempre: texto en minúsculas con guiones). No cambia el texto visible.
 * Va antes de la recolección de encabezados de Astro, que respeta los ids ya puestos.
 */
import type { Element, Root, RootContent } from 'hast';

interface ArchivoVFile {
  path?: string;
}

const SERIE = /[\\/]content[\\/]ejercicios[\\/].*?(serie-[a-z0-9]+)\.mdx?$/i;
const ENCABEZADO = /^h[1-6]$/;

function texto(nodo: Root | Element | RootContent): string {
  if (nodo.type === 'text') return nodo.value;
  if ('children' in nodo) return nodo.children.map(texto).join('');
  return '';
}

function slug(t: string): string {
  return t.trim().toLowerCase().replace(/[^\p{L}\p{N}\p{M}_ -]/gu, '').replace(/ /g, '-');
}

function visitar(nodo: Root | Element, prefijo: string, usados: Map<string, number>): void {
  for (const hijo of nodo.children) {
    if (hijo.type !== 'element') continue;
    if (ENCABEZADO.test(hijo.tagName)) {
      const actual = hijo.properties['id'];
      const base = typeof actual === 'string' ? actual : slug(texto(hijo));
      const n = usados.get(base) ?? 0;
      usados.set(base, n + 1);
      hijo.properties['id'] = `${prefijo}-${n === 0 ? base : `${base}-${n}`}`;
    }
    visitar(hijo, prefijo, usados);
  }
}

export default function rehypeIdsSerie() {
  return (arbol: Root, archivo: ArchivoVFile): void => {
    const m = SERIE.exec(archivo.path ?? '');
    if (m?.[1]) visitar(arbol, m[1].toLowerCase(), new Map());
  };
}
