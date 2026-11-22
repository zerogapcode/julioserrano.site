import { describe, expect, it } from 'vitest';
import {
  calcular,
  formatearAngulo,
  formatearCantidad,
  formatearFp,
  leerCantidad,
  MAGNITUDES,
  resolver,
  type Calculo,
  type Conexion,
  type Datos,
  type Magnitud,
  type Modo,
  type Resultado,
} from './ley-de-ohm-y-potencia.ts';

/** Los textos usan espacio no separable entre número y unidad: se normaliza para comparar. */
const n = (s: string) => s.replace(/[  ]/g, ' ');

function ok(c: Calculo): Resultado {
  if (!c.ok) throw new Error(`se esperaba un resultado y hubo errores: ${c.errores.map((e) => e.mensaje).join(' | ')}`);
  return c.resultado;
}
function errores(c: Calculo): string[] {
  if (c.ok) throw new Error('se esperaban errores');
  return c.errores.map((e) => e.mensaje);
}
const fila = (r: Resultado, clave: string) => {
  const f = r.filas.find((x) => x.clave === clave);
  if (!f) throw new Error(`sin fila ${clave}`);
  return f;
};

describe('valores de aceptación (docs/plan/contenido.md §7, C01)', () => {
  it('120 V y 1500 W dan 12,5 A y 9,6 Ω (CC)', () => {
    const r = ok(calcular({ modo: 'cc', V: 120, P: 1500 }));
    expect(r.I).toBeCloseTo(12.5, 10);
    expect(r.Z).toBeCloseTo(9.6, 10);
    expect(n(fila(r, 'I').valor)).toBe('12,5 A');
    expect(n(fila(r, 'R').valor)).toBe('9,6 Ω');
    expect(n(r.resumen)).toBe('Corriente: 12,5 A · Resistencia: 9,6 Ω.');
  });

  it('120 V y 1500 W dan 12,5 A y 9,6 Ω (CA monofásica con FP = 1)', () => {
    const r = ok(calcular({ modo: 'ca1', V: 120, P: 1500, fp: 1 }));
    expect(n(fila(r, 'I').valor)).toBe('12,5 A');
    expect(n(fila(r, 'R').valor)).toBe('9,6 Ω');
    expect(r.R).toBeCloseTo(9.6, 10);
    expect(r.X).toBe(0);
    expect(r.Q).toBe(0);
  });

  it('480 V, 40 A y FP 0,85 dan 28,27 kW (CA trifásica)', () => {
    const r = ok(calcular({ modo: 'ca3', V: 480, I: 40, fp: 0.85 }));
    expect(r.P).toBeCloseTo(Math.sqrt(3) * 480 * 40 * 0.85, 8);
    expect(r.P / 1000).toBeCloseTo(28.27, 2);
    expect(n(fila(r, 'P').valor)).toBe('28,27 kW');
    expect(n(fila(r, 'S').valor)).toBe('33,26 kVA');
    expect(n(r.resumen)).toContain('Potencia activa total: 28,27 kW');
  });

  it('las mismas pruebas desde los textos del formulario (coma, punto, unidades)', () => {
    const a = ok(resolver({ modo: 'cc', V: '120', P: '1 500' }));
    expect(n(a.resumen)).toBe('Corriente: 12,5 A · Resistencia: 9,6 Ω.');
    const b = ok(resolver({ modo: 'cc', V: '120 V', P: '1,5', unidades: { P: 1000 } }));
    expect(b.I).toBeCloseTo(12.5, 10);
    const c = ok(resolver({ modo: 'ca3', V: '480', I: '40', fp: '0,85' }));
    expect(n(fila(c, 'P').valor)).toBe('28,27 kW');
    const d = ok(resolver({ modo: 'ca3', V: '0.48 kV', I: '40 A', fp: '85 %' }));
    expect(n(fila(d, 'P').valor)).toBe('28,27 kW');
  });
});

describe('todas las parejas de datos son coherentes', () => {
  const casos: { modo: Modo; conexion?: Conexion; ref: Record<Magnitud, number>; fp: number }[] = [
    { modo: 'cc', ref: { V: 120, I: 12.5, R: 9.6, P: 1500 }, fp: 1 },
    { modo: 'ca1', ref: { V: 240, I: 8, R: 30, P: 1536 }, fp: 0.8 },
    {
      modo: 'ca3',
      conexion: 'estrella',
      ref: { V: 480, I: 40, R: 480 / Math.sqrt(3) / 40, P: Math.sqrt(3) * 480 * 40 * 0.85 },
      fp: 0.85,
    },
    {
      modo: 'ca3',
      conexion: 'triangulo',
      ref: { V: 480, I: 40, R: 480 / (40 / Math.sqrt(3)), P: Math.sqrt(3) * 480 * 40 * 0.85 },
      fp: 0.85,
    },
  ];
  const parejas: [Magnitud, Magnitud][] = [];
  MAGNITUDES.forEach((a, i) => MAGNITUDES.slice(i + 1).forEach((b) => parejas.push([a, b])));

  for (const caso of casos)
    for (const [a, b] of parejas)
      it(`${caso.modo}${caso.conexion ? ` (${caso.conexion})` : ''}: ${a} y ${b}`, () => {
        const d: Datos = { modo: caso.modo, conexion: caso.conexion, fp: caso.fp, [a]: caso.ref[a], [b]: caso.ref[b] };
        const r = ok(calcular(d));
        expect(r.V).toBeCloseTo(caso.ref.V, 8);
        expect(r.I).toBeCloseTo(caso.ref.I, 8);
        expect(r.Z).toBeCloseTo(caso.ref.R, 8);
        expect(r.P).toBeCloseTo(caso.ref.P, 6);
        expect(r.conocidas).toEqual([a, b]);
        expect(r.pasos.length).toBeGreaterThanOrEqual(2);
        expect(r.comprobacion.endsWith('✓')).toBe(true);
        for (const m of MAGNITUDES) expect(fila(r, m).dato).toBe(m === a || m === b);
      });

  it('CA: triángulo de potencias e impedancias', () => {
    const r = ok(calcular({ modo: 'ca1', V: 240, I: 8, fp: 0.8 }));
    expect(r.S).toBeCloseTo(1920, 8);
    expect(r.Q).toBeCloseTo(1152, 8);
    expect(r.R).toBeCloseTo(24, 8);
    expect(r.X).toBeCloseTo(18, 8);
    expect(r.phi).toBeCloseTo(36.87, 2);
    expect(r.S ** 2).toBeCloseTo(r.P ** 2 + r.Q ** 2, 4);
  });

  it('3φ: valores por fase según la conexión', () => {
    const y = ok(calcular({ modo: 'ca3', V: 480, I: 40, fp: 0.85, conexion: 'estrella' }));
    expect(y.Vf).toBeCloseTo(277.13, 2);
    expect(y.If).toBeCloseTo(40, 10);
    expect(n(fila(y, 'R').valor)).toBe('6,928 Ω');
    const d = ok(calcular({ modo: 'ca3', V: 480, I: 40, fp: 0.85, conexion: 'triangulo' }));
    expect(d.Vf).toBeCloseTo(480, 10);
    expect(d.If).toBeCloseTo(23.094, 3);
    expect(d.P).toBeCloseTo(y.P, 8);
    expect(ok(calcular({ modo: 'ca3', V: 480, I: 40, fp: 0.85 })).conexion).toBe('estrella');
  });

  it('CC ignora el FP y no da valores por fase', () => {
    const r = ok(calcular({ modo: 'cc', I: 2, R: 10, fp: 0.5 }));
    expect(r.V).toBe(20);
    expect(r.P).toBe(40);
    expect(r.fp).toBe(1);
    expect(r.Vf).toBeNull();
    expect(r.filas).toHaveLength(4);
  });
});

describe('pasos de «Cómo se calculó»', () => {
  it('CC con V y P', () => {
    const r = ok(calcular({ modo: 'cc', V: 120, P: 1500 }));
    expect(r.pasos.map((p) => `${n(p.formula)} = ${n(p.sustitucion)} = ${n(p.resultado)}`)).toEqual([
      'I = P / V = 1500 W / 120 V = 12,5 A',
      'R = V² / P = (120 V)² / 1500 W = 9,6 Ω',
    ]);
    expect(n(r.comprobacion)).toBe('V = I · R = 12,5 A · 9,6 Ω = 120 V ✓');
  });

  it('3φ con V_L, I_L y FP', () => {
    const r = ok(calcular({ modo: 'ca3', V: 480, I: 40, fp: 0.85 }));
    const t = r.pasos.map((p) => `${n(p.formula)} = ${n(p.sustitucion)} = ${n(p.resultado)}`);
    expect(t[0]).toBe('S = √3 · V_L · I_L = √3 · 480 V · 40 A = 33,26 kVA');
    expect(t[1]).toBe('P = S · FP = 33,26 kVA · 0,85 = 28,27 kW');
    expect(r.pasos.find((p) => p.formula === 'I_f = I_L')?.sustitucion).toBe('');
    expect(t).toContain('φ = arccos FP = arccos 0,85 = 31,8°');
    expect(t).toContain('Q = S · sen φ = 33,26 kVA · sen 31,8° = 17,52 kVAR');
  });
});

describe('errores y avisos', () => {
  it('pide exactamente dos valores', () => {
    expect(errores(calcular({ modo: 'cc' }))[0]).toMatch(/dos de los cuatro/);
    expect(errores(calcular({ modo: 'cc', V: 120 }))[0]).toMatch(/Falta un dato/);
    expect(errores(calcular({ modo: 'cc', V: 120, I: 2, R: 60 }))[0]).toMatch(/Escribiste 3 valores/);
  });
  it('valores positivos', () => {
    const c = calcular({ modo: 'cc', V: -120, I: 2 });
    expect(c.ok).toBe(false);
    if (!c.ok) expect(c.errores[0]).toEqual({ campo: 'V', mensaje: 'Tensión: debe ser mayor que cero.' });
    expect(errores(calcular({ modo: 'ca3', V: 480, I: 0, fp: 0.85 }))[0]).toBe('Corriente de línea: debe ser mayor que cero.');
  });
  it('FP obligatorio en CA y entre 0 y 1', () => {
    expect(errores(calcular({ modo: 'ca1', V: 120, I: 2 }))[0]).toMatch(/^Factor de potencia: escríbelo/);
    expect(errores(calcular({ modo: 'ca1', V: 120, I: 2, fp: 1.2 }))[0]).toMatch(/no mayor que 1/);
    expect(errores(calcular({ modo: 'ca1', V: 120, I: 2, fp: 0 }))[0]).toMatch(/mayor que 0/);
    expect(errores(resolver({ modo: 'ca1', V: '120', I: '2', fp: '85' }))[0]).toMatch(/no mayor que 1/);
  });
  it('textos que no son números o unidades de otro campo', () => {
    expect(errores(resolver({ modo: 'cc', V: 'abc', I: '2' }))).toEqual(['Tensión: «abc» no es un número.']);
    expect(errores(resolver({ modo: 'cc', V: '120 A', I: '2' }))).toEqual(['Tensión: no reconozco la unidad «A».']);
    const c = resolver({ modo: 'ca3', V: '480', I: '40', fp: 'x' });
    expect(c.ok).toBe(false);
    if (!c.ok) expect(c.errores[0]?.campo).toBe('fp');
  });
  it('avisos: FP = 1, FP bajo y «1.500»', () => {
    expect(ok(calcular({ modo: 'ca1', V: 120, P: 1500, fp: 1 })).avisos[0]).toMatch(/resistiva pura/);
    expect(ok(calcular({ modo: 'ca1', V: 120, I: 2, fp: 0.3 })).avisos[0]).toMatch(/menor que 0,5/);
    const r = ok(resolver({ modo: 'cc', V: '120', P: '1.500' }));
    expect(r.P).toBe(1.5);
    expect(n(r.avisos[0] ?? '')).toMatch(/^Potencia: «1\.500» se tomó como 1,5.*Si querías 1500/);
    expect(ok(resolver({ modo: 'cc', V: '120', R: '6,928' })).avisos).toEqual([]);
  });
});

describe('leerCantidad', () => {
  it('coma o punto, espacios y signo', () => {
    expect(leerCantidad('12,5', 'I')).toEqual({ estado: 'ok', valor: 12.5 });
    expect(leerCantidad('12.5', 'I')).toEqual({ estado: 'ok', valor: 12.5 });
    expect(leerCantidad(' 13 800 ', 'V')).toEqual({ estado: 'ok', valor: 13800 });
    expect(leerCantidad('', 'V')).toEqual({ estado: 'vacio' });
    expect(leerCantidad(undefined, 'V')).toEqual({ estado: 'vacio' });
    expect(leerCantidad('−5', 'V')).toEqual({ estado: 'ok', valor: -5 });
  });
  it('prefijos y unidades escritos', () => {
    const v = (t: string, c: 'V' | 'I' | 'R' | 'P', m = 1) => {
      const l = leerCantidad(t, c, m);
      return l.estado === 'ok' ? l.valor : l.estado;
    };
    expect(v('1,5 kW', 'P')).toBe(1500);
    expect(v('1,5 KW', 'P')).toBe(1500);
    expect(v('1500 W', 'P', 1000)).toBe(1500); // la unidad escrita manda sobre el selector
    expect(v('1,5', 'P', 1000)).toBe(1500);
    expect(v('250 mA', 'I')).toBeCloseTo(0.25, 12);
    expect(v('4,7 kΩ', 'R')).toBe(4700);
    expect(v('4,7 k', 'R')).toBe(4700);
    expect(v('10 ohm', 'R')).toBe(10);
    expect(v('10 Ω', 'R')).toBe(10); // signo de ohmio (U+2126)
    expect(v('2 MΩ', 'R')).toBe(2e6);
    expect(v('13,8 kV', 'V')).toBe(13800);
    expect(v('120 A', 'V')).toBe('error');
    expect(v('12 xyz', 'I')).toBe('error');
  });
  it('factor de potencia en número o porcentaje', () => {
    expect(leerCantidad('0,85', 'fp')).toEqual({ estado: 'ok', valor: 0.85 });
    expect(leerCantidad('85 %', 'fp')).toEqual({ estado: 'ok', valor: 0.85 });
    expect(leerCantidad('85%', 'fp')).toEqual({ estado: 'ok', valor: 0.85 });
    expect(leerCantidad('0,85 kW', 'fp').estado).toBe('error');
  });
});

describe('formato de salida', () => {
  it('coma decimal, prefijo automático y 4 cifras significativas', () => {
    expect(n(formatearCantidad(28267.2, 'W'))).toBe('28,27 kW');
    expect(n(formatearCantidad(1500, 'W'))).toBe('1500 W');
    expect(n(formatearCantidad(12.5, 'A'))).toBe('12,5 A');
    expect(n(formatearCantidad(9.6, 'Ω'))).toBe('9,6 Ω');
    expect(n(formatearCantidad(13800, 'V'))).toBe('13,8 kV');
    expect(n(formatearCantidad(0.0125, 'A'))).toBe('12,5 mA');
    expect(n(formatearCantidad(17518.3, 'VAR'))).toBe('17,52 kVAR');
    expect(n(formatearCantidad(9999999, 'W'))).toBe('10 MW');
    expect(n(formatearCantidad(0, 'VAR'))).toBe('0 VAR');
    expect(formatearCantidad(Number.NaN, 'V')).toBe('—');
    expect(formatearCantidad(12.5, 'A')).toBe('12,5 A');
  });
  it('FP y ángulo', () => {
    expect(formatearFp(0.85)).toBe('0,85');
    expect(formatearFp(1)).toBe('1');
    expect(formatearAngulo(31.788)).toBe('31,8°');
    expect(formatearAngulo(0)).toBe('0°');
  });
});
