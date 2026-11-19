import { describe, expect, it } from 'vitest';
import { ErrorVerificacion, normalizarVerificar, verificarCalculos } from './verificar.ts';

describe('verificarCalculos', () => {
  it('acepta un objeto o una lista y devuelve lo verificado', () => {
    expect(verificarCalculos('Calentador', { expr: '1500/120', esperado: 12.5 })).toEqual([
      { expr: '1500/120', esperado: 12.5, obtenido: 12.5 },
    ]);
    const r = verificarCalculos('Calentador', [
      { expr: '1500/120', esperado: 12.5 },
      { expr: '120^2/1500', esperado: 9.6 },
    ]);
    expect(r).toHaveLength(2);
  });

  it('sin verificar → lista vacía', () => {
    expect(verificarCalculos('x', undefined)).toEqual([]);
    expect(verificarCalculos('x', [])).toEqual([]);
  });

  it('tolerancia relativa por defecto 0,5 %; tol y abs opcionales', () => {
    expect(() => verificarCalculos('x', { expr: 'sqrt(3)*480*40*0.85/1000', esperado: 28.3 })).not.toThrow();
    expect(() => verificarCalculos('x', { expr: '3500/240', esperado: 14.6 })).not.toThrow();
    expect(() => verificarCalculos('x', { expr: '1/12', esperado: 0.08 })).toThrow(ErrorVerificacion);
    expect(() => verificarCalculos('x', { expr: '1/12', esperado: 0.08, tol: 0.05 })).not.toThrow();
    expect(() => verificarCalculos('x', { expr: '1/12', esperado: 0.08, abs: 0.005 })).not.toThrow();
  });

  it('falla con un mensaje que nombra componente, título y expresión', () => {
    expect(() => verificarCalculos('Corriente del horno', { expr: '1500/120', esperado: 12 })).toThrow(
      /<EjemploResuelto> «Corriente del horno»: verificar: «1500\/120» = 12\.5 pero el texto dice 12/,
    );
    expect(() =>
      verificarCalculos('EJ-M1-001', { expr: '1500/120', esperado: 12 }, { componente: 'Ejercicio' }),
    ).toThrow(/<Ejercicio> «EJ-M1-001»/);
  });

  it('indica qué entrada falla en una lista', () => {
    expect(() =>
      verificarCalculos('t', [
        { expr: '1+1', esperado: 2 },
        { expr: '2+2', esperado: 5 },
      ]),
    ).toThrow(/verificar #2/);
  });

  it('expresión inválida → error claro', () => {
    expect(() => verificarCalculos('t', { expr: '1500,5/120', esperado: 12.5 })).toThrow(/expresión inválida «1500,5\/120»/);
    expect(() => verificarCalculos('t', { expr: 'foo(2)', esperado: 2 })).toThrow(/Función desconocida/);
  });

  it('en Ejercicio el esperado por defecto es respuesta.valor', () => {
    expect(verificarCalculos('EJ', { expr: '1500/120' }, { esperadoPorDefecto: 12.5, componente: 'Ejercicio' })[0]?.obtenido).toBe(12.5);
    expect(() => verificarCalculos('EJ', { expr: '1500/120' }, { esperadoPorDefecto: 13 })).toThrow(ErrorVerificacion);
  });

  it('sin esperado y sin defecto → error', () => {
    expect(() => verificarCalculos('t', { expr: '1+1' })).toThrow(/falta «esperado»/);
  });

  it('acepta números escritos como texto (coma o punto)', () => {
    expect(() => verificarCalculos('t', { expr: '1500/120', esperado: '12,5' })).not.toThrow();
    expect(() => verificarCalculos('t', { expr: '1500/120', esperado: '12.5', tol: '0.01' })).not.toThrow();
  });
});

describe('normalizarVerificar', () => {
  it('valida la forma de cada entrada', () => {
    expect(() => normalizarVerificar([{}], 'x')).toThrow(/falta «expr»/);
    expect(() => normalizarVerificar(['1+1'], 'x')).toThrow(/debe ser un objeto/);
    expect(() => normalizarVerificar({ expr: '1', esperado: 1, tol: 5 }, 'x')).toThrow(/«tol» es relativa/);
    expect(() => normalizarVerificar({ expr: '1', esperado: 'abc' }, 'x')).toThrow(/no es un número/);
    expect(normalizarVerificar({ expr: '1', esperado: 1, abs: 0.1 }, 'x')).toEqual([{ expr: '1', esperado: 1, abs: 0.1 }]);
  });
});
