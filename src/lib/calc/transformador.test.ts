import { readFileSync, writeFileSync } from 'node:fs';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { HtmlValidate } from 'html-validate';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  RAIZ3,
  calcularProteccion,
  calcularTransformador,
  cifras,
  corrienteCortocircuito,
  corrienteNominal,
  datosProteccionPublicables,
  devanadosTrifasicos,
  elegirRegla,
  fmtI,
  fmtPotencia,
  fmtRelacion,
  fmtV,
  leerCampo,
  leerTension,
  parsearCondicion,
  prepararProteccion,
  relacionTransformacion,
  resumenTransformador,
  siguienteNormalizado,
  type DatosProteccion,
  type EntradaTransformador,
  type ResultadoTransformador,
  type TablaFuente,
} from './transformador.ts';

/* Las tablas se leen de src/data/tablas (nunca valores de memoria). */
const leerTabla = (id: string): TablaFuente =>
  JSON.parse(readFileSync(new URL(`../../data/tablas/${id}.json`, import.meta.url), 'utf8')) as TablaFuente;
const T4503B = leerTabla('cen-450-3-b');
const T2406A = leerTabla('cen-240-6-a');
/** Datos de protección SIN mirar `verificado` (para probar la lógica). */
const P: DatosProteccion = prepararProteccion(T4503B, T2406A);
const P_SIN_NORMALIZADOS: DatosProteccion = prepararProteccion(T4503B, null);

/** Celda numérica de la Tabla 450.3(B), por la columna «caso». */
function pct(caso: string, col: 'pct_primario' | 'pct_secundario'): number {
  const v = T4503B.filas.find((f) => f['caso'] === caso)?.[col];
  if (typeof v !== 'number') throw new Error(`celda no numérica: ${caso} ${col}`);
  return v;
}
const NORMALIZADOS = T2406A.filas.map((f) => f['amperios']).filter((n): n is number => typeof n === 'number');

function ok(r: ReturnType<typeof calcularTransformador>): ResultadoTransformador {
  if (!r.ok) throw new Error(`se esperaba un resultado: ${JSON.stringify(r)}`);
  return r;
}
const sinEtiquetas = (html: string): string => html.replace(/<[^>]+>/g, '');
const poste: EntradaTransformador = { sistema: 'monofasico', S: 25, V1: 13800, V2: 240 };

describe('ACEPTACIÓN (manifiesto C08): 25 kVA, 13 800/240 V', () => {
  const r = ok(calcularTransformador(poste));

  it('I1 = 1,81 A', () => {
    expect(r.I1).toBeCloseTo(25000 / 13800, 9);
    expect(fmtI(r.I1)).toBe('1,81');
  });

  it('I2 = 104,2 A', () => {
    expect(r.I2).toBeCloseTo(25000 / 240, 9);
    expect(fmtI(r.I2)).toBe('104,2');
  });

  it('a = 57,5 y reductor', () => {
    expect(r.a).toBe(57.5);
    expect(fmtRelacion(r.a)).toBe('57,5');
    expect(r.tipo).toBe('reductor');
  });

  it('I2/I1 = a', () => {
    expect(r.I2 / r.I1).toBeCloseTo(r.a, 9);
  });

  it('sin %Z no hay cortocircuito; sin datos de protección no se calcula la protección', () => {
    expect(r.cortocircuito).toBeUndefined();
    expect(r.proteccion.estado).toBe('sin-datos');
    expect(r.avisos).toEqual([]);
  });

  it('«Cómo se calculó» muestra los valores con coma decimal', () => {
    const t = r.pasos.map((p) => sinEtiquetas(p.html)).join(' | ');
    expect(t).toContain('a = V1 / V2 = 13 800 V / 240 V = 57,5');
    expect(t).toContain('I1 = S / V1 = 25 000 VA / 13 800 V = 1,81 A');
    expect(t).toContain('= 104,2 A');
  });

  it('resumen para el aria-live', () => {
    expect(resumenTransformador(r)).toBe('Relación 57,5. Corriente nominal: 1,81 A en el primario y 104,2 A en el secundario.');
  });
});

describe('cortocircuito: I_cc ≈ I2 / (%Z/100)', () => {
  it('ejemplo de la página: %Z 2,5 → 4167 A', () => {
    const r = ok(calcularTransformador({ ...poste, Z: 2.5 }));
    expect(r.cortocircuito?.I2).toBeCloseTo(25000 / 240 / 0.025, 6);
    expect(fmtI(r.cortocircuito?.I2 ?? 0)).toBe('4167');
    expect(r.cortocircuito?.I1).toBeCloseTo(25000 / 13800 / 0.025, 6);
    expect(r.cortocircuito?.S).toBeCloseTo(1000, 9);
    expect(fmtPotencia(r.cortocircuito?.S ?? 0)).toBe('1000 kVA');
    expect(resumenTransformador(r)).toContain('Cortocircuito en bornes del secundario: hasta 4167 A.');
  });

  it('función suelta', () => {
    expect(corrienteCortocircuito(100, 5)).toBeCloseTo(2000, 9);
  });

  it('avisa si la %Z parece escrita como fracción o es muy alta', () => {
    expect(ok(calcularTransformador({ ...poste, Z: 0.025 })).avisos.join(' ')).toContain('escribe 2,5 y no 0,025');
    expect(ok(calcularTransformador({ ...poste, Z: 40 })).avisos.join(' ')).toContain('revisa la placa');
  });
});

describe('trifásico', () => {
  const e: EntradaTransformador = { sistema: 'trifasico', S: 45, V1: 480, V2: 208, conexion: 'dy', Z: 3 };
  const r = ok(calcularTransformador(e));

  it('corrientes de línea con √3', () => {
    expect(r.I1).toBeCloseTo(45000 / (RAIZ3 * 480), 9);
    expect(r.I2).toBeCloseTo(45000 / (RAIZ3 * 208), 9);
    expect(fmtI(r.I1)).toBe('54,1');
    expect(fmtI(r.I2)).toBe('124,9');
  });

  it('Δ–Y: N1/N2 = V1 / (V2/√3); corriente de devanado Δ = I1/√3', () => {
    const d = r.devanados;
    expect(d?.primario).toMatchObject({ tipo: 'triangulo', V: 480 });
    expect(d?.primario.I).toBeCloseTo(r.I1 / RAIZ3, 9);
    expect(d?.secundario.V).toBeCloseTo(208 / RAIZ3, 9);
    expect(d?.secundario.I).toBeCloseTo(r.I2, 9);
    expect(d?.espiras).toBeCloseTo((480 * RAIZ3) / 208, 9);
    expect(d?.desfase30).toBe(true);
    expect(fmtRelacion(r.a)).toBe('2,308');
  });

  it('Y–Y y Δ–Δ: espiras = a, sin desfase; Y–Δ: espiras = a/√3', () => {
    for (const c of ['yy', 'dd'] as const) {
      const d = devanadosTrifasicos(c, 480, 208, 1, 1);
      expect(d.espiras).toBeCloseTo(480 / 208, 9);
      expect(d.desfase30).toBe(false);
    }
    expect(devanadosTrifasicos('yd', 13800, 480, 1, 1).espiras).toBeCloseTo(13800 / RAIZ3 / 480, 9);
  });

  it('conexión por defecto: Δ–Y', () => {
    expect(ok(calcularTransformador({ ...e, conexion: undefined })).devanados?.conexion).toBe('dy');
  });

  it('el monofásico no tiene devanados trifásicos', () => {
    expect(ok(calcularTransformador(poste)).devanados).toBeUndefined();
  });
});

describe('elevador y aislamiento', () => {
  it('480 → 4160 V es elevador (a menor que 1)', () => {
    const r = ok(calcularTransformador({ sistema: 'trifasico', S: 500, V1: 480, V2: 4160 }));
    expect(r.tipo).toBe('elevador');
    expect(r.a).toBeCloseTo(480 / 4160, 12);
  });
  it('480 → 480 V es de aislamiento', () => {
    expect(ok(calcularTransformador({ sistema: 'trifasico', S: 30, V1: 480, V2: 480 })).tipo).toBe('aislamiento');
  });
});

describe('errores para la persona', () => {
  it('faltan datos obligatorios', () => {
    const r = calcularTransformador({ sistema: 'monofasico' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.faltan).toEqual(['S', 'V1', 'V2']);
  });
  it('valores no positivos y %Z fuera de rango', () => {
    const r = calcularTransformador({ sistema: 'monofasico', S: 0, V1: -480, V2: 120, Z: 120 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errores).sort()).toEqual(['S', 'V1', 'Z']);
  });
  it('avisa si una tensión parece escrita en kV', () => {
    expect(ok(calcularTransformador({ ...poste, V1: 13.8 })).avisos.join(' ')).toContain('13,8 kV');
  });
});

describe('lectura de campos', () => {
  it('tensiones: V, kV, punto de miles, 208Y/120 y 120/240', () => {
    expect(leerTension('')).toBeUndefined();
    expect(leerTension('13800')).toBe(13800);
    expect(leerTension('13 800')).toBe(13800);
    expect(leerTension('13.800')).toBe(13800);
    expect(leerTension('34.500 V')).toBe(34500);
    expect(leerTension('13,8 kV')).toBeCloseTo(13800, 9);
    expect(leerTension('13.8kV')).toBeCloseTo(13800, 9);
    expect(leerTension('0,48 kV')).toBeCloseTo(480, 9);
    expect(leerTension('480 V')).toBe(480);
    expect(leerTension('208Y/120')).toBe(208);
    expect(leerTension('480Y/277 V')).toBe(480);
    expect(leerTension('120/240')).toBe(240);
    expect(leerTension('0.480')).toBeCloseTo(0.48, 12);
    expect(leerTension('12,5')).toBe(12.5);
    expect(leerTension('alto')).toBeNull();
    expect(leerTension('120/abc')).toBeNull();
  });
  it('otros campos: coma o punto, unidad al final', () => {
    expect(leerCampo('2,5 %')).toBe(2.5);
    expect(leerCampo('25 kVA')).toBe(25);
    expect(leerCampo('  ')).toBeUndefined();
    expect(leerCampo('x')).toBeNull();
  });
});

describe('formato', () => {
  it('coma decimal, miles con espacio fino y redondeo de corrientes', () => {
    expect(fmtV(13800)).toBe('13 800');
    expect(fmtV(208 / RAIZ3)).toBe('120,1');
    expect(fmtI(0.5208)).toBe('0,521');
    expect(fmtI(2.6042)).toBe('2,60');
    expect(fmtI(2)).toBe('2,00');
    expect(fmtI(54.126)).toBe('54,1');
    expect(fmtI(4166.67)).toBe('4167');
    expect(cifras(57.5)).toBe('57,5');
    expect(fmtPotencia(25000)).toBe('25 MVA');
  });
  it('fórmulas sueltas', () => {
    expect(relacionTransformacion(480, 120)).toBe(4);
    expect(corrienteNominal('monofasico', 25, 240)).toBeCloseTo(104.1667, 4);
    expect(corrienteNominal('trifasico', 45, 480)).toBeCloseTo(54.13, 2);
  });
});

/* ------------------------------------------------------------------ protección (Tabla 450.3(B)) */

describe('Tabla 450.3(B): lectura de la tabla', () => {
  it('condiciones de corriente', () => {
    expect(parsearCondicion('9 A o más')).toEqual({ tipo: 'mayor-igual', umbral: 9 });
    expect(parsearCondicion('Menor de 9 A')).toEqual({ tipo: 'menor', umbral: 9 });
    expect(parsearCondicion('Menor de 2 A')).toEqual({ tipo: 'menor', umbral: 2 });
    expect(parsearCondicion('Cualquier corriente')).toEqual({ tipo: 'cualquiera', umbral: null });
    expect(() => parsearCondicion('Entre 2 y 9 A')).toThrow();
  });

  it('datos compactos sacados del JSON', () => {
    expect(P.limiteV).toBe(600);
    expect(P.soloPrimario.map((r) => r.pct)).toEqual([
      pct('Solo primario, primario de 9 A o más', 'pct_primario'),
      pct('Solo primario, primario menor de 9 A', 'pct_primario'),
      pct('Solo primario, primario menor de 2 A', 'pct_primario'),
    ]);
    expect(P.primarioSecundario.primario).toHaveLength(1);
    expect(P.primarioSecundario.primario[0]?.tipo).toBe('cualquiera');
    expect(P.primarioSecundario.primario[0]?.pct).toBe(pct('Primario y secundario, secundario de 9 A o más', 'pct_primario'));
    expect(P.primarioSecundario.secundario.map((r) => r.pct)).toEqual([
      pct('Primario y secundario, secundario de 9 A o más', 'pct_secundario'),
      pct('Primario y secundario, secundario menor de 9 A', 'pct_secundario'),
    ]);
    expect(P.normalizados).toEqual([...NORMALIZADOS].sort((a, b) => a - b));
    expect(P_SIN_NORMALIZADOS.normalizados).toBeNull();
  });

  it('rige la columna más específica: menor de 2 A antes que menor de 9 A', () => {
    expect(elegirRegla(P.soloPrimario, 1.04).texto).toBe('Menor de 2 A');
    expect(elegirRegla(P.soloPrimario, 2).texto).toBe('Menor de 9 A');
    expect(elegirRegla(P.soloPrimario, 8.99).texto).toBe('Menor de 9 A');
    expect(elegirRegla(P.soloPrimario, 9).texto).toBe('9 A o más');
  });

  it('valor normalizado inmediato superior', () => {
    expect(siguienteNormalizado(67.66, [60, 70, 80])).toBe(70);
    expect(siguienteNormalizado(70, [60, 70, 80])).toBe(70);
    expect(siguienteNormalizado(90, [60, 70, 80])).toBeUndefined();
  });

  it('estructura inesperada → Error (rompe el build en vez de adivinar)', () => {
    expect(() => prepararProteccion({ ...T4503B, titulo: 'Sin tensión' }, null)).toThrow();
    expect(() => prepararProteccion({ ...T4503B, filas: T4503B.filas.filter((f) => /^Solo/.test(String(f['metodo']))) }, null)).toThrow();
  });
});

describe('Tabla 450.3(B): retención', () => {
  it('sin verificar → no hay datos publicables', () => {
    expect(datosProteccionPublicables({ ...T4503B, verificado: false }, { ...T2406A, verificado: true })).toBeNull();
  });
  it('verificada → datos; los normalizados solo si 240.6(A) también está verificada', () => {
    const a = datosProteccionPublicables({ ...T4503B, verificado: true }, { ...T2406A, verificado: false });
    expect(a?.normalizados).toBeNull();
    expect(a?.soloPrimario.length).toBe(3);
    const b = datosProteccionPublicables({ ...T4503B, verificado: true }, { ...T2406A, verificado: true });
    expect(b?.normalizados?.length).toBe(NORMALIZADOS.length);
  });
  it('el JSON actual decide: si cen-450-3-b no está verificada, no se publica', () => {
    const d = datosProteccionPublicables(T4503B, T2406A);
    expect(d === null).toBe(T4503B.verificado !== true);
  });
});

describe('Tabla 450.3(B): cálculo', () => {
  it('45 kVA, 480/208 V: primario de 9 A o más → % de la tabla y normalizado inmediato superior', () => {
    const r = ok(calcularTransformador({ sistema: 'trifasico', S: 45, V1: 480, V2: 208 }, P));
    expect(r.proteccion.estado).toBe('calculada');
    if (r.proteccion.estado !== 'calculada') return;
    const { soloPrimario: sp, primarioSecundario: ps } = r.proteccion.proteccion;
    const k = pct('Solo primario, primario de 9 A o más', 'pct_primario');
    expect(sp.maximo).toBeCloseTo((k / 100) * r.I1, 9);
    expect(sp.siguiente).toBe(true);
    expect(sp.normalizado).toBe(siguienteNormalizado(sp.maximo, NORMALIZADOS));
    expect(sp.normalizado ?? 0).toBeGreaterThanOrEqual(sp.maximo);
    const kp = pct('Primario y secundario, secundario de 9 A o más', 'pct_primario');
    const ks = pct('Primario y secundario, secundario de 9 A o más', 'pct_secundario');
    expect(ps.primario.maximo).toBeCloseTo((kp / 100) * r.I1, 9);
    expect(ps.primario.siguiente).toBe(false);
    expect(ps.primario.normalizado).toBeUndefined();
    expect(ps.secundario.maximo).toBeCloseTo((ks / 100) * r.I2, 9);
    expect(ps.secundario.siguiente).toBe(true);
    expect(r.pasos.map((p) => p.titulo)).toContain('Protección solo en el primario (Tabla 450.3(B))');
    expect(resumenTransformador(r)).toContain(`Protección máxima solo en el primario: ${sp.normalizado} A.`);
    const t = r.pasos.map((p) => sinEtiquetas(p.html)).join(' | ');
    expect(t).toContain('I1 = S / (√3 · V1) = 45 000 VA / (√3 · 480 V) = 54,1 A');
    expect(t).toContain(`normalizado inmediato superior: ${sp.normalizado} A`);
  });

  it('transformador de mando 480/120 V de 500 VA: primario menor de 2 A y secundario menor de 9 A, sin normalizado', () => {
    const r = ok(calcularTransformador({ sistema: 'monofasico', S: 0.5, V1: 480, V2: 120 }, P));
    expect(r.I1).toBeLessThan(2);
    expect(r.I2).toBeLessThan(9);
    if (r.proteccion.estado !== 'calculada') throw new Error('sin protección');
    const { soloPrimario: sp, primarioSecundario: ps } = r.proteccion.proteccion;
    expect(sp.regla.pct).toBe(pct('Solo primario, primario menor de 2 A', 'pct_primario'));
    expect(sp.siguiente).toBe(false);
    expect(sp.normalizado).toBeUndefined();
    expect(ps.secundario.regla.pct).toBe(pct('Primario y secundario, secundario menor de 9 A', 'pct_secundario'));
    expect(ps.secundario.siguiente).toBe(false);
  });

  it('3 kVA, 480/240 V: primario entre 2 y 9 A', () => {
    const r = ok(calcularTransformador({ sistema: 'monofasico', S: 3, V1: 480, V2: 240 }, P));
    if (r.proteccion.estado !== 'calculada') throw new Error('sin protección');
    expect(r.proteccion.proteccion.soloPrimario.regla.pct).toBe(pct('Solo primario, primario menor de 9 A', 'pct_primario'));
  });

  it('sin la lista de 240.6(A) se calcula el máximo pero no el normalizado', () => {
    const r = ok(calcularTransformador({ sistema: 'trifasico', S: 45, V1: 480, V2: 208 }, P_SIN_NORMALIZADOS));
    if (r.proteccion.estado !== 'calculada') throw new Error('sin protección');
    expect(r.proteccion.conNormalizados).toBe(false);
    expect(r.proteccion.proteccion.soloPrimario.normalizado).toBeUndefined();
    expect(r.pasos.some((p) => (p.nota ?? '').includes('cuando se verifique'))).toBe(true);
  });

  it('más de 600 V (13 800/240 V) → fuera del alcance de la tabla', () => {
    const r = ok(calcularTransformador(poste, P));
    expect(r.proteccion).toEqual({ estado: 'fuera-de-alcance', limiteV: 600 });
  });

  it('calcularProteccion directa coincide con calcularTransformador', () => {
    const r = ok(calcularTransformador({ sistema: 'trifasico', S: 75, V1: 480, V2: 208 }, P));
    if (r.proteccion.estado !== 'calculada') throw new Error('sin protección');
    expect(calcularProteccion(r.I1, r.I2, P)).toEqual(r.proteccion.proteccion);
  });
});

/* ------------------------------------------------------------------ componente */

describe('<Calculadora> C08 (componente)', () => {
  let html = '';
  beforeAll(async () => {
    const { default: Calculadora } = await import('../../components/calc/transformador/Calculadora.astro');
    const c = await AstroContainer.create();
    html = await c.renderToString(Calculadora);
    const destino = process.env['C08_HTML'];
    if (destino) writeFileSync(destino, html);
  });

  it('dibuja el custom element con <output aria-live> y el ejemplo cargado', () => {
    expect(html).toContain('<calc-transformador');
    expect(html).toMatch(/<output[^>]*aria-live="polite"/);
    for (const c of ['S', 'V1', 'V2', 'Z', 'conexion']) {
      expect(html).toContain(`for="c08-${c}"`);
      expect(html).toContain(`id="c08-${c}"`);
    }
    expect(html).toMatch(/id="c08-V1"[^>]*value="13800"/);
    expect(html).toContain('Cómo se calculó');
  });

  it('la protección se publica solo si la Tabla 450.3(B) está verificada', () => {
    const m = /data-datos="([^"]*)"/.exec(html);
    const datos = JSON.parse((m?.[1] ?? '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')) as {
      proteccion: DatosProteccion | null;
    };
    if (T4503B.verificado === true) {
      expect(datos.proteccion).not.toBeNull();
      expect(html).toContain('data-prot');
    } else {
      expect(datos.proteccion).toBeNull();
      expect(html).not.toContain('data-prot');
      expect(html).toContain('La parte de protección se publicará tras la revisión técnica de la Tabla 450.3(B).');
    }
    expect(html).not.toContain('transcripcion');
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
