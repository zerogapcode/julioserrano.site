/**
 * Ensamblado de datos de colecciones para layouts y páginas (agente G).
 * Aplica SIEMPRE las reglas de publicación de src/lib/content/publish.ts:
 *  - esPublica / calculadoraPublica deciden si existe la página;
 *  - lo que no es público aparece en listas como «Próximamente», sin enlace.
 */
import { getCollection, type CollectionEntry } from 'astro:content';
import { readdirSync } from 'node:fs';
import { calculadoraPublica, esPublica, motivoRetencion, mostrarTodo, retenidaPorRevision } from '../../lib/content/publish.ts';
import { ordenarLecciones, porCodigo, prevNext } from '../../lib/content/nav.ts';
import { extraerRevisiones } from '../../lib/content/revisiones.ts';
import {
  splitLeccionId,
  urlCalculadora,
  urlCaso,
  urlFicha,
  urlLeccion,
  urlModulo,
  urlPractica,
  urlSimulador,
  urlTermino,
} from '../../lib/content/ids.ts';
import { dosCifras, duracionIso, fechaIso, MODOS_PRACTICA, minutos, NIVELES } from '../../i18n/ui.ts';
import { SITIO, urlAbsoluta } from '../../data/site.ts';

export type EntradaModulo = CollectionEntry<'modulos'>;
export type EntradaLeccion = CollectionEntry<'lecciones'>;
export type EntradaPractica = CollectionEntry<'practicas'>;
export type EntradaFicha = CollectionEntry<'fichas'>;
export type EntradaSimulador = CollectionEntry<'simuladores'>;
export type EntradaCalculadora = CollectionEntry<'calculadoras'>;
export type EntradaTermino = CollectionEntry<'glosario'>;
export type EntradaCaso = CollectionEntry<'casos'>;
export type EntradaSerie = CollectionEntry<'ejercicios'>;

/* ------------------------------------------------------------------ tipos de vista */

/** Elemento de lista: con `url` si es público; sin `url` se muestra «Próximamente». */
export interface Enlace {
  titulo: string;
  url?: string | undefined;
  codigo?: string | undefined;
  detalle?: string | undefined;
  /** Id de progreso (para IndicadorLeccion). */
  leccionId?: string | undefined;
}

export interface Miga {
  nombre: string;
  url?: string | undefined;
}

export interface GrupoEnlaces {
  titulo: string;
  items: Enlace[];
}

export interface LeccionNav {
  id: string;
  codigo: string;
  titulo: string;
  descripcion: string;
  url: string;
  publica: boolean;
  duracionMin: number;
  nivel: string;
  modulo: string;
  entrada: EntradaLeccion;
}

export interface ModuloNav {
  id: string;
  slug: string;
  numero: number;
  /** «05» */
  numeroTexto: string;
  titulo: string;
  tituloCorto: string;
  descripcion: string;
  nivel: string;
  horas: number;
  icono: string;
  objetivos: string[];
  url: string;
  /** modulo.mdx es publicable (su cuerpo se muestra). */
  publico: boolean;
  /** Tiene página: el módulo es público o tiene al menos una lección pública. */
  abierto: boolean;
  lecciones: LeccionNav[];
  /** Ids de las lecciones públicas, en orden (para BarraModulo y PanelProgreso). */
  idsPublicos: string[];
  entrada: EntradaModulo;
}

export interface TerminoClaveVista {
  slug: string;
  termino: string;
  definicion: string;
  url?: string | undefined;
}

/** Contexto que consume LessonLayout (lecciones y prácticas). */
export interface ContextoDoc {
  tipo: 'leccion' | 'practica';
  /** Id de progreso: «<modulo>/<leccion>» o, en prácticas, «pNN-slug». */
  id: string;
  codigo: string;
  titulo: string;
  descripcion: string;
  url: string;
  nivel: string;
  duracionMin: number;
  lecturaMin?: number | undefined;
  modo?: string | undefined;
  estado: string;
  actualizado?: Date | undefined;
  objetivos: string[];
  terminos: TerminoClaveVista[];
  /** Marcas <Revision> sin aprobar en el cuerpo. */
  revisionesPendientes: number;
  /** Solo en modo revisión: motivos por los que la página estaría retenida. */
  retencion: string[];
  seguridadCritica: boolean;
  migas: Miga[];
  relacionados: GrupoEnlaces[];
  prev?: Enlace | undefined;
  next?: Enlace | undefined;
  etiquetaPaginacion: string;
  modulos: ModuloNav[];
  moduloActual?: string | undefined;
  tituloModulo?: string | undefined;
  pagefind: { tipo: string; modulo?: string | undefined };
  jsonld: Record<string, unknown>[];
}

/* ------------------------------------------------------------------ utilidades */

export const etiquetaModulo = (n: number): string => `Módulo ${dosCifras(n)}`;

/** Número de marcas <Revision> sin aprobar. */
export const pendientes = (body: string | undefined): number =>
  extraerRevisiones(body).filter((r) => r.estado !== 'aprobado').length;

/** Motivos de retención visibles solo en modo revisión. */
export const retencionVisible = (e: { body?: string; data: { estado: string } }): string[] =>
  mostrarTodo() && retenidaPorRevision(e) ? motivoRetencion(e) : [];

/** Convierte un slug en texto legible si no hay término en el glosario. */
export const slugATexto = (s: string): string => {
  const t = s.replace(/-/g, ' ');
  return t.charAt(0).toUpperCase() + t.slice(1);
};

function porNumero<T extends { data: { codigo: string } }>(xs: T[]): Map<string, T> {
  return new Map(xs.map((x) => [x.data.codigo, x]));
}

/* ------------------------------------------------------------------ cargas */

export async function cargarModulos(): Promise<ModuloNav[]> {
  const [mods, lecs] = await Promise.all([getCollection('modulos'), getCollection('lecciones')]);
  const ordenadas = ordenarLecciones(lecs);
  return [...mods]
    .sort((a, b) => a.data.numero - b.data.numero)
    .map((m): ModuloNav => {
      const lecciones = ordenadas
        .filter((l) => splitLeccionId(l.id).modulo === m.id)
        .map(
          (l): LeccionNav => ({
            id: l.id,
            codigo: l.data.codigo,
            titulo: l.data.titulo,
            descripcion: l.data.descripcion,
            url: urlLeccion(l.id),
            publica: esPublica(l),
            duracionMin: l.data.duracionMin,
            nivel: l.data.nivel,
            modulo: m.id,
            entrada: l,
          }),
        );
      const publico = esPublica(m);
      const idsPublicos = lecciones.filter((l) => l.publica).map((l) => l.id);
      return {
        id: m.id,
        slug: m.id,
        numero: m.data.numero,
        numeroTexto: dosCifras(m.data.numero),
        titulo: m.data.titulo,
        tituloCorto: m.data.tituloCorto,
        descripcion: m.data.descripcion,
        nivel: m.data.nivel,
        horas: m.data.horas,
        icono: m.data.icono,
        objetivos: m.data.objetivos,
        url: urlModulo(m.id),
        publico,
        abierto: publico || idsPublicos.length > 0,
        lecciones,
        idsPublicos,
        entrada: m,
      };
    });
}

export async function leccionesPublicas(): Promise<EntradaLeccion[]> {
  return ordenarLecciones((await getCollection('lecciones')).filter(esPublica));
}

export interface Vista<E> {
  entrada: E;
  publica: boolean;
  url: string;
}

export async function cargarPracticas(): Promise<Vista<EntradaPractica>[]> {
  return porCodigo(await getCollection('practicas')).map((e) => ({ entrada: e, publica: esPublica(e), url: urlPractica(e.id) }));
}

export async function cargarFichas(): Promise<Vista<EntradaFicha>[]> {
  return porCodigo(await getCollection('fichas')).map((e) => ({ entrada: e, publica: esPublica(e), url: urlFicha(e.id) }));
}

export async function cargarCasos(): Promise<Vista<EntradaCaso>[]> {
  return porCodigo(await getCollection('casos')).map((e) => ({ entrada: e, publica: esPublica(e), url: urlCaso(e.id) }));
}

export async function cargarSimuladores(): Promise<Vista<EntradaSimulador>[]> {
  return porCodigo(await getCollection('simuladores')).map((e) => ({ entrada: e, publica: esPublica(e), url: urlSimulador(e.id) }));
}

/** Mapa id de tabla → { verificado } para calculadoraPublica. */
export async function mapaTablas(): Promise<Map<string, { verificado: boolean }>> {
  const tablas = await getCollection('tablas');
  const m = new Map<string, { verificado: boolean }>();
  for (const t of tablas) {
    m.set(t.id, { verificado: t.data.verificado });
    m.set(t.data.id, { verificado: t.data.verificado });
  }
  return m;
}

/** Calculadora pública: tablas verificadas (calculadoraPublica) y sin marcas que retengan. */
export function calcEsPublica(e: EntradaCalculadora, tablas: Map<string, { verificado: boolean }>): boolean {
  return calculadoraPublica(e, tablas) && (mostrarTodo() || !retenidaPorRevision(e));
}

/** Tablas que usa la calculadora y no están verificadas (o no existen). */
export function tablasSinVerificar(
  e: { data: { tablas: string[] } },
  tablas: Map<string, { verificado: boolean }>,
): string[] {
  return e.data.tablas.filter((t) => tablas.get(t)?.verificado !== true);
}

/**
 * Motivos por los que una calculadora quedaría RETENIDA (contratos §0): marcas <Revision> que retienen
 * y tablas con `verificado: false`. Vacío si no está retenida (no mira el estado «borrador»).
 */
export function motivosCalculadora(
  e: { body?: string; data: { estado: string; tablas: string[] } },
  tablas: Map<string, { verificado: boolean }>,
): string[] {
  return [...motivoRetencion(e), ...tablasSinVerificar(e, tablas).map((t) => `Tabla sin verificar: ${t}`)];
}

/** Motivos de retención de una calculadora, visibles solo en modo revisión (como retencionVisible). */
export const retencionCalculadora = (
  e: { body?: string; data: { estado: string; tablas: string[] } },
  tablas: Map<string, { verificado: boolean }>,
): string[] => (mostrarTodo() ? motivosCalculadora(e, tablas) : []);

/**
 * Páginas internas (/revision/): solo en `astro dev`, en modo revisión (MOSTRAR_RETENIDO=1) o con
 * INTERNO=1 (arquitectura §2). En el build de producción no se generan.
 */
export function paginasInternas(): boolean {
  let dev = false;
  let interno = false;
  try {
    dev = (import.meta as any).env?.DEV === true;
    interno = (globalThis as any).process?.env?.INTERNO === '1' || (import.meta as any).env?.INTERNO === '1';
  } catch {
    /* sin entorno: producción */
  }
  return dev || interno || mostrarTodo();
}

export async function cargarCalculadoras(): Promise<Vista<EntradaCalculadora>[]> {
  const [calcs, tablas] = await Promise.all([getCollection('calculadoras'), mapaTablas()]);
  return porCodigo(calcs).map((e) => ({ entrada: e, publica: calcEsPublica(e, tablas), url: urlCalculadora(e.id) }));
}

/**
 * Categorías de enlaces. Sin archivos en src/content/enlaces/ devuelve [] sin consultar la colección
 * (Astro avisa «does not exist or is empty» en cada página que la consulta vacía).
 */
export async function cargarEnlaces(): Promise<CollectionEntry<'enlaces'>[]> {
  let hay = false;
  try {
    hay = readdirSync('src/content/enlaces').some((f) => f.endsWith('.yaml'));
  } catch {
    hay = false;
  }
  return hay ? getCollection('enlaces') : [];
}

export async function cargarGlosario(): Promise<Vista<EntradaTermino>[]> {
  const ts = await getCollection('glosario');
  return [...ts]
    .sort((a, b) => a.data.termino.localeCompare(b.data.termino, 'es', { sensitivity: 'base' }))
    .map((e) => ({ entrada: e, publica: esPublica(e), url: urlTermino(e.id) }));
}

export async function cargarSeries(modulo?: string): Promise<Vista<EntradaSerie>[]> {
  const xs = await getCollection('ejercicios');
  return xs
    .filter((e) => !modulo || e.data.modulo === modulo)
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((e) => ({ entrada: e, publica: esPublica(e), url: `/cursos/${e.data.modulo}/ejercicios/#serie-${e.data.serie.toLowerCase()}` }));
}

/* ------------------------------------------------------------------ JSON-LD */

export const personaLd = (): Record<string, unknown> => ({
  '@type': 'Person',
  name: SITIO.autor,
  url: urlAbsoluta('/'),
});

export function cursoLd(m: ModuloNav, conContexto = true): Record<string, unknown> {
  return {
    ...(conContexto ? { '@context': 'https://schema.org' } : {}),
    '@type': 'Course',
    '@id': `${urlAbsoluta(m.url)}#curso`,
    name: m.titulo,
    description: m.descripcion || `${etiquetaModulo(m.numero)} del curso gratuito de electricidad industrial.`,
    url: urlAbsoluta(m.url),
    courseCode: `M${m.numero}`,
    inLanguage: SITIO.idioma,
    isAccessibleForFree: true,
    provider: personaLd(),
    author: personaLd(),
    copyrightHolder: personaLd(),
    copyrightYear: SITIO.anio,
    ...(m.nivel ? { educationalLevel: m.nivel } : {}),
    ...(m.objetivos.length ? { teaches: m.objetivos } : {}),
    offers: [{ '@type': 'Offer', category: 'Free', price: 0, priceCurrency: 'USD' }],
    hasCourseInstance: [
      { '@type': 'CourseInstance', courseMode: 'Online', courseWorkload: duracionIso(Math.round(m.horas * 60)) },
    ],
  };
}

export function migasLd(migas: Miga[]): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: migas.map((m, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: m.nombre,
      ...(m.url ? { item: urlAbsoluta(m.url) } : {}),
    })),
  };
}

/* ------------------------------------------------------------------ contexto de documentos */

async function mapaGlosario(): Promise<Map<string, { termino: string; publica: boolean }>> {
  const ts = await getCollection('glosario');
  return new Map(ts.map((t) => [t.id, { termino: t.data.termino, publica: esPublica(t) }]));
}

const enlaceLeccion = (l: EntradaLeccion | undefined, codigo: string): Enlace =>
  l
    ? { titulo: l.data.titulo, codigo: l.data.codigo, url: esPublica(l) ? urlLeccion(l.id) : undefined, leccionId: l.id }
    : { titulo: codigo, codigo };

const enlaceVista = <E extends { data: { titulo: string; codigo: string } }>(v: Vista<E> | undefined, codigo: string, detalle?: string): Enlace =>
  v ? { titulo: v.entrada.data.titulo, codigo: v.entrada.data.codigo, url: v.publica ? v.url : undefined, detalle } : { titulo: codigo, codigo };

export async function contextoLeccion(e: EntradaLeccion): Promise<ContextoDoc> {
  const [modulos, publicas, glosario, practicas, fichas, sims, calcs, todas] = await Promise.all([
    cargarModulos(),
    leccionesPublicas(),
    mapaGlosario(),
    cargarPracticas(),
    cargarFichas(),
    cargarSimuladores(),
    cargarCalculadoras(),
    getCollection('lecciones'),
  ]);
  const d = e.data;
  const { modulo: slugModulo } = splitLeccionId(e.id);
  const modulo = modulos.find((m) => m.slug === slugModulo);
  const porCodigoLeccion = porNumero(todas);
  const practicasPorCodigo = new Map(practicas.map((p) => [p.entrada.data.codigo, p]));
  const fichasPorCodigo = new Map(fichas.map((f) => [f.entrada.data.codigo, f]));
  const simPorId = new Map(sims.map((s) => [s.entrada.id, s]));
  const calcPorId = new Map(calcs.map((c) => [c.entrada.id, c]));

  const url = urlLeccion(e.id);
  const tituloModulo = modulo ? `${etiquetaModulo(modulo.numero)}: ${modulo.tituloCorto}` : undefined;
  const migas: Miga[] = [
    { nombre: 'Inicio', url: '/' },
    { nombre: 'Cursos', url: '/cursos/' },
    ...(modulo ? [{ nombre: tituloModulo!, url: modulo.url }] : []),
    { nombre: d.titulo },
  ];

  const herramientas: Enlace[] = d.herramientas.map((h) => {
    if (h.tipo === 'simulador') {
      const s = simPorId.get(h.id);
      const retos = s && h.retos.length
        ? h.retos.map((r) => s.entrada.data.retos.find((x) => x.id === r)?.titulo ?? r).join(' · ')
        : undefined;
      return s
        ? { titulo: s.entrada.data.titulo, codigo: 'Simulador', url: s.publica ? s.url : undefined, detalle: retos ? `Retos: ${retos}` : undefined }
        : { titulo: slugATexto(h.id), codigo: 'Simulador' };
    }
    const c = calcPorId.get(h.id);
    return c
      ? { titulo: c.entrada.data.titulo, codigo: 'Calculadora', url: c.publica ? c.url : undefined }
      : { titulo: slugATexto(h.id), codigo: 'Calculadora' };
  });

  const relacionados: GrupoEnlaces[] = [
    { titulo: 'Herramientas', items: herramientas },
    { titulo: 'Prácticas de taller', items: d.practicas.map((c) => enlaceVista(practicasPorCodigo.get(c), c)) },
    { titulo: 'Fichas', items: d.fichas.map((c) => enlaceVista(fichasPorCodigo.get(c), c)) },
    { titulo: 'Antes de empezar', items: d.prerrequisitos.map((c) => enlaceLeccion(porCodigoLeccion.get(c), c)) },
  ].filter((g) => g.items.length > 0);

  const { prev, next } = prevNext(publicas, e.id);
  const aEnlace = (l: EntradaLeccion | undefined): Enlace | undefined =>
    l ? { titulo: l.data.titulo, codigo: l.data.codigo, url: urlLeccion(l.id) } : undefined;

  const terminos: TerminoClaveVista[] = d.terminosClave.map((tc) => {
    const g = glosario.get(tc.slug);
    return { slug: tc.slug, termino: g?.termino ?? slugATexto(tc.slug), definicion: tc.definicion, url: g?.publica ? urlTermino(tc.slug) : undefined };
  });

  const ld: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'LearningResource',
    name: d.titulo,
    description: d.descripcion || undefined,
    url: urlAbsoluta(url),
    inLanguage: SITIO.idioma,
    learningResourceType: 'Lesson',
    educationalLevel: NIVELES[d.nivel] ?? d.nivel,
    timeRequired: duracionIso(d.duracionMin),
    isAccessibleForFree: true,
    author: personaLd(),
    copyrightHolder: personaLd(),
    copyrightYear: SITIO.anio,
    dateModified: fechaIso(d.actualizado),
    ...(d.objetivos.length ? { teaches: d.objetivos } : {}),
    ...(modulo ? { isPartOf: { '@type': 'Course', name: modulo.titulo, url: urlAbsoluta(modulo.url) } } : {}),
  };

  return {
    tipo: 'leccion',
    id: e.id,
    codigo: d.codigo,
    titulo: d.titulo,
    descripcion: d.descripcion,
    url,
    nivel: NIVELES[d.nivel] ?? d.nivel,
    duracionMin: d.duracionMin,
    lecturaMin: d.lecturaMin,
    estado: d.estado,
    actualizado: d.actualizado,
    objetivos: d.objetivos,
    terminos,
    revisionesPendientes: pendientes(e.body),
    retencion: retencionVisible(e),
    seguridadCritica: d.seguridadCritica,
    migas,
    relacionados,
    prev: aEnlace(prev),
    next: aEnlace(next),
    etiquetaPaginacion: 'Lección',
    modulos,
    moduloActual: modulo?.slug,
    tituloModulo,
    pagefind: { tipo: 'Lección', modulo: modulo?.tituloCorto },
    jsonld: [ld],
  };
}

export async function contextoPractica(e: EntradaPractica): Promise<ContextoDoc> {
  const [modulos, practicas, fichas, sims, todas] = await Promise.all([
    cargarModulos(),
    cargarPracticas(),
    cargarFichas(),
    cargarSimuladores(),
    getCollection('lecciones'),
  ]);
  const d = e.data;
  const modulo = modulos.find((m) => m.slug === d.modulo);
  const porCodigoLeccion = porNumero(todas);
  const practicasPorCodigo = new Map(practicas.map((p) => [p.entrada.data.codigo, p]));
  const fichasPorCodigo = new Map(fichas.map((f) => [f.entrada.data.codigo, f]));
  const simPorId = new Map(sims.map((s) => [s.entrada.id, s]));
  const url = urlPractica(e.id);

  const migas: Miga[] = [
    { nombre: 'Inicio', url: '/' },
    { nombre: 'Prácticas de taller', url: '/practicas/' },
    { nombre: `${d.codigo}: ${d.titulo}` },
  ];

  const prerrequisitos: Enlace[] = d.prerrequisitos.map((c) =>
    c.startsWith('P') ? enlaceVista(practicasPorCodigo.get(c), c) : enlaceLeccion(porCodigoLeccion.get(c), c),
  );
  const relacionados: GrupoEnlaces[] = [
    { titulo: 'Antes de empezar', items: prerrequisitos },
    { titulo: 'Lecciones relacionadas', items: d.lecciones.map((c) => enlaceLeccion(porCodigoLeccion.get(c), c)) },
    {
      titulo: 'Simuladores',
      items: d.simuladores.map((s) => {
        const v = simPorId.get(s);
        return v ? { titulo: v.entrada.data.titulo, codigo: v.entrada.data.codigo, url: v.publica ? v.url : undefined } : { titulo: slugATexto(s) };
      }),
    },
    { titulo: 'Fichas', items: d.fichas.map((c) => enlaceVista(fichasPorCodigo.get(c), c)) },
  ].filter((g) => g.items.length > 0);

  const publicas = practicas.filter((p) => p.publica);
  const i = publicas.findIndex((p) => p.entrada.id === e.id);
  const aEnlace = (p: Vista<EntradaPractica> | undefined): Enlace | undefined =>
    p ? { titulo: p.entrada.data.titulo, codigo: p.entrada.data.codigo, url: p.url } : undefined;

  const ld: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'LearningResource',
    name: d.titulo,
    description: d.descripcion || undefined,
    url: urlAbsoluta(url),
    inLanguage: SITIO.idioma,
    learningResourceType: 'Práctica de taller',
    educationalLevel: NIVELES[d.nivel] ?? d.nivel,
    timeRequired: duracionIso(d.duracionMin),
    isAccessibleForFree: true,
    author: personaLd(),
    copyrightHolder: personaLd(),
    copyrightYear: SITIO.anio,
    dateModified: fechaIso(d.actualizado),
    ...(modulo?.abierto ? { isPartOf: { '@type': 'Course', name: modulo.titulo, url: urlAbsoluta(modulo.url) } } : {}),
  };

  return {
    tipo: 'practica',
    id: e.id,
    codigo: d.codigo,
    titulo: d.titulo,
    descripcion: d.descripcion,
    url,
    nivel: NIVELES[d.nivel] ?? d.nivel,
    duracionMin: d.duracionMin,
    modo: MODOS_PRACTICA[d.modo] ?? d.modo,
    estado: d.estado,
    actualizado: d.actualizado,
    objetivos: [],
    terminos: [],
    revisionesPendientes: pendientes(e.body),
    retencion: retencionVisible(e),
    seguridadCritica: d.seguridadCritica,
    migas,
    relacionados,
    prev: i > 0 ? aEnlace(publicas[i - 1]) : undefined,
    next: i >= 0 ? aEnlace(publicas[i + 1]) : undefined,
    etiquetaPaginacion: 'Práctica',
    modulos,
    moduloActual: modulo?.slug,
    tituloModulo: modulo ? `${etiquetaModulo(modulo.numero)}: ${modulo.tituloCorto}` : undefined,
    pagefind: { tipo: 'Práctica', modulo: modulo?.tituloCorto },
    jsonld: [ld],
  };
}

/** Texto corto de metadatos de una lección («M5-L04 · 30 min»). */
export const metaLeccion = (l: LeccionNav): string => `${l.codigo} · ${minutos(l.duracionMin)}`;
