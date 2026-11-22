import { readFileSync, writeFileSync } from 'node:fs';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { HtmlValidate } from 'html-validate';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  PASO_MITAD,
  TABLAS_C10,
  T_REF,
  calcularC10,
  corregirA40,
  estadoPrueba,
  extraerLimiteIP,
  extraerNumTabla,
  factorKT,
  filaPrueba,
  fmt3,
  fmtR,
  fmtRango,
  fmtVs,
  leerRango,
  leerResistencia,
  leerTemperatura,
  leerTension,
  minimoIR,
  prepararDatos,
  resumenC10,
  sumandoKV,
  type DatosC10,
  type EntradaC10,
  type ResultadoC10,
  type TablaFuente,
  type TablasFuente,
} from './resistencia-de-aislamiento.ts';

/* La tabla se lee de src/data/tablas (nunca valores de memoria). */
const leerTabla = (id: string): TablaFuente =>
  JSON.parse(readFileSync(new URL(`../../data/tablas/${id}.json`, import.meta.url), 'utf8')) as TablaFuente;
const TABLA = leerTabla('ieee-43-aislamiento');
const FUENTES = { 'ieee-43-aislamiento': TABLA } as TablasFuente;
const D: DatosC10 = prepararDatos(FUENTES);

/** Celda numérica de la tabla por su clave, para comparar sin teclear valores normativos. */
function celda(clave: string): number {
  const v = TABLA.filas.find((f) => f['clave'] === clave)?.['valor'];
  if (typeof v !== 'number') throw new Error(`celda no numérica: ${clave}`);
  return v;
}
/** Rango [min, max] de una fila de tensión de prueba, leído de la tabla. */
const rangoDe = (clave: string): [number, number] => leerRango(TABLA.filas.find((f) => f['clave'] === clave)?.['valor']);

function ok(r: ReturnType<typeof calcularC10>): ResultadoC10 {
  if (!r.ok) throw new Error(`se esperaba un resultado: ${JSON.stringify(r)}`);
  return r;
}

/** Ejemplo de la página: motor de 460 V, alambre redondo, clase F, 500 V, 30 °C, 120 y 290 MΩ. */
const base: EntradaC10 = { tension: 460, tipo: 'aleatorio-bt', clase: 'F', prueba: 500, temperatura: 30, ir1: 120, ir10: 290 };

describe('ACEPTACIÓN (manifiesto C10): IR corregida a 40 °C, IP y comparación con el mínimo', () => {
  const r = ok(calcularC10(base, D));

  it('la IR se reduce a la mitad por cada 10 °C: a 30 °C, K_T = 0,5 y 120 MΩ → 60 MΩ a 40 °C', () => {
    expect(r.kT).toBe(0.5);
    expect(r.r40).toBe(60);
  });

  it('K_T = 0,5^((40 − T)/10): 1 a 40 °C, 0,25 a 20 °C, 2 a 50 °C, 4 a 60 °C, √0,5 a 35 °C', () => {
    expect(factorKT(40)).toBe(1);
    expect(factorKT(20)).toBe(0.25);
    expect(factorKT(50)).toBe(2);
    expect(factorKT(60)).toBe(4);
    expect(factorKT(35)).toBeCloseTo(Math.SQRT1_2, 12);
    expect(corregirA40(200, 20)).toBe(50);
    expect(corregirA40(10, 60)).toBe(40);
  });

  it('IP = IR10 / IR1 = 290 / 120 = 2,42, sin corrección de temperatura', () => {
    expect(r.ip?.valor).toBeCloseTo(290 / 120, 12);
    expect(fmtVs(r.ip?.valor ?? 0, 2)).toBe('2,42');
    // El IP no cambia con la temperatura: K_T se cancela.
    const r60 = ok(calcularC10({ ...base, temperatura: 60 }, D));
    expect(r60.ip?.valor).toBe(r.ip?.valor);
  });

  it('cumple: 60 MΩ ≥ mínimo de devanado aleatorio y IP ≥ mínimo de la clase F (valores de la tabla)', () => {
    expect(r.minimo).toBe(celda('ir-aleatorio-bt'));
    expect(r.cumpleIR).toBe(true);
    expect(r.ip?.minimo).toBe(celda('ip-clase-f'));
    expect(r.ip?.aplica).toBe(true);
    expect(r.ip?.cumple).toBe(true);
    expect(r.veredicto).toBe('cumple');
    expect(r.avisos).toEqual([]);
  });

  it('no cumple: 8 MΩ a 30 °C → 4 MΩ a 40 °C, por debajo del mínimo de 5 MΩ', () => {
    const m = celda('ir-aleatorio-bt');
    const f = ok(calcularC10({ ...base, ir1: 8, ir10: 20 }, D));
    expect(f.r40).toBe(4);
    expect(f.r40 < m).toBe(true);
    expect(f.cumpleIR).toBe(false);
    expect(f.veredicto).toBe('no-cumple');
    expect(f.avisos.join(' ')).toMatch(/no energices/);
  });

  it('el mínimo se compara con la lectura CORREGIDA: 9 MΩ a 20 °C (2,25 MΩ a 40 °C) no cumple', () => {
    const f = ok(calcularC10({ ...base, temperatura: 20, ir1: 9 }, D));
    expect(f.r40).toBe(2.25);
    expect(f.cumpleIR).toBe(false);
  });

  it('mínimo de bobinas preformadas (después de 1970) para un motor de 4160 V', () => {
    const f = ok(calcularC10({ ...base, tension: 4160, tipo: 'preformadas-ca', prueba: 2500, ir1: 300, ir10: 900 }, D));
    expect(f.minimo).toBe(celda('ir-preformadas-ca'));
    expect(f.r40).toBe(150);
    expect(f.cumpleIR).toBe(true);
    expect(f.estadoPrueba).toBe('ok');
  });

  it('mínimo «kV + 1»: motor de 4,16 kV anterior a 1970 → 5,16 MΩ (ejemplo de las notas de la tabla)', () => {
    expect(TABLA.notas?.join(' ')).toMatch(/4,16 \+ 1 = 5,16 MΩ/);
    const f = ok(calcularC10({ ...base, tension: 4160, tipo: 'antes-1970', ir1: 10, temperatura: 40 }, D));
    expect(f.minimo).toBe(5.16);
    expect(f.cumpleIR).toBe(true);
    expect(minimoIR(D.minimos['antes-1970'], 460)).toBe(1.46);
    expect(minimoIR(D.minimos['antes-1970'], 13800)).toBe(14.8);
  });

  it('IP frente a la clase térmica: 1,8 cumple con la clase A y no con la F', () => {
    const conA = ok(calcularC10({ ...base, clase: 'A', ir1: 100, ir10: 180 }, D));
    const conF = ok(calcularC10({ ...base, clase: 'F', ir1: 100, ir10: 180 }, D));
    expect(conA.ip?.minimo).toBe(celda('ip-clase-a'));
    expect(conA.ip?.cumple).toBe(true);
    expect(conA.veredicto).toBe('cumple');
    expect(conF.ip?.cumple).toBe(false);
    expect(conF.cumpleIR).toBe(true);
    expect(conF.veredicto).toBe('no-cumple');
  });

  it('con R40 por encima del límite de la nota (5000 MΩ), el IP no se usa como criterio', () => {
    expect(D.limiteIP).toBe(5000);
    const f = ok(calcularC10({ ...base, temperatura: 40, ir1: 12000, ir10: 15000 }, D));
    expect(f.ip?.valor).toBe(1.25);
    expect(f.ip?.cumple).toBe(false);
    expect(f.ip?.aplica).toBe(false);
    expect(f.veredicto).toBe('cumple');
    expect(f.pasos.at(-1)?.html).toMatch(/no se usa como criterio/);
    // Justo en el límite sí se usa.
    const g = ok(calcularC10({ ...base, temperatura: 40, ir1: 5000, ir10: 6000 }, D));
    expect(g.ip?.aplica).toBe(true);
    expect(g.veredicto).toBe('no-cumple');
  });

  it('IP menor que 1 → aviso de humedad o suciedad', () => {
    const f = ok(calcularC10({ ...base, ir1: 120, ir10: 100 }, D));
    expect(f.ip?.valor).toBeLessThan(1);
    expect(f.avisos.join(' ')).toMatch(/menor que la de 1 minuto/);
  });

  it('sin lectura a 10 minutos, el veredicto usa solo la IR', () => {
    const { ir10: _fuera, ...sinIR10 } = base;
    const f = ok(calcularC10(sinIR10, D));
    expect(f.ip).toBeUndefined();
    expect(f.veredicto).toBe('cumple');
    expect(resumenC10(f)).toMatch(/^Cumple el mínimo de resistencia\./);
    expect(f.pasos).toHaveLength(4);
  });
});

describe('tensión de prueba (fila «tension-prueba»)', () => {
  it('elige la fila por la tensión nominal, con los límites de cada fila', () => {
    expect(filaPrueba(D, 460).clave).toBe('tp-menor-1000');
    expect(filaPrueba(D, 999.9).clave).toBe('tp-menor-1000');
    expect(filaPrueba(D, 1000).clave).toBe('tp-1000-2500');
    expect(filaPrueba(D, 2500).clave).toBe('tp-1000-2500');
    expect(filaPrueba(D, 2501).clave).toBe('tp-2501-5000');
    expect(filaPrueba(D, 4160).clave).toBe('tp-2501-5000');
    expect(filaPrueba(D, 12000).clave).toBe('tp-5001-12000');
    expect(filaPrueba(D, 13800).clave).toBe('tp-mayor-12000');
  });

  it('los rangos son los de la tabla', () => {
    for (const f of D.prueba) expect([f.min, f.max]).toEqual(rangoDe(f.clave));
    expect(fmtRango(D.prueba[0]!)).toBe(String(celda('tp-menor-1000')));
    expect(fmtRango(filaPrueba(D, 13800))).toBe('5000–10\u202F000');
  });

  it('las condiciones de la tabla nombran los límites que la clave usa', () => {
    for (const f of D.prueba) {
      const limpio = f.condicion.replace(/[\s\u202F]/g, '');
      if (f.hasta !== null) expect(limpio).toContain(String(f.hasta));
      expect(limpio).toMatch(f.hasta === null ? />/ : f.incluye ? /–/ : /</);
    }
  });

  it('compara la tensión aplicada con la recomendada y avisa si se pasa o se queda corta', () => {
    const fp = filaPrueba(D, 4160);
    expect(estadoPrueba(fp, fp.min)).toBe('ok');
    expect(estadoPrueba(fp, fp.max)).toBe('ok');
    expect(estadoPrueba(fp, fp.min - 1)).toBe('baja');
    expect(estadoPrueba(fp, fp.max + 1)).toBe('alta');
    const alta = ok(calcularC10({ ...base, prueba: 1000 }, D));
    expect(alta.estadoPrueba).toBe('alta');
    expect(alta.avisos.join(' ')).toMatch(/puede dañar un aislamiento débil/);
    const baja = ok(calcularC10({ ...base, prueba: 250 }, D));
    expect(baja.estadoPrueba).toBe('baja');
    const sin = ok(calcularC10({ ...base, prueba: undefined }, D));
    expect(sin.estadoPrueba).toBeUndefined();
  });

  it('avisa si las bobinas preformadas son de menos de 1 kV (la tabla las pone en la fila de 5 MΩ)', () => {
    const f = ok(calcularC10({ ...base, tipo: 'preformadas-ca', ir1: 400 }, D));
    expect(f.avisos.join(' ')).toMatch(/preformadas en la fila/);
  });
});

describe('entradas: coma o punto, unidades y validación', () => {
  it('lecturas en MΩ o GΩ; la unidad escrita manda sobre la lista', () => {
    expect(leerResistencia('120', 'MΩ')).toBe(120);
    expect(leerResistencia('2,5', 'GΩ')).toBe(2500);
    expect(leerResistencia('2.5', 'GΩ')).toBe(2500);
    expect(leerResistencia('2,5 G', 'MΩ')).toBe(2500);
    expect(leerResistencia('2,5 GΩ', 'MΩ')).toBe(2500);
    expect(leerResistencia('800 MΩ', 'GΩ')).toBe(800);
    expect(leerResistencia('300 kΩ')).toBeCloseTo(0.3, 12);
    expect(leerResistencia('1.234,5')).toBe(1234.5);
    expect(leerResistencia('')).toBeUndefined();
    expect(leerResistencia('  ')).toBeUndefined();
    expect(leerResistencia('abc')).toBeNull();
    expect(leerResistencia('120 ohm')).toBeCloseTo(0.00012, 12);
  });

  it('tensión en V o kV y temperatura con o sin °C', () => {
    expect(leerTension('460')).toBe(460);
    expect(leerTension('460 V')).toBe(460);
    expect(leerTension('4,16 kV')).toBe(4160);
    expect(leerTension('500 V c.c.')).toBe(500);
    expect(leerTension('x')).toBeNull();
    expect(leerTemperatura('30')).toBe(30);
    expect(leerTemperatura('32,5 °C')).toBe(32.5);
    expect(leerTemperatura('−5')).toBe(-5);
    expect(leerTemperatura('86 F')).toBeNull();
  });

  it('pide los obligatorios y rechaza valores imposibles', () => {
    const vacio = calcularC10({ tipo: 'aleatorio-bt', clase: 'F' }, D);
    expect(vacio.ok).toBe(false);
    if (!vacio.ok) expect(vacio.faltan).toEqual(['tension', 'temperatura', 'ir1']);
    const malo = calcularC10({ ...base, tension: 0, temperatura: 400, ir1: -1, ir10: 0, prueba: -5, clase: 'Z' }, D);
    expect(malo.ok).toBe(false);
    if (!malo.ok) expect(Object.keys(malo.errores).sort()).toEqual(['clase', 'ir1', 'ir10', 'prueba', 'temperatura', 'tension']);
  });

  it('avisa si la tensión parece escrita en kV y si la corrección es grande', () => {
    expect(ok(calcularC10({ ...base, tension: 4.16 }, D)).avisos.join(' ')).toMatch(/kV/);
    const frio = ok(calcularC10({ ...base, temperatura: 5 }, D));
    expect(frio.avisos.join(' ')).toMatch(/solo orientativo/);
  });
});

describe('formatos (coma decimal, unidades)', () => {
  it('3 cifras significativas y GΩ desde 1000 MΩ', () => {
    expect(fmt3(60)).toBe('60');
    expect(fmt3(0.87543)).toBe('0,875');
    expect(fmtR(60)).toBe('60 MΩ');
    expect(fmtR(12534)).toBe('12\u202F500 MΩ (12,5 GΩ)');
  });

  it('no redondea un valor al otro lado del mínimo', () => {
    expect(fmtVs(4.996, 5)).toBe('4,996');
    expect(fmtVs(1.9996, 2)).toBe('1,9996');
    expect(fmtVs(2.0004, 2)).toBe('2');
    expect(fmtVs(60, 5)).toBe('60');
  });

  it('«Cómo se calculó» cita la tabla de IEEE 43-2013 y escapa la condición «< 1000 V»', () => {
    const r = ok(calcularC10(base, D));
    expect(r.pasos[0]?.html).toContain('IEEE 43-2013, Tabla 1');
    expect(r.pasos[0]?.html).toContain('&lt; 1000 V');
    expect(r.pasos.map((p) => p.html).join(' ')).toContain('Tabla 4');
    expect(r.pasos.map((p) => p.html).join(' ')).toContain('Tabla 3');
    expect(resumenC10(r)).toBe(
      'Cumple los mínimos recomendados. IR corregida a 40 °C: 60 MΩ, mínimo 5 MΩ (cumple); índice de polarización 2,42, mínimo 2 (cumple).',
    );
  });
});

describe('datos de la tabla ieee-43-aislamiento', () => {
  it('la regla de corrección de las constantes es la escrita en las notas de la tabla', () => {
    const notas = (TABLA.notas ?? []).join(' ');
    expect(notas).toContain(`K_T = 0,5^((${T_REF} − T)/${PASO_MITAD})`);
    expect(notas).toMatch(new RegExp(`corregido a ${T_REF} °C`));
  });

  it('lee de las notas el límite del IP y la numeración de IEEE 43-2013', () => {
    expect(extraerLimiteIP(TABLA)).toBe(5000);
    expect(extraerNumTabla(TABLA)).toEqual({ prueba: 'Tabla 1', minimo: 'Tabla 4', ip: 'Tabla 3' });
    expect(extraerLimiteIP({ ...TABLA, notas: [] })).toBeNull();
    expect(extraerNumTabla({ ...TABLA, notas: [] }).prueba).toBe('tabla');
  });

  it('interpreta rangos y la fórmula «kV + 1»', () => {
    expect(leerRango(500)).toEqual([500, 500]);
    expect(leerRango('500–1000')).toEqual([500, 1000]);
    expect(leerRango('5000–10 000')).toEqual([5000, 10000]);
    expect(() => leerRango('mucho')).toThrow();
    expect(sumandoKV('kV + 1')).toBe(1);
    expect(sumandoKV(100)).toBeNull();
  });

  it('cinco filas de tensión de prueba, tres mínimos y cuatro clases térmicas', () => {
    expect(D.prueba).toHaveLength(5);
    expect(Object.keys(D.minimos).sort()).toEqual(['aleatorio-bt', 'antes-1970', 'preformadas-ca']);
    expect(D.ip.map((f) => f.clase)).toEqual(['A', 'B', 'F', 'H']);
    expect(D.norma).toBe('IEEE 43-2013');
  });

  it('marca la tabla como sin verificar (la calculadora queda retenida)', () => {
    expect(D.sinVerificar).toEqual(TABLA.verificado ? [] : ['ieee-43-aislamiento']);
  });

  it('falla con claridad si falta la tabla o una fila', () => {
    expect(() => prepararDatos({} as TablasFuente)).toThrow(/ieee-43-aislamiento/);
    const sinFila = { ...TABLA, filas: TABLA.filas.filter((f) => f['clave'] !== 'ir-preformadas-ca') };
    expect(() => prepararDatos({ 'ieee-43-aislamiento': sinFila })).toThrow(/ir-preformadas-ca/);
  });

  it('la página de la calculadora declara TODAS las tablas que usa (retención)', () => {
    const mdx = readFileSync(new URL('../../content/calculadoras/resistencia-de-aislamiento.mdx', import.meta.url), 'utf8');
    const linea = /^tablas:\s*\[([^\]]*)\]/m.exec(mdx)?.[1] ?? '';
    const declaradas = linea.split(',').map((s) => s.trim().replace(/^["']|["']$/g, ''));
    for (const id of TABLAS_C10) expect(declaradas).toContain(id);
  });
});

describe('<Calculadora> C10 (componente)', () => {
  let html = '';
  beforeAll(async () => {
    const { default: Calculadora } = await import('../../components/calc/resistencia-de-aislamiento/Calculadora.astro');
    const c = await AstroContainer.create();
    html = await c.renderToString(Calculadora);
    const destino = process.env['C10_HTML'];
    if (destino) writeFileSync(destino, html);
  });

  it('dibuja el custom element con los datos compactos de la tabla en data-datos', () => {
    expect(html).toContain('<calc-resistencia-aislamiento');
    const m = /data-datos="([^"]*)"/.exec(html);
    expect(m).not.toBeNull();
    const json = (m?.[1] ?? '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    expect(JSON.parse(json)).toEqual(JSON.parse(JSON.stringify(D)));
    expect(html).toMatch(/<output[^>]*aria-live="polite"/);
    expect(html).not.toContain('transcripcion');
  });

  it('cada control tiene su <label> y el ejemplo viene cargado (460 V, 30 °C, 120 y 290 MΩ)', () => {
    for (const c of ['tension', 'tipo', 'clase', 'prueba', 'temperatura', 'ir1', 'ir1u', 'ir10', 'ir10u']) {
      expect(html).toContain(`for="c10-${c}"`);
      expect(html).toContain(`id="c10-${c}"`);
    }
    expect(html).toMatch(/id="c10-ir1"[^>]*value="120"|value="120"[^>]*id="c10-ir1"/);
    expect(html).toMatch(/<option value="F" selected[^>]*>155 \(F\)<\/option>/);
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
