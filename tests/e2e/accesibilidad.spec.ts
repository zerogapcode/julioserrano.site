/**
 * Accesibilidad con axe (WCAG 2.0/2.1/2.2 A y AA) en TODAS las URL de dist/sitemap-*.xml,
 * más estados tras interactuar (quiz con retroalimentación, simulador en falla).
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { preguntaDeOpciones, primeraLeccion, regionQuiz, responderPregunta, resultadoDe, rutasDelSitemap, VEREDICTO } from './utilidades.ts';

const ETIQUETAS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const RUTAS = rutasDelSitemap();

async function analizar(page: Page, contexto: string): Promise<void> {
  const r = await new AxeBuilder({ page }).withTags(ETIQUETAS).analyze();
  const resumen = r.violations.map(
    (v) => `• [${v.impact ?? '—'}] ${v.id}: ${v.help}\n    ${v.nodes.slice(0, 5).map((n) => n.target.join(' ')).join('\n    ')}${v.nodes.length > 5 ? `\n    … y ${v.nodes.length - 5} más` : ''}`,
  );
  expect(r.violations, `${contexto}\n${resumen.join('\n')}`).toEqual([]);
}

test.describe('Accesibilidad (axe)', () => {
  if (!RUTAS.length) {
    test('sitemap disponible', () => {
      test.skip(true, 'No hay dist/sitemap-*.xml: ejecuta npm run build antes de las pruebas e2e');
    });
  }

  for (const ruta of RUTAS) {
    test(`axe ${ruta}`, async ({ page }) => {
      const r = await page.goto(ruta, { waitUntil: 'networkidle' });
      expect(r?.status(), `${ruta} no responde`).toBeLessThan(400);
      await analizar(page, ruta);
    });
  }

  // Páginas fuera del sitemap (noindex): búsqueda con resultados y filtros, y progreso.
  for (const ruta of ['/buscar/?q=retenci%C3%B3n', '/progreso/']) {
    test(`axe ${ruta} (fuera del sitemap)`, async ({ page }) => {
      const r = await page.goto(ruta, { waitUntil: 'networkidle' });
      expect(r?.status(), `${ruta} no responde`).toBeLessThan(400);
      if (ruta.startsWith('/buscar/')) await page.locator('pagefind-results').getByRole('link').first().waitFor({ timeout: 5_000 }).catch(() => undefined);
      await analizar(page, ruta);
    });
  }

  test('axe con la retroalimentación del quiz visible', async ({ page }) => {
    const leccion = primeraLeccion(RUTAS);
    test.skip(!leccion, 'No hay lecciones publicadas');
    await page.goto(leccion!);
    const q = regionQuiz(page);
    test.fixme((await q.count()) === 0, 'El quiz aún no está integrado');
    // Se analiza con el veredicto de ESA pregunta visible (opción, botón y resultado de la misma pregunta).
    const pregunta = await preguntaDeOpciones(page, q);
    test.fixme(pregunta === null, 'El quiz no tiene preguntas de opciones activas en esta lección');
    await responderPregunta(pregunta!);
    await expect(resultadoDe(pregunta!)).toContainText(VEREDICTO);
    await analizar(page, `${leccion} (quiz respondido)`);
  });

  test('axe con el simulador en falla', async ({ page }) => {
    const r = await page.goto('/simuladores/arranque-directo/');
    if (!r || r.status() >= 400) await page.goto('/');
    const falla = page.getByRole('button', { name: /sobrecarga|falla|t[ée]rmico/i }).first();
    test.fixme((await falla.count()) === 0, 'El simulador aún no está integrado');
    await falla.click();
    await page.waitForTimeout(500);
    await analizar(page, 'simulador en falla');
  });
});
