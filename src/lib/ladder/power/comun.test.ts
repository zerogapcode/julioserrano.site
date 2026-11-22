import { describe, expect, it } from 'vitest';
import {
  corrienteConPico, corrienteDirecta, corrienteEstrella, integrarVelocidad, picoConmutacion, resolverRoles, tauPara,
} from './comun.ts';
import type { EntradaPotencia } from './comun.ts';
import { directo } from './directo.ts';
import { estrellaTriangulo } from './estrella-triangulo.ts';
import { inversion } from './inversion.ts';

const base = (p: Partial<EntradaPotencia> = {}): EntradaPotencia => ({
  fases: { L1: true, L2: true, L3: true },
  cerrado: {},
  errorCableado: {},
  tags: {},
  vel: 0,
  carga: 'nominal',
  sobrecarga: false,
  ...p,
});

describe('corriente relativa didáctica', () => {
  it('arranque directo ≈ 6 × In; estrella ≈ 2 × In; régimen ≈ 1 × In', () => {
    expect(corrienteDirecta(0, 1, 'nominal', false)).toBe(6);
    expect(corrienteEstrella(0, 'nominal', false)).toBe(2);
    expect(corrienteDirecta(0.96, 1, 'nominal', false)).toBe(1);
    expect(corrienteDirecta(0.98, 1, 'ligera', false)).toBe(0.6);
    expect(corrienteDirecta(0.96, 1, 'nominal', true)).toBeCloseTo(1.4, 6);
  });

  it('contracorriente: hasta ≈ 2 × la corriente de arranque', () => {
    expect(corrienteDirecta(0.96, -1, 'nominal', false)).toBeCloseTo(11.76, 2);
    expect(corrienteDirecta(-0.5, 1, 'nominal', false)).toBe(9);
  });

  it('pico de conmutación según la velocidad (≈2,5 ≥ 90 %, ≈4,5 a 70 %, ≈6 < 60 %)', () => {
    expect(picoConmutacion(0.95)).toBe(2.5);
    expect(picoConmutacion(0.9)).toBe(2.5);
    expect(picoConmutacion(0.7)).toBe(4.5);
    expect(picoConmutacion(0.8)).toBe(3.5);
    expect(picoConmutacion(0.65)).toBe(5.25);
    expect(picoConmutacion(0.5)).toBe(6);
    expect(picoConmutacion(-0.95)).toBe(2.5);
  });

  it('el pico decae hacia la corriente estacionaria', () => {
    expect(corrienteConPico(1.3, 2.5, 0)).toBe(2.5);
    expect(corrienteConPico(1.3, 2.5, 10000)).toBe(1.3);
    expect(corrienteConPico(1.3, 2.5, 100)).toBeLessThan(2.5);
  });

  it('modelo de velocidad de primer orden: 90 % en el tiempo indicado', () => {
    const tau = tauPara(4000, 0.94);
    expect(integrarVelocidad(0, 0.94, tau, 4000)).toBeCloseTo(0.9, 6);
    const t2 = tauPara(8000, 0.75);
    expect(integrarVelocidad(0, 0.75, t2, 8000)).toBeCloseTo(0.75 * 0.9, 6);
    expect(integrarVelocidad(0.5, 0.5, 100, 1000)).toBe(0.5);
  });
});

describe('plantilla directo', () => {
  it('polo a polo: un polo abierto = dos fases; un solo polo cerrado = parado', () => {
    const abierto = directo(base({ cerrado: { linea: true }, polos: { linea: { L1: false, L2: true, L3: true } } }));
    expect(abierto.motor).toBe('dos-fases');
    expect(abierto.fasesMotor).toEqual({ L1: false, L2: true, L3: true });
    const uno = directo(base({ polos: { linea: { L1: true, L2: false, L3: false } } }));
    expect(uno.motor).toBe('parado');
    expect(uno.fasesMotor).toEqual({ L1: true, L2: false, L3: false });
  });

  it('estados', () => {
    expect(directo(base()).motor).toBe('parado');
    expect(directo(base({ cerrado: { linea: true } })).motor).toBe('marcha');
    const dos = directo(base({ cerrado: { linea: true }, fases: { L1: true, L2: true, L3: false } }));
    expect(dos.motor).toBe('dos-fases');
    expect(dos.calentamiento).toBeCloseTo(1 / 3000, 12);
    expect(directo(base({ cerrado: { linea: true }, fases: { L1: false, L2: false, L3: false } })).motor).toBe('parado');
    const sc = directo(base({ cerrado: { linea: true }, sobrecarga: true }));
    expect(sc.calentamiento).toBeCloseTo(1 / 4000, 12);
    expect(sc.causaCalor).toBe('sobrecarga');
  });
});

describe('plantilla inversión', () => {
  it('K1 adelante, K2 atrás, ambos = cortocircuito L1–L3', () => {
    expect(inversion(base({ cerrado: { adelante: true } })).motor).toBe('adelante');
    expect(inversion(base({ cerrado: { atras: true } })).motor).toBe('atras');
    const c = inversion(base({ cerrado: { adelante: true, atras: true }, tags: { adelante: 'K1', atras: 'K2' } }));
    expect(c.motor).toBe('cortocircuito');
    expect(c.corto).toBe('Cortocircuito L1–L3: -K1 y -K2 cerrados a la vez');
  });

  it('polo a polo: atrás invierte la secuencia; L1 de -K1 con L3 de -K2 = cortocircuito; L2 compartido no', () => {
    expect(inversion(base({ cerrado: { atras: true } })).sentido).toBe(-1);
    const corto = inversion(base({ polos: { adelante: { L1: true, L2: false, L3: false }, atras: { L1: false, L2: false, L3: true } } }));
    expect(corto.motor).toBe('cortocircuito');
    const l2 = inversion(base({ cerrado: { adelante: true }, polos: { atras: { L1: false, L2: true, L3: false } } }));
    expect(l2.motor).toBe('adelante');
    const dos = inversion(base({ cerrado: { atras: true }, polos: { atras: { L1: true, L2: true, L3: false } } }));
    expect(dos.motor).toBe('dos-fases');
    expect(dos.sentido).toBe(-1);
  });

  it('con L1 perdida y ambos cerrados no hay cortocircuito: dos fases', () => {
    expect(inversion(base({ cerrado: { adelante: true, atras: true }, fases: { L1: false, L2: true, L3: true } })).motor).toBe('dos-fases');
  });
});

describe('plantilla estrella–triángulo', () => {
  it('estrella, conmutación, triángulo y cortocircuito estrella+triángulo', () => {
    expect(estrellaTriangulo(base({ cerrado: { linea: true, estrella: true } })).motor).toBe('estrella');
    const conm = estrellaTriangulo(base({ cerrado: { linea: true }, vel: 0.9 }));
    expect(conm.motor).toBe('parado');
    expect(conm.etapa).toBe('conmutacion');
    expect(estrellaTriangulo(base({ cerrado: { linea: true, triangulo: true } })).motor).toBe('triangulo');
    const corto = estrellaTriangulo(base({ cerrado: { linea: true, estrella: true, triangulo: true }, tags: { estrella: 'K2', triangulo: 'K3' } }));
    expect(corto.motor).toBe('cortocircuito');
    expect(corto.corto).toBe('Cortocircuito entre fases: -K2 (estrella) y -K3 (triángulo) cerrados a la vez');
    // -K3 cierra el triángulo aguas abajo de -K1 (U1–W2, V1–U2, W1–V2): sin -K1 no hay tensión que unir.
    expect(estrellaTriangulo(base({ cerrado: { estrella: true, triangulo: true } })).corto).toBeNull();
    expect(estrellaTriangulo(base({ cerrado: { estrella: true } })).motor).toBe('parado');
  });

  it('en conmutación hay tensión en U1-V1-W1 aunque no circule corriente', () => {
    const r = estrellaTriangulo(base({ cerrado: { linea: true }, vel: 0.9 }));
    expect(r.fasesMotor).toEqual({ L1: true, L2: true, L3: true });
    expect(r.corrienteRel).toBe(0);
  });

  it('polo a polo: un polo de -K1 o de -K2 abierto = dos fases; uno de -K3 abierto = triángulo abierto', () => {
    const k1 = estrellaTriangulo(base({ cerrado: { linea: true, estrella: true }, polos: { linea: { L1: true, L2: true, L3: false } } }));
    expect(k1.motor).toBe('dos-fases');
    expect(k1.fasesMotor).toEqual({ L1: true, L2: true, L3: false });
    const k2 = estrellaTriangulo(base({ cerrado: { linea: true, estrella: true }, polos: { estrella: { L1: true, L2: false, L3: true } } }));
    expect(k2.motor).toBe('dos-fases');
    const k3 = estrellaTriangulo(base({ cerrado: { linea: true, triangulo: true }, polos: { triangulo: { L1: false, L2: true, L3: true } } }));
    expect(k3.motor).toBe('triangulo');
    expect(k3.causaCalor).toBe('desequilibrio');
    expect(k3.calentamiento).toBeGreaterThan(0);
    expect(k3.texto).toContain('triángulo abierto');
    // Un solo polo de -K2 con -K3 cerrado no une dos fases: no hay cortocircuito.
    const uno = estrellaTriangulo(base({ cerrado: { linea: true, triangulo: true }, polos: { estrella: { L1: true, L2: false, L3: false } } }));
    expect(uno.corto).toBeNull();
    // Dos polos de -K2 con -K3 cerrado sí: cortocircuito.
    const dos = estrellaTriangulo(base({ cerrado: { linea: true, triangulo: true }, polos: { estrella: { L1: true, L2: true, L3: false } } }));
    expect(dos.motor).toBe('cortocircuito');
  });

  it('triángulo mal cableado: cortocircuito al conmutar', () => {
    const r = estrellaTriangulo(base({ cerrado: { linea: true, triangulo: true }, errorCableado: { triangulo: true } }));
    expect(r.corto).toContain('triángulo errada');
  });

  it('carga pesada se estanca en estrella (~75 %) y calienta el térmico', () => {
    const r = estrellaTriangulo(base({ cerrado: { linea: true, estrella: true }, carga: 'pesada' }));
    expect(r.velObjetivo).toBe(0.75);
    expect(r.causaCalor).toBe('estrella-prolongada');
    expect(estrellaTriangulo(base({ cerrado: { linea: true, estrella: true } })).calentamiento).toBe(0);
  });
});

describe('resolverRoles', () => {
  const devices = {
    K1: { tag: 'K1', kind: 'contactor' as const },
    K2: { tag: 'K2', kind: 'contactor' as const },
    K3: { tag: 'K3', kind: 'contactor' as const },
    F2: { tag: 'F2', kind: 'rele-termico' as const },
  };
  it('claves por rol', () => {
    expect(resolverRoles({ plantilla: 'directo', map: { interruptor: 'Q1', linea: 'K1', termico: 'F2', motor: 'M1' } }, devices)).toEqual({
      interruptor: 'Q1',
      linea: 'K1',
      termico: 'F2',
      motor: 'M1',
    });
  });
  it('claves = designaciones, en orden', () => {
    expect(
      resolverRoles({ plantilla: 'estrella-triangulo', map: { Q1: 'Q1', K1: 'K1', K2: 'K2', K3: 'K3', F2: 'F2', M1: 'M1' } }, devices),
    ).toEqual({ interruptor: 'Q1', linea: 'K1', estrella: 'K2', triangulo: 'K3', termico: 'F2', motor: 'M1' });
  });
  it('claves numéricas posicionales', () => {
    expect(resolverRoles({ plantilla: 'inversion', map: { '1': 'K1', '0': 'Q1', '2': 'K2', '3': 'F2', '4': 'M1' } }, devices)).toEqual({
      interruptor: 'Q1',
      adelante: 'K1',
      atras: 'K2',
      termico: 'F2',
      motor: 'M1',
    });
  });
  it('sin potencia → sin roles', () => {
    expect(resolverRoles(undefined, devices)).toEqual({});
  });
  it('por tipo declarado: un fusible de potencia es «proteccion», no el contactor de línea', () => {
    const d = { ...devices, F1: { tag: 'F1', kind: 'fusible' as const }, T1: { tag: 'T1', kind: 'transformador' as const } };
    expect(resolverRoles({ plantilla: 'directo', map: { F1: 'F1', K1: 'K1', F2: 'F2', M1: 'M1' } }, d)).toEqual({
      proteccion: 'F1',
      linea: 'K1',
      termico: 'F2',
      motor: 'M1',
    });
    expect(resolverRoles({ plantilla: 'directo', map: { '0': 'Q1', '1': 'F1', '2': 'T1', '3': 'K1', '4': 'F2', '5': 'M1' } }, d)).toEqual({
      interruptor: 'Q1',
      proteccion: 'F1',
      linea: 'K1',
      termico: 'F2',
      motor: 'M1',
    });
    // Forma por rol con un fusible como «interruptor»: se corrige a «proteccion».
    expect(resolverRoles({ plantilla: 'directo', map: { interruptor: 'F1', linea: 'K1' } }, d)).toEqual({ proteccion: 'F1', linea: 'K1' });
    // -F sin tipo: la última es el térmico y las anteriores, fusibles de potencia.
    expect(resolverRoles({ plantilla: 'directo', map: { '0': 'Q1', '1': 'F1', '2': 'K1', '3': 'F2', '4': 'M1' } }, {})).toEqual({
      interruptor: 'Q1',
      proteccion: 'F1',
      linea: 'K1',
      termico: 'F2',
      motor: 'M1',
    });
    expect(resolverRoles({ plantilla: 'directo', map: { '0': 'Q1', '1': 'K1', '2': 'F2', '3': 'M1' } }, {})).toEqual({
      interruptor: 'Q1',
      linea: 'K1',
      termico: 'F2',
      motor: 'M1',
    });
    // Sin tipo declarado: -K contactor, otras letras desconocidas se ignoran.
    expect(resolverRoles({ plantilla: 'inversion', map: { '0': 'Q1', '1': 'KM1', '2': 'X9', '3': 'KM2' } }, {})).toEqual({
      interruptor: 'Q1',
      adelante: 'KM1',
      atras: 'KM2',
    });
  });
});
