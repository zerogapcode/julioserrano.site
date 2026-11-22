import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { quizSchema, type Pregunta } from '../content/schemas.ts';
import { calificar, calificarTotal, claveDe, type Clave } from './grade.ts';

/** Quiz de ejemplo con los 7 tipos, validado con el esquema real (aplica valores por defecto). */
const quiz = quizSchema.parse({
  preguntas: [
    {
      id: 'p01', tipo: 'opcion-unica', enunciado: '¿Qué hace -K1 (13-14)?', explicacion: 'Retención.',
      opciones: [
        { texto: 'Mantiene la bobina', correcta: true, retro: 'Sí.' },
        { texto: 'Protege', retro: 'No.' },
        { texto: 'Enciende -H1', retro: 'No.' },
      ],
    },
    {
      id: 'p02', tipo: 'opcion-multiple', enunciado: '¿Cuáles son NC?', explicacion: '…',
      opciones: [
        { texto: '11-12', correcta: true, retro: 'NC' },
        { texto: '13-14', retro: 'NA' },
        { texto: '95-96', correcta: true, retro: 'NC' },
        { texto: '97-98', retro: 'NA' },
      ],
    },
    { id: 'p03', tipo: 'verdadero-falso', enunciado: 'El mando de dos hilos rearranca solo.', explicacion: '…', respuesta: true },
    {
      id: 'p04', tipo: 'numerica', enunciado: '1500 W a 120 V', explicacion: 'I = P/V',
      respuesta: { valor: 12.5, unidad: 'A' }, verificar: { expr: '1500/120' },
      erroresComunes: [{ valor: 0.08, retro: 'Dividiste V entre P.' }],
    },
    { id: 'p05', tipo: 'ordenar', enunciado: 'Ordena', explicacion: '…', elementos: ['uno', 'dos', 'tres', 'cuatro'] },
    {
      id: 'p06', tipo: 'relacionar', enunciado: 'Relaciona', explicacion: '…',
      pares: [{ izquierda: 'A1-A2', derecha: 'Bobina' }, { izquierda: '95-96', derecha: 'NC térmico' }, { izquierda: '97-98', derecha: 'NA térmico' }],
    },
    {
      id: 'p07', tipo: 'encontrar-falla', enunciado: '¿Qué falla?', explicacion: '…', sintoma: 'Solo marcha con -S2 pulsado.',
      esquema: 'K1 = contactor\nvia: K1[13-14] K1',
      candidatos: [
        { id: 'S1:11-12', etiqueta: '-S1 (11-12)', retro: 'No.' },
        { id: 'K1:13-14', etiqueta: '-K1 (13-14)', correcta: true, retro: 'Sí.' },
        { id: 'K1', etiqueta: 'Bobina -K1', retro: 'No.' },
      ],
    },
  ],
});
const P = Object.fromEntries(quiz.preguntas.map((p) => [p.id, p])) as Record<string, Pregunta>;
const K = (id: string): Clave => claveDe(P[id]!);

describe('claveDe', () => {
  it('construye claves compactas', () => {
    expect(K('p01')).toEqual({ tipo: 'opcion-unica', n: 3, correctas: [0] });
    expect(K('p02')).toEqual({ tipo: 'opcion-multiple', n: 4, correctas: [0, 2] });
    expect(K('p03')).toEqual({ tipo: 'verdadero-falso', respuesta: true });
    expect(K('p04')).toEqual({
      tipo: 'numerica',
      respuesta: { valor: 12.5, unidad: 'A', tolerancia: { rel: 0.02 }, decimales: 1 },
      errores: [{ valor: 0.08 }],
    });
    expect(K('p05')).toEqual({ tipo: 'ordenar', n: 4 });
    expect(K('p06')).toEqual({ tipo: 'relacionar', n: 3 });
    expect(K('p07')).toEqual({ tipo: 'encontrar-falla', n: 3, correctas: [1] });
  });
  it('es serializable (va como JSON a la página)', () => {
    for (const p of quiz.preguntas) expect(JSON.parse(JSON.stringify(claveDe(p)))).toEqual(claveDe(p));
  });
});

describe('opcion-unica y encontrar-falla', () => {
  it('correcta', () => {
    expect(calificar(K('p01'), [0])).toMatchObject({ completa: true, correcta: true, marcas: { 0: 'bien' } });
    expect(calificar(K('p07'), [1])).toMatchObject({ correcta: true, marcas: { 1: 'bien' } });
  });
  it('incorrecta: marca la elegida y la correcta omitida', () => {
    const r = calificar(K('p01'), [2]);
    expect(r).toMatchObject({ completa: true, correcta: false });
    expect(r.marcas).toEqual({ 0: 'omitida', 2: 'mal' });
  });
  it('sin respuesta no cuenta', () => {
    expect(calificar(K('p01'), [])).toMatchObject({ completa: false, mensaje: 'Elige una opción antes de comprobar.' });
    expect(calificar(K('p07'), null)).toMatchObject({ completa: false });
  });
});

describe('opcion-multiple', () => {
  it('exige el conjunto exacto', () => {
    expect(calificar(K('p02'), [2, 0]).correcta).toBe(true);
    const parcial = calificar(K('p02'), [0]);
    expect(parcial.correcta).toBe(false);
    expect(parcial.mensaje).toBe('Marcaste 1 de 2 correctas.');
    expect(parcial.marcas).toEqual({ 0: 'bien', 2: 'omitida' });
    const sobra = calificar(K('p02'), [0, 1, 2]);
    expect(sobra.correcta).toBe(false);
    expect(sobra.mensaje).toBe('Marcaste 2 de 2 correctas y 1 incorrecta.');
    expect(calificar(K('p02'), [1, 3]).mensaje).toBe('Marcaste 0 de 2 correctas y 2 incorrectas.');
    expect(calificar(K('p02'), []).mensaje).toBe('Marca al menos una opción antes de comprobar.');
  });
});

describe('verdadero-falso', () => {
  it('califica y marca (0 = Verdadero, 1 = Falso)', () => {
    expect(calificar(K('p03'), true)).toMatchObject({ correcta: true, marcas: { 0: 'bien' } });
    expect(calificar(K('p03'), false)).toMatchObject({ correcta: false, marcas: { 1: 'mal', 0: 'omitida' } });
    expect(calificar(K('p03'), null)).toMatchObject({ completa: false, mensaje: 'Elige Verdadero o Falso antes de comprobar.' });
  });
});

describe('numerica', () => {
  it('delega en numeric.ts', () => {
    expect(calificar(K('p04'), '0,0125 kA')).toMatchObject({ correcta: true, completa: true });
    expect(calificar(K('p04'), '12,5 V')).toMatchObject({ completa: false, mensaje: 'Revisa la unidad: se esperaba A.' });
    expect(calificar(K('p04'), '0,08').numerica?.errorComun).toBe(0);
    expect(calificar(K('p04'), '13').numerica?.estado).toBe('cerca');
    expect(calificar(K('p04'), null)).toMatchObject({ completa: false });
  });
});

describe('ordenar', () => {
  it('correcto solo con el orden original', () => {
    expect(calificar(K('p05'), [0, 1, 2, 3])).toMatchObject({ correcta: true, mensaje: '' });
    const r = calificar(K('p05'), [1, 0, 2, 3]);
    expect(r.correcta).toBe(false);
    expect(r.mensaje).toBe('2 de 4 en su lugar.');
    expect(r.marcas).toEqual({ 0: 'mal', 1: 'mal', 2: 'bien', 3: 'bien' });
  });
  it('propiedad: correcta ⇔ permutación identidad', () => {
    fc.assert(
      fc.property(fc.shuffledSubarray([0, 1, 2, 3], { minLength: 4, maxLength: 4 }), (orden) => {
        const r = calificar(K('p05'), orden);
        expect(r.correcta).toBe(orden.every((v, i) => v === i));
        expect(Object.values(r.marcas).filter((m) => m === 'bien').length).toBe(orden.filter((v, i) => v === i).length);
      }),
    );
  });
});

describe('relacionar', () => {
  it('pares', () => {
    expect(calificar(K('p06'), [0, 1, 2]).correcta).toBe(true);
    const r = calificar(K('p06'), [0, 2, 1]);
    expect(r).toMatchObject({ correcta: false, mensaje: '1 de 3 pares correctos.' });
    expect(r.marcas).toEqual({ 0: 'bien', 1: 'mal', 2: 'mal' });
    expect(calificar(K('p06'), [0, null, 1])).toMatchObject({
      completa: false, mensaje: 'Relaciona todos los elementos antes de comprobar.',
    });
  });
});

describe('calificarTotal', () => {
  it('texto «5/6 · Aprobado»', () => {
    expect(calificarTotal(5, 6, 0.8)).toEqual({
      correctas: 5, total: 6, puntaje: 0.8333, necesarias: 5, aprobado: true, texto: '5/6 · Aprobado',
    });
    expect(calificarTotal(4, 6, 0.8)).toMatchObject({ aprobado: false, texto: '4/6 · No aprobado', necesarias: 5 });
  });
  it('límite exacto y casos extremos', () => {
    expect(calificarTotal(4, 5, 0.8).aprobado).toBe(true);
    expect(calificarTotal(7, 10, 0.7).aprobado).toBe(true); // 0.7 × 10 no debe dar 8 por error de coma flotante
    expect(calificarTotal(6, 6, 1).aprobado).toBe(true);
    expect(calificarTotal(0, 0, 0.8)).toMatchObject({ aprobado: false, puntaje: 0 });
  });
  it('propiedad: aprobado ⇔ puntaje ≥ aprobación', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 10 }), fc.integer({ min: 0, max: 10 }), fc.integer({ min: 50, max: 100 }), (n, c, a) => {
        const correctas = Math.min(c, n);
        const t = calificarTotal(correctas, n, a / 100);
        expect(t.aprobado).toBe(correctas * 100 >= a * n);
      }),
    );
  });
});
