/**
 * Simulador de arranque directo: retención (soltar -S2 y el motor sigue), paro (-S1) y disparo
 * del relé térmico (-F2) con rearme. Se busca en /simuladores/arranque-directo/ y, si no está
 * publicado, en el simulador de la página de inicio. Selectores semánticos (roles y textos).
 */
import { expect, test, type Page } from '@playwright/test';
import { vigilarErrores } from './utilidades.ts';

async function abrirSimulador(page: Page): Promise<void> {
  const r = await page.goto('/simuladores/arranque-directo/');
  if (!r || r.status() >= 400) await page.goto('/');
}

/** Nombre accesible del pulsador de marcha: «Marcha…», «Pulsador de marcha…» o que nombre a -S2. */
const NOMBRE_MARCHA = /^\s*(?:pulsador de )?marcha\b|(?:^|[\s(-])S2\b/i;
/** Contenedor del simulador: el elemento más interno con el pulsador de marcha y una región de estado. */
const panel = (page: Page) =>
  page
    .locator('sim-panel, [data-simulador], figure, section, [role="region"], [role="group"]')
    .filter({ has: page.getByRole('button', { name: NOMBRE_MARCHA }) })
    .filter({ has: page.getByRole('status') })
    .last();
const marcha = (page: Page) => panel(page).getByRole('button', { name: NOMBRE_MARCHA }).first();
const paro = (page: Page) => panel(page).getByRole('button', { name: /^(?!.*emergencia).*\bparo\b/i }).first();
const estado = (page: Page) => panel(page).getByRole('status').first();

/** Pulsación momentánea: presionar, mantener y soltar (como un pulsador real). */
async function pulsar(page: Page, boton: ReturnType<typeof marcha>, ms = 400): Promise<void> {
  await boton.scrollIntoViewIfNeeded();
  await boton.hover();
  await page.mouse.down();
  await page.waitForTimeout(ms);
  await page.mouse.up();
}

test.describe('Simulador de arranque directo', () => {
  test.beforeEach(async ({ page }) => {
    await abrirSimulador(page);
    test.fixme((await marcha(page).count()) === 0 || (await estado(page).count()) === 0, 'El simulador (botón «Marcha» y estado role=status) aún no está integrado');
  });

  test('retención: al soltar Marcha el motor sigue en marcha; Paro lo detiene', async ({ page }) => {
    const errores = vigilarErrores(page);
    await pulsar(page, marcha(page));
    await expect(estado(page)).toContainText(/marcha|funcionando|energizad/i);
    await page.waitForTimeout(500);
    await expect(estado(page)).toContainText(/marcha|funcionando|energizad/i);
    await pulsar(page, paro(page));
    await expect(estado(page)).toContainText(/parad|detenid|desenergizad|reposo/i);
    expect(errores, errores.join('\n')).toEqual([]);
  });

  test('el relé térmico dispara, señaliza la falla y se puede rearmar', async ({ page }) => {
    await pulsar(page, marcha(page));
    await expect(estado(page)).toContainText(/marcha|funcionando|energizad/i);
    const falla = panel(page).getByRole('button', { name: /sobrecarga|falla|t[ée]rmico/i }).first();
    test.fixme((await falla.count()) === 0, 'Falta el control de sobrecarga / falla del relé térmico');
    await falla.click();
    await expect(estado(page)).toContainText(/falla|disparad|sobrecarga|t[ée]rmico/i, { timeout: 10_000 });
    await expect(estado(page)).not.toContainText(/en marcha/i);
    const rearmar = panel(page).getByRole('button', { name: /rearm|restablec|reset/i }).first();
    test.fixme((await rearmar.count()) === 0, 'Falta el control «Rearmar F2»');
    await expect(rearmar).toBeEnabled({ timeout: 10_000 });
    await rearmar.click();
    await expect(estado(page)).not.toContainText(/disparad/i);
  });

  test('los pulsadores funcionan con teclado (Espacio)', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Sin teclado físico en la emulación móvil');
    await marcha(page).focus();
    await page.keyboard.down('Space');
    await page.waitForTimeout(400);
    await page.keyboard.up('Space');
    await expect(estado(page)).toContainText(/marcha|funcionando|energizad/i);
  });
});
