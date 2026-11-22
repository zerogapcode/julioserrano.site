/**
 * KaTeX en dist: ningún .katex-error, CSS de KaTeX presente donde hay fórmulas y una sola versión de
 * katex en node_modules (rehype-katex genera HTML para la versión que trae; si hay dos, el CSS no casa).
 *
 *   node scripts/check-katex.ts [dist] [--raiz <dir con node_modules>]
 *   npm run qa:katex
 * Código de salida: 0 bien · 1 errores · 2 sin dist.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { atributosDe, limpiarHtml, listarHtml, urlDeArchivo } from './check-links.ts';

const RAIZ_REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export interface ErrorKatex {
  pagina: string;
  mensaje: string;
}

/** Busca elementos con la clase katex-error (KaTeX con throwOnError:false) y restos de «ParseError». */
export function buscarErroresKatex(dist: string): { errores: ErrorKatex[]; paginasConFormulas: string[]; sinCss: string[] } {
  const errores: ErrorKatex[] = [];
  const paginasConFormulas: string[] = [];
  const sinCss: string[] = [];
  const cacheCss = new Map<string, boolean>();
  for (const archivo of listarHtml(dist)) {
    const html = readFileSync(archivo, 'utf8');
    const pagina = urlDeArchivo(dist, archivo);
    for (const m of html.matchAll(/<([a-z]+)\b([^>]*\bclass\s*=\s*["'][^"']*\bkatex-error\b[^"']*["'][^>]*)>([\s\S]*?)<\/\1>/gi)) {
      const titulo = atributosDe(m[2] ?? '').get('title') ?? '';
      errores.push({ pagina, mensaje: `${titulo || 'katex-error'} — «${(m[3] ?? '').replace(/<[^>]+>/g, '').slice(0, 80)}»` });
    }
    if (!errores.some((e) => e.pagina === pagina) && /KaTeX parse error|ParseError: KaTeX/.test(limpiarHtml(html)))
      errores.push({ pagina, mensaje: 'texto «KaTeX parse error» en la página' });
    if (!/class\s*=\s*["'][^"']*\bkatex\b/.test(html)) continue;
    paginasConFormulas.push(pagina);
    // ¿Alguna hoja de estilo (enlazada o en línea) trae las reglas de .katex?
    let tieneCss = /<style\b[^>]*>[^<]*\.katex\b/.test(html);
    for (const t of html.matchAll(/<link\b([^>]*)>/gi)) {
      if (tieneCss) break;
      const at = atributosDe(t[1] ?? '');
      if (!/\bstylesheet\b/.test(at.get('rel') ?? '')) continue;
      const href = at.get('href') ?? '';
      if (/^(https?:)?\/\//.test(href)) continue;
      const f = path.join(dist, ...new URL(href, `https://x${pagina}`).pathname.split('/').filter(Boolean));
      if (!cacheCss.has(f)) cacheCss.set(f, existsSync(f) && /\.katex\b/.test(readFileSync(f, 'utf8')));
      tieneCss = cacheCss.get(f) === true;
    }
    if (!tieneCss) sinCss.push(pagina);
  }
  return { errores, paginasConFormulas, sinCss };
}

/** Versiones de katex instaladas (versión → rutas). */
export function versionesKatex(raiz: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const vistos = new Set<string>();
  const revisar = (nm: string, profundidad: number) => {
    if (profundidad > 12 || vistos.has(nm) || !existsSync(nm)) return;
    vistos.add(nm);
    const pk = path.join(nm, 'katex', 'package.json');
    if (existsSync(pk)) {
      try {
        const d = JSON.parse(readFileSync(pk, 'utf8')) as { name?: string; version?: string };
        if (d.name === 'katex' && d.version) out.set(d.version, [...(out.get(d.version) ?? []), path.relative(raiz, path.dirname(pk))]);
      } catch {
        /* ignorar */
      }
    }
    let entradas: string[] = [];
    try {
      entradas = readdirSync(nm);
    } catch {
      entradas = [];
    }
    for (const e of entradas) {
      if (e.startsWith('.')) continue;
      if (e.startsWith('@')) {
        let subs: string[] = [];
        try {
          subs = readdirSync(path.join(nm, e));
        } catch {
          subs = [];
        }
        for (const s of subs) revisar(path.join(nm, e, s, 'node_modules'), profundidad + 1);
      } else revisar(path.join(nm, e, 'node_modules'), profundidad + 1);
    }
  };
  revisar(path.join(raiz, 'node_modules'), 0);
  return out;
}

export function main(args: string[]): number {
  const i = args.indexOf('--raiz');
  const raiz = path.resolve(i >= 0 ? (args[i + 1] ?? RAIZ_REPO) : RAIZ_REPO);
  const dist = path.resolve(args.find((a, j) => !a.startsWith('--') && args[j - 1] !== '--raiz') ?? path.join(raiz, 'dist'));
  if (!existsSync(dist)) {
    console.error(`✖ No existe ${dist}: ejecuta npm run build primero`);
    return 2;
  }
  let ok = true;
  const { errores, paginasConFormulas, sinCss } = buscarErroresKatex(dist);
  for (const e of errores) console.log(`✖ ${e.pagina}: ${e.mensaje}`);
  for (const p of sinCss) console.log(`✖ ${p}: tiene fórmulas KaTeX pero ninguna hoja de estilo con las reglas .katex`);
  if (errores.length || sinCss.length) ok = false;
  const versiones = versionesKatex(raiz);
  if (versiones.size === 0) console.log('⚠ No se encontró katex en node_modules (¿falta npm ci?)');
  else if (versiones.size > 1) {
    ok = false;
    console.log('✖ Hay varias versiones de katex instaladas (fija katex@0.16.x en package.json):');
    for (const [v, rutas] of versiones) console.log(`   ${v}: ${rutas.join(', ')}`);
  }
  const v = [...versiones.keys()].join(', ') || '—';
  console.log(
    ok
      ? `✔ KaTeX: ${paginasConFormulas.length} página(s) con fórmulas, sin errores · katex ${v}`
      : `\n✖ KaTeX: ${errores.length} error(es), ${sinCss.length} página(s) sin CSS · versiones: ${v}`,
  );
  return ok ? 0 : 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
