import { writeFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { HtmlValidate } from 'html-validate';
import tabla1 from '../../data/tablas/cen-cap9-tabla-1.json' with { type: 'json' };
import tabla4emt from '../../data/tablas/cen-cap9-tabla-4-emt.json' with { type: 'json' };
import tabla4pvc from '../../data/tablas/cen-cap9-tabla-4-pvc40.json' with { type: 'json' };
import tabla4rmc from '../../data/tablas/cen-cap9-tabla-4-rmc.json' with { type: 'json' };
import tabla5 from '../../data/tablas/cen-cap9-tabla-5.json' with { type: 'json' };
import {
  areaPermitida,
  buscarConductor,
  calcularLlenado,
  CANALIZACIONES,
  cifras,
  compactarTablas,
  criterioPorNumero,
  fmtArea,
  fmtPct,
  fmtTamano,
  leerAtascamiento,
  leerCampo,
  leerNota7,
  maximoIguales,
  nombreCalibre,
  nombreCampo,
  porcentajeLlenado,
  TABLAS,
  type EntradaLlenado,
  type ResultadoLlenado,
  type TablaCruda,
  type TablasCrudas,
} from './llenado-de-tuberia.ts';

const crudas: TablasCrudas = {
  porcentajes: tabla1 as TablaCruda,
  emt: tabla4emt as TablaCruda,
  pvc40: tabla4pvc as TablaCruda,
  rmc: tabla4rmc as TablaCruda,
  conductores: tabla5 as TablaCruda,
};
const datos = compactarTablas(crudas);
const THHN = 'THHN/THWN-2';

/** Celda numérica de una tabla real (para que las pruebas no dependan de valores escritos a mano). */
function celda(t: { filas: ReadonlyArray<Record<string, unknown>> }, filtro: Record<string, string>, col: string): number {
  const f = t.filas.find((r) => Object.entries(filtro).every(([k, v]) => String(r[k]) === v));
  const v = f?.[col];
  if (typeof v !== 'number') throw new Error(`sin valor ${JSON.stringify(filtro)}/${col}`);
  return v;
}
const area5 = (tipo: string, calibre: string): number => celda(tabla5, { tipo, calibre }, 'area_mm2');
const area4 = (t: { filas: ReadonlyArray<Record<string, unknown>> }, tam: string, col = 'area_total_mm2'): number =>
  celda(t, { tamano_comercial: tam }, col);

function ok(r: ReturnType<typeof calcularLlenado>): ResultadoLlenado {
  if (!r.ok) throw new Error(`se esperaba un resultado: ${JSON.stringify(r)}`);
  return r;
}

const entrada = (canalizacion: EntradaLlenado['canalizacion'], ...g: Array<[number, string, string]>): EntradaLlenado => ({
  canalizacion,
  grupos: g.map(([cantidad, tipo, calibre]) => ({ cantidad, tipo, calibre })),
});

describe('tablas', () => {
  it('lee los porcentajes de la Tabla 1 y los umbrales de sus notas', () => {
    expect(datos.porcentajes).toEqual({ uno: 53, dos: 31, masDeDos: 40 });
    expect(datos.nota7).toBe(0.8);
    expect(datos.atascamiento).toEqual({ min: 2.8, max: 3.2 });
  });

  it('trae THHN/THWN-2 y THW de 14 AWG a 500 kcmil y los tres tubos de 1/2 a 4 pulg', () => {
    expect(datos.tipos).toEqual([THHN, 'THW']);
    expect(datos.conductores).toHaveLength(tabla5.filas.length);
    expect(buscarConductor(datos, THHN, '1/0')?.area).toBe(area5(THHN, '1/0'));
    expect(buscarConductor(datos, 'THW', '500')?.nombre).toBe('500 kcmil');
    for (const c of CANALIZACIONES) {
      const lista = datos.canalizaciones[c];
      expect(lista).toHaveLength(10);
      expect(lista[0]?.comercial).toBe('1/2');
      expect(lista[9]?.comercial).toBe('4');
    }
    expect(datos.canalizaciones.emt[4]).toEqual({
      comercial: '1 1/2',
      metrico: 41,
      diametro: area4(tabla4emt, '1 1/2', 'diametro_interno_mm'),
      area: area4(tabla4emt, '1 1/2'),
      area40: area4(tabla4emt, '1 1/2', 'area_40_mm2'),
    });
  });

  it('registra las cinco tablas y su verificación', () => {
    expect(Object.keys(datos.tablas).sort()).toEqual(Object.values(TABLAS).sort());
    for (const t of Object.values(datos.tablas)) expect(typeof t.verificado).toBe('boolean');
  });

  it('se detiene si falta una tabla o una fila de la Tabla 1', () => {
    expect(() => compactarTablas({ ...crudas, emt: crudas.rmc })).toThrow(/cen-cap9-tabla-4-emt/);
    const sinFila = { ...crudas.porcentajes, filas: crudas.porcentajes.filas.slice(0, 2) };
    expect(() => compactarTablas({ ...crudas, porcentajes: sinFila })).toThrow(/más de 2/);
  });

  it('sin las notas, omite la Nota 7 y el aviso de atascamiento', () => {
    expect(leerNota7([])).toBeNull();
    expect(leerAtascamiento(undefined)).toBeNull();
    const d = compactarTablas({ ...crudas, porcentajes: { ...crudas.porcentajes, notas: [] } });
    expect(d.nota7).toBeNull();
    const r = ok(calcularLlenado(entrada('emt', [16, THHN, '12']), d));
    expect(r.minimo?.tamano.comercial).toBe('1');
  });
});

describe('fórmulas', () => {
  it('criterio de la Tabla 1 según el número de conductores', () => {
    expect(criterioPorNumero(1)).toBe('uno');
    expect(criterioPorNumero(2)).toBe('dos');
    expect(criterioPorNumero(3)).toBe('masDeDos');
    expect(criterioPorNumero(40)).toBe('masDeDos');
  });

  it('área permitida: columna de 40 % o área total · %', () => {
    const t = datos.canalizaciones.pvc40[5]!; // 2 pulg
    expect(areaPermitida(t, 'masDeDos', datos)).toBe(area4(tabla4pvc, '2', 'area_40_mm2'));
    expect(areaPermitida(t, 'dos', datos)).toBeCloseTo(area4(tabla4pvc, '2') * 0.31, 9);
    expect(areaPermitida(t, 'uno', datos)).toBeCloseTo(area4(tabla4pvc, '2') * 0.53, 9);
    expect(porcentajeLlenado(511.51, datos.canalizaciones.emt[4]!)).toBeCloseTo(38.93, 2);
  });

  it('Nota 7: 12 AWG THHN en EMT de 1/2 → 9; en 3/4 → 16 (15,97 se redondea)', () => {
    const a = area5(THHN, '12');
    expect(maximoIguales(datos.canalizaciones.emt[0]!, a, datos)).toMatchObject({ n: 9, redondeo: false });
    const m = maximoIguales(datos.canalizaciones.emt[1]!, a, datos);
    expect(m.n).toBe(16);
    expect(m.redondeo).toBe(true);
    expect(m.x).toBeCloseTo(15.97, 2);
    // 14 AWG THHN en EMT de 1/2: 78 / 6,258 = 12,46 → 12.
    expect(maximoIguales(datos.canalizaciones.emt[0]!, area5(THHN, '14'), datos).n).toBe(12);
  });

  it('Nota 7: con menos de 3 prueba 2 conductores (31 %) y 1 (53 %)', () => {
    const a = area5('THW', '500');
    expect(maximoIguales(datos.canalizaciones.emt[3]!, a, datos).n).toBe(1); // 1 1/4: solo uno al 53 %
    expect(maximoIguales(datos.canalizaciones.emt[0]!, a, datos).n).toBe(0);
  });
});

describe('cálculo completo (valores de aceptación)', () => {
  it('ejemplo de la página: 4 × 1/0 AWG + 1 × 6 AWG THHN en EMT → 1 1/2 pulg con 38,9 %', () => {
    const r = ok(calcularLlenado(entrada('emt', [4, THHN, '1/0'], [1, THHN, '6']), datos));
    expect(r.N).toBe(5);
    expect(r.area).toBeCloseTo(4 * area5(THHN, '1/0') + area5(THHN, '6'), 9);
    expect(r.area).toBeCloseTo(511.51, 6);
    expect(r.criterio).toBe('masDeDos');
    expect(r.pct).toBe(40);
    expect(r.iguales).toBe(false);
    const f114 = r.filas.find((f) => f.tamano.comercial === '1 1/4')!;
    expect(f114.cumple).toBe(false);
    expect(f114.llenado).toBeCloseTo(52.84, 2);
    expect(r.minimo?.tamano.comercial).toBe('1 1/2');
    expect(r.minimo?.tamano.metrico).toBe(41);
    expect(r.minimo?.llenado).toBeCloseTo(38.93, 2);
    expect(fmtPct(r.minimo!.llenado, r.pct)).toBe('38,9 %');
    expect(r.avisos).toEqual([]);
    expect(r.pasos.map((p) => p.titulo)).toEqual([
      'Área de cada conductor, con aislamiento (Capítulo 9, Tabla 5)',
      'Suma de áreas',
      'Porcentaje permitido (Capítulo 9, Tabla 1)',
      'Tamaño mínimo de EMT (Capítulo 9, Tabla 4)',
      'Porcentaje de llenado',
    ]);
    expect(r.pasos[1]?.html).toContain('478,8 + 32,71 = <strong>511,51 mm²</strong>');
    expect(r.pasos[3]?.html).toContain('1 1/4 pulg (35): permitido 387 mm² < 511,51 mm² ✗');
    expect(r.pasos[3]?.html).toContain('1 1/2 pulg (41): permitido 526 mm² ≥ 511,51 mm² ✓');
  });

  it('el mismo alimentador con THW necesita EMT de 2 pulg', () => {
    const r = ok(calcularLlenado(entrada('emt', [4, 'THW', '1/0'], [1, 'THW', '6']), datos));
    expect(r.area).toBeCloseTo(620.44, 6);
    expect(r.minimo?.tamano.comercial).toBe('2');
    expect(r.minimo?.llenado).toBeCloseTo(28.66, 2);
  });

  it('5 × 12 AWG + 3 × 10 AWG THHN en EMT → 1/2 llena 42,7 % (no); mínimo 3/4 con 24,4 %', () => {
    const r = ok(calcularLlenado(entrada('emt', [5, THHN, '12'], [3, THHN, '10']), datos));
    expect(r.area).toBeCloseTo(83.735, 6);
    expect(r.filas[0]?.llenado).toBeCloseTo(42.72, 2);
    expect(r.filas[0]?.cumple).toBe(false);
    expect(r.minimo?.tamano.comercial).toBe('3/4');
    expect(r.minimo?.llenado).toBeCloseTo(24.41, 2);
  });

  it('4 × 4 AWG + 1 × 8 AWG THHN en EMT → 1 pulg llena 42,5 % (no); mínimo 1 1/4 con 24,4 %', () => {
    const r = ok(calcularLlenado(entrada('emt', [4, THHN, '4'], [1, THHN, '8']), datos));
    expect(r.area).toBeCloseTo(236.25, 6);
    expect(r.filas[2]?.llenado).toBeCloseTo(42.49, 2);
    expect(r.minimo?.tamano.comercial).toBe('1 1/4');
    expect(r.minimo?.llenado).toBeCloseTo(24.41, 2);
  });

  it('16 × 12 AWG THHN en EMT → 3/4 por la Nota 7 (40,03 %), 1 pulg sin el redondeo', () => {
    const r = ok(calcularLlenado(entrada('emt', [16, THHN, '12']), datos));
    expect(r.iguales).toBe(true);
    expect(r.minimo?.tamano.comercial).toBe('3/4');
    expect(r.minimo?.porNota7).toBe(true);
    expect(r.minimo?.cumpleArea).toBe(false);
    expect(r.minimo?.maxIguales).toBe(16);
    expect(fmtPct(r.minimo!.llenado, r.pct)).toBe('40,03 %');
    expect(r.minimoEstricto?.tamano.comercial).toBe('1');
    expect(r.avisos.some((a) => a.includes('Nota 7'))).toBe(true);
    expect(r.pasos.some((p) => p.titulo.startsWith('Conductores iguales'))).toBe(true);
    // 17 ya no caben en 3/4.
    expect(ok(calcularLlenado(entrada('emt', [17, THHN, '12']), datos)).minimo?.tamano.comercial).toBe('1');
  });

  it('grupos repetidos se suman: 10 + 6 × 12 AWG THHN cuenta como 16 iguales', () => {
    const r = ok(calcularLlenado(entrada('emt', [10, THHN, '12'], [6, THHN, '12']), datos));
    expect(r.lineas).toHaveLength(1);
    expect(r.N).toBe(16);
    expect(r.minimo?.tamano.comercial).toBe('3/4');
  });

  it('áreas iguales con distinto aislamiento cuentan como iguales (THHN 3 AWG y THW 4 AWG)', () => {
    expect(area5(THHN, '3')).toBe(area5('THW', '4'));
    const r = ok(calcularLlenado(entrada('emt', [2, THHN, '3'], [1, 'THW', '4']), datos));
    expect(r.iguales).toBe(true);
  });

  it('2 × 4/0 AWG THW en PVC cédula 40 → 31 %: mínimo 2 pulg', () => {
    const r = ok(calcularLlenado(entrada('pvc40', [2, 'THW', '4/0']), datos));
    expect(r.criterio).toBe('dos');
    expect(r.pct).toBe(31);
    expect(r.area).toBeCloseTo(479.8, 6);
    const f112 = r.filas.find((f) => f.tamano.comercial === '1 1/2')!;
    expect(f112.permitida).toBeCloseTo(397.42, 2);
    expect(f112.cumple).toBe(false);
    expect(r.minimo?.tamano.comercial).toBe('2');
    expect(r.minimo?.permitida).toBeCloseTo(658.44, 2);
    expect(r.minimo?.llenado).toBeCloseTo(22.59, 2);
  });

  it('1 × 500 kcmil THW en EMT → 53 %: mínimo 1 1/4 pulg con 52,7 %', () => {
    const r = ok(calcularLlenado(entrada('emt', [1, 'THW', '500']), datos));
    expect(r.criterio).toBe('uno');
    expect(r.minimo?.tamano.comercial).toBe('1 1/4');
    expect(r.minimo?.llenado).toBeCloseTo(52.65, 2);
  });

  it('3 × 3 AWG THHN en EMT → 1 pulg, con aviso de atascamiento (26,6 / 8,941 = 2,98)', () => {
    const r = ok(calcularLlenado(entrada('emt', [3, THHN, '3']), datos));
    expect(r.minimo?.tamano.comercial).toBe('1');
    expect(r.minimo?.relacionD).toBeCloseTo(2.975, 3);
    expect(r.minimo?.atasco).toBe(true);
    expect(r.avisos.some((a) => a.includes('atascarse'))).toBe(true);
    // Con 4 conductores no se revisa.
    expect(ok(calcularLlenado(entrada('emt', [4, THHN, '3']), datos)).avisos.some((a) => a.includes('atascarse'))).toBe(false);
  });

  it('comprueba el tamaño pedido además del mínimo', () => {
    const r = ok(calcularLlenado({ ...entrada('emt', [4, THHN, '1/0'], [1, THHN, '6']), tamano: '1 1/4' }, datos));
    expect(r.comprobado?.tamano.comercial).toBe('1 1/4');
    expect(r.comprobado?.cumple).toBe(false);
    expect(r.avisos.some((a) => a.startsWith('1 1/4 pulg (35) no cumple'))).toBe(true);
    expect(r.pasos.at(-1)?.titulo).toBe('Tamaño comprobado: 1 1/4 pulg (35)');
  });

  it('si nada cabe hasta 4 pulg, no hay mínimo y lo avisa', () => {
    const r = ok(calcularLlenado(entrada('rmc', [40, 'THW', '500']), datos));
    expect(r.minimo).toBeUndefined();
    expect(r.avisos[0]).toMatch(/^Ningún tamaño de RMC hasta 4 pulg \(103\) cumple/);
  });
});

describe('validación', () => {
  it('pide la cantidad que falta y rechaza cantidades no enteras', () => {
    const r = calcularLlenado({ canalizacion: 'emt', grupos: [{ tipo: THHN, calibre: '12' }, { cantidad: 2.5, tipo: THHN, calibre: '10' }] }, datos);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.faltan).toEqual(['cantidad-0']);
    expect(r.errores['cantidad-1']).toMatch(/entero/);
  });

  it('rechaza un calibre que no está en la Tabla 5 y un tamaño que no está en la Tabla 4', () => {
    const r = calcularLlenado({ ...entrada('emt', [3, THHN, '750']), tamano: '5' }, datos);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errores['calibre-0']).toMatch(/Tabla 5/);
    expect(r.errores['tamano']).toMatch(/Tabla 4/);
  });

  it('sin grupos, falta al menos uno', () => {
    const r = calcularLlenado({ canalizacion: 'pvc40', grupos: [] }, datos);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.faltan).toEqual(['grupos']);
  });
});

describe('lectura y formato', () => {
  it('acepta coma o punto', () => {
    expect(leerCampo('4')).toBe(4);
    expect(leerCampo('4,0')).toBe(4);
    expect(leerCampo(' 16 ')).toBe(16);
    expect(leerCampo('')).toBeUndefined();
    expect(leerCampo('cuatro')).toBeNull();
  });

  it('formatea con coma decimal y unidades', () => {
    expect(fmtArea(511.51)).toBe('511,51 mm²');
    expect(fmtArea(83.735)).toBe('83,735 mm²');
    expect(cifras(15.966, 4)).toBe('15,97');
    expect(fmtPct(38.9277, 40)).toBe('38,9 %');
    expect(fmtPct(40.028, 40)).toBe('40,03 %');
    expect(fmtTamano(datos.canalizaciones.emt[3]!)).toBe('1 1/4 pulg (35)');
    expect(nombreCalibre('4/0')).toBe('4/0 AWG');
    expect(nombreCalibre('250')).toBe('250 kcmil');
    expect(nombreCampo('cantidad-1')).toBe('la cantidad del grupo 2');
  });
});

describe('<Calculadora> C12 (componente)', () => {
  let html = '';
  beforeAll(async () => {
    const { default: Calculadora } = await import('../../components/calc/llenado-de-tuberia/Calculadora.astro');
    const c = await AstroContainer.create();
    html = await c.renderToString(Calculadora);
    const destino = process.env['C12_HTML'];
    if (destino) writeFileSync(destino, html);
  });

  it('dibuja el custom element con las tablas compactadas en data-tablas', () => {
    expect(html).toContain('<calc-llenado-tuberia');
    const m = /data-tablas="([^"]*)"/.exec(html);
    expect(m).not.toBeNull();
    const json = (m?.[1] ?? '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
    expect(JSON.parse(json)).toEqual(JSON.parse(JSON.stringify(datos)));
    expect(html).toMatch(/<output[^>]*aria-live="polite"/);
  });

  it('cada campo tiene su <label> y el ejemplo viene cargado', () => {
    for (let i = 0; i < 6; i++) {
      for (const c of ['cantidad', 'tipo', 'calibre']) {
        expect(html).toContain(`for="c12-${c}-${i}"`);
        expect(html).toContain(`id="c12-${c}-${i}"`);
      }
    }
    expect(html).toContain('for="c12-tamano"');
    expect(html).toMatch(/id="c12-cantidad-0"[^>]*value="4"|value="4"[^>]*id="c12-cantidad-0"/);
    expect(html).toMatch(/<option value="1\/0" selected/);
  });

  it('HTML válido', async () => {
    const v = new HtmlValidate({
      extends: ['html-validate:recommended'],
      rules: { 'no-inline-style': 'off', 'attribute-boolean-style': 'off', 'void-style': 'off', 'no-trailing-whitespace': 'off' },
    });
    const doc = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>x</title></head><body><main>${html}</main></body></html>`;
    const r = await v.validateString(doc);
    const msgs = r.results.flatMap((x) => x.messages.map((m) => `${m.ruleId}: ${m.message} [${doc.slice(Math.max(0, m.offset - 60), m.offset + 60)}]`));
    expect(msgs).toEqual([]);
  });
});
