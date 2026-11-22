/**
 * PDF de las fichas (tras el build): por cada dist/recursos/fichas/<slug>/index.html genera
 * dist/recursos/fichas/<slug>.pdf en tamaño Carta, con los estilos de impresión de la página.
 *
 *   node scripts/fichas-pdf.ts [--dist dist] [--solo <slug>] [--margen 12mm]
 *   npm run fichas:pdf
 *
 * Usa un servidor estático propio sobre dist (las rutas /_astro/… necesitan http) y Chromium de Playwright.
 * Avisa si el PDF pesa más de 300 KB o si tiene más páginas que las declaradas por la página
 * (<meta name="ficha:paginas" content="1"> o data-paginas="1" en el HTML).
 * Código de salida: 0 bien (también si no hay fichas publicadas) · 1 algún PDF falló.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { servirEstatico } from './captura.ts';

const RAIZ_REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LIMITE_BYTES = 300 * 1024;

export interface FichaPdf {
  slug: string;
  pdf: string;
  bytes: number;
  paginas: number;
  paginasDeclaradas: number | null;
  avisos: string[];
}

/** Fichas publicadas en dist (carpetas con index.html). */
export function fichasEnDist(dist: string): string[] {
  const dir = path.join(dist, 'recursos', 'fichas');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((s) => existsSync(path.join(dir, s, 'index.html')) && statSync(path.join(dir, s)).isDirectory())
    .sort();
}

/** Cuenta páginas de un PDF (objetos /Type /Page). Suficiente para PDFs de Chromium. */
export function contarPaginasPdf(pdf: Buffer): number {
  const t = pdf.toString('latin1');
  return (t.match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []).length;
}

export function paginasDeclaradas(html: string): number | null {
  const m = /<meta\s+name=["']ficha:paginas["']\s+content=["'](\d)["']/i.exec(html) ?? /<(?:article|main)\b[^>]*\bdata-paginas=["'](\d)["']/.exec(html);
  return m ? Number(m[1]) : null;
}

export async function generarFichas(dist: string, op: { solo?: string | undefined; margen?: string | undefined } = {}): Promise<{ hechas: FichaPdf[]; fallos: string[] }> {
  const slugs = fichasEnDist(dist).filter((s) => !op.solo || s === op.solo);
  const hechas: FichaPdf[] = [];
  const fallos: string[] = [];
  if (!slugs.length) return { hechas, fallos };
  const { chromium } = await import('@playwright/test');
  const servidor = await servirEstatico(dist);
  const navegador = await chromium.launch();
  try {
    const contexto = await navegador.newContext({ locale: 'es-VE', colorScheme: 'light', reducedMotion: 'reduce' });
    const pagina = await contexto.newPage();
    const margen = op.margen ?? '12mm';
    for (const slug of slugs) {
      const destino = path.join(dist, 'recursos', 'fichas', `${slug}.pdf`);
      try {
        const r = await pagina.goto(`${servidor.url}/recursos/fichas/${slug}/`, { waitUntil: 'networkidle' });
        if (r && r.status() >= 400) throw new Error(`respondió ${r.status()}`);
        await pagina.emulateMedia({ media: 'print', colorScheme: 'light' });
        await pagina.evaluate(() => document.fonts.ready.then(() => undefined));
        await pagina.pdf({
          path: destino,
          format: 'Letter',
          printBackground: true,
          preferCSSPageSize: true,
          margin: { top: margen, right: margen, bottom: margen, left: margen },
          tagged: true,
          outline: true,
        });
        const buf = readFileSync(destino);
        const paginas = contarPaginasPdf(buf);
        const declaradas = paginasDeclaradas(readFileSync(path.join(dist, 'recursos', 'fichas', slug, 'index.html'), 'utf8'));
        const avisos: string[] = [];
        if (buf.length > LIMITE_BYTES) avisos.push(`pesa ${Math.round(buf.length / 1024)} KB (máximo 300 KB)`);
        if (declaradas !== null && paginas > declaradas) avisos.push(`tiene ${paginas} página(s) y la ficha declara ${declaradas}`);
        hechas.push({ slug, pdf: path.relative(dist, destino), bytes: buf.length, paginas, paginasDeclaradas: declaradas, avisos });
      } catch (e) {
        fallos.push(`${slug}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  } finally {
    await navegador.close();
    await servidor.cerrar();
  }
  return { hechas, fallos };
}

function opcion(args: string[], nombre: string): string | undefined {
  const i = args.indexOf(nombre);
  return i >= 0 ? args[i + 1] : undefined;
}

export async function main(args: string[]): Promise<number> {
  const dist = path.resolve(opcion(args, '--dist') ?? path.join(RAIZ_REPO, 'dist'));
  if (!existsSync(dist)) {
    console.error(`✖ No existe ${dist}: ejecuta npm run build primero`);
    return 1;
  }
  const solo = opcion(args, '--solo');
  if (!fichasEnDist(dist).length) {
    console.log('ℹ No hay fichas publicadas en dist/recursos/fichas: no se genera ningún PDF.');
    return 0;
  }
  try {
    const { hechas, fallos } = await generarFichas(dist, { solo, margen: opcion(args, '--margen') });
    for (const h of hechas) {
      console.log(`${h.avisos.length ? '⚠' : '✔'} ${h.pdf} · ${h.paginas} pág. · ${Math.round(h.bytes / 1024)} KB`);
      for (const a of h.avisos) console.log(`   ⚠ ${a}`);
    }
    for (const f of fallos) console.log(`✖ ${f}`);
    if (solo && !hechas.length && !fallos.length) console.log(`✖ No existe la ficha ${solo} en dist`);
    console.log(`\n${fallos.length ? '✖' : '✔'} ${hechas.length} PDF generado(s), ${fallos.length} fallo(s)`);
    return fallos.length || (solo && !hechas.length) ? 1 : 0;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(`✖ ${msg}`);
    if (/Executable doesn't exist|browserType\.launch/.test(msg)) console.error('  Instala el navegador: npx playwright install chromium');
    return 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main(process.argv.slice(2));
