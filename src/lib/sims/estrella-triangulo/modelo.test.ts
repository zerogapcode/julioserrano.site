/**
 * SIM-04: modelo del arranque estrella–triángulo (src/lib/sims/estrella-triangulo/modelo.ts).
 * Usa el circuito del frontmatter de src/content/simuladores/estrella-triangulo.mdx.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { compilar, parseEsquema } from '../../ladder/index.ts';
import { ejecutarEscenario } from '../../ladder/escenarios.ts';
import type { FaultKind, Netlist } from '../../ladder/types.ts';
import {
  AJUSTE_CORRECTO_A, K_ESTACIONARIO_MS, MOTOR, SimuladorET, UMBRAL_DISPARO, coma, ejecutarEscenarioET, normalizarAjusteF2,
  normalizarTemporizador, rolesDeNetlist, tasaRele, textoAccion,
} from './modelo.ts';

const MDX = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../content/simuladores/estrella-triangulo.mdx');

interface Frontmatter {
  circuito: string;
  fallas: { id: string; tipo: FaultKind; objetivo: string; nivel: string }[];
  escenarios: { id: string; titulo: string; pasos: { accion: string; espera?: Record<string, boolean | string | number> }[] }[];
}

const fm = parse(/^---\n([\s\S]*?)\n---/.exec(readFileSync(MDX, 'utf8'))?.[1] ?? '') as Frontmatter;
const pr = parseEsquema(fm.circuito);
const n: Netlist = compilar(pr.programa!);
const catalogo = fm.fallas.map((f) => ({ id: f.id, tipo: f.tipo, objetivo: f.objetivo }));

function sim(o: ConstructorParameters<typeof SimuladorET>[1] = {}): SimuladorET {
  return new SimuladorET(n, { fallas: catalogo, ...o });
}

/** Avanza hasta que se cumpla `cond` (o se acabe el plazo) y devuelve el instante. */
function hasta(s: SimuladorET, cond: () => boolean, maxMs = 60000, paso = 10): number | null {
  for (let t = 0; t <= maxMs; t += paso) {
    if (cond()) return s.t;
    s.avanzar(paso);
  }
  return cond() ? s.t : null;
}

function arrancar(s: SimuladorET): void {
  expect(s.accion('pulsar y soltar S2')).toBeNull();
}

describe('circuito del frontmatter', () => {
  it('es válido y tiene la potencia estrella-triangulo', () => {
    expect(pr.errores).toEqual([]);
    expect(n.power?.plantilla).toBe('estrella-triangulo');
    expect(rolesDeNetlist(n)).toEqual({ interruptor: 'Q1', linea: 'K1', estrella: 'K2', triangulo: 'K3', termico: 'F2', motor: 'M1', temporizador: 'K4' });
  });
});

describe('ley térmica de -F2', () => {
  it('no calienta por debajo de 1,05 veces su ajuste', () => {
    expect(tasaRele(1.0, 1.0, 0.001, true)).toBe(0);
    expect(tasaRele(UMBRAL_DISPARO, 2, 0.001, true)).toBe(0);
  });
  it('con el ajuste correcto da la misma tasa que el motor genérico', () => {
    expect(tasaRele(2.34, 2.34, 1 / 4000, true)).toBeCloseTo(1 / 4000, 12);
    expect(tasaRele(1.85, 1.85, 1 / 10000, true)).toBeCloseTo(1 / 10000, 12);
  });
  it('ajustado más alto tarda más; sin causa ni conexión no calienta', () => {
    expect(tasaRele(1.35, 2.34, 1 / 4000, true)).toBeLessThan(1 / 4000 / 4);
    expect(tasaRele(1.6, 1.6, 0, false)).toBe(0);
    expect(tasaRele(1.6, 1.6, 0, true)).toBeCloseTo((1.6 * 1.6 - 1) / K_ESTACIONARIO_MS, 12);
  });
  it('el ajuste correcto es In/√3 ≈ 0,58 · In', () => {
    expect(AJUSTE_CORRECTO_A).toBeCloseTo(28 / Math.sqrt(3), 6);
    expect(coma(AJUSTE_CORRECTO_A)).toBe('16,2');
    expect(AJUSTE_CORRECTO_A / MOTOR.In).toBeCloseTo(0.577, 3);
  });
  it('normaliza ajustes y tiempos', () => {
    expect(normalizarAjusteF2(3)).toBe(8);
    expect(normalizarAjusteF2(16.17)).toBe(16.2);
    expect(normalizarAjusteF2(100)).toBe(32);
    expect(normalizarTemporizador(200)).toBe(1000);
    expect(normalizarTemporizador(6040)).toBe(6000);
    expect(normalizarTemporizador(99999)).toBe(15000);
  });
});

describe('secuencia normal (6 s, carga nominal, -F2 a 16,2 A)', () => {
  it('estrella → conmutación (≥ 50 ms, solo -K1) → triángulo, con pico ≈ 2,5 × In', () => {
    const s = sim();
    arrancar(s);
    let v = s.vista();
    expect(v.etapa).toBe('estrella');
    expect(v.cerrados).toEqual({ linea: true, estrella: true, triangulo: false });
    expect(v.k4.contando).toBe(true);
    expect(v.corriente).toBeGreaterThan(1.5);
    expect(v.corriente).toBeLessThanOrEqual(2.05);
    const tConm = hasta(s, () => s.vista().etapa === 'conmutacion');
    expect(tConm).toBeCloseTo(6000, -1);
    v = s.vista();
    expect(v.cerrados).toEqual({ linea: true, estrella: false, triangulo: false });
    const tTri = hasta(s, () => s.vista().etapa === 'triangulo', 1000, 1);
    expect(tTri! - tConm!).toBeGreaterThanOrEqual(49);
    v = s.vista();
    expect(v.pico?.valor).toBeCloseTo(2.5, 5);
    expect(v.pico?.vel).toBeGreaterThanOrEqual(0.9);
    s.avanzar(4000);
    v = s.vista();
    expect(v.etapa).toBe('triangulo');
    expect(v.corriente).toBeLessThan(1.1);
    // -F2 en los devanados: en triángulo lleva la corriente de línea / √3.
    expect(v.iF2).toBeCloseTo(v.corrienteA / Math.sqrt(3), 6);
    expect(v.calorF2).toBe(0);
    expect(v.calorDev).toBe(0);
  });

  it('la gráfica registra el pico y los contactores', () => {
    const s = sim();
    arrancar(s);
    s.avanzar(8000);
    const max = Math.max(...s.historia.filter((m) => m.t > 5000).map((m) => m.i));
    expect(max).toBeCloseTo(2.5, 5);
    expect(s.historia.some((m) => m.k1 && m.k2 && !m.k3)).toBe(true);
    expect(s.historia.some((m) => m.k1 && !m.k2 && m.k3)).toBe(true);
    expect(s.historia.some((m) => m.k2 && m.k3)).toBe(false);
  });

  it('el resultado no depende del tamaño de los pasos', () => {
    const a = sim();
    const b = sim();
    arrancar(a);
    arrancar(b);
    a.avanzar(9000);
    for (let k = 0; k < 900; k++) b.avanzar(10);
    expect(a.vista().etapa).toBe(b.vista().etapa);
    expect(a.vista().velocidad).toBeCloseTo(b.vista().velocidad, 6);
    expect(a.vista().pico?.valor).toBe(b.vista().pico?.valor);
  });

  it('Paro desenergiza todo', () => {
    const s = sim();
    arrancar(s);
    s.avanzar(8000);
    expect(s.accion('pulsar y soltar S1')).toBeNull();
    const v = s.vista();
    expect(v.etapa).toBe('detenido');
    expect(v.cerrados).toEqual({ linea: false, estrella: false, triangulo: false });
  });
});

describe('temporizador -K4', () => {
  it('1 s con carga nominal: conmuta a media velocidad y el pico es ≈ 6 × In', () => {
    const s = sim({ ajusteK4Ms: 1000 });
    arrancar(s);
    s.avanzar(2000);
    const p = s.vista().pico!;
    expect(p.vel).toBeLessThan(0.6);
    expect(p.valor).toBeCloseTo(6, 5);
  });
  it('3 s con carga nominal: ya conmuta por encima del 70 % con un pico menor', () => {
    const s = sim({ ajusteK4Ms: 3000 });
    arrancar(s);
    s.avanzar(4000);
    const p = s.vista().pico!;
    expect(p.vel).toBeGreaterThan(0.7);
    expect(p.valor).toBeLessThan(4.5);
  });
  it('se puede ajustar en caliente y el rótulo del evento usa coma decimal', () => {
    const s = sim();
    expect(s.accion('ajustar K4 3,5 s')).toBeNull();
    expect(s.ajusteK4Ms).toBe(3500);
    expect(s.n.devices['K4']?.presetMs).toBe(3500);
    expect(s.s.events.at(-1)?.texto).toBe('Temporizador -K4 ajustado a 3,5 s');
    arrancar(s);
    expect(hasta(s, () => s.vista().etapa === 'conmutacion')).toBeCloseTo(3500, -1);
  });
});

describe('carga mecánica', () => {
  it('carga pesada con 6 s: en estrella no pasa del 75 % y el pico de conmutación es grande', () => {
    const s = sim({ carga: 'pesada' });
    arrancar(s);
    s.avanzar(7000);
    const v = s.vista();
    expect(v.f2Disparado).toBe(false);
    expect(v.pico!.vel).toBeLessThan(0.75);
    expect(v.pico!.valor).toBeGreaterThan(4.5);
  });
  it('carga pesada con 12 s: -F2 dispara por arranque prolongado en estrella (≈ 10 s, como el motor genérico)', () => {
    const s = sim({ carga: 'pesada', ajusteK4Ms: 12000 });
    arrancar(s);
    const t = hasta(s, () => s.vista().f2Disparado, 15000);
    expect(t).not.toBeNull();
    expect(t!).toBeGreaterThan(9500);
    expect(t!).toBeLessThan(10600);
    expect(s.s.events.some((e) => e.texto === '-F2 disparado por arranque prolongado en estrella')).toBe(true);
    // Con -F2 bien ajustado, los devanados no llegan al límite.
    expect(s.calorDev).toBeLessThan(1);
  });
  it('carga ligera: llega al 90 % en estrella en unos 2 s', () => {
    const s = sim({ carga: 'ligera' });
    arrancar(s);
    expect(hasta(s, () => s.vista().velocidad >= 0.9, 5000)).toBeLessThan(2400);
  });
});

describe('ajuste de -F2 (en los devanados)', () => {
  function sobrecargaEnTriangulo(ajuste: number): { s: SimuladorET; t0: number } {
    const s = sim({ ajusteF2A: ajuste });
    arrancar(s);
    s.avanzar(8000);
    s.accion('sobrecarga');
    return { s, t0: s.t };
  }

  it('16,2 A: dispara a los 4 s de sobrecarga, igual que el motor genérico, antes de que los devanados lleguen al límite', () => {
    const { s, t0 } = sobrecargaEnTriangulo(16.2);
    const t = hasta(s, () => s.vista().f2Disparado, 10000);
    expect(t! - t0).toBeGreaterThan(3800);
    expect(t! - t0).toBeLessThan(4300);
    expect(s.calorDev).toBeLessThan(0.85);
    // Mismo resultado que el motor genérico con su propio modelo térmico.
    const r = ejecutarEscenario(n, [{ accion: 'pulsar y soltar S2' }, { accion: 'esperar 8s' }, { accion: 'sobrecarga' }, { accion: 'esperar 4,2 s', espera: { F2: 'disparado' } }]);
    expect(r.ok).toBe(true);
  });

  it('28 A (In): los devanados se sobrecalientan y -F2 tarda mucho más en disparar', () => {
    const { s, t0 } = sobrecargaEnTriangulo(28);
    const tDev = hasta(s, () => s.calorDev >= 1, 20000);
    expect(tDev).not.toBeNull();
    expect(s.vista().f2Disparado).toBe(false);
    expect(s.s.events.some((e) => /Devanados de -M1 por encima .*-F2 ajustado a 28,0 A no los protege/.test(e.texto))).toBe(true);
    const tF2 = hasta(s, () => s.vista().f2Disparado, 40000);
    expect(tF2! - t0).toBeGreaterThan(15000);
    expect(s.observar('devanados').coincide('sobrecalentados')).toBe(true);
  });

  it('10 A: dispara en marcha normal (ajuste menor que la corriente de los devanados)', () => {
    const s = sim({ ajusteF2A: 10 });
    arrancar(s);
    const t = hasta(s, () => s.vista().f2Disparado, 30000);
    expect(t).not.toBeNull();
    expect(s.s.events.some((e) => e.texto.startsWith('-F2 disparado porque su ajuste es menor'))).toBe(true);
  });

  it('se rearma solo después de enfriarse (5 s)', () => {
    const { s } = sobrecargaEnTriangulo(16.2);
    hasta(s, () => s.vista().f2Disparado, 10000);
    s.accion('fin-sobrecarga');
    expect(s.puedeRearmar('F2').ok).toBe(false);
    s.avanzar(5100);
    expect(s.puedeRearmar('F2').ok).toBe(true);
    expect(s.rearmar('F2')).toBeNull();
    expect(s.vista().f2Disparado).toBe(false);
    expect(s.vista().etapa).toBe('detenido');
  });
});

describe('averías del catálogo', () => {
  function conFalla(id: string): SimuladorET {
    const s = sim();
    expect(s.accion(`falla ${id}`)).toBeNull();
    return s;
  }

  it('E01 bobina de -K4 abierta: se queda en estrella', () => {
    const s = conFalla('E01');
    arrancar(s);
    s.avanzar(10000);
    const v = s.vista();
    expect(v.etapa).toBe('estrella');
    expect(v.k4.energizado).toBe(false);
    expect(v.texto).toContain('-K4 no está contando');
  });

  it('E02 retención de -K1 abierta: solo marcha mientras se mantiene -S2', () => {
    const s = conFalla('E02');
    s.pulsar('S2', true);
    s.avanzar(1000);
    expect(s.vista().etapa).toBe('estrella');
    s.pulsar('S2', false);
    expect(s.vista().cerrados).toEqual({ linea: false, estrella: false, triangulo: false });
  });

  it('E03 13-14 de -K2 abierto: entra -K2, pero -K1 no; a los 6 s cierra -K3 con el motor quieto', () => {
    const s = conFalla('E03');
    s.pulsar('S2', true);
    s.avanzar(500);
    expect(s.vista().cerrados).toEqual({ linea: false, estrella: true, triangulo: false });
    expect(s.vista().etapa).toBe('detenido');
    s.avanzar(6000);
    expect(s.vista().cerrados).toEqual({ linea: false, estrella: false, triangulo: true });
    expect(s.observar('H1').coincide(true)).toBe(true);
    expect(s.vista().velocidad).toBe(0);
  });

  it('E04 15-18 de -K4 abierto: queda en conmutación y el motor se frena', () => {
    const s = conFalla('E04');
    arrancar(s);
    s.avanzar(9000);
    const v = s.vista();
    expect(v.etapa).toBe('conmutacion');
    expect(v.velocidad).toBeLessThan(0.5);
  });

  it('E05 -K2 soldado: cortocircuito al conmutar y -Q1 dispara', () => {
    const s = conFalla('E05');
    arrancar(s);
    s.avanzar(7000);
    const v = s.vista();
    expect(v.q1Disparado).toBe(true);
    expect(v.etapa).toBe('falla');
    expect(s.historia.some((m) => m.k2 && m.k3)).toBe(true);
    expect(v.texto).toMatch(/^Falla: -Q1 disparado/);
  });

  it('E06 triángulo mal conectado: el motor frena y -Q1 dispara', () => {
    const s = conFalla('E06');
    arrancar(s);
    s.avanzar(7000);
    expect(s.vista().q1Disparado).toBe(true);
    expect(s.s.events.some((e) => /triángulo errada/.test(e.texto))).toBe(true);
  });

  it('E07 sin L3: dos fases y -F2 dispara en ≈ 3 s', () => {
    const s = conFalla('E07');
    arrancar(s);
    expect(s.vista().etapaMotor).toBe('dos-fases');
    const t = hasta(s, () => s.vista().f2Disparado, 6000);
    expect(t!).toBeGreaterThan(2900);
    expect(t!).toBeLessThan(3500);
  });
});

describe('escenarios del frontmatter', () => {
  for (const esc of fm.escenarios) {
    it(`«${esc.id}» pasa con el motor genérico (como el validador)`, () => {
      const r = ejecutarEscenario(n, esc.pasos, {}, { fallas: catalogo });
      const fallos = r.pasos.filter((p) => !p.ok).map((p) => `${p.n} ${p.accion}: ${p.error ?? ''} ${p.comprobaciones.filter((c) => !c.ok).map((c) => c.mensaje).join('; ')}`);
      expect(fallos).toEqual([]);
    });
    it(`«${esc.id}» pasa con el modelo de SIM-04 (modo guiado)`, () => {
      const r = ejecutarEscenarioET(n, esc.pasos, { fallas: catalogo });
      const fallos = r.pasos.filter((p) => !p.ok).map((p) => `${p.n} ${p.accion}: ${p.error ?? ''} ${p.comprobaciones.filter((c) => !c.ok).map((c) => c.mensaje).join('; ')}`);
      expect(fallos).toEqual([]);
    });
  }
});

describe('prácticas con las extensiones de SIM-04', () => {
  it('ajuste de -F2 a In: los devanados se sobrecalientan sin disparo inmediato', () => {
    const r = ejecutarEscenarioET(
      n,
      [
        { accion: 'ajustar F2 28 A', espera: { 'ajuste-F2': 28 } },
        { accion: 'pulsar y soltar S2' },
        { accion: 'esperar 8s', espera: { 'etapa-sim': 'triangulo', pico: 2.5 } },
        { accion: 'sobrecarga' },
        { accion: 'esperar 8s', espera: { F2: 'normal', devanados: 'sobrecalentados' } },
      ],
      { fallas: catalogo },
    );
    expect(r.pasos.filter((p) => !p.ok)).toEqual([]);
  });
  it('carga pesada y temporizador largo: dispara -F2 en estrella', () => {
    const r = ejecutarEscenarioET(n, [
      { accion: 'carga pesada' },
      { accion: 'temporizador 12 s' },
      { accion: 'pulsar y soltar S2' },
      { accion: 'esperar 11s', espera: { F2: 'disparado', 'etapa-sim': 'falla' } },
    ]);
    expect(r.pasos.filter((p) => !p.ok)).toEqual([]);
  });
  it('rechaza acciones que no existen', () => {
    const s = sim();
    expect(s.accion('girar la perilla')).toMatch(/Acción no reconocida/);
    expect(s.accion('pulsar K1')).toMatch(/contactor/);
  });
});

describe('textos', () => {
  it('acciones del modo guiado en español', () => {
    expect(textoAccion('pulsar y soltar S2')).toBe('Pulsa y suelta -S2.');
    expect(textoAccion('esperar 4,5 s')).toBe('Espera 4,5 s.');
    expect(textoAccion('carga pesada')).toBe('Pon la carga pesada.');
    expect(textoAccion('ajustar F2 28 A')).toBe('Ajusta el relé térmico a 28 A.');
    expect(textoAccion('temporizador 3 s')).toBe('Ajusta el temporizador a 3 s.');
    expect(textoAccion('falla E01')).toBe('El simulador introduce una avería.');
  });
  it('línea de estado con coma decimal', () => {
    const s = sim();
    expect(s.vista().texto).toBe('Motor -M1 detenido.');
    arrancar(s);
    expect(s.vista().texto).toMatch(/^Estrella: -K1 y -K2 cerrados\. -K4 cuenta 0,3 s de 6,0 s\. I ≈ \d,\d × In\. \d+ % de velocidad\.$/);
    s.avanzar(8000);
    expect(s.vista().texto).toMatch(/^Triángulo: -K1 y -K3 cerrados\. I ≈ \d,\d × In\. Pico de la conmutación ≈ 2,5 × In \(al 9\d % de velocidad\)\.$/);
  });
});
