import { describe, expect, it } from 'vitest';
import {
  anguloDesdeFP,
  calcularFP,
  capacitanciaPorFase,
  cifras,
  corrienteLinea,
  datosCapacitor,
  fmtAngulo,
  fmtCorriente,
  fmtFP,
  fmtPorcentaje,
  fmtTan,
  leerCampo,
  leerFP,
  potenciaActiva,
  potenciaBanco,
  potenciaEfectiva,
  tanDesdeFP,
  type ResultadoFP,
} from './triangulo-de-potencias-y-correccion-fp.ts';

function ok(r: ReturnType<typeof calcularFP>): ResultadoFP {
  if (!r.ok) throw new Error(`se esperaba un resultado: ${JSON.stringify(r)}`);
  return r;
}

const sinEtiquetas = (html: string): string => html.replace(/<[^>]+>/g, '');

describe('fórmulas', () => {
  it('ACEPTACIÓN (manifiesto C03): 50 kW, FP 0,70 → 0,95 da Qc = 34,6 kVAR', () => {
    const Qc = potenciaBanco(50, 0.7, 0.95);
    expect(Qc).toBeCloseTo(34.58, 2);
    expect(Number(Qc.toFixed(1))).toBe(34.6);
  });

  it('tan φ y φ a partir del FP', () => {
    expect(tanDesdeFP(0.7)).toBeCloseTo(1.0202, 4);
    expect(tanDesdeFP(0.95)).toBeCloseTo(0.3287, 4);
    expect(tanDesdeFP(1)).toBe(0);
    expect(anguloDesdeFP(0.8)).toBeCloseTo(36.87, 2);
    expect(() => tanDesdeFP(0)).toThrow(RangeError);
    expect(() => tanDesdeFP(1.2)).toThrow(RangeError);
  });

  it('potencia activa desde V, I y FP (monofásica y trifásica)', () => {
    expect(potenciaActiva('trifasico', 480, 40, 0.85)).toBeCloseTo(28.27, 2);
    expect(potenciaActiva('monofasico', 240, 20, 0.8)).toBeCloseTo(3.84, 6);
  });

  it('corriente de línea antes y después', () => {
    expect(corrienteLinea('trifasico', 50, 480, 0.7)).toBeCloseTo(85.92, 2);
    expect(corrienteLinea('trifasico', 50, 480, 0.95)).toBeCloseTo(63.31, 2);
    expect(corrienteLinea('monofasico', 3.84, 240, 0.8)).toBeCloseTo(20, 9);
  });

  it('ACEPTACIÓN: C por fase — triángulo Qc/(3·2πf·V_L²), estrella Qc/(2πf·V_L²)', () => {
    const Qc = 34.576;
    const w = 2 * Math.PI * 60;
    const delta = capacitanciaPorFase('trifasico', 'triangulo', Qc, 480, 60);
    const estrella = capacitanciaPorFase('trifasico', 'estrella', Qc, 480, 60);
    expect(delta).toBeCloseTo(((Qc * 1000) / (3 * w * 480 ** 2)) * 1e6, 9);
    expect(estrella).toBeCloseTo(((Qc * 1000) / (w * 480 ** 2)) * 1e6, 9);
    expect(delta).toBeCloseTo(132.7, 1);
    expect(estrella).toBeCloseTo(398.1, 1);
    expect(estrella / delta).toBeCloseTo(3, 9);
    // monofásico: C = Qc / (2πf·V²)
    expect(capacitanciaPorFase('monofasico', 'triangulo', 1, 240, 60)).toBeCloseTo(((1000 / (w * 240 ** 2)) * 1e6), 9);
  });

  it('datos de cada capacitor: tensión, potencia y corrientes', () => {
    const d = datosCapacitor('trifasico', 'triangulo', 34.576, 480, 60);
    expect(d.Vc).toBe(480);
    expect(d.Qcap).toBeCloseTo(11.525, 3);
    expect(d.Icap).toBeCloseTo(24.01, 2);
    expect(d.Ilinea).toBeCloseTo(41.59, 2);
    const y = datosCapacitor('trifasico', 'estrella', 34.576, 480, 60);
    expect(y.Vc).toBeCloseTo(277.13, 2);
    expect(y.Icap).toBeCloseTo(y.Ilinea, 9);
    const m = datosCapacitor('monofasico', 'triangulo', 2, 240, 60);
    expect(m.conexion).toBe('monofasico');
    expect(m.Icap).toBeCloseTo(8.333, 3);
  });

  it('banco a otra tensión: Q_ef = Q_n · (V/V_n)²', () => {
    expect(potenciaEfectiva(50, 480, 460)).toBeCloseTo(45.92, 2);
    expect(potenciaEfectiva(40, 480, 480)).toBe(40);
  });
});

describe('calcularFP', () => {
  it('ejemplo completo trifásico en triángulo (50 kW, 480 V, 0,70 → 0,95)', () => {
    const r = ok(calcularFP({ sistema: 'trifasico', modo: 'potencia', P: 50, V: 480, fp1: 0.7, fp2: 0.95, conexion: 'triangulo' }));
    expect(r.f).toBe(60);
    expect(r.antes.Q).toBeCloseTo(51.01, 2);
    expect(r.antes.S).toBeCloseTo(71.43, 2);
    expect(r.antes.phi).toBeCloseTo(45.57, 2);
    expect(r.antes.I).toBeCloseTo(85.9, 1);
    const c = r.correccion!;
    expect(c.Qc).toBeCloseTo(34.58, 2);
    expect(c.QcFase).toBeCloseTo(11.53, 2);
    expect(c.despues.Q).toBeCloseTo(16.43, 2);
    expect(c.despues.S).toBeCloseTo(52.63, 2);
    expect(c.despues.fp).toBeCloseTo(0.95, 9);
    expect(c.despues.I).toBeCloseTo(63.3, 1);
    expect(c.reduccionI).toBeCloseTo(0.2632, 4);
    expect(c.reduccionPerdidas).toBeCloseTo(0.4571, 4);
    expect(c.kvaLiberados).toBeCloseTo(18.8, 1);
    expect(c.capacitor!.C).toBeCloseTo(132.7, 1);
    expect(r.avisos).toEqual([]);
  });

  it('estrella: misma Qc, el triple de µF y cada capacitor a V_L/√3', () => {
    const r = ok(calcularFP({ sistema: 'trifasico', modo: 'potencia', P: 50, V: 480, fp1: 0.7, fp2: 0.95, conexion: 'estrella' }));
    expect(r.correccion!.Qc).toBeCloseTo(34.58, 2);
    expect(r.correccion!.capacitor!.C).toBeCloseTo(398.1, 1);
    expect(r.correccion!.capacitor!.Vc).toBeCloseTo(277.1, 1);
  });

  it('ACEPTACIÓN sin tensión: calcula S, Q y Qc, y avisa que faltan corrientes y C', () => {
    const r = ok(calcularFP({ sistema: 'trifasico', modo: 'potencia', P: 50, fp1: 0.7, fp2: 0.95 }));
    expect(r.correccion!.Qc).toBeCloseTo(34.6, 1);
    expect(r.antes.I).toBeUndefined();
    expect(r.correccion!.capacitor).toBeUndefined();
    expect(r.avisos.join(' ')).toMatch(/tensión/);
  });

  it('modo medición: P = √3·V·I·FP y la corriente actual es la medida', () => {
    const r = ok(calcularFP({ sistema: 'trifasico', modo: 'medicion', V: 480, I: 40, fp1: 0.85, fp2: 0.95 }));
    expect(r.antes.P).toBeCloseTo(28.27, 2);
    expect(r.antes.I).toBeCloseTo(40, 9);
    expect(r.correccion!.despues.I).toBeCloseTo((40 * 0.85) / 0.95, 9);
  });

  it('monofásico: un solo capacitor, C = Qc/(2πf·V²)', () => {
    const r = ok(calcularFP({ sistema: 'monofasico', modo: 'medicion', V: 240, I: 20, fp1: 0.8, fp2: 0.95 }));
    expect(r.antes.P).toBeCloseTo(3.84, 6);
    const Qc = 3.84 * (0.75 - Math.sqrt(1 - 0.95 ** 2) / 0.95);
    expect(r.correccion!.Qc).toBeCloseTo(Qc, 9);
    expect(r.correccion!.QcFase).toBeUndefined();
    expect(r.conexion).toBeUndefined();
    expect(r.correccion!.capacitor!.C).toBeCloseTo(((Qc * 1000) / (2 * Math.PI * 60 * 240 ** 2)) * 1e6, 6);
  });

  it('frecuencia distinta de 60 Hz cambia C, no Qc', () => {
    const a = ok(calcularFP({ sistema: 'trifasico', modo: 'potencia', P: 50, V: 480, fp1: 0.7, fp2: 0.95 }));
    const b = ok(calcularFP({ sistema: 'trifasico', modo: 'potencia', P: 50, V: 480, fp1: 0.7, fp2: 0.95, f: 50 }));
    expect(b.correccion!.Qc).toBeCloseTo(a.correccion!.Qc, 9);
    expect(b.correccion!.capacitor!.C / a.correccion!.capacitor!.C).toBeCloseTo(60 / 50, 9);
  });

  it('sin FP deseado: solo el triángulo actual', () => {
    const r = ok(calcularFP({ sistema: 'trifasico', modo: 'potencia', P: 40, fp1: 0.8 }));
    expect(r.antes.Q).toBeCloseTo(30, 9);
    expect(r.antes.S).toBeCloseTo(50, 9);
    expect(r.correccion).toBeUndefined();
  });

  it('FP deseado igual o menor que el actual: no hace falta banco', () => {
    const r = ok(calcularFP({ sistema: 'trifasico', modo: 'potencia', P: 40, V: 480, fp1: 0.96, fp2: 0.95 }));
    expect(r.correccion).toBeUndefined();
    expect(r.avisos.join(' ')).toMatch(/no hace falta banco/);
  });

  it('avisa cuando el FP deseado pasa de 0,98', () => {
    const r = ok(calcularFP({ sistema: 'trifasico', modo: 'potencia', P: 50, V: 480, fp1: 0.7, fp2: 1 }));
    expect(r.correccion!.Qc).toBeCloseTo(51.01, 2);
    expect(r.correccion!.despues.caracter).toBe('resistivo');
    expect(r.avisos.join(' ')).toMatch(/capacitiva/);
  });

  it('banco comercial: FP resultante, sobrecorrección y corrección por tensión nominal', () => {
    const r = ok(calcularFP({ sistema: 'trifasico', modo: 'potencia', P: 50, V: 480, fp1: 0.7, fp2: 0.95, bancoQ: 40 }));
    expect(r.banco!.Qef).toBe(40);
    expect(r.banco!.despues.fp).toBeCloseTo(0.9766, 4);
    const sobre = ok(calcularFP({ sistema: 'trifasico', modo: 'potencia', P: 50, V: 480, fp1: 0.7, bancoQ: 60 }));
    expect(sobre.banco!.despues.caracter).toBe('capacitivo');
    expect(sobre.avisos.join(' ')).toMatch(/sobrecorrección/);
    const tension = ok(calcularFP({ sistema: 'trifasico', modo: 'potencia', P: 50, V: 460, fp1: 0.7, fp2: 0.95, bancoQ: 35, bancoV: 480 }));
    expect(tension.banco!.Qef).toBeCloseTo(35 * (460 / 480) ** 2, 9);
    expect(tension.avisos.join(' ')).toMatch(/no alcanza/);
    const baja = ok(calcularFP({ sistema: 'trifasico', modo: 'potencia', P: 50, V: 480, fp1: 0.7, bancoQ: 30, bancoV: 440 }));
    expect(baja.avisos.join(' ')).toMatch(/supera la tensión nominal/);
  });

  it('errores y campos que faltan (no lanza)', () => {
    const vacio = calcularFP({ sistema: 'trifasico', modo: 'potencia' });
    expect(vacio.ok).toBe(false);
    if (!vacio.ok) expect(vacio.faltan.sort()).toEqual(['P', 'fp1']);
    const med = calcularFP({ sistema: 'trifasico', modo: 'medicion', fp1: 0.8 });
    if (med.ok) throw new Error('debía fallar');
    expect(med.faltan.sort()).toEqual(['I', 'V']);
    const malo = calcularFP({ sistema: 'trifasico', modo: 'potencia', P: -5, fp1: 1.3, fp2: 0, f: 0 });
    if (malo.ok) throw new Error('debía fallar');
    expect(Object.keys(malo.errores).sort()).toEqual(['P', 'f', 'fp1', 'fp2']);
    expect(malo.errores.fp1).toMatch(/85 %/);
    const banco = calcularFP({ sistema: 'trifasico', modo: 'potencia', P: 50, fp1: 0.7, bancoV: 480 });
    if (banco.ok) throw new Error('debía fallar');
    expect(banco.faltan.sort()).toEqual(['V', 'bancoQ']);
  });

  it('pasos «Cómo se calculó» con coma decimal y unidades', () => {
    const r = ok(calcularFP({ sistema: 'trifasico', modo: 'potencia', P: 50, V: 480, fp1: 0.7, fp2: 0.95 }));
    const texto = r.pasos.map((p) => sinEtiquetas(p.html)).join('\n');
    expect(texto).toContain('tan φ1 = 1,0202');
    expect(texto).toContain('50 kW · (1,0202 − 0,3287) = 34,58 kVAR');
    expect(texto).toContain('= 85,9 A');
    expect(texto).toContain('= 63,3 A');
    expect(texto).toContain('= 132,7 µF');
    expect(texto).not.toMatch(/\d\.\d/);
    for (const p of r.pasos) expect(p.html).not.toMatch(/<(?!\/?(sub|sup|strong)>)/);
  });
});

describe('lectura y formato', () => {
  it('acepta coma o punto, unidad al final y «%» en el FP', () => {
    expect(leerCampo('34,6')).toBe(34.6);
    expect(leerCampo('34.6 kVAR')).toBe(34.6);
    expect(leerCampo('  ')).toBeUndefined();
    expect(leerCampo('abc')).toBeNull();
    expect(leerFP('0,85')).toBe(0.85);
    expect(leerFP('85 %')).toBeCloseTo(0.85, 12);
    expect(leerFP('85')).toBe(85);
  });

  it('formatos del sitio', () => {
    expect(cifras(34.576)).toBe('34,58');
    expect(cifras(50)).toBe('50');
    expect(cifras(51.0002, 4, false)).toBe('51,00');
    expect(cifras(398.04, 4, false)).toBe('398,0');
    expect(cifras(34576, 5)).toBe('34 576');
    expect(fmtFP(0.7)).toBe('0,70');
    expect(fmtFP(0.97734)).toBe('0,977');
    expect(fmtTan(1.0202041)).toBe('1,0202');
    expect(fmtAngulo(45.573)).toBe('45,6°');
    expect(fmtPorcentaje(0.26316)).toBe('26,3 %');
    expect(fmtCorriente(85.915)).toBe('85,9 A');
    expect(cifras(-16.43)).toBe('−16,43');
  });
});
