import { readFileSync, writeFileSync } from 'node:fs';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { HtmlValidate } from 'html-validate';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  TABLAS_C05,
  calcularC05,
  calibreConUnidad,
  corrienteTabla,
  elegirConductor,
  extraerSoloFusibles,
  filaTierra,
  fmtCota,
  fmtExacto,
  fmtI,
  hpANumero,
  leerCampo,
  prepararDatos,
  rangoCalibre,
  resumenC05,
  siguienteNormalizado,
  type DatosC05,
  type EntradaC05,
  type ResultadoC05,
  type TablaFuente,
  type TablasFuente,
} from './corriente-de-motor-y-protecciones.ts';

/* Las tablas se leen de src/data/tablas (nunca valores de memoria). */
const leerTabla = (id: string): TablaFuente =>
  JSON.parse(readFileSync(new URL(`../../data/tablas/${id}.json`, import.meta.url), 'utf8')) as TablaFuente;
const FUENTES = Object.fromEntries(TABLAS_C05.map((id) => [id, leerTabla(id)])) as unknown as TablasFuente;
const D: DatosC05 = prepararDatos(FUENTES);

/** Celda de una tabla fuente, para comparar con lo que calcula la herramienta sin teclear valores normativos. */
function celda(id: string, col: string, donde: (f: Readonly<Record<string, string | number | null>>) => boolean): number {
  const f = leerTabla(id).filas.find(donde);
  const v = f?.[col];
  if (typeof v !== 'number') throw new Error(`celda no numérica: ${id} ${col}`);
  return v;
}

function ok(r: ReturnType<typeof calcularC05>): ResultadoC05 {
  if (!r.ok) throw new Error(`se esperaba un resultado: ${JSON.stringify(r.errores)}`);
  return r;
}

const base: EntradaC05 = { fases: 'trifasico', hp: '10', tension: 460, dispositivo: 'fusible-elemento-dual' };

describe('ACEPTACIÓN (manifiesto C05): 10 HP a 460 V', () => {
  const r = ok(calcularC05({ ...base, fla: 12.8, fs: 1.15 }, D));

  it('corriente de tabla = 14 A (Tabla 430.250)', () => {
    expect(r.flc).toBe(14);
    expect(r.flc).toBe(celda('cen-430-250', 'v460', (f) => f['hp'] === '10'));
  });

  it('conductores ≥ 1,25 · 14 = 17,5 A → 14 AWG de cobre a 60 °C', () => {
    expect(r.conductor.Imin).toBeCloseTo(17.5, 9);
    expect(r.conductor.temperatura).toBe(60);
    expect(r.conductor.calibre).toBe('14 AWG');
    expect(r.conductor.ampacidad).toBe(celda('cen-310-16', 'cu60', (f) => f['calibre'] === '14 AWG'));
  });

  it('sobrecarga con FS 1,15: 125 % de la corriente de placa (12,8 A → 16 A)', () => {
    expect(r.sobrecarga?.factor).toBe(1.25);
    expect(r.sobrecarga?.max).toBeCloseTo(16, 9);
  });

  it('fusible de elemento dual: 175 % · 14 = 24,5 A → 25 A (normalizado inmediato superior)', () => {
    expect(r.cortocircuito.porcentaje).toBe(175);
    expect(r.cortocircuito.calculado).toBeCloseTo(24.5, 9);
    expect(r.cortocircuito.normalizado).toBe(25);
  });

  it('desconectador ≥ 1,15 · 14 = 16,1 A', () => {
    expect(r.desconectador).toBeCloseTo(16.1, 9);
    expect(fmtExacto(r.desconectador)).toBe('16,1');
  });

  it('puesta a tierra: 25 A → fila de 30 A → 10 AWG, limitado a 14 AWG (conductores del circuito)', () => {
    expect(r.tierra?.fila).toBe(30);
    expect(r.tierra?.calibreTabla).toBe('10 AWG');
    expect(r.tierra?.limitado).toBe(true);
    expect(r.tierra?.calibre).toBe('14 AWG');
  });

  it('kW al lado de los HP', () => {
    expect(r.kW).toBeCloseTo(7.457, 6);
  });

  it('resumen y pasos con coma decimal', () => {
    const txt = resumenC05(r);
    expect(txt).toContain('14 A');
    expect(txt).toContain('16,1 A');
    expect(txt).toContain('14 AWG');
    const html = r.pasos.map((p) => p.html).join(' ');
    expect(html).toContain('17,5 A');
    expect(html).toContain('24,5 A');
    // Ningún valor con punto decimal (los números de sección del CEN, como 430.250, sí llevan punto).
    expect(html).not.toMatch(/\d\.\d+\s?(?:A|%|kW|kVA)/);
    expect(r.pasos.map((p) => p.titulo)).toHaveLength(6);
  });
});

describe('otros dispositivos de la Tabla 430.52 (10 HP, 460 V)', () => {
  it('interruptor de tiempo inverso: 250 % · 14 = 35 A, ya normalizado', () => {
    const r = ok(calcularC05({ ...base, dispositivo: 'interruptor-tiempo-inverso' }, D));
    expect(r.cortocircuito.calculado).toBeCloseTo(35, 9);
    expect(r.cortocircuito.normalizado).toBe(35);
    expect(r.tierra?.calibre).toBe('14 AWG');
  });

  it('fusible sin retardo: 300 % · 14 = 42 A → 45 A', () => {
    const r = ok(calcularC05({ ...base, dispositivo: 'fusible-sin-retardo' }, D));
    expect(r.cortocircuito.normalizado).toBe(45);
  });

  it('disparo instantáneo: ajuste de 800 % · 14 = 112 A sin redondeo; la tierra sale del fusible dual máximo', () => {
    const r = ok(calcularC05({ ...base, dispositivo: 'interruptor-instantaneo' }, D));
    expect(r.cortocircuito.esAjuste).toBe(true);
    expect(r.cortocircuito.calculado).toBeCloseTo(112, 9);
    expect(r.cortocircuito.normalizado).toBeUndefined();
    expect(r.tierra?.porFusibleDual).toBe(true);
    expect(r.tierra?.base).toBe(25);
    expect(r.avisos.some((a) => a.includes('430.52(C)(3)'))).toBe(true);
  });

  it('Diseño B de alta eficiencia con disparo instantáneo: 1100 %', () => {
    const r = ok(calcularC05({ ...base, dispositivo: 'interruptor-instantaneo', tipoMotor: 'diseno-b' }, D));
    expect(r.cortocircuito.porcentaje).toBe(1100);
    expect(r.cortocircuito.calculado).toBeCloseTo(154, 9);
  });

  it('rotor devanado con tiempo inverso: 150 % · 14 = 21 A → 25 A', () => {
    const r = ok(calcularC05({ ...base, dispositivo: 'interruptor-tiempo-inverso', tipoMotor: 'rotor-devanado' }, D));
    expect(r.cortocircuito.porcentaje).toBe(150);
    expect(r.cortocircuito.normalizado).toBe(25);
  });
});

describe('sobrecarga (430.32(A)(1))', () => {
  const sc = (e: Partial<EntradaC05>) => ok(calcularC05({ ...base, fla: 12.8, ...e }, D)).sobrecarga;
  it('FS 1,0 sin elevación → 115 %', () => {
    expect(sc({ fs: 1 })?.factor).toBe(1.15);
    expect(sc({ fs: 1 })?.max).toBeCloseTo(14.72, 9);
  });
  it('sin FS ni elevación → 115 % (caso general)', () => expect(sc({})?.factor).toBe(1.15));
  it('elevación de 40 °C → 125 %', () => expect(sc({ elevacion: 40 })?.factor).toBe(1.25));
  it('elevación de 80 °C y FS 1,0 → 115 %', () => expect(sc({ elevacion: 80, fs: 1 })?.factor).toBe(1.15));
  it('sin corriente de placa no hay sobrecarga, pero sí lo demás', () => {
    const r = ok(calcularC05(base, D));
    expect(r.sobrecarga).toBeUndefined();
    expect(r.cortocircuito.normalizado).toBe(25);
  });
});

describe('ejemplo guiado de la lección M4-L05: 5 HP a 208 V', () => {
  const r = ok(calcularC05({ fases: 'trifasico', hp: '5', tension: 208, dispositivo: 'interruptor-tiempo-inverso' }, D));
  it('16,7 A de tabla → 20,875 A → 12 AWG de cobre a 60 °C', () => {
    expect(r.flc).toBe(celda('cen-430-250', 'v208', (f) => f['hp'] === '5'));
    expect(r.conductor.Imin).toBeCloseTo(20.875, 9);
    expect(r.conductor.calibre).toBe('12 AWG');
  });
  it('tiempo inverso: 41,75 A → 45 A; tierra 10 AWG limitada a 12 AWG', () => {
    expect(r.cortocircuito.normalizado).toBe(45);
    expect(r.tierra?.fila).toBe(60);
    expect(r.tierra?.calibre).toBe('12 AWG');
    expect(r.tierra?.limitado).toBe(true);
  });
});

describe('columna de temperatura (110.14(C)) y material', () => {
  it('25 HP a 460 V: 42,5 A → 6 AWG a 60 °C, 8 AWG con terminales de 75 °C', () => {
    const a = ok(calcularC05({ ...base, hp: '25' }, D));
    expect(a.conductor.Imin).toBeCloseTo(42.5, 9);
    expect(a.conductor.calibre).toBe('6 AWG');
    const b = ok(calcularC05({ ...base, hp: '25', terminales: '75' }, D));
    expect(b.conductor.temperatura).toBe(75);
    expect(b.conductor.calibre).toBe('8 AWG');
  });

  it('más de 100 A pasa solo a la columna de 75 °C (100 HP a 460 V → 2/0 AWG)', () => {
    const r = ok(calcularC05({ ...base, hp: '100', dispositivo: 'interruptor-tiempo-inverso' }, D));
    expect(r.conductor.Imin).toBeCloseTo(155, 9);
    expect(r.conductor.temperatura).toBe(75);
    expect(r.conductor.calibre).toBe('2/0 AWG');
    expect(r.cortocircuito.normalizado).toBe(350);
    expect(r.tierra?.fila).toBe(400);
    expect(r.tierra?.calibre).toBe('3 AWG');
    expect(r.tierra?.limitado).toBe(false);
  });

  it('aluminio: 25 HP a 460 V → 4 AWG; tierra de aluminio 6 AWG', () => {
    const r = ok(calcularC05({ ...base, hp: '25', material: 'aluminio', dispositivo: 'interruptor-tiempo-inverso' }, D));
    expect(r.conductor.calibre).toBe('4 AWG');
    expect(r.cortocircuito.normalizado).toBe(90);
    expect(r.tierra?.calibre).toBe('6 AWG');
  });
});

describe('monofásicos (Tabla 430.248) y motores pequeños', () => {
  it('2 HP a 230 V: 12 A; fusible dual 21 A → 25 A; 14 AWG', () => {
    const r = ok(calcularC05({ fases: 'monofasico', hp: '2', tension: 230, dispositivo: 'fusible-elemento-dual' }, D));
    expect(r.flc).toBe(celda('cen-430-248', 'v230', (f) => f['hp'] === '2'));
    expect(r.cortocircuito.porcentaje).toBe(175);
    expect(r.cortocircuito.normalizado).toBe(25);
    expect(r.conductor.calibre).toBe('14 AWG');
    expect(r.cortocircuito.fila).toBe('monofasico');
  });

  it('1/2 HP a 460 V: los fusibles usan los valores propios de 240.6(A) (3 A); el interruptor, 15 A', () => {
    const f = ok(calcularC05({ ...base, hp: '1/2' }, D));
    expect(f.cortocircuito.calculado).toBeCloseTo(1.925, 9);
    expect(f.cortocircuito.normalizado).toBe(3);
    const i = ok(calcularC05({ ...base, hp: '1/2', dispositivo: 'interruptor-tiempo-inverso' }, D));
    expect(i.cortocircuito.normalizado).toBe(15);
  });
});

describe('rotor bloqueado (Tabla 430.7(B))', () => {
  it('letra G, 10 HP, 460 V → 70,3 A a 78,9 A', () => {
    const r = ok(calcularC05({ ...base, letra: 'g' }, D));
    expect(r.rotorBloqueado?.letra).toBe('G');
    const min = celda('cen-430-7-b', 'kva_hp_min', (f) => f['letra'] === 'G');
    const max = celda('cen-430-7-b', 'kva_hp_max', (f) => f['letra'] === 'G');
    expect(r.rotorBloqueado?.Imin).toBeCloseTo((min * 10 * 1000) / (Math.sqrt(3) * 460), 6);
    expect(r.rotorBloqueado?.Imax).toBeCloseTo((max * 10 * 1000) / (Math.sqrt(3) * 460), 6);
    expect(fmtI(r.rotorBloqueado?.Imax ?? 0)).toBe('78,9');
    expect(fmtI(r.rotorBloqueado?.Imin ?? 0)).toBe('70,3');
    expect(r.pasos).toHaveLength(7);
  });
  it('letra V: sin límite superior', () => {
    expect(ok(calcularC05({ ...base, letra: 'V' }, D)).rotorBloqueado?.Imax).toBeNull();
  });
  it('monofásico: divide entre V, sin √3', () => {
    const r = ok(calcularC05({ fases: 'monofasico', hp: '1', tension: 115, dispositivo: 'fusible-elemento-dual', letra: 'A' }, D));
    expect(r.rotorBloqueado?.Imin).toBe(0);
    expect(r.rotorBloqueado?.Imax).toBeCloseTo((celda('cen-430-7-b', 'kva_hp_max', (f) => f['letra'] === 'A') * 1000) / 115, 6);
  });
});

describe('errores para la persona', () => {
  it('celda con raya: 3 HP trifásico a 115 V', () => {
    const r = calcularC05({ ...base, hp: '3', tension: 115 }, D);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores.hp).toMatch(/raya/);
  });
  it('tensión que no está en la tabla de monofásicos', () => {
    const r = calcularC05({ ...base, fases: 'monofasico', hp: '1' }, D);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores.tension).toMatch(/430\.248/);
  });
  it('potencia que no está en la tabla', () => {
    const r = calcularC05({ ...base, hp: '12' }, D);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores.hp).toBeDefined();
  });
  it('corriente de placa, FS, elevación y letra inválidos', () => {
    const r = calcularC05({ ...base, fla: 0, fs: 3, elevacion: -5, letra: 'I' }, D);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errores).sort()).toEqual(['elevacion', 'fla', 'fs', 'letra']);
  });
});

describe('recorre todas las celdas de las tablas de corriente', () => {
  it('cada celda con valor da un resultado completo', () => {
    for (const fases of ['monofasico', 'trifasico'] as const) {
      const t = D.flc[fases];
      for (const fila of t.filas)
        t.tensiones.forEach((v, j) => {
          if (fila.I[j] === null) return;
          const r = ok(calcularC05({ fases, hp: fila.hp, tension: v, dispositivo: 'fusible-sin-retardo', fla: fila.I[j]! }, D));
          expect(r.flc).toBe(fila.I[j]);
          expect(r.cortocircuito.normalizado).toBeGreaterThanOrEqual(r.cortocircuito.calculado);
          expect(r.tierra).toBeDefined();
          if (r.conductor.calibre) expect(r.conductor.ampacidad!).toBeGreaterThanOrEqual(r.conductor.Imin - 1e-9);
          else expect(r.avisos.some((a) => a.includes('paralelo'))).toBe(true);
        });
    }
  });
});

describe('utilidades', () => {
  it('hpANumero', () => {
    expect(hpANumero('10')).toBe(10);
    expect(hpANumero('1 1/2')).toBe(1.5);
    expect(hpANumero('7 1/2')).toBe(7.5);
    expect(hpANumero('1/6')).toBeCloseTo(1 / 6, 12);
    expect(hpANumero('x')).toBeNaN();
  });
  it('orden de calibres y unidades', () => {
    const orden = ['14 AWG', '12 AWG', '1 AWG', '1/0 AWG', '4/0 AWG', '250 kcmil', '1000 kcmil'].map(rangoCalibre);
    expect([...orden].sort((a, b) => a - b)).toEqual(orden);
    expect(rangoCalibre('10')).toBe(rangoCalibre('10 AWG'));
    expect(rangoCalibre('250')).toBe(rangoCalibre('250 kcmil'));
    expect(calibreConUnidad('10')).toBe('10 AWG');
    expect(calibreConUnidad('1/0')).toBe('1/0 AWG');
    expect(calibreConUnidad('350')).toBe('350 kcmil');
  });
  it('siguienteNormalizado respeta el valor exacto y sube al inmediato superior', () => {
    expect(siguienteNormalizado(35, D.normalizados)).toBe(35);
    expect(siguienteNormalizado(14 * 1.75, D.normalizados)).toBe(25);
    expect(siguienteNormalizado(7000, D.normalizados)).toBeUndefined();
  });
  it('leerCampo acepta coma o punto', () => {
    expect(leerCampo('12,8')).toBe(12.8);
    expect(leerCampo('12.8 A')).toBe(12.8);
    expect(leerCampo('  ')).toBeUndefined();
    expect(leerCampo('doce')).toBeNull();
  });
  it('límites redondeados hacia el lado seguro (máximo hacia abajo, mínimo hacia arriba)', () => {
    expect(fmtCota(16.875, 'max')).toBe('16,87');
    expect(fmtCota(19.205, 'min')).toBe('19,21');
    expect(fmtCota(1.15 * 14, 'min')).toBe('16,1');
    expect(fmtCota(1.25 * 12.8, 'max')).toBe('16');
    expect(fmtCota(1.15 * 4.6, 'max')).toBe('5,29');
  });
  it('formato con coma decimal', () => {
    expect(fmtI(17.5)).toBe('17,5');
    expect(fmtI(16)).toBe('16');
    expect(fmtExacto(16.875)).toBe('16,875');
  });
  it('consultas directas', () => {
    expect(corrienteTabla(D, 'trifasico', '10', 460)).toBe(14);
    expect(() => corrienteTabla(D, 'monofasico', '10', 460)).toThrow(RangeError);
    expect(elegirConductor(D, 20.0000000001, 'cobre', 60)?.calibre).toBe('14 AWG');
    expect(filaTierra(D, 70)?.amperios).toBe(100);
  });
});

describe('datos y tablas', () => {
  it('lee los valores propios de los fusibles de la nota de 240.6(A)', () => {
    expect(extraerSoloFusibles(FUENTES['cen-240-6-a'])).toEqual([1, 3, 6, 10, 601]);
    expect(extraerSoloFusibles({ ...FUENTES['cen-240-6-a'], notas: [] })).toEqual([]);
  });
  it('sinVerificar refleja el campo verificado de cada tabla', () => {
    expect(D.sinVerificar).toEqual(TABLAS_C05.filter((id) => FUENTES[id].verificado !== true));
  });
  it('falla con claridad si falta una tabla', () => {
    const { ['cen-430-52']: _fuera, ...resto } = FUENTES;
    expect(() => prepararDatos(resto as unknown as TablasFuente)).toThrow(/cen-430-52/);
  });
  it('solo ofrece las tensiones de 115 a 575 V', () => {
    expect(D.flc.trifasico.tensiones).toEqual([115, 200, 208, 230, 460, 575]);
    expect(D.flc.monofasico.tensiones).toEqual([115, 200, 208, 230]);
  });
  it('la página de la calculadora declara TODAS las tablas que usa (retención)', () => {
    const mdx = readFileSync(new URL('../../content/calculadoras/corriente-de-motor-y-protecciones.mdx', import.meta.url), 'utf8');
    const linea = /^tablas:\s*\[([^\]]*)\]/m.exec(mdx)?.[1] ?? '';
    const declaradas = linea.split(',').map((s) => s.trim().replace(/^["']|["']$/g, ''));
    for (const id of TABLAS_C05) expect(declaradas).toContain(id);
  });
});

describe('<Calculadora> C05 (componente)', () => {
  let html = '';
  beforeAll(async () => {
    const { default: Calculadora } = await import('../../components/calc/corriente-de-motor-y-protecciones/Calculadora.astro');
    const c = await AstroContainer.create();
    html = await c.renderToString(Calculadora);
    const destino = process.env['C05_HTML'];
    if (destino) writeFileSync(destino, html);
  });

  it('dibuja el custom element con los datos compactos de las tablas en data-datos', () => {
    expect(html).toContain('<calc-motor-protecciones');
    const m = /data-datos="([^"]*)"/.exec(html);
    expect(m).not.toBeNull();
    const json = (m?.[1] ?? '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
    expect(JSON.parse(json)).toEqual(JSON.parse(JSON.stringify(D)));
    expect(html).toMatch(/<output[^>]*aria-live="polite"/);
    expect(html).not.toContain('transcripcion');
  });

  it('cada control tiene su <label> y el ejemplo viene cargado (10 HP, 460 V)', () => {
    for (const c of ['hp', 'tension', 'tipoMotor', 'fla', 'fs', 'elevacion', 'letra', 'dispositivo']) {
      expect(html).toContain(`for="c05-${c}"`);
      expect(html).toContain(`id="c05-${c}"`);
    }
    expect(html).toMatch(/<option value="10" selected[^>]*>10 HP \(7,46 kW\)<\/option>/);
    expect(html).toMatch(/<option value="460" selected[^>]*>460 V \(red de 480 V\)<\/option>/);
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
