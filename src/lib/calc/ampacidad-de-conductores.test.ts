import { readFileSync, writeFileSync } from 'node:fs';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { HtmlValidate } from 'html-validate';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  TABLAS_C09,
  calcularC09,
  calibresDe,
  claveCalibre,
  esHasta1AWG,
  etiquetaCalibre,
  evaluarCalibre,
  factorAgrupamiento,
  factorTemperatura,
  fmtAmp,
  fmtExacto,
  fmtFactor,
  fmtMin,
  fmtMm2,
  leerCampo,
  leerRango,
  prepararDatos,
  rangoCalibre,
  resumenC09,
  temperaturaTerminales,
  tiposDeTitulo,
  type DatosC09,
  type EntradaC09,
  type FalloC09,
  type Material,
  type ResultadoC09,
  type TablaFuente,
  type TablasFuente,
  type Temperatura,
} from './ampacidad-de-conductores.ts';

/* Las tablas se leen de src/data/tablas (nunca valores de memoria). */
const leerTabla = (id: string): TablaFuente =>
  JSON.parse(readFileSync(new URL(`../../data/tablas/${id}.json`, import.meta.url), 'utf8')) as TablaFuente;
const FUENTES = Object.fromEntries(TABLAS_C09.map((id) => [id, leerTabla(id)])) as unknown as TablasFuente;
const D: DatosC09 = prepararDatos(FUENTES);

type Fila = Readonly<Record<string, string | number | null>>;
/** Celda de una tabla fuente, para comparar con lo que calcula la herramienta sin teclear valores normativos. */
function celda(id: string, col: string, donde: (f: Fila) => boolean): number {
  const f = leerTabla(id).filas.find(donde);
  const v = f?.[col];
  if (typeof v !== 'number') throw new Error(`celda no numérica: ${id} ${col}`);
  return v;
}
const amp = (calibre: string, col: string): number => celda('cen-310-16', col, (f) => f['calibre'] === calibre);
const ft = (rango: string, col: string): number => celda('cen-310-16-correccion-temperatura', col, (f) => f['rango'] === rango);
const fa = (rango: string): number => celda('cen-310-15-b-2-a', 'porcentaje', (f) => f['conductores'] === rango) / 100;
const max240 = (calibre: string, material: Material): number =>
  celda('cen-240-4-d', 'maximo_a', (f) => f['calibre'] === calibre && f['material'] === material);

function ok(r: ResultadoC09 | FalloC09): ResultadoC09 {
  if (!r.ok) throw new Error(`se esperaba un resultado: ${JSON.stringify(r)}`);
  return r;
}
function fallo(r: ResultadoC09 | FalloC09): FalloC09 {
  if (r.ok) throw new Error('se esperaba un fallo');
  return r;
}

const base: EntradaC09 = { modo: 'ampacidad', material: 'cobre', aislamiento: 90, terminales: 'sin-marca' };

/* ------------------------------------------------------------------ aceptación */

describe('ACEPTACIÓN (manifiesto C09): A_c = A_t · F_t · F_a con límite de 240.4(D) — ejemplo de la página', () => {
  // 12 AWG de cobre THHN (90 °C), terminales sin marca, 38 °C, 4 portadores.
  const r = ok(calcularC09({ ...base, calibre: '12 AWG', ambiente: 38, portadores: 4 }, D));
  const ev = r.evaluacion!;

  it('A_t = 30 A (Tabla 310.16, cobre 90 °C)', () => {
    expect(ev.At).toBe(30);
    expect(ev.At).toBe(amp('12 AWG', 'cu90'));
  });
  it('F_t = 0,91 (fila 36–40 °C, columna de 90 °C) y F_a = 0,80 (4–6 portadores)', () => {
    expect(r.factores.filaT).toBe('36–40');
    expect(r.factores.Ft).toBe(0.91);
    expect(r.factores.Ft).toBe(ft('36–40', 'f90'));
    expect(r.factores.filaA).toBe('4–6');
    expect(r.factores.Fa).toBe(0.8);
    expect(r.factores.Fa).toBe(fa('4–6'));
  });
  it('A_c = 30 · 0,91 · 0,80 = 21,84 A → 21,8 A', () => {
    expect(ev.Ac).toBeCloseTo(21.84, 9);
    expect(ev.Ac).toBeCloseTo(amp('12 AWG', 'cu90') * ft('36–40', 'f90') * fa('4–6'), 12);
    expect(fmtExacto(ev.Ac)).toBe('21,84');
    expect(fmtAmp(ev.Ac)).toBe('21,8');
  });
  it('terminales sin marca con 12 AWG → 60 °C: 25 A, que no recortan', () => {
    expect(ev.tTerminales).toBe(60);
    expect(ev.tLimite).toBe(60);
    expect(ev.Aterm).toBe(25);
    expect(ev.Aterm).toBe(amp('12 AWG', 'cu60'));
    expect(ev.limitaTerminales).toBe(false);
    expect(ev.A).toBeCloseTo(21.84, 9);
  });
  it('240.4(D): 12 AWG de cobre → protección máxima 20 A; corriente máxima del circuito 20 A', () => {
    expect(ev.maxProteccion).toBe(20);
    expect(ev.maxProteccion).toBe(max240('12 AWG', 'cobre'));
    expect(ev.Imax).toBe(20);
  });
  it('resumen y pasos', () => {
    expect(resumenC09(r)).toBe(
      '12 AWG de cobre (90 °C) con 38 °C y 4 portadores: ampacidad corregida 21,8 A; protección máxima 20 A (240.4(D)); corriente máxima del circuito 20 A.',
    );
    const textos = r.pasos.map((p) => p.html).join(' | ');
    expect(textos).toContain('30 A · 0,91 · 0,80 = 21,84 A');
    expect(textos).toContain('mín(21,84; 25)');
    expect(textos).toContain('mín(21,84; 20) = <strong>20 A</strong>');
    expect(r.pasos.map((p) => p.titulo)).toEqual([
      'Factor de corrección por temperatura ambiente',
      'Factor de ajuste por agrupamiento',
      'Ampacidad corregida',
      'Límite de los terminales',
      'Conductores pequeños (240.4(D))',
    ]);
  });
});

describe('ACEPTACIÓN: modo inverso (corriente → calibre)', () => {
  it('45 A, cobre 90 °C, terminales 75 °C, 40 °C y 6 portadores → 6 AWG (8 AWG no alcanza)', () => {
    const r = ok(calcularC09({ ...base, modo: 'calibre', corriente: 45, terminales: '75', ambiente: 40, portadores: 6 }, D));
    expect(r.evaluacion?.calibre).toBe('6 AWG');
    expect(r.evaluacion?.Ac).toBeCloseTo(amp('6 AWG', 'cu90') * ft('36–40', 'f90') * fa('4–6'), 12);
    expect(r.evaluacion?.Ac).toBeCloseTo(54.6, 9);
    expect(r.evaluacion?.Aterm).toBe(amp('6 AWG', 'cu75'));
    expect(r.anterior?.calibre).toBe('8 AWG');
    expect(r.anterior?.Imax).toBeCloseTo(40.04, 9);
    expect(resumenC09(r)).toBe('Para 45 A: 6 AWG de cobre (90 °C), que con 40 °C y 6 portadores admite 54,6 A.');
  });

  it('240.4(D) manda: 18 A con 3 portadores a 30 °C → 12 AWG (14 AWG queda en 15 A)', () => {
    const r = ok(calcularC09({ ...base, modo: 'calibre', corriente: 18 }, D));
    expect(r.anterior?.calibre).toBe('14 AWG');
    expect(r.anterior?.Imax).toBe(max240('14 AWG', 'cobre'));
    expect(r.evaluacion?.calibre).toBe('12 AWG');
    expect(r.evaluacion?.Imax).toBe(max240('12 AWG', 'cobre'));
  });

  it('carga continua: 16 A × 1,25 = 20 A → 12 AWG', () => {
    const r = ok(calcularC09({ ...base, modo: 'calibre', corriente: 16, continua: true }, D));
    expect(r.Ireq).toBeCloseTo(20, 9);
    expect(r.continua).toBe(true);
    expect(r.evaluacion?.calibre).toBe('12 AWG');
    expect(r.pasos[0]?.html).toContain('1,25 · 16 A = <strong>20 A</strong>');
  });

  it('terminales sin marca y más de 100 A: 120 A con THW (75 °C) → 1/0 AWG; 1 AWG queda en su columna de 60 °C', () => {
    const r = ok(calcularC09({ ...base, modo: 'calibre', corriente: 120, aislamiento: 75 }, D));
    expect(r.anterior?.calibre).toBe('1 AWG');
    expect(r.anterior?.tTerminales).toBe(60);
    expect(r.anterior?.Imax).toBe(amp('1 AWG', 'cu60'));
    expect(r.evaluacion?.calibre).toBe('1/0 AWG');
    expect(r.evaluacion?.tTerminales).toBe(75);
    expect(r.evaluacion?.Imax).toBe(amp('1/0 AWG', 'cu75'));
  });

  it('sin corriente: falta el dato (no es error)', () => {
    const f = fallo(calcularC09({ ...base, modo: 'calibre' }, D));
    expect(f.faltan).toEqual(['corriente']);
    expect(f.errores).toEqual({});
  });

  it('ningún calibre alcanza: aviso de conductores en paralelo', () => {
    const r = ok(calcularC09({ ...base, modo: 'calibre', corriente: 2000 }, D));
    expect(r.evaluacion).toBeUndefined();
    expect(r.anterior?.calibre).toBe('1000 kcmil');
    expect(r.avisos.join(' ')).toMatch(/paralelo/);
    expect(resumenC09(r)).toMatch(/no alcanza ningún calibre/);
  });

  it('aluminio: nunca propone 14 AWG', () => {
    const r = ok(calcularC09({ ...base, modo: 'calibre', material: 'aluminio', corriente: 1 }, D));
    expect(r.evaluacion?.calibre).toBe('12 AWG');
    expect(r.evaluacion?.Imax).toBe(max240('12 AWG', 'aluminio'));
  });
});

/* ------------------------------------------------------------------ fórmula en toda la tabla */

describe('fórmula en todas las celdas de la Tabla 310.16', () => {
  const casos: Array<{ m: Material; t: Temperatura; amb: number; fila: string; n: number; filaA: string }> = [
    { m: 'cobre', t: 60, amb: 45, fila: '41–45', n: 8, filaA: '7–9' },
    { m: 'cobre', t: 75, amb: 33, fila: '31–35', n: 15, filaA: '10–20' },
    { m: 'aluminio', t: 90, amb: 50, fila: '46–50', n: 41, filaA: '41 y más' },
    { m: 'aluminio', t: 75, amb: 23, fila: '21–25', n: 25, filaA: '21–30' },
  ];
  for (const c of casos) {
    it(`${c.m} ${c.t} °C, ${c.amb} °C, ${c.n} portadores`, () => {
      const pre = c.m === 'cobre' ? 'cu' : 'al';
      const F = ft(c.fila, `f${c.t}`) * fa(c.filaA);
      for (const cond of calibresDe(D, c.m)) {
        const r = ok(calcularC09({ ...base, material: c.m, aislamiento: c.t, terminales: '75', calibre: cond.calibre, ambiente: c.amb, portadores: c.n }, D));
        const ev = r.evaluacion!;
        expect(ev.At).toBe(amp(cond.calibre, `${pre}${c.t}`));
        expect(ev.Ac).toBeCloseTo(amp(cond.calibre, `${pre}${c.t}`) * F, 9);
        const tl = Math.min(c.t, 75);
        expect(ev.Aterm).toBe(amp(cond.calibre, `${pre}${tl}`));
        expect(ev.A).toBeCloseTo(Math.min(ev.Ac, ev.Aterm), 12);
        expect(ev.Imax).toBeCloseTo(ev.maxProteccion !== undefined ? Math.min(ev.A, ev.maxProteccion) : ev.A, 12);
      }
    });
  }
});

/* ------------------------------------------------------------------ terminales (110.14(C)) */

describe('terminales', () => {
  it('regla de terminales sin marca', () => {
    expect(temperaturaTerminales('sin-marca', '1 AWG', true)).toBe(60);
    expect(temperaturaTerminales('sin-marca', '1/0 AWG', true)).toBe(75);
    expect(temperaturaTerminales('sin-marca', '1/0 AWG', false)).toBe(60);
    expect(temperaturaTerminales('60', '500 kcmil', true)).toBe(60);
    expect(temperaturaTerminales('75', '14 AWG', false)).toBe(75);
  });

  it('1/0 AWG de cobre 90 °C sin marca: con 3 portadores pasa de 100 A → 75 °C; con 10, no → 60 °C', () => {
    const tres = ok(calcularC09({ ...base, calibre: '1/0 AWG' }, D)).evaluacion!;
    expect(tres.tTerminales).toBe(75);
    expect(tres.A).toBe(amp('1/0 AWG', 'cu75'));
    expect(tres.limitaTerminales).toBe(true);
    const diez = ok(calcularC09({ ...base, calibre: '1/0 AWG', portadores: 10 }, D)).evaluacion!;
    expect(diez.tTerminales).toBe(60);
    expect(diez.A).toBeCloseTo(amp('1/0 AWG', 'cu90') * fa('10–20'), 12);
  });

  it('aislamiento de 60 °C con terminales de 75 °C: manda la columna de 60 °C', () => {
    const ev = ok(calcularC09({ ...base, aislamiento: 60, terminales: '75', calibre: '8 AWG' }, D)).evaluacion!;
    expect(ev.tTerminales).toBe(75);
    expect(ev.tLimite).toBe(60);
    expect(ev.Aterm).toBe(amp('8 AWG', 'cu60'));
  });

  it('ambiente frío (25 °C) con 60 °C: A_c sube, pero los terminales la dejan en el valor de tabla', () => {
    const r = ok(calcularC09({ ...base, aislamiento: 60, calibre: '10 AWG', ambiente: 25 }, D));
    const ev = r.evaluacion!;
    expect(ev.Ac).toBeCloseTo(amp('10 AWG', 'cu60') * ft('21–25', 'f60'), 12);
    expect(ev.limitaTerminales).toBe(true);
    expect(ev.A).toBe(amp('10 AWG', 'cu60'));
    expect(r.avisos.join(' ')).toMatch(/menor que 30 °C/);
  });

  it('evaluarCalibre devuelve undefined si el calibre no existe o no tiene valor', () => {
    expect(evaluarCalibre(D, '13 AWG', 'cobre', 90, '75', 1, 1)).toBeUndefined();
    expect(evaluarCalibre(D, '14 AWG', 'aluminio', 90, '75', 1, 1)).toBeUndefined();
  });
});

/* ------------------------------------------------------------------ factores */

describe('factores', () => {
  it('ambiente: rangos de grados enteros, lado seguro', () => {
    expect(factorTemperatura(D, 30, 90)?.texto).toBe('26–30');
    expect(factorTemperatura(D, 30.4, 90)?.texto).toBe('31–35');
    expect(factorTemperatura(D, 80, 90)?.texto).toBe('71–80');
    expect(factorTemperatura(D, 80.5, 90)).toBeUndefined();
  });
  it('ambiente bajo la tabla: usa la primera fila y avisa', () => {
    const f = factorTemperatura(D, 15, 75);
    expect(f?.bajoTabla).toBe(true);
    expect(f?.f).toBe(ft('21–25', 'f75'));
    const r = ok(calcularC09({ ...base, calibre: '10 AWG', ambiente: 15 }, D));
    expect(r.factores.bajoTabla).toBe(true);
    expect(r.avisos.join(' ')).toMatch(/empieza en 21–25 °C/);
  });
  it('sin ambiente: 30 °C, F_t = 1', () => {
    const r = ok(calcularC09({ ...base, calibre: '10 AWG' }, D));
    expect(r.factores.ambiente).toBe(30);
    expect(r.factores.ambientePorDefecto).toBe(true);
    expect(r.factores.Ft).toBe(1);
  });
  it('agrupamiento: 1–3 sin ajuste; 4, 9, 20, 41 y 200 según la tabla', () => {
    expect(factorAgrupamiento(D, 1)).toEqual({ pct: 100, texto: '1–3' });
    expect(factorAgrupamiento(D, 3).pct).toBe(100);
    expect(factorAgrupamiento(D, 4).pct / 100).toBe(fa('4–6'));
    expect(factorAgrupamiento(D, 9).pct / 100).toBe(fa('7–9'));
    expect(factorAgrupamiento(D, 20).pct / 100).toBe(fa('10–20'));
    expect(factorAgrupamiento(D, 41).pct / 100).toBe(fa('41 y más'));
    expect(factorAgrupamiento(D, 200).texto).toBe('41 y más');
  });
});

/* ------------------------------------------------------------------ errores */

describe('errores de entrada', () => {
  it('aluminio 14 AWG no está en la tabla', () => {
    const f = fallo(calcularC09({ ...base, material: 'aluminio', calibre: '14 AWG' }, D));
    expect(f.errores.calibre).toMatch(/14 AWG de aluminio/);
  });
  it('conductor de 60 °C a 58 °C: la tabla no lo permite (celda «—»)', () => {
    const f = fallo(calcularC09({ ...base, aislamiento: 60, calibre: '10 AWG', ambiente: 58 }, D));
    expect(f.errores.ambiente).toMatch(/no permite un aislamiento de 60 °C con 58 °C/);
  });
  it('ambiente fuera de la tabla', () => {
    expect(fallo(calcularC09({ ...base, calibre: '10 AWG', ambiente: 85 }, D)).errores.ambiente).toMatch(/hasta 80 °C/);
    expect(fallo(calcularC09({ ...base, calibre: '10 AWG', ambiente: -5 }, D)).errores.ambiente).toBeDefined();
  });
  it('portadores: entero de 1 en adelante', () => {
    expect(fallo(calcularC09({ ...base, calibre: '10 AWG', portadores: 2.5 }, D)).errores.portadores).toMatch(/entero/);
    expect(fallo(calcularC09({ ...base, calibre: '10 AWG', portadores: 0 }, D)).errores.portadores).toBeDefined();
  });
  it('corriente no positiva', () => {
    expect(fallo(calcularC09({ ...base, modo: 'calibre', corriente: 0 }, D)).errores.corriente).toMatch(/mayor que 0/);
  });
  it('calibre que no existe', () => {
    expect(fallo(calcularC09({ ...base, calibre: '13 AWG' }, D)).errores.calibre).toMatch(/no trae/);
  });
});

/* ------------------------------------------------------------------ utilidades */

describe('utilidades', () => {
  it('formatos con coma decimal', () => {
    expect(fmtAmp(29.120000000000005)).toBe('29,1');
    expect(fmtAmp(20)).toBe('20');
    expect(fmtAmp(54.6)).toBe('54,6');
    expect(fmtMin(56.25)).toBe('56,3');
    expect(fmtFactor(0.8)).toBe('0,80');
    expect(fmtFactor(1)).toBe('1,00');
    expect(fmtFactor(0.35)).toBe('0,35');
    expect(fmtExacto(109.2)).toBe('109,2');
    expect(fmtExacto(40.040000000000006)).toBe('40,04');
    expect(fmtMm2(5.261)).toBe('5,26');
    expect(fmtMm2(127)).toBe('127');
  });
  it('lee coma o punto', () => {
    expect(leerCampo('38,5')).toBe(38.5);
    expect(leerCampo('38.5 °C')).toBe(38.5);
    expect(leerCampo('')).toBeUndefined();
    expect(leerCampo('abc')).toBeNull();
  });
  it('calibres y rangos', () => {
    expect(claveCalibre('250 kcmil')).toBe('250');
    expect(claveCalibre('1/0 AWG')).toBe('1/0');
    expect(rangoCalibre('14 AWG')).toBeLessThan(rangoCalibre('1 AWG'));
    expect(rangoCalibre('1 AWG')).toBeLessThan(rangoCalibre('1/0 AWG'));
    expect(rangoCalibre('4/0 AWG')).toBeLessThan(rangoCalibre('250 kcmil'));
    expect(esHasta1AWG('1 AWG')).toBe(true);
    expect(esHasta1AWG('1/0 AWG')).toBe(false);
    expect(leerRango('41 y más')).toEqual({ min: 41, max: null });
    expect(leerRango('4–6')).toEqual({ min: 4, max: 6 });
    expect(() => leerRango('cuatro')).toThrow();
  });
  it('tipos de aislamiento desde el título de la columna', () => {
    expect(tiposDeTitulo('Cobre 60 °C (tipos TW, UF)')).toEqual(['TW', 'UF']);
    expect(tiposDeTitulo(undefined)).toEqual([]);
  });
});

/* ------------------------------------------------------------------ datos */

describe('datos y tablas', () => {
  it('calibres en orden y con sección de la Tabla 8', () => {
    const r = D.conductores.map((c) => rangoCalibre(c.calibre));
    expect([...r].sort((a, b) => a - b)).toEqual(r);
    const c12 = D.conductores.find((c) => c.calibre === '12 AWG')!;
    expect(c12.mm2).toBe(celda('cen-cap9-tabla-8', 'area_mm2', (f) => String(f['calibre']) === '12'));
    expect(etiquetaCalibre(c12)).toBe('12 AWG (3,31 mm²)');
  });
  it('240.4(D) solo en los conductores pequeños', () => {
    const con = D.conductores.filter((c) => Object.keys(c.max240).length > 0).map((c) => c.calibre);
    expect(con).toEqual(['14 AWG', '12 AWG', '10 AWG']);
    expect(D.conductores.find((c) => c.calibre === '14 AWG')?.max240).toEqual({ cobre: max240('14 AWG', 'cobre') });
  });
  it('tipos de aislamiento leídos de la Tabla 310.16', () => {
    expect(D.tipos.cobre[2]).toContain('THHN');
    expect(D.tipos.cobre[2]).toContain('THWN-2');
    expect(D.tipos.cobre[1]).toContain('THW');
    expect(D.tipos.cobre[0]).toContain('TW');
  });
  it('sinVerificar refleja el campo verificado de cada tabla', () => {
    expect(D.sinVerificar).toEqual(TABLAS_C09.filter((id) => FUENTES[id].verificado !== true));
  });
  it('falla con claridad si falta una tabla', () => {
    const { ['cen-240-4-d']: _fuera, ...resto } = FUENTES;
    expect(() => prepararDatos(resto as unknown as TablasFuente)).toThrow(/cen-240-4-d/);
  });
  it('la página de la calculadora declara TODAS las tablas que usa (retención)', () => {
    const mdx = readFileSync(new URL('../../content/calculadoras/ampacidad-de-conductores.mdx', import.meta.url), 'utf8');
    const linea = /^tablas:\s*\[([^\]]*)\]/m.exec(mdx)?.[1] ?? '';
    const declaradas = linea.split(',').map((s) => s.trim().replace(/^["']|["']$/g, ''));
    for (const id of TABLAS_C09) expect(declaradas).toContain(id);
  });
});

/* ------------------------------------------------------------------ componente */

describe('<Calculadora> C09 (componente)', () => {
  let html = '';
  beforeAll(async () => {
    const { default: Calculadora } = await import('../../components/calc/ampacidad-de-conductores/Calculadora.astro');
    const c = await AstroContainer.create();
    html = await c.renderToString(Calculadora);
    const destino = process.env['C09_HTML'];
    if (destino) writeFileSync(destino, html);
  });

  it('dibuja el custom element con los datos compactos de las tablas en data-datos', () => {
    expect(html).toContain('<calc-ampacidad');
    const m = /data-datos="([^"]*)"/.exec(html);
    expect(m).not.toBeNull();
    const json = (m?.[1] ?? '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
    expect(JSON.parse(json)).toEqual(JSON.parse(JSON.stringify(D)));
    expect(html).toMatch(/<output[^>]*aria-live="polite"/);
    expect(html).not.toContain('transcripcion');
  });

  it('cada control tiene su <label> y el ejemplo viene cargado (12 AWG, 38 °C, 4 portadores)', () => {
    for (const c of ['calibre', 'corriente', 'ambiente', 'portadores']) {
      expect(html).toContain(`for="c09-${c}"`);
      expect(html).toContain(`id="c09-${c}"`);
    }
    expect(html).toMatch(/<option value="12 AWG" selected[^>]*>12 AWG \(3,31 mm²\)<\/option>/);
    expect(html).toMatch(/name="ambiente"[^>]*value="38"/);
    expect(html).toMatch(/name="portadores"[^>]*value="4"/);
    expect(html).toMatch(/value="90" checked/);
  });

  it('HTML válido', async () => {
    const config = JSON.parse(readFileSync(new URL('../../../.htmlvalidate.json', import.meta.url), 'utf8')) as Record<string, unknown>;
    const v = new HtmlValidate(config);
    const doc = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>x</title></head><body><main>${html}</main></body></html>`;
    const r = await v.validateString(doc);
    const msgs = r.results.flatMap((x) => x.messages.map((m) => `${m.ruleId}: ${m.message} [${doc.slice(Math.max(0, m.offset - 60), m.offset + 60)}]`));
    expect(msgs).toEqual([]);
  });
});
