/**
 * SIM-03 «inversion-de-giro» (src/content/simuladores/inversion-de-giro.mdx): el simulador usa el motor
 * genérico «ladder». Estas pruebas leen el frontmatter y comprueban, sobre el motor real:
 *  - que el circuito principal, las cuatro variantes y el cableado de I07 se validan sin errores ni avisos;
 *  - que los escenarios del modo guiado pasan;
 *  - el comportamiento de cada capa de enclavamiento en cada variante (spec SIM-03, docs/plan/contenido.md §7):
 *    prioridad de -K1, bobina bloqueada, cortocircuito L1–L3 con disparo de -Q1 y rearme, inversión directa;
 *  - que cada falla del catálogo produce el síntoma y la medición clave que describe.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { simuladorSchema } from '../../content/schemas.ts';
import { compilar, parseEsquema } from '../../ladder/index.ts';
import { ejecutarEscenario, type EntradasDePartida, type PasoEscenario } from '../../ladder/escenarios.ts';
import { validarFalla } from '../../ladder/faults.ts';
import type { FaultKind, Netlist } from '../../ladder/types.ts';

const MDX = new URL('../../../content/simuladores/inversion-de-giro.mdx', import.meta.url);
const crudo = /^---\n([\s\S]*?)\n---\n/.exec(readFileSync(MDX, 'utf8'))?.[1] ?? '';
const sim = simuladorSchema.parse(parse(crudo));

function netlist(dsl: string): Netlist {
  const r = parseEsquema(dsl);
  if (!r.programa || r.errores.length) throw new Error(r.errores.map((e) => `${e.linea}: ${e.mensaje}`).join('\n'));
  return compilar(r.programa);
}

const circuitos: Record<string, string> = {
  principal: sim.circuito ?? '',
  ...Object.fromEntries(sim.variantes.map((v) => [v.id, v.circuito])),
};
const nets = Object.fromEntries(Object.entries(circuitos).map(([id, dsl]) => [id, netlist(dsl)]));
const catalogo = sim.fallas.map((f) => ({ id: f.id, tipo: f.tipo as FaultKind, objetivo: f.objetivo }));

/** Ejecuta pasos sobre un circuito y devuelve los mensajes de las comprobaciones que fallan. */
function fallos(circuito: string | Netlist, pasos: PasoEscenario[], inicial: EntradasDePartida = {}): string[] {
  const n = typeof circuito === 'string' ? nets[circuito] : circuito;
  if (!n) throw new Error(`No existe el circuito «${String(circuito)}»`);
  const r = ejecutarEscenario(n, pasos, {}, { fallas: catalogo, inicial });
  return [
    ...r.errores,
    ...r.pasos.flatMap((p) => p.comprobaciones.filter((c) => !c.ok).map((c) => `paso ${p.n} («${p.accion}»): ${c.mensaje}`)),
  ];
}

describe('SIM-03: datos del simulador', () => {
  it('usa el motor ladder con el circuito principal y cuatro variantes', () => {
    expect(sim.motor).toBe('ladder');
    expect(sim.estado).toBe('generado');
    expect(sim.variantes.map((v) => v.id)).toEqual(['tres-enclavamientos', 'solo-electrico', 'solo-mecanico', 'sin-enclavamientos']);
  });

  it.each(Object.keys(circuitos))('el circuito «%s» se valida sin errores ni avisos', (id) => {
    const r = parseEsquema(circuitos[id] ?? '');
    expect(r.errores).toEqual([]);
    expect(r.avisos).toEqual([]);
  });

  it('el cableado de I07 se valida sin errores ni avisos', () => {
    const r = parseEsquema(sim.fallas.find((f) => f.id === 'I07')?.cableado ?? '');
    expect(r.errores).toEqual([]);
    expect(r.avisos).toEqual([]);
  });

  it('cada falla del catálogo es aplicable al circuito principal', () => {
    for (const f of catalogo) expect(validarFalla(nets['principal'] as Netlist, f.objetivo, f.tipo), f.id).toBeNull();
  });

  it('tiene los retos r1…r5 de la especificación', () => {
    expect(sim.retos.map((r) => r.id)).toEqual(['r1', 'r2', 'r3', 'r4', 'r5']);
  });

  it.each(sim.escenarios.map((e) => [e.id, e] as const))('escenario guiado «%s» pasa', (_id, e) => {
    expect(fallos('principal', e.pasos)).toEqual([]);
  });
});

describe('SIM-03: capas de enclavamiento', () => {
  const marchaAdelante: PasoEscenario[] = [
    { accion: 'pulsar y soltar S2', espera: { K1: true, motor: 'adelante' } },
    { accion: 'esperar 3s', espera: { velocidad: 0.96 } },
  ];

  it('potencia: -K1 gira adelante y -K2 atrás (intercambia L1 y L3)', () => {
    expect(fallos('principal', [
      ...marchaAdelante,
      { accion: 'pulsar y soltar S1', espera: { motor: 'parado' } },
      { accion: 'esperar 8s', espera: { velocidad: 0 } },
      { accion: 'pulsar y soltar S3', espera: { K2: true, motor: 'atras' } },
      { accion: 'esperar 3s', espera: { velocidad: -0.96 } },
    ])).toEqual([]);
  });

  it('principal (eléctrico + mecánico): con -K1 cerrado, la bobina de -K2 no recibe tensión', () => {
    expect(fallos('principal', [
      ...marchaAdelante,
      { accion: 'pulsar S3', espera: { K2: false, 'K2:A1': 0, K1: true, motor: 'adelante' } },
      { accion: 'soltar S3', espera: { K1: true, K2: false } },
    ])).toEqual([]);
  });

  it('pulsados a la vez desde el reposo, -K1 tiene prioridad', () => {
    for (const c of ['principal', 'solo-electrico', 'solo-mecanico']) {
      expect(fallos(c, [{ accion: 'observar', espera: { K1: true, K2: c === 'solo-mecanico' ? 'bloqueado' : false } }], { pressed: ['S2', 'S3'] }), c).toEqual([]);
    }
  });

  it('solo mecánico: -K2 recibe tensión y queda bloqueada (zumbido), sin cortocircuito', () => {
    expect(fallos('solo-mecanico', [
      ...marchaAdelante,
      { accion: 'pulsar S3', espera: { K2: 'bloqueado', 'K2:A1': 120, K1: true, corto: false, Q1: true, evento: 'bloqueada' } },
      { accion: 'esperar 1s', espera: { K2: 'bloqueado', motor: 'adelante' } },
      { accion: 'soltar S3', espera: { K2: false, K1: true, motor: 'adelante' } },
    ])).toEqual([]);
  });

  it('solo eléctrico: si el NC 21-22 de -K1 queda pegado, cierran los dos y -Q1 dispara', () => {
    expect(fallos('solo-electrico', [
      { accion: 'falla K1:21-22 contacto-soldado' },
      ...marchaAdelante,
      { accion: 'pulsar y soltar S3', espera: { Q1: 'disparado', motor: 'cortocircuito', K1: false, K2: false, evento: 'L1–L3' } },
    ])).toEqual([]);
  });

  it('banco de pruebas: -K1 y -K2 cerrados a la vez → cortocircuito L1–L3, -Q1 dispara, todo se apaga y se rearma', () => {
    expect(fallos('sin-enclavamientos', [
      ...marchaAdelante,
      {
        accion: 'pulsar y soltar S3',
        espera: { Q1: 'disparado', corto: true, motor: 'cortocircuito', K1: false, K2: false, H1: false, H3: false, H2: false, evento: 'Cortocircuito L1–L3' },
      },
      { accion: 'pulsar y soltar S2', espera: { K1: false, motor: 'cortocircuito' } },
      { accion: 'rearmar Q1', espera: { Q1: true, corto: false, K1: false, K2: false, motor: 'parado' } },
      { accion: 'esperar 8s', espera: { velocidad: 0 } },
      { accion: 'pulsar y soltar S3', espera: { K2: true, motor: 'atras' } },
    ])).toEqual([]);
  });

  it('tres enclavamientos: inversión directa con pico de contracorriente y paso por cero', () => {
    const n = nets['tres-enclavamientos'] as Netlist;
    const r = ejecutarEscenario(n, [
      ...marchaAdelante,
      { accion: 'pulsar S3', espera: { K1: false, K2: true, motor: 'atras', evento: 'contracorriente' } },
      { accion: 'soltar S3', espera: { K2: true } },
    ]);
    expect(r.ok, JSON.stringify(r.pasos.flatMap((p) => p.comprobaciones.filter((c) => !c.ok)))).toBe(true);
    // Rampa en pasos de 100 ms: la corriente sube hacia 2× la de arranque (6 × In) y el eje pasa de +n a −n.
    // (La espera {velocidad: 0, corriente: 0} solo sirve para leer los valores: se ignora si coincide.)
    const pasos: PasoEscenario[] = [
      ...marchaAdelante,
      { accion: 'pulsar S3', espera: { velocidad: 0, corriente: 0 } },
      ...Array.from({ length: 30 }, () => ({ accion: 'esperar 100 ms', espera: { velocidad: 0, corriente: 0 } })),
    ];
    const rampa = ejecutarEscenario(n, pasos);
    const leer = (clave: string) =>
      rampa.pasos.slice(2).flatMap((p) => p.comprobaciones.filter((c) => c.clave === clave).map((c) => c.obtenido as number));
    const vels = leer('velocidad');
    const corrientes = leer('corriente');
    expect(corrientes[0]).toBeGreaterThan(10);
    expect(vels[0]).toBeGreaterThan(0.9);
    expect(vels.some((v) => Math.abs(v) < 0.2)).toBe(true);
    expect(Math.min(...vels)).toBeLessThan(-0.9);
    expect(corrientes[corrientes.length - 1]).toBeLessThan(2);
  });

  it('tres enclavamientos: con -S2 y -S3 pulsados no entra ninguno', () => {
    expect(fallos('tres-enclavamientos', [
      { accion: 'pulsar S2', espera: { K1: true } },
      { accion: 'pulsar S3', espera: { K1: false, K2: false, motor: 'parado' } },
      { accion: 'soltar S2', espera: { K2: true, motor: 'atras' } },
    ])).toEqual([]);
  });

  it('principal: sin enclavamiento de pulsadores no hay inversión directa', () => {
    expect(fallos('principal', [
      ...marchaAdelante,
      { accion: 'pulsar y soltar S3', espera: { K1: true, K2: false, motor: 'adelante' } },
    ])).toEqual([]);
  });

  it('la pérdida de L1 apaga todo el mando; la de L3 deja el motor en dos fases y dispara -F2', () => {
    expect(fallos('principal', [
      { accion: 'pulsar y soltar S3', espera: { K2: true } },
      { accion: 'perder L1', espera: { K2: false, H3: false, H2: false, motor: 'parado' } },
      { accion: 'restaurar L1', espera: { K2: false } },
      { accion: 'pulsar y soltar S3', espera: { K2: true } },
      { accion: 'perder L3', espera: { K2: true, motor: 'dos-fases' } },
      { accion: 'esperar 3,5 s', espera: { F2: 'disparado', K2: false, H2: true } },
    ])).toEqual([]);
  });
});

describe('SIM-03: catálogo de fallas (síntoma y medición clave)', () => {
  it('I01: la retención de -K1 no cierra; atrás funciona', () => {
    expect(fallos('principal', [
      { accion: 'falla I01' },
      { accion: 'pulsar S2', espera: { K1: true, 'K1:13': 120 } },
      { accion: 'soltar S2', espera: { K1: false, 'K1:14': 0, 'K1:13': 120 } },
      { accion: 'pulsar y soltar S3', espera: { K2: true, motor: 'atras' } },
    ])).toEqual([]);
  });

  it('I02: -H3 fundida con el motor en atrás', () => {
    expect(fallos('principal', [
      { accion: 'falla I02' },
      { accion: 'pulsar y soltar S3', espera: { K2: true, motor: 'atras', H3: false, 'H3:X1': 120, 'H3:X2': 0 } },
    ])).toEqual([]);
  });

  it('I03: NC 21-22 de -K2 abierto: adelante no arranca, atrás sí', () => {
    expect(fallos('principal', [
      { accion: 'falla I03' },
      { accion: 'pulsar S2', espera: { K1: false, 'K2:21': 120, 'K2:22': 0 } },
      { accion: 'soltar S2' },
      { accion: 'pulsar y soltar S3', espera: { K2: true, motor: 'atras' } },
    ])).toEqual([]);
  });

  it('I04: bobina de -K2 abierta: 120 V en A1, nada se mueve; adelante funciona', () => {
    expect(fallos('principal', [
      { accion: 'falla I04' },
      { accion: 'pulsar S3', espera: { K2: false, H3: false, 'K2:A1': 120, 'K2:A2': 0 } },
      { accion: 'soltar S3' },
      { accion: 'pulsar y soltar S2', espera: { K1: true, motor: 'adelante' } },
    ])).toEqual([]);
  });

  it('I05: contactos principales de -K2 abiertos: -K2 entra, -H3 enciende, el motor no gira', () => {
    expect(fallos('principal', [
      { accion: 'falla I05' },
      { accion: 'pulsar y soltar S3', espera: { K2: true, H3: true, motor: 'parado' } },
      { accion: 'esperar 2s', espera: { velocidad: 0, corriente: 0 } },
      { accion: 'pulsar y soltar S1' },
      { accion: 'pulsar y soltar S2', espera: { K1: true, motor: 'adelante' } },
    ])).toEqual([]);
  });

  it('I06: NC 21-22 de -K1 pegado: -K2 zumba bloqueada por el enclavamiento mecánico', () => {
    expect(fallos('principal', [
      { accion: 'falla I06' },
      ...[{ accion: 'pulsar y soltar S2', espera: { K1: true } }, { accion: 'esperar 2s' }],
      { accion: 'pulsar S3', espera: { K2: 'bloqueado', 'K1:22': 120, 'K2:A1': 120, corto: false, motor: 'adelante' } },
    ])).toEqual([]);
  });

  it('I07: retenciones cruzadas: los dos sentidos solo funcionan mientras se pulsa', () => {
    const cableado = netlist(sim.fallas.find((f) => f.id === 'I07')?.cableado ?? '');
    expect(fallos(cableado, [
      { accion: 'pulsar S2', espera: { K1: true, '{5}': 120 } },
      { accion: 'soltar S2', espera: { K1: false, motor: 'parado' } },
      { accion: 'pulsar S3', espera: { K2: true } },
      { accion: 'soltar S3', espera: { K2: false, motor: 'parado' } },
    ])).toEqual([]);
    // En el circuito correcto, el conductor 5 no tiene tensión con -K1 energizado y -S3 suelto.
    expect(fallos('principal', [{ accion: 'pulsar S2', espera: { K1: true, '{5}': 0 } }])).toEqual([]);
  });
});
