/**
 * Utilidades de las pruebas e2e: URL del sitemap, errores de consola, peticiones a terceros.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Locator, Page, Request } from '@playwright/test';

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DIST = path.join(RAIZ, 'dist');

/** Rutas (/…/) de todos los sitemap-*.xml de dist (sin el índice). Vacío si no hay build. */
export function rutasDelSitemap(dist = DIST): string[] {
  if (!existsSync(dist)) return [];
  const rutas = new Set<string>();
  for (const f of readdirSync(dist)) {
    if (!/^sitemap-(?!index).*\.xml$/.test(f)) continue;
    const xml = readFileSync(path.join(dist, f), 'utf8');
    for (const m of xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)) {
      try {
        rutas.add(new URL(m[1]!).pathname);
      } catch {
        /* URL inválida en el sitemap: la detecta otra prueba */
      }
    }
  }
  return [...rutas].sort();
}

/** Primera ruta de lección publicada (/cursos/<modulo>/<leccion>/), si la hay. */
export function primeraLeccion(rutas = rutasDelSitemap()): string | undefined {
  return rutas.find((r) => /^\/cursos\/[^/]+\/(?!ejercicios\/)[^/]+\/$/.test(r));
}

/** Recoge errores de consola y de página (excepciones no capturadas). */
export function vigilarErrores(page: Page): string[] {
  const errores: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errores.push(`console.error: ${m.text()}`);
  });
  page.on('pageerror', (e) => errores.push(`excepción: ${e.message}`));
  return errores;
}

/** Recoge peticiones a hosts distintos del servidor local (el sitio no hace peticiones a terceros). */
export function vigilarTerceros(page: Page): string[] {
  const terceros: string[] = [];
  page.on('request', (r: Request) => {
    const u = new URL(r.url());
    if (/^(data|blob|about):/.test(r.url())) return;
    if (!['localhost', '127.0.0.1'].includes(u.hostname)) terceros.push(r.url());
  });
  return terceros;
}

/** Instantánea de localStorage (para comprobar persistencia). */
export async function almacenamiento(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() => {
    const o: Record<string, string> = {};
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k !== null) o[k] = localStorage.getItem(k) ?? '';
      }
    } catch {
      /* sin almacenamiento */
    }
    return o;
  });
}

/** Región del quiz: sección (o el propio elemento) con el encabezado «Autoevaluación». */
export function regionQuiz(page: Page): Locator {
  return page
    .locator('section, form, [role="region"], quiz-leccion, [data-quiz]')
    .filter({ has: page.getByRole('heading', { name: /autoevaluaci[oó]n/i }) })
    .first();
}

const COMPROBAR = /^\s*comprobar\s*$/i;

/**
 * UNA pregunta de opciones del quiz: el elemento de lista que contiene sus propios radios o casillas
 * y exactamente UN botón «Comprobar» (cada pregunta tiene el suyo y su propia zona aria-live).
 * Así la opción marcada, el botón pulsado y la respuesta leída son de la misma pregunta,
 * aunque la primera pregunta del quiz sea numérica, de ordenar o de relacionar.
 * Devuelve null si no hay ninguna (quiz sin integrar o sin preguntas de opciones).
 */
export async function preguntaDeOpciones(page: Page, quiz: Locator): Promise<Locator | null> {
  // Los botones «Comprobar» aparecen cuando el quiz se activa con JS.
  await quiz
    .getByRole('button', { name: COMPROBAR })
    .first()
    .waitFor({ state: 'visible', timeout: 5_000 })
    .catch(() => undefined);
  const candidatas = quiz
    .getByRole('listitem')
    .filter({ has: page.getByRole('radio').or(page.getByRole('checkbox')) })
    .filter({ has: page.getByRole('button', { name: COMPROBAR }) });
  const n = await candidatas.count();
  for (let i = 0; i < n; i++) {
    const c = candidatas.nth(i);
    if ((await c.getByRole('button', { name: COMPROBAR }).count()) === 1) return c;
  }
  return null;
}

/** Marca la primera opción de la pregunta y pulsa SU botón «Comprobar». */
export async function responderPregunta(pregunta: Locator): Promise<void> {
  await pregunta.scrollIntoViewIfNeeded();
  await pregunta.getByRole('radio').or(pregunta.getByRole('checkbox')).first().check();
  await pregunta.getByRole('button', { name: COMPROBAR }).click();
}

/** Zona de resultado (aria-live) de ESA pregunta. */
export function resultadoDe(pregunta: Locator): Locator {
  return pregunta.getByRole('status').or(pregunta.locator('[aria-live]')).first();
}

/** Veredicto de una pregunta respondida: solo «Correcto» o «Incorrecto» (no los avisos de «responde antes de comprobar»). */
export const VEREDICTO = /\b(?:Correcto|Incorrecto)\b/;
