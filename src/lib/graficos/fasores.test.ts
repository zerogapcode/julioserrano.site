import { describe, expect, it } from 'vitest';
import {
  FASORES, type VectorFasor, cajaReferencia, cartesiano, colocarRotulosFasores, encajar, geometriaFasores, relacionFasores, svgFasores,
  textosFasores,
} from './fasores.ts';
import { type Caja, muestrear, puntoEnCaja, revisarSvg, solapan } from './svg.ts';

/** PRNG determinista (mulberry32) para las búsquedas aleatorias reproducibles. */
function prng(semilla: number): () => number {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function dentroDelLienzo(k: Caja, alto: number): boolean {
  return k[0] >= 4 - 1e-9 && k[2] <= FASORES.ancho - 4 + 1e-9 && k[1] >= 4 - 1e-9 && k[3] <= alto - 4 + 1e-9;
}

const VI = [{ mod: 1, ang: 0, rot: 'V' }, { mod: 0.8, ang: -30, rot: 'I' }];
const TRIF = [{ mod: 1, ang: 90, rot: 'V1' }, { mod: 1, ang: -30, rot: 'V2' }, { mod: 1, ang: 210, rot: 'V3' }];

function anguloSvg(o: readonly [number, number], p: readonly [number, number]): number {
  return (Math.atan2(o[1] - p[1], p[0] - o[0]) * 180) / Math.PI;
}

describe('Fasores: geometría', () => {
  it('cartesiano', () => {
    const [x, y] = cartesiano(2, 90);
    expect(x).toBeCloseTo(0);
    expect(y).toBeCloseTo(2);
  });
  it('las puntas conservan módulo relativo y ángulo (misma escala en x e y)', () => {
    const g = geometriaFasores({ vectores: VI });
    const [v, i] = g.fasores;
    expect(anguloSvg(g.origen, v!.punta)).toBeCloseTo(0, 6);
    expect(anguloSvg(g.origen, i!.punta)).toBeCloseTo(-30, 6);
    const lv = Math.hypot(v!.punta[0] - g.origen[0], v!.punta[1] - g.origen[1]);
    const li = Math.hypot(i!.punta[0] - g.origen[0], i!.punta[1] - g.origen[1]);
    expect(li / lv).toBeCloseTo(0.8, 6);
  });
  it('trifásico: 120° entre fasores y todo dentro del lienzo', () => {
    const g = geometriaFasores({ vectores: TRIF, mostrarAngulo: [[0, 1], [1, 2]] });
    const angs = g.fasores.map((f) => anguloSvg(g.origen, f.punta));
    expect(angs[0]).toBeCloseTo(90, 6);
    expect(angs[1]).toBeCloseTo(-30, 6);
    expect(Math.abs(angs[2]!)).toBeCloseTo(150, 6);
    for (const f of g.fasores) {
      expect(f.punta[0]).toBeGreaterThanOrEqual(FASORES.margenX - 1e-9);
      expect(f.punta[0]).toBeLessThanOrEqual(FASORES.ancho - FASORES.margenX + 1e-9);
      expect(f.punta[1]).toBeGreaterThanOrEqual(FASORES.margenY - 1e-9);
      expect(f.punta[1]).toBeLessThanOrEqual(g.alto - FASORES.margenY + 1e-9);
    }
    expect(g.arcos.map((a) => a.barrido)).toEqual([-120, -120]);
    expect(g.arcos.map((a) => a.rotulo)).toEqual(['120°', '120°']);
  });
  it('arco φ entre V e I', () => {
    const g = geometriaFasores({ vectores: VI, mostrarAngulo: true });
    expect(g.arcos).toHaveLength(1);
    expect(g.arcos[0]!.barrido).toBe(-30);
    expect(g.arcos[0]!.rotulo).toBe('φ = 30°');
  });
  it('mostrarAngulo: por defecto sí con 2 fasores y no con 3; false lo quita', () => {
    expect(geometriaFasores({ vectores: VI }).arcos).toHaveLength(1);
    expect(geometriaFasores({ vectores: VI, mostrarAngulo: false }).arcos).toHaveLength(0);
    expect(geometriaFasores({ vectores: TRIF }).arcos).toHaveLength(0);
    expect(svgFasores({ vectores: VI }, 'd')).toContain('φ = 30°');
  });
  it('«φ =» solo entre una tensión y una corriente, salvo que se pida otro símbolo', () => {
    const delta = [{ mod: 1, ang: 0, rot: 'VAN' }, { mod: 1.732, ang: 30, rot: 'VAB' }];
    expect(geometriaFasores({ vectores: delta }).arcos[0]!.rotulo).toBe('30°');
    expect(geometriaFasores({ vectores: [{ mod: 1, ang: 0, rot: 'IR' }, { mod: 1, ang: -90, rot: 'IL' }] }).arcos[0]!.rotulo).toBe('90°');
    expect(geometriaFasores({ vectores: [{ mod: 1, ang: -30, rot: 'I' }, { mod: 1, ang: 0, rot: 'U' }] }).arcos[0]!.rotulo).toBe('φ = 30°');
    expect(geometriaFasores({ vectores: delta, simboloAngulo: 'θ' }).arcos[0]!.rotulo).toBe('θ = 30°');
    expect(geometriaFasores({ vectores: VI, simboloAngulo: false }).arcos[0]!.rotulo).toBe('30°');
    // el par V–IR (en fase) no lleva arco: queda un único arco V–I → «φ»
    expect(geometriaFasores({ vectores: [...VI, { mod: 0.5, ang: 0, rot: 'IR' }], mostrarAngulo: true }).arcos.map((a) => a.rotulo)).toEqual(['φ = 30°']);
    // con dos arcos, ninguno lleva símbolo
    expect(geometriaFasores({ vectores: [...VI, { mod: 0.5, ang: -90, rot: 'IL' }], mostrarAngulo: true }).arcos.map((a) => a.rotulo)).toEqual(['30°', '90°']);
  });
  it('rótulo del arco sin pisar los fasores ni el eje con ángulos pequeños (5° a 15°)', () => {
    for (let a = 5; a <= 15; a += 1) {
      for (const signo of [-1, 1]) {
        const g = geometriaFasores({ vectores: [{ mod: 1, ang: 0, rot: 'V' }, { mod: 0.8, ang: signo * a, rot: 'I' }] });
        const k = g.arcos[0]!.caja;
        expect(dentroDelLienzo(k, g.alto)).toBe(true);
        const puntos = [...g.fasores.flatMap((f) => muestrear(g.origen, f.punta, 1)), ...muestrear([16, g.origen[1]], [FASORES.ancho - 16, g.origen[1]], 1)];
        expect(puntos.some((p) => puntoEnCaja(p, k)), `φ = ${signo * a}°`).toBe(false);
        expect(solapan(k, cajaReferencia(g.origen[1], '0°'))).toBe(false);
      }
    }
  });
  it('búsqueda aleatoria (1500 diagramas de 2 a 4 fasores con arcos): los rótulos de arco quedan dentro del lienzo', () => {
    const r = prng(42);
    for (let n = 0; n < 1500; n++) {
      const k = 2 + Math.floor(r() * 3);
      const vectores: VectorFasor[] = Array.from({ length: k }, (_, i) => ({ mod: 0.2 + r() * 1.8, ang: Math.round(r() * 360 - 180), rot: `F${i}` }));
      const g = geometriaFasores({ vectores, mostrarAngulo: true });
      for (const a of g.arcos) expect(dentroDelLienzo(a.caja, g.alto), JSON.stringify(vectores)).toBe(true);
    }
  });
  it('caso del revisor: V 171°, I −112°, IL 4° deja el rótulo del arco dentro del lienzo', () => {
    const g = geometriaFasores({ vectores: [{ mod: 1, ang: 171, rot: 'V' }, { mod: 1, ang: -112, rot: 'I' }, { mod: 1, ang: 4, rot: 'IL' }], mostrarAngulo: true });
    for (const a of g.arcos) {
      expect(a.posRotulo[1]).toBeGreaterThan(12);
      expect(dentroDelLienzo(a.caja, g.alto)).toBe(true);
    }
  });
  it('alto ajustado al contenido entre 200 y 300', () => {
    expect(encajar([{ mod: 1, ang: 0 }]).alto).toBe(FASORES.altoMin);
    expect(encajar(TRIF).alto).toBe(FASORES.alto);
  });
  it('relaciones de fase en texto', () => {
    expect(relacionFasores(VI[0]!, VI[1]!)).toBe('I atrasa 30° respecto de V');
    expect(relacionFasores({ ang: 0, rot: 'V' }, { ang: 60, rot: 'I' })).toBe('I adelanta 60° respecto de V');
    expect(relacionFasores({ ang: 0, rot: 'V' }, { ang: 0, rot: 'IR' })).toBe('IR está en fase con V');
    expect(textosFasores({ vectores: VI }).descripcion).toContain('I: módulo 0,8, ángulo −30°');
  });
  it('rótulos sin pisar otros fasores (colineales)', () => {
    const g = geometriaFasores({ vectores: [{ mod: 1, ang: 0, rot: 'V' }, { mod: 0.6, ang: 0, rot: 'IR' }] });
    const r = colocarRotulosFasores(g, true);
    const ir = r[1]!;
    const [, y1, , y2] = ir.caja;
    // la caja del rótulo de IR no cruza la recta horizontal de V/eje
    expect(y2 < g.origen[1] || y1 > g.origen[1]).toBe(true);
  });
  it('validación', () => {
    expect(() => geometriaFasores({ vectores: [] })).toThrow();
    expect(() => geometriaFasores({ vectores: [{ mod: -1, ang: 0, rot: 'V' }] })).toThrow(/mod/);
    expect(() => geometriaFasores({ vectores: [{ mod: 1, ang: 0, rot: 'V', color: '#f00' }] })).toThrow(/Color no permitido/);
    expect(() => geometriaFasores({ vectores: VI, mostrarAngulo: [[0, 5]] })).toThrow();
  });
});

describe('Fasores: SVG', () => {
  it('cumple las reglas de figuras', () => {
    expect(revisarSvg(svgFasores({ vectores: VI, mostrarAngulo: true }, 'f1'))).toEqual([]);
    expect(revisarSvg(svgFasores({ vectores: TRIF, referencia: false }, 'f2'))).toEqual([]);
    const svg = svgFasores({ vectores: [{ mod: 1, ang: 0, rot: 'V', color: '--fault' }], referencia: 'ref.' }, 'f3');
    expect(svg).toContain('var(--fault)');
    expect(svg).toContain('>ref.<');
  });
});
