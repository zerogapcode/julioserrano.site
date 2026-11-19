/**
 * Esquemas de contenido (zod) — ÚNICA fuente de verdad para frontmatter y datos.
 * Se usan desde src/content.config.ts, desde los tests (Vitest) y desde scripts/validar.ts.
 * No importar nada de `astro:content` aquí: debe funcionar fuera de Astro.
 */
import { z } from 'astro/zod';

/* ------------------------------------------------------------------ comunes */

export const ESTADOS = ['borrador', 'generado', 'aprobado'] as const;
/** borrador = aún no escrito (se muestra «Próximamente», sin página);
 *  generado = escrito y verificado por agentes (publicable, sujeto a retención);
 *  aprobado = revisado y aprobado por Julio Serrano. */
export const estado = z.enum(ESTADOS);
export const nivel = z.enum(['basico', 'intermedio', 'avanzado']);
export const fecha = z.coerce.date();

export const MODULOS = ['fundamentos', 'medicion', 'instalaciones', 'maquinas', 'control', 'seguridad'] as const;
export const moduloSlug = z.enum(MODULOS);

export const codigoLeccion = z.string().regex(/^M[1-6]-L\d\d$/, 'Código de lección: M<n>-L<nn>');
export const codigoPractica = z.string().regex(/^P\d\d$/, 'Código de práctica: P<nn>');
export const codigoFicha = z.string().regex(/^F\d\d$/, 'Código de ficha: F<nn>');
export const codigoSim = z.string().regex(/^SIM-\d\d$/);
export const codigoCalc = z.string().regex(/^C\d\d$/);
export const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'slug en minúsculas ASCII con guiones');

/** Texto obligatorio solo cuando el contenido ya no es borrador. */
function requiereSiPublicado<T extends z.ZodRawShape>(shape: T, campos: (keyof T & string)[]) {
  return z.object(shape).superRefine((d: any, ctx) => {
    if (d.estado === 'borrador') return;
    for (const c of campos) {
      const v = d[c];
      const vacio = v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
      if (vacio) ctx.addIssue({ code: 'custom', path: [c], message: `«${c}» es obligatorio cuando estado ≠ borrador` });
    }
  });
}

/* ------------------------------------------------------------------ módulos */

export const moduloSchema = z.object({
  numero: z.number().int().min(1).max(6),
  titulo: z.string().max(110),
  tituloCorto: z.string().max(32),
  descripcion: z.string().max(200),
  nivel: z.string().max(40),
  horas: z.number().positive(),
  objetivos: z.array(z.string()).max(6).default([]),
  icono: z.enum(['rayo', 'onda', 'tablero', 'motor', 'control', 'seguridad']),
  estado,
});

/* ------------------------------------------------------------------ lecciones */

export const herramientaRef = z.object({
  tipo: z.enum(['simulador', 'calculadora']),
  id: slug,
  retos: z.array(z.string()).default([]),
});

export const terminoClave = z.object({
  slug,
  /** Definición de una línea (≤ 30 palabras) para la caja «Términos clave». */
  definicion: z.string().max(260),
});

export const leccionSchema = requiereSiPublicado(
  {
    codigo: codigoLeccion,
    titulo: z.string().max(100),
    descripcion: z.string().max(180).default(''),
    nivel: nivel.default('basico'),
    duracionMin: z.number().int().min(5).max(90).default(30),
    lecturaMin: z.number().int().min(3).max(40).default(10),
    objetivos: z.array(z.string()).max(5).default([]),
    terminosClave: z.array(terminoClave).max(6).default([]),
    prerrequisitos: z.array(codigoLeccion).default([]),
    repasoDe: z.array(codigoLeccion).default([]),
    herramientas: z.array(herramientaRef).default([]),
    practicas: z.array(codigoPractica).default([]),
    fichas: z.array(codigoFicha).default([]),
    normas: z.array(z.string()).default([]),
    seguridadCritica: z.boolean().default(false),
    estado,
    actualizado: fecha,
    revisionTecnica: z
      .object({ revisor: z.string(), fecha, notas: z.string().optional() })
      .optional(),
  },
  ['descripcion', 'objetivos', 'terminosClave'],
);

/* ------------------------------------------------------------------ prácticas */

export const practicaSchema = requiereSiPublicado(
  {
    codigo: codigoPractica,
    titulo: z.string().max(110),
    descripcion: z.string().max(180).default(''),
    modulo: moduloSlug,
    nivel: nivel.default('intermedio'),
    duracionMin: z.number().int().min(15).max(480).default(90),
    modo: z.enum(['taller', 'taller-supervisado', 'simulador']).default('taller-supervisado'),
    prerrequisitos: z.array(z.union([codigoLeccion, codigoPractica])).default([]),
    lecciones: z.array(codigoLeccion).default([]),
    simuladores: z.array(slug).default([]),
    fichas: z.array(codigoFicha).default([]),
    seguridadCritica: z.boolean().default(true),
    estado,
    actualizado: fecha,
  },
  ['descripcion'],
);

/* ------------------------------------------------------------------ quiz */

const md = z.string().trim().min(1); // markdown en línea + $matemática$
export const tolerancia = z.union([
  z.object({ abs: z.number().positive() }),
  z.object({ rel: z.number().positive().max(0.2) }),
]);
/** Verificación automática: expresión aritmética segura (ver src/lib/calc/expr.ts). */
export const verificar = z.object({ expr: z.string().min(1) });

const preguntaBase = z.object({
  id: z.string().regex(/^p\d\d$/, 'id de pregunta: p01, p02…'),
  enunciado: md,
  explicacion: md,
  /** Código de la lección de la que viene si es pregunta de repaso espaciado. */
  repasoDe: codigoLeccion.optional(),
  dificultad: z.number().int().min(1).max(3).default(1),
});
const opcion = z.object({ texto: md, correcta: z.boolean().default(false), retro: md });

export const preguntaSchema = z.discriminatedUnion('tipo', [
  preguntaBase.extend({ tipo: z.literal('opcion-unica'), opciones: z.array(opcion).min(3).max(6) }),
  preguntaBase.extend({ tipo: z.literal('opcion-multiple'), opciones: z.array(opcion).min(3).max(8) }),
  preguntaBase.extend({ tipo: z.literal('verdadero-falso'), respuesta: z.boolean(), retroVerdadero: md.optional(), retroFalso: md.optional() }),
  preguntaBase.extend({
    tipo: z.literal('numerica'),
    respuesta: z.object({
      valor: z.number(),
      unidad: z.string(),
      tolerancia: tolerancia.default({ rel: 0.02 }),
      decimales: z.number().int().min(0).max(4).default(1),
    }),
    verificar: verificar.optional(),
    erroresComunes: z.array(z.object({ valor: z.number(), tolerancia: tolerancia.optional(), retro: md })).default([]),
  }),
  preguntaBase.extend({ tipo: z.literal('ordenar'), elementos: z.array(md).min(3).max(8) /* en el orden correcto */ }),
  preguntaBase.extend({
    tipo: z.literal('relacionar'),
    pares: z.array(z.object({ izquierda: md, derecha: md })).min(3).max(6),
  }),
  preguntaBase.extend({
    tipo: z.literal('encontrar-falla'),
    /** Esquema en el DSL ```esquema``` (ver docs/escritura/esquemas-dsl.md). */
    esquema: z.string().min(1),
    sintoma: md,
    candidatos: z
      .array(z.object({ id: z.string(), etiqueta: z.string(), correcta: z.boolean().default(false), retro: md }))
      .min(3)
      .max(6),
  }),
]);

export const quizSchema = z
  .object({
    aprobacion: z.number().min(0.5).max(1).default(0.8),
    preguntas: z.array(preguntaSchema).min(5).max(10),
  })
  .superRefine((q, ctx) => {
    const ids = new Set<string>();
    q.preguntas.forEach((p, i) => {
      if (ids.has(p.id)) ctx.addIssue({ code: 'custom', path: ['preguntas', i, 'id'], message: `id repetido ${p.id}` });
      ids.add(p.id);
      if (p.tipo === 'opcion-unica' && p.opciones.filter((o) => o.correcta).length !== 1)
        ctx.addIssue({ code: 'custom', path: ['preguntas', i], message: 'opcion-unica requiere exactamente una correcta' });
      if (p.tipo === 'opcion-multiple' && p.opciones.filter((o) => o.correcta).length < 1)
        ctx.addIssue({ code: 'custom', path: ['preguntas', i], message: 'opcion-multiple requiere al menos una correcta' });
      if (p.tipo === 'encontrar-falla' && p.candidatos.filter((c) => c.correcta).length !== 1)
        ctx.addIssue({ code: 'custom', path: ['preguntas', i], message: 'encontrar-falla requiere exactamente un candidato correcto' });
    });
  });

/* ------------------------------------------------------------------ glosario */

export const CATEGORIAS_GLOSARIO = [
  'fundamentos', 'medicion', 'instalaciones', 'maquinas', 'control', 'seguridad', 'normativa', 'siglas',
] as const;

export const glosarioSchema = requiereSiPublicado(
  {
    termino: z.string().min(1),
    sigla: z.string().optional(),
    ingles: z.string().optional(),
    categoria: z.enum(CATEGORIAS_GLOSARIO),
    /** ≤ 50 palabras, empieza por el género («Dispositivo que…», «Magnitud que…»). */
    definicion: z.string().max(420).default(''),
    simbolo: z.string().optional(), // símbolo de magnitud en LaTeX, p. ej. "I_{pc}"
    unidad: z.string().optional(), // «amperio»
    simboloUnidad: z.string().optional(), // «A»
    formula: z.string().optional(), // LaTeX
    sinonimos: z.array(z.string()).default([]),
    regionalismos: z.array(z.object({ termino: z.string(), nota: z.string() })).default([]),
    relacionados: z.array(slug).default([]),
    fuente: z.object({ norma: z.string(), ref: z.string().optional() }).optional(),
    simboloIec: z.string().optional(), // id de símbolo en src/lib/iec/symbols
    autoenlace: z.boolean().default(true),
    estado,
  },
  ['definicion'],
);

/* ------------------------------------------------------------------ fichas */

export const fichaSchema = requiereSiPublicado(
  {
    codigo: codigoFicha,
    titulo: z.string().max(80),
    descripcion: z.string().max(180).default(''),
    modulo: z.union([moduloSlug, z.literal('general')]),
    lecciones: z.array(codigoLeccion).default([]),
    paginas: z.union([z.literal(1), z.literal(2)]).default(1),
    orientacion: z.enum(['vertical', 'horizontal']).default('vertical'),
    estado,
    actualizado: fecha,
  },
  ['descripcion'],
);

/* ------------------------------------------------------------------ ejercicios y casos */

export const serieEjerciciosSchema = z.object({
  modulo: moduloSlug,
  serie: z.enum(['A', 'B', 'C']),
  titulo: z.string(),
  descripcion: z.string().max(180).default(''),
  estado,
  actualizado: fecha,
});

export const casoSchema = requiereSiPublicado(
  {
    codigo: z.string().regex(/^CI-\d\d$/),
    titulo: z.string().max(110),
    descripcion: z.string().max(180).default(''),
    modulos: z.array(moduloSlug).default([]),
    lecciones: z.array(codigoLeccion).default([]),
    seguridadCritica: z.boolean().default(false),
    estado,
    actualizado: fecha,
  },
  ['descripcion'],
);

/* ------------------------------------------------------------------ simuladores */

export const fallaSchema = z.object({
  id: z.string(),
  nivel: z.enum(['basico', 'intermedio', 'avanzado']),
  tipo: z.enum([
    'contacto-abierto', 'contacto-soldado', 'bobina-abierta', 'cable-abierto', 'fusible-fundido',
    'lampara-fundida', 'termico-disparado', 'pulsador-trabado', 'perdida-de-fase', 'error-de-cableado',
  ]),
  objetivo: z.string(), // 'K1:13-14' | 'K1' | '{3}' | 'F3' | 'L3'
  sintoma: z.string(),
  explicacion: z.string(),
  medicionClave: z.string().optional(),
  /** DSL del circuito realmente cableado (errores de diseño que la superposición de fallas no expresa). */
  cableado: z.string().optional(),
});

export const pasoEscenario = z.object({
  accion: z.string(), // 'pulsar S2' | 'soltar S2' | 'esperar 5s' | 'rearmar F2' | 'falla <id>' | 'abrir Q1'
  espera: z.record(z.string(), z.union([z.boolean(), z.string(), z.number()])).default({}),
  texto: z.string().optional(),
});

export const simuladorSchema = z.object({
  codigo: codigoSim,
  titulo: z.string().max(90),
  descripcion: z.string().max(180),
  nivel,
  modulo: moduloSlug,
  lecciones: z.array(codigoLeccion).default([]),
  /** 'ladder' = motor genérico (src/lib/ladder) con `circuito`; 'personalizado' = componente propio. */
  motor: z.enum(['ladder', 'personalizado']),
  componente: z.string().optional(), // nombre de carpeta en src/components/sim/personalizados/
  circuito: z.string().optional(), // DSL ```esquema```
  /** Otros circuitos del mismo simulador que se eligen en el modo libre (p. ej. 2 hilos, con relé de supervisión). */
  variantes: z.array(z.object({ id: slug, titulo: z.string(), circuito: z.string() })).default([]),
  modos: z.array(z.enum(['libre', 'guiado', 'diagnostico'])).default(['libre']),
  estadoInicial: z.array(z.string()).default([]),
  fallas: z.array(fallaSchema).default([]),
  escenarios: z.array(z.object({ id: z.string(), titulo: z.string(), pasos: z.array(pasoEscenario) })).default([]),
  retos: z.array(z.object({ id: z.string(), titulo: z.string(), enunciado: z.string() })).default([]),
  estado,
});

/* ------------------------------------------------------------------ calculadoras */

export const calculadoraSchema = z.object({
  codigo: codigoCalc,
  titulo: z.string().max(90),
  descripcion: z.string().max(180),
  categoria: z.enum(['basicos', 'potencia', 'conductores', 'motores', 'transformadores', 'conversiones', 'mantenimiento', 'respaldo']),
  lecciones: z.array(codigoLeccion).default([]),
  normas: z.array(z.string()).default([]),
  /** Tablas de src/data/tablas que usa. Si alguna tiene verificado:false, la calculadora queda RETENIDA. */
  tablas: z.array(slug).default([]),
  advertencia: z.string().optional(),
  estado,
});

/* ------------------------------------------------------------------ enlaces */

export const enlacesSchema = z.object({
  categoria: slug,
  titulo: z.string(),
  orden: z.number().int(),
  descripcion: z.string(),
  enlaces: z.array(
    z.object({
      titulo: z.string(),
      url: z.url(),
      descripcion: z.string().max(300),
      idioma: z.enum(['es', 'en', 'pt']),
      tipo: z.enum(['norma', 'organismo', 'fabricante', 'curso', 'video', 'herramienta', 'libro', 'articulo']),
      costo: z.enum(['gratis', 'gratis-con-registro', 'freemium', 'pago']),
      registro: z.boolean().default(false),
      verificado: fecha,
      estado: z.enum(['activo', 'por-verificar', 'roto']).default('activo'),
      lecciones: z.array(codigoLeccion).default([]),
    }),
  ),
});

/* ------------------------------------------------------------------ páginas */

export const paginaSchema = z.object({
  titulo: z.string(),
  descripcion: z.string().max(180),
  estado,
  seguridadCritica: z.boolean().default(false),
});

/* ------------------------------------------------------------------ tablas normativas */

export const tablaSchema = z.object({
  id: slug,
  titulo: z.string(),
  norma: z.string(), // 'CEN (FONDONORMA 200:2009)' | 'NFPA 70E-2024' | 'IEEE 43-2013' …
  seccion: z.string(),
  edicionTranscrita: z.string(), // edición realmente usada como fuente de la transcripción
  fuentes: z.array(z.string()).min(1),
  descripcion: z.string().default(''),
  columnas: z.array(z.object({ id: z.string(), titulo: z.string(), unidad: z.string().optional() })).min(1),
  filas: z.array(z.record(z.string(), z.union([z.string(), z.number(), z.null()]))).min(1),
  notas: z.array(z.string()).default([]),
  transcripcion: z.object({
    metodo: z.string(),
    fecha: z.string(),
    discrepancias: z.array(z.string()).default([]),
  }),
  verificado: z.boolean(),
  verificadoPor: z.string().nullable().default(null),
  fechaVerificacion: z.string().nullable().default(null),
});

export type Leccion = z.infer<typeof leccionSchema>;
export type Quiz = z.infer<typeof quizSchema>;
export type Pregunta = z.infer<typeof preguntaSchema>;
export type Tabla = z.infer<typeof tablaSchema>;
