import { describe, expect, it } from 'vitest';
import { validarFalla } from '../../ladder/faults.ts';
import { clavePar, nombreCorto, opcionesDx, puntosBanco } from './puntos.ts';
import { configReal } from './prueba-datos.ts';

const cfg = configReal();

describe('puntos de prueba', () => {
  it('incluye los bornes del plan (F3:2, F2:95, F2:96, S1:11, S1:12, S2:13, S2:14, K1:13, K1:14, K1:A1, K1:A2, H1:X1) y la potencia', () => {
    const ids = new Set(puntosBanco(cfg.principal).map((p) => p.id));
    for (const p of ['F3:2', 'F2:95', 'F2:96', 'S1:11', 'S1:12', 'S2:13', 'S2:14', 'K1:13', 'K1:14', 'K1:A1', 'K1:A2', 'H1:X1', 'N', 'pot:L3', 'pot:L3:Q1', 'pot:U1']) {
      expect(ids.has(p), p).toBe(true);
    }
  });

  it('todos los puntos existen también en el circuito mal cableado de D11', () => {
    const d11 = cfg.cableados[0]!;
    const ids = new Set(puntosBanco(d11).map((p) => p.id));
    for (const p of cfg.puntos) expect(ids.has(p.id), p.id).toBe(true);
  });

  it('nombres cortos', () => {
    expect(nombreCorto('F2:96')).toBe('-F2:96');
    expect(nombreCorto('pot:L2:Q1')).toBe('-Q1:4 (L2)');
    expect(nombreCorto('pot:L3')).toBe('red L3');
    expect(nombreCorto('pot:V1')).toBe('-M1:V1');
    expect(nombreCorto('{3}')).toBe('{3}');
  });

  it('un par de puntos es el mismo sin importar el orden ni el borne del mismo nodo', () => {
    expect(clavePar(cfg.principal, 'S1:11', 'N')).toBe(clavePar(cfg.principal, 'N', '{2}'));
    expect(clavePar(cfg.principal, 'K1:A1', 'N')).not.toBe(clavePar(cfg.principal, '{4}', 'N'));
  });
});

describe('opciones del diagnóstico', () => {
  const ops = opcionesDx(cfg.principal);

  it('valores únicos y cada tipo válido para su objetivo', () => {
    expect(new Set(ops.map((o) => o.valor)).size).toBe(ops.length);
    for (const o of ops) for (const t of o.tipos) expect(validarFalla(cfg.principal, o.objetivo, t), `${o.valor} ${t}`).toBeNull();
  });

  it('cada falla del catálogo se puede elegir exactamente', () => {
    for (const f of cfg.fallas) expect(ops.some((o) => o.objetivo === f.objetivo && o.tipos.includes(f.tipo)), f.id).toBe(true);
  });

  it('la bobina y los contactos principales de -K1 son opciones distintas', () => {
    expect(ops.find((o) => o.valor === 'K1|carga')?.tipos).toEqual(['bobina-abierta']);
    expect(ops.find((o) => o.valor === 'K1|principales')?.tipos).toEqual(['contacto-soldado', 'contacto-abierto']);
  });

  it('todos los bornes aparecen (no se delata cuál tiene falla)', () => {
    const bornes = ops.filter((o) => o.tipos.length === 1 && o.tipos[0] === 'cable-abierto' && /:[\dAX]/.test(o.valor));
    expect(bornes.length).toBeGreaterThanOrEqual(20);
  });
});
