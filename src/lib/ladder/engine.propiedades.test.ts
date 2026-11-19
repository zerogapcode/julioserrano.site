/**
 * Propiedades (fast-check): secuencias aleatorias de entradas y tiempos, sin fallas, nunca
 * energizan a la vez -K1 y -K2 (inversión) ni -K2 y -K3 (estrella–triángulo), nunca provocan
 * cortocircuito y son deterministas.
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { initialState, rearmar, settle, step, view } from './engine.ts';
import type { EstadoSim } from './engine.ts';
import type { Inputs, Netlist } from './types.ts';
import { entradas, arranqueEstrellaTriangulo, inversionDeGiro } from './testing.ts';

type Paso =
  | { t: 'pulsar' | 'soltar'; dev: string }
  | { t: 'esperar'; ms: number }
  | { t: 'q1'; on: boolean }
  | { t: 'red'; on: boolean }
  | { t: 'fase'; f: 'L1' | 'L2' | 'L3'; perdida: boolean }
  | { t: 'sobrecarga'; on: boolean }
  | { t: 'rearmar'; dev: 'F2' | 'Q1' };

const paso = (botones: string[]): fc.Arbitrary<Paso> =>
  fc.oneof(
    { weight: 6, arbitrary: fc.record({ t: fc.constantFrom('pulsar' as const, 'soltar' as const), dev: fc.constantFrom(...botones) }) },
    { weight: 4, arbitrary: fc.record({ t: fc.constant('esperar' as const), ms: fc.oneof(fc.integer({ min: 0, max: 120 }), fc.integer({ min: 0, max: 9000 })) }) },
    { weight: 1, arbitrary: fc.record({ t: fc.constant('q1' as const), on: fc.boolean() }) },
    { weight: 1, arbitrary: fc.record({ t: fc.constant('red' as const), on: fc.boolean() }) },
    { weight: 1, arbitrary: fc.record({ t: fc.constant('fase' as const), f: fc.constantFrom('L1' as const, 'L2' as const, 'L3' as const), perdida: fc.boolean() }) },
    { weight: 1, arbitrary: fc.record({ t: fc.constant('sobrecarga' as const), on: fc.boolean() }) },
    { weight: 1, arbitrary: fc.record({ t: fc.constant('rearmar' as const), dev: fc.constantFrom('F2' as const, 'Q1' as const) }) },
  );

function con<T>(s: ReadonlySet<T>, x: T, on: boolean): Set<T> {
  const r = new Set(s);
  if (on) r.add(x);
  else r.delete(x);
  return r;
}

/** Ejecuta la secuencia y llama a `ver` tras cada paso; devuelve el estado final. */
function correr(n: Netlist, pasos: Paso[], ver: (s: EstadoSim, i: Inputs) => void, op = {}): EstadoSim {
  let i = entradas({}, n);
  let s = settle(n, initialState(n), i, {}, op);
  ver(s, i);
  for (const p of pasos) {
    switch (p.t) {
      case 'pulsar':
      case 'soltar':
        i = { ...i, pressed: con(i.pressed, p.dev, p.t === 'pulsar') };
        break;
      case 'q1':
        i = { ...i, breakersOn: con(i.breakersOn, 'Q1', p.on) };
        break;
      case 'red':
        i = { ...i, supplyOn: p.on };
        break;
      case 'fase':
        i = { ...i, lostPhases: con(i.lostPhases, p.f, p.perdida) };
        break;
      case 'sobrecarga':
        i = { ...i, overloadCondition: p.on };
        break;
      case 'rearmar':
      case 'esperar':
        break;
    }
    if (p.t === 'esperar') s = step(n, s, i, {}, p.ms, op);
    else if (p.t === 'rearmar') s = settle(n, rearmar(n, s, p.dev), i, {}, op);
    else s = settle(n, s, i, {}, op);
    ver(s, i);
  }
  return s;
}

const VARIANTES_INVERSION = [
  { electrico: true, mecanico: true, pulsadores: false },
  { electrico: true, mecanico: false, pulsadores: false },
  { electrico: false, mecanico: true, pulsadores: false },
  { electrico: true, mecanico: true, pulsadores: true },
  { electrico: true, mecanico: false, pulsadores: true },
  { electrico: false, mecanico: false, pulsadores: true },
  { electrico: false, mecanico: true, pulsadores: true },
];

describe('propiedades: inversión de giro sin fallas', () => {
  for (const v of VARIANTES_INVERSION) {
    it(`nunca -K1 y -K2 a la vez ni cortocircuito (eléctrico=${v.electrico}, mecánico=${v.mecanico}, pulsadores=${v.pulsadores})`, () => {
      const n = inversionDeGiro(v);
      fc.assert(
        fc.property(fc.array(paso(['S1', 'S2', 'S3']), { maxLength: 40 }), (pasos) => {
          const final = correr(n, pasos, (s, i) => {
            expect(s.coils.K1 === true && s.coils.K2 === true).toBe(false);
            expect(view(n, s, i, {}).short).toBe(false);
          });
          expect(final.events.some((e) => e.tipo === 'cortocircuito')).toBe(false);
          expect(final.events.some((e) => e.tipo === 'oscilacion')).toBe(false);
        }),
        { numRuns: 150 },
      );
    });
  }
});

describe('propiedades: estrella–triángulo sin fallas', () => {
  it('nunca -K2 y -K3 a la vez ni cortocircuito, con cualquier ajuste y carga', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1000, max: 15000 }),
        fc.constantFrom('ligera' as const, 'nominal' as const, 'pesada' as const),
        fc.array(paso(['S1', 'S2']), { maxLength: 40 }),
        (presetMs, carga, pasos) => {
          const n = arranqueEstrellaTriangulo({ presetMs });
          const final = correr(
            n,
            pasos,
            (s) => {
              expect(s.coils.K2 === true && s.coils.K3 === true).toBe(false);
            },
            { carga },
          );
          expect(final.events.some((e) => e.tipo === 'cortocircuito')).toBe(false);
        },
      ),
      { numRuns: 150 },
    );
  });

  it('el triángulo solo llega después del tiempo ajustado desde la última marcha', () => {
    fc.assert(
      fc.property(fc.integer({ min: 500, max: 8000 }), fc.integer({ min: 0, max: 16000 }), (presetMs, espera) => {
        const n = arranqueEstrellaTriangulo({ presetMs });
        const i0 = entradas({ pressed: ['S2'] }, n);
        const i1 = entradas({}, n);
        const s = step(n, settle(n, settle(n, initialState(n), i0, {}), i1, {}), i1, {}, espera);
        const m = view(n, s, i1, {}).motor;
        if (espera < presetMs) expect(m).toBe('estrella');
        else if (espera >= presetMs + 50) expect(m).toBe('triangulo');
        else expect(m).toBe('parado'); // conmutación
      }),
      { numRuns: 200 },
    );
  });
});

describe('propiedades: determinismo', () => {
  it('la misma secuencia da el mismo estado final', () => {
    const n = inversionDeGiro({ pulsadores: true });
    fc.assert(
      fc.property(fc.array(paso(['S1', 'S2', 'S3']), { maxLength: 30 }), (pasos) => {
        const a = correr(n, pasos, () => {});
        const b = correr(n, pasos, () => {});
        expect({ ...b, blown: [...b.blown] }).toEqual({ ...a, blown: [...a.blown] });
      }),
      { numRuns: 60 },
    );
  });

  it('dividir un paso de tiempo en dos no cambia el resultado', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 12000 }), fc.integer({ min: 0, max: 12000 }), (x, y) => {
        const n = arranqueEstrellaTriangulo({ presetMs: 5000 });
        const i0 = entradas({ pressed: ['S2'] }, n);
        const i1 = entradas({}, n);
        const s0 = settle(n, settle(n, initialState(n), i0, {}), i1, {});
        const junto = step(n, s0, i1, {}, x + y);
        const partido = step(n, step(n, s0, i1, {}, x), i1, {}, y);
        expect(partido.coils).toEqual(junto.coils);
        expect(partido.timers).toEqual(junto.timers);
        expect(partido.t).toBe(junto.t);
        expect(partido.ext?.vel).toBeCloseTo(junto.ext?.vel ?? 0, 9);
      }),
      { numRuns: 100 },
    );
  });
});
