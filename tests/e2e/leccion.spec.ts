/**
 * Lección: el quiz responde con retroalimentación y el progreso persiste tras recargar.
 * Se usa la primera lección publicada del sitemap; los pasos que dependen de piezas aún no
 * integradas (quiz, progreso) se marcan fixme en tiempo de ejecución.
 */
import { expect, test, type Page } from '@playwright/test';
import {
  almacenamiento,
  preguntaDeOpciones,
  primeraLeccion,
  regionQuiz,
  responderPregunta,
  resultadoDe,
  VEREDICTO,
  vigilarErrores,
} from './utilidades.ts';

const LECCION = primeraLeccion();

/** Valor de localStorage sin `ultima.at` (hora de la última visita, que se actualiza en cada carga). */
function sinHoraDeVisita(v: string | undefined): string | undefined {
  if (v === undefined) return v;
  try {
    const o = JSON.parse(v) as { ultima?: { at?: unknown } } | null;
    if (o && typeof o === 'object' && o.ultima && typeof o.ultima === 'object') delete o.ultima.at;
    return JSON.stringify(o);
  } catch {
    return v;
  }
}

async function abrirLeccion(page: Page): Promise<void> {
  test.skip(!LECCION, 'No hay lecciones publicadas en dist/sitemap-0.xml (npm run build)');
  const r = await page.goto(LECCION!);
  expect(r?.status()).toBeLessThan(400);
}

test.describe('Lección', () => {
  test('carga sin errores y con la estructura de la plantilla', async ({ page }) => {
    const errores = vigilarErrores(page);
    await abrirLeccion(page);
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 2, name: /por qué importa/i })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: /resumen/i })).toBeVisible();
    expect(errores, errores.join('\n')).toEqual([]);
  });

  test('el quiz da retroalimentación al responder', async ({ page }) => {
    await abrirLeccion(page);
    const q = regionQuiz(page);
    test.fixme((await q.count()) === 0, 'El quiz (Autoevaluación) aún no está integrado en la lección');
    // Opción, botón y resultado de la MISMA pregunta (cada una tiene su «Comprobar» y su aria-live).
    const pregunta = await preguntaDeOpciones(page, q);
    test.fixme(pregunta === null, 'El quiz no tiene preguntas de opciones activas en esta lección');
    const resultado = resultadoDe(pregunta!);
    await expect(resultado).not.toContainText(VEREDICTO);
    await responderPregunta(pregunta!);
    await expect(resultado).toContainText(VEREDICTO);
  });

  test('el progreso persiste tras recargar', async ({ page }) => {
    await abrirLeccion(page);
    const antes = await almacenamiento(page);
    const q = regionQuiz(page);
    const completar = page.getByRole('button', { name: /marcar como (completada|vista)|complet/i }).first();
    const hayBoton = (await completar.count()) > 0;
    const pregunta = hayBoton || (await q.count()) === 0 ? null : await preguntaDeOpciones(page, q);
    test.fixme(!pregunta && !hayBoton, 'Ni el quiz ni el botón de completar están integrados todavía');
    if (hayBoton) await completar.click();
    else {
      await responderPregunta(pregunta!);
      await expect(resultadoDe(pregunta!)).toContainText(VEREDICTO);
    }
    await expect.poll(async () => JSON.stringify(await almacenamiento(page))).not.toBe(JSON.stringify(antes));
    const despues = await almacenamiento(page);
    await page.reload();
    const tras = await almacenamiento(page);
    // Al recargar se registra de nuevo la visita: cambia solo la hora de «ultima» (ultima.at), nada más.
    for (const [k, v] of Object.entries(despues))
      expect(sinHoraDeVisita(tras[k]), `la clave ${k} no sobrevivió a la recarga`).toBe(sinHoraDeVisita(v));
    if (hayBoton) await expect(completar).toHaveAttribute('aria-pressed', 'true');
  });
});
