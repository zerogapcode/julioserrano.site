import { describe, expect, it } from 'vitest';
import { conUnidad, formatearAngulo, formatearFijo, formatearValor, listaEs } from './formato.ts';

describe('formato', () => {
  it('coma decimal y decimales fijos', () => {
    expect(formatearFijo(0.8, 2)).toBe('0,80');
    expect(formatearFijo(0.9968, 2)).toBe('1,00');
    expect(formatearFijo(-0.001, 2)).toBe('0,00');
    expect(formatearFijo(-3.5, 1)).toBe('−3,5');
  });
  it('miles con espacio fino solo desde 5 cifras', () => {
    expect(formatearValor(1800)).toBe('1800');
    expect(formatearValor(13800)).toBe('13 800');
    expect(formatearValor(10000)).toBe('10 000');
  });
  it('valores legibles sin ceros sobrantes', () => {
    expect(formatearValor(120 * Math.SQRT2)).toBe('169,7');
    expect(formatearValor(1000 / 60)).toBe('16,7');
    expect(formatearValor(50)).toBe('50');
    expect(formatearValor(Math.SQRT2)).toBe('1,41');
    expect(formatearValor(0.001)).toBe('0,001');
    expect(formatearValor(0.5)).toBe('0,5');
    expect(formatearValor(999.96)).toBe('1000');
  });
  it('ángulos y unidades', () => {
    expect(formatearAngulo(36.8699)).toBe('36,9°');
    expect(formatearAngulo(-30)).toBe('−30°');
    expect(conUnidad(41.231, 'kVA')).toBe('41,2 kVA');
  });
  it('lista en español', () => {
    expect(listaEs(['L1', 'L2', 'L3'])).toBe('L1, L2 y L3');
    expect(listaEs(['V'])).toBe('V');
  });
  it('rechaza no finitos', () => {
    expect(() => formatearValor(Number.NaN)).toThrow();
  });
});
