/**
 * Utilidades HTML puras para los componentes MDX (src/components/mdx/*.astro).
 */

/** Etiquetas de bloque (no permitidas dentro de <p> ni de <span>). */
const BLOQUE = /<(?:p|div|ul|ol|li|dl|dt|dd|table|thead|tbody|tr|td|th|figure|figcaption|blockquote|h[1-6]|pre|details|summary|section|article|aside|nav|header|footer|main|address|hr|form|fieldset|menu|search)\b/i;

/**
 * ¿El HTML contiene elementos de bloque? Sirve para que un componente que puede usarse
 * en línea (dentro de un párrafo) o como bloque elija entre <span> y <div> y el HTML resultante
 * sea siempre válido.
 */
export function contieneBloques(html: string | null | undefined): boolean {
  return typeof html === 'string' && BLOQUE.test(html);
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Escapa texto para HTML (contenido y atributos). */
export function escaparHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);
}

/** «Corriente de un calentador (1500 W)» → «corriente-de-un-calentador-1500-w». */
export function slugTexto(s: string, max = 48): string {
  const slug = s
    .normalize('NFD')
    .replace(/[\u0300-\u036F]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/g, '');
  return slug || 'x';
}

let contador = 0;
/**
 * Identificador único dentro del proceso de build (para aria-labelledby, etc.).
 * Determinista dentro de una página porque Astro renderiza en orden.
 */
export function nuevoId(prefijo: string, texto?: string): string {
  contador += 1;
  return texto ? `${prefijo}-${slugTexto(texto, 32)}-${contador}` : `${prefijo}-${contador}`;
}

/** Divide un HTML justo antes del primer elemento que cumpla `marcador` (o devuelve [html, '']). */
export function dividirAntesDe(html: string, marcador: RegExp): [string, string] {
  const m = marcador.exec(html);
  if (!m) return [html, ''];
  return [html.slice(0, m.index), html.slice(m.index)];
}
