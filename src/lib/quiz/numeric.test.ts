import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  calificarNumerica, dentroDeTolerancia, factorUnidad, formatearCantidad, formatearNumero, leerNumero, parseUnidad,
  type RespuestaNumerica,
} from './numeric.ts';

const I: RespuestaNumerica = { valor: 12.5, unidad: 'A', tolerancia: { rel: 0.02 }, decimales: 1 };

describe('leerNumero', () => {
  it.each([
    ['12,5', 12.5],
    ['12.5', 12.5],
    ['1.234,5', 1234.5],
    ['1,234.5', 1234.5],
    ['1.234.567', 1234567],
    ['1,234,567.25', 1234567.25],
    ['13 800', 13800],
    ['12 500,5', 12500.5],
    [',5', 0.5],
    ['-3,2', -3.2],
    ['−3,2', -3.2],
    ['+7', 7],
    ['1,5e3', 1500],
    ['2.5E-3', 0.0025],
    ['12.', 12],
    ['  0,85  ', 0.85],
  ])('«%s» → %d', (s, v) => {
    expect(leerNumero(s)?.valor).toBeCloseTo(v, 10);
  });

  it('separa la unidad', () => {
    expect(leerNumero('12,5 A')).toMatchObject({ valor: 12.5, unidad: 'A' });
    expect(leerNumero('12,5A')).toMatchObject({ valor: 12.5, unidad: 'A' });
    expect(leerNumero('0,0125 kA')).toMatchObject({ valor: 0.0125, unidad: 'kA' });
    expect(leerNumero('12500 mA')).toMatchObject({ valor: 12500, unidad: 'mA' });
    expect(leerNumero('13 800 V')).toMatchObject({ valor: 13800, unidad: 'V' });
    expect(leerNumero('12,5 A.')).toMatchObject({ valor: 12.5, unidad: 'A' });
  });

  it('ofrece la lectura con PUNTO de miles como alternativa (nunca con coma)', () => {
    expect(leerNumero('1.234')).toMatchObject({ valor: 1.234, alternativa: 1234 });
    expect(leerNumero('12.500 mA')).toMatchObject({ valor: 12.5, alternativa: 12500, unidad: 'mA' });
    expect(leerNumero('-1.500')).toMatchObject({ valor: -1.5, alternativa: -1500 });
    // Coma = decimal en es-VE: «12,500» es 12,5 y nada más.
    expect(leerNumero('12,500')).toMatchObject({ valor: 12.5, alternativa: null });
    expect(leerNumero('1,500')).toMatchObject({ valor: 1.5, alternativa: null });
    expect(leerNumero('0.125')?.alternativa).toBeNull();
    expect(leerNumero('12.5')?.alternativa).toBeNull();
    expect(leerNumero('1.2345')?.alternativa).toBeNull();
  });

  it('no acepta números infinitos ni NaN (el exponente se aplica antes de comprobar)', () => {
    expect(leerNumero('1e400')).toBeNull();
    expect(leerNumero('-1e400 A')).toBeNull();
    expect(leerNumero('0e400')).toBeNull();
    expect(leerNumero('1e-3')?.valor).toBe(0.001);
  });

  it.each(['', 'abc', 'A 12', '1.2.3', '1,2,3', '12 3', '1.234,5,6', '..5'])('rechaza «%s»', (s) => {
    expect(leerNumero(s)).toBeNull();
  });

  it('propiedad: cualquier número formateado con coma decimal se lee igual', () => {
    fc.assert(
      fc.property(fc.double({ min: -1e6, max: 1e6, noNaN: true, noDefaultInfinity: true }), fc.integer({ min: 0, max: 4 }), (x, d) => {
        const s = formatearNumero(x, d);
        const leido = leerNumero(s);
        expect(leido).not.toBeNull();
        expect(leido!.valor).toBeCloseTo(Number(x.toFixed(d)), 6);
      }),
    );
  });
});

describe('unidades', () => {
  it('reconoce prefijos SI', () => {
    expect(parseUnidad('mA')).toEqual({ canon: 'A', factor: 1e-3 });
    expect(parseUnidad('kA')).toEqual({ canon: 'A', factor: 1e3 });
    expect(parseUnidad('\u00B5F')?.factor).toBe(1e-6);
    expect(parseUnidad('\u03BCF')?.factor).toBe(1e-6); // mu griega
    expect(parseUnidad('uF')?.factor).toBe(1e-6);
    expect(parseUnidad('nF')?.factor).toBe(1e-9);
    expect(parseUnidad('pF')?.factor).toBe(1e-12);
    expect(parseUnidad('MW')).toEqual({ canon: 'W', factor: 1e6 });
    expect(parseUnidad('GWh')).toEqual({ canon: 'Wh', factor: 1e9 });
    expect(parseUnidad('kΩ')).toEqual({ canon: 'Ω', factor: 1e3 });
    expect(parseUnidad('k\u2126')).toEqual({ canon: 'Ω', factor: 1e3 }); // signo de ohmio U+2126
    expect(parseUnidad('mm²')?.factor).toBeCloseTo(1e-6, 15);
    expect(parseUnidad('mm2')?.canon).toBe('m²');
  });
  it('no confunde unidades con prefijos', () => {
    expect(parseUnidad('m')).toEqual({ canon: 'm', factor: 1 });
    expect(parseUnidad('min')).toEqual({ canon: 'min', factor: 1 });
    expect(parseUnidad('Pa')).toEqual({ canon: 'Pa', factor: 1 });
    expect(parseUnidad('kcmil')).toEqual({ canon: 'kcmil', factor: 1 });
    expect(parseUnidad('h')?.canon).toBe('h');
    expect(parseUnidad('kmin')).toBeNull();
    expect(parseUnidad('k%')).toBeNull();
  });
  it('tolera mayúsculas y alias comunes', () => {
    expect(parseUnidad('a')?.canon).toBe('A');
    expect(parseUnidad('KW')).toEqual({ canon: 'W', factor: 1e3 });
    expect(parseUnidad('kvar')?.canon).toBe('var');
    expect(parseUnidad('kVAR')).toEqual({ canon: 'var', factor: 1e3 });
    expect(parseUnidad('ohmios')?.canon).toBe('Ω');
    expect(parseUnidad('RPM')?.canon).toBe('rpm');
    expect(parseUnidad('ºC')?.canon).toBe('°C');
  });
  it('factorUnidad compara dimensiones', () => {
    expect(factorUnidad('', 'A')).toBe(1);
    expect(factorUnidad('mA', 'A')).toBeCloseTo(1e-3);
    expect(factorUnidad('A', 'kA')).toBeCloseTo(1e-3);
    expect(factorUnidad('V', 'A')).toBeNull();
    expect(factorUnidad('W', 'VA')).toBeNull();
    expect(factorUnidad('%', '')).toBe(0.01);
    expect(factorUnidad('A', '')).toBeNull();
    expect(factorUnidad('espiras', 'espiras')).toBe(1);
    expect(factorUnidad('vueltas', 'espiras')).toBeNull();
  });
});

describe('tolerancia y formato', () => {
  it('abs y rel', () => {
    expect(dentroDeTolerancia(12.7, 12.5, { rel: 0.02 })).toBe(true);
    expect(dentroDeTolerancia(12.8, 12.5, { rel: 0.02 })).toBe(false);
    expect(dentroDeTolerancia(17.2, 17, { abs: 0.2 })).toBe(true);
    expect(dentroDeTolerancia(17.21, 17, { abs: 0.2 })).toBe(false);
  });
  it('formatea en es-VE', () => {
    expect(formatearNumero(12.5, 1)).toBe('12,5');
    expect(formatearNumero(1800, 0)).toBe('1800');
    expect(formatearNumero(13800, 0)).toBe('13 800');
    expect(formatearNumero(0.08)).toBe('0,08');
    expect(formatearNumero(-0.04, 1)).toBe('0,0');
    expect(formatearCantidad(12.5, 'A', 1)).toBe('12,5 A');
    expect(formatearCantidad(30, '°', 0)).toBe('30°');
    expect(formatearCantidad(0.85, '', 2)).toBe('0,85');
  });
  it('sin decimales no altera lo escrito (hasta 12 cifras significativas)', () => {
    expect(formatearNumero(1234567)).toBe('1\u202F234\u202F567');
    expect(formatearNumero(123456.789)).toBe('123\u202F456,789');
    expect(formatearNumero(0.1 + 0.2)).toBe('0,3');
    expect(formatearNumero(12500 * 1e-3)).toBe('12,5');
    expect(formatearNumero(1e-7)).toBe('0,0000001');
  });
});

describe('calificarNumerica', () => {
  it.each(['12,5', '12.5', '12,5 A', '12.5A', '0,0125 kA', '12500 mA', '12,6', '12,4 a'])('acepta «%s»', (s) => {
    const r = calificarNumerica(s, I);
    expect(r.estado).toBe('correcta');
    expect(r.correcta).toBe(true);
    expect(r.completa).toBe(true);
  });

  it('vacía y formato no cuentan como intento', () => {
    expect(calificarNumerica('  ', I)).toMatchObject({ estado: 'vacia', completa: false, correcta: false });
    const f = calificarNumerica('doce', I);
    expect(f).toMatchObject({ estado: 'formato', completa: false });
    expect(f.mensaje).toContain('12,5 A');
  });

  it('revisa la dimensión de la unidad', () => {
    const r = calificarNumerica('12,5 V', I);
    expect(r).toMatchObject({ estado: 'unidad', completa: false, correcta: false });
    expect(r.mensaje).toBe('Revisa la unidad: se esperaba A.');
    expect(calificarNumerica('12,5 kg', I).mensaje).toBe('Revisa la unidad: se esperaba A.');
  });

  it('«Cerca: revisa el redondeo» dentro del 10 %', () => {
    const r = calificarNumerica('13', I);
    expect(r.estado).toBe('cerca');
    expect(r.completa).toBe(true);
    expect(r.mensaje).toContain('Cerca: revisa el redondeo');
    expect(calificarNumerica('13,7', I).estado).toBe('cerca');
    expect(calificarNumerica('11,3', I).estado).toBe('cerca');
    expect(calificarNumerica('13,8', I).estado).toBe('incorrecta');
    expect(calificarNumerica('14', I).estado).toBe('incorrecta');
  });

  it('detecta errores comunes (antes que «cerca»)', () => {
    const errores = [{ valor: 0.08 }, { valor: 13, tolerancia: { abs: 0.05 } }];
    const r = calificarNumerica('0,08', I, errores);
    expect(r).toMatchObject({ estado: 'error-comun', errorComun: 0, correcta: false, completa: true });
    expect(calificarNumerica('80 mA', I, errores).errorComun).toBe(0);
    expect(calificarNumerica('13', I, errores).errorComun).toBe(1);
    expect(calificarNumerica('13,2', I, errores).estado).toBe('cerca');
  });

  it('«Tu resultado» muestra lo que se escribió, sin redondear a 6 cifras', () => {
    const p: RespuestaNumerica = { valor: 1000, unidad: 'W', tolerancia: { rel: 0.02 }, decimales: 0 };
    expect(calificarNumerica('1.234.567', p).mensaje).toBe('Tu resultado: 1\u202F234\u202F567\u00A0W.');
    expect(calificarNumerica('1e400', I)).toMatchObject({ estado: 'formato', completa: false });
  });

  it('coma decimal: «12,500» es 12,5 y dispara el error común declarado', () => {
    const mA: RespuestaNumerica = { valor: 12500, unidad: 'mA', tolerancia: { rel: 0.02 }, decimales: 0 };
    const r = calificarNumerica('12,500', mA, [{ valor: 12.5 }]);
    expect(r).toMatchObject({ estado: 'error-comun', correcta: false, completa: true, errorComun: 0, aviso: null });
    const W: RespuestaNumerica = { valor: 1500, unidad: 'W', tolerancia: { rel: 0.02 }, decimales: 0 };
    expect(calificarNumerica('1,500', W, [{ valor: 1.5 }])).toMatchObject({ estado: 'error-comun', correcta: false });
    expect(calificarNumerica('1,500', W).estado).toBe('incorrecta');
  });

  it('punto ambiguo («1.500»): no se adivina; se pregunta y no cuenta como intento', () => {
    const W: RespuestaNumerica = { valor: 1500, unidad: 'W', tolerancia: { rel: 0.02 }, decimales: 0 };
    const r = calificarNumerica('1.500', W, [{ valor: 1.5 }]);
    expect(r).toMatchObject({ estado: 'ambigua', correcta: false, completa: false, errorComun: null });
    expect(r.mensaje).toBe('¿Quisiste decir 1500 o 1,5? Usa coma decimal y no uses separador de miles.');
    const m = calificarNumerica('12.500 mA', I);
    expect(m).toMatchObject({ estado: 'ambigua', completa: false });
    expect(m.mensaje).toBe('¿Quisiste decir 12\u202F500\u00A0mA o 12,5\u00A0mA? Usa coma decimal y no uses separador de miles.');
    expect(calificarNumerica('1.800', { valor: 1800, unidad: 'rpm', tolerancia: { abs: 1 }, decimales: 0 }).estado).toBe('ambigua');
  });

  it('punto como decimal sigue valiendo si esa lectura es la correcta', () => {
    expect(calificarNumerica('12.500', I)).toMatchObject({ estado: 'correcta', aviso: null });
    expect(calificarNumerica('12.500 A', I).correcta).toBe(true);
  });

  it('si ninguna lectura del punto es correcta, califica la de coma decimal y explica cómo se leyó', () => {
    const W: RespuestaNumerica = { valor: 1500, unidad: 'W', tolerancia: { rel: 0.02 }, decimales: 0 };
    const r = calificarNumerica('1.200', W);
    expect(r).toMatchObject({ estado: 'incorrecta', completa: true, valor: 1.2 });
    expect(r.aviso).toBe('Leímos «1.200» como 1,2. Si querías escribir 1200, escríbelo sin punto: no se usa separador de miles.');
  });

  it('respuestas sin unidad y en porcentaje', () => {
    const fp: RespuestaNumerica = { valor: 0.85, unidad: '', tolerancia: { abs: 0.01 }, decimales: 2 };
    expect(calificarNumerica('0,85', fp).correcta).toBe(true);
    expect(calificarNumerica('85 %', fp).correcta).toBe(true);
    expect(calificarNumerica('0,85 A', fp).mensaje).toBe('Revisa la unidad: esta respuesta no lleva unidad.');
    const pct: RespuestaNumerica = { valor: 3.2, unidad: '%', tolerancia: { abs: 0.1 }, decimales: 1 };
    expect(calificarNumerica('3,2 %', pct).correcta).toBe(true);
    expect(calificarNumerica('3,2', pct).correcta).toBe(true);
  });

  it('otras unidades con prefijo', () => {
    const r: RespuestaNumerica = { valor: 2.2, unidad: 'kΩ', tolerancia: { rel: 0.02 }, decimales: 1 };
    expect(calificarNumerica('2200 ohm', r).correcta).toBe(true);
    expect(calificarNumerica('2,2 kΩ', r).correcta).toBe(true);
    expect(calificarNumerica('0,0022 MΩ', r).correcta).toBe(true);
    const p: RespuestaNumerica = { valor: 27.9, unidad: 'kW', tolerancia: { rel: 0.02 }, decimales: 1 };
    expect(calificarNumerica('27 900 W', p).correcta).toBe(true);
    expect(calificarNumerica('27,9 kVA', p).estado).toBe('unidad');
  });
});
