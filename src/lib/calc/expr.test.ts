import { describe, expect, it } from 'vitest';
import { evaluar, comprobar } from './expr.ts';

describe('evaluar', () => {
  it('aritmética y precedencia', () => {
    expect(evaluar('1500/120')).toBe(12.5);
    expect(evaluar('120^2/1500')).toBeCloseTo(9.6, 10);
    expect(evaluar('2^3^2')).toBe(512);
    expect(evaluar('-2^2')).toBe(-4);
    expect(evaluar('(1+2)*3')).toBe(9);
    expect(evaluar('1e3/4')).toBe(250);
  });
  it('funciones y constantes', () => {
    expect(evaluar('sqrt(3)*480*40*0.85/1000')).toBeCloseTo(28.267, 3);
    expect(evaluar('50*(tan(acos(0.70))-tan(acos(0.95)))')).toBeCloseTo(34.58, 2);
    expect(evaluar('deg(atan2(1,1))')).toBeCloseTo(45, 10);
    expect(evaluar('round(2*pi*60*0.1, 2)')).toBe(37.7);
    expect(evaluar('max(1, 7, 3)')).toBe(7);
  });
  it('rechaza lo no permitido', () => {
    expect(() => evaluar('12,5')).toThrow();
    expect(() => evaluar('process.exit()')).toThrow();
    expect(() => evaluar('foo(1)')).toThrow();
    expect(() => evaluar('1/0')).toThrow();
    expect(() => evaluar('(1+2')).toThrow();
  });
});

describe('comprobar', () => {
  it('tolerancias', () => {
    expect(comprobar({ expr: '1500/120', esperado: 12.5 }).ok).toBe(true);
    expect(comprobar({ expr: '1500/120', esperado: 12.6 }).ok).toBe(false);
    expect(comprobar({ expr: '1500/120', esperado: 12.6, abs: 0.2 }).ok).toBe(true);
    expect(comprobar({ expr: '120*120/1500', esperado: 9.6 }).ok).toBe(true);
  });
});
