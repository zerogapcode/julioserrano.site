/**
 * Las tres series de un módulo (A, B y C) se montan en una misma página (/cursos/<módulo>/ejercicios/) y
 * repiten títulos de tema: los ids de los encabezados saldrían duplicados. Los archivos
 * serie-x.mdx de src/content/ejercicios prefijan el id de cada encabezado con `serie-x-`.
 * No cambia el texto visible.
 */
import type { Element, Root } from 'hast';

interface ArchivoVFile {
  path?: string;
}

const SERIE = /[\\/]content[\\/]ejercicios[\\/].*?(serie-[a-z0-9]+)\.mdx?$/i;
const ENCABEZADO = /^h[1-6]$/;

function visitar(nodo: Root | Element, prefijo: string): void {
  for (const hijo of nodo.children) {
    if (hijo.type !== 'element') continue;
    const id = hijo.properties['id'];
    if (ENCABEZADO.test(hijo.tagName) && typeof id === 'string' && !id.startsWith(`${prefijo}-`)) {
      hijo.properties['id'] = `${prefijo}-${id}`;
    }
    visitar(hijo, prefijo);
  }
}

export default function rehypeIdsSerie() {
  return (arbol: Root, archivo: ArchivoVFile): void => {
    const m = SERIE.exec(archivo.path ?? '');
    if (m?.[1]) visitar(arbol, m[1].toLowerCase());
  };
}
