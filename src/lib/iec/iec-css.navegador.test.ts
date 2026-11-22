/**
 * Cascada real de src/styles/iec.css en Chromium (Playwright) sobre símbolos de la biblioteca:
 * estados del contacto conmutado por cualquiera de sus lados, enlace del relé de supervisión,
 * enlace de los tripolares, lámpara sin animación infinita, impresión y alto contraste.
 * Si Chromium no está instalado (p. ej. el paso de pruebas unitarias de CI, antes de
 * `playwright install`), el bloque se omite.
 */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Browser, Page } from '@playwright/test';
import { getSymbol } from './symbols/index.ts';
import { svgDeSimbolo } from './svg.ts';
import { xConmutado } from './partes.ts';

const css = readFileSync(new URL('../../styles/iec.css', import.meta.url), 'utf8');

/** Tokens de prueba (valores arbitrarios fáciles de reconocer). */
const VIVO = 'rgb(255, 136, 0)';
const REPOSO = 'rgb(10, 20, 30)';
const FALLA = 'rgb(220, 0, 0)';
const VERDE = 'rgb(0, 160, 80)';
const TOKENS = `:root{--off:${REPOSO};--accent:${VIVO};--fault:${FALLA};--ok:${VERDE};--fg-2:rgb(200, 200, 200);--muted-2:rgb(120, 120, 120);}`;

const svg = (id: string, opts: Record<string, unknown>) => svgDeSimbolo(getSymbol(id), opts, { titulo: id });
const HTML = `<!doctype html><html lang="es"><head><meta charset="utf-8"><style>${TOKENS}${css}
#ref{color:Highlight}</style></head><body>
<div id="cc">${svg('contacto-conmutado', { tag: 'K1', terms: ['14', '11'] })}</div>
<div id="rs">${svg('rele-supervision', { tag: 'F4' })}</div>
<div id="km">${svg('contactor-3p', { tag: 'K1' })}</div>
<div id="h">${svg('lampara', { tag: 'H1', rotulo: 'verde Marcha' })}</div>
<span id="ref">ref</span>
</body></html>`;

async function abrir(): Promise<Browser | null> {
  try {
    const { chromium } = await import('@playwright/test');
    return await chromium.launch();
  } catch {
    return null;
  }
}

const navegador = await abrir();

describe.skipIf(!navegador)('iec.css en Chromium', () => {
  let page: Page;

  beforeAll(async () => {
    page = await navegador!.newPage();
    await page.setContent(HTML);
  });
  afterAll(async () => {
    await navegador?.close();
  });
  beforeEach(async () => {
    // Sin transiciones para leer el estado final; se limpian las clases de estado.
    await page.emulateMedia({ media: 'screen', reducedMotion: 'reduce', forcedColors: 'none' });
    await page.evaluate(() => {
      for (const e of document.querySelectorAll('.is-live, .is-live-b, .is-current, .is-actuated, .has-fault, .is-on')) {
        e.classList.remove('is-live', 'is-live-b', 'is-current', 'is-actuated', 'has-fault', 'is-on');
      }
    });
  });

  const estilo = (sel: string, prop: string) =>
    page.evaluate(([s, p]) => getComputedStyle(document.querySelector(s!)!).getPropertyValue(p!), [sel, prop] as const);
  const marcar = (sel: string, ...clases: string[]) =>
    page.evaluate(([s, c]) => document.querySelector(s as string)!.classList.add(...(c as string[])), [sel, clases] as const);

  const CUCHILLA = '#cc .iec-cc-com .blade';
  const COMUN = '#cc .iec-cc-com line:not(.blade)';

  it('en reposo, cuchilla y común con el color de conductor sin tensión', async () => {
    expect(await estilo(CUCHILLA, 'stroke')).toBe(REPOSO);
    expect(await estilo(COMUN, 'stroke')).toBe(REPOSO);
    expect(await estilo(CUCHILLA, 'transform')).toBe('none');
  });

  it('corriente por 11-12 (reposo): cuchilla y común resaltados con trazo grueso', async () => {
    await marcar('[data-el="K1:11-12"]', 'is-current');
    for (const sel of [CUCHILLA, COMUN, '[data-el="K1:11-12"] polyline']) {
      expect(await estilo(sel, 'stroke'), sel).toBe(VIVO);
      expect(await estilo(sel, 'stroke-width'), sel).toBe('3.5px');
    }
    expect(await estilo('[data-el="K1:11-14"] line', 'stroke')).toBe(REPOSO);
    expect(await estilo(CUCHILLA, 'transform')).toBe('none');
  });

  it('11-14 accionado y con corriente: la cuchilla gira y el común se resalta', async () => {
    await marcar('[data-el="K1:11-14"]', 'is-actuated', 'is-current');
    expect(await estilo(CUCHILLA, 'transform')).toMatch(/^matrix\(0\.766\d*, -0\.642\d*, 0\.642\d*, 0\.766\d*, 0, 0\)$/);
    for (const sel of [CUCHILLA, COMUN, '[data-el="K1:11-14"] line']) {
      expect(await estilo(sel, 'stroke'), sel).toBe(VIVO);
      expect(await estilo(sel, 'stroke-width'), sel).toBe('3.5px');
    }
  });

  it('accionar el lado NC también gira la cuchilla; potencial y falla llegan desde cualquier lado', async () => {
    await marcar('[data-el="K1:11-12"]', 'is-actuated');
    expect(await estilo(CUCHILLA, 'transform')).not.toBe('none');
    await marcar('[data-el="K1:11-14"]', 'is-live');
    expect(await estilo(COMUN, 'stroke')).toBe(VIVO);
    expect(await estilo(COMUN, 'stroke-width')).toBe('2.5px');
    await marcar('[data-el="K1:11-12"]', 'has-fault');
    expect(await estilo(CUCHILLA, 'stroke')).toBe(FALLA);
    expect(await estilo(COMUN, 'stroke-dasharray')).toBe('4px, 3px');
  });

  it('relé de supervisión: el enlace se acorta y sigue terminando sobre la cuchilla', async () => {
    const borde = () =>
      page.evaluate(() => {
        const l = document.querySelector('#rs .iec-link-cc') as SVGGraphicsElement;
        const g = l.parentNode as SVGGraphicsElement;
        const ctm = g.getScreenCTM()!;
        return { derecha: l.getBoundingClientRect().right, a: ctm.a, e: ctm.e };
      });
    const reposo = await borde();
    expect(reposo.derecha).toBeCloseTo(reposo.e + reposo.a * xConmutado(100, 10, 40, 25), 0);
    for (const sel of ['[data-el="F4:11-14"]', '[data-el="F4:11-12"]', '#rs .iec-sym']) {
      await page.evaluate(() => document.querySelectorAll('#rs .is-actuated').forEach((e) => e.classList.remove('is-actuated')));
      await marcar(sel, 'is-actuated');
      expect(await estilo('#rs .iec-link-cc', 'transform'), sel).toBe('matrix(0.73, 0, 0, 1, 0, 0)');
      const acc = await borde();
      expect(Math.abs(acc.derecha - (acc.e + acc.a * xConmutado(100, 10, 40, 25, true))), sel).toBeLessThan(1);
    }
  });

  it('contactor: el enlace entre polos se desplaza aunque solo estén accionados los polos', async () => {
    expect(await estilo('#km .iec-act', 'transform')).toBe('none');
    for (const p of ['K1:1-2', 'K1:3-4', 'K1:5-6']) await marcar(`#km [data-el="${p}"]`, 'is-actuated');
    expect(await estilo('#km .iec-act', 'transform')).toBe('matrix(1, 0, 0, 1, 6.07, 0)');
  });

  it('lámpara encendida: relleno de su color, sin animaciones (WCAG 2.2.2)', async () => {
    await marcar('#h .iec-sym', 'is-on', 'is-current');
    expect(await estilo('#h .iec-bulb', 'fill')).toBe(VERDE);
    expect(await estilo('#h .iec-rays', 'display')).not.toBe('none');
    // Con movimiento permitido: se apaga y se vuelve a encender; solo puede haber transiciones cortas.
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.evaluate(() => document.querySelector('#h .iec-sym')!.classList.remove('is-on'));
    await marcar('#h .iec-sym', 'is-on');
    const anim = await page.evaluate(() =>
      document.getAnimations().map((a) => ({
        css: a instanceof CSSAnimation,
        it: a.effect?.getComputedTiming().iterations ?? 0,
        fin: Number(a.effect?.getComputedTiming().endTime ?? 0),
      })),
    );
    expect(anim.filter((a) => a.css)).toEqual([]);
    for (const a of anim) {
      expect(a.it).not.toBe(Infinity);
      expect(a.fin).toBeLessThan(5000);
    }
  });

  it('impresión: lámpara encendida y rayos en negro; alto contraste: Highlight', async () => {
    await marcar('#h .iec-sym', 'is-on');
    await page.emulateMedia({ media: 'print' });
    for (const sel of ['#h .iec-bulb', '#h .iec-ray']) expect(await estilo(sel, 'stroke'), sel).toBe('rgb(0, 0, 0)');
    expect(await estilo('#h .iec-bulb', 'fill')).toBe('rgb(0, 0, 0)');
    await page.emulateMedia({ media: 'screen', forcedColors: 'active' });
    const highlight = await estilo('#ref', 'color');
    expect(await estilo('#h .iec-bulb', 'stroke')).toBe(highlight);
    expect(await estilo('#h .iec-ray', 'stroke')).toBe(highlight);
  });
});
