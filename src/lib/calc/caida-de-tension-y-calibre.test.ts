import { writeFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { HtmlValidate } from 'html-validate';
import tabla8 from '../../data/tablas/cen-cap9-tabla-8.json' with { type: 'json' };
import tabla9 from '../../data/tablas/cen-cap9-tabla-9.json' with { type: 'json' };
import ampacidad from '../../data/tablas/cen-310-16.json' with { type: 'json' };
import temperatura from '../../data/tablas/cen-310-16-correccion-temperatura.json' with { type: 'json' };
import agrupamiento from '../../data/tablas/cen-310-15-b-2-a.json' with { type: 'json' };
import pequenos from '../../data/tablas/cen-240-4-d.json' with { type: 'json' };
import {
  caidaTension,
  calcularCaida,
  calibresDisponibles,
  claveCalibre,
  compactarTablas,
  corrienteDesdePotencia,
  factorAgrupamiento,
  factorSistema,
  factorTemperatura,
  fmtCorriente,
  fmtPct,
  fmtTension,
  impedanciaEficaz,
  leerCampo,
  leerFP,
  leerRango,
  longitudMaxima,
  TABLAS,
  type EntradaCaida,
  type ResultadoCaida,
  type TablaCruda,
  type TablasCrudas,
} from './caida-de-tension-y-calibre.ts';

const crudas: TablasCrudas = {
  tabla8: tabla8 as TablaCruda,
  tabla9: tabla9 as TablaCruda,
  ampacidad: ampacidad as TablaCruda,
  temperatura: temperatura as TablaCruda,
  agrupamiento: agrupamiento as TablaCruda,
  pequenos: pequenos as TablaCruda,
};
const datos = compactarTablas(crudas);

/** Celda numérica de una tabla real (para que las pruebas no dependan de valores escritos a mano). */
function celda(t: { filas: ReadonlyArray<Record<string, unknown>> }, colClave: string, clave: string, col: string): number {
  const f = t.filas.find((r) => String(r[colClave]) === clave);
  const v = f?.[col];
  if (typeof v !== 'number') throw new Error(`sin valor ${clave}/${col}`);
  return v;
}

function ok(r: ReturnType<typeof calcularCaida>): ResultadoCaida {
  if (!r.ok) throw new Error(`se esperaba un resultado: ${JSON.stringify(r)}`);
  return r;
}

const base: EntradaCaida = {
  sistema: 'tri',
  V: 480,
  modo: 'potencia',
  P: 45,
  fp: 0.85,
  L: 120,
  unidad: 'm',
  material: 'cu',
  tubo: 'acero',
  limite: 3,
  metodo: 'tabla9',
  columna: 75,
};

const sinEtiquetas = (html: string): string => html.replace(/<[^>]+>/g, '');

describe('tablas', () => {
  it('compacta las seis tablas y declara su estado de verificación', () => {
    expect(Object.keys(datos.tablas).sort()).toEqual(Object.values(TABLAS).sort());
    for (const t of Object.values(datos.tablas)) expect(typeof t.verificado).toBe('boolean');
    // 310.16 va de 14 AWG a 1000 kcmil y todos esos calibres están en la Tabla 8.
    expect(datos.conductores.length).toBe(ampacidad.filas.length);
    expect(datos.conductores[0]?.clave).toBe('14');
    expect(datos.conductores.at(-1)?.clave).toBe('1000');
  });

  it('cruza las tablas por calibre («12 AWG» de la 310.16 = «12» de las Tablas 8 y 9)', () => {
    const c = datos.conductores.find((x) => x.clave === '12');
    expect(c?.nombre).toBe('12 AWG');
    expect(c?.rcc.cu).toBe(celda(tabla8, 'calibre', '12', 'cu_ohm_km'));
    expect(c?.rca?.cu.pvc).toBe(celda(tabla9, 'calibre', '12', 'r_cu_pvc'));
    expect(c?.rca?.al.aluminio).toBe(celda(tabla9, 'calibre', '12', 'r_al_al'));
    expect(c?.xl?.acero).toBe(celda(tabla9, 'calibre', '12', 'xl_acero'));
    expect(c?.amp.cu[1]).toBe(celda(ampacidad, 'calibre', '12 AWG', 'cu75'));
    expect(c?.maxProteccion.cu).toBe(pequenos.filas.find((f) => f.calibre === '12 AWG' && f.material === 'cobre')?.maximo_a);
    expect(c?.maxProteccion.al).toBe(pequenos.filas.find((f) => f.calibre === '12 AWG' && f.material === 'aluminio')?.maximo_a);
  });

  it('la Tabla 9 no trae 700, 800 ni 900 kcmil: el método simplificado sí los usa', () => {
    const t9 = calibresDisponibles(datos, 'cu', 'tabla9').map((c) => c.clave);
    const t8 = calibresDisponibles(datos, 'cu', 'simplificado').map((c) => c.clave);
    expect(t9).not.toContain('700');
    expect(t8).toContain('700');
    expect(t9).toContain('750');
  });

  it('el aluminio empieza en 12 AWG (14 AWG sin ampacidad ni R en c.a.)', () => {
    expect(calibresDisponibles(datos, 'al', 'tabla9')[0]?.clave).toBe('12');
    expect(calibresDisponibles(datos, 'al', 'simplificado')[0]?.clave).toBe('12');
  });

  it('lee rangos y claves', () => {
    expect(leerRango('21–25')).toEqual({ min: 21, max: 25 });
    expect(leerRango('4-6')).toEqual({ min: 4, max: 6 });
    expect(leerRango('41 y más')).toEqual({ min: 41, max: null });
    expect(() => leerRango('raro')).toThrow();
    expect(claveCalibre('250 kcmil')).toBe('250');
    expect(claveCalibre('1/0 AWG')).toBe('1/0');
  });

  it('se niega a compactar si falta una tabla o llega otra', () => {
    expect(() => compactarTablas({ ...crudas, tabla9: crudas.tabla8 })).toThrow(/cen-cap9-tabla-9/);
  });
});

describe('fórmulas', () => {
  it('factor del sistema: 2 en monofásico y √3 en trifásico', () => {
    expect(factorSistema('mono2')).toBe(2);
    expect(factorSistema('mono3')).toBe(2);
    expect(factorSistema('tri')).toBeCloseTo(Math.sqrt(3), 12);
    // ΔV = k · I · L · Z (L en m, Z en Ω/km)
    expect(caidaTension('mono2', 10, 100, 5)).toBeCloseTo(10, 12);
    expect(caidaTension('tri', 10, 100, 5)).toBeCloseTo(Math.sqrt(3) * 5, 12);
  });

  it('Z_ef = R · cos φ + X_L · sen φ; con FP 1 queda R', () => {
    expect(impedanciaEficaz(1.02, 0.197, 1)).toBe(1.02);
    expect(impedanciaEficaz(1.02, 0.197, 0.85)).toBeCloseTo(1.02 * 0.85 + 0.197 * Math.sqrt(1 - 0.85 ** 2), 12);
  });

  it('cuadra con la Z eficaz a FP 0,85 de la Tabla 9 (cobre, 3/0 a 1000 kcmil: error < 2,5 %)', () => {
    for (const f of tabla9.filas) {
      if (!['3/0', '4/0', '250', '300', '350', '400', '500', '600', '750', '1000'].includes(f.calibre)) continue;
      for (const [r, x, z] of [
        [f.r_cu_pvc, f.xl_pvc_al, f.zef_cu_pvc],
        [f.r_cu_al, f.xl_pvc_al, f.zef_cu_al],
        [f.r_cu_acero, f.xl_acero, f.zef_cu_acero],
      ] as const) {
        const calc = impedanciaEficaz(r as number, x as number, 0.85);
        expect(Math.abs(calc - (z as number)) / (z as number)).toBeLessThan(0.025);
      }
    }
  });

  it('corriente desde kW y FP', () => {
    expect(corrienteDesdePotencia('mono2', 4.8, 240, 1)).toBeCloseTo(20, 12);
    expect(corrienteDesdePotencia('tri', 45, 480, 0.85)).toBeCloseTo(63.678, 3);
  });

  it('longitud máxima: la que lleva la caída justo al límite', () => {
    const Lmax = longitudMaxima('tri', 480, 63.678, 0.970776, 3);
    expect(caidaTension('tri', 63.678, Lmax, 0.970776) / 480).toBeCloseTo(0.03, 12);
  });

  it('factores de temperatura y de agrupamiento desde las tablas', () => {
    expect(factorTemperatura(datos, 30, 75)?.f).toBe(1);
    expect(factorTemperatura(datos, 38, 75)?.f).toBe(celda(temperatura, 'rango', '36–40', 'f75'));
    expect(factorTemperatura(datos, 30.5, 90)?.texto).toBe('31–35'); // lado seguro
    expect(factorTemperatura(datos, 58, 60)?.f).toBeNull(); // no permitido
    expect(factorTemperatura(datos, 85, 90)).toBeUndefined();
    expect(factorAgrupamiento(datos, 3).pct).toBe(100);
    expect(factorAgrupamiento(datos, 6).pct).toBe(celda(agrupamiento, 'conductores', '4–6', 'porcentaje'));
    expect(factorAgrupamiento(datos, 50).pct).toBe(celda(agrupamiento, 'conductores', '41 y más', 'porcentaje'));
  });
});

describe('cálculo completo', () => {
  it('ACEPTACIÓN (ejemplo de la página): trifásico 480 V, 45 kW, FP 0,85, 120 m, Cu en tubo de acero, 75 °C, 3 % → 4 AWG', () => {
    const r = ok(calcularCaida(base, datos));
    expect(r.I).toBeCloseTo(63.68, 2);
    expect(fmtCorriente(r.I)).toBe('63,7 A');
    // Por ampacidad: 6 AWG (65 A en la columna de 75 °C), pero deja 4,08 %.
    expect(r.porAmpacidad?.nombre).toBe('6 AWG');
    expect(r.porAmpacidad?.ampTabla).toBe(celda(ampacidad, 'calibre', '6 AWG', 'cu75'));
    expect(r.porAmpacidad?.Z).toBeCloseTo(1.4791, 4);
    expect(r.porAmpacidad?.dV).toBeCloseTo(19.58, 2);
    expect(r.porAmpacidad?.pct).toBeCloseTo(4.078, 3);
    expect(r.porAmpacidad?.cumpleCaida).toBe(false);
    // Resultado: 4 AWG
    expect(r.recomendado?.nombre).toBe('4 AWG');
    expect(r.recomendado?.Z).toBeCloseTo(0.97078, 5);
    expect(r.recomendado?.dV).toBeCloseTo(12.85, 2);
    expect(r.recomendado?.pct).toBeCloseTo(2.677, 3);
    expect(fmtPct(r.recomendado?.pct as number, 3)).toBe('2,7 %');
    expect(fmtTension(r.recomendado?.dV as number)).toBe('12,85 V');
    expect(r.recomendado?.Vcarga).toBeCloseTo(467.15, 2);
    expect(r.recomendado?.Lmax).toBeCloseTo(134.5, 1);
    expect(r.porCaida?.nombre).toBe('4 AWG');
    expect(r.avisos).toEqual([]);
    const pasos = r.pasos.map((p) => sinEtiquetas(p.html)).join('\n');
    expect(pasos).toContain('45\u202f000 W / (√3 · 480 V · 0,85) = 63,7 A');
    expect(pasos).toContain('1,61 · 0,85 + 0,21 · 0,5268 = 1,479 Ω/km');
    expect(pasos).toContain('= 12,85 V');
    expect(r.pasos.at(-1)?.titulo).toBe('Calibre mínimo');
  });

  it('ACEPTACIÓN: monofásico 120 V, 16 A, 30 m, Cu en PVC, 60 °C → 12 AWG por ampacidad (240.4(D)), 10 AWG por caída', () => {
    const r = ok(
      calcularCaida({ ...base, sistema: 'mono2', V: 120, modo: 'corriente', I: 16, P: undefined, L: 30, tubo: 'pvc', columna: 60 }, datos),
    );
    // 14 AWG tiene 20 A en la tabla pero 240.4(D) lo limita a 15 A.
    const f14 = r.filas.find((f) => f.clave === '14');
    expect(f14?.ampTabla).toBe(celda(ampacidad, 'calibre', '14 AWG', 'cu60'));
    expect(f14?.ampUtil).toBe(15);
    expect(f14?.cumpleAmp).toBe(false);
    expect(r.porAmpacidad?.nombre).toBe('12 AWG');
    expect(r.porAmpacidad?.pct).toBeCloseTo(4.563, 3);
    expect(r.recomendado?.nombre).toBe('10 AWG');
    expect(r.recomendado?.dV).toBeCloseTo(3.265, 3);
    expect(r.recomendado?.pct).toBeCloseTo(2.721, 3);
  });

  it('método simplificado = R en c.c. de la Tabla 8 (12 A, 25 m, 12 AWG Cu a 120 V → 3,9 V)', () => {
    const r = ok(
      calcularCaida(
        { ...base, sistema: 'mono2', V: 120, modo: 'corriente', I: 12, fp: undefined, L: 25, tubo: 'pvc', metodo: 'simplificado', columna: 60, calibre: '12' },
        datos,
      ),
    );
    expect(r.comprobado?.R).toBe(celda(tabla8, 'calibre', '12', 'cu_ohm_km'));
    expect(r.comprobado?.X).toBeUndefined();
    expect(r.comprobado?.dV).toBeCloseTo(3.9, 9);
    expect(r.comprobado?.pct).toBeCloseTo(3.25, 9);
    expect(r.comprobado?.cumpleCaida).toBe(false);
    expect(r.recomendado?.nombre).toBe('10 AWG');
    expect(r.avisos.some((a) => a.includes('12 AWG') && a.includes('3,3 %'))).toBe(true);
  });

  it('el método simplificado avisa cuando subestima la caída en calibres grandes', () => {
    const r = ok(calcularCaida({ ...base, P: 150, L: 60, metodo: 'simplificado' }, datos));
    expect(r.recomendado?.nombre).toBe('4/0 AWG');
    expect(r.pctTabla9).toBeDefined();
    expect(r.pctTabla9 as number).toBeGreaterThan((r.recomendado?.pct as number) * 1.05);
    expect(r.avisos.some((a) => a.includes('ignora la reactancia'))).toBe(true);
  });

  it('longitud en pies: se pasa a metros (× 0,3048)', () => {
    const m = ok(calcularCaida(base, datos));
    const ft = ok(calcularCaida({ ...base, L: 120 / 0.3048, unidad: 'ft' }, datos));
    expect(ft.Lm).toBeCloseTo(120, 9);
    expect(ft.recomendado?.pct).toBeCloseTo(m.recomendado?.pct as number, 9);
    expect(ft.recomendado?.Lmax).toBeCloseTo((m.recomendado?.Lmax as number) / 0.3048, 6);
    expect(ft.pasos.some((p) => p.titulo === 'Longitud en metros')).toBe(true);
  });

  it('120/240 V de 3 hilos con carga equilibrada: mismo % que 2 hilos a 240 V, con aviso', () => {
    const e: EntradaCaida = { ...base, V: 240, modo: 'corriente', I: 40, P: undefined, L: 50, tubo: 'pvc', columna: 75 };
    const tres = ok(calcularCaida({ ...e, sistema: 'mono3' }, datos));
    const dos = ok(calcularCaida({ ...e, sistema: 'mono2' }, datos));
    expect(tres.recomendado?.pct).toBeCloseTo(dos.recomendado?.pct as number, 12);
    expect(tres.avisos.some((a) => a.includes('L1 y L2'))).toBe(true);
  });

  it('temperatura ambiente y agrupamiento reducen la ampacidad', () => {
    const r = ok(calcularCaida({ ...base, ambiente: 38, portadores: 6, L: 10 }, datos));
    const ft = celda(temperatura, 'rango', '36–40', 'f75');
    const fa = celda(agrupamiento, 'conductores', '4–6', 'porcentaje') / 100;
    expect(r.ft).toBe(ft);
    expect(r.fa).toBe(fa);
    const f6 = r.filas.find((f) => f.clave === '6');
    expect(f6?.ampCorregida).toBeCloseTo(celda(ampacidad, 'calibre', '6 AWG', 'cu75') * ft * fa, 9);
    expect(f6?.cumpleAmp).toBe(false);
    expect(r.porAmpacidad?.ampUtil as number).toBeGreaterThanOrEqual(r.I);
  });

  it('carga continua: la ampacidad se compara con 1,25 · I (la caída, con I)', () => {
    const normal = ok(calcularCaida({ ...base, L: 10 }, datos));
    const cont = ok(calcularCaida({ ...base, L: 10, continua: true }, datos));
    expect(cont.Iamp).toBeCloseTo(1.25 * cont.I, 12);
    expect(normal.porAmpacidad?.nombre).toBe('6 AWG');
    expect(cont.porAmpacidad?.nombre).toBe('4 AWG');
    expect(cont.filas.find((f) => f.clave === '6')?.dV).toBeCloseTo(normal.filas.find((f) => f.clave === '6')?.dV as number, 12);
  });

  it('la caída baja al subir el calibre en todos los materiales y tubos (la búsqueda del mínimo es válida)', () => {
    for (const material of ['cu', 'al'] as const)
      for (const tubo of ['pvc', 'aluminio', 'acero'] as const)
        for (const metodo of ['tabla9', 'simplificado'] as const) {
          const r = ok(calcularCaida({ ...base, material, tubo, metodo, limite: 5 }, datos));
          for (let i = 1; i < r.filas.length; i++) expect(r.filas[i]!.Z).toBeLessThanOrEqual(r.filas[i - 1]!.Z + 1e-12);
        }
  });

  it('comprueba un calibre elegido y avisa si no cumple', () => {
    const r = ok(calcularCaida({ ...base, calibre: '6' }, datos));
    expect(r.comprobado?.nombre).toBe('6 AWG');
    expect(r.comprobado?.cumpleAmp).toBe(true);
    expect(r.comprobado?.cumpleCaida).toBe(false);
    expect(r.avisos.some((a) => a.includes('6 AWG') && a.includes('4,1 %'))).toBe(true);
    expect(r.pasos.some((p) => p.titulo === 'Calibre comprobado: 6 AWG')).toBe(false); // ya salió como «Caída con 6 AWG»
  });

  it('sin calibre que cumpla: lo dice y sugiere alternativas', () => {
    const lejos = ok(calcularCaida({ ...base, L: 20000 }, datos));
    expect(lejos.recomendado).toBeUndefined();
    expect(lejos.avisos[0]).toMatch(/paralelo/);
    const enorme = ok(calcularCaida({ ...base, P: 2000 }, datos));
    expect(enorme.porAmpacidad).toBeUndefined();
    expect(enorme.avisos[0]).toMatch(/ampacidad suficiente/);
  });

  it('valida campos', () => {
    const r = calcularCaida({ ...base, V: undefined, P: -1, fp: 1.3, L: undefined }, datos);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.faltan).toEqual(['V', 'L']);
    expect(r.errores.P).toMatch(/mayor que 0/);
    expect(r.errores.fp).toMatch(/0 a 1/);
    const sinFP = calcularCaida({ ...base, fp: undefined }, datos);
    expect(!sinFP.ok && sinFP.faltan).toEqual(['fp']);
    // En el método simplificado con corriente, el FP no hace falta.
    expect(calcularCaida({ ...base, modo: 'corriente', I: 50, fp: undefined, metodo: 'simplificado' }, datos).ok).toBe(true);
    const caliente = calcularCaida({ ...base, columna: 60, ambiente: 58 }, datos);
    expect(!caliente.ok && caliente.errores.ambiente).toMatch(/no permite/);
    const raro = calcularCaida({ ...base, portadores: 2.5, calibre: '5' }, datos);
    expect(!raro.ok && Object.keys(raro.errores).sort()).toEqual(['calibre', 'portadores']);
  });
});

describe('lectura y formato', () => {
  it('acepta coma o punto decimal y FP en porcentaje', () => {
    expect(leerCampo('120,5')).toBe(120.5);
    expect(leerCampo('120.5 m')).toBe(120.5);
    expect(leerCampo('')).toBeUndefined();
    expect(leerCampo('abc')).toBeNull();
    expect(leerFP('0,85')).toBe(0.85);
    expect(leerFP('85 %')).toBeCloseTo(0.85, 12);
  });

  it('porcentajes a 0,1 %, con 2 decimales cuando el redondeo taparía que no cumple', () => {
    expect(fmtPct(2.6768, 3)).toBe('2,7 %');
    expect(fmtPct(3.04, 3)).toBe('3,04 %');
    expect(fmtPct(3, 3)).toBe('3,0 %');
    expect(fmtTension(467.1515)).toBe('467,2 V');
    expect(fmtCorriente(16)).toBe('16,0 A');
  });
});

describe('<Calculadora> C06 (componente)', () => {
  let html = '';
  beforeAll(async () => {
    const { default: Calculadora } = await import('../../components/calc/caida-de-tension-y-calibre/Calculadora.astro');
    const c = await AstroContainer.create();
    html = await c.renderToString(Calculadora);
    const destino = process.env['C06_HTML'];
    if (destino) writeFileSync(destino, html);
  });

  it('dibuja el custom element con las tablas compactadas en data-tablas', () => {
    expect(html).toContain('<calc-caida-tension');
    const m = /data-tablas="([^"]*)"/.exec(html);
    expect(m).not.toBeNull();
    const json = (m?.[1] ?? '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
    expect(JSON.parse(json)).toEqual(JSON.parse(JSON.stringify(datos)));
    expect(html).toMatch(/<output[^>]*aria-live="polite"/);
    for (const c of datos.conductores) expect(html).toMatch(new RegExp(`<option value="${c.clave}"[^>]*>${c.nombre}</option>`));
  });

  it('cada campo de texto tiene su <label>', () => {
    for (const c of ['V', 'I', 'P', 'fp', 'L', 'ambiente', 'portadores']) {
      expect(html).toContain(`for="c06-${c}"`);
      expect(html).toContain(`id="c06-${c}"`);
    }
    expect(html).toContain('for="c06-calibre"');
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
