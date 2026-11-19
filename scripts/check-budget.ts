/**
 * Presupuesto de peso por página (gzip), sobre dist:
 *   JS  ≤ 25 KB en lecciones, ≤ 45 KB en simuladores e inicio (que tiene simulador); otras páginas: aviso > 45 KB
 *   CSS ≤ 35 KB en todas las páginas
 * Cuenta los <script src> internos y su grafo de import estáticos (+ modulepreload), los <script> en línea
 * ejecutables, las hojas de estilo enlazadas y los <style>. Los import() dinámicos se informan aparte.
 *
 *   node scripts/check-budget.ts [dist] [--json] [--todas]
 *   npm run qa:peso
 * Código de salida: 0 dentro del presupuesto · 1 alguna página lo supera · 2 sin dist.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { atributosDe, listarHtml, urlDeArchivo } from './check-links.ts';

const RAIZ_REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KB = 1024;

export type TipoPagina = 'leccion' | 'simulador' | 'inicio' | 'calculadora' | 'otra';
export const LIMITES: Record<TipoPagina, { js: number; css: number; estricto: boolean }> = {
  leccion: { js: 25 * KB, css: 35 * KB, estricto: true },
  simulador: { js: 45 * KB, css: 35 * KB, estricto: true },
  inicio: { js: 45 * KB, css: 35 * KB, estricto: true },
  calculadora: { js: 45 * KB, css: 35 * KB, estricto: false },
  otra: { js: 45 * KB, css: 35 * KB, estricto: false },
};

export interface MedidaPagina {
  pagina: string;
  tipo: TipoPagina;
  js: number;
  jsDiferido: number;
  css: number;
  archivosJs: string[];
  archivosCss: string[];
  faltan: string[];
}

export function tipoDePagina(url: string): TipoPagina {
  if (url === '/') return 'inicio';
  if (/^\/cursos\/[^/]+\/(?!ejercicios\/)[^/]+\/$/.test(url)) return 'leccion';
  if (/^\/simuladores\/[^/]+\/$/.test(url)) return 'simulador';
  if (/^\/calculadoras\/[^/]+\/$/.test(url)) return 'calculadora';
  return 'otra';
}

const cacheGz = new Map<string, number>();
function gz(archivo: string): number {
  let v = cacheGz.get(archivo);
  if (v === undefined) {
    v = gzipSync(readFileSync(archivo)).length;
    cacheGz.set(archivo, v);
  }
  return v;
}
const gzTexto = (s: string) => (s.trim() ? gzipSync(Buffer.from(s)).length : 0);

/**
 * Archivo de dist al que apunta `href` (relativo a la página o módulo `base`), o null si es externo.
 * Si la URL está mal codificada o sale de dist, la anota en `faltan` y devuelve null (no lanza).
 */
export function archivoDeUrl(dist: string, base: string, href: string, faltan?: string[]): string | null {
  if (/^(https?:)?\/\//.test(href) || /^(data|blob):/.test(href)) return null;
  let ruta: string;
  try {
    ruta = decodeURIComponent(new URL(href, `https://x${base}`).pathname);
  } catch {
    faltan?.push(`${href} (URL mal codificada)`);
    return null;
  }
  const f = path.join(dist, ...ruta.split('/').filter(Boolean));
  const rel = path.relative(path.resolve(dist), path.resolve(f));
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    faltan?.push(`${href} (fuera de dist)`);
    return null;
  }
  return f;
}

/** Importaciones estáticas y dinámicas de un módulo ES (salida de Vite, minificada o no). */
export function importsDe(codigo: string): { estaticos: string[]; dinamicos: string[] } {
  const estaticos = new Set<string>();
  const dinamicos = new Set<string>();
  for (const m of codigo.matchAll(/(?:^|[;\s{}])(?:import|export)\s*(?:[\w$*{}\s,]+?\s*from\s*)?["']([^"']+)["']/g)) if (m[1]) estaticos.add(m[1]);
  // import("x"), import('x') e import(`x`) (Vite minificado usa comillas invertidas); se ignoran plantillas con ${…}.
  for (const m of codigo.matchAll(/\bimport\s*\(\s*(["'`])([^"'`$]+)\1\s*\)/g)) if (m[2]) dinamicos.add(m[2]);
  return { estaticos: [...estaticos], dinamicos: [...dinamicos].filter((d) => !estaticos.has(d)) };
}

export function medirPagina(dist: string, archivo: string): MedidaPagina {
  const pagina = urlDeArchivo(dist, archivo);
  const html = readFileSync(archivo, 'utf8');
  const js = new Set<string>();
  const diferidos = new Set<string>();
  const css = new Set<string>();
  const faltan: string[] = [];
  let jsLinea = 0;
  let cssLinea = 0;

  const visitarModulo = (f: string, destino: Set<string>) => {
    if (destino.has(f) || (destino === diferidos && js.has(f))) return;
    if (!existsSync(f)) {
      faltan.push(path.relative(dist, f));
      return;
    }
    destino.add(f);
    const urlModulo = `/${path.relative(dist, f).split(path.sep).join('/')}`;
    const { estaticos, dinamicos } = importsDe(readFileSync(f, 'utf8'));
    for (const i of estaticos) {
      const g = archivoDeUrl(dist, urlModulo, i, faltan);
      if (g && /\.m?js$/.test(g)) visitarModulo(g, destino);
    }
    for (const i of dinamicos) {
      const g = archivoDeUrl(dist, urlModulo, i, faltan);
      if (g && /\.m?js$/.test(g)) visitarModulo(g, diferidos);
    }
  };

  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const at = atributosDe(m[1] ?? '');
    const tipo = (at.get('type') ?? '').toLowerCase();
    if (tipo && !['module', 'text/javascript', 'application/javascript'].includes(tipo)) continue; // JSON, ld+json…
    const src = at.get('src');
    if (src) {
      const f = archivoDeUrl(dist, pagina, src, faltan);
      if (f) visitarModulo(f, js);
    } else {
      const codigo = m[2] ?? '';
      jsLinea += gzTexto(codigo);
      for (const i of importsDe(codigo).estaticos) {
        const f = archivoDeUrl(dist, pagina, i, faltan);
        if (f && /\.m?js$/.test(f)) visitarModulo(f, js);
      }
      for (const i of importsDe(codigo).dinamicos) {
        const f = archivoDeUrl(dist, pagina, i, faltan);
        if (f && /\.m?js$/.test(f)) visitarModulo(f, diferidos);
      }
    }
  }
  for (const m of html.matchAll(/<link\b([^>]*)>/gi)) {
    const at = atributosDe(m[1] ?? '');
    const rel = at.get('rel') ?? '';
    const href = at.get('href');
    if (!href) continue;
    const f = archivoDeUrl(dist, pagina, href, faltan);
    if (!f) continue;
    if (/\bmodulepreload\b/.test(rel)) visitarModulo(f, js);
    else if (/\bstylesheet\b/.test(rel)) {
      if (existsSync(f)) css.add(f);
      else faltan.push(path.relative(dist, f));
    }
  }
  for (const m of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) cssLinea += gzTexto(m[1] ?? '');
  for (const f of js) diferidos.delete(f);

  const suma = (s: Set<string>) => [...s].reduce((t, f) => t + gz(f), 0);
  return {
    pagina,
    tipo: tipoDePagina(pagina),
    js: suma(js) + jsLinea,
    jsDiferido: suma(diferidos),
    css: suma(css) + cssLinea,
    archivosJs: [...js].map((f) => path.relative(dist, f)),
    archivosCss: [...css].map((f) => path.relative(dist, f)),
    faltan,
  };
}

export interface ResultadoPresupuesto {
  medidas: MedidaPagina[];
  errores: string[];
  avisos: string[];
}

export function revisarPresupuesto(dist: string): ResultadoPresupuesto {
  cacheGz.clear();
  const medidas = listarHtml(dist)
    .filter((f) => !f.includes(`${path.sep}pagefind${path.sep}`))
    .map((f) => medirPagina(dist, f));
  const errores: string[] = [];
  const avisos: string[] = [];
  for (const m of medidas) {
    const l = LIMITES[m.tipo];
    if (m.js > l.js) (l.estricto ? errores : avisos).push(`${m.pagina}: JS ${kb(m.js)} supera ${kb(l.js)} (${m.tipo})`);
    // En la página del simulador el presupuesto incluye el motor diferido (arquitectura §10: ≤ 45 KB en total).
    else if (m.tipo === 'simulador' && m.js + m.jsDiferido > l.js)
      errores.push(`${m.pagina}: JS ${kb(m.js)} + diferido ${kb(m.jsDiferido)} supera ${kb(l.js)} (simulador)`);
    if (m.css > l.css) errores.push(`${m.pagina}: CSS ${kb(m.css)} supera ${kb(l.css)}`);
    for (const f of m.faltan) errores.push(`${m.pagina}: falta el recurso ${f}`);
  }
  return { medidas, errores, avisos };
}

export const kb = (b: number) => `${(b / KB).toFixed(1).replace('.', ',')} KB`;

export function main(args: string[]): number {
  const dist = path.resolve(args.find((a) => !a.startsWith('--')) ?? path.join(RAIZ_REPO, 'dist'));
  if (!existsSync(dist)) {
    console.error(`✖ No existe ${dist}: ejecuta npm run build primero`);
    return 2;
  }
  const r = revisarPresupuesto(dist);
  if (args.includes('--json')) {
    console.log(JSON.stringify(r, null, 2));
    return r.errores.length ? 1 : 0;
  }
  const filas = [...r.medidas].sort((a, b) => b.js - a.js || b.css - a.css);
  const mostrar = args.includes('--todas') ? filas : filas.slice(0, 15);
  const ancho = Math.min(70, Math.max(...mostrar.map((m) => m.pagina.length), 6));
  console.log(`${'Página'.padEnd(ancho)}  ${'JS'.padStart(9)}  ${'diferido'.padStart(9)}  ${'CSS'.padStart(9)}  tipo`);
  for (const m of mostrar) {
    const l = LIMITES[m.tipo];
    const mal = m.js > l.js || m.css > l.css;
    console.log(
      `${mal ? '✖' : '✔'} ${m.pagina.slice(0, ancho - 2).padEnd(ancho - 2)}  ${kb(m.js).padStart(9)}  ${kb(m.jsDiferido).padStart(9)}  ${kb(m.css).padStart(9)}  ${m.tipo} (≤ ${kb(l.js)} JS)`,
    );
  }
  if (filas.length > mostrar.length) console.log(`  … ${filas.length - mostrar.length} página(s) más (usa --todas)`);
  for (const a of r.avisos) console.log(`⚠ ${a}`);
  for (const e of r.errores) console.log(`✖ ${e}`);
  const resumen = `${r.medidas.length} página(s) · ${r.errores.length} problema(s) · ${r.avisos.length} aviso(s)`;
  console.log(r.errores.length ? `\n✖ ${resumen}` : `\n✔ ${resumen}`);
  return r.errores.length ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
