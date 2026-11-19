import { describe, expect, it } from 'vitest';
import {
  ajustarCaja, anclaje, arco, cajaDentro, cajaJunto, diferenciaAngular, el, escapar, flecha, muestrear, muestrearArco, n,
  normalizarColor, polarSvg, puntoEnCaja, revisarSvg, siguienteId, solapan, svgRaiz,
} from './svg.ts';

describe('svg: utilidades', () => {
  it('escapa y redondea', () => {
    expect(escapar('a<b & "c"')).toBe('a&lt;b &amp; &quot;c&quot;');
    expect(n(-0.001)).toBe('0');
    expect(n(1.23456)).toBe('1.23');
    expect(el('line', { x1: 1, y1: undefined, hidden: false, a: true })).toBe('<line x1="1" a/>');
  });
  it('colores solo de la lista permitida', () => {
    expect(normalizarColor('accent')).toBe('accent');
    expect(normalizarColor('--info')).toBe('info');
    expect(normalizarColor('var(--ok)')).toBe('ok');
    expect(() => normalizarColor('#ff0000')).toThrow(/no permitido/);
    expect(() => normalizarColor('red')).toThrow();
  });
  it('polar: 0° a la derecha, 90° hacia arriba (y SVG decrece)', () => {
    const [x0, y0] = polarSvg(100, 100, 50, 0);
    expect(x0).toBeCloseTo(150);
    expect(y0).toBeCloseTo(100);
    const [x1, y1] = polarSvg(100, 100, 50, 90);
    expect(x1).toBeCloseTo(100);
    expect(y1).toBeCloseTo(50);
    const [, y2] = polarSvg(100, 100, 50, -30);
    expect(y2).toBeGreaterThan(100);
  });
  it('diferencia angular normalizada a (−180, 180]', () => {
    expect(diferenciaAngular(0, -30)).toBe(-30);
    expect(diferenciaAngular(90, -30)).toBe(-120);
    expect(diferenciaAngular(-30, 210)).toBe(-120);
    expect(diferenciaAngular(350, 10)).toBe(20);
    expect(diferenciaAngular(0, 180)).toBe(180);
  });
  it('arco: sentido antihorario = sweep 0', () => {
    expect(arco(0, 0, 10, 0, 30)).toMatch(/A10 10 0 0 0 /);
    expect(arco(0, 0, 10, 0, -30)).toMatch(/A10 10 0 0 1 /);
  });
  it('flecha: la punta es el extremo y la base queda sobre el trazo', () => {
    const f = flecha(0, 0, 100, 0, 10, 4);
    expect(f.triangulo[0]).toEqual([100, 0]);
    expect(f.base).toEqual([90, 0]);
    expect(f.triangulo[1][1]).toBeCloseTo(4);
    expect(f.triangulo[2][1]).toBeCloseTo(-4);
  });
  it('anclaje según la dirección', () => {
    expect(anclaje(0)['text-anchor']).toBe('start');
    expect(anclaje(180)['text-anchor']).toBe('end');
    expect(anclaje(90)['text-anchor']).toBe('middle');
  });
  it('ids únicos por contenedor', () => {
    const loc = {};
    expect(siguienteId('onda', loc)).toBe('graf-onda-1');
    expect(siguienteId('fasores', loc)).toBe('graf-fasores-2');
    expect(siguienteId('onda', {})).toBe('graf-onda-1');
    expect(siguienteId('x')).toMatch(/^graf-x-g\d+$/);
  });
  it('revisarSvg detecta incumplimientos', () => {
    const ok = svgRaiz({ ancho: 480, alto: 300, id: 'p', titulo: 'T', descripcion: 'D' }, el('circle', { r: 2, fill: 'var(--fg)' }));
    expect(revisarSvg(ok)).toEqual([]);
    const malo = svgRaiz({ ancho: 600, alto: 300, id: 'p', titulo: 'T', descripcion: 'D' }, '<text font-size="9" fill="#fff">x</text>');
    const errores = revisarSvg(malo);
    expect(errores.some((e) => e.includes('viewBox'))).toBe(true);
    expect(errores.some((e) => e.includes('#fff'))).toBe(true);
    expect(errores.some((e) => e.includes('menor que 12'))).toBe(true);
  });
  it('colocación de rótulos: cajaJunto, solapan, puntoEnCaja, cajaDentro y ajustarCaja', () => {
    // debajo de una recta horizontal, a 5 de ella
    expect(cajaJunto([100, 50], [0, 1], 5, 20, 14)).toEqual([90, 55, 110, 69]);
    // a la derecha de una recta vertical
    expect(cajaJunto([100, 50], [2, 0], 4, 20, 14)).toEqual([104, 43, 124, 57]);
    // en diagonal: la esquina más cercana queda a la separación pedida de la recta x = y
    const k = cajaJunto([0, 0], [Math.SQRT1_2, -Math.SQRT1_2], 3, 10, 10);
    const esquina = [k[0], k[3]];
    expect((esquina[0]! - esquina[1]!) / Math.SQRT2).toBeCloseTo(3, 9);
    expect(solapan([0, 0, 10, 10], [10, 0, 20, 10])).toBe(false);
    expect(solapan([0, 0, 10, 10], [11, 0, 20, 10], 2)).toBe(true);
    expect(puntoEnCaja([12, 5], [0, 0, 10, 10], 2)).toBe(true);
    expect(puntoEnCaja([13, 5], [0, 0, 10, 10], 2)).toBe(false);
    expect(cajaDentro([5, 5, 20, 20], [4, 4, 476, 296])).toBe(true);
    expect(ajustarCaja([-6, 290, 10, 302], [4, 4, 476, 296])).toEqual([4, 284, 20, 296]);
  });
  it('muestreo de segmentos y arcos', () => {
    const s = muestrear([0, 0], [10, 0], 3);
    expect(s[0]).toEqual([0, 0]);
    expect(s.at(-1)).toEqual([10, 0]);
    expect(s.length).toBe(5);
    const a = muestrearArco(0, 0, 10, 0, 90, 2);
    expect(a[0]![0]).toBeCloseTo(10);
    expect(a.at(-1)![1]).toBeCloseTo(-10);
    for (const p of a) expect(Math.hypot(p[0], p[1])).toBeCloseTo(10, 9);
  });
});
