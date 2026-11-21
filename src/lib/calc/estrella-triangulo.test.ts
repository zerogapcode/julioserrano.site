import { describe, expect, it } from 'vitest';
import {
  FACTOR_DEVANADO,
  ajusteF2,
  aptitudMotor,
  calcularET,
  cifras,
  contactoresMinimos,
  corrienteDevanado,
  corrientesArranque,
  etaPorFp,
  fmtA,
  hpAKw,
  kwAHp,
  leerCampo,
  nombreCampo,
  type ResultadoET,
} from './estrella-triangulo.ts';

function ok(r: ReturnType<typeof calcularET>): ResultadoET {
  if (!r.ok) throw new Error(`se esperaba un resultado: ${JSON.stringify(r)}`);
  return r;
}

const sinEtiquetas = (html: string): string => html.replace(/<[^>]+>/g, '');

describe('fórmulas', () => {
  it('ACEPTACIÓN (manifiesto C07): I_n = 28 A da -F2 = 16,2 A en las fases del devanado', () => {
    const F2 = ajusteF2(28, 'devanado');
    expect(F2).toBeCloseTo(16.166, 3);
    expect(Number(F2.toFixed(1))).toBe(16.2);
    expect(fmtA(F2)).toBe('16,2 A');
    // El factor 0,58 del enunciado da el mismo ajuste redondeado a 0,1 A.
    expect(Number((0.58 * 28).toFixed(1))).toBe(16.2);
  });

  it('ACEPTACIÓN: -F2 en la línea se ajusta a I_n', () => {
    expect(ajusteF2(28, 'linea')).toBe(28);
  });

  it('ACEPTACIÓN: -K3 ≥ 0,58·I_n; -K2 ≥ 0,33·I_n; -K1 según derivación de -K3', () => {
    const c = contactoresMinimos(28, 'antes-k1');
    expect(c.K1).toBeCloseTo(28 / Math.sqrt(3), 9);
    expect(c.K3).toBe(c.K1);
    expect(contactoresMinimos(28).K1).toBe(28);
    expect(c.K1 / 28).toBeCloseTo(0.58, 2);
    expect(c.K2).toBeCloseTo(9.333, 3);
    expect(c.K2 / 28).toBeCloseTo(0.33, 2);
  });

  it('ACEPTACIÓN: arranque directo k·I_n frente a estrella k·I_n/3 (k = 6 por defecto)', () => {
    expect(corrientesArranque(28)).toEqual({ directo: 168, estrella: 56 });
    const r = corrientesArranque(40, 7.5);
    expect(r.directo).toBe(300);
    expect(r.estrella).toBe(100);
  });

  it('corriente de devanado = I_n/√3 y rechaza valores no positivos', () => {
    expect(corrienteDevanado(100)).toBeCloseTo(57.735, 3);
    expect(FACTOR_DEVANADO).toBeCloseTo(0.5774, 4);
    expect(() => corrienteDevanado(0)).toThrow(RangeError);
    expect(() => corrientesArranque(10, -1)).toThrow(RangeError);
    expect(() => ajusteF2(-5, 'linea')).toThrow(RangeError);
  });

  it('HP ↔ kW con 745,7 W por HP y η·FP implícito', () => {
    expect(hpAKw(10)).toBeCloseTo(7.457, 6);
    expect(kwAHp(7.457)).toBeCloseTo(10, 6);
    expect(etaPorFp(7.457, 230, 28)).toBeCloseTo(0.6686, 3);
  });
});

describe('aptitud del motor', () => {
  it('6 puntas con tensión en triángulo igual a la red: apto', () => {
    const a = aptitudMotor(6, 240, 230);
    expect(a.estado).toBe('apto');
    expect(a.relacion).toBeCloseTo(1.0435, 3);
  });

  it('motor de 460 V en red de 480 V: dentro de ±10 %', () => {
    expect(aptitudMotor(6, 480, 460).estado).toBe('apto');
    expect(aptitudMotor(12, 480, 460).estado).toBe('apto');
  });

  it('justo en el límite de ±10 %', () => {
    expect(aptitudMotor(6, 440, 400).estado).toBe('apto');
    expect(aptitudMotor(6, 360, 400).estado).toBe('apto');
    expect(aptitudMotor(6, 445, 400).estado).toBe('no-apto');
  });

  it('red √3 veces la tensión en triángulo (230 Δ / 400 Y en red de 400 V): no apto', () => {
    const a = aptitudMotor(6, 400, 230);
    expect(a.estado).toBe('no-apto');
    expect(a.motivos.join(' ')).toMatch(/√3/);
    expect(a.motivos.join(' ')).toMatch(/estrella/);
  });

  it('red por debajo de la tensión en triángulo: no apto', () => {
    const a = aptitudMotor(6, 240, 460);
    expect(a.estado).toBe('no-apto');
    expect(a.motivos.join(' ')).toMatch(/por debajo/);
  });

  it('9 puntas: nunca apto, aunque la tensión coincida', () => {
    expect(aptitudMotor(9, 480, 460).estado).toBe('no-apto');
    expect(aptitudMotor(9).estado).toBe('no-apto');
  });

  it('sin tensiones: sin datos', () => {
    expect(aptitudMotor(6).estado).toBe('sin-datos');
    expect(aptitudMotor(12, 480).motivos[0]).toMatch(/placa en triángulo/);
    expect(aptitudMotor(6, undefined, 460).motivos[0]).toMatch(/tensión de la red/);
  });

  it('12 puntas: recuerda elegir la conexión serie o paralelo', () => {
    expect(aptitudMotor(12, 480, 460).motivos.join(' ')).toMatch(/serie/);
  });
});

describe('calcularET', () => {
  it('ACEPTACIÓN: ejemplo de la página (10 HP, 240 V, 28 A, placa 230 V Δ, k = 6, -F2 en el devanado)', () => {
    const r = ok(calcularET({ In: 28, V: 240, P: 10, unidadP: 'HP', k: 6, puntas: 6, Udelta: 230, posicionF2: 'devanado' }));
    expect(Number(r.F2.toFixed(1))).toBe(16.2);
    expect(r.Idev).toBeCloseTo(16.17, 2);
    expect(r.derivacionK3).toBe('salida-k1');
    expect(r.contactores.K1).toBe(28);
    expect(Number(r.contactores.K3.toFixed(1))).toBe(16.2);
    expect(Number(ok(calcularET({ In: 28, derivacionK3: 'antes-k1' })).contactores.K1.toFixed(1))).toBe(16.2);
    expect(Number(r.contactores.K2.toFixed(1))).toBe(9.3);
    expect(r.arranque.directo).toBe(168);
    expect(r.arranque.estrella).toBe(56);
    expect(r.arranque.multiplosEstrella).toBe(2);
    expect(r.aptitud.estado).toBe('apto');
    expect(r.potencia?.kW).toBeCloseTo(7.457, 3);
    expect(r.potencia?.etaFp).toBeCloseTo(0.6407, 3);
    expect(r.avisos).toEqual([]);
    const texto = r.pasos.map((p) => sinEtiquetas(p.html)).join('\n');
    expect(texto).toContain('16,2 A');
    expect(texto).toContain('9,3 A');
    expect(texto).toContain('56 A');
    expect(texto).toContain('168 A');
  });

  it('valores por defecto: k = 6, -F2 en el devanado, 6 puntas', () => {
    const r = ok(calcularET({ In: 28 }));
    expect(r.k).toBe(6);
    expect(r.posicionF2).toBe('devanado');
    expect(r.puntas).toBe(6);
    expect(r.aptitud.estado).toBe('sin-datos');
    expect(r.potencia).toBeUndefined();
    expect(r.par).toBeUndefined();
  });

  it('-F2 en la línea: ajuste = I_n y los contactores no cambian', () => {
    const r = ok(calcularET({ In: 28, posicionF2: 'linea' }));
    expect(r.F2).toBe(28);
    expect(Number(r.contactores.K3.toFixed(1))).toBe(16.2);
    expect(r.pasos.some((p) => p.titulo.includes('en la línea'))).toBe(true);
  });

  it('par de arranque: un tercio del directo, con aviso si queda por debajo del nominal', () => {
    const r = ok(calcularET({ In: 28, par: 2.4 }));
    expect(r.par?.estrella).toBeCloseTo(0.8, 9);
    expect(r.avisos.some((a) => /par nominal/.test(a))).toBe(true);
    const r2 = ok(calcularET({ In: 28, par: 3.3 }));
    expect(r2.par?.estrella).toBeCloseTo(1.1, 9);
    expect(r2.avisos.some((a) => /par nominal/.test(a))).toBe(false);
  });

  it('potencia en kW o HP y avisos de coherencia de la placa', () => {
    const kw = ok(calcularET({ In: 14, V: 460, P: 7.457, unidadP: 'kW' }));
    expect(kw.potencia?.HP).toBeCloseTo(10, 6);
    expect(kw.avisos).toEqual([]);
    // Corriente de 460 V usada en una red de 230 V: η·FP sale cerca de 1,34.
    const baja = ok(calcularET({ In: 14, V: 230, P: 10, unidadP: 'HP' }));
    expect(baja.potencia?.etaFp).toBeGreaterThan(0.95);
    expect(baja.avisos.join(' ')).toMatch(/parece baja/);
    // Corriente de 230 V en una red de 460 V.
    const alta = ok(calcularET({ In: 28, V: 460, P: 10 }));
    expect(alta.potencia?.etaFp).toBeLessThan(0.45);
    expect(alta.avisos.join(' ')).toMatch(/parece alta/);
  });

  it('motor no apto: el aviso va primero', () => {
    const r = ok(calcularET({ In: 28, V: 400, Udelta: 230, puntas: 6 }));
    expect(r.aptitud.estado).toBe('no-apto');
    expect(r.avisos[0]).toMatch(/no sirve/);
    const r9 = ok(calcularET({ In: 28, V: 480, Udelta: 460, puntas: 9 }));
    expect(r9.aptitud.estado).toBe('no-apto');
  });

  it('multiplicador poco usual: aviso', () => {
    expect(ok(calcularET({ In: 28, k: 2 })).avisos.join(' ')).toMatch(/poco usual/);
    expect(ok(calcularET({ In: 28, k: 7 })).avisos).toEqual([]);
  });

  it('falta I_n o hay valores fuera de rango', () => {
    const f = calcularET({ V: 480 });
    expect(f.ok).toBe(false);
    if (!f.ok) expect(f.faltan).toEqual(['In']);
    const g = calcularET({ In: -3, k: 1, par: 0, V: 0 });
    expect(g.ok).toBe(false);
    if (!g.ok) {
      expect(Object.keys(g.errores).sort()).toEqual(['In', 'V', 'k', 'par']);
      expect(g.faltan).toEqual([]);
    }
  });
});

describe('lectura y formato', () => {
  it('acepta coma o punto; vacío = undefined; texto = null', () => {
    expect(leerCampo('16,2')).toBe(16.2);
    expect(leerCampo('16.2')).toBe(16.2);
    expect(leerCampo(' 28 A ')).toBe(28);
    expect(leerCampo('')).toBeUndefined();
    expect(leerCampo('   ')).toBeUndefined();
    expect(leerCampo('abc')).toBeNull();
  });

  it('resultados con coma decimal', () => {
    expect(fmtA(9.3333)).toBe('9,3 A');
    expect(cifras(16.1658)).toBe('16,17');
    expect(cifras(168)).toBe('168');
    expect(cifras(7.4570001)).toBe('7,457');
    expect(cifras(0)).toBe('0');
  });

  it('nombres de campo para los mensajes', () => {
    expect(nombreCampo('In')).toBe('la corriente de placa');
    expect(nombreCampo('Udelta')).toBe('la tensión de placa en triángulo');
  });
});
