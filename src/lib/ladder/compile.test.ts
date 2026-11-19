import { describe, expect, it } from 'vitest';
import { compilar, compilarDetallado } from './compile.ts';
import { parseEsquema } from './dsl/parser.ts';
import type { Programa } from './types.ts';

const prog = (src: string): Programa => {
  const r = parseEsquema(src);
  if (!r.programa) throw new Error(JSON.stringify(r.errores));
  return r.programa;
};

const CANONICO = `alimentacion: 120 V CA, F3
F3 = fusible
F2 = rele-termico
S1 = pulsador "Paro"
S2 = pulsador "Marcha"
K1 = contactor
H1 = lampara verde "Marcha"
H2 = lampara ambar "Falla"
via: F2[95-96] S1[11-12] ( S2[13-14] | K1[13-14] ) K1
via: K1[43-44] H1
via: F2[97-98] H2
potencia: directo Q1 K1 F2 M1`;

describe('compilar', () => {
  it('arranque directo (contrato §6): nodos, conductores, cargas y potencia', () => {
    const n = compilar(prog(CANONICO));
    expect(n.rails).toEqual({ live: 'L1', neutral: 'N' });
    expect(n.nodes.map((x) => x.id)).toEqual(['L1', 'N', 'n1', 'n2', 'n3', 'n4', 'n5', 'n6']);
    expect(n.conductors).toEqual([
      { id: 'F3', kind: 'fuse', dev: 'F3', a: 'L1', b: 'n1' },
      { id: 'F2:95-96', kind: 'contact', dev: 'F2', nc: true, a: 'n1', b: 'n3' },
      { id: 'S1:11-12', kind: 'contact', dev: 'S1', nc: true, a: 'n3', b: 'n4' },
      { id: 'S2:13-14', kind: 'contact', dev: 'S2', nc: false, a: 'n4', b: 'n2' },
      { id: 'K1:13-14', kind: 'contact', dev: 'K1', nc: false, a: 'n4', b: 'n2' },
      { id: 'K1:43-44', kind: 'contact', dev: 'K1', nc: false, a: 'n1', b: 'n5' },
      { id: 'F2:97-98', kind: 'contact', dev: 'F2', nc: false, a: 'n1', b: 'n6' },
    ]);
    expect(n.loads).toEqual([
      { id: 'K1', dev: 'K1', kind: 'coil', a: 'n2', b: 'N', order: 1 },
      { id: 'H1', dev: 'H1', kind: 'lamp', a: 'n5', b: 'N', order: 2 },
      { id: 'H2', dev: 'H2', kind: 'lamp', a: 'n6', b: 'N', order: 3 },
    ]);
    expect(n.power).toEqual({ plantilla: 'directo', map: { interruptor: 'Q1', linea: 'K1', termico: 'F2', motor: 'M1' } });
    expect(n.interlocks).toEqual([]);
    expect(n.devices['H1']).toEqual({ tag: 'H1', kind: 'lampara', color: 'verde', label: 'Marcha' });
  });

  it('conductores numerados: etiqueta en el nodo inferior y vías que arrancan en ellos', () => {
    const c = compilarDetallado(
      prog('S1 = pulsador\nK1 = contactor\nK2 = contactor\nvia: S1[11-12] {3} K1[13-14] K1\nvia: {3} K1[23-24] K2'),
    );
    const w = c.netlist.conductors.find((x) => x.id === '{3}');
    expect(w).toEqual({ id: '{3}', kind: 'wire', a: 'n2', b: 'n3' });
    expect(c.netlist.nodes.find((x) => x.id === 'n3')?.label).toBe('3');
    expect(c.vias[1]?.inicio).toBe('n3');
    expect(c.vias[1]?.desdeHilo).toBe('3');
    expect(c.netlist.conductors.find((x) => x.id === 'K1:23-24')).toMatchObject({ a: 'n3' });
    expect(c.hilos.get('3')).toBe('n3');
  });

  it('sin fusible de alimentación la barra es L1; fusible e interruptor en serie; temporizados y timer-coil', () => {
    const c = compilarDetallado(
      prog('F5 = fusible\nQ2 = interruptor\nK4 = temporizador-off\nK1 = contactor\nretardo: K4 2s\nvia: F5 Q2 K4\nvia: K4[15-18] K1'),
    );
    expect(c.barra).toBe('L1');
    expect(c.netlist.conductors).toEqual([
      { id: 'F5', kind: 'fuse', dev: 'F5', a: 'L1', b: 'n2' },
      { id: 'Q2', kind: 'breaker', dev: 'Q2', a: 'n2', b: 'n1' },
      { id: 'K4:15-18', kind: 'contact', dev: 'K4', nc: false, timed: 'off', a: 'L1', b: 'n3' },
    ]);
    expect(c.netlist.loads[0]).toEqual({ id: 'K4', dev: 'K4', kind: 'timer-coil', a: 'n1', b: 'N', order: 1 });
    expect(c.netlist.devices['K4']?.presetMs).toBe(2000);
  });

  it('enclavamientos y vía con solo la carga', () => {
    const n = compilar(prog('K1 = contactor\nK2 = contactor\nH1 = lampara blanco\nvia: K2[21-22] K1\nvia: K1[21-22] K2\nvia: H1\nenclavamiento: K1 K2'));
    expect(n.interlocks).toEqual([['K1', 'K2']]);
    expect(n.loads[2]).toEqual({ id: 'H1', dev: 'H1', kind: 'lamp', a: 'L1', b: 'N', order: 3 });
  });

  it('determinista', () => {
    expect(JSON.stringify(compilar(prog(CANONICO)))).toBe(JSON.stringify(compilar(prog(CANONICO))));
  });
});
