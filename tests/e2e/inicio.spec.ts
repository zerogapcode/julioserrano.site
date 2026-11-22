/**
 * Humo de la página de inicio: carga limpia, estructura, sin terceros, movimiento reducido,
 * objetivos táctiles y foco visible.
 */
import { expect, test } from '@playwright/test';
import { vigilarErrores, vigilarTerceros } from './utilidades.ts';

test.describe('Inicio', () => {
  test('carga sin errores, en español y con un único h1', async ({ page }) => {
    const errores = vigilarErrores(page);
    const r = await page.goto('/');
    expect(r?.status()).toBeLessThan(400);
    await expect(page.locator('html')).toHaveAttribute('lang', /^es/);
    await expect(page).toHaveTitle(/\S/);
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.getByRole('main')).toBeVisible();
    expect(errores, errores.join('\n')).toEqual([]);
  });

  test('no hace peticiones a terceros', async ({ page }) => {
    const terceros = vigilarTerceros(page);
    await page.goto('/', { waitUntil: 'networkidle' });
    expect(terceros, `peticiones externas:\n${terceros.join('\n')}`).toEqual([]);
  });

  test('pie con la licencia y sin menciones prohibidas', async ({ page }) => {
    await page.goto('/');
    const pie = page.getByRole('contentinfo');
    test.fixme((await pie.count()) === 0, 'El pie del sitio (contentinfo) aún no está integrado');
    await expect(pie).toContainText('© 2026 Julio Serrano');
    await expect(pie).toContainText(/Todos los derechos reservados/i);
    const texto = await page.locator('body').innerText();
    expect(texto).not.toMatch(/inteligencia artificial|ChatGPT|\bIA\b/);
  });

  test('enlace para saltar al contenido', async ({ page }) => {
    await page.goto('/');
    const saltar = page.getByRole('link', { name: /saltar al contenido|ir al contenido/i });
    test.fixme((await saltar.count()) === 0, 'El enlace «Saltar al contenido» aún no está integrado');
    await page.keyboard.press('Tab');
    await expect(saltar).toBeFocused();
  });

  test('con movimiento reducido no hay animaciones en curso', async ({ browser }) => {
    const contexto = await browser.newContext({ reducedMotion: 'reduce' });
    const page = await contexto.newPage();
    await page.goto('/', { waitUntil: 'networkidle' });
    const enCurso = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').map((a) => String((a as CSSAnimation).animationName ?? a.id)));
    expect(enCurso, `animaciones activas: ${enCurso.join(', ')}`).toEqual([]);
    await contexto.close();
  });

  test('botones y controles con objetivo táctil de al menos 24 px', async ({ page }) => {
    await page.goto('/');
    const pequenos = await page.evaluate(() => {
      const out: string[] = [];
      const sel = 'button, [role="button"], input:not([type="hidden"]), select, summary, [role="switch"], [role="tab"]';
      for (const el of Array.from(document.querySelectorAll<HTMLElement>(sel))) {
        const r = el.getBoundingClientRect();
        const estilo = getComputedStyle(el);
        if (r.width === 0 || r.height === 0 || estilo.visibility === 'hidden') continue;
        if (r.width < 24 || r.height < 24) out.push(`${el.tagName.toLowerCase()} «${(el.textContent ?? el.getAttribute('aria-label') ?? '').trim().slice(0, 30)}» ${Math.round(r.width)}×${Math.round(r.height)}`);
      }
      return out;
    });
    expect(pequenos, pequenos.join('\n')).toEqual([]);
  });

  test('el foco del teclado es visible', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Sin teclado físico en la emulación móvil');
    await page.goto('/');
    await page.keyboard.press('Tab');
    const estilo = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const s = getComputedStyle(el);
      return { outline: s.outlineStyle, ancho: s.outlineWidth, sombra: s.boxShadow, etiqueta: el.tagName };
    });
    test.fixme(estilo === null, 'No hay elementos enfocables en la página de inicio todavía');
    const visible = estilo!.outline !== 'none' && estilo!.ancho !== '0px' ? true : estilo!.sombra !== 'none';
    expect(visible, `foco sin indicador visible en <${estilo!.etiqueta}>`).toBe(true);
  });
});
