/**
 * Preparación PURA de SVG propios para insertarlos en línea (<Figura>, contratos §7).
 *  - busca el archivo por nombre base entre los SVG de src/content/**\/img/;
 *  - quita prólogo XML, DOCTYPE y comentarios;
 *  - RECHAZA (rompe el build), tras decodificar las referencias de carácter (&#106; …):
 *      · elementos <script>, <foreignObject>, <image>, <iframe>, <embed>, <object>, <audio>, <video>,
 *        <handler>, <listener>;
 *      · atributos on* (también tras «/»: <rect/onload=…>);
 *      · href / xlink:href / src que no empiecen por «#» (sin javascript:, sin http(s):, sin «//», sin data:);
 *      · url(…) que no sea url(#id), image-set(), expression(), «javascript:» en cualquier valor;
 *      · animaciones SMIL que cambien href u on* (<set attributeName="href" …>);
 *  - <style>: se ADMITE, pero cada selector queda limitado a la figura (clase de ámbito en el <svg>),
 *    se renombran sus #id y solo se permiten @media y @supports; nada de @import, @font-face, etc.;
 *  - pone role="img" y aria-label (= alt) en el <svg> raíz y quita width/height fijos;
 *  - antepone un prefijo a los id internos (y a sus referencias) para que dos figuras
 *    en la misma página no choquen.
 */
import { escaparHtml } from './html.ts';

export interface OpcionesSvg {
  /** Texto alternativo funcional (obligatorio). */
  alt: string;
  /** Prefijo para los id internos (p. ej. el nombre del archivo). */
  prefijo: string;
  /** Clase CSS para el <svg> raíz. */
  clase?: string;
}

/** «./img/m3-l03-f02.svg» → «m3-l03-f02.svg» */
export const nombreBase = (ruta: string): string => ruta.split(/[\\/]/).pop() ?? ruta;

/**
 * Busca un SVG por nombre base en un mapa ruta→contenido (el de import.meta.glob).
 * Lanza Error si no existe o si el nombre es ambiguo.
 */
export function buscarSvg(src: string, mapa: Record<string, string>): { ruta: string; svg: string } {
  const base = nombreBase(src.trim());
  if (!/\.svg$/i.test(base)) throw new Error(`<Figura src="${src}">: solo se admiten archivos .svg propios.`);
  const rutas = Object.keys(mapa).filter((r) => nombreBase(r) === base);
  if (rutas.length === 0) {
    throw new Error(
      `<Figura src="${src}">: no existe «${base}» en ninguna carpeta src/content/**/img/. ` +
        'Crea el SVG con ese nombre exacto o usa <Pendiente> mientras tanto.',
    );
  }
  if (rutas.length > 1) {
    throw new Error(`<Figura src="${src}">: el nombre «${base}» está repetido (${rutas.join(', ')}). Los nombres de figura deben ser únicos.`);
  }
  const ruta = rutas[0]!;
  return { ruta, svg: mapa[ruta]! };
}

const ATRIBUTO = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
/** Etiqueta de apertura (o vacía) con sus atributos; tolera «>» dentro de valores entre comillas. */
const ETIQUETA = /<([A-Za-z][^\s/>]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/g;
const QUITAR_RAIZ = new Set(['role', 'aria-label', 'aria-labelledby', 'aria-hidden', 'width', 'height', 'focusable']);
const ELEMENTOS_PROHIBIDOS = new Set(['script', 'foreignobject', 'image', 'iframe', 'embed', 'object', 'audio', 'video', 'handler', 'listener']);
const ATRIBUTOS_URL = new Set(['href', 'xlink:href', 'src']);

function prefijoSeguro(p: string): string {
  return (p.replace(/\.svg$/i, '').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^[^A-Za-z]+/, '') || 'f').toLowerCase();
}

const NOMBRADAS: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", colon: ':', tab: '\t', newline: '\n', sol: '/', bsol: '\\',
  lpar: '(', rpar: ')', period: '.', comma: ',', semi: ';', num: '#', nbsp: ' ', excl: '!', equals: '=',
};

/** Decodifica referencias de carácter numéricas y las nombradas más comunes (como haría el navegador). */
export function decodificarEntidades(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);?/gi, (todo, ref: string) => {
    if (ref[0] === '#') {
      const n = ref[1] === 'x' || ref[1] === 'X' ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '�';
    }
    return NOMBRADAS[ref.toLowerCase()] ?? todo;
  });
}

/** Valor «compacto» para buscar esquemas peligrosos: sin espacios ni caracteres de control, en minúsculas. */
const compacto = (v: string): string => v.replace(/[\u0000- \u007F-\u009F­​-‍﻿]+/g, '').toLowerCase();

/** Comprueba un fragmento CSS (contenido de <style> o atributo style). Devuelve el problema o null. */
function problemaCss(css: string): string | null {
  const c = compacto(css);
  if (c.includes('javascript:') || c.includes('vbscript:')) return 'javascript: en CSS';
  if (c.includes('expression(')) return 'expression() en CSS';
  if (c.includes('image-set(') || /(^|[^a-z-])src\(/.test(c)) return 'image-set()/src() en CSS (peticiones externas)';
  if (c.includes('@import')) return '@import en CSS';
  if (css.includes('\\')) return 'secuencias de escape «\\» en CSS';
  for (const m of css.matchAll(/url\(\s*(["']?)\s*([^)"']*)/gi)) {
    if (!(m[2] ?? '').trim().startsWith('#')) return `url(${(m[2] ?? '').trim()}) — solo se permite url(#id)`;
  }
  return null;
}

/** Busca contenido prohibido en las etiquetas del SVG. Devuelve la descripción del problema o null. */
function problemaEnEtiquetas(svg: string): string | null {
  ETIQUETA.lastIndex = 0;
  let t: RegExpExecArray | null;
  while ((t = ETIQUETA.exec(svg))) {
    const nombre = t[1]!;
    const n = nombre.toLowerCase();
    if (ELEMENTOS_PROHIBIDOS.has(n)) return `<${nombre}>`;
    const fuente = t[2] ?? '';
    ATRIBUTO.lastIndex = 0;
    let a: RegExpExecArray | null;
    while ((a = ATRIBUTO.exec(fuente))) {
      const attr = a[1]!.toLowerCase();
      const crudo = a[2] ?? a[3] ?? a[4] ?? '';
      const valor = decodificarEntidades(crudo);
      if (attr.startsWith('on')) return `atributo ${a[1]} en <${nombre}>`;
      if (ATRIBUTOS_URL.has(attr) && !valor.trim().startsWith('#')) return `${a[1]}="${crudo}" en <${nombre}> (solo se permiten referencias internas «#id»)`;
      if (attr === 'attributename' && /^(?:(?:xlink:)?href|on)/i.test(valor.trim())) return `animación de ${valor.trim()} en <${nombre}>`;
      const c = compacto(valor);
      if (c.includes('javascript:') || c.includes('vbscript:')) return `javascript: en ${a[1]} de <${nombre}>`;
      if (/url\(|expression\(|image-set\(/i.test(valor)) {
        const p = problemaCss(valor);
        if (p) return `${p} (atributo ${a[1]} de <${nombre}>)`;
      }
    }
  }
  return null;
}

/** Divide una lista de selectores por comas de primer nivel (respeta :is(a, b)). */
function dividirSelectores(s: string): string[] {
  const partes: string[] = [];
  let nivel = 0;
  let actual = '';
  for (const ch of s) {
    if (ch === '(' || ch === '[') nivel++;
    else if (ch === ')' || ch === ']') nivel = Math.max(0, nivel - 1);
    if (ch === ',' && nivel === 0) {
      partes.push(actual);
      actual = '';
    } else actual += ch;
  }
  partes.push(actual);
  return partes.map((p) => p.trim()).filter(Boolean);
}

/** Índice del «}» que cierra el bloque que empieza en `desde` (justo después de «{»), respetando comillas. */
function cierreBloque(css: string, desde: number): number {
  let nivel = 1;
  let comilla: string | null = null;
  for (let i = desde; i < css.length; i++) {
    const ch = css[i]!;
    if (comilla) {
      if (ch === comilla) comilla = null;
      continue;
    }
    if (ch === '"' || ch === "'") comilla = ch;
    else if (ch === '{') nivel++;
    else if (ch === '}' && --nivel === 0) return i;
  }
  return -1;
}

/**
 * Limita una hoja de estilos a la figura: cada selector pasa a «.ambito selector»
 * («svg …» → «.ambito …») y los #id internos se renombran. Lanza Error con `donde` si no se puede.
 */
export function aislarCss(css: string, ambito: string, renombrar: (id: string) => string, donde: string): string {
  const fuera = (msg: string): never => {
    throw new Error(`${donde}: <style> no permitido: ${msg} (contratos §7).`);
  };
  const limpio = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const p = problemaCss(limpio);
  if (p) fuera(p);

  const selector = (sel: string): string => {
    if (/^(?::root|html|body|:host)\b/i.test(sel)) fuera(`el selector «${sel}» saldría de la figura`);
    const conId = sel.replace(/#(-?[A-Za-z_][\w-]*)/g, (_t, id: string) => `#${renombrar(id)}`);
    if (/^svg(?![\w-])/i.test(conId)) return `${ambito}${conId.slice(3)}`;
    return `${ambito} ${conId}`;
  };

  const procesar = (bloque: string): string => {
    let salida = '';
    let i = 0;
    while (i < bloque.length) {
      const abre = bloque.indexOf('{', i);
      const resto = bloque.slice(i, abre === -1 ? undefined : abre);
      if (abre === -1) {
        if (resto.trim()) fuera(`texto suelto «${resto.trim().slice(0, 40)}»`);
        break;
      }
      const preludio = resto.trim();
      const cierra = cierreBloque(bloque, abre + 1);
      if (cierra === -1) fuera('llaves sin cerrar');
      const interior = bloque.slice(abre + 1, cierra);
      if (preludio.startsWith('@')) {
        const regla = /^@([\w-]+)/.exec(preludio)?.[1]?.toLowerCase();
        if (regla !== 'media' && regla !== 'supports') fuera(`la regla @${regla ?? '?'} (solo @media y @supports)`);
        salida += `${preludio}{${procesar(interior)}}`;
      } else {
        if (!preludio) fuera('regla sin selector');
        if (interior.includes('{')) fuera('CSS anidado');
        salida += `${dividirSelectores(preludio).map(selector).join(',')}{${interior.trim()}}`;
      }
      i = cierra + 1;
    }
    return salida;
  };
  // Una regla @ sin bloque (p. ej. «@import x;», «@charset») no está permitida.
  if (/@[\w-]+[^{]*;/.test(limpio.replace(/\{[^{}]*\}/g, '{}'))) fuera('reglas @ sin bloque (@import, @charset, @namespace…)');
  return procesar(limpio);
}

/** Devuelve el SVG listo para `set:html`. Lanza Error si el contenido no cumple las reglas. */
export function prepararSvg(raw: string, o: OpcionesSvg): string {
  if (!o.alt || !o.alt.trim()) throw new Error(`<Figura>: falta «alt» (texto funcional) para «${o.prefijo}».`);
  const donde = `<Figura> «${o.prefijo}»`;
  let svg = raw
    .replace(/^﻿/, '')
    .replace(/<\?xml[\s\S]*?\?>/gi, '')
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .trim();

  const prohibido = problemaEnEtiquetas(svg) ?? (/<!\[CDATA\[/i.test(svg.replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, '')) ? 'secciones CDATA fuera de <style>' : null);
  if (prohibido) {
    throw new Error(`${donde}: el SVG contiene ${prohibido}, que no está permitido (contratos §7).`);
  }

  const raiz = /<svg\b((?:"[^"]*"|'[^']*'|[^'">])*)>/i.exec(svg);
  if (!raiz) throw new Error(`${donde}: el archivo no contiene un elemento <svg>.`);

  const p = prefijoSeguro(o.prefijo);
  const ambito = `mx-svg-${p}`;

  // Atributos del <svg> raíz.
  const attrs: [string, string | null][] = [];
  let ancho: string | null = null;
  let alto: string | null = null;
  let clase = '';
  const fuente = (raiz[1] ?? '').replace(/\/\s*$/, '');
  ATRIBUTO.lastIndex = 0;
  let a: RegExpExecArray | null;
  while ((a = ATRIBUTO.exec(fuente))) {
    const nombre = a[1]!;
    const valor = a[2] ?? a[3] ?? a[4] ?? null;
    const n = nombre.toLowerCase();
    if (n === 'width') ancho = valor;
    if (n === 'height') alto = valor;
    if (n === 'class') {
      clase = valor ?? '';
      continue;
    }
    if (QUITAR_RAIZ.has(n)) continue;
    attrs.push([nombre, valor]);
  }
  const tieneViewBox = attrs.some(([n]) => n.toLowerCase() === 'viewbox');
  if (!tieneViewBox) {
    const w = ancho ? parseFloat(ancho) : NaN;
    const h = alto ? parseFloat(alto) : NaN;
    if (!(w > 0 && h > 0)) throw new Error(`${donde}: el <svg> necesita viewBox (o width y height numéricos).`);
    attrs.push(['viewBox', `0 0 ${w} ${h}`]);
  }
  const tieneEstilo = /<style\b/i.test(svg);
  const clases = [clase, o.clase, tieneEstilo ? ambito : ''].filter(Boolean).join(' ');
  const apertura =
    '<svg' +
    attrs.map(([n, v]) => (v === null ? ` ${n}` : ` ${n}="${v.replace(/"/g, '&quot;')}"`)).join('') +
    (clases ? ` class="${escaparHtml(clases)}"` : '') +
    ` role="img" aria-label="${escaparHtml(o.alt.trim())}" focusable="false">`;
  svg = svg.slice(0, raiz.index) + apertura + svg.slice(raiz.index + raiz[0].length);

  // Id internos.
  const ids = new Set<string>();
  for (const m of svg.matchAll(/\sid\s*=\s*(["'])([^"']+)\1/g)) ids.add(m[2]!);
  const ren = (id: string) => (ids.has(id) ? `${p}-${id}` : id);

  // <style>: limitado a la figura. El contenido se decodifica como lo haría el analizador HTML
  // (las referencias de carácter cuentan dentro de un SVG en línea) y se vuelve a escapar.
  if (tieneEstilo) {
    svg = svg.replace(/<style\b([^>]*)>([\s\S]*?)<\/style\s*>/gi, (_t, attrsEstilo: string, cuerpo: string) => {
      const cdata = /^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/.exec(cuerpo);
      if (!cdata && /<!\[CDATA\[/i.test(cuerpo)) throw new Error(`${donde}: <style> con CDATA mal formado.`);
      const css = cdata ? (cdata[1] ?? '') : decodificarEntidades(cuerpo);
      const seguro = aislarCss(css, `.${ambito}`, ren, donde).replace(/&/g, '&amp;').replace(/</g, '&lt;');
      return `<style${attrsEstilo}>${seguro}</style>`;
    });
    if (/<style\b/i.test(svg.replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, ''))) {
      throw new Error(`${donde}: <style> sin cerrar.`);
    }
  }

  if (ids.size > 0) {
    svg = svg
      .replace(/(\sid\s*=\s*)(["'])([^"']+)\2/g, (_t, pre: string, q: string, id: string) => `${pre}${q}${ren(id)}${q}`)
      .replace(/url\(\s*(["']?)#([^)"'\s]+)\1\s*\)/g, (_t, q: string, id: string) => `url(${q}#${ren(id)}${q})`)
      .replace(/((?:xlink:)?href\s*=\s*)(["'])#([^"']+)\2/g, (_t, pre: string, q: string, id: string) => `${pre}${q}#${ren(id)}${q}`)
      .replace(
        /(aria-(?:labelledby|describedby)\s*=\s*)(["'])([^"']+)\2/g,
        (_t, pre: string, q: string, lista: string) => `${pre}${q}${lista.split(/\s+/).map(ren).join(' ')}${q}`,
      );
  }
  return svg;
}
