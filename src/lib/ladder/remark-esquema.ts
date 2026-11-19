/**
 * Plugin remark: bloques ```esquema titulo="…" id="…"``` → <figure class="esquema"> (HTML en línea).
 *
 *   ```esquema titulo="Arranque directo: circuito de mando" id="m5-l04-f02"
 *   K1 = contactor
 *   via: S1[11-12] ( S2[13-14] | K1[13-14] ) K1
 *   ```
 *
 * Genera el SVG de mando (y el de potencia si hay «potencia:») dentro de contenedores desplazables
 * (<section tabindex=0 aria-label>, región con nombre), un <figcaption> con el título y un <details> «Descripción
 * del esquema». Un error del DSL LANZA un Error con archivo, línea y columna (del archivo) y mensaje,
 * para que el build falle. Los avisos se registran como mensajes del archivo (no detienen el build).
 *
 * Título: titulo="…" (o título="…") del bloque; si no lo trae, el `titulo:` del propio esquema; si
 * tampoco, `tituloPorDefecto` (o «Esquema de mando») y un aviso: cada figura debe tener un nombre
 * accesible propio.
 * Funciona igual en .md y .mdx: el nodo es `html` y Astro lo procesa con rehype-raw.
 */
import type { Html, Root } from 'mdast';
import type { VFile } from 'vfile';
import { visit } from 'unist-util-visit';
import { figuraEsquema, formatear } from './index.ts';

/**
 * Atributos de la línea de apertura: titulo="…" id="…" (también comillas simples o «…»). Las claves
 * se normalizan a minúsculas y sin tildes: título="…" y Titulo="…" dan `titulo`.
 */
export function leerMeta(meta: string | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /(\p{L}[\p{L}\p{N}_-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|«([^»]*)»|(\S+))/gu;
  for (const m of (meta ?? '').matchAll(re)) out[sinTildes(m[1] ?? '')] = m[2] ?? m[3] ?? m[4] ?? m[5] ?? '';
  return out;
}

const sinTildes = (x: string): string => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export interface OpcionesRemarkEsquema {
  /** Título por defecto si el bloque no trae titulo="…". */
  tituloPorDefecto?: string;
}

export default function remarkEsquema(opciones: OpcionesRemarkEsquema = {}) {
  return (tree: Root, file: VFile): undefined => {
    const ruta = file.path || file.history[0] || '(sin archivo)';
    const ids = new Set<string>();
    visit(tree, 'code', (node, index, parent) => {
      if (node.lang !== 'esquema' || !parent || index === undefined) return;
      const meta = leerMeta(node.meta);
      const linea0 = node.position?.start.line ?? 0;
      // Sangría del bloque (p. ej. dentro de una lista): el contenido empieza en la columna de la valla.
      const sangria = Math.max(0, (node.position?.start.column ?? 1) - 1);
      const r = figuraEsquema(node.value, {
        ...(meta['titulo'] ? { titulo: meta['titulo'] } : opciones.tituloPorDefecto ? { tituloPorDefecto: opciones.tituloPorDefecto } : {}),
        ...(meta['id'] ? { id: meta['id'] } : {}),
      });
      if (r.errores.length) {
        const lista = r.errores.map((e) => `${ruta}:${linea0 + e.linea}:${e.columna + sangria}: ${e.mensaje}`).join('\n');
        throw new Error(`Esquema no válido${meta['id'] ? ` «${meta['id']}»` : ''} en ${ruta} (bloque de la línea ${linea0}):\n${lista}`);
      }
      if (!meta['titulo'] && !r.render.programa?.titulo) {
        file.message(
          `esquema ${r.id}: el bloque no tiene título (ni titulo="…" en la línea de apertura ni «titulo:» en el esquema); se usa «${r.titulo}». Cada figura necesita un título propio`,
          node.position ? { place: node.position } : {},
        );
      }
      if (ids.has(r.id)) throw new Error(`${ruta}:${linea0}: el id de esquema «${r.id}» se repite en el archivo`);
      ids.add(r.id);
      for (const a of r.avisos) {
        const texto = `esquema ${r.id}: ${formatear({ ...a, linea: linea0 + a.linea, columna: a.columna + sangria })}`;
        file.message(texto, node.position ? { place: node.position } : {});
      }
      const html: Html = { type: 'html', value: r.html };
      parent.children.splice(index, 1, html);
    });
    return undefined;
  };
}
