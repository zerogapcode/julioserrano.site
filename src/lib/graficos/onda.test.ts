import { describe, expect, it } from 'vitest';
import {
  ONDA, type OndaOpciones, colocarRotulos, cotaDesfase, cotaPeriodo, crucesAscendentes, marcasEje, normalizar180, normalizarOnda,
  obstaculosOnda, periodoMs, picos, puntosSerie, svgOnda, textosOnda, tramoDesfase, valorRelativo, xDeGrados, yDeRelativo,
} from './onda.ts';
import { revisarSvg, solapan } from './svg.ts';

describe('Onda: geometría', () => {
  it('período a 60 Hz = 16,67 ms', () => {
    expect(periodoMs(60)).toBeCloseTo(16.667, 3);
    expect(periodoMs(50)).toBe(20);
  });
  it('Vp y Vrms: Vp = Vrms·√2', () => {
    const o = normalizarOnda({ valorEficaz: 120 });
    expect(o.vp).toBeCloseTo(169.706, 3);
    const o2 = normalizarOnda({ amplitud: 170 });
    expect(o2.vrms).toBeCloseTo(120.21, 2);
    expect(() => normalizarOnda({ amplitud: 100, valorEficaz: 120 })).toThrow(/Vp = Vrms·√2/);
  });
  it('puntos: empieza en cero, pico a 90° y cruce a 180°', () => {
    const s = normalizarOnda({ ciclos: 1 }).series[0]!;
    const pts = puntosSerie(s, 1, 72);
    expect(pts).toHaveLength(73);
    expect(pts[0]![0]).toBe(ONDA.x0);
    expect(pts[0]![1]).toBeCloseTo(ONDA.yC);
    expect(pts[18]![1]).toBeCloseTo(ONDA.yTop); // 90°
    expect(pts[36]![1]).toBeCloseTo(ONDA.yC); // 180°
    expect(pts[54]![1]).toBeCloseTo(ONDA.yBot); // 270°
    expect(pts[72]![0]).toBe(ONDA.x1);
  });
  it('trifásico: L2 atrasa 120°, L3 240°, y la suma instantánea es cero', () => {
    const o = normalizarOnda({ fases: 3 });
    expect(o.series.map((s) => s.rotulo)).toEqual(['L1', 'L2', 'L3']);
    expect(o.series.map((s) => s.fase)).toEqual([0, -120, -240]);
    for (let t = 0; t < 720; t += 7) {
      const suma = o.series.reduce((acc, s) => acc + valorRelativo(t, s.fase), 0);
      expect(Math.abs(suma)).toBeLessThan(1e-12);
    }
  });
  it('desfase negativo = atraso: la 2.ª onda cruza por cero 30° después', () => {
    const o = normalizarOnda({ desfase: -30 });
    expect(o.series).toHaveLength(2);
    expect(crucesAscendentes(o.series[1]!.fase, 720)[0]).toBe(30);
    expect(picos(o.series[1]!.fase, 720)[0]).toBe(120);
    expect(tramoDesfase(o)).toEqual({ desde: 0, hasta: 30, grados: 30 });
    expect(textosOnda(o).descripcion).toContain('v2 atrasa 30° respecto de v1');
  });
  it('desfase positivo = adelanto: cota entre 315° y 360°', () => {
    const o = normalizarOnda({ desfase: 45, ciclos: 1 });
    expect(tramoDesfase(o)).toEqual({ desde: 315, hasta: 360, grados: 45 });
    expect(textosOnda(o).descripcion).toContain('adelanta 45°');
  });
  it('cota de 120° en trifásico', () => {
    expect(tramoDesfase(normalizarOnda({ fases: 3 }))?.grados).toBe(120);
    const t = tramoDesfase(normalizarOnda({ fases: 3, desfase: 90, ciclos: 1 }));
    expect(t).not.toBeNull();
    expect(t!.hasta - t!.desde).toBeCloseTo(120);
    expect(t!.hasta).toBeLessThanOrEqual(360);
  });
  it('marcas de tiempo cada medio período con coma decimal', () => {
    const m = marcasEje({ ciclos: 2, frecuencia: 60, eje: 'tiempo' });
    expect(m.map((k) => k.etiqueta)).toEqual(['0', '8,3', '16,7', '25', '33,3']);
    const g = marcasEje({ ciclos: 1, frecuencia: 60, eje: 'grados' });
    expect(g.map((k) => k.etiqueta)).toEqual(['0°', '90°', '180°', '270°', '360°']);
    expect(marcasEje({ ciclos: 4, frecuencia: 60, eje: 'grados' })[1]!.etiqueta).toBe('180°');
  });
  it('los rótulos no pisan ninguna curva', () => {
    for (const op of [{ fases: 3 as const, ciclos: 2 }, { desfase: -30, amplitudRelativa: 0.7 }, { fases: 3 as const, ciclos: 4 }]) {
      const o = normalizarOnda({ ...op, etiquetas: true });
      const rotulos = colocarRotulos(o);
      expect(rotulos).toHaveLength(o.series.length);
      const curvas = o.series.map((s) => puntosSerie(s, o.ciclos, 180));
      for (const r of rotulos) {
        const [a, b, c, d] = r.caja;
        const pisa = curvas.some((cv) => cv.some(([x, y]) => x >= a && x <= c && y >= b && y <= d));
        expect(pisa).toBe(false);
      }
    }
  });
  it('los rótulos no cruzan las líneas de cota ni la guía de Vrms (±90°, 1 y 2 ciclos, amplitud 0,6–0,7)', () => {
    const casos: OndaOpciones[] = [
      { desfase: 90, rotulos: ['v', 'i'] }, { desfase: -90, rotulos: ['v', 'i'] }, { desfase: 90, ciclos: 1 }, { desfase: -90, ciclos: 1 },
      { desfase: -90, ciclos: 1, mostrarPeriodo: true }, { desfase: 90, ciclos: 3, mostrarPeriodo: true },
      ...[0.6, 0.65, 0.7].map((r) => ({ desfase: -36.87, amplitudRelativa: r, rotulos: ['v', 'i'] })),
      { desfase: -36.87, amplitudRelativa: 0.7, mostrarPeriodo: true }, { fases: 3 as const, mostrarPeriodo: true },
    ];
    for (const op of casos) {
      const o = normalizarOnda({ ...op, etiquetas: true });
      const yRms = ONDA.yC - ONDA.amp / Math.SQRT2;
      const lineas: Array<[number, number, number, number]> = [[ONDA.x0, yRms, ONDA.x1, yRms]];
      const cota = cotaDesfase(o);
      if (cota) for (const x of [cota.xa, cota.xb]) lineas.push([x, cota.y - 4, x, ONDA.yC]);
      if (o.mostrarPeriodo) for (const x of Object.values(cotaPeriodo(o))) lineas.push([x, ONDA.yC, x, ONDA.yBot]);
      for (const r of colocarRotulos(o)) {
        for (const l of lineas) expect(solapan(r.caja, l), `${JSON.stringify(op)} «${r.rotulo}»`).toBe(false);
        if (cota) expect(solapan(r.caja, cota.cajaTexto)).toBe(false);
      }
    }
    expect(obstaculosOnda(normalizarOnda({ desfase: 90 }))).toEqual([]); // sin etiquetas ni período, nada que evitar
  });
  it('unidad: el símbolo sale de la última letra; se rechazan unidades desconocidas', () => {
    const ma = normalizarOnda({ unidad: 'mA', amplitud: 50 });
    expect(ma.simbolo).toBe('I');
    expect(ma.series[0]!.rotulo).toBe('i');
    const svg = svgOnda({ unidad: 'mA', amplitud: 50, etiquetas: true }, 'ma');
    expect(svg).toContain('Ip = 50 mA');
    expect(svg).toContain('i (mA)');
    expect(normalizarOnda({ unidad: 'kV' }).simbolo).toBe('V');
    expect(() => normalizarOnda({ unidad: 'W' as 'V' })).toThrow(/unidad/);
  });
  it('desfase con fases = 1: ±360 es una sola onda; se normaliza a (−180°, 180°]', () => {
    for (const d of [360, -360]) {
      const o = normalizarOnda({ desfase: d });
      expect(o.series).toHaveLength(1);
      expect(textosOnda(o).titulo).toBe('Onda senoidal de 60 Hz');
    }
    expect(normalizarOnda({ desfase: 270 }).series[1]!.fase).toBe(-90);
    expect(normalizarOnda({ desfase: -180 }).series[1]!.fase).toBe(180);
    expect(textosOnda(normalizarOnda({ desfase: 180 })).descripcion).toContain('v2 está en oposición (180°) respecto de v1');
    expect([normalizar180(180), normalizar180(-180), normalizar180(-30), normalizar180(540), normalizar180(-0)]).toEqual([180, 180, -30, 180, 0]);
  });
  it('validación de props', () => {
    expect(() => normalizarOnda({ ciclos: 6 })).toThrow(/ciclos/);
    expect(() => normalizarOnda({ fases: 2 as 1 })).toThrow(/fases/);
    expect(() => normalizarOnda({ desfase: -30, rotulos: ['v'] })).toThrow(/rotulos/);
  });
  it('mapeo de ejes', () => {
    expect(xDeGrados(0, 2)).toBe(ONDA.x0);
    expect(xDeGrados(720, 2)).toBe(ONDA.x1);
    expect(yDeRelativo(1)).toBe(ONDA.yTop);
    expect(yDeRelativo(-1)).toBe(ONDA.yBot);
  });
});

describe('Onda: SVG', () => {
  it('cumple las reglas de figuras y rotula valores con coma', () => {
    const svg = svgOnda({ valorEficaz: 120, etiquetas: true, mostrarPeriodo: true }, 'g1');
    expect(revisarSvg(svg)).toEqual([]);
    expect(svg).toContain('Vp = 169,7 V');
    expect(svg).toContain('Vrms = 120 V');
    expect(svg).toContain('T = 16,7 ms');
    expect(svg).toContain('aria-labelledby="g1-t"');
    expect(svg).toMatch(/<desc id="g1-d">[^<]*período T = 16,7 ms/);
  });
  it('todas las variantes cumplen las reglas', () => {
    const casos: OndaOpciones[] = [
      {}, { fases: 3, etiquetas: true }, { desfase: -30, etiquetas: true, eje: 'grados' },
      { fases: 3, ciclos: 4, mostrarPeriodo: true }, { unidad: 'A', amplitud: 10, etiquetas: true },
      { unidad: 'kV', valorEficaz: 13.8, etiquetas: true, mostrarPeriodo: true }, { desfase: 90, etiquetas: true, ciclos: 1 },
    ];
    casos.forEach((op, i) => expect(revisarSvg(svgOnda(op, `x${i}`))).toEqual([]));
  });
});
