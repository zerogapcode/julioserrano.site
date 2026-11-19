import { describe, expect, it } from 'vitest';
import { arranqueDirecto, circuito, entradas, arranqueEstrellaTriangulo, inversionDeGiro, netlistManual } from './testing.ts';

describe('constructor de netlists de prueba', () => {
  it('arranque directo: conductores, cargas, NA/NC y potencia por rol', () => {
    const n = arranqueDirecto();
    const ids = n.conductors.map((c) => c.id);
    expect(ids).toEqual(expect.arrayContaining(['F3', 'F2:95-96', '{2}', 'S1:11-12', '{3}', 'S2:13-14', 'K1:13-14', '{4}', 'K1:43-44', 'F2:97-98']));
    expect(n.conductors.find((c) => c.id === 'F3')?.kind).toBe('fuse');
    expect(n.conductors.find((c) => c.id === 'S1:11-12')?.nc).toBe(true);
    expect(n.conductors.find((c) => c.id === 'S2:13-14')?.nc).toBe(false);
    expect(n.conductors.find((c) => c.id === 'F2:97-98')?.nc).toBe(false);
    expect(n.loads.map((l) => [l.id, l.kind, l.order])).toEqual([
      ['K1', 'coil', 1],
      ['H1', 'lamp', 2],
      ['H2', 'lamp', 3],
    ]);
    expect(n.power).toEqual({ plantilla: 'directo', map: { interruptor: 'Q1', linea: 'K1', termico: 'F2', motor: 'M1' } });
    expect(n.rails).toEqual({ live: 'L1', neutral: 'N' });
    expect(n.nodes.find((x) => x.label === '3')).toBeDefined();
    // S2 y K1 13-14 en paralelo: mismos nodos.
    const s2 = n.conductors.find((c) => c.id === 'S2:13-14');
    const k1 = n.conductors.find((c) => c.id === 'K1:13-14');
    expect([s2?.a, s2?.b]).toEqual([k1?.a, k1?.b]);
  });

  it('temporizados y enclavamientos', () => {
    const e = arranqueEstrellaTriangulo();
    expect(e.conductors.find((c) => c.id === 'K4:15-16')).toMatchObject({ nc: true, timed: 'on' });
    expect(e.conductors.find((c) => c.id === 'K4:15-18')).toMatchObject({ nc: false, timed: 'on' });
    expect(e.loads.find((l) => l.id === 'K4')?.kind).toBe('timer-coil');
    expect(inversionDeGiro().interlocks).toEqual([['K1', 'K2']]);
    expect(inversionDeGiro({ mecanico: false }).interlocks).toEqual([]);
  });

  it('errores de construcción', () => {
    expect(() => circuito({ dispositivos: { S1: 'pulsador' }, vias: ['S1[13-14]'] })).toThrow('debe terminar en una carga');
    expect(() => circuito({ dispositivos: { S1: 'pulsador', K1: 'contactor' }, vias: ['S1[13-14] K1', 'S1[13-14] K1'] })).toThrow('aparece dos veces');
    expect(() => circuito({ dispositivos: { K1: 'contactor' }, vias: ['(K1[13-14] K1'] })).toThrow();
  });

  it('netlistManual infiere nodos; entradas cierra los interruptores por defecto', () => {
    const n = netlistManual({
      dispositivos: { K1: 'contactor' },
      conductores: [],
      cargas: [{ id: 'K1', dev: 'K1', kind: 'coil', a: 'L1', b: 'N', order: 1 }],
      potencia: { plantilla: 'directo', map: { interruptor: 'Q1', linea: 'K1' } },
    });
    expect(n.nodes.map((x) => x.id)).toEqual(['L1', 'N']);
    expect([...entradas({}, n).breakersOn]).toEqual(['Q1']);
    expect([...entradas({ breakersOn: [] }, n).breakersOn]).toEqual([]);
    expect(entradas().supplyOn).toBe(true);
  });
});
