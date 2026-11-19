import { describe, expect, it } from 'vitest';
import {
  CONVENCIONAL, CURVA, EJES, UMBRAL_MAGNETICO, corrienteTermica, puntosCurva, svgCurvaDisparo, textosCurva,
  tiempoDisparo, tiempoTermico, xDeCorriente, yDeTiempo, type TipoCurva,
} from './curva-disparo.ts';
import { revisarSvg } from './svg.ts';

const TIPOS: TipoCurva[] = ['B', 'C', 'D'];

describe('CurvaDisparo: puntos de comprobación (IEC 60898-1)', () => {
  it('umbrales magnéticos B 3–5, C 5–10, D 10–20 In', () => {
    expect(UMBRAL_MAGNETICO).toEqual({ B: [3, 5], C: [5, 10], D: [10, 20] });
  });
  it('1,13 In: no dispara antes de 1 h; 1,45 In: dispara antes de 1 h', () => {
    expect(tiempoTermico(CONVENCIONAL.noDisparo, 'inferior')).toBeGreaterThan(3600);
    expect(tiempoTermico(CONVENCIONAL.disparo, 'superior')).toBeLessThan(3600);
  });
  it('2,55 In: entre 1 s y 60 s', () => {
    expect(tiempoTermico(2.55, 'inferior')).toBeGreaterThan(1);
    expect(tiempoTermico(2.55, 'superior')).toBeLessThanOrEqual(60);
  });
  it('magnético: sin disparo instantáneo bajo el umbral inferior y disparo < 0,1 s en el superior', () => {
    for (const t of TIPOS) {
      const [a, b] = UMBRAL_MAGNETICO[t];
      expect(tiempoDisparo(t, a * 0.999, 'inferior')).toBeGreaterThanOrEqual(0.1);
      expect(tiempoDisparo(t, a, 'inferior')).toBeLessThan(0.1);
      expect(tiempoDisparo(t, b * 0.999, 'superior')).toBeGreaterThan(0.1);
      expect(tiempoDisparo(t, b, 'superior')).toBeLessThan(0.1);
    }
  });
  it('banda: la curva inferior nunca supera a la superior', () => {
    for (const t of TIPOS) {
      for (let x = 1.15; x <= 100; x *= 1.07) {
        expect(tiempoDisparo(t, x, 'inferior')).toBeLessThanOrEqual(tiempoDisparo(t, x, 'superior'));
      }
    }
  });
  it('curvas monótonas: más corriente, menos tiempo (o igual)', () => {
    for (const t of TIPOS) {
      for (const banda of ['inferior', 'superior'] as const) {
        const pts = puntosCurva(t, banda);
        for (let i = 1; i < pts.length; i++) {
          expect(pts[i]![0]).toBeGreaterThanOrEqual(pts[i - 1]![0] - 1e-12);
          expect(pts[i]![1]).toBeLessThanOrEqual(pts[i - 1]![1] + 1e-9);
        }
        expect(pts[0]![1]).toBeCloseTo(EJES.tMax, 6);
        expect(pts.at(-1)![0]).toBe(EJES.xMax);
      }
    }
  });
  it('corrienteTermica es la inversa de tiempoTermico', () => {
    expect(tiempoTermico(corrienteTermica(10, 'superior'), 'superior')).toBeCloseTo(10, 9);
  });
});

describe('CurvaDisparo: ejes logarítmicos', () => {
  it('extremos y décadas equiespaciadas', () => {
    expect(xDeCorriente(1)).toBe(CURVA.x0);
    expect(xDeCorriente(100)).toBe(CURVA.x1);
    expect(xDeCorriente(10)).toBeCloseTo((CURVA.x0 + CURVA.x1) / 2, 9);
    expect(yDeTiempo(EJES.tMax)).toBe(CURVA.yTop);
    expect(yDeTiempo(EJES.tMin)).toBeCloseTo(CURVA.yBot, 9);
    expect(yDeTiempo(1) - yDeTiempo(10)).toBeCloseTo(yDeTiempo(10) - yDeTiempo(100), 9);
  });
});

describe('CurvaDisparo: SVG', () => {
  it('cumple las reglas de figuras', () => {
    for (const t of TIPOS) {
      expect(revisarSvg(svgCurvaDisparo({ tipo: t }, `k${t}`))).toEqual([]);
      expect(revisarSvg(svgCurvaDisparo({ tipo: t, mostrarZonas: true }, `z${t}`))).toEqual([]);
    }
  });
  it('rótulos con coma decimal y aviso de esquema', () => {
    const svg = svgCurvaDisparo({ tipo: 'C', mostrarZonas: true }, 'c');
    for (const s of ['0,001', '0,01', '10 000', '5·In', '10·In', 'Curva C', 'Térmica', 'Magnética', 'fabricante']) {
      expect(svg).toContain(s);
    }
    expect(textosCurva({ tipo: 'D' }).descripcion).toContain('entre 10 y 20 veces In');
  });
  it('la zona magnética llega hasta el final del eje (más intensa en la franja del umbral)', () => {
    for (const t of TIPOS) {
      const svg = svgCurvaDisparo({ tipo: t, mostrarZonas: true }, `m${t}`);
      const umbral = /<rect x="([\d.]+)" y="[\d.]+" width="([\d.]+)"[^>]*data-zona="umbral-magnetico"/.exec(svg);
      const resto = /<rect x="([\d.]+)" y="[\d.]+" width="([\d.]+)"[^>]*data-zona="disparo-magnetico"/.exec(svg);
      expect(umbral && resto).toBeTruthy();
      const [imMin, imMax] = UMBRAL_MAGNETICO[t];
      expect(Number(umbral![1])).toBeCloseTo(xDeCorriente(imMin), 1);
      expect(Number(umbral![1]) + Number(umbral![2])).toBeCloseTo(xDeCorriente(imMax), 1);
      expect(Number(resto![1])).toBeCloseTo(xDeCorriente(imMax), 1);
      expect(Number(resto![1]) + Number(resto![2])).toBeCloseTo(CURVA.x1, 1);
    }
    expect(textosCurva({ tipo: 'C' }).descripcion).toContain('a partir de 10 veces In el disparo instantáneo (menos de 0,1 s) está garantizado');
  });
  it('rechaza tipos no válidos', () => {
    expect(() => svgCurvaDisparo({ tipo: 'K' as 'B' }, 'x')).toThrow(/tipo/);
  });
});
