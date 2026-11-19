/**
 * Render de <Quiz> con la Container API de Astro (sin build). El motor de esquemas se inyecta con la
 * prop `renderEsquema`, así la prueba no depende de src/lib/ladder/index.ts (lo entrega otro agente).
 * Quiz.astro carga ese motor con import.meta.glob: si no existe, solo falla un quiz con «encontrar-falla».
 */
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { quizSchema, type Quiz as DatosQuiz } from '../content/schemas.ts';

const hayLadder = existsSync(new URL('../ladder/index.ts', import.meta.url));

const renderEsquema = (codigo: string) =>
  `<svg class="iec" viewBox="0 0 100 100" role="img"><title>esquema</title><g data-el="K1:13-14"><path d="M0 0h10"/></g><g data-load="K1"><circle cx="5" cy="5" r="4"/></g><desc>${codigo.length}</desc></svg>`;

const quiz = quizSchema.parse({
  aprobacion: 0.8,
  preguntas: [
    {
      id: 'p01', tipo: 'opcion-unica', enunciado: '¿Qué hace **-K1 (13-14)**?', explicacion: 'Mantiene la bobina: $I = 12,5\\,\\text{A}$.',
      opciones: [
        { texto: 'Mantiene la bobina', correcta: true, retro: 'Sí: retención.' },
        { texto: 'Protege', retro: 'Eso es -F2.' },
        { texto: 'Enciende -H1', retro: 'Va por 43-44.' },
      ],
    },
    {
      id: 'p02', tipo: 'opcion-multiple', enunciado: '¿Cuáles son NC?', explicacion: '…',
      opciones: [
        { texto: '11-12', correcta: true, retro: 'NC' },
        { texto: '13-14', retro: 'NA' },
        { texto: '95-96', correcta: true, retro: 'NC' },
      ],
    },
    { id: 'p03', tipo: 'verdadero-falso', repasoDe: 'M1-L03', enunciado: 'Dos hilos rearranca solo.', explicacion: '…', respuesta: true, retroFalso: 'Revisa.' },
    {
      id: 'p04', tipo: 'numerica', enunciado: '1500 W a 120 V', explicacion: 'I = P/V',
      respuesta: { valor: 12.5, unidad: 'A' }, verificar: { expr: '1500/120' },
      erroresComunes: [{ valor: 0.08, retro: 'Dividiste V entre P.' }],
    },
    { id: 'p05', tipo: 'ordenar', enunciado: 'Ordena', explicacion: '…', elementos: ['Se cierra -S2', 'Se energiza $K_1$', 'Cierra 13-14'] },
    {
      id: 'p06', tipo: 'relacionar', enunciado: 'Relaciona', explicacion: '…',
      pares: [{ izquierda: 'A1-A2', derecha: 'Bobina' }, { izquierda: '95-96', derecha: 'NC del térmico' }, { izquierda: '97-98', derecha: 'NA del térmico' }],
    },
    {
      id: 'p07', tipo: 'encontrar-falla', enunciado: '¿Qué falla?', explicacion: '…', sintoma: 'Solo marcha con -S2 pulsado.',
      esquema: 'K1 = contactor\nvia: K1[13-14] K1',
      candidatos: [
        { id: 'S1:11-12', etiqueta: '-S1 (11-12)', retro: 'No.' },
        { id: 'K1:13-14', etiqueta: '-K1 (13-14) y su cableado', correcta: true, retro: 'Sí.' },
        { id: 'K1', etiqueta: 'Bobina -K1 <A1-A2>', retro: 'No.' },
      ],
    },
  ],
});

async function render(datos: DatosQuiz = quiz, extra: Record<string, unknown> = { renderEsquema }) {
  const { default: Quiz } = await import('../../components/quiz/Quiz.astro');
  const c = await AstroContainer.create();
  return c.renderToString(Quiz, { props: { quiz: datos, leccionId: 'control/arranque-directo-con-retencion', ...extra } });
}

/** El mismo quiz sin la pregunta «encontrar-falla» (p07) y con una numérica de desfase negativo. */
const sinFalla = quizSchema.parse({
  aprobacion: 0.8,
  preguntas: [
    ...quiz.preguntas.filter((p) => p.tipo !== 'encontrar-falla'),
    {
      id: 'p08', tipo: 'numerica', enunciado: 'Desfase con $\\cos\\varphi = 0,8$ inductivo', explicacion: '…',
      respuesta: { valor: -36.87, unidad: '°', tolerancia: { abs: 0.5 } }, verificar: { expr: '-deg(acos(0.8))' },
    },
  ],
});

describe('<Quiz> sin motor de esquemas', () => {
  it('un quiz sin «encontrar-falla» se renderiza aunque src/lib/ladder/index.ts no exista', async () => {
    const html = await render(sinFalla, {});
    expect(html.match(/<fieldset/g)?.length).toBe(7);
    expect(html).not.toContain('quiz-esquema');
  });

  it.skipIf(hayLadder)('«encontrar-falla» sin motor: error claro que nombra la lección y la pregunta', async () => {
    await expect(render(quiz, {})).rejects.toThrow(
      /Quiz «control\/arranque-directo-con-retencion» p07: «encontrar-falla» necesita el motor de esquemas \(src\/lib\/ladder\/index\.ts\)/,
    );
  });

  it('error del DSL: lo envuelve con la lección y la pregunta', async () => {
    const roto = () => {
      throw new Error('línea 2: falta la carga');
    };
    await expect(render(quiz, { renderEsquema: roto })).rejects.toThrow(/p07: el esquema no compila: línea 2: falta la carga/);
  });

  it('error del DSL devuelto (renderEsquema de ladder no lanza): también falla con línea y mensaje', async () => {
    const conErrores = () => ({ svg: '<svg></svg>', errores: [{ linea: 3, columna: 1, mensaje: 'falta la carga' }] });
    await expect(render(quiz, { renderEsquema: conErrores })).rejects.toThrow(/p07: el esquema no compila: línea 3: falta la carga/);
  });
});

describe('<Quiz> numérica: signo y ayuda', () => {
  it('botón ± (solo con JS) para magnitudes con signo; nunca para una corriente positiva', async () => {
    const html = await render(sinFalla, {});
    expect(html.match(/data-signo/g)?.length).toBe(1);
    expect(html).toMatch(/<button type="button" class="quiz-signo quiz-js" data-signo aria-controls="[^"]+-p08-n" hidden>\s*±<span class="visually-hidden"> Cambiar signo<\/span>\s*<\/button>/);
    expect(html).toContain('Para un valor negativo, pulsa ± o escribe el signo menos.');
  });

  it('la ayuda no da por hecho que el teclado tenga letras', async () => {
    const html = await render(sinFalla, {});
    expect(html).not.toContain('prefijos');
    expect(html).toContain('Usa coma decimal, por ejemplo 12,5\u00A0A. No hace falta escribir la unidad.');
  });
});

describe('<Quiz>', () => {
  it('renderiza las 7 preguntas con fieldset/legend', async () => {
    const html = await render();
    expect(html).toContain('<quiz-leccion');
    expect(html.match(/<fieldset/g)?.length).toBe(7);
    expect(html.match(/<legend/g)?.length).toBe(7);
    expect(html).toContain('Pregunta 1 de 7');
    expect(html).toContain('Para aprobar necesitas 6 de 7');
    expect(html).toContain('<strong><span class="nw">-K1</span> (<span class="nw">13-14</span>)</strong>');
  });

  it('controles nativos por tipo', async () => {
    const html = await render();
    expect(html.match(/type="radio"/g)?.length).toBe(3 + 2 + 3); // única + V/F + falla
    expect(html.match(/type="checkbox"/g)?.length).toBe(3);
    expect(html).toContain('inputmode="decimal"');
    expect(html).toContain('<span class="quiz-unidad" aria-hidden="true">A</span>');
    expect(html).toContain('Tu respuesta en A');
    expect(html.match(/data-mover="-1"/g)?.length).toBe(3);
    expect(html).toContain('aria-label="Subir: Se energiza K₁"');
    expect(html.match(/<select/g)?.length).toBe(3);
    expect(html).toContain('data-el="K1:13-14"');
  });

  it('etiqueta «Repaso» y esquema de encontrar-falla', async () => {
    const html = await render();
    expect(html).toContain('Repaso · M1-L03');
    expect(html).toContain('<g data-el="K1:13-14">');
    expect(html).toContain('Bobina -K1 &lt;A1-A2&gt;');
  });

  it('respuestas sin JS: <details> por pregunta, ignoradas por Pagefind', async () => {
    const html = await render();
    expect(html.match(/<details class="quiz-respuesta" data-pagefind-ignore/g)?.length).toBe(7);
    expect(html.match(/<summary>Ver respuesta<\/summary>/g)?.length).toBe(7);
    expect(html).toContain('Respuesta correcta:</strong> Mantiene la bobina');
    expect(html).toContain('12,5 A');
    expect(html).toContain('se acepta ±2 %');
    expect(html).toContain('Si obtuviste 0,08 A:');
    expect(html).toContain('data-retro="1"');
    expect(html).toContain('class="katex"');
  });

  it('los controles que dependen de JS empiezan ocultos', async () => {
    const html = await render();
    expect(html).toMatch(/<div class="quiz-acciones quiz-js" hidden>/);
    expect(html).toMatch(/<span class="quiz-orden-btns quiz-js" hidden>/);
  });

  it('incluye la clave de corrección como JSON escapado', async () => {
    const html = await render();
    const m = /<script type="application\/json" class="quiz-datos">(.*?)<\/script>/s.exec(html);
    expect(m).not.toBeNull();
    const datos = JSON.parse(m![1]!);
    expect(datos.leccionId).toBe('control/arranque-directo-con-retencion');
    expect(datos.preguntas).toHaveLength(7);
    expect(datos.preguntas[0]).toEqual({
      id: 'p01', semilla: 'control/arranque-directo-con-retencion:p01', clave: { tipo: 'opcion-unica', n: 3, correctas: [0] },
    });
    expect(m![1]).not.toContain('<');
  });

  it('ids únicos', async () => {
    const html = await render();
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((x) => x[1]);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
