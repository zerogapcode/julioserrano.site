/**
 * Lógica de validación de contenido. La usan `scripts/validar.ts` (CLI) y `tests/contenido/*.test.ts`.
 *
 * Todo es Node puro (sin Astro): frontmatter con los esquemas zod de `src/lib/content/schemas.ts`,
 * MDX con @mdx-js/mdx + remark-math, números con `src/lib/calc/expr.ts`, marcas con
 * `src/lib/content/revisiones.ts` y, si existen, esquemas y escenarios con `src/lib/ladder/*`.
 *
 * La raíz de contenido es la carpeta que contiene `src/content` (el repositorio o una carpeta de fixtures).
 * El código (componentes MDX, motor ladder) se busca siempre en el repositorio.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { LineCounter, parseDocument, isNode, type Document } from 'yaml';
import { z } from 'astro/zod';
import { compile, createProcessor } from '@mdx-js/mdx';
import remarkMath from 'remark-math';
import katex from 'katex';
import { toString as aTexto } from 'mdast-util-to-string';
import * as S from '../src/lib/content/schemas.ts';
import { evaluar } from '../src/lib/calc/expr.ts';
import { extraerRevisiones, retiene, TIPOS_REVISION } from '../src/lib/content/revisiones.ts';

try {
  z.config(z.locales.es());
} catch {
  /* sin mensajes traducidos: se usan los de zod por defecto */
}

/** remark-gfm es dependencia transitiva de @astrojs/mdx: se usa si está, para parecerse al build. */
let remarkGfm: unknown = null;
try {
  remarkGfm = (await import('remark-gfm')).default;
} catch {
  remarkGfm = null;
}

export const RAIZ_REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Búsqueda de <ValorTabla> del propio componente (src/lib/markdown/tablas.ts), para validar exactamente
 * como el build. Si no existe, se usa la búsqueda equivalente de este archivo.
 */
type BuscarValorTabla = (tabla: unknown, q: { tabla: string; fila: string | number | readonly (string | number)[]; columna: string }) => unknown;
let buscarValorTablaComponente: BuscarValorTabla | null = null;
try {
  const ruta = path.join(RAIZ_REPO, 'src', 'lib', 'markdown', 'tablas.ts');
  if (existsSync(ruta)) {
    const m = (await import(pathToFileURL(ruta).href)) as Record<string, unknown>;
    if (typeof m['buscarValorTabla'] === 'function') buscarValorTablaComponente = m['buscarValorTabla'] as BuscarValorTabla;
  }
} catch {
  buscarValorTablaComponente = null;
}

/** Lectura de números del sitio (src/lib/markdown/numeros.ts), la misma que usa <ValorTabla> para comparar filas. */
type LeerNumero = (t: string | number | null | undefined) => number | null;
let leerNumeroSitio: LeerNumero = (t) => {
  if (typeof t === 'number') return Number.isFinite(t) ? t : null;
  const n = Number(String(t ?? '').trim().replace(',', '.'));
  return String(t ?? '').trim() !== '' && Number.isFinite(n) ? n : null;
};
try {
  const ruta = path.join(RAIZ_REPO, 'src', 'lib', 'markdown', 'numeros.ts');
  if (existsSync(ruta)) {
    const m = (await import(pathToFileURL(ruta).href)) as Record<string, unknown>;
    if (typeof m['leerNumero'] === 'function') leerNumeroSitio = m['leerNumero'] as LeerNumero;
  }
} catch {
  /* se queda la lectura simple */
}

/** Preparación de SVG de <Figura> (src/lib/markdown/svg-inline.ts): lo que rechaza rompe el build. */
type PrepararSvg = (raw: string, o: { alt: string; prefijo: string; clase?: string }) => string;
let prepararSvgComponente: PrepararSvg | null = null;
try {
  const ruta = path.join(RAIZ_REPO, 'src', 'lib', 'markdown', 'svg-inline.ts');
  if (existsSync(ruta)) {
    const m = (await import(pathToFileURL(ruta).href)) as Record<string, unknown>;
    if (typeof m['prepararSvg'] === 'function') prepararSvgComponente = m['prepararSvg'] as PrepararSvg;
  }
} catch {
  prepararSvgComponente = null;
}

/** Normalización de claves de fila (igual que src/lib/markdown/tablas.ts): «4–6» == «4-6», sin mayúsculas. */
export const claveFila = (v: unknown): string =>
  String(v ?? '')
    .normalize('NFC')
    .trim()
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/\s+/g, ' ')
    .toLowerCase();

/**
 * ¿La celda identifica la fila buscada? Réplica de `coincideFila` de src/lib/markdown/tablas.ts:
 * texto normalizado igual, o número igual (0.5 == «0,5») cuando lo buscado es solo numérico.
 */
export function coincideFila(celda: unknown, buscado: string): boolean {
  if (celda === undefined || celda === null) return false;
  if (claveFila(celda) === claveFila(buscado)) return true;
  const a = typeof celda === 'number' ? celda : null;
  const b = leerNumeroSitio(buscado);
  if (a !== null && b !== null && /^[\s\d.,+-]+$/.test(buscado)) return a === b;
  return false;
}

/** Valor del atributo `fila` de <ValorTabla>: texto, número o lista (fila compuesta). */
export type FilaValorTabla = string | number | readonly (string | number)[];

/** Texto de la consulta tal como la escribió el redactor (como `textoFila` del componente). */
export const textoFilaValorTabla = (fila: FilaValorTabla): string =>
  Array.isArray(fila) ? fila.map((p) => String(p)).join(' · ') : String(fila);

/** Filas que <ValorTabla fila="…"> puede devolver, buscadas como el componente. */
export interface CandidatasFila {
  /** Filas cuya «clave» coincide (búsqueda simple). */
  porClave: Record<string, unknown>[];
  /** Filas cuya primera columna coincide (búsqueda simple). */
  porPrimera: Record<string, unknown>[];
  /** Filas que coinciden como fila COMPUESTA («12 AWG · cobre» o lista); vacío si no se usó. */
  porCompuesta: Record<string, unknown>[];
  /** Las que de verdad compiten: clave → primera columna → compuesta (el componente lanza si son varias). */
  usadas: Record<string, unknown>[];
  /** Cómo se encontraron las `usadas`. */
  criterio: 'clave' | 'primera' | 'compuesta' | 'ninguno';
  /** ¿Alguna fila de la tabla tiene «clave»? */
  conClave: boolean;
  /** id de la primera columna. */
  primera: string;
}

/**
 * Misma búsqueda que `buscarValorTabla` (src/lib/markdown/tablas.ts): 1) «clave» en todas las filas;
 * 2) si ninguna coincide, la PRIMERA columna en todas las filas; 3) si tampoco, fila compuesta
 * (primeras columnas en orden, separadas por «·», o lista).
 */
export function filasCandidatas(datos: Record<string, unknown>, fila: FilaValorTabla): CandidatasFila {
  const ids = lista(datos, 'columnas').map((c) => cad(comoObjeto(c), 'id') ?? '');
  const primera = ids[0] ?? '';
  const filas = lista(datos, 'filas').map(comoObjeto);
  const conClave = filas.some((r) => r['clave'] !== undefined && r['clave'] !== null);
  const simple = Array.isArray(fila) ? (fila.length === 1 ? String(fila[0]) : null) : String(fila);
  const porClave = simple !== null && conClave ? filas.filter((r) => coincideFila(r['clave'], simple)) : [];
  const porPrimera = simple !== null && primera ? filas.filter((r) => coincideFila(r[primera], simple)) : [];
  let porCompuesta: Record<string, unknown>[] = [];
  let criterio: CandidatasFila['criterio'] = porClave.length ? 'clave' : porPrimera.length ? 'primera' : 'ninguno';
  if (criterio === 'ninguno') {
    const partes = Array.isArray(fila)
      ? fila.length > 1
        ? fila.map((p) => String(p).trim())
        : null
      : String(fila).includes('·')
        ? String(fila).split('·').map((p) => p.trim())
        : null;
    if (partes && partes.length > 1 && partes.every((p) => p !== '') && partes.length <= ids.length) {
      porCompuesta = filas.filter((r) => partes.every((p, k) => coincideFila(r[ids[k]!], p)));
      if (porCompuesta.length) criterio = 'compuesta';
    }
  }
  const usadas = criterio === 'clave' ? porClave : criterio === 'primera' ? porPrimera : porCompuesta;
  return { porClave, porPrimera, porCompuesta, usadas, criterio, conClave, primera };
}

/** Rutas (relativas a la raíz, POSIX) donde <Figura> busca sus SVG: `src/content/**\/img/*.svg`. */
export const RE_RUTA_FIGURA = /^src\/content\/(?:.+\/)?img\/[^/]+\.svg$/;

/* ================================================================== tipos */

export type Nivel = 'error' | 'aviso' | 'info';
export interface Hallazgo {
  nivel: Nivel;
  regla: string;
  mensaje: string;
  linea?: number | undefined;
  columna?: number | undefined;
}
export type TipoContenido =
  | 'modulo' | 'leccion' | 'quiz' | 'terminos-propuestos' | 'practica' | 'glosario' | 'ficha' | 'ejercicio'
  | 'caso' | 'simulador' | 'calculadora' | 'enlaces' | 'pagina' | 'tabla' | 'svg';

export interface ResultadoArchivo {
  /** Ruta absoluta. */
  archivo: string;
  /** Ruta relativa a la raíz de contenido, con «/». */
  relativo: string;
  tipo: TipoContenido | null;
  estado?: string | undefined;
  palabras?: number | undefined;
  hallazgos: Hallazgo[];
}
export interface HallazgoGlobal extends Hallazgo {
  /** Ruta relativa a la raíz (o «(global)»). */
  archivo: string;
}

interface InfoEntrada {
  ruta: string;
  slug: string;
  estado: string;
  codigo?: string | undefined;
  datos: Record<string, unknown>;
}
interface InfoTabla {
  ruta: string;
  datos: Record<string, unknown> | null;
}

export interface Contexto {
  raiz: string;
  componentes: Set<string>;
  componentesOrigen: 'directorio' | 'contrato' | 'opcion';
  lecciones: Map<string, InfoEntrada & { orden: number }>;
  practicas: Map<string, InfoEntrada>;
  practicasPorSlug: Map<string, InfoEntrada>;
  fichas: Map<string, InfoEntrada>;
  fichasPorSlug: Map<string, InfoEntrada>;
  casos: Map<string, InfoEntrada>;
  simuladores: Map<string, InfoEntrada>;
  calculadoras: Map<string, InfoEntrada>;
  glosario: Map<string, InfoEntrada>;
  tablas: Map<string, InfoTabla>;
  /** nombre de archivo SVG → rutas relativas donde aparece. */
  svgs: Map<string, string[]>;
}

export interface OpcionesContexto {
  /** Lista explícita de componentes MDX permitidos (para pruebas). */
  componentes?: string[] | undefined;
}

/* ================================================================== constantes del contrato */

/** Componentes del contrato (§3). Solo se usan si src/components/mdx aún no tiene ningún .astro. */
export const COMPONENTES_CONTRATO = [
  'Termino', 'Formula', 'Comprueba', 'EjemploResuelto', 'Datos', 'Paso', 'Porque', 'Resultado', 'Comprobacion',
  'EjemploGuiado', 'EnVenezuela', 'Seguridad', 'Nota', 'ErroresComunes', 'Herramienta', 'Simulador', 'Calculadora',
  'Autoevaluacion', 'Resumen', 'FichaDescarga', 'Norma', 'Revision', 'ValorTabla', 'Tabla', 'Figura', 'Esquema',
  'Pendiente', 'Pasos', 'Ejercicio', 'Enunciado', 'Solucion', 'Onda', 'Fasores', 'TrianguloPotencias', 'CajaBornes',
  'CurvaDisparo',
] as const;

/**
 * Secciones fijas de docs/escritura/plantilla-leccion.mdx, en orden. Entre «Antes de empezar» y
 * «Ejemplo resuelto» van los bloques de concepto (títulos libres). Una prueba comprueba que esta lista
 * coincide con la plantilla.
 */
export const SECCIONES_PLANTILLA = [
  { clave: 'por-que-importa', titulo: '¿Por qué importa?' },
  { clave: 'antes-de-empezar', titulo: 'Antes de empezar' },
  { clave: 'ejemplo-resuelto', titulo: 'Ejemplo resuelto' },
  { clave: 'ahora-tu', titulo: 'Ahora tú' },
  { clave: 'en-venezuela', titulo: 'En Venezuela' },
  { clave: 'seguridad', titulo: 'Seguridad' },
  { clave: 'errores-comunes', titulo: 'Errores comunes' },
  { clave: 'practica', titulo: 'Practica' },
  { clave: 'resumen', titulo: 'Resumen' },
  { clave: 'normas-y-fuentes', titulo: 'Normas y fuentes' },
] as const;
type ClaveSeccion = (typeof SECCIONES_PLANTILLA)[number]['clave'];

export const RANGO_PALABRAS: Partial<Record<TipoContenido, [number, number]>> = {
  leccion: [1400, 2600],
  practica: [1000, 2000],
  caso: [1500, 2500],
};

const SEVERIDADES = ['baja', 'media', 'alta'];
const ESTADOS_REVISION = ['pendiente', 'corregido', 'aprobado'];
const CONFIANZAS = ['alta', 'media', 'baja'];
const ATRIBUTOS_REVISION = ['id', 'tipo', 'severidad', 'ref', 'motivo', 'confianza', 'estado', 'revisadoPor', 'fecha'];
const TIPOS_EJERCICIO = ['calculo', 'lectura-de-esquema', 'diagnostico', 'consulta-normativa', 'diseno', 'escenario'];
const COLORES_SVG_PERMITIDOS = /^(none|currentcolor|transparent|inherit|var\(--(fg|fg-2|muted|accent|off|fault|ok|line-2)\))$/i;

const ESQUEMAS: Partial<Record<TipoContenido, z.ZodType>> = {
  modulo: S.moduloSchema,
  leccion: S.leccionSchema,
  quiz: S.quizSchema,
  practica: S.practicaSchema,
  glosario: S.glosarioSchema,
  ficha: S.fichaSchema,
  ejercicio: S.serieEjerciciosSchema,
  caso: S.casoSchema,
  simulador: S.simuladorSchema,
  calculadora: S.calculadoraSchema,
  enlaces: S.enlacesSchema,
  pagina: S.paginaSchema,
  tabla: S.tablaSchema,
};

export const NOMBRE_TIPO: Record<TipoContenido, string> = {
  modulo: 'módulo', leccion: 'lección', quiz: 'quiz', 'terminos-propuestos': 'términos propuestos', practica: 'práctica',
  glosario: 'glosario', ficha: 'ficha', ejercicio: 'ejercicios', caso: 'caso integrador', simulador: 'simulador',
  calculadora: 'calculadora', enlaces: 'enlaces', pagina: 'página', tabla: 'tabla normativa', svg: 'figura SVG',
};

/* ================================================================== utilidades generales */

const aPosix = (p: string) => p.split(path.sep).join('/');
const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const comoObjeto = (v: unknown): Record<string, unknown> => (esObjeto(v) ? v : {});
const cad = (o: Record<string, unknown>, k: string): string | undefined => {
  const v = o[k];
  return typeof v === 'string' ? v : undefined;
};
const lista = (o: Record<string, unknown>, k: string): unknown[] => {
  const v = o[k];
  return Array.isArray(v) ? v : [];
};
const cadenas = (o: Record<string, unknown>, k: string): string[] =>
  lista(o, k).filter((x): x is string => typeof x === 'string');
const mensajeDe = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** minúsculas, sin acentos ni signos de puntuación de los extremos. */
export function normalizar(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[¿?¡!.,;:«»"“”]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Recorre una carpeta (sin node_modules, .git ni carpetas ocultas). */
export function listarArchivos(dir: string): string[] {
  const out: string[] = [];
  if (!existsSync(dir)) return out;
  if (statSync(dir).isFile()) return [dir];
  const pila = [dir];
  while (pila.length) {
    const d = pila.pop()!;
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) pila.push(p);
      else if (e.isFile()) out.push(p);
    }
  }
  return out.sort();
}

/** Busca hacia arriba la carpeta que contiene `src/content` (o `src/data`). */
export function encontrarRaiz(ruta: string): string {
  let d = path.resolve(ruta);
  if (existsSync(d) && statSync(d).isFile()) d = path.dirname(d);
  for (;;) {
    if (existsSync(path.join(d, 'src', 'content')) || existsSync(path.join(d, 'src', 'data', 'tablas'))) return d;
    const arriba = path.dirname(d);
    if (arriba === d) return RAIZ_REPO;
    d = arriba;
  }
}

/** Tipo de contenido según la ruta relativa a la raíz. */
export function detectarTipo(relativo: string): TipoContenido | null {
  const p = aPosix(relativo).replace(/^\.\//, '');
  const reglas: [RegExp, TipoContenido][] = [
    [/^src\/content\/cursos\/\d\d-[^/]+\/modulo\.mdx$/, 'modulo'],
    [/^src\/content\/cursos\/\d\d-[^/]+\/\d\d-[^/]+\/index\.mdx$/, 'leccion'],
    [/^src\/content\/cursos\/\d\d-[^/]+\/\d\d-[^/]+\/quiz\.yaml$/, 'quiz'],
    [/^src\/content\/cursos\/\d\d-[^/]+\/\d\d-[^/]+\/terminos-propuestos\.yaml$/, 'terminos-propuestos'],
    [/^src\/content\/practicas\/[^/]+\/index\.mdx$/, 'practica'],
    [/^src\/content\/glosario\/[^/]+\.md$/, 'glosario'],
    [/^src\/content\/fichas\/[^/]+\/index\.mdx$/, 'ficha'],
    [/^src\/content\/ejercicios\/\d\d-[^/]+\/serie-[abc]\.mdx$/, 'ejercicio'],
    [/^src\/content\/casos\/[^/]+\/index\.mdx$/, 'caso'],
    [/^src\/content\/simuladores\/[^/]+\.mdx$/, 'simulador'],
    [/^src\/content\/calculadoras\/[^/]+\.mdx$/, 'calculadora'],
    [/^src\/content\/enlaces\/[^/]+\.yaml$/, 'enlaces'],
    [/^src\/content\/paginas\/[^/]+\.mdx$/, 'pagina'],
    [/^src\/data\/tablas\/[^/]+\.json$/, 'tabla'],
    [/^src\/content\/.+\.svg$/, 'svg'],
  ];
  for (const [re, t] of reglas) if (re.test(p)) return t;
  return null;
}

/**
 * Si la ruta es un YAML de contenido con extensión «.yml» (quiz, términos propuestos, enlaces),
 * devuelve el nombre correcto con «.yaml»: src/content.config.ts solo carga «.yaml».
 */
export function nombreYamlCorrecto(relativo: string): string | null {
  const p = aPosix(relativo).replace(/^\.\//, '');
  if (detectarTipo(p)) return null;
  const leccion = /^src\/content\/cursos\/\d\d-[^/]+\/\d\d-[^/]+\/(quiz|terminos-propuestos)\.ya?ml$/i.exec(p);
  if (leccion) return `${leccion[1]!.toLowerCase()}.yaml`;
  const enlaces = /^src\/content\/enlaces\/([^/]+)\.ya?ml$/i.exec(p);
  return enlaces ? `${enlaces[1]}.yaml` : null;
}

/** Índices de inicio de línea para pasar de desplazamiento a línea (1-based). */
function indiceLineas(texto: string): (i: number) => number {
  const inicios = [0];
  for (let i = 0; i < texto.length; i++) if (texto.charCodeAt(i) === 10) inicios.push(i + 1);
  return (i: number) => {
    let lo = 0;
    let hi = inicios.length - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (inicios[m]! <= i) lo = m;
      else hi = m - 1;
    }
    return lo + 1;
  };
}

/* ================================================================== frontmatter y YAML */

export function separarFrontmatter(textoOriginal: string): { yaml: string | null; lineasFm: number; cuerpo: string; fuente: string } {
  const texto = textoOriginal.replace(/^﻿/, '');
  const m = /^---[ \t]*\r?\n([\s\S]*?)\r?\n?---[ \t]*(?:\r?\n|$)/.exec(texto);
  if (!m) return { yaml: null, lineasFm: 0, cuerpo: texto, fuente: texto };
  const consumido = m[0];
  const lineasFm = (consumido.match(/\n/g) ?? []).length;
  const cuerpo = texto.slice(consumido.length);
  return { yaml: m[1] ?? '', lineasFm, cuerpo, fuente: '\n'.repeat(lineasFm) + cuerpo };
}

interface YamlConLineas {
  datos: unknown;
  doc: Document.Parsed;
  lc: LineCounter;
  base: number;
  errores: { mensaje: string; linea: number; columna: number }[];
}

function parsearYaml(texto: string, base = 0): YamlConLineas {
  const lc = new LineCounter();
  const doc = parseDocument(texto, { lineCounter: lc, prettyErrors: false, uniqueKeys: true });
  const errores = doc.errors.map((e) => {
    const p = lc.linePos(e.pos[0]);
    return { mensaje: e.message.split('\n')[0] ?? e.message, linea: p.line + base, columna: p.col };
  });
  let datos: unknown = null;
  if (!errores.length) {
    try {
      datos = doc.toJS({ maxAliasCount: 100 });
    } catch (e) {
      errores.push({ mensaje: mensajeDe(e), linea: base + 1, columna: 1 });
    }
  }
  return { datos, doc, lc, base, errores };
}

function lineaDeRuta(y: YamlConLineas, ruta: readonly PropertyKey[]): number | undefined {
  for (let i = ruta.length; i >= 0; i--) {
    let nodo: unknown;
    try {
      nodo = y.doc.getIn(ruta.slice(0, i) as unknown[], true);
    } catch {
      nodo = undefined;
    }
    if (isNode(nodo) && nodo.range) return y.lc.linePos(nodo.range[0]).line + y.base;
  }
  return undefined;
}

function rutaLegible(ruta: readonly PropertyKey[], datos?: unknown): string {
  let s = '';
  for (const p of ruta) s += typeof p === 'number' ? `[${p}]` : `${s ? '.' : ''}${String(p)}`;
  // En quizzes, añade el id de la pregunta.
  if (ruta[0] === 'preguntas' && typeof ruta[1] === 'number' && esObjeto(datos)) {
    const p = lista(datos, 'preguntas')[ruta[1]];
    const id = esObjeto(p) ? cad(p, 'id') : undefined;
    if (id) s += ` (${id})`;
  }
  return s || '(raíz)';
}

/* ================================================================== reportero */

interface Rep {
  error(regla: string, mensaje: string, linea?: number, columna?: number): void;
  aviso(regla: string, mensaje: string, linea?: number, columna?: number): void;
  info(regla: string, mensaje: string, linea?: number, columna?: number): void;
}
function reportero(res: ResultadoArchivo): Rep {
  const push = (nivel: Nivel) => (regla: string, mensaje: string, linea?: number, columna?: number) =>
    void res.hallazgos.push({ nivel, regla, mensaje, linea, columna });
  return { error: push('error'), aviso: push('aviso'), info: push('info') };
}

function validarConEsquema(tipo: TipoContenido, crudo: unknown, y: YamlConLineas, rep: Rep): Record<string, unknown> | null {
  const esquema = ESQUEMAS[tipo];
  if (!esquema) return comoObjeto(crudo);
  const r = esquema.safeParse(crudo);
  if (r.success) return comoObjeto(r.data);
  for (const issue of r.error.issues) {
    rep.error('esquema', `${rutaLegible(issue.path, crudo)}: ${issue.message}`, lineaDeRuta(y, issue.path));
  }
  return null;
}

/* ================================================================== contexto */

/** Frontmatter de un .md/.mdx como objeto (vacío si no hay o no es YAML válido). */
export function leerFrontmatter(ruta: string): Record<string, unknown> {
  try {
    const { yaml } = separarFrontmatter(readFileSync(ruta, 'utf8'));
    if (yaml === null) return {};
    const doc = parseDocument(yaml);
    return doc.errors.length ? {} : comoObjeto(doc.toJS());
  } catch {
    return {};
  }
}

function patronesComponentes(indice: string): string[] {
  try {
    const t = readFileSync(indice, 'utf8');
    const pats: string[] = [];
    for (const m of t.matchAll(/import\.meta\.glob\(\s*(\[[^\]]*\]|'[^']*'|"[^"]*"|`[^`]*`)/g)) {
      for (const q of (m[1] ?? '').matchAll(/['"`]([^'"`]+)['"`]/g)) if (q[1]) pats.push(q[1]);
    }
    return pats.length ? pats : ['./*.astro'];
  } catch {
    return ['./*.astro'];
  }
}

/** Componentes registrados en src/components/mdx según los patrones de import.meta.glob de index.ts. */
export function descubrirComponentes(dirMdx: string): string[] {
  if (!existsSync(dirMdx)) return [];
  const nombres = new Set<string>();
  for (const pat of patronesComponentes(path.join(dirMdx, 'index.ts'))) {
    if (pat.startsWith('!')) continue;
    const limpio = pat.replace(/^\.\//, '');
    const recursivo = limpio.includes('**');
    const sub = limpio.split('/').filter((s) => s && !s.includes('*'));
    const base = path.join(dirMdx, ...sub);
    const archivos = recursivo ? listarArchivos(base) : existsSync(base) ? readdirSync(base).map((f) => path.join(base, f)) : [];
    for (const f of archivos) if (f.endsWith('.astro')) nombres.add(path.basename(f, '.astro'));
  }
  return [...nombres].sort();
}

export function crearContexto(raiz: string, opciones: OpcionesContexto = {}): Contexto {
  const contenido = path.join(raiz, 'src', 'content');
  let componentes: string[];
  let componentesOrigen: Contexto['componentesOrigen'];
  if (opciones.componentes) {
    componentes = opciones.componentes;
    componentesOrigen = 'opcion';
  } else {
    const propios = path.join(raiz, 'src', 'components', 'mdx');
    const dir = existsSync(propios) ? propios : path.join(RAIZ_REPO, 'src', 'components', 'mdx');
    componentes = descubrirComponentes(dir);
    componentesOrigen = 'directorio';
    if (!componentes.length) {
      componentes = [...COMPONENTES_CONTRATO];
      componentesOrigen = 'contrato';
    }
  }
  const ctx: Contexto = {
    raiz,
    componentes: new Set(componentes),
    componentesOrigen,
    lecciones: new Map(),
    practicas: new Map(),
    practicasPorSlug: new Map(),
    fichas: new Map(),
    fichasPorSlug: new Map(),
    casos: new Map(),
    simuladores: new Map(),
    calculadoras: new Map(),
    glosario: new Map(),
    tablas: new Map(),
    svgs: new Map(),
  };
  for (const archivo of listarArchivos(contenido)) {
    const rel = aPosix(path.relative(raiz, archivo));
    const tipo = detectarTipo(rel);
    if (tipo === 'svg') {
      const n = path.basename(archivo);
      ctx.svgs.set(n, [...(ctx.svgs.get(n) ?? []), rel]);
      continue;
    }
    if (!tipo || !archivo.endsWith('.mdx') && !archivo.endsWith('.md')) continue;
    const datos = leerFrontmatter(archivo);
    const estado = cad(datos, 'estado') ?? 'borrador';
    const codigo = cad(datos, 'codigo');
    const carpeta = path.basename(path.dirname(archivo));
    const base = path.basename(archivo).replace(/\.mdx?$/, '');
    const e: InfoEntrada = { ruta: rel, slug: base, estado, codigo, datos };
    switch (tipo) {
      case 'leccion': {
        const m = /^M(\d)-L(\d\d)$/.exec(codigo ?? '');
        const orden = m ? Number(m[1]) * 100 + Number(m[2]) : Number.POSITIVE_INFINITY;
        if (codigo) ctx.lecciones.set(codigo, { ...e, slug: carpeta.replace(/^\d\d-/, ''), orden });
        break;
      }
      case 'practica':
        if (codigo) ctx.practicas.set(codigo, { ...e, slug: carpeta });
        ctx.practicasPorSlug.set(carpeta, { ...e, slug: carpeta });
        break;
      case 'ficha':
        if (codigo) ctx.fichas.set(codigo, { ...e, slug: carpeta });
        ctx.fichasPorSlug.set(carpeta, { ...e, slug: carpeta });
        break;
      case 'caso':
        if (codigo) ctx.casos.set(codigo, { ...e, slug: carpeta });
        break;
      case 'simulador':
        ctx.simuladores.set(base, e);
        break;
      case 'calculadora':
        ctx.calculadoras.set(base, e);
        break;
      case 'glosario':
        ctx.glosario.set(base, e);
        break;
      default:
        break;
    }
  }
  for (const archivo of listarArchivos(path.join(raiz, 'src', 'data', 'tablas'))) {
    if (!archivo.endsWith('.json')) continue;
    let datos: Record<string, unknown> | null = null;
    try {
      datos = comoObjeto(JSON.parse(readFileSync(archivo, 'utf8')));
    } catch {
      datos = null;
    }
    ctx.tablas.set(path.basename(archivo, '.json'), { ruta: aPosix(path.relative(raiz, archivo)), datos });
  }
  return ctx;
}

/* ================================================================== motor ladder (agentes B y C) */

export interface ErrorDsl {
  linea: number;
  columna: number;
  mensaje: string;
}
export interface ResultadoParse {
  errores: ErrorDsl[];
  avisos: ErrorDsl[];
  programa: unknown;
}
export interface ResultadoEscenario {
  ok: boolean;
  detalles: string[];
}
export interface Ladder {
  /** parseEsquema disponible. */
  disponible: boolean;
  motivo: string;
  parsear?: (src: string) => ResultadoParse;
  compilar?: (programa: unknown, src: string) => unknown;
  ejecutarEscenario?: (netlist: unknown, escenario: unknown, simulador: Record<string, unknown>) => Promise<ResultadoEscenario>;
  /** Validación estática de los pasos (acciones, dispositivos, fallas, claves de «espera»). */
  validarEscenario?: (netlist: unknown, escenario: unknown, simulador: Record<string, unknown>) => string[];
  motivoEscenarios: string;
}

/** Opciones de src/lib/ladder/escenarios.ts a partir de los datos del simulador. */
function opcionesEscenario(sim: Record<string, unknown>): Record<string, unknown> {
  return { fallas: lista(sim, 'fallas'), previas: cadenas(sim, 'estadoInicial') };
}

function aErrorDsl(e: unknown): ErrorDsl {
  const o = comoObjeto(e);
  const linea = Number(o['linea'] ?? o['line'] ?? 1);
  const columna = Number(o['columna'] ?? o['column'] ?? o['col'] ?? 1);
  const mensaje = String(o['mensaje'] ?? o['message'] ?? o['reason'] ?? e);
  return { linea: Number.isFinite(linea) ? linea : 1, columna: Number.isFinite(columna) ? columna : 1, mensaje };
}

/** Normaliza el resultado de parseEsquema (agente B) a { errores, avisos, programa }. */
export function normalizarParse(r: unknown): ResultadoParse {
  if (Array.isArray(r)) return { errores: r.map(aErrorDsl), avisos: [], programa: undefined };
  const o = comoObjeto(r);
  const todos = [o['errores'], o['errors'], o['diagnosticos']].find(Array.isArray) as unknown[] | undefined;
  const errores: ErrorDsl[] = [];
  const avisos: ErrorDsl[] = Array.isArray(o['avisos']) ? (o['avisos'] as unknown[]).map(aErrorDsl) : [];
  for (const e of todos ?? []) {
    const n = comoObjeto(e)['nivel'] ?? comoObjeto(e)['severidad'];
    (n === 'aviso' || n === 'warning' ? avisos : errores).push(aErrorDsl(e));
  }
  const programa = o['programa'] ?? o['program'] ?? ('vias' in o && 'devices' in o ? o : undefined);
  if (o['ok'] === false && !errores.length) errores.push({ linea: 1, columna: 1, mensaje: 'el esquema no es válido' });
  return { errores, avisos, programa };
}

/** Normaliza el resultado de ejecutarEscenario (agente C) a { ok, detalles }. */
export function normalizarEscenario(r: unknown): ResultadoEscenario {
  if (typeof r === 'boolean') return { ok: r, detalles: r ? [] : ['el escenario no se cumplió'] };
  if (r === undefined || r === null) return { ok: true, detalles: [] };
  const o = comoObjeto(r);
  // Forma de src/lib/ladder/escenarios.ts: { ok, pasos: [{ n, accion, ok, error?, comprobaciones: [{ ok, mensaje }] }], errores }
  if (Array.isArray(o['pasos'])) {
    const detalles: string[] = [];
    for (const pp of o['pasos'] as unknown[]) {
      const p = comoObjeto(pp);
      if (p['ok'] !== false) continue;
      const pre = `paso ${String(p['n'] ?? '?')} («${String(p['accion'] ?? '')}»)`;
      if (typeof p['error'] === 'string') detalles.push(`${pre}: ${p['error']}`);
      for (const c of lista(p, 'comprobaciones')) if (comoObjeto(c)['ok'] === false) detalles.push(`${pre}: ${String(comoObjeto(c)['mensaje'] ?? '')}`);
    }
    for (const e of lista(o, 'errores')) if (typeof e === 'string' && /^Estado inicial/.test(e)) detalles.push(e);
    const ok = typeof o['ok'] === 'boolean' ? o['ok'] : detalles.length === 0;
    if (!ok && !detalles.length) detalles.push('el escenario no se cumplió');
    return { ok, detalles };
  }
  const fallos = [o['fallos'], o['errores'], o['errors'], o['diferencias']].find(Array.isArray) as unknown[] | undefined;
  const detalles = (fallos ?? []).map((f) => {
    if (typeof f === 'string') return f;
    const x = comoObjeto(f);
    const paso = x['paso'] ?? x['indice'];
    const msg = String(x['mensaje'] ?? x['message'] ?? JSON.stringify(f));
    return paso !== undefined ? `paso ${String(paso)}: ${msg}` : msg;
  });
  const ok = typeof o['ok'] === 'boolean' ? o['ok'] : detalles.length === 0;
  if (!ok && !detalles.length) detalles.push('el escenario no se cumplió');
  return { ok, detalles };
}

let promesaLadder: Promise<Ladder> | null = null;

/** Carga src/lib/ladder/index.ts (parseEsquema, compilar) y src/lib/ladder/escenarios.ts (ejecutarEscenario). */
export function cargarLadder(): Promise<Ladder> {
  promesaLadder ??= (async (): Promise<Ladder> => {
    const indice = path.join(RAIZ_REPO, 'src', 'lib', 'ladder', 'index.ts');
    const fEsc = path.join(RAIZ_REPO, 'src', 'lib', 'ladder', 'escenarios.ts');
    const l: Ladder = { disponible: false, motivo: '', motivoEscenarios: '' };
    let mod: Record<string, unknown> = {};
    if (!existsSync(indice)) {
      l.motivo = 'src/lib/ladder/index.ts aún no existe: se omite la validación de esquemas';
    } else {
      try {
        mod = (await import(pathToFileURL(indice).href)) as Record<string, unknown>;
      } catch (e) {
        l.motivo = `no se pudo cargar src/lib/ladder/index.ts (${mensajeDe(e)}): se omite la validación de esquemas`;
      }
    }
    const parse = mod['parseEsquema'];
    if (typeof parse !== 'function') {
      l.motivo ||= 'src/lib/ladder/index.ts no exporta parseEsquema: se omite la validación de esquemas';
    } else {
      l.disponible = true;
      l.parsear = (src: string) => {
        try {
          return normalizarParse((parse as (s: string) => unknown)(src));
        } catch (e) {
          const o = comoObjeto(e);
          if (Array.isArray(o['errores'])) return normalizarParse({ errores: o['errores'] });
          return { errores: [aErrorDsl(e)], avisos: [], programa: undefined };
        }
      };
    }
    const nombresCompilar = ['compilar', 'compile', 'compilarPrograma', 'compilarNetlist', 'aNetlist', 'toNetlist'];
    const comp = nombresCompilar.map((n) => mod[n]).find((f) => typeof f === 'function') as ((p: unknown) => unknown) | undefined;
    const compEsquema = mod['compilarEsquema'];
    if (comp) l.compilar = (p: unknown) => comp(p);
    else if (typeof compEsquema === 'function') l.compilar = (_p: unknown, src: string) => (compEsquema as (s: string) => unknown)(src);

    if (!existsSync(fEsc)) {
      l.motivoEscenarios = 'src/lib/ladder/escenarios.ts aún no existe: se omiten los escenarios';
      return l;
    }
    try {
      const esc = (await import(pathToFileURL(fEsc).href)) as Record<string, unknown>;
      const fn = esc['ejecutarEscenario'];
      const val = esc['validarEscenario'];
      if (typeof fn !== 'function') l.motivoEscenarios = 'src/lib/ladder/escenarios.ts no exporta ejecutarEscenario';
      else {
        if (!l.compilar) l.motivoEscenarios = 'src/lib/ladder/index.ts no exporta una función de compilación (compilar): no se pueden ejecutar escenarios de un circuito';
        // Firma: ejecutarEscenario(netlist, pasos, faults = SIN_FALLAS, { fallas, previas, inicial })
        l.ejecutarEscenario = async (netlist, escenario, sim) => {
          try {
            const pasos = lista(comoObjeto(escenario), 'pasos');
            return normalizarEscenario(await (fn as (...a: unknown[]) => unknown)(netlist, pasos, {}, opcionesEscenario(sim)));
          } catch (e) {
            return { ok: false, detalles: [mensajeDe(e)] };
          }
        };
        if (typeof val === 'function')
          l.validarEscenario = (netlist, escenario, sim) => {
            try {
              const r = (val as (...a: unknown[]) => unknown)(netlist, lista(comoObjeto(escenario), 'pasos'), opcionesEscenario(sim));
              return Array.isArray(r) ? r.map(String) : [];
            } catch (e) {
              return [mensajeDe(e)];
            }
          };
      }
    } catch (e) {
      l.motivoEscenarios = `no se pudo cargar src/lib/ladder/escenarios.ts (${mensajeDe(e)})`;
    }
    return l;
  })();
  return promesaLadder;
}

/** Comprobación estática (sin parser) de que un objetivo de falla existe en el texto del esquema. */
export function objetivoEnEsquema(objetivo: string, esquema: string): boolean {
  const declarados = new Set<string>();
  for (const m of esquema.matchAll(/^\s*-?([A-Za-z][A-Za-z0-9]*)\s*=/gm)) if (m[1]) declarados.add(m[1]);
  const o = objetivo.trim().replace(/^-/, '');
  if (/^L[123]$/.test(o)) return true;
  if (/^\{\d+\}$/.test(o)) return esquema.includes(o);
  // Borne de un contacto ('F2:96') o de una carga ('K1:A2'): falla «cable-abierto» (borne suelto).
  const borne = /^([A-Za-z][A-Za-z0-9]*):([AX][12]|\d+)$/.exec(o);
  if (borne) {
    const [, dev, b] = borne as unknown as [string, string, string];
    if (!declarados.has(dev)) return false;
    if (/^[AX][12]$/.test(b)) return new RegExp(`(?:^|[\\s)])-?${dev}(?:\\[[AX]1-[AX]2\\])?\\s*(?:#.*)?$`, 'm').test(esquema);
    return new RegExp(`\\b${dev}\\[(?:${b}-\\d+|\\d+-${b})\\]`).test(esquema);
  }
  const m = /^([A-Za-z][A-Za-z0-9]*)(?::(\d+-\d+))?$/.exec(o);
  if (!m) return false;
  const dev = m[1]!;
  if (!declarados.has(dev)) return /^(Q\d+|M\d+)$/.test(dev) && new RegExp(`\\b${dev}\\b`).test(esquema);
  if (m[2]) return new RegExp(`\\b${dev}\\[${m[2]}\\]`).test(esquema);
  return true;
}

/* ================================================================== estree → valor literal */

class NoEvaluable extends Error {}

/** Convierte una expresión estree de literales (objetos, listas, números, cadenas) en un valor JS. */
export function valorDeEstree(n: unknown): unknown {
  const o = comoObjeto(n);
  switch (o['type']) {
    case 'Program': {
      const cuerpo = lista(o, 'body');
      const st = comoObjeto(cuerpo[0]);
      if (cuerpo.length !== 1 || st['type'] !== 'ExpressionStatement') throw new NoEvaluable('se esperaba una expresión');
      return valorDeEstree(st['expression']);
    }
    case 'Literal':
      return o['value'];
    case 'ArrayExpression':
      return lista(o, 'elements').map((e) => (e === null ? undefined : valorDeEstree(e)));
    case 'ObjectExpression': {
      const r: Record<string, unknown> = {};
      for (const p of lista(o, 'properties')) {
        const pp = comoObjeto(p);
        if (pp['type'] !== 'Property' || pp['computed'] || pp['kind'] !== 'init') throw new NoEvaluable('propiedad no literal');
        const k = comoObjeto(pp['key']);
        const clave = k['type'] === 'Identifier' ? String(k['name']) : String(k['value']);
        r[clave] = valorDeEstree(pp['value']);
      }
      return r;
    }
    case 'UnaryExpression': {
      const v = valorDeEstree(o['argument']);
      if (o['operator'] === '-') return -Number(v);
      if (o['operator'] === '+') return Number(v);
      if (o['operator'] === '!') return !v;
      throw new NoEvaluable(`operador ${String(o['operator'])}`);
    }
    case 'TemplateLiteral': {
      if (lista(o, 'expressions').length) throw new NoEvaluable('plantilla con ${…}');
      return lista(o, 'quasis')
        .map((q) => String(comoObjeto(comoObjeto(q)['value'])['cooked'] ?? ''))
        .join('');
    }
    case 'Identifier':
      if (o['name'] === 'undefined') return undefined;
      throw new NoEvaluable(`identificador ${String(o['name'])}`);
    default:
      throw new NoEvaluable(String(o['type']));
  }
}

/* ================================================================== mdast */

interface Punto {
  line: number;
  column: number;
  offset?: number | undefined;
}
interface Nodo {
  type: string;
  name?: string | null | undefined;
  value?: unknown;
  lang?: string | null | undefined;
  meta?: string | null | undefined;
  depth?: number | undefined;
  url?: string | undefined;
  children?: Nodo[] | undefined;
  attributes?: AtributoNodo[] | undefined;
  position?: { start: Punto; end: Punto } | undefined;
}
interface AtributoNodo {
  type: string;
  name?: string | undefined;
  value?: string | null | { type: string; value: string; data?: { estree?: unknown } | undefined } | undefined;
}
interface Atributo {
  clase: 'cadena' | 'expresion' | 'booleano';
  valor: unknown;
  evaluable: boolean;
  codigo: string;
}

const esJsx = (n: Nodo) => n.type === 'mdxJsxFlowElement' || n.type === 'mdxJsxTextElement';
const lineaDe = (n: Nodo | undefined) => n?.position?.start.line;
const columnaDe = (n: Nodo | undefined) => n?.position?.start.column;

function atributos(n: Nodo): Map<string, Atributo> {
  const m = new Map<string, Atributo>();
  for (const a of n.attributes ?? []) {
    if (a.type !== 'mdxJsxAttribute' || !a.name) continue;
    const v = a.value;
    if (v === null || v === undefined) m.set(a.name, { clase: 'booleano', valor: true, evaluable: true, codigo: '' });
    else if (typeof v === 'string') m.set(a.name, { clase: 'cadena', valor: v, evaluable: true, codigo: v });
    else {
      let valor: unknown;
      let evaluable = true;
      try {
        valor = valorDeEstree(v.data?.estree);
      } catch {
        evaluable = false;
      }
      m.set(a.name, { clase: 'expresion', valor, evaluable, codigo: v.value });
    }
  }
  return m;
}
const atrCadena = (attrs: Map<string, Atributo>, k: string): string | undefined => {
  const a = attrs.get(k);
  return a && a.evaluable && typeof a.valor === 'string' ? a.valor : undefined;
};

function recorrer(n: Nodo, f: (n: Nodo, padres: readonly Nodo[]) => void, padres: Nodo[] = []): void {
  f(n, padres);
  if (!n.children) return;
  padres.push(n);
  for (const c of n.children) recorrer(c, f, padres);
  padres.pop();
}

function buscarJsx(nodos: readonly Nodo[], nombre: string): Nodo[] {
  const out: Nodo[] = [];
  for (const raiz of nodos) recorrer(raiz, (n) => {
    if (esJsx(n) && n.name === nombre) out.push(n);
  });
  return out;
}

const OMITIR_PROSA = new Set(['code', 'inlineCode', 'math', 'inlineMath', 'mdxjsEsm', 'mdxFlowExpression', 'mdxTextExpression', 'html', 'yaml', 'toml']);

/** Cuenta palabras de prosa (texto visible), sin código, matemáticas ni expresiones. */
export function contarPalabrasTexto(texto: string): number {
  return (texto.match(/[\p{L}\p{N}]+(?:['’.,-][\p{L}\p{N}]+)*/gu) ?? []).length;
}
function contarPalabrasArbol(arbol: Nodo): number {
  let total = 0;
  const visitar = (n: Nodo) => {
    if (OMITIR_PROSA.has(n.type)) return;
    if (n.type === 'text' && typeof n.value === 'string') total += contarPalabrasTexto(n.value);
    for (const c of n.children ?? []) visitar(c);
  };
  visitar(arbol);
  return total;
}

/** Cuenta las palabras de prosa de un MDX (lo usan las pruebas y el informe). */
export function contarPalabrasMdx(texto: string): number {
  const { fuente } = separarFrontmatter(texto);
  return contarPalabrasArbol(procesador('mdx').parse(fuente) as unknown as Nodo);
}

/* ================================================================== procesadores */

function pluginsRemark(): unknown[] {
  return remarkGfm ? [remarkMath, remarkGfm] : [remarkMath];
}
const procesadores = new Map<string, ReturnType<typeof createProcessor>>();
function procesador(formato: 'mdx' | 'md') {
  let p = procesadores.get(formato);
  if (!p) {
    p = createProcessor({ format: formato, remarkPlugins: pluginsRemark() as never });
    procesadores.set(formato, p);
  }
  return p;
}

/* ================================================================== textos prohibidos y terminología */

interface ReglaTexto {
  regla: string;
  re: RegExp;
  mensaje: string;
  /** Devuelve el nivel o null si la coincidencia está permitida en su contexto. */
  nivel?: (texto: string, inicio: number, fin: number) => Nivel | null;
}

function parrafoDe(texto: string, inicio: number, fin: number): string {
  const a = texto.lastIndexOf('\n\n', inicio);
  const b = texto.indexOf('\n\n', fin);
  return texto.slice(a < 0 ? 0 : a, b < 0 ? texto.length : b);
}

const RE_CEN = /\bCEN\b|C[óo]digo\s+El[ée]ctrico\s+Nacional|FONDONORMA\s*200/i;

export const REGLAS_PROHIBIDAS: ReglaTexto[] = [
  {
    regla: 'nt-01-2008',
    re: /\bNT[\s‑–-]*0?1[\s‑–-]*2008\b/gi,
    mensaje: 'La NT-01-2008 está derogada: solo puede citarse junto a «derogada» (usa NT-04-2023)',
    nivel: (t, i, f) => (/derogad/i.test(parrafoDe(t, i, f)) ? null : 'error'),
  },
  {
    regla: 'articulo-cen',
    re: /\bart(?:[íi]culos?\b|\.)/gi,
    mensaje: 'El CEN se cita por «Sección», nunca «Artículo» (p. ej., «CEN, Sección 430.32(A)(1)»)',
    nivel: (t, i, f) => (RE_CEN.test(t.slice(Math.max(0, i - 60), f + 60)) ? 'error' : null),
  },
  { regla: 'ia', re: /\binteligencia\s+artificial\b/gi, mensaje: 'No se menciona la IA en el sitio' },
  { regla: 'ia', re: /(?<![\p{L}\p{N}_])IA(?![\p{L}\p{N}_])/gu, mensaje: 'No se menciona la IA en el sitio («IA»)' },
  { regla: 'ia', re: /\bChat\s?GPT\b/gi, mensaje: 'No se menciona la IA en el sitio («ChatGPT»)' },
  { regla: 'ia', re: /\bClaude\b/g, mensaje: 'No se menciona la IA en el sitio («Claude»)' },
  { regla: 'ia', re: /(?<![\p{L}\p{N}_.])I\.\s?A\.(?![\p{L}\p{N}_])/gu, mensaje: 'No se menciona la IA en el sitio («I.A.»)' },
  { regla: 'ia', re: /(?<![\p{L}\p{N}_.])A\.\s?I\.(?![\p{L}\p{N}_])/gu, mensaje: 'No se menciona la IA en el sitio («A.I.»)' },
  // Sin «AI» suelta (entrada analógica de PLC) ni «Llama» (la llama del arco): darían falsos positivos.
  { regla: 'ia', re: /\b(?:OpenAI|Anthropic|LLMs?|GPT(?:-?\d[\w.]*)?|Gemini|Copilot|Bard)\b/g, mensaje: 'No se menciona la IA en el sitio' },
  {
    regla: 'generado-por',
    re: /\bgenerad[oa]s?\s+(?:por|con)\b/gi,
    mensaje: '«generado por»: no se describe cómo se produjo el contenido',
    nivel: (t, i, f) => {
      const antes = t.slice(Math.max(0, i - 50), i);
      const despues = t.slice(f, f + 50);
      const meta = /(contenido|texto|material|lecci[óo]n|curso|p[áa]gina|sitio|ficha|documento|art[íi]culo|resumen|cuestionario|quiz)\s+(?:fue\s+|ha\s+sido\s+|es\s+)?$/i;
      const autor = /^\s*(?:una?\s+|el\s+|la\s+)?(?:IA\b|inteligencia|modelo|ChatGPT|Claude|computadora|m[áa]quina|asistente|herramienta|software|programa|algoritmo)/i;
      return meta.test(antes) || autor.test(despues) ? 'error' : 'aviso';
    },
  },
];

/** Busca textos prohibidos en un texto completo. Devuelve hallazgos con línea. */
export function buscarProhibidos(texto: string, lineaBase = 0): Hallazgo[] {
  const out: Hallazgo[] = [];
  const linea = indiceLineas(texto);
  for (const r of REGLAS_PROHIBIDAS) {
    r.re.lastIndex = 0;
    for (const m of texto.matchAll(r.re)) {
      const i = m.index ?? 0;
      const f = i + m[0].length;
      const nivel = r.nivel ? r.nivel(texto, i, f) : 'error';
      if (!nivel) continue;
      const msg = nivel === 'aviso' ? `${r.mensaje} (revisa que no se refiera a cómo se escribió el texto)` : r.mensaje;
      out.push({ nivel, regla: r.regla, mensaje: `${msg}: «${m[0]}»`, linea: linea(i) + lineaBase });
    }
  }
  return out;
}

const REGLAS_TERMINOLOGIA: { regla: string; re: RegExp; mensaje: string; parentesis: boolean }[] = [
  { regla: 'terminologia', re: /\bvoltajes?\b/gi, mensaje: 'usa «tensión» («voltaje» solo entre paréntesis, como coloquial)', parentesis: true },
  { regla: 'terminologia', re: /\bamperajes?\b/gi, mensaje: 'usa «corriente» («amperaje» solo entre paréntesis)', parentesis: true },
  { regla: 'terminologia', re: /\btierra\s+f[íi]sica\b/gi, mensaje: 'usa «conductor de puesta a tierra de equipos»', parentesis: true },
  { regla: 'terminologia', re: /\bmagnetot[ée]rmicos?\b/gi, mensaje: 'usa «interruptor automático» o «guardamotor»', parentesis: true },
  { regla: 'terminologia', re: /\bNO\s*\/\s*NC\b|\bcontactos?\s+NO\b/g, mensaje: 'usa NA/NC (NA = normalmente abierto)', parentesis: false },
  {
    regla: 'numero-con-punto',
    re: /(?<![\d.,§])\d+\.\d+\s?(?:kV|V|kW|MW|W|kVA|VA|kVAR|VAR|mA|A|kΩ|MΩ|Ω|%|HP|CV|mm²|mm|km|m|Hz|°C|rpm|kWh|ms|s)(?![\p{L}\p{N}])/gu,
    mensaje: 'coma decimal y miles con espacio (3,5 A; 13 800 V), nunca punto',
    parentesis: false,
  },
];

/* ================================================================== KaTeX */

function revisarKatex(tex: string, display: boolean): string | null {
  try {
    katex.renderToString(tex, { throwOnError: true, strict: 'ignore', displayMode: display, output: 'html' });
    return null;
  } catch (e) {
    return mensajeDe(e).replace(/^KaTeX parse error:\s*/, '');
  }
}

/** Revisa los segmentos $…$ de un texto markdown en línea (quiz). */
function katexEnLinea(texto: string): string[] {
  const out: string[] = [];
  for (const m of texto.matchAll(/(?<![\\$])\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\d)/g)) {
    const e = revisarKatex(m[1] ?? '', false);
    if (e) out.push(`$${m[1]}$: ${e}`);
  }
  return out;
}

/* ================================================================== validación por archivo */

export interface OpcionesValidacion {
  /** Trata los avisos como errores (solo afecta a `tieneErrores`/salida del CLI). */
  estricto?: boolean | undefined;
}

interface Analisis {
  archivo: string;
  rel: string;
  tipo: TipoContenido;
  ctx: Contexto;
  rep: Rep;
  res: ResultadoArchivo;
  datos: Record<string, unknown>;
  publicado: boolean;
  texto: string;
}

export async function validarArchivo(archivo: string, ctx: Contexto, _opciones: OpcionesValidacion = {}): Promise<ResultadoArchivo> {
  const abs = path.resolve(archivo);
  const rel = aPosix(path.relative(ctx.raiz, abs));
  const tipo = detectarTipo(rel);
  const res: ResultadoArchivo = { archivo: abs, relativo: rel, tipo, hallazgos: [] };
  const rep = reportero(res);
  if (!existsSync(abs)) {
    rep.error('archivo', 'el archivo no existe');
    return res;
  }
  if (!tipo) {
    const yaml = nombreYamlCorrecto(rel);
    if (yaml) {
      rep.error('ruta', `Astro solo carga archivos «.yaml»: renombra ${path.basename(abs)} a ${yaml} (si no, el sitio lo ignora)`);
      return res;
    }
    if (/\.(mdx?|ya?ml|json)$/.test(abs))
      rep.aviso('ruta', 'la ruta no corresponde a ninguna colección (no se publicará); revisa el nombre y la carpeta (contratos §1)');
    return res;
  }
  const texto = readFileSync(abs, 'utf8');
  try {
    switch (tipo) {
      case 'quiz':
        await validarQuiz({ archivo: abs, rel, tipo, ctx, rep, res, datos: {}, publicado: false, texto });
        break;
      case 'tabla':
        validarTabla({ archivo: abs, rel, tipo, ctx, rep, res, datos: {}, publicado: true, texto });
        break;
      case 'enlaces':
        validarEnlaces({ archivo: abs, rel, tipo, ctx, rep, res, datos: {}, publicado: true, texto });
        break;
      case 'terminos-propuestos': {
        const y = parsearYaml(texto);
        for (const e of y.errores) rep.error('yaml', e.mensaje, e.linea, e.columna);
        break;
      }
      case 'svg':
        validarSvg(texto, rep, ctx, rel);
        break;
      default:
        await validarMdx({ archivo: abs, rel, tipo, ctx, rep, res, datos: {}, publicado: false, texto });
    }
  } catch (e) {
    rep.error('interno', `error inesperado del validador: ${mensajeDe(e)}`);
  }
  return res;
}

/* ------------------------------------------------------------------ MDX / MD */

function prefijoRevision(a: Analisis): { re: RegExp; ejemplo: string } | null {
  const cod = cad(a.datos, 'codigo')?.toLowerCase();
  const base = path.basename(a.archivo).replace(/\.mdx?$/, '');
  switch (a.tipo) {
    case 'leccion':
    case 'practica':
    case 'ficha':
    case 'caso':
    case 'simulador':
    case 'calculadora':
      return cod ? { re: new RegExp(`^${cod}-r\\d{2}$`), ejemplo: `${cod}-r01` } : null;
    case 'pagina':
    case 'glosario':
      return { re: new RegExp(`^${base}-r\\d{2}$`), ejemplo: `${base}-r01` };
    case 'modulo': {
      const n = a.datos['numero'];
      return typeof n === 'number' ? { re: new RegExp(`^m${n}-r\\d{2}$`), ejemplo: `m${n}-r01` } : null;
    }
    case 'ejercicio': {
      const n = /^(\d\d)-/.exec(path.basename(path.dirname(a.archivo)))?.[1];
      return n ? { re: new RegExp(`^ej-m${Number(n)}(?:-[a-z0-9]+)?-r\\d{2}$`), ejemplo: `ej-m${Number(n)}-r01` } : null;
    }
    default:
      return null;
  }
}

/** Coherencia entre la carpeta y el frontmatter (códigos y numeración). */
function coherenciaRuta(a: Analisis, y: YamlConLineas): void {
  const carpeta = path.basename(path.dirname(a.archivo));
  const modCarpeta = /^(\d\d)-/.exec(a.tipo === 'leccion' ? path.basename(path.dirname(path.dirname(a.archivo))) : carpeta)?.[1];
  const codigo = cad(a.datos, 'codigo');
  const l = (k: string) => lineaDeRuta(y, [k]);
  switch (a.tipo) {
    case 'leccion': {
      const lec = /^(\d\d)-/.exec(carpeta)?.[1];
      const esperado = modCarpeta && lec ? `M${Number(modCarpeta)}-L${lec}` : undefined;
      if (codigo && esperado && codigo !== esperado)
        a.rep.error('codigo', `el código ${codigo} no coincide con la carpeta (se esperaba ${esperado})`, l('codigo'));
      break;
    }
    case 'modulo': {
      const n = a.datos['numero'];
      if (modCarpeta && typeof n === 'number' && n !== Number(modCarpeta))
        a.rep.error('codigo', `numero: ${n} no coincide con la carpeta ${carpeta}`, l('numero'));
      break;
    }
    case 'practica':
    case 'ficha': {
      const letra = a.tipo === 'practica' ? 'p' : 'f';
      const m = new RegExp(`^${letra}(\\d\\d)-`).exec(carpeta);
      if (!m) a.rep.error('ruta', `la carpeta debe empezar por ${letra}NN- (p. ej., ${letra}07-…)`);
      else if (codigo && codigo !== `${letra.toUpperCase()}${m[1]}`)
        a.rep.error('codigo', `el código ${codigo} no coincide con la carpeta (se esperaba ${letra.toUpperCase()}${m[1]})`, l('codigo'));
      break;
    }
    case 'caso': {
      const m = /^ci-(\d\d)-/.exec(carpeta);
      if (!m) a.rep.error('ruta', 'la carpeta del caso debe empezar por ci-NN-');
      else if (codigo && codigo !== `CI-${m[1]}`) a.rep.error('codigo', `el código ${codigo} no coincide con la carpeta (CI-${m[1]})`, l('codigo'));
      break;
    }
    case 'ejercicio': {
      const slugMod = carpeta.replace(/^\d\d-/, '');
      const modulo = cad(a.datos, 'modulo');
      if (modulo && modulo !== slugMod) a.rep.error('codigo', `modulo: ${modulo} no coincide con la carpeta ${carpeta}`, l('modulo'));
      const serie = cad(a.datos, 'serie');
      const letra = /serie-([abc])\.mdx$/.exec(a.archivo)?.[1]?.toUpperCase();
      if (serie && letra && serie !== letra) a.rep.error('codigo', `serie: ${serie} no coincide con el archivo (serie-${letra.toLowerCase()})`, l('serie'));
      break;
    }
    default:
      break;
  }
}

function existeLeccion(ctx: Contexto, codigo: string) {
  return ctx.lecciones.get(codigo);
}

/** Referencias del frontmatter a otras entradas. */
function referenciasFrontmatter(a: Analisis, y: YamlConLineas): void {
  const { ctx, rep, datos } = a;
  const codigoPropio = cad(datos, 'codigo');
  const ordenPropio = codigoPropio ? ctx.lecciones.get(codigoPropio)?.orden : undefined;
  const refLecciones = (campo: string, anteriores: boolean) => {
    lista(datos, campo).forEach((c, i) => {
      if (typeof c !== 'string') return;
      if (/^P\d\d$/.test(c)) {
        if (!ctx.practicas.has(c)) rep.error('referencia', `${campo}: la práctica ${c} no existe`, lineaDeRuta(y, [campo, i]));
        return;
      }
      const l = existeLeccion(ctx, c);
      if (!l) rep.error('referencia', `${campo}: la lección ${c} no existe`, lineaDeRuta(y, [campo, i]));
      else if (c === codigoPropio) rep.error('referencia', `${campo}: una lección no puede referirse a sí misma`, lineaDeRuta(y, [campo, i]));
      else if (anteriores && ordenPropio !== undefined && l.orden > ordenPropio)
        rep.aviso('referencia', `${campo}: ${c} es posterior a ${codigoPropio}`, lineaDeRuta(y, [campo, i]));
    });
  };
  const refCodigos = (campo: string, mapa: Map<string, InfoEntrada>, nombre: string) => {
    lista(datos, campo).forEach((c, i) => {
      if (typeof c === 'string' && !mapa.has(c)) rep.error('referencia', `${campo}: ${nombre} ${c} no existe`, lineaDeRuta(y, [campo, i]));
    });
  };
  switch (a.tipo) {
    case 'leccion':
      refLecciones('prerrequisitos', true);
      refLecciones('repasoDe', true);
      refCodigos('practicas', ctx.practicas, 'la práctica');
      refCodigos('fichas', ctx.fichas, 'la ficha');
      lista(datos, 'herramientas').forEach((h, i) => {
        const o = comoObjeto(h);
        const t = cad(o, 'tipo');
        const id = cad(o, 'id');
        if (!id) return;
        const mapa = t === 'simulador' ? ctx.simuladores : ctx.calculadoras;
        const e = mapa.get(id);
        if (!e) rep.error('referencia', `herramientas: no existe ${t ?? 'la herramienta'} «${id}»`, lineaDeRuta(y, ['herramientas', i, 'id']));
        else if (t === 'simulador') {
          const retos = new Set(lista(e.datos, 'retos').map((r) => cad(comoObjeto(r), 'id')));
          for (const r of cadenas(o, 'retos'))
            if (!retos.has(r)) rep.aviso('referencia', `herramientas: el simulador «${id}» no tiene el reto «${r}»`, lineaDeRuta(y, ['herramientas', i, 'retos']));
        }
      });
      lista(datos, 'terminosClave').forEach((t, i) => {
        const o = comoObjeto(t);
        const s = cad(o, 'slug');
        if (s && !ctx.glosario.has(s))
          rep.aviso('glosario', `terminosClave: «${s}» no existe en src/content/glosario (propónlo en terminos-propuestos.yaml)`, lineaDeRuta(y, ['terminosClave', i, 'slug']));
        const def = cad(o, 'definicion');
        if (def && contarPalabrasTexto(def) > 30) rep.aviso('glosario', `terminosClave: la definición de «${s}» supera 30 palabras`, lineaDeRuta(y, ['terminosClave', i]));
      });
      break;
    case 'practica':
      refLecciones('prerrequisitos', false);
      refLecciones('lecciones', false);
      refCodigos('fichas', ctx.fichas, 'la ficha');
      cadenas(datos, 'simuladores').forEach((s, i) => {
        if (!ctx.simuladores.has(s)) rep.error('referencia', `simuladores: «${s}» no existe`, lineaDeRuta(y, ['simuladores', i]));
      });
      break;
    case 'ficha':
    case 'caso':
    case 'simulador':
    case 'calculadora':
      refLecciones('lecciones', false);
      break;
    case 'glosario':
      cadenas(datos, 'relacionados').forEach((s, i) => {
        if (!ctx.glosario.has(s)) rep.aviso('glosario', `relacionados: «${s}» no existe en el glosario`, lineaDeRuta(y, ['relacionados', i]));
      });
      break;
    default:
      break;
  }
}

async function validarMdx(a: Analisis): Promise<void> {
  const { rep, res } = a;
  const { yaml, fuente } = separarFrontmatter(a.texto);
  if (yaml === null) {
    rep.error('frontmatter', 'falta el frontmatter (--- … ---) al inicio del archivo', 1);
    return;
  }
  const y = parsearYaml(yaml, 1);
  for (const e of y.errores) rep.error('yaml', e.mensaje, e.linea, e.columna);
  if (y.errores.length) return;
  const crudo = comoObjeto(y.datos);
  const validado = validarConEsquema(a.tipo, crudo, y, rep);
  a.datos = validado ?? crudo;
  res.estado = cad(crudo, 'estado');
  a.publicado = res.estado !== undefined && res.estado !== 'borrador';

  coherenciaRuta(a, y);
  referenciasFrontmatter(a, y);
  for (const h of buscarProhibidos(a.texto)) res.hallazgos.push(h);
  if (a.tipo === 'simulador') await validarSimuladorDatos(a, y);
  if (a.tipo === 'calculadora') validarCalculadoraDatos(a, y);

  // --- cuerpo
  const formato = a.archivo.endsWith('.md') ? 'md' : 'mdx';
  let arbol: Nodo;
  try {
    arbol = procesador(formato).parse(fuente) as unknown as Nodo;
  } catch (e) {
    errorMdx(rep, e);
    return;
  }
  try {
    await compile(fuente, { format: formato, remarkPlugins: pluginsRemark() as never });
  } catch (e) {
    errorMdx(rep, e);
  }
  await revisarCuerpo(a, arbol, fuente);
}

/** Error de sintaxis MDX con una pista para las trampas habituales (contratos §3). */
function errorMdx(rep: Rep, e: unknown): void {
  const o = comoObjeto(e);
  const razon = String(o['reason'] ?? mensajeDe(e));
  let pista = '';
  if (/before name|tag name|attribute name|closing tag|end of file in (?:tag|element)/i.test(razon))
    pista = ' — en prosa no escribas «<» seguido de letra o número (usa «menor que» o $<$) y cierra cada componente';
  else if (/expression|brace|acorn/i.test(razon)) pista = ' — las llaves sueltas abren expresiones: escribe \\{ y \\} en la prosa';
  rep.error('mdx', `no compila: ${razon}${pista}`, Number(o['line']) || undefined, Number(o['column']) || undefined);
}

async function revisarCuerpo(a: Analisis, arbol: Nodo, fuente: string): Promise<void> {
  const { rep, ctx, res } = a;
  const prefijo = prefijoRevision(a);
  const idsRevision = new Map<string, number>();
  const idsEjercicio = new Set<string>();
  const idsEsquema = new Set<string>();
  const marcasAst: { id: string; tipo: string; severidad: string; estado: string; linea: number | undefined }[] = [];
  let simuladores = 0;
  const ladder = await cargarLadder();
  let avisoLadder = false;
  const parsearEsquema = (src: string, linea: number | undefined, donde: string) => {
    if (!ladder.parsear) {
      if (!avisoLadder) rep.info('esquema', ladder.motivo, linea);
      avisoLadder = true;
      return;
    }
    const r = ladder.parsear(src);
    for (const e of r.errores) rep.error('esquema', `${donde}: ${e.mensaje} (línea ${e.linea} del esquema)`, linea !== undefined ? linea + e.linea : undefined, e.columna);
    for (const e of r.avisos) rep.aviso('esquema', `${donde}: ${e.mensaje} (línea ${e.linea} del esquema)`, linea !== undefined ? linea + e.linea : undefined);
  };

  recorrer(arbol, (n, padres) => {
    const linea = lineaDe(n);
    if (n.type === 'heading' && n.depth === 1) rep.error('encabezado', 'no uses encabezados «# »: el título lo pone la página; empieza en «## »', linea);
    if (n.type === 'math' || n.type === 'inlineMath') {
      const e = revisarKatex(String(n.value ?? ''), n.type === 'math');
      if (e) rep.error('katex', `KaTeX no puede renderizar la fórmula: ${e}`, linea, columnaDe(n));
    }
    if (n.type === 'code' && n.lang === 'esquema') {
      const meta = n.meta ?? '';
      const id = /\bid\s*=\s*"([^"]+)"/.exec(meta)?.[1];
      if (!/\btitulo\s*=\s*"[^"]+"/.test(meta)) rep.aviso('esquema', '```esquema sin titulo="…"', linea);
      if (!id) rep.aviso('esquema', '```esquema sin id="…" (p. ej., id="m5-l04-f02")', linea);
      else if (idsEsquema.has(id)) rep.error('esquema', `id de esquema repetido: ${id}`, linea);
      else idsEsquema.add(id);
      parsearEsquema(String(n.value ?? ''), linea, 'esquema');
    }
    if (n.type === 'image') {
      if (/^(https?:)?\/\//.test(n.url ?? '')) rep.error('terceros', `imagen externa ${n.url}: no se hacen peticiones a terceros; usa una figura propia`, linea);
      else rep.aviso('figura', 'usa <Figura src="./img/…svg" alt="…" /> en vez de imágenes markdown', linea);
    }
    if (n.type === 'text' && typeof n.value === 'string' && a.tipo !== 'glosario') {
      for (const r of REGLAS_TERMINOLOGIA) {
        for (const m of n.value.matchAll(r.re)) {
          const antes = n.value.slice(0, m.index ?? 0);
          const dentro = (antes.match(/\(/g) ?? []).length > (antes.match(/\)/g) ?? []).length;
          if (r.parentesis && dentro) continue;
          rep.aviso(r.regla, `«${m[0]}»: ${r.mensaje}`, linea);
        }
      }
    }
    if (!esJsx(n)) return;
    const nombre = n.name ?? '';
    if (!nombre) return;
    if (/^[a-z]/.test(nombre)) {
      if (['script', 'style', 'iframe', 'object', 'embed'].includes(nombre)) rep.error('html', `<${nombre}> no está permitido en el contenido`, linea);
      if (nombre === 'h1') rep.error('encabezado', 'no uses <h1> en el contenido', linea);
      if (nombre === 'img') rep.aviso('figura', 'usa <Figura> en vez de <img>', linea);
      return;
    }
    if (!ctx.componentes.has(nombre.split('.')[0] ?? nombre)) {
      const origen = ctx.componentesOrigen === 'contrato' ? 'en la lista del contrato (§3)' : 'en src/components/mdx';
      rep.error('componente', `<${nombre}> no existe ${origen}`, linea);
      return;
    }
    const at = atributos(n);
    const enGuiado = padres.some((p) => esJsx(p) && p.name === 'EjemploGuiado');
    switch (nombre) {
      case 'Revision': {
        const id = atrCadena(at, 'id') ?? '';
        for (const [k, v] of at) {
          if (!ATRIBUTOS_REVISION.includes(k)) rep.aviso('revision', `<Revision> atributo desconocido «${k}»`, linea);
          if (v.clase === 'expresion' && !(v.evaluable && typeof v.valor === 'string'))
            rep.error('revision', `<Revision ${k}={…}>: usa comillas ("…"); el lector de retención solo entiende texto literal`, linea);
        }
        if (!id) rep.error('revision', '<Revision> sin id', linea);
        else {
          if (prefijo && !prefijo.re.test(id)) rep.error('revision', `id «${id}» con formato incorrecto: se esperaba algo como «${prefijo.ejemplo}»`, linea);
          if (idsRevision.has(id)) rep.error('revision', `id de <Revision> repetido: ${id} (ya en la línea ${idsRevision.get(id)})`, linea);
          idsRevision.set(id, linea ?? 0);
        }
        const tipo = atrCadena(at, 'tipo');
        const sev = atrCadena(at, 'severidad');
        const est = atrCadena(at, 'estado');
        const conf = atrCadena(at, 'confianza');
        if (!tipo || !(TIPOS_REVISION as readonly string[]).includes(tipo))
          rep.error('revision', `<Revision id="${id}"> tipo «${tipo ?? ''}» inválido (${TIPOS_REVISION.join(' | ')})`, linea);
        if (!sev || !SEVERIDADES.includes(sev)) rep.error('revision', `<Revision id="${id}"> severidad «${sev ?? ''}» inválida (baja | media | alta)`, linea);
        if (est === undefined) rep.aviso('revision', `<Revision id="${id}"> sin estado (al generar: estado="pendiente")`, linea);
        else if (!ESTADOS_REVISION.includes(est)) rep.error('revision', `<Revision id="${id}"> estado «${est}» inválido (pendiente | corregido | aprobado)`, linea);
        if (conf === undefined) rep.aviso('revision', `<Revision id="${id}"> sin confianza (alta | media | baja)`, linea);
        else if (!CONFIANZAS.includes(conf)) rep.error('revision', `<Revision id="${id}"> confianza «${conf}» inválida (alta | media | baja)`, linea);
        if (!atrCadena(at, 'motivo')?.trim()) rep.error('revision', `<Revision id="${id}"> sin motivo`, linea);
        if ((tipo === 'normativa' || tipo === 'tabla') && !atrCadena(at, 'ref')?.trim()) rep.aviso('revision', `<Revision id="${id}"> de tipo ${tipo} sin ref`, linea);
        if (!n.children?.length) rep.error('revision', `<Revision id="${id}"> debe envolver el pasaje marcado (no puede ir vacía)`, linea);
        if (padres.some((p) => esJsx(p) && p.name === 'Revision')) rep.error('revision', `<Revision id="${id}"> anidada dentro de otra <Revision>`, linea);
        marcasAst.push({ id, tipo: tipo ?? '', severidad: sev ?? 'media', estado: est ?? 'pendiente', linea });
        break;
      }
      case 'ValorTabla': {
        const tabla = atrCadena(at, 'tabla');
        const columna = atrCadena(at, 'columna');
        // fila: texto, número o lista (fila compuesta: fila={['12 AWG', 'cobre']}), como admite el componente.
        const atFila = at.get('fila');
        const vFila = atFila?.evaluable ? atFila.valor : undefined;
        const fila: FilaValorTabla | undefined =
          typeof vFila === 'string' || typeof vFila === 'number'
            ? vFila
            : Array.isArray(vFila) && vFila.length > 0 && vFila.every((p) => typeof p === 'string' || typeof p === 'number')
              ? (vFila as (string | number)[])
              : undefined;
        if (!tabla || fila === undefined || String(fila).trim() === '' || !columna) {
          rep.error('tabla', '<ValorTabla> necesita tabla, fila y columna (texto entre comillas; fila también admite una lista: fila={[\'12 AWG\', \'cobre\']})', linea);
          break;
        }
        const filaTxt = textoFilaValorTabla(fila);
        const t = ctx.tablas.get(tabla);
        if (!t) {
          rep.error('tabla', `<ValorTabla>: la tabla «${tabla}» no existe en src/data/tablas`, linea);
          break;
        }
        if (!t.datos) {
          rep.error('tabla', `<ValorTabla>: la tabla «${tabla}» no es JSON válido`, linea);
          break;
        }
        // Misma búsqueda que el componente: «clave» → 1.ª columna → fila compuesta.
        const cand = filasCandidatas(t.datos, fila);
        if (buscarValorTablaComponente) {
          // El componente lanza si la tabla, la columna o la fila no existen, si la fila es ambigua o si la celda está vacía.
          try {
            buscarValorTablaComponente(t.datos, { tabla, fila, columna });
          } catch (e) {
            rep.error('tabla', mensajeDe(e), linea);
          }
        } else {
          const cols = lista(t.datos, 'columnas').map((c) => cad(comoObjeto(c), 'id') ?? '');
          if (!cols.includes(columna)) {
            rep.error('tabla', `<ValorTabla>: la tabla «${tabla}» no tiene la columna «${columna}» (columnas: ${cols.join(', ')})`, linea);
            break;
          }
          const f = cand.usadas[0];
          if (!f) {
            const muestras = lista(t.datos, 'filas')
              .map(comoObjeto)
              .slice(0, 6)
              .map((r) => String(r['clave'] ?? r[cand.primera]))
              .join(', ');
            rep.error('tabla', `<ValorTabla>: la tabla «${tabla}» no tiene la fila «${filaTxt}» (se busca en «clave», en la 1.ª columna «${cand.primera}» o como fila compuesta «valor1 · valor2»: ${muestras}…)`, linea);
          } else if (cand.usadas.length > 1) {
            const donde = cand.criterio === 'clave' ? '«clave»' : cand.criterio === 'primera' ? `la 1.ª columna «${cand.primera}»` : 'las primeras columnas';
            rep.error(
              'tabla',
              `<ValorTabla>: la fila «${filaTxt}» es ambigua en «${tabla}» (${cand.usadas.length} filas coinciden en ${donde}); ` +
                'escribe una fila compuesta («12 AWG · cobre») o pon un campo «clave» único en cada fila',
              linea,
            );
          } else if (f[columna] === null || f[columna] === undefined || f[columna] === '')
            rep.error('tabla', `<ValorTabla>: la celda [${filaTxt}, ${columna}] de «${tabla}» está vacía`, linea);
        }
        // Tabla con «clave» consultada por la 1.ª columna: hoy coincide una sola fila, pero esa columna no
        // identifica las filas de la tabla (p. ej., «12 AWG» es cobre y aluminio). Se exige la clave.
        // (Si coinciden varias, el componente ya informa de la ambigüedad arriba.)
        if (cand.conClave && cand.criterio === 'primera' && cand.porPrimera.length === 1) {
          const c = cand.porPrimera[0]!['clave'];
          rep.error(
            'tabla',
            `<ValorTabla>: la tabla «${tabla}» identifica sus filas por «clave» y fila="${filaTxt}" no es ninguna clave ` +
              `(solo coincide por la 1.ª columna «${cand.primera}»). ` +
              (c !== undefined && c !== null && c !== '' ? `Usa fila="${String(c)}"` : 'Esa fila no tiene «clave»: añádesela en la tabla y úsala'),
            linea,
          );
        }
        break;
      }
      case 'Figura': {
        const src = atrCadena(at, 'src');
        const alt = atrCadena(at, 'alt');
        if (!alt?.trim()) rep.error('figura', '<Figura> sin alt (describe la función de la figura)', linea);
        else if (alt.trim().length < 15) rep.aviso('figura', '<Figura> alt muy corto: describe la función, no el aspecto', linea);
        if (!src) {
          rep.error('figura', '<Figura> sin src', linea);
          break;
        }
        if (/^(https?:)?\/\//.test(src)) {
          rep.error('terceros', `<Figura src="${src}">: solo figuras propias, sin peticiones a terceros`, linea);
          break;
        }
        const destino = path.resolve(path.dirname(a.archivo), src);
        const existe = existsSync(destino);
        if (!existe) rep.error('figura', `<Figura src="${src}">: el archivo no existe`, linea);
        if (!src.endsWith('.svg')) rep.error('figura', `<Figura src="${src}">: solo se admiten figuras .svg propias (el build lo rechaza)`, linea);
        // <Figura> solo carga src/content/**/img/*.svg (import.meta.glob): fuera de una carpeta img/ el build falla.
        const relDestino = aPosix(path.relative(ctx.raiz, destino));
        const enImg = RE_RUTA_FIGURA.test(relDestino);
        if (src.endsWith('.svg') && !enImg)
          rep.error('figura', `<Figura src="${src}">: la figura debe estar en una carpeta img/ dentro de src/content (p. ej., «./img/${path.basename(src)}»); <Figura> no busca en otro sitio`, linea);
        const otros = ctx.svgs.get(path.basename(src)) ?? [];
        if (otros.length > 1) rep.error('figura', `el nombre ${path.basename(src)} se repite en src/content: ${otros.join(', ')}`, linea);
        // Lo que rechaza prepararSvg (javascript:, on…, <script>, sin viewBox…) rompe el build.
        if (existe && enImg && prepararSvgComponente && alt?.trim()) {
          try {
            prepararSvgComponente(readFileSync(destino, 'utf8'), { alt, prefijo: path.basename(src, '.svg') });
          } catch (e) {
            rep.error('figura', `<Figura src="${src}">: el build rechaza este SVG: ${mensajeDe(e)}`, linea);
          }
        }
        break;
      }
      case 'Pendiente':
        if (a.publicado) rep.error('pendiente', `<Pendiente id="${atrCadena(at, 'id') ?? ''}"> no puede quedar en contenido «${res.estado}»`, linea);
        if (!['diagrama', 'grafico', 'foto'].includes(atrCadena(at, 'tipo') ?? '')) rep.aviso('pendiente', '<Pendiente> tipo debe ser diagrama | grafico', linea);
        if (!atrCadena(at, 'id') || !atrCadena(at, 'descripcion')) rep.aviso('pendiente', '<Pendiente> necesita id y descripcion', linea);
        break;
      case 'EjemploResuelto':
        revisarEjemploResuelto(a, n, at, linea);
        break;
      case 'Ejercicio':
        revisarEjercicio(a, n, at, linea, idsEjercicio);
        break;
      case 'EjemploGuiado':
        if (!buscarJsx(n.children ?? [], 'Paso').some((p) => atributos(p).has('oculto')))
          rep.aviso('ejemplo', '<EjemploGuiado> sin pasos ocultos («Ahora tú» necesita 2–3)', linea);
        break;
      case 'Paso':
        if (enGuiado) {
          const r = at.get('respuesta');
          if (r) {
            const v = r.clase === 'cadena' ? String(r.valor) : r.evaluable ? String(r.valor) : '';
            if (!/^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(v.trim()))
              rep.error('ejemplo', `<Paso respuesta="${v}">: número con punto decimal (p. ej., "6.25")`, linea);
            const tol = atrCadena(at, 'tolerancia');
            if (tol !== undefined && !/^\d+(?:\.\d+)?$/.test(tol.trim())) rep.error('ejemplo', `<Paso tolerancia="${tol}">: número con punto decimal`, linea);
          } else if (at.has('oculto') && !at.has('pregunta')) rep.aviso('ejemplo', '<Paso oculto> necesita pregunta="…" o respuesta="…"', linea);
        }
        break;
      case 'Esquema': {
        const cod = at.get('codigo');
        if (!cod || !cod.evaluable || typeof cod.valor !== 'string') rep.error('esquema', '<Esquema codigo={`…`}>: el código debe ser una plantilla literal sin ${…}', linea);
        else parsearEsquema(cod.valor, linea, '<Esquema>');
        if (!atrCadena(at, 'titulo')) rep.aviso('esquema', '<Esquema> sin titulo', linea);
        break;
      }
      case 'Simulador': {
        simuladores++;
        const id = atrCadena(at, 'id');
        if (!id || !ctx.simuladores.has(id)) rep.error('referencia', `<Simulador id="${id ?? ''}">: el simulador no existe en src/content/simuladores`, linea);
        break;
      }
      case 'Calculadora': {
        const id = atrCadena(at, 'id');
        if (!id || !ctx.calculadoras.has(id)) rep.error('referencia', `<Calculadora id="${id ?? ''}">: la calculadora no existe en src/content/calculadoras`, linea);
        break;
      }
      case 'Herramienta': {
        const tipo = atrCadena(at, 'tipo');
        const id = atrCadena(at, 'id') ?? '';
        if (tipo !== 'simulador' && tipo !== 'calculadora') {
          rep.error('referencia', `<Herramienta tipo="${tipo ?? ''}">: debe ser simulador | calculadora`, linea);
          break;
        }
        const e = (tipo === 'simulador' ? ctx.simuladores : ctx.calculadoras).get(id);
        if (!e) rep.error('referencia', `<Herramienta>: no existe ${tipo} «${id}»`, linea);
        const reto = atrCadena(at, 'reto');
        if (e && reto && !lista(e.datos, 'retos').some((r) => cad(comoObjeto(r), 'id') === reto))
          rep.aviso('referencia', `<Herramienta reto="${reto}">: el simulador «${id}» no tiene ese reto`, linea);
        if (!aTexto(n as never).trim()) rep.aviso('referencia', '<Herramienta> sin tarea ni resultado esperado', linea);
        break;
      }
      case 'FichaDescarga': {
        const id = atrCadena(at, 'id');
        if (!id || !ctx.fichasPorSlug.has(id)) rep.error('referencia', `<FichaDescarga id="${id ?? ''}">: la ficha no existe en src/content/fichas`, linea);
        break;
      }
      case 'Termino': {
        const s = atrCadena(at, 'slug');
        if (!s) rep.error('glosario', '<Termino> sin slug', linea);
        else if (!ctx.glosario.has(s)) rep.aviso('glosario', `<Termino slug="${s}">: el término no existe en el glosario`, linea);
        break;
      }
      case 'Seguridad': {
        const nv = atrCadena(at, 'nivel');
        if (!nv || !['peligro', 'advertencia', 'precaucion'].includes(nv)) rep.error('componente', `<Seguridad nivel="${nv ?? ''}">: peligro | advertencia | precaucion`, linea);
        break;
      }
      case 'Nota': {
        const t = atrCadena(at, 'tipo');
        if (!t || !['dato', 'recuerda', 'en-campo'].includes(t)) rep.error('componente', `<Nota tipo="${t ?? ''}">: dato | recuerda | en-campo`, linea);
        break;
      }
      case 'Formula': {
        if (!atrCadena(at, 'nombre')) rep.aviso('componente', '<Formula> sin nombre', linea);
        const v = at.get('variables');
        if (v && (!v.evaluable || !Array.isArray(v.valor) || !v.valor.every((x) => esObjeto(x) && typeof x['s'] === 'string' && typeof x['d'] === 'string')))
          rep.aviso('componente', "<Formula variables={…}>: lista literal de {s:'…', d:'…', u:'…'}", linea);
        if (!buscarTipo(n, 'math')) rep.aviso('componente', '<Formula> sin bloque $$…$$ (deja una línea en blanco antes y después)', linea);
        break;
      }
      case 'Comprueba':
        if (!atrCadena(at, 'pregunta')?.trim()) rep.error('componente', '<Comprueba> sin pregunta="…"', linea);
        break;
      case 'Norma':
        if (!atrCadena(at, 'ref')?.trim()) rep.error('componente', '<Norma> sin ref="…"', linea);
        break;
      case 'Tabla':
        if (!atrCadena(at, 'titulo')) rep.aviso('componente', '<Tabla> sin titulo', linea);
        break;
      default:
        break;
    }
  });

  // Las marcas deben leerse igual con el lector de retención (regex de src/lib/content/revisiones.ts).
  const marcasRegex = extraerRevisiones(fuente);
  const porId = new Map(marcasRegex.map((m) => [m.id, m]));
  for (const m of marcasAst) {
    const r = porId.get(m.id);
    if (!r) rep.error('revision-lectura', `<Revision id="${m.id}"> no la detecta el lector de retención: evita «>» dentro de los atributos y no la cierres con «/>»`, m.linea);
    else if (r.tipo !== m.tipo || r.severidad !== m.severidad || r.estado !== m.estado)
      rep.error('revision-lectura', `<Revision id="${m.id}"> se lee distinto en la retención (tipo/severidad/estado): revisa comillas y «>» en los atributos`, m.linea);
  }
  if (marcasRegex.length > marcasAst.length) {
    const ast = new Set(marcasAst.map((m) => m.id));
    for (const r of marcasRegex)
      if (!ast.has(r.id)) rep.error('revision-lectura', `el lector de retención encuentra una <Revision id="${r.id}"> que no es un componente real (¿dentro de un comentario o de código?)`);
  }
  const retenedoras = marcasRegex.filter(retiene);
  if (retenedoras.length && a.publicado)
    rep.info('retencion', `página RETENIDA hasta aprobar: ${retenedoras.map((r) => `${r.id} (${r.tipo}, ${r.severidad})`).join(', ')}`);

  // --- palabras
  const palabras = contarPalabrasArbol(arbol);
  res.palabras = palabras;
  const rango = RANGO_PALABRAS[a.tipo];
  if (a.publicado && rango && (palabras < rango[0] || palabras > rango[1]))
    rep.aviso('palabras', `${palabras} palabras de prosa; se esperan ${rango[0]}–${rango[1]}`);

  if (a.tipo === 'leccion' && a.publicado) revisarLeccion(a, arbol, palabras, simuladores);
  if (a.tipo === 'practica' && a.publicado && !buscarJsx([arbol], 'Seguridad').length)
    rep.aviso('seccion', 'la práctica no tiene ningún recuadro <Seguridad>');
  if (a.tipo === 'ejercicio' && a.publicado && !buscarJsx([arbol], 'Ejercicio').length) rep.aviso('ejercicio', 'la serie no tiene ningún <Ejercicio>');
}

function buscarTipo(n: Nodo, tipo: string): boolean {
  let hay = false;
  recorrer(n, (x) => {
    if (x.type === tipo) hay = true;
  });
  return hay;
}

function revisarEjemploResuelto(a: Analisis, n: Nodo, at: Map<string, Atributo>, linea: number | undefined): void {
  const { rep } = a;
  if (!atrCadena(at, 'titulo')) rep.aviso('ejemplo', '<EjemploResuelto> sin titulo', linea);
  const hijos = n.children ?? [];
  for (const h of ['Datos', 'Paso', 'Resultado', 'Comprobacion'])
    if (!buscarJsx(hijos, h).length) rep.aviso('ejemplo', `<EjemploResuelto> sin <${h}>`, linea);
  const v = at.get('verificar');
  if (!v) {
    let numerico = false;
    recorrer(n, (x) => {
      if ((x.type === 'inlineMath' || x.type === 'math') && /\d/.test(String(x.value ?? ''))) numerico = true;
    });
    if (numerico) rep.aviso('verificar', '<EjemploResuelto> con números pero sin verificar={[…]} (obligatorio en todo ejemplo numérico)', linea);
    return;
  }
  if (!v.evaluable) {
    rep.error('verificar', "verificar={…} no es literal: usa [{expr:'1500/120', esperado:12.5}]", linea);
    return;
  }
  const items = Array.isArray(v.valor) ? v.valor : [v.valor];
  if (!items.length) rep.error('verificar', 'verificar={[]} vacío', linea);
  items.forEach((it, i) => comprobarItem(rep, it, i, linea, 'verificar'));
}

function comprobarItem(rep: Rep, it: unknown, i: number, linea: number | undefined, campo: string): void {
  if (!esObjeto(it) || typeof it['expr'] !== 'string' || typeof it['esperado'] !== 'number') {
    rep.error('verificar', `${campo}[${i}]: se esperaba {expr:'…', esperado: número, tol?}`, linea);
    return;
  }
  const expr = it['expr'];
  const esperado = it['esperado'];
  const tol = typeof it['tol'] === 'number' ? it['tol'] : 0.005;
  const abs = typeof it['abs'] === 'number' ? it['abs'] : undefined;
  try {
    const obtenido = evaluar(expr);
    const ok = abs !== undefined ? Math.abs(obtenido - esperado) <= abs : Math.abs(obtenido - esperado) <= Math.abs(esperado) * tol + 1e-12;
    if (!ok)
      rep.error('verificar', `«${expr}» = ${redondear(obtenido)} pero el texto dice ${esperado} (tolerancia ${abs !== undefined ? `±${abs}` : `${redondear(tol * 100)} %`})`, linea);
  } catch (e) {
    rep.error('verificar', `«${expr}»: ${mensajeDe(e)}`, linea);
  }
}

const redondear = (x: number) => Number(x.toPrecision(6));

function dentroDeTolerancia(obtenido: number, valor: number, tolerancia: unknown, relDefecto: number): boolean {
  const t = comoObjeto(tolerancia);
  if (typeof t['abs'] === 'number') return Math.abs(obtenido - valor) <= t['abs'] + 1e-12;
  const rel = typeof t['rel'] === 'number' ? t['rel'] : relDefecto;
  return Math.abs(obtenido - valor) <= Math.abs(valor) * rel + 1e-12;
}
function describirTolerancia(tolerancia: unknown, relDefecto: number): string {
  const t = comoObjeto(tolerancia);
  if (typeof t['abs'] === 'number') return `±${t['abs']}`;
  return `${redondear((typeof t['rel'] === 'number' ? t['rel'] : relDefecto) * 100)} %`;
}

function revisarEjercicio(a: Analisis, n: Nodo, at: Map<string, Atributo>, linea: number | undefined, ids: Set<string>): void {
  const { rep } = a;
  const id = atrCadena(at, 'id') ?? '';
  const modCarpeta = /^(\d\d)-/.exec(path.basename(path.dirname(a.archivo)))?.[1];
  if (a.tipo === 'ejercicio') {
    if (!/^EJ-M[1-6]-\d{3}$/.test(id)) rep.error('ejercicio', `<Ejercicio id="${id}">: formato EJ-M<n>-<nnn>`, linea);
    else if (modCarpeta && id.slice(4, 5) !== String(Number(modCarpeta))) rep.error('ejercicio', `<Ejercicio id="${id}"> no corresponde al módulo ${Number(modCarpeta)}`, linea);
  } else if (!/^EJ-(?:M[1-6]|CI\d\d)-\d{3}$/.test(id)) rep.error('ejercicio', `<Ejercicio id="${id}">: formato EJ-M<n>-<nnn> o EJ-CI<nn>-<nnn>`, linea);
  if (ids.has(id)) rep.error('ejercicio', `<Ejercicio id="${id}"> repetido`, linea);
  ids.add(id);
  const dif = at.get('dificultad');
  const dv = dif?.clase === 'cadena' ? Number(dif.valor) : dif?.valor;
  if (!dif || ![1, 2, 3].includes(Number(dv))) rep.error('ejercicio', `<Ejercicio id="${id}"> dificultad={1|2|3}`, linea);
  const tipo = atrCadena(at, 'tipo');
  if (!tipo || !TIPOS_EJERCICIO.includes(tipo)) rep.error('ejercicio', `<Ejercicio id="${id}"> tipo «${tipo ?? ''}» inválido (${TIPOS_EJERCICIO.join(' | ')})`, linea);
  for (const h of ['Enunciado', 'Solucion']) if (!buscarJsx(n.children ?? [], h).length) rep.error('ejercicio', `<Ejercicio id="${id}"> sin <${h}>`, linea);
  const r = at.get('respuesta');
  const v = at.get('verificar');
  if (r && !r.evaluable) rep.error('ejercicio', `<Ejercicio id="${id}"> respuesta={{…}} no es literal`, linea);
  if (v && !v.evaluable) rep.error('verificar', `<Ejercicio id="${id}"> verificar={{…}} no es literal`, linea);
  const resp = r?.evaluable ? comoObjeto(r.valor) : {};
  const valor = resp['valor'];
  if (typeof valor === 'number') {
    const expr = v?.evaluable ? cad(comoObjeto(v.valor), 'expr') : undefined;
    if (!expr) {
      (tipo === 'calculo' ? rep.error : rep.aviso)('verificar', `<Ejercicio id="${id}"> con respuesta numérica sin verificar={{expr:'…'}}`, linea);
      return;
    }
    try {
      const obtenido = evaluar(expr);
      if (!dentroDeTolerancia(obtenido, valor, resp['tolerancia'], 0.005))
        rep.error('verificar', `<Ejercicio id="${id}">: «${expr}» = ${redondear(obtenido)} pero respuesta.valor = ${valor} (tolerancia ${describirTolerancia(resp['tolerancia'], 0.005)})`, linea);
    } catch (e) {
      rep.error('verificar', `<Ejercicio id="${id}">: «${expr}»: ${mensajeDe(e)}`, linea);
    }
  } else if (tipo === 'calculo') rep.aviso('ejercicio', `<Ejercicio id="${id}" tipo="calculo"> sin respuesta={{valor, unidad, tolerancia}}`, linea);
}

/* ------------------------------------------------------------------ lección: plantilla, quiz, autoevaluación */

function claveSeccion(titulo: string): ClaveSeccion | null {
  const t = normalizar(titulo);
  for (const s of SECCIONES_PLANTILLA) {
    const k = normalizar(s.titulo);
    if (t === k) return s.clave;
    const crudo = titulo.trim().normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    if (crudo.startsWith(`${k}:`) || crudo.startsWith(`${k} —`) || crudo.startsWith(`${k} –`) || crudo.startsWith(`${k} -`)) return s.clave;
  }
  return null;
}

interface Seccion {
  titulo: string;
  clave: ClaveSeccion | null;
  linea: number | undefined;
  nodos: Nodo[];
}

function seccionesH2(arbol: Nodo): { previas: Nodo[]; secciones: Seccion[] } {
  const previas: Nodo[] = [];
  const secciones: Seccion[] = [];
  for (const n of arbol.children ?? []) {
    if (n.type === 'heading' && n.depth === 2) {
      const titulo = aTexto(n as never);
      secciones.push({ titulo, clave: claveSeccion(titulo), linea: lineaDe(n), nodos: [] });
    } else (secciones.at(-1)?.nodos ?? previas).push(n);
  }
  return { previas, secciones };
}

function revisarLeccion(a: Analisis, arbol: Nodo, palabras: number, simuladores: number): void {
  const { rep, datos } = a;
  const codigo = cad(datos, 'codigo') ?? '';
  const modulo = Number(/^M(\d)/.exec(codigo)?.[1] ?? 0);
  const esPrimera = codigo === 'M1-L01';
  const { secciones } = seccionesH2(arbol);
  const orden = SECCIONES_PLANTILLA.map((s) => s.clave as ClaveSeccion);
  const presentes = secciones.filter((s) => s.clave);
  const tiene = (k: ClaveSeccion) => presentes.some((s) => s.clave === k);
  const titulo = (k: ClaveSeccion) => SECCIONES_PLANTILLA.find((s) => s.clave === k)!.titulo;

  const herramientas = lista(datos, 'herramientas').length > 0;
  const datoLocal = extraerRevisiones(a.texto).some((r) => r.tipo === 'dato-local');
  const obligatorias: ClaveSeccion[] = ['por-que-importa', 'ejemplo-resuelto', 'ahora-tu', 'errores-comunes', 'resumen', 'normas-y-fuentes'];
  if (!esPrimera) obligatorias.push('antes-de-empezar');
  if (modulo >= 2) obligatorias.push('seguridad');
  if (herramientas) obligatorias.push('practica');
  for (const k of obligatorias) if (!tiene(k)) rep.error('seccion', `falta la sección «## ${titulo(k)}» de la plantilla`);
  if (datoLocal && !tiene('en-venezuela')) rep.aviso('seccion', 'hay marcas dato-local pero no la sección «## En Venezuela»');

  // Orden
  let ultimo = -1;
  let ultimoTitulo = '';
  const vistas = new Set<string>();
  for (const s of presentes) {
    const i = orden.indexOf(s.clave!);
    if (vistas.has(s.clave!)) rep.error('seccion', `la sección «${s.titulo}» está repetida`, s.linea);
    vistas.add(s.clave!);
    if (i < ultimo) rep.error('seccion', `«${s.titulo}» debe ir antes de «${ultimoTitulo}» (orden de la plantilla)`, s.linea);
    else {
      ultimo = i;
      ultimoTitulo = s.titulo;
    }
  }
  if (secciones[0] && secciones[0].clave !== 'por-que-importa' && tiene('por-que-importa'))
    rep.error('seccion', '«## ¿Por qué importa?» debe ser la primera sección', secciones[0].linea);

  // Bloques de concepto: entre «Antes de empezar»/«¿Por qué importa?» y «Ejemplo resuelto».
  const iEj = secciones.findIndex((s) => s.clave === 'ejemplo-resuelto');
  let iIni = secciones.findIndex((s) => s.clave === 'antes-de-empezar');
  if (iIni < 0) iIni = secciones.findIndex((s) => s.clave === 'por-que-importa');
  const conceptos = secciones.filter((s, i) => !s.clave && i > iIni && (iEj < 0 || i < iEj));
  if (!conceptos.length) rep.error('seccion', 'no hay bloques de concepto (## …) entre «Antes de empezar» y «Ejemplo resuelto»');
  if (conceptos.length > 5) rep.aviso('seccion', `${conceptos.length} bloques de concepto: la plantilla prevé 1–4`);
  for (const c of conceptos) if (!buscarJsx(c.nodos, 'Comprueba').length) rep.aviso('seccion', `el bloque «${c.titulo}» no termina con <Comprueba>`, c.linea);
  secciones.forEach((s, i) => {
    if (!s.clave && iEj >= 0 && i > iEj) rep.aviso('seccion', `«## ${s.titulo}» no está en la plantilla (después de «Ejemplo resuelto» solo van secciones fijas)`, s.linea);
  });
  const sec = (k: ClaveSeccion) => secciones.find((s) => s.clave === k);
  const ae = sec('antes-de-empezar');
  if (ae && buscarJsx(ae.nodos, 'Comprueba').length < 2 && !esPrimera) rep.aviso('seccion', '«Antes de empezar» debe tener 2 <Comprueba> de repaso', ae.linea);
  const ej = sec('ejemplo-resuelto');
  if (ej && !buscarJsx(ej.nodos, 'EjemploResuelto').length) rep.aviso('seccion', '«Ejemplo resuelto» sin <EjemploResuelto>', ej.linea);
  const at = sec('ahora-tu');
  if (at && !buscarJsx(at.nodos, 'EjemploGuiado').length) rep.aviso('seccion', '«Ahora tú» sin <EjemploGuiado>', at.linea);
  const pr = sec('practica');
  if (pr && !buscarJsx(pr.nodos, 'Herramienta').length && !buscarJsx(pr.nodos, 'Simulador').length && !buscarJsx(pr.nodos, 'Calculadora').length)
    rep.error('seccion', '«Practica» sin <Herramienta> (tarea concreta y resultado esperado)', pr.linea);
  const seg = sec('seguridad');
  if (seg && !buscarJsx(seg.nodos, 'Seguridad').length) rep.aviso('seccion', '«Seguridad» sin recuadro <Seguridad nivel="…">', seg.linea);
  const ec = sec('errores-comunes');
  if (ec && !buscarJsx(ec.nodos, 'ErroresComunes').length) rep.aviso('seccion', '«Errores comunes» sin <ErroresComunes>', ec.linea);
  const rs = sec('resumen');
  if (rs) {
    const res = buscarJsx(rs.nodos, 'Resumen')[0];
    if (!res) rep.aviso('seccion', '«Resumen» sin <Resumen>', rs.linea);
    else {
      const l = (res.children ?? []).find((c) => c.type === 'list');
      const n = l?.children?.length ?? 0;
      if (n !== 5) rep.aviso('seccion', `<Resumen> con ${n} viñetas (se esperan 5)`, lineaDe(res));
    }
  }

  // Autoevaluación y quiz
  const autos = buscarJsx([arbol], 'Autoevaluacion');
  if (!autos.length) rep.error('quiz', 'falta <Autoevaluacion /> (obligatorio en lecciones)');
  if (autos.length > 1) rep.aviso('quiz', '<Autoevaluacion /> aparece más de una vez', lineaDe(autos[1]));
  if (simuladores > 1) rep.aviso('componente', `${simuladores} <Simulador> incrustados: máximo 1 por lección`);
  revisarQuizDeLeccion(a, codigo, esPrimera);

  // Tiempo de lectura (≈170 palabras/min)
  const lect = datos['lecturaMin'];
  if (typeof lect === 'number' && palabras > 0) {
    const esperado = palabras / 170;
    if (Math.abs(lect - esperado) > Math.max(3, esperado * 0.4))
      rep.aviso('lectura', `lecturaMin: ${lect} no cuadra con ${palabras} palabras (≈${Math.round(esperado)} min)`);
  }
}

function revisarQuizDeLeccion(a: Analisis, codigo: string, esPrimera: boolean): void {
  const { rep } = a;
  const dir = path.dirname(a.archivo);
  const f = path.join(dir, 'quiz.yaml');
  if (!existsSync(f)) {
    const mal = readdirSync(dir).find((x) => /^quiz\.ya?ml$/i.test(x));
    rep.error('quiz', mal ? `falta quiz.yaml junto a la lección: hay «${mal}», pero Astro solo carga «quiz.yaml»; renómbralo` : 'falta quiz.yaml junto a la lección');
    return;
  }
  const y = parsearYaml(readFileSync(f, 'utf8'));
  if (y.errores.length) return; // lo informa la validación del propio quiz
  const preguntas = lista(comoObjeto(y.datos), 'preguntas');
  if (preguntas.length < 6 || preguntas.length > 8) rep.error('quiz', `quiz.yaml tiene ${preguntas.length} preguntas (se esperan 6–8)`);
  const repaso = preguntas.filter((p) => typeof comoObjeto(p)['repasoDe'] === 'string');
  if (!esPrimera && repaso.length < 2)
    rep.error('quiz', `quiz.yaml tiene ${repaso.length} pregunta${repaso.length === 1 ? '' : 's'} de repaso (repasoDe); se esperan 2–3`);
  if (repaso.length > 3) rep.aviso('quiz', `quiz.yaml tiene ${repaso.length} preguntas de repaso (se esperan 2–3)`);
  const tipos = new Set(preguntas.map((p) => cad(comoObjeto(p), 'tipo')));
  if (/verificar=/.test(a.texto) && !tipos.has('numerica')) rep.aviso('quiz', 'lección de cálculo sin pregunta numérica en quiz.yaml');
  if (/```esquema|<Esquema\b/.test(a.texto) && !tipos.has('encontrar-falla')) rep.aviso('quiz', 'lección con esquemas sin pregunta encontrar-falla en quiz.yaml');
  if (/<Pasos\b/.test(a.texto) && !tipos.has('ordenar')) rep.aviso('quiz', 'lección de procedimiento sin pregunta ordenar en quiz.yaml');
  void codigo;
}

/* ------------------------------------------------------------------ quiz.yaml */

async function validarQuiz(a: Analisis): Promise<void> {
  const { rep, ctx } = a;
  const y = parsearYaml(a.texto);
  for (const e of y.errores) rep.error('yaml', e.mensaje, e.linea, e.columna);
  if (y.errores.length) return;
  validarConEsquema('quiz', y.datos, y, rep);
  for (const h of buscarProhibidos(a.texto)) a.res.hallazgos.push(h);

  const leccion = leerFrontmatter(path.join(path.dirname(a.archivo), 'index.mdx'));
  const codigoLeccion = cad(leccion, 'codigo');
  a.res.estado = cad(leccion, 'estado');
  const ordenPropio = codigoLeccion ? ctx.lecciones.get(codigoLeccion)?.orden : undefined;
  const ladder = await cargarLadder();
  let avisoLadder = false;

  const preguntas = lista(comoObjeto(y.datos), 'preguntas');
  preguntas.forEach((pp, i) => {
    const p = comoObjeto(pp);
    const id = cad(p, 'id') ?? `#${i + 1}`;
    const L = (...r: PropertyKey[]) => lineaDeRuta(y, ['preguntas', i, ...r]);
    const tipo = cad(p, 'tipo');
    // KaTeX en los textos
    const textos: [string, PropertyKey[]][] = [];
    for (const k of ['enunciado', 'explicacion', 'sintoma', 'retroVerdadero', 'retroFalso']) {
      const v = cad(p, k);
      if (v) textos.push([v, [k]]);
    }
    lista(p, 'opciones').forEach((o, j) => {
      for (const k of ['texto', 'retro']) {
        const v = cad(comoObjeto(o), k);
        if (v) textos.push([v, ['opciones', j, k]]);
      }
    });
    lista(p, 'elementos').forEach((v, j) => typeof v === 'string' && textos.push([v, ['elementos', j]]));
    for (const [t, r] of textos) for (const e of katexEnLinea(t)) rep.error('katex', `${id}: ${e}`, L(...r));

    // repaso espaciado
    const rd = cad(p, 'repasoDe');
    if (rd) {
      const l = ctx.lecciones.get(rd);
      if (!l) rep.error('referencia', `${id}: repasoDe ${rd} no existe`, L('repasoDe'));
      else if (rd === codigoLeccion) rep.error('referencia', `${id}: repasoDe no puede ser la propia lección`, L('repasoDe'));
      else if (ordenPropio !== undefined && l.orden > ordenPropio) rep.error('referencia', `${id}: repasoDe ${rd} es una lección posterior`, L('repasoDe'));
    }

    switch (tipo) {
      case 'numerica': {
        const resp = comoObjeto(p['respuesta']);
        const valor = resp['valor'];
        const expr = cad(comoObjeto(p['verificar']), 'expr');
        if (!expr) {
          rep.error('verificar', `${id}: pregunta numérica sin verificar: { expr: "…" } (obligatorio)`, L());
          break;
        }
        if (typeof valor !== 'number') break;
        try {
          const obtenido = evaluar(expr);
          if (!dentroDeTolerancia(obtenido, valor, resp['tolerancia'], 0.02))
            rep.error('verificar', `${id}: «${expr}» = ${redondear(obtenido)} pero respuesta.valor = ${valor} (tolerancia ${describirTolerancia(resp['tolerancia'], 0.02)})`, L('verificar', 'expr'));
        } catch (e) {
          rep.error('verificar', `${id}: «${expr}»: ${mensajeDe(e)}`, L('verificar', 'expr'));
        }
        lista(p, 'erroresComunes').forEach((ec, j) => {
          const v = comoObjeto(ec)['valor'];
          if (typeof v === 'number' && dentroDeTolerancia(v, valor, resp['tolerancia'], 0.02))
            rep.aviso('quiz', `${id}: erroresComunes[${j}] (${v}) cae dentro de la tolerancia de la respuesta correcta`, L('erroresComunes', j));
        });
        break;
      }
      case 'encontrar-falla': {
        const esq = cad(p, 'esquema') ?? '';
        lista(p, 'candidatos').forEach((c, j) => {
          const cid = cad(comoObjeto(c), 'id') ?? '';
          if (!objetivoEnEsquema(cid, esq)) rep.error('quiz', `${id}: el candidato «${cid}» no existe en el esquema`, L('candidatos', j, 'id'));
        });
        if (!ladder.parsear) {
          if (!avisoLadder) rep.info('esquema', ladder.motivo, L('esquema'));
          avisoLadder = true;
        } else {
          const base = L('esquema') ?? 0;
          const r = ladder.parsear(esq);
          for (const e of r.errores) rep.error('esquema', `${id}: ${e.mensaje} (línea ${e.linea} del esquema)`, base + e.linea, e.columna);
          for (const e of r.avisos) rep.aviso('esquema', `${id}: ${e.mensaje} (línea ${e.linea} del esquema)`, base + e.linea);
        }
        break;
      }
      case 'ordenar': {
        const el = cadenas(p, 'elementos').map(normalizar);
        if (new Set(el).size !== el.length) rep.error('quiz', `${id}: elementos repetidos en una pregunta de ordenar`, L('elementos'));
        break;
      }
      case 'relacionar': {
        const izq = lista(p, 'pares').map((x) => normalizar(cad(comoObjeto(x), 'izquierda') ?? ''));
        const der = lista(p, 'pares').map((x) => normalizar(cad(comoObjeto(x), 'derecha') ?? ''));
        if (new Set(izq).size !== izq.length || new Set(der).size !== der.length) rep.error('quiz', `${id}: pares repetidos en una pregunta de relacionar`, L('pares'));
        break;
      }
      case 'opcion-unica':
      case 'opcion-multiple': {
        const t = lista(p, 'opciones').map((o) => normalizar(cad(comoObjeto(o), 'texto') ?? ''));
        if (new Set(t).size !== t.length) rep.aviso('quiz', `${id}: opciones con el mismo texto`, L('opciones'));
        break;
      }
      default:
        break;
    }
  });
}

/* ------------------------------------------------------------------ simulador y calculadora */

async function validarSimuladorDatos(a: Analisis, y: YamlConLineas): Promise<void> {
  const { rep, datos } = a;
  const motor = cad(datos, 'motor');
  const circuito = cad(datos, 'circuito');
  const repetidos = (campo: string) => {
    const ids = lista(datos, campo).map((x) => cad(comoObjeto(x), 'id'));
    ids.forEach((id, i) => {
      if (id && ids.indexOf(id) !== i) rep.error('simulador', `${campo}: id repetido «${id}»`, lineaDeRuta(y, [campo, i, 'id']));
    });
  };
  repetidos('fallas');
  repetidos('escenarios');
  repetidos('retos');
  if (motor === 'ladder' && a.publicado && !circuito) rep.error('simulador', 'motor: ladder requiere circuito (DSL ```esquema)', lineaDeRuta(y, ['motor']));
  if (motor === 'personalizado' && a.publicado) {
    const comp = cad(datos, 'componente');
    if (!comp) rep.error('simulador', 'motor: personalizado requiere componente', lineaDeRuta(y, ['motor']));
    else if (!existsSync(path.join(a.ctx.raiz, 'src', 'components', 'sim', 'personalizados', comp)))
      rep.error('simulador', `componente: no existe src/components/sim/personalizados/${comp}`, lineaDeRuta(y, ['componente']));
  }
  if (cadenas(datos, 'modos').includes('diagnostico') && !lista(datos, 'fallas').length)
    rep.aviso('simulador', 'modo diagnostico sin fallas definidas', lineaDeRuta(y, ['modos']));
  if (!circuito) return;
  lista(datos, 'fallas').forEach((f, i) => {
    const obj = cad(comoObjeto(f), 'objetivo') ?? '';
    if (!objetivoEnEsquema(obj, circuito)) rep.error('simulador', `fallas[${i}]: el objetivo «${obj}» no existe en el circuito`, lineaDeRuta(y, ['fallas', i, 'objetivo']));
  });
  const ladder = await cargarLadder();
  if (!ladder.parsear) {
    rep.info('esquema', ladder.motivo, lineaDeRuta(y, ['circuito']));
    return;
  }
  const base = lineaDeRuta(y, ['circuito']) ?? 0;
  const r = ladder.parsear(circuito);
  for (const e of r.errores) rep.error('esquema', `circuito: ${e.mensaje} (línea ${e.linea} del esquema)`, base + e.linea, e.columna);
  for (const e of r.avisos) rep.aviso('esquema', `circuito: ${e.mensaje} (línea ${e.linea} del esquema)`, base + e.linea);
  // Variantes del modo libre y circuitos «cableado» de las fallas de diseño: mismo DSL, mismas reglas.
  const otros: { campo: string; ruta: (string | number)[]; dsl: string }[] = [];
  const idsVariante = new Set<string>();
  lista(datos, 'variantes').forEach((v, i) => {
    const o = comoObjeto(v);
    const vid = cad(o, 'id') ?? '';
    if (vid === 'principal' || idsVariante.has(vid))
      rep.error('simulador', `variantes[${i}]: el id «${vid}» está repetido o reservado («principal» es el circuito)`, lineaDeRuta(y, ['variantes', i, 'id']));
    idsVariante.add(vid);
    const dsl = cad(o, 'circuito');
    if (dsl) otros.push({ campo: `variantes[${i}].circuito`, ruta: ['variantes', i, 'circuito'], dsl });
  });
  lista(datos, 'fallas').forEach((f, i) => {
    const dsl = cad(comoObjeto(f), 'cableado');
    if (dsl) otros.push({ campo: `fallas[${i}].cableado`, ruta: ['fallas', i, 'cableado'], dsl });
  });
  for (const x of otros) {
    const b = lineaDeRuta(y, x.ruta) ?? 0;
    const rx = ladder.parsear(x.dsl);
    for (const e of rx.errores) rep.error('esquema', `${x.campo}: ${e.mensaje} (línea ${e.linea} del esquema)`, b + e.linea, e.columna);
    for (const e of rx.avisos) rep.aviso('esquema', `${x.campo}: ${e.mensaje} (línea ${e.linea} del esquema)`, b + e.linea);
  }
  if (r.errores.length) return;
  const escenarios = lista(datos, 'escenarios');
  if (!escenarios.length) return;
  const resultados = await ejecutarEscenariosSimulador(datos, ladder, r.programa);
  if (resultados === null) {
    rep.info('escenarios', ladder.motivoEscenarios || 'no se pueden ejecutar los escenarios');
    return;
  }
  resultados.forEach((res, i) => {
    if (!res.ok) rep.error('escenarios', `escenario «${res.id}»: ${res.detalles.join('; ')}`, lineaDeRuta(y, ['escenarios', i]));
  });
}

/** Ejecuta los escenarios de un simulador. null si el motor aún no está disponible. */
export async function ejecutarEscenariosSimulador(
  datos: Record<string, unknown>,
  ladderOpt?: Ladder,
  programaOpt?: unknown,
): Promise<(ResultadoEscenario & { id: string })[] | null> {
  const ladder = ladderOpt ?? (await cargarLadder());
  const circuito = cad(datos, 'circuito');
  if (!ladder.parsear || !ladder.compilar || !ladder.ejecutarEscenario || !circuito) return null;
  let programa = programaOpt;
  if (programa === undefined) {
    const r = ladder.parsear(circuito);
    if (r.errores.length) return [{ id: '(circuito)', ok: false, detalles: r.errores.map((e) => `línea ${e.linea}: ${e.mensaje}`) }];
    programa = r.programa;
  }
  let netlist: unknown;
  try {
    const c = ladder.compilar(programa, circuito);
    const o = comoObjeto(c);
    // Admite que compilar devuelva la netlist o { netlist, errores }.
    const errs = Array.isArray(o['errores']) ? (o['errores'] as unknown[]).map(aErrorDsl) : [];
    if (errs.length) return [{ id: '(compilación)', ok: false, detalles: errs.map((e) => `línea ${e.linea}: ${e.mensaje}`) }];
    netlist = 'netlist' in o ? o['netlist'] : c;
  } catch (e) {
    return [{ id: '(compilación)', ok: false, detalles: [mensajeDe(e)] }];
  }
  // Las fallas del catálogo cuyo objetivo no existe ya se informan una vez (regla «simulador», con su línea):
  // no se repiten dentro de cada escenario.
  const yaInformadas = lista(datos, 'fallas')
    .map((f) => comoObjeto(f))
    .filter((f) => !objetivoEnEsquema(cad(f, 'objetivo') ?? '', circuito))
    .map((f) => `Falla ${cad(f, 'id') ?? '?'} (`);
  const out: (ResultadoEscenario & { id: string })[] = [];
  for (const esc of lista(datos, 'escenarios')) {
    const id = cad(comoObjeto(esc), 'id') ?? '?';
    const estaticos = (ladder.validarEscenario?.(netlist, esc, datos) ?? []).filter((m) => !yaInformadas.some((p) => m.startsWith(p)));
    if (estaticos.length) {
      out.push({ id, ok: false, detalles: estaticos });
      continue;
    }
    out.push({ id, ...(await ladder.ejecutarEscenario(netlist, esc, datos)) });
  }
  return out;
}

function validarCalculadoraDatos(a: Analisis, y: YamlConLineas): void {
  const { rep, datos, ctx } = a;
  const slug = path.basename(a.archivo, '.mdx');
  const sinVerificar: string[] = [];
  cadenas(datos, 'tablas').forEach((t, i) => {
    const tb = ctx.tablas.get(t);
    if (!tb) rep.error('referencia', `tablas: «${t}» no existe en src/data/tablas`, lineaDeRuta(y, ['tablas', i]));
    else if (tb.datos?.['verificado'] !== true) sinVerificar.push(t);
  });
  if (a.publicado) {
    for (const f of [`src/lib/calc/${slug}.ts`, `src/components/calc/${slug}/Calculadora.astro`])
      if (!existsSync(path.join(ctx.raiz, f))) rep.error('calculadora', `falta ${f}`);
    if (sinVerificar.length) rep.info('retencion', `calculadora RETENIDA: tablas sin verificar (${sinVerificar.join(', ')})`);
  }
}

/* ------------------------------------------------------------------ tablas, enlaces, SVG */

function validarTabla(a: Analisis): void {
  const { rep } = a;
  try {
    JSON.parse(a.texto);
  } catch (e) {
    const m = /line (\d+) column (\d+)/.exec(mensajeDe(e));
    rep.error('json', `JSON inválido: ${mensajeDe(e)}`, m ? Number(m[1]) : undefined, m ? Number(m[2]) : undefined);
    return;
  }
  const y = parsearYaml(a.texto);
  const datos = validarConEsquema('tabla', y.datos, y, rep);
  const d = datos ?? comoObjeto(y.datos);
  const base = path.basename(a.archivo, '.json');
  if (cad(d, 'id') !== base) rep.error('tabla', `id «${cad(d, 'id') ?? ''}» debe coincidir con el nombre del archivo («${base}»)`, lineaDeRuta(y, ['id']));
  for (const k of ['titulo', 'norma', 'seccion', 'edicionTranscrita'])
    if (!cad(d, k)?.trim()) rep.error('tabla', `metadato «${k}» vacío`, lineaDeRuta(y, [k]));
  if (!cadenas(d, 'fuentes').some((f) => f.trim())) rep.error('tabla', 'metadato «fuentes» vacío', lineaDeRuta(y, ['fuentes']));
  const cols = lista(d, 'columnas').map((c) => cad(comoObjeto(c), 'id') ?? '');
  cols.forEach((c, i) => {
    if (cols.indexOf(c) !== i) rep.error('tabla', `columna repetida «${c}»`, lineaDeRuta(y, ['columnas', i]));
  });
  const primera = cols[0];
  const vistos = new Map<string, number>();
  const repetidas = new Map<string, { texto: string; campo: string; veces: number; linea: number | undefined }>();
  lista(d, 'filas').forEach((f, i) => {
    const fila = comoObjeto(f);
    for (const c of cols) if (!(c in fila)) rep.aviso('tabla', `filas[${i}] sin la columna «${c}» (usa null si no aplica)`, lineaDeRuta(y, ['filas', i]));
    for (const k of Object.keys(fila))
      if (!cols.includes(k) && k !== 'clave') rep.error('tabla', `filas[${i}] tiene la clave «${k}» que no es una columna (ni «clave»)`, lineaDeRuta(y, ['filas', i, k]));
    // La fila se identifica por «clave» si existe; si no, por la 1.ª columna (como <ValorTabla>).
    const campo = fila['clave'] !== undefined ? 'clave' : primera;
    if (!campo) return;
    const v = fila[campo];
    if (v === null || v === undefined || v === '') {
      rep.error('tabla', `filas[${i}]: «${campo}» identifica la fila en <ValorTabla> y no puede estar vacía`, lineaDeRuta(y, ['filas', i]));
      return;
    }
    const k = claveFila(v);
    if (vistos.has(k)) {
      const r = repetidas.get(k) ?? { texto: String(v), campo, veces: 1, linea: lineaDeRuta(y, ['filas', i, campo]) };
      r.veces++;
      repetidas.set(k, r);
    }
    vistos.set(k, i);
  });
  // Tabla que mezcla filas con y sin «clave»: <ValorTabla> busca primero en las claves y luego en la 1.ª columna de TODAS.
  {
    const filas = lista(d, 'filas').map(comoObjeto);
    const sinClave = filas.map((f, i) => (f['clave'] === undefined || f['clave'] === null || f['clave'] === '' ? i : -1)).filter((i) => i >= 0);
    if (sinClave.length && sinClave.length < filas.length)
      rep.aviso(
        'tabla',
        `${sinClave.length} fila(s) sin «clave» en una tabla que usa «clave» (filas[${sinClave.slice(0, 6).join('], filas[')}]${sinClave.length > 6 ? ', …' : ''}): pon «clave» en todas`,
        lineaDeRuta(y, ['filas', sinClave[0]!]),
      );
  }
  // Aviso (no error): la tabla puede servir a calculadoras; el error salta donde un <ValorTabla> use una fila ambigua.
  if (repetidas.size) {
    const rs = [...repetidas.values()];
    const lista_ = rs.slice(0, 6).map((r) => `«${r.texto}» ×${r.veces}`).join(', ');
    rep.aviso(
      'tabla',
      `${rs.length} valor(es) repetidos en «${rs[0]!.campo}» (${lista_}${rs.length > 6 ? ', …' : ''}): <ValorTabla fila="…"> sería ambigua en esas filas; usa una fila compuesta («valor1 · valor2») o añade un campo «clave» único a cada fila`,
      rs[0]!.linea,
    );
  }
  if (d['verificado'] === true) {
    if (!cad(d, 'verificadoPor')) rep.error('tabla', 'verificado: true requiere verificadoPor', lineaDeRuta(y, ['verificadoPor']));
    if (!cad(d, 'fechaVerificacion')) rep.error('tabla', 'verificado: true requiere fechaVerificacion', lineaDeRuta(y, ['fechaVerificacion']));
  }
  for (const h of buscarProhibidos(a.texto)) a.res.hallazgos.push(h);
}

function validarEnlaces(a: Analisis): void {
  const { rep, ctx } = a;
  const y = parsearYaml(a.texto);
  for (const e of y.errores) rep.error('yaml', e.mensaje, e.linea, e.columna);
  if (y.errores.length) return;
  const d = validarConEsquema('enlaces', y.datos, y, rep) ?? comoObjeto(y.datos);
  const base = path.basename(a.archivo).replace(/\.ya?ml$/, '');
  if (cad(d, 'categoria') && cad(d, 'categoria') !== base) rep.aviso('enlaces', `categoria «${cad(d, 'categoria')}» distinta del nombre del archivo («${base}»)`, lineaDeRuta(y, ['categoria']));
  const urls = new Map<string, number>();
  lista(d, 'enlaces').forEach((e, i) => {
    const o = comoObjeto(e);
    const url = cad(o, 'url') ?? '';
    if (urls.has(url)) rep.error('enlaces', `url repetida: ${url}`, lineaDeRuta(y, ['enlaces', i, 'url']));
    urls.set(url, i);
    if (url.startsWith('http://')) rep.aviso('enlaces', `usa https: ${url}`, lineaDeRuta(y, ['enlaces', i, 'url']));
    if (cad(o, 'estado') === 'roto') rep.aviso('enlaces', `enlace marcado como roto: ${url}`, lineaDeRuta(y, ['enlaces', i, 'estado']));
    cadenas(o, 'lecciones').forEach((c, j) => {
      if (!ctx.lecciones.has(c)) rep.error('referencia', `enlaces[${i}].lecciones: la lección ${c} no existe`, lineaDeRuta(y, ['enlaces', i, 'lecciones', j]));
    });
  });
  for (const h of buscarProhibidos(a.texto)) a.res.hallazgos.push(h);
}

/** Reglas de figuras propias (contratos §7). */
export function validarSvg(texto: string, rep: Rep, ctx?: Contexto, rel?: string): void {
  const linea = indiceLineas(texto);
  // Los comentarios no llegan a la página (prepararSvg los quita): no cuentan para lo prohibido.
  const sinComentarios = texto.replace(/<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, ' '));
  const prohibido: [RegExp, string][] = [
    [/<script\b/i, '<script> no permitido en figuras'],
    [/<foreignObject\b/i, '<foreignObject> no permitido en figuras'],
    [/<image\b/i, 'imágenes incrustadas no permitidas en figuras'],
    [/\son[a-z]+\s*=/i, 'atributos de evento (on…) no permitidos'],
    [/javascript:/i, 'javascript: no permitido en figuras'],
    [/(?:xlink:)?href\s*=\s*["'](?:https?:)?\/\//i, 'referencias externas no permitidas'],
  ];
  let prohibidos = 0;
  for (const [re, msg] of prohibido) {
    const m = re.exec(sinComentarios);
    if (m) {
      rep.error('svg', msg, linea(m.index));
      prohibidos++;
    }
  }
  // La misma preparación que hace <Figura> en el build: si lanza, el build se rompe.
  let rechazado = false;
  if (prepararSvgComponente) {
    try {
      prepararSvgComponente(texto, { alt: 'validación', prefijo: rel ? path.basename(rel, '.svg') : 'figura' });
    } catch (e) {
      rechazado = true;
      const msg = mensajeDe(e);
      // Lo prohibido ya se informó arriba con su línea; lo demás (sin <svg>, sin viewBox…) se informa aquí.
      if (!(prohibidos > 0 && /no está permitido/.test(msg))) rep.error('svg', `el build rechaza esta figura: ${msg}`);
    }
  }
  if (rel && !RE_RUTA_FIGURA.test(aPosix(rel)))
    rep.aviso('svg', 'este SVG no está en una carpeta img/: <Figura> solo carga src/content/**/img/*.svg y no lo encontrará');
  if (!/<svg\b[^>]*\brole\s*=\s*["']img["']/i.test(texto)) rep.aviso('svg', 'el <svg> debe llevar role="img"');
  if (!/<title\b/i.test(texto)) rep.aviso('svg', 'el <svg> debe llevar <title>');
  const vb = /viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(texto);
  if (!vb) {
    // Si el build ya la rechaza (p. ej., sin viewBox ni width/height), el error ya está informado.
    if (!rechazado) rep.aviso('svg', 'falta viewBox');
  } else if (Number(vb[1]) < 440 || Number(vb[1]) > 480) rep.aviso('svg', `viewBox de ${vb[1]} de ancho (se esperan 440–480)`);
  const colores = new Set<string>();
  for (const m of texto.matchAll(/\b(?:fill|stroke|stop-color|color)\s*(?:=\s*["']|:\s*)([^"';]+)/gi)) {
    const v = (m[1] ?? '').trim();
    if (v && !COLORES_SVG_PERMITIDOS.test(v)) colores.add(v);
  }
  if (colores.size) rep.aviso('svg', `colores fuera de la paleta (usa currentColor o var(--fg|--accent|…)): ${[...colores].slice(0, 6).join(', ')}`);
  for (const m of texto.matchAll(/font-size\s*(?:=\s*["']|:\s*)(\d+(?:\.\d+)?)/gi))
    if (Number(m[1]) < 12) {
      rep.aviso('svg', `texto de ${m[1]} unidades (mínimo 12)`, linea(m.index ?? 0));
      break;
    }
  if (Buffer.byteLength(texto) > 60 * 1024) rep.aviso('svg', `pesa ${Math.round(Buffer.byteLength(texto) / 1024)} KB (máximo recomendado 60 KB)`);
  if (ctx && rel) {
    const n = path.basename(rel);
    const otros = ctx.svgs.get(n) ?? [];
    if (otros.length > 1) rep.error('figura', `el nombre ${n} se repite en src/content: ${otros.join(', ')}`);
  }
}

/* ================================================================== consistencia global */

function lineaEn(texto: string, aguja: string): number | undefined {
  const i = texto.indexOf(aguja);
  return i < 0 ? undefined : indiceLineas(texto)(i);
}

/** Comprobaciones que necesitan ver todo el contenido a la vez. */
export function validarGlobal(ctx: Contexto): HallazgoGlobal[] {
  const out: HallazgoGlobal[] = [];
  const add = (archivo: string, nivel: Nivel, regla: string, mensaje: string, linea?: number) => out.push({ archivo, nivel, regla, mensaje, linea });
  const archivos = listarArchivos(path.join(ctx.raiz, 'src', 'content'));
  const revisiones = new Map<string, string[]>();
  const ejercicios = new Map<string, string[]>();
  const esquemas = new Map<string, string[]>();

  for (const f of archivos) {
    const rel = aPosix(path.relative(ctx.raiz, f));
    if (!/\.mdx?$/.test(f)) continue;
    const texto = readFileSync(f, 'utf8');
    const { fuente } = separarFrontmatter(texto);
    for (const r of extraerRevisiones(fuente)) if (r.id) revisiones.set(r.id, [...(revisiones.get(r.id) ?? []), rel]);
    for (const m of fuente.matchAll(/<Ejercicio\b[^>]*?\bid\s*=\s*"([^"]+)"/g)) ejercicios.set(m[1]!, [...(ejercicios.get(m[1]!) ?? []), rel]);
    for (const m of fuente.matchAll(/^```esquema\b[^\n]*\bid\s*=\s*"([^"]+)"/gm)) esquemas.set(m[1]!, [...(esquemas.get(m[1]!) ?? []), rel]);
  }
  const repetidos = (mapa: Map<string, string[]>, nombre: string, nivel: Nivel) => {
    for (const [id, donde] of mapa)
      if (donde.length > 1)
        for (const r of new Set(donde)) {
          const t = readFileSync(path.join(ctx.raiz, r), 'utf8');
          add(r, nivel, 'ids-globales', `${nombre} «${id}» repetido en: ${[...new Set(donde)].join(', ')}`, lineaEn(t, `"${id}"`));
        }
  };
  repetidos(revisiones, 'id de <Revision>', 'error');
  repetidos(ejercicios, 'id de <Ejercicio>', 'error');
  repetidos(esquemas, 'id de esquema', 'aviso');

  // SVG con nombre repetido
  for (const [n, rutas] of ctx.svgs) if (rutas.length > 1) for (const r of rutas) add(r, 'error', 'figura', `el nombre ${n} se repite en src/content: ${rutas.join(', ')}`);

  // Códigos únicos
  const codigos = new Map<string, string[]>();
  for (const f of archivos) {
    const rel = aPosix(path.relative(ctx.raiz, f));
    const tipo = detectarTipo(rel);
    if (!tipo || !['leccion', 'practica', 'ficha', 'caso', 'simulador', 'calculadora'].includes(tipo)) continue;
    const c = cad(leerFrontmatter(f), 'codigo');
    if (c) codigos.set(c, [...(codigos.get(c) ?? []), rel]);
  }
  for (const [c, rutas] of codigos) if (rutas.length > 1) for (const r of rutas) add(r, 'error', 'codigo', `código ${c} repetido en: ${rutas.join(', ')}`);

  // Numeración contigua de carpetas del curso
  const cursos = path.join(ctx.raiz, 'src', 'content', 'cursos');
  const contiguas = (dir: string, etiqueta: string) => {
    if (!existsSync(dir)) return;
    const nums = readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => /^(\d\d)-/.exec(d.name)?.[1])
      .filter((x): x is string => !!x)
      .map(Number)
      .sort((x, y) => x - y);
    nums.forEach((n, i) => {
      if (n !== i + 1) add(aPosix(path.relative(ctx.raiz, dir)), 'error', 'numeracion', `${etiqueta}: la numeración de carpetas no es contigua (${nums.join(', ')})`);
    });
  };
  contiguas(cursos, 'módulos');
  if (existsSync(cursos)) for (const m of readdirSync(cursos)) if (/^\d\d-/.test(m)) contiguas(path.join(cursos, m), `lecciones de ${m}`);

  // Glosario: términos y sinónimos únicos
  const terminos = new Map<string, string[]>();
  for (const [slug, e] of ctx.glosario) {
    const propios = new Set<string>();
    const t = cad(e.datos, 'termino');
    const claves = [t, cad(e.datos, 'sigla'), ...cadenas(e.datos, 'sinonimos')].filter((x): x is string => !!x).map(normalizar);
    for (const k of claves) {
      if (propios.has(k)) add(e.ruta, 'aviso', 'glosario', `«${k}» aparece dos veces en la misma entrada (${slug})`);
      propios.add(k);
    }
    for (const k of propios) terminos.set(k, [...(terminos.get(k) ?? []), e.ruta]);
  }
  for (const [k, rutas] of terminos) if (rutas.length > 1) for (const r of rutas) add(r, 'error', 'glosario', `el término o sinónimo «${k}» está en varias entradas: ${rutas.join(', ')}`);

  // Referencias de frontmatter (todas las entradas) y quiz.yaml en lecciones publicadas
  for (const [codigo, l] of ctx.lecciones) {
    const abs = path.join(ctx.raiz, l.ruta);
    for (const campo of ['prerrequisitos', 'repasoDe'])
      for (const c of cadenas(l.datos, campo)) if (!ctx.lecciones.has(c)) add(l.ruta, 'error', 'referencia', `${campo}: la lección ${c} no existe`);
    for (const c of cadenas(l.datos, 'practicas')) if (!ctx.practicas.has(c)) add(l.ruta, 'error', 'referencia', `practicas: la práctica ${c} no existe`);
    for (const c of cadenas(l.datos, 'fichas')) if (!ctx.fichas.has(c)) add(l.ruta, 'error', 'referencia', `fichas: la ficha ${c} no existe`);
    if (l.estado !== 'borrador' && !existsSync(path.join(path.dirname(abs), 'quiz.yaml')))
      add(l.ruta, 'error', 'quiz', `${codigo} (${l.estado}) no tiene quiz.yaml`);
    const qf = path.join(path.dirname(abs), 'quiz.yaml');
    if (existsSync(qf)) {
      const y = parsearYaml(readFileSync(qf, 'utf8'));
      lista(comoObjeto(y.datos), 'preguntas').forEach((p, i) => {
        const rd = cad(comoObjeto(p), 'repasoDe');
        const id = cad(comoObjeto(p), 'id') ?? `#${i + 1}`;
        if (rd && !ctx.lecciones.has(rd)) add(aPosix(path.relative(ctx.raiz, qf)), 'error', 'referencia', `${id}: repasoDe ${rd} no existe`, lineaDeRuta(y, ['preguntas', i, 'repasoDe']));
      });
    }
  }
  const otras: [Map<string, InfoEntrada>, string[]][] = [
    [ctx.practicas, ['lecciones', 'prerrequisitos']],
    [ctx.fichas, ['lecciones']],
    [ctx.casos, ['lecciones']],
    [ctx.simuladores, ['lecciones']],
    [ctx.calculadoras, ['lecciones']],
  ];
  for (const [mapa, campos] of otras)
    for (const e of new Set(mapa.values()))
      for (const campo of campos)
        for (const c of cadenas(e.datos, campo)) {
          const existe = /^P\d\d$/.test(c) ? ctx.practicas.has(c) : ctx.lecciones.has(c);
          if (!existe) add(e.ruta, 'error', 'referencia', `${campo}: ${/^P\d\d$/.test(c) ? 'la práctica' : 'la lección'} ${c} no existe`);
        }
  for (const e of new Set(ctx.practicas.values()))
    for (const s of cadenas(e.datos, 'simuladores')) if (!ctx.simuladores.has(s)) add(e.ruta, 'error', 'referencia', `simuladores: «${s}» no existe`);
  for (const e of ctx.calculadoras.values())
    for (const t of cadenas(e.datos, 'tablas')) if (!ctx.tablas.has(t)) add(e.ruta, 'error', 'referencia', `tablas: «${t}» no existe en src/data/tablas`);
  return out;
}

/* ================================================================== varias rutas + formato */

export interface InformeValidacion {
  raiz: string;
  ctx: Contexto;
  resultados: ResultadoArchivo[];
  globales: HallazgoGlobal[];
}

/** Archivos validables bajo una ruta (archivo o carpeta). */
export function archivosValidables(ruta: string, raiz: string): string[] {
  const abs = path.resolve(ruta);
  if (!existsSync(abs)) return [];
  if (statSync(abs).isFile()) return [abs];
  return listarArchivos(abs).filter((f) => detectarTipo(aPosix(path.relative(raiz, f))) !== null || /\.(mdx?|ya?ml)$/.test(f));
}

export async function validarRutas(
  rutas: string[],
  opciones: { raiz?: string | undefined; componentes?: string[] | undefined; global?: boolean | undefined } = {},
): Promise<InformeValidacion> {
  const raiz = opciones.raiz ?? encontrarRaiz(rutas[0] ?? RAIZ_REPO);
  const ctx = crearContexto(raiz, { componentes: opciones.componentes });
  const lista_ = rutas.length ? rutas : [path.join(raiz, 'src', 'content'), path.join(raiz, 'src', 'data', 'tablas')];
  const archivos = [...new Set(lista_.flatMap((r) => archivosValidables(r, raiz)))];
  const resultados: ResultadoArchivo[] = [];
  for (const f of archivos) resultados.push(await validarArchivo(f, ctx));
  const globales = opciones.global ? validarGlobal(ctx) : [];
  return { raiz, ctx, resultados, globales };
}

export const errores = (hs: readonly Hallazgo[]) => hs.filter((h) => h.nivel === 'error');
export const avisos = (hs: readonly Hallazgo[]) => hs.filter((h) => h.nivel === 'aviso');

export function formatearInforme(inf: InformeValidacion, opciones: { estricto?: boolean; color?: boolean; detalle?: boolean } = {}): { texto: string; errores: number; avisos: number } {
  const c = opciones.color
    ? { rojo: (s: string) => `\x1b[31m${s}\x1b[0m`, verde: (s: string) => `\x1b[32m${s}\x1b[0m`, ambar: (s: string) => `\x1b[33m${s}\x1b[0m`, gris: (s: string) => `\x1b[90m${s}\x1b[0m`, neg: (s: string) => `\x1b[1m${s}\x1b[0m` }
    : { rojo: (s: string) => s, verde: (s: string) => s, ambar: (s: string) => s, gris: (s: string) => s, neg: (s: string) => s };
  const lineas: string[] = [];
  let nErr = 0;
  let nAv = 0;
  let borradoresOk = 0;
  const icono = (h: Hallazgo) => (h.nivel === 'error' ? c.rojo('✖') : h.nivel === 'aviso' ? (opciones.estricto ? c.rojo('⚠') : c.ambar('⚠')) : c.gris('ℹ'));
  const donde = (h: Hallazgo) => (h.linea ? `línea ${h.linea}${h.columna ? `:${h.columna}` : ''}: ` : '');
  const globalesPorArchivo = new Map<string, HallazgoGlobal[]>();
  for (const g of inf.globales) globalesPorArchivo.set(g.archivo, [...(globalesPorArchivo.get(g.archivo) ?? []), g]);

  for (const r of inf.resultados) {
    const propios = new Set(r.hallazgos.map((h) => `${h.regla}|${h.mensaje}`));
    const hs = [...r.hallazgos, ...(globalesPorArchivo.get(r.relativo) ?? []).filter((g) => !propios.has(`${g.regla}|${g.mensaje}`))];
    globalesPorArchivo.delete(r.relativo);
    const e = errores(hs).length;
    const av = avisos(hs).length;
    nErr += e;
    nAv += av;
    if (!e && !av && r.estado === 'borrador' && !opciones.detalle) {
      borradoresOk++;
      continue;
    }
    const meta = [r.tipo ? NOMBRE_TIPO[r.tipo] : 'desconocido', r.estado, r.palabras ? `${r.palabras} palabras` : undefined].filter(Boolean).join(', ');
    const mal = e > 0 || (opciones.estricto && av > 0);
    lineas.push(`${mal ? c.rojo('✖') : c.verde('✔')} ${c.neg(r.relativo)} ${c.gris(`(${meta})`)}`);
    const orden = { error: 0, aviso: 1, info: 2 } as const;
    for (const h of [...hs].sort((x, y) => orden[x.nivel] - orden[y.nivel] || (x.linea ?? 0) - (y.linea ?? 0)))
      lineas.push(`   ${icono(h)} ${donde(h)}${h.mensaje} ${c.gris(`[${h.regla}]`)}`);
  }
  for (const [archivo, hs] of globalesPorArchivo) {
    const e = errores(hs).length;
    const av = avisos(hs).length;
    nErr += e;
    nAv += av;
    lineas.push(`${e ? c.rojo('✖') : c.ambar('⚠')} ${c.neg(archivo)} ${c.gris('(consistencia global)')}`);
    for (const h of hs) lineas.push(`   ${icono(h)} ${donde(h)}${h.mensaje} ${c.gris(`[${h.regla}]`)}`);
  }
  if (borradoresOk) lineas.push(c.gris(`✔ ${borradoresOk} archivo(s) en borrador sin problemas (frontmatter y sintaxis)`));
  if (inf.ctx.componentesOrigen === 'contrato') lineas.push(c.gris('ℹ src/components/mdx aún no tiene componentes .astro: se usa la lista del contrato (§3)'));
  const total = inf.resultados.length;
  const resumen = `${total} archivo(s) · ${nErr} error(es) · ${nAv} aviso(s)${opciones.estricto ? ' · modo estricto (los avisos cuentan como errores)' : ''}`;
  const ok = nErr === 0 && (!opciones.estricto || nAv === 0);
  lineas.push('', ok ? c.verde(`✔ ${resumen}`) : c.rojo(`✖ ${resumen}`));
  return { texto: lineas.join('\n'), errores: nErr, avisos: nAv };
}
