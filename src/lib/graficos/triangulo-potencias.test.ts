import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { type Caja, solapan } from './svg.ts';
import { revisarSvg } from './svg.ts';
import {
  LIMITES_ROTULOS, PHI2_MIN, TRIANGULO, type TrianguloOpciones, cajaEnCuna, calcularPotencias, disenoTriangulo,
  geometriaTriangulo, svgTrianguloPotencias, textosTriangulo, unidadesPotencia,
} from './triangulo-potencias.ts';

/** Q2 que da el factor de potencia `fp` con la misma P. */
const q2 = (P: number, fp: number): number => P * Math.tan(Math.acos(fp));

function rotulo(o: TrianguloOpciones, clave: string) {
  const r = disenoTriangulo(o).rotulos.find((k) => k.clave === clave);
  if (!r) throw new Error(`sin rótulo ${clave}`);
  return r;
}

function textoDe(r: { partes: ReadonlyArray<{ texto: string }> }): string {
  return r.partes.map((p) => p.texto).join('');
}

function centro(k: Caja): [number, number] {
  return [(k[0] + k[2]) / 2, (k[1] + k[3]) / 2];
}

describe('TrianguloPotencias: cálculo', () => {
  it('P = 40 kW, Q = 30 kVAR → S = 50 kVA, FP 0,80, φ 36,87°', () => {
    const p = calcularPotencias(40, 30);
    expect(p.S).toBeCloseTo(50, 10);
    expect(p.fp).toBeCloseTo(0.8, 10);
    expect(p.phi).toBeCloseTo(36.87, 2);
    expect(p.caracter).toBe('inductivo');
  });
  it('FP = cos φ y carácter capacitivo/resistivo', () => {
    const p = calcularPotencias(40, -20);
    expect(p.fp).toBeCloseTo(Math.cos((p.phi * Math.PI) / 180), 12);
    expect(p.caracter).toBe('capacitivo');
    expect(calcularPotencias(10, 0).caracter).toBe('resistivo');
    expect(calcularPotencias(10, 0).fp).toBe(1);
  });
  it('corrección de 0,70 a 0,95 con P = 50 kW: Qc ≈ 34,6 kVAR (como C03)', () => {
    const g = geometriaTriangulo({ P: 50, Q: q2(50, 0.7), corregido: q2(50, 0.95) });
    expect(g.Qc).toBeCloseTo(34.58, 2);
    expect(g.despues!.fp).toBeCloseTo(0.95, 10);
    expect(g.antes.fp).toBeCloseTo(0.7, 10);
  });
  it('unidades derivadas', () => {
    expect(unidadesPotencia('kW')).toEqual({ P: 'kW', Q: 'kVAR', S: 'kVA' });
    expect(unidadesPotencia('W')).toEqual({ P: 'W', Q: 'VAR', S: 'VA' });
    expect(unidadesPotencia('MW')).toEqual({ P: 'MW', Q: 'MVAR', S: 'MVA' });
  });
  it('validación de P y Q', () => {
    expect(() => calcularPotencias(0, 10)).toThrow(/P/);
    expect(() => calcularPotencias(10, Number.NaN)).toThrow(/Q/);
  });
  it('«corregido» debe ser menor que Q y solo con Q > 0', () => {
    expect(() => svgTrianguloPotencias({ P: 40, Q: 30, corregido: 45 }, 'x')).toThrow(/«corregido» \(Q2\) debe ser menor que Q/);
    expect(() => svgTrianguloPotencias({ P: 40, Q: 30, corregido: 30 }, 'x')).toThrow(/menor que Q/);
    expect(() => svgTrianguloPotencias({ P: 40, Q: 0, corregido: -5 }, 'x')).toThrow(/Q > 0/);
    expect(() => svgTrianguloPotencias({ P: 40, Q: -10, corregido: -20 }, 'x')).toThrow(/Q > 0/);
    expect(() => textosTriangulo({ P: 40, Q: 30, corregido: 45 })).toThrow(/menor que Q/);
    expect(() => geometriaTriangulo({ P: 40, Q: 30, corregido: Number.NaN })).toThrow(/no es un número/);
  });
});

describe('TrianguloPotencias: geometría', () => {
  it('P horizontal, Q vertical, hipotenusa con el ángulo φ real', () => {
    const g = geometriaTriangulo({ P: 40, Q: 30 });
    expect(g.O[1]).toBeCloseTo(g.A[1]);
    expect(g.A[0]).toBeCloseTo(g.B[0]);
    expect(g.B[1]).toBeLessThan(g.A[1]); // inductiva hacia arriba
    const ang = (Math.atan2(g.O[1] - g.B[1], g.B[0] - g.O[0]) * 180) / Math.PI;
    expect(ang).toBeCloseTo(g.antes.phi, 8);
    expect((g.A[0] - g.O[0]) / (g.A[1] - g.B[1])).toBeCloseTo(40 / 30, 8);
  });
  it('capacitiva hacia abajo; todo dentro de la zona del dibujo', () => {
    for (const o of [{ P: 40, Q: -20 }, { P: 10, Q: 100 }, { P: 1500, Q: 120 }, { P: 50, Q: 51, corregido: 16.4 }, { P: 40, Q: 30, corregido: -5 }]) {
      const g = geometriaTriangulo(o);
      for (const p of [g.O, g.A, g.B, ...(g.B2 ? [g.B2] : [])]) {
        expect(p[0]).toBeGreaterThanOrEqual(TRIANGULO.zonaX0);
        expect(p[0]).toBeLessThanOrEqual(TRIANGULO.zonaX1);
        expect(p[1]).toBeGreaterThanOrEqual(TRIANGULO.zonaY0 - 1e-9);
        expect(p[1]).toBeLessThanOrEqual(TRIANGULO.zonaY1 + 1e-9);
      }
    }
    expect(geometriaTriangulo({ P: 40, Q: -20 }).B[1]).toBeGreaterThan(geometriaTriangulo({ P: 40, Q: -20 }).A[1]);
  });
  it('cajaEnCuna: la caja queda dentro de la cuña, sin tocar sus rectas, y fuera del arco', () => {
    const O = [0, 200] as const;
    const k = cajaEnCuna(O, 0, 36.87, 8, { rMin: 44, uMax: 200, dMax: 100 })!;
    expect(k).not.toBeNull();
    const t = Math.tan((36.87 * Math.PI) / 180);
    expect(k[3]).toBeLessThanOrEqual(O[1] - 3); // por encima de P
    expect(O[1] - k[1]).toBeLessThanOrEqual(k[0] * t); // la esquina superior izquierda, por debajo de S
    expect(Math.hypot(k[0], O[1] - k[3])).toBeGreaterThanOrEqual(44);
    expect(cajaEnCuna(O, 0, 5, 8, { rMin: 44, uMax: 80, dMax: 100 })).toBeNull(); // cuña demasiado estrecha
  });
});

describe('TrianguloPotencias: rótulos', () => {
  it('φ2 nunca queda por encima de S2 (FP2 de 0,90 a 0,99): entre P y S2 o por debajo de P', () => {
    for (let fp2 = 0.9; fp2 <= 0.9901; fp2 += 0.01) {
      const o = { P: 40, Q: 30, corregido: q2(40, fp2) };
      const d = disenoTriangulo(o);
      const { O } = d.g;
      const t2 = Math.tan((d.g.despues!.phi * Math.PI) / 180);
      const k = rotulo(o, 'phi2').caja;
      const debajoDeP = k[1] >= O[1];
      const enCuna = k[3] <= O[1] && [k[0], k[2]].every((x) => k[1] >= O[1] - (x - O[0]) * t2 - 1e-6);
      expect(debajoDeP || enCuna, `FP2 = ${fp2.toFixed(2)}`).toBe(true);
      // y el rótulo φ queda en su cuña (entre S2 y S) o por encima de S, nunca en la de φ2
      const kf = rotulo(o, 'phi').caja;
      expect(kf[3]).toBeLessThanOrEqual(O[1] - (kf[2] - O[0]) * t2 + 1e-6);
    }
  });
  it('con FP2 ≥ 0,97 el rótulo φ2 va debajo de P, junto al arco', () => {
    for (const fp2 of [0.97, 0.98, 0.99]) {
      const o = { P: 40, Q: 30, corregido: q2(40, fp2) };
      const d = disenoTriangulo(o);
      const k = rotulo(o, 'phi2').caja;
      expect(k[1]).toBeGreaterThanOrEqual(d.g.O[1]);
      expect(Math.abs(centro(k)[0] - (d.g.O[0] + d.r2))).toBeLessThan(20);
    }
  });
  it('S2 casi sobre P (|φ2| < 3°): no se dibuja aparte y P se rotula «P ≈ S2» o «P = S2»', () => {
    const casi = disenoTriangulo({ P: 40, Q: 30, corregido: 1.5 });
    expect(casi.conS2).toBe(false);
    expect(textoDe(casi.rotulos.find((r) => r.clave === 'P')!)).toBe('P ≈ S2');
    expect(casi.rotulos.some((r) => r.clave === 'S2' || r.clave === 'phi2')).toBe(false);
    expect(textoDe(rotulo({ P: 40, Q: 30, corregido: 0 }, 'P'))).toBe('P = S2');
    expect(disenoTriangulo({ P: 40, Q: 30, corregido: q2(40, Math.cos((PHI2_MIN * Math.PI) / 180)) + 0.01 }).conS2).toBe(true);
    const svg = svgTrianguloPotencias({ P: 40, Q: 30, corregido: 0 }, 'z');
    expect(svg).not.toContain('stroke-dasharray="8 5"');
  });
  it('Q = 0: sin marca de ángulo recto ni rótulo Q; «S = P» encima y «P» debajo, sin encimarse', () => {
    const d = disenoTriangulo({ P: 40, Q: 0 });
    expect(d.anguloRecto).toBe(false);
    expect(d.rotulos.some((r) => r.clave === 'Q')).toBe(false);
    const p = d.rotulos.find((r) => r.clave === 'P')!;
    const s = d.rotulos.find((r) => r.clave === 'S')!;
    expect(textoDe(s)).toBe('S = P');
    expect(s.caja[3]).toBeLessThanOrEqual(d.g.O[1]);
    expect(p.caja[1]).toBeGreaterThanOrEqual(d.g.O[1]);
    expect(solapan(p.caja, s.caja)).toBe(false);
    expect(textosTriangulo({ P: 40, Q: 0 }).descripcion).toContain('S = P');
  });
  it('triángulo empinado (φ = 82,9°): φ más cerca de O que del ángulo recto', () => {
    const o = { P: 10, Q: 80 };
    const d = disenoTriangulo(o);
    const [cx, cy] = centro(rotulo(o, 'phi').caja);
    expect(Math.hypot(cx - d.g.O[0], cy - d.g.O[1])).toBeLessThanOrEqual(Math.hypot(cx - d.g.A[0], cy - d.g.A[1]));
  });
  it('rótulos sin encimarse y dentro del lienzo en casos habituales (FP 0,3–1, corrección y sobrecorrección)', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.5, max: 2000, noNaN: true }),
        fc.double({ min: 0.3, max: 1, noNaN: true }),
        fc.constantFrom(1, -1),
        fc.option(fc.double({ min: 0, max: 1, noNaN: true }), { nil: undefined }),
        (P, fp, signo, corr) => {
          const Q = signo * P * Math.tan(Math.acos(fp));
          const o: TrianguloOpciones = { P, Q };
          // corrección solo con carga inductiva: FP2 entre FP y 1, o sobrecorrección hasta FP2 0,9 capacitivo
          if (corr !== undefined && Q > 1e-9) {
            const q = corr < 0.85 ? Q * (1 - corr / 0.85) : -P * Math.tan(Math.acos(0.9)) * ((corr - 0.85) / 0.15);
            if (q < Q) o.corregido = q;
          }
          const r = disenoTriangulo(o).rotulos;
          for (const a of r) {
            expect(a.caja[0]).toBeGreaterThanOrEqual(LIMITES_ROTULOS[0] - 1e-9);
            expect(a.caja[2]).toBeLessThanOrEqual(LIMITES_ROTULOS[2] + 1e-9);
            expect(a.caja[1]).toBeGreaterThanOrEqual(LIMITES_ROTULOS[1] - 1e-9);
            expect(a.caja[3]).toBeLessThanOrEqual(LIMITES_ROTULOS[3] + 1e-9);
          }
          for (let i = 0; i < r.length; i++) {
            for (let j = i + 1; j < r.length; j++) {
              expect(solapan(r[i]!.caja, r[j]!.caja), `${r[i]!.clave}/${r[j]!.clave} ${JSON.stringify(o)}`).toBe(false);
            }
          }
        },
      ),
      { numRuns: 300, seed: 20261118 },
    );
  });
});

describe('TrianguloPotencias: SVG', () => {
  it('cumple las reglas y muestra valores con coma decimal', () => {
    const svg = svgTrianguloPotencias({ P: 50, Q: 51.02, unidad: 'kW', corregido: 16.43 }, 't1');
    expect(revisarSvg(svg)).toEqual([]);
    for (const s of ['71,4 kVA', '0,70', '0,95', '34,6 kVAR', '45,6°']) expect(svg).toContain(s);
    expect(revisarSvg(svgTrianguloPotencias({ P: 40, Q: 30 }, 't2'))).toEqual([]);
    expect(revisarSvg(svgTrianguloPotencias({ P: 40, Q: -20, unidad: 'W' }, 't3'))).toEqual([]);
    expect(revisarSvg(svgTrianguloPotencias({ P: 40, Q: 0 }, 't4'))).toEqual([]);
    expect(revisarSvg(svgTrianguloPotencias({ P: 40, Q: 30, corregido: 1.5 }, 't5'))).toEqual([]);
  });
  it('descripción accesible completa', () => {
    const d = textosTriangulo({ P: 40, Q: 30 }).descripcion;
    expect(d).toContain('S = 50 kVA');
    expect(d).toContain('FP = P/S = 0,80, inductivo');
    expect(textosTriangulo({ P: 40, Q: 30, corregido: 13.15 }).descripcion).toContain('la reactiva baja a Q2 = 13,2 kVAR');
  });
  it('sobrecorrección: el texto y la columna dicen que queda capacitivo', () => {
    const t = textosTriangulo({ P: 40, Q: 30, corregido: -5 });
    expect(t.descripcion).toContain('la carga queda capacitiva (sobrecorrección)');
    expect(t.descripcion).toContain('capacitivo (en adelanto)');
    expect(t.titulo).toContain('capacitivo');
    expect(svgTrianguloPotencias({ P: 40, Q: 30, corregido: -5 }, 'sc')).toContain('>capacitivo<');
  });
  it('rechaza unidades no válidas', () => {
    expect(() => svgTrianguloPotencias({ P: 1, Q: 1, unidad: 'kVA' as 'kW' }, 'x')).toThrow(/unidad/);
  });
});
