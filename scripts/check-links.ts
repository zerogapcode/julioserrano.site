/**
 * Enlaces internos de dist: cada href/src interno de dist/**\/*.html debe existir, incluidas las anclas #id.
 *
 *   node scripts/check-links.ts [dist] [--json]
 *   npm run qa:enlaces
 *
 * Interno = ruta relativa, ruta absoluta (/…) o https://julioserrano.site/…; lo externo lo revisa lychee.
 * Un enlace a /recursos/fichas/<slug>.pdf cuya página HTML existe es un aviso (el PDF lo genera fichas:pdf).
 * Código de salida: 0 sin enlaces rotos · 1 con enlaces rotos · 2 sin dist.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ_REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SITIO = 'https://julioserrano.site';

export interface Problema {
  pagina: string;
  url: string;
  motivo: string;
}
export interface ResultadoEnlaces {
  paginas: number;
  enlaces: number;
  rotos: Problema[];
  avisos: Problema[];
}

export function listarHtml(dir: string): string[] {
  const out: string[] = [];
  const pila = [dir];
  while (pila.length) {
    const d = pila.pop()!;
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) pila.push(p);
      else if (e.name.endsWith('.html')) out.push(p);
    }
  }
  return out.sort();
}

/** URL pública de un archivo HTML de dist («x/index.html» → «/x/»). */
export function urlDeArchivo(dist: string, archivo: string): string {
  const rel = path.relative(dist, archivo).split(path.sep).join('/');
  if (rel === 'index.html') return '/';
  if (rel.endsWith('/index.html')) return `/${rel.slice(0, -'index.html'.length)}`;
  return `/${rel}`;
}

/** Quita comentarios y el contenido de <script>, <style> y <template> (conserva las etiquetas de apertura). */
export function limpiarHtml(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/(<script\b[^>]*>)[\s\S]*?(<\/script>)/gi, '$1$2')
    .replace(/(<style\b[^>]*>)[\s\S]*?(<\/style>)/gi, '$1$2')
    .replace(/(<template\b[^>]*>)[\s\S]*?(<\/template>)/gi, '$1$2');
}

const RE_ETIQUETA = /<([a-zA-Z][\w:-]*)\b((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
const RE_ATRIBUTO = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;

export function atributosDe(cadena: string): Map<string, string> {
  const m = new Map<string, string>();
  for (const a of cadena.matchAll(RE_ATRIBUTO)) m.set(a[1]!.toLowerCase(), decodificarEntidades(a[2] ?? a[3] ?? a[4] ?? ''));
  return m;
}

function decodificarEntidades(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_t, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_t, n: string) => String.fromCodePoint(parseInt(n, 16)));
}

/** ids (y name de <a>) de una página. */
export function idsDe(html: string): Set<string> {
  const ids = new Set<string>();
  for (const t of limpiarHtml(html).matchAll(RE_ETIQUETA)) {
    const at = atributosDe(t[2] ?? '');
    const id = at.get('id');
    if (id) ids.add(id);
    if (t[1]!.toLowerCase() === 'a' && at.get('name')) ids.add(at.get('name')!);
  }
  return ids;
}

/** URLs que referencia una página (href, src, srcset, poster, action, xlink:href, og:image…). */
export function urlsDe(html: string): string[] {
  const out: string[] = [];
  for (const t of limpiarHtml(html).matchAll(RE_ETIQUETA)) {
    const etiqueta = t[1]!.toLowerCase();
    const at = atributosDe(t[2] ?? '');
    if (etiqueta === 'link') {
      const rel = at.get('rel') ?? '';
      if (/\b(preconnect|dns-prefetch)\b/.test(rel)) continue;
    }
    if (etiqueta === 'meta') {
      const prop = at.get('property') ?? at.get('name') ?? '';
      if (/^(og:image|og:url|twitter:image)$/.test(prop) && at.get('content')) out.push(at.get('content')!);
      continue;
    }
    if (etiqueta === 'base') continue;
    for (const k of ['href', 'src', 'poster', 'action', 'xlink:href', 'data']) {
      const v = at.get(k);
      if (v !== undefined && !(k === 'data' && etiqueta !== 'object')) out.push(v);
    }
    for (const k of ['srcset', 'imagesrcset']) {
      const v = at.get(k);
      if (v) for (const parte of v.split(',')) {
        const u = parte.trim().split(/\s+/)[0];
        if (u) out.push(u);
      }
    }
  }
  return out;
}

const cacheIds = new Map<string, Set<string>>();
function idsDeArchivo(archivo: string): Set<string> {
  let s = cacheIds.get(archivo);
  if (!s) {
    s = idsDe(readFileSync(archivo, 'utf8'));
    cacheIds.set(archivo, s);
  }
  return s;
}

const esArchivo = (p: string) => existsSync(p) && statSync(p).isFile();

/** ¿`f` está dentro de `raiz` (o es la misma)? Evita «dist-revision» cuando la raíz es «dist». */
export function dentroDe(raiz: string, f: string): boolean {
  const rel = path.relative(path.resolve(raiz), path.resolve(f));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/** decodeURIComponent sin excepciones: null si la URL está mal codificada (p. ej., «%E0%A4%A»). */
export function decodificar(s: string): string | null {
  try {
    return decodeURIComponent(s);
  } catch {
    return null;
  }
}

/** Resuelve una ruta pública a un archivo de dist (o null). */
export function resolverRuta(dist: string, ruta: string): { archivo: string | null; sinBarra: boolean } {
  const p = decodificar(ruta) ?? ruta;
  const base = path.join(dist, ...p.split('/').filter(Boolean));
  if (!dentroDe(dist, base)) return { archivo: null, sinBarra: false };
  if (p.endsWith('/')) return { archivo: esArchivo(path.join(base, 'index.html')) ? path.join(base, 'index.html') : null, sinBarra: false };
  if (esArchivo(base)) return { archivo: base, sinBarra: false };
  if (esArchivo(path.join(base, 'index.html'))) return { archivo: path.join(base, 'index.html'), sinBarra: true };
  if (esArchivo(`${base}.html`)) return { archivo: `${base}.html`, sinBarra: false };
  return { archivo: null, sinBarra: false };
}

export function revisarEnlaces(dist: string, opciones: { sitio?: string } = {}): ResultadoEnlaces {
  const sitio = new URL(opciones.sitio ?? SITIO);
  const hosts = new Set([sitio.host, `www.${sitio.host}`]);
  cacheIds.clear();
  const res: ResultadoEnlaces = { paginas: 0, enlaces: 0, rotos: [], avisos: [] };
  for (const archivo of listarHtml(dist)) {
    res.paginas++;
    const pagina = urlDeArchivo(dist, archivo);
    const html = readFileSync(archivo, 'utf8');
    const vistos = new Set<string>();
    for (const crudo of urlsDe(html)) {
      const u = crudo.trim();
      if (!u || u === '#' || /^(mailto|tel|javascript|data|blob|about|sms):/i.test(u)) continue;
      if (vistos.has(u)) continue;
      vistos.add(u);
      let url: URL;
      try {
        url = new URL(u, new URL(pagina, sitio));
      } catch {
        res.rotos.push({ pagina, url: u, motivo: 'URL mal formada' });
        continue;
      }
      if (!/^https?:$/.test(url.protocol) || !hosts.has(url.host)) continue; // externo
      res.enlaces++;
      const ruta = decodificar(url.pathname);
      if (ruta === null) {
        res.rotos.push({ pagina, url: u, motivo: 'URL mal codificada' });
        continue;
      }
      const { archivo: destino, sinBarra } = resolverRuta(dist, url.pathname);
      if (!destino) {
        const ficha = /^\/recursos\/fichas\/([^/]+)\.pdf$/.exec(ruta);
        if (ficha && esArchivo(path.join(dist, 'recursos', 'fichas', ficha[1]!, 'index.html')))
          res.avisos.push({ pagina, url: u, motivo: 'PDF de ficha aún no generado (npm run fichas:pdf tras el build)' });
        else res.rotos.push({ pagina, url: u, motivo: 'no existe en dist' });
        continue;
      }
      if (sinBarra && destino.endsWith('index.html')) res.avisos.push({ pagina, url: u, motivo: 'falta la barra final (trailingSlash: always)' });
      const frag = url.hash.slice(1);
      if (frag && frag !== 'top' && destino.endsWith('.html')) {
        const id = decodificar(frag) ?? frag;
        if (!idsDeArchivo(destino).has(id)) res.rotos.push({ pagina, url: u, motivo: `no existe el ancla #${id} en ${urlDeArchivo(dist, destino)}` });
      }
    }
  }
  return res;
}

export function main(args: string[]): number {
  const dist = path.resolve(args.find((a) => !a.startsWith('--')) ?? path.join(RAIZ_REPO, 'dist'));
  if (!existsSync(dist)) {
    console.error(`✖ No existe ${dist}: ejecuta npm run build primero`);
    return 2;
  }
  const r = revisarEnlaces(dist);
  if (args.includes('--json')) {
    console.log(JSON.stringify(r, null, 2));
    return r.rotos.length ? 1 : 0;
  }
  const agrupar = (xs: Problema[]) => {
    const m = new Map<string, Problema[]>();
    for (const x of xs) m.set(x.pagina, [...(m.get(x.pagina) ?? []), x]);
    return m;
  };
  for (const [pagina, xs] of agrupar(r.rotos)) {
    console.log(`✖ ${pagina}`);
    for (const x of xs) console.log(`   ${x.url} — ${x.motivo}`);
  }
  for (const [pagina, xs] of agrupar(r.avisos)) {
    console.log(`⚠ ${pagina}`);
    for (const x of xs) console.log(`   ${x.url} — ${x.motivo}`);
  }
  const resumen = `${r.paginas} página(s) · ${r.enlaces} enlace(s) internos · ${r.rotos.length} roto(s) · ${r.avisos.length} aviso(s)`;
  console.log(r.rotos.length ? `\n✖ ${resumen}` : `\n✔ ${resumen}`);
  return r.rotos.length ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
