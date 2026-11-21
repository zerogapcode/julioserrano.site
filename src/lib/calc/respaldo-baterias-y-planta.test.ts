import { readFileSync, writeFileSync } from 'node:fs';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { HtmlValidate } from 'html-validate';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  CAIDA_DEFECTO,
  MARGEN_CONTINUO,
  MULTIPLICADOR_DEFECTO,
  SOBRECARGA_DEFECTO,
  TABLA_C11,
  XD_DEFECTO,
  caidaTransitoria,
  calcularC11,
  capacidadBanco,
  cifras,
  contarBaterias,
  fmtKVA,
  kvaPorHp,
  nombreCampo,
  plantaPorCaida,
  prepararDatos,
  resumenC11,
  type DatosC11,
  type EntradaC11,
  type FalloC11,
  type ResultadoC11,
  type TablaFuente,
} from './respaldo-baterias-y-planta.ts';

/* La tabla se lee de src/data/tablas (nunca valores de memoria). */
const FUENTE = JSON.parse(readFileSync(new URL(`../../data/tablas/${TABLA_C11}.json`, import.meta.url), 'utf8')) as TablaFuente;
const D: DatosC11 = prepararDatos(FUENTE);

/** Celda de la tabla fuente, para comparar sin teclear valores normativos. */
function celda(letra: string, col: 'kva_hp_min' | 'kva_hp_max'): number {
  const v = FUENTE.filas.find((f) => f['letra'] === letra)?.[col];
  if (typeof v !== 'number') throw new Error(`celda no numérica: ${letra} ${col}`);
  return v;
}

function ok(r: ResultadoC11 | FalloC11): ResultadoC11 {
  if (!r.ok) throw new Error(`se esperaba un resultado: ${JSON.stringify(r)}`);
  return r;
}
function fallo(r: ResultadoC11 | FalloC11): FalloC11 {
  if (r.ok) throw new Error('se esperaba un fallo');
  return r;
}

/** Ejemplo de la página (y del componente): corte de 4 h, banco de 24 V, bomba de 1 HP con letra K. */
const EJEMPLO: EntradaC11 = {
  autonomia: 4,
  tension: 24,
  dod: 50,
  eta: 90,
  bateriaV: 12,
  bateriaAh: 100,
  sobrecarga: 2,
  xd: 0.2,
  caida: 30,
  cargas: [
    { nombre: 'Bombillos LED', cantidad: 8, potencia: 10, fp: 0.9 },
    { nombre: 'Nevera', cantidad: 1, potencia: 150, fp: 0.8, horas: 2 },
    { nombre: 'TV y módem', cantidad: 1, potencia: 120, fp: 0.9 },
    { nombre: 'Bomba de agua', cantidad: 1, potencia: 1000, fp: 0.8, horas: 1, motor: true, hp: 1, letra: 'K' },
  ],
};

describe('datos de la Tabla 430.7(B)', () => {
  it('toma las 19 letras de src/data/tablas, sin I, O ni Q', () => {
    expect(D.letras.map((l) => l.letra).join('')).toBe('ABCDEFGHJKLMNPRSTUV');
    expect(D.letras.find((l) => l.letra === 'K')).toEqual({ letra: 'K', min: celda('K', 'kva_hp_min'), max: celda('K', 'kva_hp_max') });
    expect(D.letras.at(-1)?.max).toBeNull();
    expect(D.verificado).toBe(FUENTE.verificado);
    expect(D.seccion).toBe('Tabla 430.7(B)');
  });
  it('kVA/HP para dimensionar: el máximo del rango; en la V (sin máximo), el mínimo', () => {
    expect(kvaPorHp(D, 'k')).toEqual({ valor: celda('K', 'kva_hp_max'), sinMaximo: false });
    expect(kvaPorHp(D, 'V')).toEqual({ valor: celda('V', 'kva_hp_min'), sinMaximo: true });
    expect(kvaPorHp(D, 'I')).toBeNull();
  });
  it('rechaza otra tabla o filas sin datos', () => {
    expect(() => prepararDatos({ ...FUENTE, id: 'cen-310-16' })).toThrow(/cen-430-7-b/);
    expect(() => prepararDatos({ ...FUENTE, filas: [{ letra: 'A', kva_hp_min: null, kva_hp_max: 3 }] })).toThrow(/kva_hp_min/);
  });
});

describe('fórmulas', () => {
  it('Ah = Wh / (V · DoD · η)', () => {
    expect(capacidadBanco(1200, 12, 0.5, 0.9)).toBeCloseTo(222.22, 2);
    expect(capacidadBanco(2100, 24, 0.5, 0.9)).toBeCloseTo(194.44, 2);
    expect(() => capacidadBanco(100, 0, 0.5, 0.9)).toThrow();
  });
  it('baterías: serie exacta y paralelo redondeado hacia arriba', () => {
    expect(contarBaterias(24, 194.44, 12, 100)).toEqual({ serie: 2, paralelo: 2, total: 4 });
    expect(contarBaterias(48, 200, 12, 100)).toEqual({ serie: 4, paralelo: 2, total: 8 });
    expect(contarBaterias(24, 200.0000000001, 12, 100)).toEqual({ serie: 2, paralelo: 2, total: 4 });
    expect(contarBaterias(24, 50, 12, 100)?.paralelo).toBe(1);
    expect(contarBaterias(24, 100, 10, 100)).toBeNull();
  });
  it('planta por caída y caída estimada son inversas', () => {
    const G = plantaPorCaida(8990, 0.2, 0.3);
    expect(G).toBeCloseTo((8990 * 0.2 * 0.7) / 0.3, 6);
    expect(caidaTransitoria(8990, 0.2, G)).toBeCloseTo(0.3, 10);
    expect(caidaTransitoria(8990, 0.2, 2 * G)).toBeLessThan(0.3);
    expect(() => plantaPorCaida(1000, 0.2, 0)).toThrow();
  });
  it('valores por defecto documentados', () => {
    expect([MARGEN_CONTINUO, SOBRECARGA_DEFECTO, XD_DEFECTO, CAIDA_DEFECTO, MULTIPLICADOR_DEFECTO]).toEqual([1.25, 2, 0.2, 30, 6]);
  });
});

describe('aceptación: ejemplo de la página', () => {
  const r = ok(calcularC11(EJEMPLO, D));
  const LR = celda('K', 'kva_hp_max') * 1 * 1000;

  it('energía del corte = Σ n · P · h = 2100 Wh', () => {
    expect(r.cargas.map((c) => c.energia)).toEqual([320, 300, 480, 1000]);
    expect(r.energia).toBe(2100);
    expect(r.cargas[0]?.horasSupuestas).toBe(true);
    expect(r.cargas[0]?.horas).toBe(4);
  });
  it('banco de 194,4 Ah a 24 V: 4 baterías de 12 V y 100 Ah', () => {
    expect(r.capacidad).toBeCloseTo(2100 / (24 * 0.5 * 0.9), 9);
    expect(r.capacidad).toBeCloseTo(194.4, 1);
    expect(r.baterias).toEqual({ serie: 2, paralelo: 2, total: 4, ah: 200, v: 12 });
  });
  it('corriente de la batería 62,5 A con 1350 W', () => {
    expect(r.potencia).toBe(1350);
    expect(r.corrienteBateria).toBeCloseTo(62.5, 9);
  });
  it('potencia en marcha 1659,7 VA', () => {
    expect(r.sMarcha).toBeCloseTo(80 / 0.9 + 150 / 0.8 + 120 / 0.9 + 1000 / 0.8, 9);
    expect(r.sMarcha).toBeCloseTo(1659.72, 2);
  });
  it('arranque de la bomba con la letra K (máximo de la tabla) y demanda en el arranque', () => {
    expect(r.motorMayor?.nombre).toBe('Bomba de agua');
    expect(r.motorMayor?.motor).toMatchObject({ metodo: 'letra', letra: 'K', kvaHp: celda('K', 'kva_hp_max') });
    expect(r.motorMayor?.motor.sArranque).toBeCloseTo(LR, 9);
    expect(r.sArranque).toBeCloseTo(r.sMarcha - 1250 + LR, 9);
    expect(r.usaTabla).toBe(true);
  });
  it('inversor ≥ máx(1,25 · S; S_a / 2) ≈ 4700 VA', () => {
    expect(r.inversor.continuo).toBeCloseTo(1.25 * r.sMarcha, 9);
    expect(r.inversor.porArranque).toBeCloseTo(r.sArranque / 2, 9);
    expect(r.inversor.recomendado).toBeCloseTo(4699.86, 2);
    expect(r.inversor.manda).toBe('arranque');
  });
  it('planta ≥ máx(1,25 · S; S_LR · X\'d · (1 − d) / d) ≈ 4,20 kVA, con caída de 30 %', () => {
    expect(r.planta.continuo).toBeCloseTo(2074.65, 2);
    expect(r.planta.porArranque).toBeCloseTo((LR * 0.2 * 0.7) / 0.3, 9);
    expect(r.planta.recomendada).toBeCloseTo(4195.33, 2);
    expect(fmtKVA(r.planta.recomendada)).toBe('4,20 kVA');
    expect(r.planta.manda).toBe('arranque');
    expect(r.planta.caidaEstimada).toBeCloseTo(0.3, 9);
  });
  it('resumen con coma decimal y unidades', () => {
    expect(resumenC11(r)).toBe(
      'Energía: 2100 Wh. Banco de 194,4 Ah a 24 V (4 baterías de 12 V). Inversor de al menos 4700 VA. Planta de al menos 4,20 kVA.',
    );
  });
  it('«Cómo se calculó»: pasos con coma decimal; los que usan la tabla van marcados', () => {
    const t = r.pasos.map((p) => p.titulo);
    expect(t).toEqual([
      'Energía que deben dar las baterías',
      'Capacidad del banco de baterías',
      'Número de baterías',
      'Corriente de la batería con todo encendido',
      'Potencia aparente en marcha (todo a la vez)',
      'Arranque del motor mayor',
      'Inversor',
      'Planta (grupo electrógeno)',
      'Caída de tensión al arrancar',
    ]);
    const html = r.pasos.map((p) => p.html).join(' ');
    expect(html).toContain('194,4 Ah');
    expect(html).toContain('0,50 · 0,90');
    expect(html).toContain('62,5 A');
    expect(html).toContain(`${cifras(celda('K', 'kva_hp_max'))} kVA/HP`);
    expect(html).not.toMatch(/\d\.\d/);
    expect(r.pasos.filter((p) => p.tabla).map((p) => p.titulo)).toEqual([
      'Arranque del motor mayor',
      'Inversor',
      'Planta (grupo electrógeno)',
      'Caída de tensión al arrancar',
    ]);
    expect(r.avisos).toEqual([]);
  });
});

describe('otros casos', () => {
  it('sin motores: la marcha continua decide inversor y planta', () => {
    const r = ok(calcularC11({ autonomia: 5, tension: 12, dod: 80, cargas: [{ potencia: 200, fp: 0.9 }] }, D));
    expect(r.energia).toBe(1000);
    expect(r.eta).toBe(0.9);
    expect(r.etaSupuesto).toBe(true);
    expect(r.capacidad).toBeCloseTo(1000 / (12 * 0.8 * 0.9), 9);
    expect(r.motorMayor).toBeUndefined();
    expect(r.sArranque).toBeCloseTo(r.sMarcha, 9);
    expect(r.inversor).toMatchObject({ manda: 'continuo', porArranque: undefined });
    expect(r.inversor.recomendado).toBeCloseTo((1.25 * 200) / 0.9, 9);
    expect(r.planta).toMatchObject({ manda: 'continuo', porArranque: undefined, caidaEstimada: undefined });
    expect(r.usaTabla).toBe(false);
    expect(r.baterias).toBeUndefined();
    expect(r.pasos.some((p) => p.tabla)).toBe(false);
  });

  it('motor sin letra: multiplicador (6 por defecto) sobre la potencia en marcha, con aviso', () => {
    const r = ok(
      calcularC11({ autonomia: 2, tension: 48, dod: 80, eta: 95, cargas: [{ nombre: 'Compresor', potencia: 2000, motor: true, hp: 2 }] }, D),
    );
    const m = r.motorMayor?.motor;
    expect(r.cargas[0]?.fp).toBe(0.8);
    expect(r.cargas[0]?.fpSupuesto).toBe(true);
    expect(m).toMatchObject({ metodo: 'multiplicador', multiplicador: 6 });
    expect(m?.sArranque).toBeCloseTo(6 * 2500, 9);
    expect(r.usaTabla).toBe(false);
    expect(r.avisos.join(' ')).toMatch(/sin letra de código/);
  });

  it('elige como motor mayor el de mayor arranque y arranca uno solo', () => {
    const r = ok(
      calcularC11(
        {
          autonomia: 2,
          tension: 48,
          dod: 50,
          cargas: [
            { nombre: 'Bomba 1', cantidad: 2, potencia: 1000, fp: 0.8, motor: true, hp: 1, letra: 'K' },
            { nombre: 'Compresor', potencia: 2600, fp: 0.85, motor: true, hp: 3, letra: 'H' },
          ],
        },
        D,
      ),
    );
    const lrH = celda('H', 'kva_hp_max') * 3 * 1000;
    expect(r.motorMayor?.nombre).toBe('Compresor');
    expect(r.sArranque).toBeCloseTo(r.sMarcha - 2600 / 0.85 + lrH, 6);
  });

  it('letra V (sin máximo): usa el mínimo y avisa', () => {
    const r = ok(calcularC11({ autonomia: 1, tension: 12, dod: 50, cargas: [{ potencia: 1000, motor: true, hp: 1, letra: 'V' }] }, D));
    expect(r.motorMayor?.motor.kvaHp).toBe(celda('V', 'kva_hp_min'));
    expect(r.avisos.join(' ')).toMatch(/no tiene límite superior/);
  });

  it('avisa si la potencia eléctrica de un motor no supera la mecánica', () => {
    const r = ok(calcularC11({ autonomia: 1, tension: 12, dod: 50, cargas: [{ potencia: 746, motor: true, hp: 1, letra: 'L' }] }, D));
    expect(r.avisos.join(' ')).toMatch(/no supera la mecánica/);
  });

  it('ignora filas vacías y conserva su posición en las claves de error', () => {
    const r = fallo(calcularC11({ autonomia: 4, tension: 24, dod: 50, cargas: [{}, { nombre: 'Bomba', motor: true }] }, D));
    expect(r.faltan).toEqual(['carga.1.potencia', 'carga.1.hp']);
    expect(nombreCampo('carga.1.potencia')).toBe('la potencia de la carga 2');
  });

  it('faltan los datos obligatorios', () => {
    const r = fallo(calcularC11({ cargas: [] }, D));
    expect(r.faltan).toEqual(['autonomia', 'tension', 'dod', 'cargas']);
    expect(r.faltan.map(nombreCampo)).toEqual(['la autonomía', 'la tensión del banco', 'la profundidad de descarga', 'al menos una carga con su potencia']);
  });

  it('valores fuera de rango', () => {
    const r = fallo(
      calcularC11(
        {
          autonomia: 4,
          tension: 24,
          dod: 0.5,
          eta: 120,
          bateriaV: 10,
          xd: 20,
          caida: 80,
          sobrecarga: 0.5,
          cargas: [
            { potencia: 100, fp: 85, horas: 6, cantidad: 1.5 },
            { potencia: 500, motor: true, hp: 1, letra: 'Q' },
          ],
        },
        D,
      ),
    );
    expect(Object.keys(r.errores).sort()).toEqual(
      ['bateriaV', 'caida', 'carga.0.cantidad', 'carga.0.fp', 'carga.0.horas', 'carga.1.letra', 'dod', 'eta', 'sobrecarga', 'xd'].sort(),
    );
    expect(r.errores['carga.0.horas']).toMatch(/autonomía \(4 h\)/);
    expect(r.errores.bateriaV).toMatch(/múltiplo/);
    expect(r.errores['carga.1.letra']).toMatch(/no tiene la letra «Q»/);
  });

  it('escapa el nombre de la carga en los pasos', () => {
    const r = ok(calcularC11({ autonomia: 1, tension: 12, dod: 50, cargas: [{ nombre: '<b>x</b>', potencia: 10 }] }, D));
    expect(r.pasos[0]?.html).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(r.pasos[0]?.html).not.toContain('<b>');
  });
});

describe('página de la calculadora', () => {
  const mdx = readFileSync(new URL('../../content/calculadoras/respaldo-baterias-y-planta.mdx', import.meta.url), 'utf8');
  it('riesgo medio: la tabla NO va en `tablas` (se publica) y su uso se marca con <Revision tipo="tabla">', () => {
    expect(mdx).toMatch(/^tablas:\s*\[\s*\]/m);
    expect(mdx).toMatch(/<Revision[^>]*tipo="tabla"[^>]*severidad="media"/);
    expect(mdx).toContain('Herramienta educativa; no reemplaza el diseño profesional ni la consulta del CEN');
  });
  it('el ejemplo resuelto da lo mismo que la calculadora', () => {
    for (const t of ['2100 Wh', '194,4 Ah', '1660 VA', '4700 VA', '4,20 kVA']) expect(mdx).toContain(t);
  });
});

describe('<Calculadora> C11 (componente)', () => {
  let html = '';
  beforeAll(async () => {
    const { default: Calculadora } = await import('../../components/calc/respaldo-baterias-y-planta/Calculadora.astro');
    const c = await AstroContainer.create();
    html = await c.renderToString(Calculadora);
    const destino = process.env['C11_HTML'];
    if (destino) writeFileSync(destino, html);
  });

  it('dibuja el custom element con los datos compactos de la tabla en data-datos', () => {
    expect(html).toContain('<calc-respaldo');
    const m = /data-datos="([^"]*)"/.exec(html);
    expect(m).not.toBeNull();
    const json = (m?.[1] ?? '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
    expect(JSON.parse(json)).toEqual(JSON.parse(JSON.stringify(D)));
    expect(html).toMatch(/<output[^>]*aria-live="polite"/);
    expect(html).not.toContain('transcripcion');
  });

  it('cada control tiene su <label> y el ejemplo viene cargado (4 cargas, bomba con letra K)', () => {
    for (const c of ['autonomia', 'tension', 'dod', 'eta', 'bateriaV', 'bateriaAh', 'sobrecarga', 'xd', 'caida']) {
      expect(html).toContain(`for="c11-${c}"`);
      expect(html).toContain(`id="c11-${c}"`);
    }
    for (const c of ['nombre', 'cantidad', 'potencia', 'fp', 'horas', 'hp', 'letra', 'multiplicador']) {
      expect(html).toContain(`for="c11-c3-${c}"`);
      expect(html).toContain(`id="c11-c3-${c}"`);
    }
    expect((html.match(/data-fila="/g) ?? []).length).toBe(4);
    expect(html).toContain(`<option value="K" selected>K: ${cifras(celda('K', 'kva_hp_min'))} a ${cifras(celda('K', 'kva_hp_max'))} kVA/HP</option>`);
    if (!D.verificado) expect(html).toContain('En revisión técnica');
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
