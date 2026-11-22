import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { existsSync } from 'node:fs';
import {
  moduloSchema, leccionSchema, practicaSchema, quizSchema, glosarioSchema, fichaSchema,
  serieEjerciciosSchema, casoSchema, simuladorSchema, calculadoraSchema, enlacesSchema, paginaSchema, tablaSchema,
} from './lib/content/schemas.ts';
import { stripNum } from './lib/content/ids.ts';

const CURSOS = './src/content/cursos';
const sinIndice = (entry: string, archivo: string) =>
  entry.replace(new RegExp(`/${archivo.replace('.', '\\.')}$`), '').split('/').map(stripNum).join('/');

const modulos = defineCollection({
  loader: glob({ base: CURSOS, pattern: '[0-9][0-9]-*/modulo.mdx', generateId: ({ entry }) => stripNum(entry.split('/')[0]!) }),
  schema: moduloSchema,
});

/** id = «<modulo>/<leccion>», p. ej. «control/arranque-directo-con-retencion». */
const lecciones = defineCollection({
  loader: glob({ base: CURSOS, pattern: '[0-9][0-9]-*/[0-9][0-9]-*/index.mdx', generateId: ({ entry }) => sinIndice(entry, 'index.mdx') }),
  schema: leccionSchema,
});

/** id idéntico al de la lección. */
const quizzes = defineCollection({
  loader: glob({ base: CURSOS, pattern: '[0-9][0-9]-*/[0-9][0-9]-*/quiz.yaml', generateId: ({ entry }) => sinIndice(entry, 'quiz.yaml') }),
  schema: quizSchema,
});

/** id = slug de la práctica, p. ej. «p10-arranque-directo-con-retencion». */
const practicas = defineCollection({
  loader: glob({ base: './src/content/practicas', pattern: '*/index.mdx', generateId: ({ entry }) => entry.split('/')[0]! }),
  schema: practicaSchema,
});

const glosario = defineCollection({
  loader: glob({ base: './src/content/glosario', pattern: '*.md' }),
  schema: glosarioSchema,
});

const fichas = defineCollection({
  loader: glob({ base: './src/content/fichas', pattern: '*/index.mdx', generateId: ({ entry }) => entry.split('/')[0]! }),
  schema: fichaSchema,
});

/** id = «<modulo>/serie-a». */
const ejercicios = defineCollection({
  loader: glob({ base: './src/content/ejercicios', pattern: '[0-9][0-9]-*/serie-[abc].mdx', generateId: ({ entry }) => entry.replace(/\.mdx$/, '').split('/').map(stripNum).join('/') }),
  schema: serieEjerciciosSchema,
});

const casos = defineCollection({
  loader: glob({ base: './src/content/casos', pattern: '*/index.mdx', generateId: ({ entry }) => entry.split('/')[0]! }),
  schema: casoSchema,
});

const simuladores = defineCollection({
  loader: glob({ base: './src/content/simuladores', pattern: '*.mdx' }),
  schema: simuladorSchema,
});

const calculadoras = defineCollection({
  loader: glob({ base: './src/content/calculadoras', pattern: '*.mdx' }),
  schema: calculadoraSchema,
});

/** Mientras no exista src/content/enlaces/ la colección queda vacía (sin aviso del cargador). */
const ENLACES = './src/content/enlaces';
const enlaces = defineCollection({
  loader: existsSync(ENLACES) ? glob({ base: ENLACES, pattern: '*.yaml' }) : { name: 'enlaces-sin-archivos', load: async () => {} },
  schema: enlacesSchema,
});

const paginas = defineCollection({
  loader: glob({ base: './src/content/paginas', pattern: '*.mdx' }),
  schema: paginaSchema,
});

const tablas = defineCollection({
  loader: glob({ base: './src/data/tablas', pattern: '*.json' }),
  schema: tablaSchema,
});

export const collections = {
  modulos, lecciones, quizzes, practicas, glosario, fichas, ejercicios, casos,
  simuladores, calculadoras, enlaces, paginas, tablas,
};
