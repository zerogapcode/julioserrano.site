import { describe, expect, it } from 'vitest';
import { lista, plural, resumenImportacion } from './resumen.ts';
import { validarImportacion } from './store.ts';

describe('plural y lista', () => {
  it('concuerda en número', () => {
    expect(plural(1, 'lección', 'lecciones')).toBe('1 lección');
    expect(plural(0, 'lección', 'lecciones')).toBe('0 lecciones');
    expect(plural(3, 'lección', 'lecciones')).toBe('3 lecciones');
  });
  it('une con comas e «y»', () => {
    expect(lista([])).toBe('');
    expect(lista(['a'])).toBe('a');
    expect(lista(['a', 'b'])).toBe('a y b');
    expect(lista(['a', 'b', 'c'])).toBe('a, b y c');
  });
});

describe('resumenImportacion', () => {
  it('cuenta lecciones, prácticas y diagnósticos', () => {
    expect(resumenImportacion({
      v: 1,
      lecciones: {
        'a/b': { visitada: '2026-01-01T00:00:00Z', completada: '2026-01-02T00:00:00Z' },
        'a/c': { visitada: '2026-01-01T00:00:00Z' },
      },
      practicas: { 'p01-x': { visitada: '2026-01-01T00:00:00Z' } },
      simuladores: { s1: { diagnosticos: 2, aciertos: 1 }, s2: { diagnosticos: 1, aciertos: 1 } },
    })).toBe('El archivo trae 2 lecciones (1 completada), 1 práctica (0 completadas) y 3 diagnósticos de simulador.');
  });

  it('un archivo con solo prácticas y simuladores no parece vacío', () => {
    const r = validarImportacion(JSON.stringify({
      sitio: 'julioserrano.site',
      v: 1,
      lecciones: {},
      practicas: { 'p02-y': { visitada: '2026-01-01T00:00:00Z', completada: '2026-01-03T00:00:00Z' } },
      simuladores: { s1: { diagnosticos: 1, aciertos: 0 } },
    }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(resumenImportacion(r.datos)).toBe('El archivo trae 1 práctica (1 completada) y 1 diagnóstico de simulador.');
  });

  it('avisa cuando el archivo no trae nada', () => {
    expect(resumenImportacion({ v: 1, lecciones: {} })).toMatch(/^El archivo no trae lecciones, prácticas ni diagnósticos/);
  });
});
