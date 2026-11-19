/**
 * Captura de pantalla de una página del sitio (para revisar visualmente sin abrir el navegador).
 *
 *   node scripts/captura.ts <url-o-ruta> <salida.png> [--movil] [--claro|--oscuro] [--selector "<css>"]
 *                           [--ancho 1280] [--visible] [--esperar 500] [--dist dist] [--movimiento-reducido]
 *   npm run captura -- /cursos/control/arranque-directo-con-retencion/ /tmp/leccion.png --movil
 *
 * Con una ruta (/…): usa http://localhost:4321 si `npm run preview` está corriendo; si no, sirve `dist`
 * con un servidor estático propio. Con una URL http(s) la abre tal cual.
 *   --movil      emula un Pixel 7 · --oscuro/--claro fuerza prefers-color-scheme
 *   --selector   captura solo ese elemento · --visible captura solo la ventana (no la página completa)
 */
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AddressInfo } from 'node:net';

const RAIZ_REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const URL_PREVIEW = 'http://localhost:4321';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json',
};

export interface Servidor {
  url: string;
  cerrar: () => Promise<void>;
}

/** Servidor estático mínimo sobre una carpeta (formato directory: /x/ → x/index.html). Sin dependencias. */
export function servirEstatico(dir: string, puerto = 0): Promise<Servidor> {
  const raiz = path.resolve(dir);
  const servidor: Server = createServer((req, res) => {
    let ruta = '/';
    try {
      ruta = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
    } catch {
      res.writeHead(400).end();
      return;
    }
    let f = path.join(raiz, ...ruta.split('/').filter(Boolean));
    // path.relative y no startsWith: con raíz «dist», «dist-revision» también empieza por «dist».
    const rel = path.relative(raiz, f);
    if (rel.startsWith('..') || path.isAbsolute(rel)) {
      res.writeHead(403).end();
      return;
    }
    if (existsSync(f) && statSync(f).isDirectory()) {
      if (!ruta.endsWith('/')) {
        res.writeHead(301, { Location: `${ruta}/` }).end();
        return;
      }
      f = path.join(f, 'index.html');
    } else if (!existsSync(f) && existsSync(`${f}.html`)) f = `${f}.html`;
    if (!existsSync(f) || !statSync(f).isFile()) {
      const p404 = path.join(raiz, '404.html');
      res.writeHead(404, { 'Content-Type': MIME['.html']! });
      if (existsSync(p404)) createReadStream(p404).pipe(res);
      else res.end('No encontrado');
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
    createReadStream(f).pipe(res);
  });
  return new Promise((resolve, reject) => {
    servidor.once('error', reject);
    servidor.listen(puerto, '127.0.0.1', () => {
      const { port } = servidor.address() as AddressInfo;
      resolve({
        url: `http://127.0.0.1:${port}`,
        cerrar: () => new Promise<void>((r) => servidor.close(() => r())),
      });
    });
  });
}

/** ¿Responde `npm run preview`? */
export async function previewActivo(url = URL_PREVIEW): Promise<boolean> {
  try {
    const r = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(800) });
    return r.status < 500;
  } catch {
    return false;
  }
}

/** Devuelve una base http para las rutas: preview si está activo; si no, dist servido localmente. */
export async function baseParaRutas(dist = path.join(RAIZ_REPO, 'dist')): Promise<Servidor> {
  if (await previewActivo()) return { url: URL_PREVIEW, cerrar: async () => {} };
  if (!existsSync(dist)) throw new Error(`No hay servidor en ${URL_PREVIEW} ni carpeta ${dist}: ejecuta npm run build (o npm run preview).`);
  return servirEstatico(dist);
}

export interface OpcionesCaptura {
  movil?: boolean | undefined;
  tema?: 'light' | 'dark' | undefined;
  selector?: string | undefined;
  ancho?: number | undefined;
  completa?: boolean | undefined;
  esperarMs?: number | undefined;
  movimientoReducido?: boolean | undefined;
  dist?: string | undefined;
}

export async function capturar(destino: string, salida: string, op: OpcionesCaptura = {}): Promise<string> {
  const { chromium, devices } = await import('@playwright/test');
  let servidor: Servidor | null = null;
  let url = destino;
  if (!/^https?:\/\//.test(destino)) {
    servidor = await baseParaRutas(op.dist);
    url = new URL(destino.startsWith('/') ? destino : `/${destino}`, servidor.url).href;
  }
  const navegador = await chromium.launch();
  try {
    const dispositivo = op.movil ? devices['Pixel 7'] : undefined;
    const contexto = await navegador.newContext({
      ...(dispositivo ?? { viewport: { width: op.ancho ?? 1280, height: 800 } }),
      ...(op.tema ? { colorScheme: op.tema } : {}),
      ...(op.movimientoReducido ? { reducedMotion: 'reduce' as const } : {}),
      locale: 'es-VE',
    });
    const pagina = await contexto.newPage();
    const r = await pagina.goto(url, { waitUntil: 'networkidle' });
    if (r && r.status() >= 400) throw new Error(`${url} respondió ${r.status()}`);
    await pagina.evaluate(() => document.fonts.ready.then(() => undefined));
    if (op.esperarMs) await pagina.waitForTimeout(op.esperarMs);
    mkdirSync(path.dirname(path.resolve(salida)), { recursive: true });
    if (op.selector) await pagina.locator(op.selector).first().screenshot({ path: salida });
    else await pagina.screenshot({ path: salida, fullPage: op.completa ?? true });
    return url;
  } finally {
    await navegador.close();
    await servidor?.cerrar();
  }
}

function opcion(args: string[], nombre: string): string | undefined {
  const i = args.indexOf(nombre);
  return i >= 0 ? args[i + 1] : undefined;
}

export async function main(args: string[]): Promise<number> {
  const conValor = ['--selector', '--ancho', '--esperar', '--dist'];
  const libres = args.filter((a, i) => !a.startsWith('--') && !conValor.includes(args[i - 1] ?? ''));
  const [destino, salida] = libres;
  if (!destino || !salida) {
    console.error('Uso: node scripts/captura.ts <url-o-ruta> <salida.png> [--movil] [--claro|--oscuro] [--selector "<css>"] [--visible]');
    return 2;
  }
  try {
    const url = await capturar(destino, salida, {
      movil: args.includes('--movil'),
      tema: args.includes('--oscuro') ? 'dark' : args.includes('--claro') ? 'light' : undefined,
      selector: opcion(args, '--selector'),
      ancho: opcion(args, '--ancho') ? Number(opcion(args, '--ancho')) : undefined,
      completa: !args.includes('--visible'),
      esperarMs: opcion(args, '--esperar') ? Number(opcion(args, '--esperar')) : undefined,
      movimientoReducido: args.includes('--movimiento-reducido'),
      dist: opcion(args, '--dist') ? path.resolve(opcion(args, '--dist')!) : undefined,
    });
    console.log(`✔ ${url} → ${salida}${args.includes('--movil') ? ' (Pixel 7)' : ''}`);
    return 0;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(`✖ ${msg}`);
    if (/Executable doesn't exist|browserType\.launch/.test(msg)) console.error('  Instala el navegador: npx playwright install chromium');
    return 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main(process.argv.slice(2));
