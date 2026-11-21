/**
 * Escenarios de SIM-08: las acciones y claves propias del PLC, y TODOS los escenarios, fallas y retos
 * del frontmatter de src/content/simuladores/ladder-plc.mdx (el validador del sitio solo ejecuta los
 * escenarios de los simuladores con motor «ladder»; los de este simulador se comprueban aquí).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import { accionHecha, aplicarAccion, ejecutarEscenario, observar, parsearAccion, textoAccion, validarEscenario } from './escenarios.ts';
import type { FallaCatalogo, PasoEscenario } from './escenarios.ts';
import { crearPlc, pulsar } from './motor.ts';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const MDX = path.join(RAIZ, 'src/content/simuladores/ladder-plc.mdx');

interface Frontmatter {
  motor: string;
  componente?: string;
  fallas: (FallaCatalogo & { nivel: string; sintoma: string; explicacion: string })[];
  escenarios: { id: string; titulo: string; pasos: PasoEscenario[] }[];
  retos: { id: string; titulo: string; enunciado: string }[];
}

function frontmatter(): Frontmatter {
  const texto = readFileSync(MDX, 'utf8');
  const m = /^---\n([\s\S]*?)\n---/.exec(texto);
  if (!m?.[1]) throw new Error('ladder-plc.mdx sin frontmatter');
  return parse(m[1]) as Frontmatter;
}

describe('parsearAccion', () => {
  it('reconoce las acciones comunes y las del PLC', () => {
    expect(parsearAccion('pulsar S2')).toEqual({ tipo: 'pulsar', dev: 'S2' });
    expect(parsearAccion('Pulsar -S1')).toEqual({ tipo: 'pulsar', dev: 'S1' });
    expect(parsearAccion('pulsar y soltar S2')).toEqual({ tipo: 'pulso', dev: 'S2' });
    expect(parsearAccion('soltar S1')).toEqual({ tipo: 'soltar', dev: 'S1' });
    expect(parsearAccion('esperar 1,5 s')).toEqual({ tipo: 'esperar', ms: 1500 });
    expect(parsearAccion('esperar 500 ms')).toEqual({ tipo: 'esperar', ms: 500 });
    expect(parsearAccion('rearmar F2')).toEqual({ tipo: 'rearmar' });
    expect(parsearAccion('corte')).toEqual({ tipo: 'red', on: false });
    expect(parsearAccion('retorno')).toEqual({ tipo: 'red', on: true });
    expect(parsearAccion('sobrecarga')).toEqual({ tipo: 'sobrecarga', on: true });
    expect(parsearAccion('fin-sobrecarga')).toEqual({ tipo: 'sobrecarga', on: false });
    expect(parsearAccion('plc stop')).toEqual({ tipo: 'run', on: false });
    expect(parsearAccion('PLC RUN')).toEqual({ tipo: 'run', on: true });
    expect(parsearAccion('ejecución paso a paso')).toEqual({ tipo: 'ejecucion', e: 'paso' });
    expect(parsearAccion('ejecucion lenta')).toEqual({ tipo: 'ejecucion', e: 'lenta' });
    expect(parsearAccion('paso')).toEqual({ tipo: 'paso' });
    expect(parsearAccion('ciclo')).toEqual({ tipo: 'ciclo' });
    expect(parsearAccion('cablear S1 NA')).toEqual({ tipo: 'cablear', c: 'na' });
    expect(parsearAccion('instrucción %IX0.0 NC')).toEqual({ tipo: 'instruccion', c: 'nc' });
    expect(parsearAccion('falla F01')).toEqual({ tipo: 'falla', id: 'F01' });
    expect(parsearAccion('falla %QX0.0 contacto-soldado')).toEqual({ tipo: 'falla', id: '%QX0.0', tipoFalla: 'contacto-soldado' });
    expect(parsearAccion('reparar F01')).toEqual({ tipo: 'reparar', id: 'F01' });
    expect(parsearAccion('sin fallas')).toEqual({ tipo: 'reparar', id: null });
    expect(parsearAccion('observar')).toEqual({ tipo: 'observar' });
  });

  it('rechaza lo que no existe en este simulador', () => {
    expect(parsearAccion('pulsar S3')).toHaveProperty('error');
    expect(parsearAccion('abrir Q1')).toHaveProperty('error');
    expect(parsearAccion('esperar 1.000 ms')).toHaveProperty('error');
    expect(parsearAccion('falla %IX0.0 bobina-abierta')).toHaveProperty('error');
  });
});

describe('observar', () => {
  it('lee cargas, imagen, LED, bornes, fase y configuración', () => {
    const s = crearPlc();
    expect(observar(s, 'K1').coincide(false)).toBe(true);
    expect(observar(s, 'motor').coincide('parado')).toBe(true);
    expect(observar(s, 'motor').coincide('detenido')).toBe(true);
    expect(observar(s, '%IX0.0').coincide(true)).toBe(true);
    expect(observar(s, '%IX0.0').coincide(1)).toBe(true);
    expect(observar(s, '%ix0.1').coincide(0)).toBe(true);
    expect(observar(s, 'LED %IX0.2').coincide(true)).toBe(true);
    expect(observar(s, 'borne %QX0.0').coincide('sin-tension')).toBe(true);
    expect(observar(s, 'fase').coincide('lectura')).toBe(true);
    expect(observar(s, 'fase').coincide('renglón 1')).toBe(false);
    expect(observar(s, 'plc').coincide('run')).toBe(true);
    expect(observar(s, 'ejecucion').coincide('continua')).toBe(true);
    expect(observar(s, 'cableado').coincide('nc')).toBe(true);
    expect(observar(s, 'instruccion').coincide('na')).toBe(true);
    expect(observar(s, 'F2').coincide('normal')).toBe(true);
    expect(observar(s, 'ciclos').coincide(0)).toBe(true);
    expect(observar(s, 'Q1').error).toMatch(/Clave desconocida/);
  });
});

describe('ejecutarEscenario', () => {
  it('informa la comprobación que falla, con su mensaje', () => {
    const r = ejecutarEscenario([{ accion: 'pulsar y soltar S2', espera: { K1: false } }]);
    expect(r.ok).toBe(false);
    expect(r.pasos[0]?.comprobaciones[0]?.mensaje).toMatch(/se esperaba «desenergizado», pero está «energizado»/);
  });

  it('informa acciones imposibles', () => {
    const r = ejecutarEscenario([{ accion: 'paso' }]);
    expect(r.ok).toBe(false);
    expect(r.errores[0]).toMatch(/paso a paso/);
  });

  it('validarEscenario detecta acciones, claves y fallas desconocidas', () => {
    const e = validarEscenario([{ accion: 'tocar S9' }, { accion: 'falla F99' }, { accion: 'observar', espera: { X9: true } }], { fallas: [] });
    expect(e).toHaveLength(3);
  });
});

describe('modo guiado', () => {
  it('textoAccion da una instrucción en español para cada acción', () => {
    expect(textoAccion('pulsar y soltar S2')).toBe('Pulsa y suelta -S2.');
    expect(textoAccion('esperar 1,5 s')).toBe('Espera 1,5 s.');
    expect(textoAccion('paso')).toBe('Pulsa «Siguiente fase».');
    expect(textoAccion('cablear S1 NA')).toBe('Cablea -S1 con su contacto NA 13-14.');
  });

  it('accionHecha reconoce lo que hizo el usuario', () => {
    const s = crearPlc();
    const a = parsearAccion('pulsar S2');
    if ('error' in a) throw new Error(a.error);
    expect(accionHecha(s, a, new Set(), 0)).toBe(false);
    pulsar(s, 'S2');
    expect(accionHecha(s, a, new Set(), 0)).toBe(true);
    const p = parsearAccion('paso');
    if ('error' in p) throw new Error(p.error);
    expect(accionHecha(s, p, new Set(['paso']), 0)).toBe(true);
    const e = parsearAccion('esperar 2s');
    if ('error' in e) throw new Error(e.error);
    expect(accionHecha(s, e, new Set(), s.t)).toBe(false);
  });

  it('aplicarAccion con una falla del catálogo', () => {
    const s = crearPlc();
    const a = parsearAccion('falla F01');
    if ('error' in a) throw new Error(a.error);
    expect(aplicarAccion(s, a, [{ id: 'F01', tipo: 'cable-abierto', objetivo: '%IX0.0' }])).toBeNull();
    expect(s.fallas.get('%IX0.0')).toBe('cable-abierto');
  });
});

describe('frontmatter de src/content/simuladores/ladder-plc.mdx', () => {
  const d = frontmatter();

  it('usa el componente personalizado ladder-plc', () => {
    expect(d.motor).toBe('personalizado');
    expect(d.componente).toBe('ladder-plc');
  });

  it('las fallas existen en el modelo y no se repiten', () => {
    expect(d.fallas.length).toBeGreaterThan(0);
    expect(new Set(d.fallas.map((f) => f.id)).size).toBe(d.fallas.length);
    expect(validarEscenario([], { fallas: d.fallas })).toEqual([]);
  });

  it('retos r1… consecutivos', () => {
    expect(d.retos.map((r) => r.id)).toEqual(d.retos.map((_, i) => `r${i + 1}`));
  });

  for (const e of d.escenarios) {
    it(`escenario «${e.id}» se ejecuta y pasa`, () => {
      expect(validarEscenario(e.pasos, { fallas: d.fallas })).toEqual([]);
      const r = ejecutarEscenario(e.pasos, { fallas: d.fallas });
      const fallos = r.pasos
        .filter((p) => !p.ok)
        .map((p) => `paso ${p.n} («${p.accion}»): ${[p.error, ...p.comprobaciones.filter((c) => !c.ok).map((c) => c.mensaje)].filter(Boolean).join('; ')}`);
      expect(fallos, fallos.join('\n')).toEqual([]);
      expect(r.ok).toBe(true);
    });
  }
});
