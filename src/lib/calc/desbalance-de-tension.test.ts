import { writeFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { HtmlValidate } from 'html-validate';
import tabla from '../../data/tablas/nema-mg1-desbalance.json' with { type: 'json' };
import {
  CAMPOS,
  analizarTrio,
  calcularDesbalance,
  cifras,
  curvaDesdeTabla,
  escalaGrafica,
  factorReduccion,
  fijo,
  fmtPct,
  leerCampo,
  limiteCurva,
  limiteSinReduccion,
  nombreCampo,
  potenciaAdmisible,
  redondear,
  xGrafica,
  yGrafica,
  GRAFICA,
  type CurvaReduccion,
  type Entrada,
  type Fallo,
  type Resultado,
} from './desbalance-de-tension.ts';

const curva = curvaDesdeTabla(tabla);
/** Factor de una fila de la tabla, leído del JSON (nunca escrito de memoria en la prueba). */
const filaTabla = (pct: number): number => {
  const f = tabla.filas.find((x) => x.desbalance_pct === pct);
  if (!f) throw new Error(`la tabla no tiene la fila ${pct}`);
  return f.factor;
};

function ok(r: Resultado | Fallo): Resultado {
  if (!r.ok) throw new Error(`se esperaba un resultado: ${JSON.stringify(r)}`);
  return r;
}
function fallo(r: Resultado | Fallo): Fallo {
  if (r.ok) throw new Error('se esperaba un fallo');
  return r;
}
const V = (V1: number, V2: number, V3: number, extra: Entrada = {}): Entrada => ({ V1, V2, V3, ...extra });
const I = (I1: number, I2: number, I3: number, extra: Entrada = {}): Entrada => ({ I1, I2, I3, ...extra });
const sinEtiquetas = (html: string): string => html.replace(/<[^>]+>/g, '');

describe('curva de NEMA MG 1 (tabla nema-mg1-desbalance)', () => {
  it('se reduce a puntos ordenados y conserva verificado y la fuente', () => {
    expect(curva.puntos).toHaveLength(tabla.filas.length);
    expect(curva.puntos.map((p) => p.pct)).toEqual([...tabla.filas.map((f) => f.desbalance_pct)].sort((a, b) => a - b));
    expect(curva.verificado).toBe(tabla.verificado);
    expect(curva.fuente).toBe(`${tabla.norma}, ${tabla.seccion}`);
  });

  it('límites tomados de la propia curva: sin reducción hasta 1 % y final en 5 %', () => {
    expect(limiteSinReduccion(curva)).toBe(1);
    expect(limiteCurva(curva)).toBe(5);
  });

  it('rechaza tablas mal formadas', () => {
    expect(() => curvaDesdeTabla({ filas: [{ desbalance_pct: 0, factor: 1 }] })).toThrow();
    expect(() => curvaDesdeTabla({ filas: [{ desbalance_pct: 0, factor: 1 }, { desbalance_pct: 1, factor: 'x' }] })).toThrow();
    expect(() => curvaDesdeTabla({ filas: [{ desbalance_pct: 1, factor: 1 }, { desbalance_pct: 1, factor: 0.9 }] })).toThrow();
  });

  it('en cada fila de la tabla, el factor es exactamente el de la fila', () => {
    for (const f of tabla.filas) {
      const r = factorReduccion(f.desbalance_pct, curva);
      expect(r.exacto).toBe(true);
      expect(r.factor).toBe(f.factor);
      expect(r.revision).toBe(!tabla.verificado);
    }
  });

  it('zonas: hasta 1 % sin reducción; de 1 % a 5 % reducir; más de 5 % fuera de la curva', () => {
    expect(factorReduccion(0, curva).zona).toBe('sin-reduccion');
    expect(factorReduccion(0.7, curva).zona).toBe('sin-reduccion');
    expect(factorReduccion(1, curva).zona).toBe('sin-reduccion');
    expect(factorReduccion(1.04, curva).zona).toBe('sin-reduccion'); // se redondea a 1,0 %
    expect(factorReduccion(1.05, curva).zona).toBe('reducir'); // se redondea a 1,1 %
    expect(factorReduccion(5, curva)).toMatchObject({ zona: 'reducir', factor: filaTabla(5) });
    const fuera = factorReduccion(5.1, curva);
    expect(fuera).toMatchObject({ zona: 'fuera', factor: null, factorExacto: null });
  });

  it('interpola en línea recta entre filas y redondea el factor a 0,01', () => {
    const r17 = factorReduccion(1.7, curva);
    const esperado17 = filaTabla(1.5) + ((1.7 - 1.5) / 0.5) * (filaTabla(2) - filaTabla(1.5));
    expect(r17.exacto).toBe(false);
    expect(r17.inferior?.pct).toBe(1.5);
    expect(r17.superior?.pct).toBe(2);
    expect(r17.factorExacto).toBeCloseTo(esperado17, 9);
    expect(r17.factor).toBe(redondear(esperado17, 2));
    const r32 = factorReduccion(3.2, curva);
    expect(r32.factorExacto).toBeCloseTo(filaTabla(3) + 0.4 * (filaTabla(3.5) - filaTabla(3)), 9);
  });

  it('con los valores transcritos hoy: 1,7 % → 0,97; 3,2 % → 0,87', () => {
    expect(factorReduccion(1.7, curva).factor).toBe(0.97);
    expect(factorReduccion(3.2, curva).factor).toBe(0.87);
  });

  it('busca con el desbalance redondeado a 0,1 % (el que ve la persona)', () => {
    expect(factorReduccion(2.46, curva)).toMatchObject({ pct: 2.5, exacto: true, factor: filaTabla(2.5) });
    expect(() => factorReduccion(-1, curva)).toThrow(RangeError);
    expect(() => factorReduccion(Number.NaN, curva)).toThrow(RangeError);
  });

  it('una curva verificada no lleva la marca de revisión', () => {
    const verificada: CurvaReduccion = { ...curva, verificado: true };
    expect(factorReduccion(2, verificada).revision).toBe(false);
    const r = ok(calcularDesbalance(V(468, 487, 485, { P: 50 }), verificada));
    expect(r.cifras.some((c) => c.revision)).toBe(false);
    expect(r.resumen).not.toContain('revisión');
  });
});

describe('desbalance de un trío (definición de NEMA MG 1)', () => {
  it('ACEPTACIÓN (ejemplo del U.S. DOE): 462, 463 y 455 V → 460 V, 5 V, 1,1 %', () => {
    const a = analizarTrio([462, 463, 455]);
    expect(a.promedio).toBe(460);
    expect(a.desviaciones).toEqual([2, 3, -5]);
    expect(a.desviacionMax).toBe(5);
    expect(a.maximas).toEqual([2]);
    expect(a.pct).toBeCloseTo(1.087, 3);
    expect(a.pctRedondeado).toBe(1.1);
  });

  it('ACEPTACIÓN (EJ-M2-004): 474, 482 y 466 V → 474 V, 8 V, 1,7 %, con dos fases empatadas', () => {
    const a = analizarTrio([474, 482, 466]);
    expect(a.promedio).toBe(474);
    expect(a.desviacionMax).toBe(8);
    expect(a.maximas).toEqual([1, 2]);
    expect(a.pctRedondeado).toBe(1.7);
  });

  it('ACEPTACIÓN (EJ-M2-012): 468, 487 y 485 V → 480 V, 12 V, 2,5 %; 47, 63 y 58 A → 56 A, 9 A, 16,1 %', () => {
    const v = analizarTrio([468, 487, 485]);
    expect([v.promedio, v.desviacionMax, v.pct]).toEqual([480, 12, 2.5]);
    const i = analizarTrio([47, 63, 58]);
    expect([i.promedio, i.desviacionMax]).toEqual([56, 9]);
    expect(i.pctRedondeado).toBe(16.1);
  });

  it('ACEPTACIÓN (EJ-M2-005): 34, 38 y 33 A → 35 A, 3 A, 8,6 %', () => {
    const a = analizarTrio([34, 38, 33]);
    expect(a.promedio).toBe(35);
    expect(a.desviacionMax).toBe(3);
    expect(a.pctRedondeado).toBe(8.6);
  });

  it('tres lecturas iguales: 0 % y sin fase máxima', () => {
    const a = analizarTrio([480, 480, 480]);
    expect(a).toMatchObject({ desviacionMax: 0, maximas: [], pct: 0, pctRedondeado: 0 });
  });

  it('rechaza lecturas negativas o un promedio nulo', () => {
    expect(() => analizarTrio([0, 0, 0])).toThrow(RangeError);
    expect(() => analizarTrio([480, -1, 480])).toThrow(RangeError);
  });
});

describe('calcularDesbalance', () => {
  it('P02: 196, 200 y 204 V, 1 HP → 2,0 %, 0,95 HP (no se redondea a «1 HP»)', () => {
    const r = ok(calcularDesbalance(V(196, 200, 204, { P: 1, unidadP: 'HP' }), curva));
    expect(r.tension?.reduccion.factor).toBe(0.95);
    expect(r.cifras.find((c) => c.titulo === 'Potencia admisible')).toMatchObject({ valor: '0,95\u00A0HP' });
    expect(r.dictamen.texto).toContain('0,95\u00A0HP de sus 1\u00A0HP');
  });

  it('ACEPTACIÓN (ejemplo de la página): 194, 204 y 202 V, 10 HP → 3,0 %, factor de la fila 3 %, 8,8 HP', () => {
    const r = ok(calcularDesbalance(V(194, 204, 202, { P: 10, unidadP: 'HP' }), curva));
    expect(r.tension?.promedio).toBe(200);
    expect(r.tension?.desviacionMax).toBe(6);
    expect(r.tension?.pctRedondeado).toBe(3);
    expect(r.tension?.reduccion).toMatchObject({ zona: 'reducir', exacto: true, factor: filaTabla(3) });
    expect(r.tension?.reduccion.factor).toBe(0.88);
    expect(r.potencia?.admisible).toBeCloseTo(8.8, 9);
    expect(r.potencia?.admisibleKW).toBeCloseTo(6.562, 3);
    expect(r.dictamen.estado).toBe('reducir');
    expect(r.cifras[0]).toMatchObject({ titulo: 'Desbalance de tensión', valor: '3,0\u00A0%', principal: true });
    const adm = r.cifras.find((c) => c.titulo === 'Potencia admisible');
    expect(adm).toMatchObject({ valor: '8,8\u00A0HP', revision: true });
    expect(adm?.detalle).toContain('6,6\u00A0kW');
    expect(r.resumen).toContain('3,0\u00A0%');
    expect(r.resumen).toContain('8,8\u00A0HP de sus 10\u00A0HP');
    expect(r.resumen).toContain('en revisión técnica');
  });

  it('ACEPTACIÓN (EJ-M2-012): 2,5 % y 50 HP dan 46 HP (34,3 kW); con corrientes, unas 6,4 veces', () => {
    const r = ok(calcularDesbalance({ ...V(468, 487, 485, { P: 50 }), ...I(47, 63, 58) }, curva));
    expect(r.tension?.reduccion.factor).toBe(filaTabla(2.5));
    expect(r.tension?.reduccion.factor).toBe(0.92);
    expect(r.potencia?.admisible).toBeCloseTo(46, 9);
    expect(Number(r.potencia?.admisibleKW.toFixed(1))).toBe(34.3);
    expect(r.corriente?.pctRedondeado).toBe(16.1);
    expect(r.relacion).toBeCloseTo(16.0714 / 2.5, 3);
    expect(r.cifras.find((c) => c.titulo === 'Corriente frente a tensión')?.valor).toBe('6,4 veces');
    expect(r.barras.map((b) => b.titulo)).toEqual(['Tensiones entre fases', 'Corrientes de línea']);
  });

  it('potencia en kW: la otra unidad se da en HP', () => {
    const r = ok(calcularDesbalance(V(194, 204, 202, { P: 7.5, unidadP: 'kW' }), curva));
    expect(r.potencia?.admisible).toBeCloseTo(6.6, 9);
    expect(r.potencia?.admisibleHP).toBeCloseTo(6.6 / 0.7457, 6);
    expect(r.cifras.find((c) => c.titulo === 'Potencia admisible')?.valor).toBe('6,6\u00A0kW');
  });

  it('ACEPTACIÓN (DOE): 1,1 % pasa de 1 % pero el factor redondeado sigue en 1,00', () => {
    const r = ok(calcularDesbalance(V(462, 463, 455), curva));
    expect(r.tension?.reduccion.zona).toBe('reducir');
    expect(r.tension?.reduccion.factor).toBe(1);
    expect(r.dictamen.titulo).toBe('Busca la causa');
  });

  it('hasta 1 %: sin reducción y la potencia admisible es la de placa', () => {
    const r = ok(calcularDesbalance(V(478, 482, 480, { P: 25 }), curva));
    expect(r.tension?.pctRedondeado).toBe(0.4);
    expect(r.dictamen.estado).toBe('normal');
    expect(r.potencia?.admisible).toBe(25);
  });

  it('más de 5 %: no operar y sin potencia admisible', () => {
    const r = ok(calcularDesbalance(V(450, 480, 510, { P: 20 }), curva));
    expect(r.tension?.pctRedondeado).toBe(6.3);
    expect(r.tension?.reduccion.zona).toBe('fuera');
    expect(r.potencia).toBeUndefined();
    expect(r.dictamen.estado).toBe('no-operar');
    expect(r.cifras.find((c) => c.titulo === 'Potencia admisible')?.valor).toBe('No operar');
  });

  it('solo corrientes: desbalance de corriente sin reducción de potencia', () => {
    const r = ok(calcularDesbalance(I(34, 38, 33, { P: 30 }), curva));
    expect(r.tension).toBeUndefined();
    expect(r.corriente?.pctRedondeado).toBe(8.6);
    expect(r.cifras[0]).toMatchObject({ titulo: 'Desbalance de corriente', valor: '8,6\u00A0%', principal: true });
    expect(r.dictamen.estado).toBe('informativo');
    expect(r.avisos.join(' ')).toContain('tres tensiones');
  });

  it('una fase sin corriente es una pérdida de fase', () => {
    const r = ok(calcularDesbalance(I(30, 31, 0), curva));
    expect(r.corriente?.sinCorriente).toEqual([2]);
    expect(r.dictamen).toMatchObject({ estado: 'no-operar', titulo: 'Pérdida de fase' });
    expect(r.resumen).toMatch(/^Atención: pérdida de fase en L3/);
  });

  it('una tensión entre fase y neutro mezclada con las de línea genera un aviso', () => {
    const r = ok(calcularDesbalance(V(480, 480, 277), curva));
    expect(r.avisos.join(' ')).toContain('entre fase y neutro');
  });

  it('un trío completo se calcula aunque el otro esté a medias', () => {
    const r = ok(calcularDesbalance({ ...V(468, 487, 485), I1: 47 }, curva));
    expect(r.tension?.pctRedondeado).toBe(2.5);
    expect(r.corriente).toBeUndefined();
    expect(r.faltan).toEqual(['I2', 'I3']);
    expect(r.resumen).toContain('falta la corriente de L2 y la corriente de L3');
  });

  it('sin ningún trío completo: faltan campos; vacío pide las tensiones', () => {
    expect(fallo(calcularDesbalance({}, curva))).toMatchObject({ vacio: true, faltan: ['V1', 'V2', 'V3'] });
    expect(fallo(calcularDesbalance({ V1: 480, V3: 470 }, curva))).toMatchObject({ vacio: false, faltan: ['V2'] });
  });

  it('valores fuera de rango dan error en su campo', () => {
    expect(fallo(calcularDesbalance(V(0, 480, 480), curva)).errores.V1).toBeDefined();
    expect(fallo(calcularDesbalance(I(-2, 30, 30), curva)).errores.I1).toBeDefined();
    expect(fallo(calcularDesbalance(I(0, 0, 0), curva)).errores.I1).toContain('cero');
    expect(fallo(calcularDesbalance(V(480, 480, 480, { P: 0 }), curva)).errores.P).toBeDefined();
    expect(fallo(calcularDesbalance(V(Number.NaN, 480, 480), curva)).errores.V1).toBeDefined();
  });

  it('barras: desviación relativa con signo, la máxima marcada', () => {
    const r = ok(calcularDesbalance(V(194, 204, 202), curva));
    const filas = r.barras[0]!.filas;
    expect(filas.map((f) => f.relativa)).toEqual([-1, 4 / 6, 2 / 6]);
    expect(filas.map((f) => f.maxima)).toEqual([true, false, false]);
    expect(filas.map((f) => f.desviacion)).toEqual(['\u22126\u00A0V', '+4\u00A0V', '+2\u00A0V']);
    expect(filas[0]?.etiqueta).toBe('L1-L2');
  });

  it('pasos: HTML limitado, coma decimal y la marca de revisión en los pasos de la tabla', () => {
    const r = ok(calcularDesbalance({ ...V(468, 487, 485, { P: 50 }), ...I(47, 63, 58) }, curva));
    const etiquetas = r.pasos.flatMap((p) => `${p.html}${p.nota ?? ''}`.match(/<\/?([a-z]+)/g) ?? []);
    for (const t of etiquetas) expect(['<i', '</i', '<sub', '</sub', '<strong', '</strong', '<span', '</span']).toContain(t);
    const texto = r.pasos.map((p) => sinEtiquetas(`${p.titulo} ${p.html} ${p.nota ?? ''}`)).join(' ');
    expect(texto).toContain('(468 + 487 + 485) / 3 = 1440\u00A0V / 3 = 480\u00A0V');
    expect(texto).toContain('100 · 12\u00A0V / 480\u00A0V = 2,5\u00A0%');
    expect(texto).not.toContain('≈ 2,5');
    expect(texto).toContain('100 · 9\u00A0A / 56\u00A0A = 16,07\u00A0% ≈ 16,1\u00A0%');
    expect(texto).toContain('0,92 · 50\u00A0HP = 46\u00A0HP');
    expect(r.pasos.filter((p) => p.revision).map((p) => p.titulo)).toEqual(['Factor de reducción (curva de NEMA MG 1)', 'Potencia admisible']);
  });

  it('paso interpolado: muestra las dos filas y la fórmula', () => {
    const r = ok(calcularDesbalance(V(474, 482, 466), curva));
    const paso = r.pasos.find((p) => p.titulo.includes('interpolado'));
    expect(paso).toBeDefined();
    expect(sinEtiquetas(paso!.html)).toContain('1,7\u00A0% está entre 1,5\u00A0% (0,98) y 2\u00A0% (0,95)');
    expect(sinEtiquetas(paso!.html)).toContain('= 0,968 ≈ 0,97');
  });

  it('ningún texto visible lleva punto decimal', () => {
    const casos: Entrada[] = [
      { ...V(468, 487, 485, { P: 50 }), ...I(47, 63, 58) },
      V(462.4, 463.1, 455.9, { P: 7.5, unidadP: 'kW' }),
      I(27.2, 31.9, 29.4),
      V(450, 480, 510, { P: 20 }),
    ];
    for (const e of casos) {
      const r = ok(calcularDesbalance(e, curva));
      const textos = [
        r.resumen,
        r.dictamen.texto,
        ...r.avisos,
        ...r.cifras.flatMap((c) => [c.valor, c.detalle]),
        ...r.barras.flatMap((b) => b.filas.flatMap((f) => [f.valor, f.desviacion])),
        ...r.pasos.map((p) => sinEtiquetas(`${p.html} ${p.nota ?? ''}`)),
      ];
      for (const t of textos) expect(t).not.toMatch(/\d\.\d/);
    }
  });
});

describe('lectura, formato y gráfica', () => {
  it('leerCampo acepta coma o punto y distingue vacío de inválido', () => {
    expect(leerCampo('462,5')).toBe(462.5);
    expect(leerCampo('462.5')).toBe(462.5);
    expect(leerCampo(' 480 V ')).toBe(480);
    expect(leerCampo('')).toBeUndefined();
    expect(leerCampo('abc')).toBeNull();
  });

  it('formato con coma decimal', () => {
    expect(fmtPct(1.0869)).toBe('1,1\u00A0%');
    expect(fmtPct(3)).toBe('3,0\u00A0%');
    expect(fijo(0.965, 2)).toBe('0,97');
    expect(cifras(1.08696)).toBe('1,087');
    expect(cifras(460)).toBe('460');
    expect(redondear(1.05, 1)).toBe(1.1);
  });

  it('nombres de campo para los mensajes', () => {
    for (const c of CAMPOS) expect(nombreCampo(c).length).toBeGreaterThan(3);
    expect(nombreCampo('V3')).toBe('la tensión L3-L1');
  });

  it('potenciaAdmisible rechaza potencias no positivas', () => {
    expect(() => potenciaAdmisible(0, 'HP', 0.9)).toThrow(RangeError);
  });

  it('escala de la gráfica a partir de la curva: x de 0 a 6 %, y de 0,75 a 1', () => {
    const e = escalaGrafica(curva);
    expect(e).toEqual({ pctMax: 6, fMin: 0.75, fMax: 1 });
    expect(xGrafica(0, e)).toBe(GRAFICA.x0);
    expect(xGrafica(6, e)).toBe(GRAFICA.x1);
    expect(xGrafica(9, e)).toBe(GRAFICA.x1);
    expect(yGrafica(1, e)).toBe(GRAFICA.yArriba);
    expect(yGrafica(0.75, e)).toBe(GRAFICA.yAbajo);
  });
});

describe('<Calculadora> C14 (componente)', () => {
  let html = '';
  beforeAll(async () => {
    const { default: Calculadora } = await import('../../components/calc/desbalance-de-tension/Calculadora.astro');
    const c = await AstroContainer.create();
    html = await c.renderToString(Calculadora);
    const destino = process.env['C14_HTML'];
    if (destino) writeFileSync(destino, html);
  });

  it('dibuja el custom element con la curva de la tabla en data-curva', () => {
    expect(html).toContain('<calc-desbalance-tension');
    const m = /data-curva="([^"]*)"/.exec(html);
    expect(m).not.toBeNull();
    const json = (m?.[1] ?? '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
    expect(JSON.parse(json)).toEqual(JSON.parse(JSON.stringify(curva)));
    expect(html).toMatch(/<output[^>]*aria-live="polite"/);
  });

  it('cada campo de texto tiene su <label>', () => {
    for (const c of CAMPOS) {
      expect(html).toContain(`for="c14-${c}"`);
      expect(html).toContain(`id="c14-${c}"`);
    }
  });

  it('la gráfica sale de la curva y lleva la insignia mientras la tabla no esté verificada', () => {
    const e = escalaGrafica(curva);
    const pts = curva.puntos.map((p) => `${xGrafica(p.pct, e).toFixed(1)},${yGrafica(p.factor, e).toFixed(1)}`).join(' ');
    expect(html).toContain(`points="${pts}"`);
    expect(html).toMatch(/<svg[^>]*role="img"/);
    expect(html.includes('En revisión técnica')).toBe(!curva.verificado);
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
