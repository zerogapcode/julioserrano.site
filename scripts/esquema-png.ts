/**
 * Vista previa de un esquema del DSL como PNG (para revisar a ojo solapamientos y legibilidad).
 *
 *   node scripts/esquema-png.ts entrada.esq salida.png
 *        [--estado '{"pulsados":["S2"],"energizados":["K1"]}'] [--titulo "…"]
 *        [--ancho 1000] [--escala 2] [--impresion] [--descripcion] [--movil]
 *   npm run esquema:png -- entrada.esq salida.png
 *
 * Renderiza la figura completa (mando + potencia + pie) con tokens.css, base.css (sin @import),
 * iec.css, los estilos de src/components/mdx/Esquema.astro y print.css en Chromium (Playwright), con el fondo
 * oscuro del sitio. Con --impresion emula @media print; con --movil usa una ventana de 360 px (como un
 * teléfono: la figura se desplaza de lado). Imprime errores y avisos del DSL.
 * Sale con código 1 si el esquema no es válido.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { figuraEsquema, type EstadoEsquema } from '../src/lib/ladder/index.ts';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

interface Args {
  entrada: string;
  salida: string;
  estado?: EstadoEsquema;
  titulo?: string;
  ancho: number;
  escala: number;
  impresion: boolean;
  descripcion: boolean;
  movil: boolean;
}

function leerArgs(argv: string[]): Args {
  const pos: string[] = [];
  const a: Partial<Args> = { ancho: 1000, escala: 2, impresion: false, descripcion: false, movil: false };
  for (let i = 0; i < argv.length; i++) {
    const x = argv[i] ?? '';
    const sig = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`Falta el valor de ${x}`);
      return v;
    };
    if (x === '--estado') a.estado = JSON.parse(sig()) as EstadoEsquema;
    else if (x === '--titulo') a.titulo = sig();
    else if (x === '--ancho') a.ancho = Number(sig());
    else if (x === '--escala') a.escala = Number(sig());
    else if (x === '--impresion') a.impresion = true;
    else if (x === '--descripcion') a.descripcion = true;
    else if (x === '--movil') {
      a.movil = true;
      a.ancho = 360;
    }
    else if (x.startsWith('--')) throw new Error(`Opción desconocida: ${x}`);
    else pos.push(x);
  }
  if (pos.length !== 2) {
    throw new Error('Uso: node scripts/esquema-png.ts entrada.esq salida.png [--estado JSON] [--titulo "…"] [--ancho 1000] [--escala 2] [--impresion] [--descripcion] [--movil]');
  }
  return { ...(a as Args), entrada: pos[0] ?? '', salida: pos[1] ?? '' };
}

/** CSS del sitio sin @import (las fuentes se cargan desde node_modules con @font-face). */
function css(): string {
  const leer = (f: string) => readFileSync(path.join(RAIZ, f), 'utf8');
  const sinImport = (t: string) => t.replace(/@import[^;]+;/g, '');
  const astro = leer('src/components/mdx/Esquema.astro');
  const figura = /<style is:global>([\s\S]*?)<\/style>/.exec(astro)?.[1] ?? '';
  const fuente = (familia: string, archivo: string, peso: number) => {
    const url = pathToFileURL(path.join(RAIZ, 'node_modules', '@fontsource', archivo)).href;
    return `@font-face{font-family:'${familia}';font-weight:${peso};font-style:normal;src:url('${url}') format('woff2');}`;
  };
  return [
    fuente('JetBrains Mono', 'jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2', 400),
    fuente('JetBrains Mono', 'jetbrains-mono/files/jetbrains-mono-latin-500-normal.woff2', 500),
    fuente('Barlow', 'barlow/files/barlow-latin-400-normal.woff2', 400),
    sinImport(leer('src/styles/tokens.css')),
    sinImport(leer('src/styles/base.css')),
    leer('src/styles/iec.css'),
    figura,
    existsSync(path.join(RAIZ, 'src/styles/print.css')) ? sinImport(leer('src/styles/print.css')) : '',
    'body{display:block;min-height:0;padding:24px 16px;}main{max-width:none;}',
  ].join('\n');
}

async function main(): Promise<void> {
  const a = leerArgs(process.argv.slice(2));
  const src = readFileSync(a.entrada, 'utf8');
  // Título: --titulo, si no el «titulo:» del esquema, si no el nombre del archivo.
  const r = figuraEsquema(src, {
    ...(a.titulo ? { titulo: a.titulo } : {}),
    tituloPorDefecto: path.basename(a.entrada).replace(/\.[^.]+$/, ''),
    ...(a.estado ? { estado: a.estado } : {}),
  });
  const titulo = r.titulo.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c] ?? c);
  for (const e of r.errores) console.error(`${a.entrada}:${e.linea}:${e.columna}: error: ${e.mensaje}`);
  for (const e of r.avisos) console.error(`${a.entrada}:${e.linea}:${e.columna}: aviso: ${e.mensaje}`);
  if (r.errores.length) {
    process.exitCode = 1;
    return;
  }
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${titulo}</title><style>${css()}</style></head><body><main>${r.html}</main></body></html>`;
  const dir = mkdtempSync(path.join(tmpdir(), 'esquema-png-'));
  const archivo = path.join(dir, 'esquema.html');
  writeFileSync(archivo, html);
  const { chromium } = await import('@playwright/test');
  const nav = await chromium.launch();
  try {
    const pag = await nav.newPage({ viewport: { width: a.ancho, height: 800 }, deviceScaleFactor: a.escala });
    if (a.impresion) await pag.emulateMedia({ media: 'print' });
    await pag.goto(pathToFileURL(archivo).href);
    await pag.evaluate(() => document.fonts.ready);
    // Ensancha la ventana para que quepa el SVG más ancho sin barra de desplazamiento.
    const ancho = await pag.evaluate(() => Math.max(0, ...[...document.querySelectorAll('figure.esquema svg')].map((s) => Number(s.getAttribute('width') ?? 0))));
    if (!a.movil && ancho + 120 > a.ancho) await pag.setViewportSize({ width: Math.ceil(ancho + 120), height: 800 });
    if (a.descripcion) await pag.evaluate(() => document.querySelectorAll('details').forEach((d) => d.setAttribute('open', '')));
    await pag.locator('figure.esquema').screenshot({ path: path.resolve(a.salida) });
    const medidas = await pag.evaluate(() =>
      [...document.querySelectorAll('figure.esquema svg')].map((s) => s.getAttribute('viewBox') ?? ''),
    );
    console.log(`${a.salida}: ${medidas.map((v) => `viewBox ${v}`).join(' · ')}${r.avisos.length ? ` · ${r.avisos.length} aviso(s)` : ''}`);
  } finally {
    await nav.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exitCode = 1;
});
