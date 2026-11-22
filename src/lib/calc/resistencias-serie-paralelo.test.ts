import { describe, expect, it } from 'vitest';
import {
  aTexto,
  calcular,
  EJEMPLOS,
  etiquetar,
  formatear,
  formatearNumero,
  leerValor,
  MAX_RESISTENCIAS,
  parsearExpresion,
  resistenciaEquivalente,
  valorCorto,
  type Grupo,
  type Nodo,
  type Resultado,
} from './resistencias-serie-paralelo.ts';

const r = (valor: number): Nodo => ({ tipo: 'r', valor });
const serie = (...hijos: Nodo[]): Grupo => ({ tipo: 'serie', hijos });
const paralelo = (...hijos: Nodo[]): Grupo => ({ tipo: 'paralelo', hijos });
const NB = '\u00A0';
const el = (res: Resultado, etiqueta: string) => {
  const e = res.elementos.find((x) => x.etiqueta === etiqueta);
  if (!e) throw new Error(`sin elemento ${etiqueta}`);
  return e;
};
const expr = (texto: string): Grupo => {
  const p = parsearExpresion(texto);
  if (!p.circuito) throw new Error(p.errores.join('; '));
  return p.circuito;
};

describe('aceptación (ejemplo resuelto de la página: 12 Ω + 20 Ω ∥ 30 Ω a 48 V)', () => {
  const res = calcular(expr('12 + (20 // 30)'), 48);
  it('R_A = 12 Ω, R_eq = 24 Ω, I = 2 A', () => {
    expect(res.ok).toBe(true);
    expect(el(res, 'A').r).toBeCloseTo(12, 9);
    expect(res.req).toBeCloseTo(24, 9);
    expect(res.corriente).toBeCloseTo(2, 9);
  });
  it('V_1 = 24 V, V_A = 24 V, I_2 = 1,2 A, I_3 = 0,8 A', () => {
    expect(el(res, '1').v).toBeCloseTo(24, 9);
    expect(el(res, 'A').v).toBeCloseTo(24, 9);
    expect(el(res, '2').i).toBeCloseTo(1.2, 9);
    expect(el(res, '3').i).toBeCloseTo(0.8, 9);
  });
  it('P_1 = 48 W, P_2 = 28,8 W, P_3 = 19,2 W, P = 96 W', () => {
    expect(el(res, '1').p).toBeCloseTo(48, 9);
    expect(el(res, '2').p).toBeCloseTo(28.8, 9);
    expect(el(res, '3').p).toBeCloseTo(19.2, 9);
    expect(res.potencia).toBeCloseTo(96, 9);
  });
  it('expresión con símbolos', () => {
    expect(res.expresion).toBe('R_1 + (R_2 // R_3)');
  });
});

describe('ejemplos de la interfaz', () => {
  it('mixto: 4 Ω + 6 Ω ∥ 12 Ω a 24 V → 8 Ω, 3 A, 12 V y 12 V, 2 A y 1 A, 72 W', () => {
    const res = calcular(EJEMPLOS.mixto.circuito, EJEMPLOS.mixto.tension);
    expect(res.req).toBeCloseTo(8, 9);
    expect(res.corriente).toBeCloseTo(3, 9);
    expect(el(res, '1').v).toBeCloseTo(12, 9);
    expect(el(res, 'A').v).toBeCloseTo(12, 9);
    expect(el(res, '2').i).toBeCloseTo(2, 9);
    expect(el(res, '3').i).toBeCloseTo(1, 9);
    expect(res.potencia).toBeCloseTo(72, 9);
  });
  it('serie: 100 + 220 + 330 Ω a 12 V → 650 Ω, 18,46 mA; caídas 1,846 V, 4,062 V, 6,092 V', () => {
    const res = calcular(EJEMPLOS.serie.circuito, EJEMPLOS.serie.tension);
    expect(res.req).toBe(650);
    expect(res.corriente).toBeCloseTo(12 / 650, 12);
    expect(formatear(res.corriente!, 'A')).toBe(`18,46${NB}mA`);
    expect(el(res, '1').v).toBeCloseTo(1.8462, 4);
    expect(el(res, '2').v).toBeCloseTo(4.0615, 4);
    expect(el(res, '3').v).toBeCloseTo(6.0923, 4);
  });
  it('paralelo: 3 × 24 Ω a 240 V → 8 Ω, 30 A, 10 A por rama, 2400 W cada una, 7200 W', () => {
    const res = calcular(EJEMPLOS.paralelo.circuito, EJEMPLOS.paralelo.tension);
    expect(res.req).toBeCloseTo(8, 9);
    expect(res.corriente).toBeCloseTo(30, 9);
    for (const e of res.resistencias) {
      expect(e.i).toBeCloseTo(10, 9);
      expect(e.v).toBe(240);
      expect(e.p).toBeCloseTo(2400, 6);
    }
    expect(res.potencia).toBeCloseTo(7200, 6);
    expect(res.pasos.some((p) => p.lineas.some((l) => l.includes(`Las 3 ramas son iguales: R_eq = R / n = 24${NB}Ω / 3 = 8${NB}Ω`)))).toBe(true);
  });
});

describe('resistencia equivalente', () => {
  it('serie y paralelo básicos', () => {
    expect(resistenciaEquivalente(serie(r(100), r(220), r(330)))).toBe(650);
    expect(resistenciaEquivalente(paralelo(r(6), r(12)))).toBeCloseTo(4, 12);
    expect(resistenciaEquivalente(paralelo(r(10), r(15)))).toBeCloseTo(6, 12);
    expect(resistenciaEquivalente(paralelo(r(4700), r(10000)))).toBeCloseTo(3197.279, 3);
    expect(resistenciaEquivalente(paralelo(r(1), r(1), r(1)))).toBeCloseTo(1 / 3, 12);
  });
  it('grupos anidados: (10 + (20 ∥ (5 + 15))) ∥ 40 = 13,33 Ω', () => {
    const c = paralelo(serie(r(10), paralelo(r(20), serie(r(5), r(15)))), r(40));
    expect(resistenciaEquivalente(c)).toBeCloseTo(40 / 3, 12);
  });
  it('en paralelo, R_eq es menor que la rama más pequeña', () => {
    expect(resistenciaEquivalente(paralelo(r(1), r(1e6)))).toBeLessThan(1);
  });
  it('una rama de 0 Ω anula el paralelo', () => {
    expect(resistenciaEquivalente(paralelo(r(0), r(10)))).toBe(0);
  });
});

describe('reparto con grupos anidados y leyes de Kirchhoff', () => {
  it('(10 + (20 ∥ (5 + 15))) ∥ 40 a 40 V', () => {
    const c = paralelo(serie(r(10), paralelo(r(20), serie(r(5), r(15)))), r(40));
    const res = calcular(c, 40);
    expect(res.ok).toBe(true);
    // Rama 1 (grupo A = 20 Ω): 2 A; rama R_5 = 40 Ω: 1 A; total 3 A.
    expect(el(res, 'A').i).toBeCloseTo(2, 9);
    expect(el(res, '5').i).toBeCloseTo(1, 9);
    expect(res.corriente).toBeCloseTo(3, 9);
    expect(el(res, '1').v).toBeCloseTo(20, 9); // 10 Ω · 2 A
    expect(el(res, 'B').v).toBeCloseTo(20, 9); // 10 Ω · 2 A
    expect(el(res, '2').i).toBeCloseTo(1, 9); // 20 V / 20 Ω
    expect(el(res, 'C').i).toBeCloseTo(1, 9); // 20 V / 20 Ω
    expect(el(res, '3').v).toBeCloseTo(5, 9);
    expect(el(res, '4').v).toBeCloseTo(15, 9);
  });

  it('propiedades en circuitos aleatorios: ΣV en serie, ΣI en paralelo y ΣP = V·I', () => {
    let semilla = 12345;
    const azar = () => ((semilla = (semilla * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const arbol = (nivel: number): Nodo => {
      if (nivel >= 3 || azar() < 0.45) return r(Math.round(1 + azar() * 999));
      const hijos = Array.from({ length: 2 + Math.floor(azar() * 3) }, () => arbol(nivel + 1));
      return { tipo: azar() < 0.5 ? 'serie' : 'paralelo', hijos };
    };
    for (let n = 0; n < 200; n++) {
      const c = arbol(0);
      const V = 1 + azar() * 480;
      const res = calcular(c, V);
      expect(res.ok).toBe(true);
      const tol = (x: number) => Math.max(1e-9, Math.abs(x) * 1e-9);
      for (const g of res.elementos.filter((e) => e.tipo !== 'r')) {
        const hijos = g.hijos.map((h) => el(res, h));
        if (g.tipo === 'serie') {
          const sv = hijos.reduce((a, h) => a + h.v!, 0);
          expect(Math.abs(sv - g.v!)).toBeLessThan(tol(g.v!));
          for (const h of hijos) expect(Math.abs(h.i! - g.i!)).toBeLessThan(tol(g.i!));
        } else {
          const si = hijos.reduce((a, h) => a + h.i!, 0);
          expect(Math.abs(si - g.i!)).toBeLessThan(tol(g.i!));
          for (const h of hijos) expect(h.v).toBe(g.v);
        }
      }
      const sp = res.resistencias.reduce((a, e) => a + e.p!, 0);
      expect(Math.abs(sp - res.potencia!)).toBeLessThan(tol(res.potencia!) * 10);
      expect(res.potencia).toBeCloseTo(V * res.corriente!, 6);
    }
  });
});

describe('casos límite y errores', () => {
  it('sin tensión: solo R_eq y pasos de reducción', () => {
    const res = calcular(EJEMPLOS.mixto.circuito, null);
    expect(res.ok).toBe(true);
    expect(res.req).toBeCloseTo(8, 9);
    expect(res.corriente).toBeUndefined();
    expect(res.resistencias.every((e) => e.i === undefined)).toBe(true);
    expect(res.pasos.map((p) => p.titulo)).toEqual(['Datos', 'Grupo A (paralelo)', 'Resistencia equivalente del circuito completo (serie)']);
  });
  it('rama de 0 Ω en paralelo: las demás ramas quedan sin corriente y hay aviso', () => {
    const res = calcular(expr('0 // 10 + 5'), 10);
    expect(res.ok).toBe(true);
    expect(res.req).toBe(5);
    expect(el(res, '1').i).toBeCloseTo(2, 9);
    expect(el(res, '2').i).toBe(0);
    expect(res.avisos.some((a) => a.includes('cortocircuito'))).toBe(true);
  });
  it('cortocircuito con tensión: error, pero R_eq = 0 se informa', () => {
    const res = calcular(serie(r(0)), 12);
    expect(res.ok).toBe(false);
    expect(res.req).toBe(0);
    expect(res.errores[0]?.mensaje).toMatch(/cortocircuito/);
  });
  it('tensión 0 V: corrientes nulas', () => {
    const res = calcular(EJEMPLOS.mixto.circuito, 0);
    expect(res.ok).toBe(true);
    expect(res.corriente).toBe(0);
    expect(res.resistencias.every((e) => e.i === 0 && e.p === 0)).toBe(true);
  });
  it('valor no válido o negativo: error con la etiqueta del campo', () => {
    const res = calcular(serie(r(10), r(NaN), r(-3)), 12);
    expect(res.ok).toBe(false);
    expect(res.errores.map((e) => e.etiqueta)).toEqual(['2', '3']);
    expect(res.req).toBeUndefined();
  });
  it('grupo vacío y circuito vacío', () => {
    expect(calcular(serie(r(10), paralelo()), null).errores[0]).toMatchObject({ etiqueta: 'A' });
    expect(calcular(serie(), null).errores[0]).toMatchObject({ etiqueta: 'eq' });
  });
  it('tensión negativa: error en «tension»', () => {
    expect(calcular(serie(r(10)), -5).errores[0]).toMatchObject({ etiqueta: 'tension' });
  });
  it('una resistencia sola se envuelve en un grupo', () => {
    const res = calcular(r(10), 5);
    expect(res.req).toBe(10);
    expect(res.corriente).toBeCloseTo(0.5, 12);
    expect(res.expresion).toBe('R_1');
  });
  it('grupo de un solo elemento: aviso', () => {
    const res = calcular(serie(r(10), paralelo(r(5))), null);
    expect(res.req).toBe(15);
    expect(res.avisos[0]).toMatch(/un solo elemento/);
  });
});

describe('pasos «Cómo se calculó»', () => {
  const res = calcular(EJEMPLOS.mixto.circuito, 24);
  const lineas = res.pasos.flatMap((p) => p.lineas);
  it('suma de inversos con siemens y producto entre la suma', () => {
    expect(lineas).toContain(`1/R_A = 1/R_2 + 1/R_3 = 166,7${NB}mS + 83,33${NB}mS = 250${NB}mS (siemens: 1 S = 1/Ω)`);
    expect(lineas).toContain(`R_A = 1 / 250${NB}mS = 4${NB}Ω`);
    expect(lineas.some((l) => l.includes(`(6${NB}Ω · 12${NB}Ω) / (6${NB}Ω + 12${NB}Ω) = 4${NB}Ω`))).toBe(true);
  });
  it('ley de Ohm, divisores y comprobaciones de Kirchhoff', () => {
    expect(lineas).toContain(`I = V / R_eq = 24${NB}V / 8${NB}Ω = 3${NB}A`);
    expect(lineas).toContain(`V_1 = I · R_1 = 3${NB}A · 4${NB}Ω = 12${NB}V`);
    expect(lineas).toContain(`I_2 = V_A / R_2 = 12${NB}V / 6${NB}Ω = 2${NB}A`);
    expect(lineas.some((l) => l.includes('segunda ley de Kirchhoff'))).toBe(true);
    expect(lineas.some((l) => l.includes('primera ley de Kirchhoff'))).toBe(true);
    expect(lineas.at(-1)).toBe(`Total: P = V · I = 24${NB}V · 3${NB}A = 72${NB}W; suma de potencias: 36${NB}W + 24${NB}W + 12${NB}W = 72${NB}W ✓`);
  });
  it('orden: reducción de adentro hacia afuera, reparto de afuera hacia adentro', () => {
    const t = res.pasos.map((p) => p.titulo);
    expect(t.indexOf('Grupo A (paralelo)')).toBeLessThan(t.findIndex((x) => x.startsWith('Resistencia equivalente')));
    expect(t.findIndex((x) => x.startsWith('Reparto en el circuito completo'))).toBeLessThan(t.findIndex((x) => x.startsWith('Reparto en el grupo A')));
  });
});

describe('etiquetas', () => {
  it('resistencias R_1…R_n y grupos A, B… en orden de lectura', () => {
    const c = serie(r(1), paralelo(r(2), serie(r(3), r(4))), paralelo(r(5), r(6)));
    const m = etiquetar(c);
    expect([...m.values()]).toEqual(['eq', '1', 'A', '2', 'B', '3', '4', 'C', '5', '6']);
  });
  it('más de 26 grupos: AA, AB…', () => {
    const c = serie(...Array.from({ length: 28 }, () => paralelo(r(1), r(1))));
    const grupos = calcular(c, null).grupos.map((g) => g.etiqueta);
    expect(grupos.slice(24)).toEqual(['Y', 'Z', 'AA', 'AB']);
  });
});

describe('leerValor', () => {
  it.each([
    ['220', 220],
    ['4,7k', 4700],
    ['4.7k', 4700],
    ['4,7 kΩ', 4700],
    ['4k7', 4700],
    ['2R2', 2.2],
    ['R47', 0.47],
    ['1M', 1e6],
    ['1 MΩ', 1e6],
    ['1 M\u2126', 1e6], // signo de ohmio U+2126
    ['10 ohm', 10],
    ['10 ohmios', 10],
    ['0,5', 0.5],
    ['0', 0],
    ['500m', 0.5],
    ['1.000,5', 1000.5],
    ['1 000', 1000],
  ])('«%s» → %d Ω', (t, v) => {
    expect(leerValor(t)).toBeCloseTo(v, 9);
  });
  it.each(['', '  ', 'abc', '-5', 'k', '4,7x', ',', '4,5k7', 'R'])('«%s» → null', (t) => {
    expect(leerValor(t)).toBeNull();
  });
  it('tensiones', () => {
    expect(leerValor('24', 'V')).toBe(24);
    expect(leerValor('120 V', 'V')).toBe(120);
    expect(leerValor('13,8 kV', 'V')).toBe(13800);
    expect(leerValor('500 mV', 'V')).toBe(0.5);
    expect(leerValor('2R2', 'V')).toBeNull();
  });
});

describe('parsearExpresion', () => {
  it.each([
    ['4 + (6 // 12)', 8],
    ['4 + 6 // 12', 8], // el paralelo va primero
    ['(4 + 6) // 12', 120 / 22],
    ['4,7k | 10k', 47000000 / 14700],
    ['1 ∥ 1 ∥ 1', 1 / 3],
    ['1 || 1', 0.5],
    ['1 ‖ 1', 0.5],
    ['100', 100],
    ['((10))', 10],
    ['100 Ω + 2k2 + 1,5 kΩ', 3800],
  ])('«%s» → R_eq = %d Ω', (t, v) => {
    expect(resistenciaEquivalente(expr(t))).toBeCloseTo(v, 9);
  });
  it('aplana grupos del mismo tipo y la raíz es un grupo', () => {
    expect(expr('(1 + 2) + 3')).toEqual(serie(r(1), r(2), r(3)));
    expect(expr('1 // (2 // 3)')).toEqual(paralelo(r(1), r(2), r(3)));
    expect(expr('7')).toEqual(serie(r(7)));
  });
  it.each([
    ['', /Escribe el circuito/],
    ['4 +', /Falta un valor al final/],
    ['+ 4', /Falta un valor antes de «\+»/],
    ['(4 + 6', /Falta cerrar un paréntesis/],
    ['4 + 6)', /Sobra un paréntesis/],
    ['4 / 6', /una sola «\/» no vale/],
    ['4 + x', /«x» no es un valor/],
    ['4 6', /Falta «\+» o «\/\/»/],
    ['()', /Falta un valor antes de «\)»/],
    ['4 + -2', /no es un valor/],
  ])('«%s» → error', (t, re) => {
    const p = parsearExpresion(t);
    expect(p.circuito).toBeNull();
    expect(p.errores[0]).toMatch(re);
  });
  it(`limita a ${MAX_RESISTENCIAS} resistencias`, () => {
    expect(parsearExpresion(Array(MAX_RESISTENCIAS + 1).fill('1').join('+')).errores[0]).toMatch(/hasta/);
    expect(parsearExpresion(Array(MAX_RESISTENCIAS).fill('1').join('+')).errores).toEqual([]);
  });
});

describe('aTexto (expresión editable)', () => {
  it('formato corto', () => {
    expect(aTexto(EJEMPLOS.mixto.circuito)).toBe('4 + (6 // 12)');
    expect(aTexto(serie(r(4700), paralelo(r(1e6), r(0.47))))).toBe('4,7k + (1M // 0,47)');
    expect(valorCorto(2200)).toBe('2,2k');
  });
  it('ida y vuelta: parsearExpresion(aTexto(c)) da el mismo circuito', () => {
    const casos: Grupo[] = [
      EJEMPLOS.mixto.circuito,
      EJEMPLOS.serie.circuito,
      EJEMPLOS.paralelo.circuito,
      paralelo(serie(r(10), paralelo(r(20), serie(r(5), r(15)))), r(40)),
      serie(r(3.3e3), r(0.1), r(1.5e6), r(123.456)),
    ];
    for (const c of casos) expect(expr(aTexto(c))).toEqual(c);
  });
});

describe('formato', () => {
  it.each([
    [4700, 'Ω', `4,7${NB}kΩ`],
    [3196.72, 'Ω', `3,197${NB}kΩ`],
    [999.96, 'Ω', `1${NB}kΩ`],
    [0.0184615, 'A', `18,46${NB}mA`],
    [0, 'V', `0${NB}V`],
    [72, 'W', `72${NB}W`],
    [7200, 'W', `7,2${NB}kW`],
    [1.5e6, 'Ω', `1,5${NB}MΩ`],
    [0.25, 'S', `250${NB}mS`],
    [2.5e-6, 'A', `2,5${NB}µA`],
  ])('%d %s → «%s»', (x, u, s) => {
    expect(formatear(x, u)).toBe(s);
  });
  it('formatearNumero', () => {
    expect(formatearNumero(3.636363)).toBe('3,636');
    expect(formatearNumero(12)).toBe('12');
    expect(formatearNumero(0.000001234)).toBe('0,000001234');
    expect(formatearNumero(NaN)).toBe('—');
  });
});
