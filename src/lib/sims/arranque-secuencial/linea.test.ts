import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { compilar, parseEsquema } from '../../ladder/index.ts';
import { ejecutarEscenario, type FallaCatalogo, type PasoEscenario } from '../../ladder/escenarios.ts';
import type { FaultKind, Netlist } from '../../ladder/types.ts';
import {
  aplicarAccionLinea, avanzarLinea, crearLinea, ejecutarEscenarioLinea, observarLinea, ocupada, parsearAccionLinea, problemasRamal,
  proximoEventoLinea, ramalM2, type Linea,
} from './linea.ts';

/* ------------------------------------------------------------------ datos del simulador */

interface Sim {
  circuito: string;
  variantes: { id: string; titulo: string; circuito: string }[];
  fallas: (FallaCatalogo & { cableado?: string })[];
  escenarios: { id: string; titulo: string; pasos: PasoEscenario[] }[];
  retos: { id: string }[];
}

const MDX = fileURLToPath(new URL('../../../content/simuladores/arranque-secuencial.mdx', import.meta.url));
const fuente = readFileSync(MDX, 'utf8');
const sim = parseYaml(/^---\n([\s\S]*?)\n---/.exec(fuente)?.[1] ?? '') as Sim;

function red(dsl: string): Netlist {
  const p = parseEsquema(dsl);
  expect(p.errores).toEqual([]);
  if (!p.programa) throw new Error('sin programa');
  return compilar(p.programa);
}

const principal = red(sim.circuito);
const temporizado = red(sim.variantes.find((v) => v.id === 'paro-temporizado')?.circuito ?? '');
const catalogo: FallaCatalogo[] = sim.fallas.map((f) => ({ id: f.id, tipo: f.tipo, objetivo: f.objetivo }));

function hacer(l: Linea, ...acciones: string[]): Linea {
  let x = l;
  for (const t of acciones) {
    const a = parsearAccionLinea(t);
    if ('error' in a) throw new Error(a.error);
    const r = aplicarAccionLinea(x, a, catalogo);
    if (r.error) throw new Error(`${t}: ${r.error}`);
    x = r.linea;
  }
  return x;
}

const ver = (l: Linea, clave: string) => observarLinea(l, clave).texto;
const bobina = (l: Linea, k: string) => l.ses.s.coils[k] === true;

/* ------------------------------------------------------------------ esquemas */

describe('esquemas del simulador', () => {
  it('el principal, la variante y los cableados se validan sin avisos', () => {
    for (const dsl of [sim.circuito, ...sim.variantes.map((v) => v.circuito), ...sim.fallas.flatMap((f) => (f.cableado ? [f.cableado] : []))]) {
      const p = parseEsquema(dsl);
      expect(p.errores).toEqual([]);
      expect(p.avisos).toEqual([]);
    }
  });

  it('todos los circuitos tienen el ramal de -M2', () => {
    expect(problemasRamal(principal)).toEqual([]);
    expect(problemasRamal(temporizado)).toEqual([]);
    expect(problemasRamal(red('K1 = contactor\nvia: K1'))).toHaveLength(3);
  });

  it('los retos son r1, r2… sin huecos', () => {
    expect(sim.retos.map((r) => r.id)).toEqual(sim.retos.map((_, i) => `r${i + 1}`));
  });
});

/* ------------------------------------------------------------------ escenarios */

describe('escenarios del frontmatter', () => {
  for (const esc of sim.escenarios) {
    it(`«${esc.titulo}» pasa con el motor genérico (como en el build)`, () => {
      const r = ejecutarEscenario(principal, esc.pasos, {}, { fallas: catalogo });
      const malos = r.pasos.filter((p) => !p.ok).map((p) => `${p.n} ${p.accion}: ${p.error ?? ''} ${p.comprobaciones.filter((c) => !c.ok).map((c) => c.mensaje).join(' ')}`);
      expect(malos).toEqual([]);
    });
    it(`«${esc.titulo}» pasa con la línea completa (-M1 y -M2)`, () => {
      const r = ejecutarEscenarioLinea(principal, esc.pasos, { fallas: catalogo });
      expect(r.pasos.filter((p) => !p.ok)).toEqual([]);
    });
  }
});

/* ------------------------------------------------------------------ segundo motor */

describe('ramal de -M2', () => {
  it('-M2 gira solo con -K2 cerrado y -Q2 cerrado', () => {
    let l = hacer(crearLinea(principal), 'pulsar y soltar S2', 'pulsar y soltar S4', 'esperar 3s');
    expect(ver(l, 'M1')).toBe('marcha');
    expect(ver(l, 'M2')).toBe('marcha');
    expect(ramalM2(l).vel).toBeGreaterThan(0.9);
    l = hacer(l, 'abrir Q2');
    expect(bobina(l, 'K2')).toBe(true);
    expect(ver(l, 'H3')).toBe('encendida');
    expect(ver(l, 'M2')).toBe('parado');
    expect(ver(l, 'Q2')).toBe('abierto');
    l = hacer(l, 'esperar 10s');
    expect(ramalM2(l).vel).toBeLessThan(0.01);
    l = hacer(l, 'cerrar Q2', 'esperar 3s');
    expect(ver(l, 'M2')).toBe('marcha');
  });

  it('la sobrecarga de -M2 dispara -F5 a los 4 s: cae solo -K2 y -M1 sigue', () => {
    let l = hacer(crearLinea(principal), 'pulsar y soltar S2', 'pulsar y soltar S4', 'sobrecarga M2');
    expect(proximoEventoLinea(l)).toBeCloseTo(4000, 3);
    l = hacer(l, 'esperar 3,9 s');
    expect(ver(l, 'F5')).toBe('normal');
    l = hacer(l, 'esperar 0,1 s');
    expect(ver(l, 'F5')).toBe('disparado');
    expect(bobina(l, 'K2')).toBe(false);
    expect(bobina(l, 'K1')).toBe(true);
    expect(ver(l, 'H2')).toBe('encendida');
    expect(ver(l, 'M1')).toBe('marcha');
    expect(l.ses.s.events.some((e) => e.dev === 'F5' && e.tipo === 'dispara' && /sobrecarga de -M2/.test(e.texto))).toBe(true);
    // Rearme: igual que -F2 (5 s de enfriamiento, rearme manual).
    l = hacer(l, 'fin-sobrecarga M2', 'rearmar F5');
    expect(ver(l, 'F5')).toBe('disparado');
    l = hacer(l, 'esperar 5s');
    expect(observarLinea(l, 'F5').coincide('rearmable')).toBe(true);
    l = hacer(l, 'rearmar F5');
    expect(ver(l, 'F5')).toBe('normal');
    expect(bobina(l, 'K2')).toBe(false);
    l = hacer(l, 'pulsar y soltar S4');
    expect(bobina(l, 'K2')).toBe(true);
  });

  it('el disparo no depende del tamaño del paso', () => {
    const base = hacer(crearLinea(principal), 'pulsar y soltar S2', 'pulsar y soltar S4', 'sobrecarga M2');
    let a = base;
    for (let i = 0; i < 300; i++) a = avanzarLinea(a, 16.7);
    const b = avanzarLinea(base, 5010);
    for (const l of [a, b]) {
      const ev = l.ses.s.events.find((e) => e.dev === 'F5' && e.tipo === 'dispara');
      expect(ev?.t).toBeCloseTo(base.ses.s.t + 4000, 6);
    }
    expect(ramalM2(a).vel).toBeCloseTo(ramalM2(b).vel, 3);
  });

  it('con la sobrecarga en -M1 dispara -F2 y la línea entera se para', () => {
    const l = hacer(crearLinea(principal), 'pulsar y soltar S2', 'pulsar y soltar S4', 'sobrecarga M1', 'esperar 4s');
    expect(ver(l, 'F2')).toBe('disparado');
    expect(bobina(l, 'K1')).toBe(false);
    expect(bobina(l, 'K2')).toBe(false);
    expect(ver(l, 'F5')).toBe('normal');
  });

  it('con la pérdida de L3 los dos motores quedan en dos fases y calientan sus térmicos', () => {
    let l = hacer(crearLinea(principal), 'pulsar y soltar S2', 'pulsar y soltar S4', 'esperar 2s', 'perder L3');
    expect(ver(l, 'M1')).toBe('dos-fases');
    expect(ver(l, 'M2')).toBe('dos-fases');
    l = hacer(l, 'esperar 3s');
    expect(ver(l, 'F2')).toBe('disparado');
    expect(bobina(l, 'K1')).toBe(false);
    expect(bobina(l, 'K2')).toBe(false);
    expect(ver(l, 'M2')).toBe('parado');
  });

  it('se queda quieta cuando no hay nada pendiente', () => {
    let l = hacer(crearLinea(principal), 'pulsar y soltar S2', 'pulsar y soltar S4');
    expect(ocupada(l)).toBe(true);
    l = hacer(l, 'esperar 20s');
    expect(ocupada(l)).toBe(false);
    expect(proximoEventoLinea(l)).toBeNull();
  });

  it('acepta las acciones propias y rechaza las desconocidas', () => {
    expect(parsearAccionLinea('Sobrecarga -M2')).toEqual({ tipo: 'sobrecarga-m2', on: true });
    expect(parsearAccionLinea('quitar sobrecarga M2')).toEqual({ tipo: 'sobrecarga-m2', on: false });
    expect(parsearAccionLinea('sobrecarga M1')).toEqual({ tipo: 'sobrecarga', on: true });
    expect(parsearAccionLinea('abrir -Q2')).toEqual({ tipo: 'q2', cerrado: false });
    expect(parsearAccionLinea('abrir Q1')).toEqual({ tipo: 'abrir', dev: 'Q1' });
    expect('error' in parsearAccionLinea('bailar S2')).toBe(true);
  });
});

/* ------------------------------------------------------------------ fallas del catálogo */

describe('fallas del catálogo', () => {
  const conFalla = (id: string) => {
    const f = sim.fallas.find((x) => x.id === id);
    if (!f) throw new Error(id);
    return f.cableado ? crearLinea(red(f.cableado)) : crearLinea(principal, { [f.objetivo]: f.tipo as FaultKind });
  };

  it('D01, D02 y D03: el mismo síntoma, distinta medición', () => {
    for (const [id, punto] of [['D01', 'K1:24'], ['D02', 'S3:12'], ['D03', 'K2:A1']] as const) {
      const l = hacer(conFalla(id), 'pulsar y soltar S2', 'pulsar S4');
      expect(bobina(l, 'K1')).toBe(true);
      expect(bobina(l, 'K2')).toBe(false);
      expect(observarLinea(l, punto).valor).toBe(id === 'D03' ? 120 : 0);
    }
  });

  it('D04: -M2 solo funciona con -S4 pulsado', () => {
    let l = hacer(conFalla('D04'), 'pulsar y soltar S2', 'pulsar S4');
    expect(bobina(l, 'K2')).toBe(true);
    l = hacer(l, 'soltar S4');
    expect(bobina(l, 'K2')).toBe(false);
    expect(observarLinea(l, 'K2:13').valor).toBe(120);
  });

  it('D05: -H2 encendida con -M1 en marcha', () => {
    const l = hacer(conFalla('D05'), 'pulsar y soltar S2', 'pulsar y soltar S4');
    expect(bobina(l, 'K1')).toBe(true);
    expect(bobina(l, 'K2')).toBe(false);
    expect(ver(l, 'H2')).toBe('encendida');
    expect(observarLinea(l, 'F5:96').valor).toBe(0);
    expect(observarLinea(l, 'F2:96').valor).toBe(120);
  });

  it('D06: con -M2 parada, -S1 no para a -M1', () => {
    const l = hacer(conFalla('D06'), 'pulsar y soltar S2', 'pulsar S1');
    expect(bobina(l, 'K2')).toBe(false);
    expect(bobina(l, 'K1')).toBe(true);
    expect(observarLinea(l, 'K2:24').valor).toBe(120);
    expect(bobina(hacer(l, 'soltar S1', 'enclavar S0'), 'K1')).toBe(false);
  });

  it('D07: al disparar -F2, -M2 sigue en marcha', () => {
    let l = hacer(conFalla('D07'), 'pulsar y soltar S4');
    expect(bobina(l, 'K2')).toBe(false);
    l = hacer(l, 'pulsar y soltar S2', 'pulsar y soltar S4', 'sobrecarga', 'esperar 4s');
    expect(ver(l, 'F2')).toBe('disparado');
    expect(bobina(l, 'K1')).toBe(false);
    expect(bobina(l, 'K2')).toBe(true);
    expect(ver(l, 'M2')).toBe('marcha');
    expect(observarLinea(l, 'K1:24').valor).toBe(120);
  });

  it('D08: con -M2 en marcha, -F2 disparado no para a -M1', () => {
    const l = hacer(conFalla('D08'), 'pulsar y soltar S2', 'pulsar y soltar S4', 'sobrecarga', 'esperar 4s');
    expect(ver(l, 'F2')).toBe('disparado');
    expect(bobina(l, 'K1')).toBe(true);
    expect(ver(l, 'M1')).toBe('marcha');
    expect(observarLinea(l, 'F2:96').valor).toBe(120);
  });
});

/* ------------------------------------------------------------------ paro temporizado */

describe('variante con paro temporizado', () => {
  it('-S1 para -M2 al instante y -M1 a los 6 s', () => {
    let l = hacer(crearLinea(temporizado), 'pulsar y soltar S4');
    expect(bobina(l, 'K2')).toBe(false);
    l = hacer(l, 'pulsar y soltar S2', 'pulsar y soltar S4', 'esperar 2s');
    expect(bobina(l, 'K1') && bobina(l, 'K2')).toBe(true);
    const t0 = l.ses.s.t;
    l = hacer(l, 'pulsar y soltar S1');
    expect(bobina(l, 'K2')).toBe(false);
    expect(bobina(l, 'K4')).toBe(true);
    expect(observarLinea(l, 'K3').coincide('contando')).toBe(true);
    // Durante el vaciado -M2 no puede volver a arrancar.
    l = hacer(l, 'pulsar y soltar S4');
    expect(bobina(l, 'K2')).toBe(false);
    l = hacer(l, 'esperar 5s');
    expect(bobina(l, 'K1')).toBe(true);
    l = hacer(l, 'esperar 0,5 s');
    const parada = l.ses.s.events.find((e) => e.dev === 'K1' && e.tipo === 'desenergiza');
    // -K4 entra al pulsar -S1 y -K3 cuenta desde ese instante.
    expect(parada?.t).toBeCloseTo(t0 + 6000, 3);
    expect(bobina(l, 'K1') || bobina(l, 'K4') || bobina(l, 'K3')).toBe(false);
    // Vuelve a arrancar normalmente.
    l = hacer(l, 'pulsar y soltar S2');
    expect(bobina(l, 'K1')).toBe(true);
  });

  it('la emergencia no espera al vaciado', () => {
    let l = hacer(crearLinea(temporizado), 'pulsar y soltar S2', 'pulsar y soltar S4', 'pulsar y soltar S1', 'esperar 2s');
    expect(bobina(l, 'K1')).toBe(true);
    l = hacer(l, 'enclavar S0');
    expect(bobina(l, 'K1') || bobina(l, 'K2') || bobina(l, 'K3') || bobina(l, 'K4')).toBe(false);
  });

  it('si dispara -F5, -M1 sigue; si dispara -F2, para todo de inmediato', () => {
    let l = hacer(crearLinea(temporizado), 'pulsar y soltar S2', 'pulsar y soltar S4', 'sobrecarga M2', 'esperar 4s');
    expect(bobina(l, 'K2')).toBe(false);
    expect(bobina(l, 'K1')).toBe(true);
    l = hacer(crearLinea(temporizado), 'pulsar y soltar S2', 'pulsar y soltar S4', 'sobrecarga', 'esperar 4s');
    expect(bobina(l, 'K1') || bobina(l, 'K2')).toBe(false);
  });
});

/* ------------------------------------------------------------------ propiedades */

const ACCIONES = [
  'pulsar S1', 'soltar S1', 'pulsar S2', 'soltar S2', 'pulsar S4', 'soltar S4', 'pulsar y soltar S2', 'pulsar y soltar S4',
  'enclavar S0', 'desenclavar S0', 'esperar 0,5 s', 'esperar 3s', 'sobrecarga', 'fin-sobrecarga', 'sobrecarga M2',
  'fin-sobrecarga M2', 'rearmar F2', 'rearmar F5', 'perder L3', 'restaurar L3', 'corte', 'retorno', 'abrir Q2', 'cerrar Q2',
];

describe('propiedades (secuencias al azar)', () => {
  for (const [nombre, n, extra] of [
    ['principal', principal, ['pulsar S3', 'soltar S3']],
    ['paro temporizado', temporizado, []],
  ] as const) {
    it(`${nombre}: -K2 nunca está energizado sin -K1, ni -M2 gira sin -K1, ni nada con la seta enclavada`, () => {
      const lista = [...ACCIONES, ...extra].filter((a) => !(n === temporizado && /S3/.test(a)));
      fc.assert(
        fc.property(fc.array(fc.constantFrom(...lista), { maxLength: 25 }), (acciones) => {
          let l = crearLinea(n);
          for (const t of acciones) {
            const a = parsearAccionLinea(t);
            if ('error' in a) return false;
            l = aplicarAccionLinea(l, a).linea;
            const c = l.ses.s.coils;
            if (c['K2'] && !c['K1']) return false;
            if (ramalM2(l).pot.etapa !== 'parado' && !c['K1']) return false;
            if (l.ses.inputs.latched.has('S0') && Object.values(c).some(Boolean)) return false;
          }
          return true;
        }),
        { numRuns: 150 },
      );
    });
  }
});
