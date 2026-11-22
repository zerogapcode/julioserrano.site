import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { barajar, generador, hash32, ordenPara, permutacion, semillaPregunta } from './shuffle.ts';

const esPermutacion = (p: number[], n: number) => p.length === n && [...p].sort((a, b) => a - b).every((v, i) => v === i);

describe('hash32 y generador', () => {
  it('son deterministas', () => {
    expect(hash32('control/arranque-directo:p01')).toBe(hash32('control/arranque-directo:p01'));
    expect(hash32('a')).not.toBe(hash32('b'));
    const a = generador(42);
    const b = generador(42);
    for (let i = 0; i < 20; i++) expect(a()).toBe(b());
  });
  it('genera valores en [0, 1)', () => {
    const r = generador(hash32('x'));
    for (let i = 0; i < 1000; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe('permutacion', () => {
  it('misma semilla e intento → mismo orden (build = navegador)', () => {
    expect(permutacion(6, 'control/x:p01')).toEqual(permutacion(6, 'control/x:p01', 0));
    expect(barajar(['a', 'b', 'c', 'd'], 's')).toEqual(barajar(['a', 'b', 'c', 'd'], 's'));
  });

  it('propiedad: siempre es una permutación de 0…n-1', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 10 }), fc.string(), fc.nat(50), fc.boolean(), (n, s, k, ev) => {
        expect(esPermutacion(permutacion(n, s, k, ev), n)).toBe(true);
      }),
    );
  });

  it('propiedad: con evitarIdentidad nunca devuelve el orden original (n ≥ 2)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 2, max: 8 }), fc.string(), fc.nat(50), (n, s, k) => {
        const p = permutacion(n, s, k, true);
        expect(p.every((v, i) => v === i)).toBe(false);
      }),
    );
  });

  it('re-barajar al reintentar cambia el orden en la mayoría de los casos', () => {
    let distintos = 0;
    for (let q = 1; q <= 50; q++) {
      const s = semillaPregunta('fundamentos/ley-de-ohm', `p${String(q).padStart(2, '0')}`);
      if (permutacion(5, s, 0).join() !== permutacion(5, s, 1).join()) distintos++;
    }
    expect(distintos).toBeGreaterThan(40);
  });

  it('la semilla incluye la lección: «p01» no se baraja igual en todas', () => {
    const ordenes = new Set(
      ['fundamentos/a', 'fundamentos/b', 'medicion/c', 'control/d', 'control/e', 'seguridad/f'].map((l) =>
        permutacion(4, semillaPregunta(l, 'p01')).join(),
      ),
    );
    expect(ordenes.size).toBeGreaterThan(1);
  });

  it('reparte la respuesta correcta (índice 0) entre posiciones', () => {
    const cuenta = [0, 0, 0, 0];
    for (let q = 0; q < 400; q++) cuenta[permutacion(4, `l:${q}`).indexOf(0)]!++;
    for (const c of cuenta) expect(c).toBeGreaterThan(60);
  });
});

describe('ordenPara', () => {
  it('al reintentar no repite el orden anterior (n > 2)', () => {
    for (let q = 0; q < 200; q++) {
      const s = `l:p${q}`;
      const antes = ordenPara('relacionar', 3, s, 0);
      const despues = ordenPara('relacionar', 3, s, 1, antes);
      expect(despues).not.toEqual(antes);
      expect(despues).not.toEqual([0, 1, 2]);
      const ops = ordenPara('opcion-unica', 4, s, 0);
      expect(ordenPara('opcion-unica', 4, s, 1, ops)).not.toEqual(ops);
    }
    // sin «previo» coincide con el orden del build
    expect(ordenPara('ordenar', 5, 'x', 0)).toEqual(permutacion(5, 'x', 0, true));
  });

  it('aplica la política por tipo', () => {
    expect(ordenPara('verdadero-falso', 2, 's')).toEqual([0, 1]);
    expect(ordenPara('numerica', 0, 's')).toEqual([]);
    expect(ordenPara('opcion-unica', 4, 's', 3)).toEqual(permutacion(4, 's', 3));
    for (let k = 0; k < 30; k++) {
      expect(ordenPara('ordenar', 3, 's', k)).not.toEqual([0, 1, 2]);
      expect(ordenPara('relacionar', 3, 't', k)).not.toEqual([0, 1, 2]);
    }
  });
});
