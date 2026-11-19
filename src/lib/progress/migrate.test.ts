import { describe, expect, it } from 'vitest';
import { PREFIJO_SIMULADOR, aplicarRenombres, migrar, renombresDesdeRedirects } from './migrate.ts';
import { CLAVE, createStore, vacio } from './store.ts';
import type { AlmacenProgreso, ProgresoV1 } from './store.ts';

class Memoria implements AlmacenProgreso {
  m = new Map<string, string>();
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
}
const ahora = () => '2026-11-18T12:00:00.000Z';

describe('migrar', () => {
  it('v1 queda igual', () => {
    const d = { v: 1, lecciones: {} };
    expect(migrar(d)).toEqual({ ok: true, datos: d });
  });
  it('v0 (sin campo v) pasa a v1', () => {
    expect(migrar({ lecciones: { 'a/b': { visitada: '2026-01-01' } } })).toEqual({
      ok: true,
      datos: { v: 1, lecciones: { 'a/b': { visitada: '2026-01-01' } } },
    });
  });
  it('rechaza versiones futuras, no enteras o datos que no son objeto', () => {
    expect(migrar({ v: 2, lecciones: {} })).toEqual({ ok: false, error: 'futura' });
    expect(migrar({ v: 1.5, lecciones: {} })).toEqual({ ok: false, error: 'version' });
    expect(migrar({ v: -1 })).toEqual({ ok: false, error: 'version' });
    expect(migrar('x')).toEqual({ ok: false, error: 'formato' });
    expect(migrar(null)).toEqual({ ok: false, error: 'formato' });
  });
  it('sin paso de migración registrado → error de versión', () => {
    expect(migrar({ v: 1, lecciones: {} }, 3)).toEqual({ ok: false, error: 'version' });
  });
});

describe('renombres de ids', () => {
  const base: ProgresoV1 = {
    v: 1,
    lecciones: {
      'control/viejo': { visitada: '2026-02-01T00:00:00Z', completada: '2026-02-02T00:00:00Z', quiz: { mejor: 0.5, intentos: 1, ultima: '2026-02-02T00:00:00Z' } },
      'control/nuevo': { visitada: '2026-03-01T00:00:00Z', quiz: { mejor: 0.9, intentos: 2, ultima: '2026-03-01T00:00:00Z' } },
      'control/otro': { visitada: '2026-03-01T00:00:00Z' },
    },
    practicas: { 'p01-viejo': { visitada: '2026-01-01T00:00:00Z' } },
    ultima: { id: 'control/viejo', url: '/cursos/control/viejo/', titulo: 'Viejo', at: '2026-02-02T00:00:00Z' },
  };

  it('mueve y combina entradas, y corrige «ultima»', () => {
    const r = aplicarRenombres(base, { 'control/viejo': 'control/nuevo', 'p01-viejo': 'p01-nuevo' });
    expect(Object.keys(r.lecciones).sort()).toEqual(['control/nuevo', 'control/otro']);
    expect(r.lecciones['control/nuevo']).toEqual({
      visitada: '2026-02-01T00:00:00Z',
      completada: '2026-02-02T00:00:00Z',
      quiz: { mejor: 0.9, intentos: 2, ultima: '2026-03-01T00:00:00Z' },
    });
    expect(Object.keys(r.practicas!)).toEqual(['p01-nuevo']);
    expect(r.ultima).toMatchObject({ id: 'control/nuevo', url: '/cursos/control/nuevo/', titulo: 'Viejo' });
  });

  it('sigue cadenas y no cae en ciclos', () => {
    const r = aplicarRenombres(base, { 'control/otro': 'control/b', 'control/b': 'control/c' });
    expect(r.lecciones['control/c']).toBeDefined();
    expect(() => aplicarRenombres(base, { 'control/otro': 'control/b', 'control/b': 'control/otro' })).not.toThrow();
  });

  it('ignora destinos inválidos', () => {
    const r = aplicarRenombres(base, { 'control/otro': '__proto__' });
    expect(r.lecciones['control/otro']).toBeDefined();
  });

  it('desde el mapa de redirecciones de Astro', () => {
    expect(renombresDesdeRedirects({
      '/cursos/control/viejo/': '/cursos/control/nuevo/',
      '/cursos/control/viejo2': { destination: '/cursos/maquinas/nuevo2/', status: 301 },
      '/practicas/p01-viejo/': '/practicas/p01-nuevo/',
      '/cursos/control/ejercicios/': '/cursos/control/serie/',
      '/acerca/': '/sobre/',
    })).toEqual({
      'control/viejo': 'control/nuevo',
      'control/viejo2': 'maquinas/nuevo2',
      'p01-viejo': 'p01-nuevo',
    });
  });

  it('renombra simuladores desde redirecciones y combina con la regla de `combinar`', () => {
    const ren = renombresDesdeRedirects({
      '/simuladores/viejo/': '/simuladores/nuevo/',
      '/simuladores/otro': { destination: '/simuladores/mas-nuevo/', status: 301 },
      '/simuladores/mezcla/': '/cursos/control/mezcla/',
    });
    expect(ren).toEqual({ [`${PREFIJO_SIMULADOR}viejo`]: `${PREFIJO_SIMULADOR}nuevo`, [`${PREFIJO_SIMULADOR}otro`]: `${PREFIJO_SIMULADOR}mas-nuevo` });

    const solo = aplicarRenombres({ v: 1, lecciones: {}, simuladores: { viejo: { diagnosticos: 3, aciertos: 2 } } }, ren);
    expect(solo.simuladores).toEqual({ nuevo: { diagnosticos: 3, aciertos: 2 } });

    const ambos = aplicarRenombres({
      v: 1,
      lecciones: { 'control/x': { visitada: '2026-01-01T00:00:00Z' } },
      simuladores: { viejo: { diagnosticos: 3, aciertos: 2 }, nuevo: { diagnosticos: 3, aciertos: 1 }, quieto: { diagnosticos: 1, aciertos: 1 } },
    }, ren);
    expect(ambos.simuladores).toEqual({ nuevo: { diagnosticos: 3, aciertos: 2 }, quieto: { diagnosticos: 1, aciertos: 1 } });
    expect(Object.keys(ambos.lecciones)).toEqual(['control/x']);
  });

  it('los renombres de simuladores no tocan lecciones ni prácticas, y viceversa', () => {
    const p: ProgresoV1 = {
      v: 1,
      lecciones: { 'control/viejo': { visitada: '2026-01-01T00:00:00Z' } },
      simuladores: { viejo: { diagnosticos: 1, aciertos: 0 } },
    };
    const r = aplicarRenombres(p, { [`${PREFIJO_SIMULADOR}viejo`]: `${PREFIJO_SIMULADOR}nuevo`, 'control/viejo': 'control/nuevo', viejo: 'otro' });
    expect(Object.keys(r.lecciones)).toEqual(['control/nuevo']);
    expect(Object.keys(r.simuladores!)).toEqual(['nuevo']);
    // Destino de otro tipo o inválido: se conserva el id.
    const raro = aplicarRenombres(p, { [`${PREFIJO_SIMULADOR}viejo`]: 'control/x', 'control/viejo': `${PREFIJO_SIMULADOR}y` });
    expect(Object.keys(raro.simuladores!)).toEqual(['viejo']);
    expect(Object.keys(raro.lecciones)).toEqual(['control/viejo']);
  });

  it('el store aplica los renombres al cargar', () => {
    const mem = new Memoria();
    mem.setItem(CLAVE, JSON.stringify(base));
    const s = createStore(mem, ahora, { renombrar: (p) => aplicarRenombres(p, { 'control/viejo': 'control/nuevo' }) });
    expect(s.completada('control/nuevo')).toBe(true);
    expect(s.entrada('control/viejo')).toBeUndefined();
  });
});

describe('claves anteriores', () => {
  it('lee una vez la clave anterior, la copia a la actual y la retira', () => {
    const mem = new Memoria();
    mem.setItem('js:progreso:v0', JSON.stringify({ lecciones: { 'a/b': { visitada: '2026-01-01', completada: '2026-01-02' } } }));
    const s = createStore(mem, ahora, { anteriores: ['js:progreso:v0'] });
    expect(s.completada('a/b')).toBe(true);
    expect(JSON.parse(mem.getItem(CLAVE)!).v).toBe(1);
    expect(mem.getItem('js:progreso:v0')).toBeNull();
    s.reiniciar();
    expect(createStore(mem, ahora, { anteriores: ['js:progreso:v0'] }).leer()).toEqual(vacio());
  });

  it('la clave actual tiene prioridad', () => {
    const mem = new Memoria();
    mem.setItem(CLAVE, JSON.stringify({ v: 1, lecciones: { 'x/y': { visitada: '2026-05-01' } } }));
    mem.setItem('js:progreso:v0', JSON.stringify({ lecciones: { 'a/b': { visitada: '2026-01-01' } } }));
    const s = createStore(mem, ahora, { anteriores: ['js:progreso:v0'] });
    expect(Object.keys(s.leer().lecciones)).toEqual(['x/y']);
  });
});
