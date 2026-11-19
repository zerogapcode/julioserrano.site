/**
 * remark-glosario — autoenlace de términos del glosario (arquitectura §7).
 *
 *  - Lee el frontmatter YAML de `<dir>/*.md` (defecto ./src/content/glosario) una sola vez (caché).
 *    Ignora los términos en `estado: borrador` y los que tienen `autoenlace: false`.
 *  - Enlaza la PRIMERA aparición por documento de cada término: `termino`, `sinonimos` y `sigla`.
 *    Gana la coincidencia más larga; sin distinguir mayúsculas; límites de palabra Unicode.
 *    Excepción deliberada: una `sigla` en MAYÚSCULAS solo coincide escrita igual
 *    («ART» enlaza, «art.» de «LOPCYMAT, art. 53» no).
 *  - No entra en encabezados, enlaces, código, matemáticas ni elementos MDX (<Componente>…).
 *  - Salida: <a class="term" href="/recursos/glosario/<slug>/" data-def="<definición>">texto</a>.
 *  - Los términos enlazados a mano con <Termino slug="…"> (de cualquier parte del documento) cuentan
 *    como ya enlazados: el autoenlace no los repite, y entran en `terminosDetectados`.
 *  - Deja los slugs enlazados (orden del documento) en `file.data.astro.frontmatter.terminosDetectados`.
 *  - Un documento puede desactivar el autoenlace con `glosarioAuto: false` en su frontmatter
 *    (los <Termino> se siguen registrando en `terminosDetectados`).
 *
 * Puro y ejecutable en Node (usa node:fs y yaml).
 */
import fs from 'node:fs';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';
import type { Link, Root, Text } from 'mdast';

export interface TerminoGlosario {
  slug: string;
  termino: string;
  sigla?: string | undefined;
  sinonimos: string[];
  definicion: string;
  autoenlace: boolean;
  estado: string;
}

export interface OpcionesGlosario {
  /** Carpeta del glosario (relativa al directorio de trabajo). Defecto: ./src/content/glosario */
  dir?: string;
  /** Lista de términos ya cargada (pruebas); si se da, no se lee `dir`. */
  terminos?: readonly TerminoGlosario[];
  /** Prefijo de URL (defecto «/recursos/glosario/»). */
  base?: string;
}

/* ------------------------------------------------------------------ carga */

const cache = new Map<string, TerminoGlosario[]>();

/** Vacía la caché de lectura (pruebas, o tras crear términos sin reiniciar el servidor). */
export function limpiarCacheGlosario(): void {
  cache.clear();
  buscadores = new WeakMap();
}

const FRONTMATTER = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)\s*(?:\r?\n|$)/;

const textos = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : typeof v === 'string' ? [v] : [];

/** Lee un .md del glosario. Devuelve null si no tiene frontmatter válido o le falta `termino`. */
export function leerTermino(archivo: string, contenido: string): TerminoGlosario | null {
  const m = FRONTMATTER.exec(contenido);
  if (!m) return null;
  let datos: unknown;
  try {
    datos = parseYaml(m[1] ?? '');
  } catch (err) {
    throw new Error(`remark-glosario: YAML inválido en ${archivo}: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (!datos || typeof datos !== 'object') return null;
  const d = datos as Record<string, unknown>;
  if (typeof d['termino'] !== 'string' || d['termino'].trim() === '') return null;
  const slug = typeof d['slug'] === 'string' && d['slug'] ? d['slug'] : path.basename(archivo).replace(/\.md$/i, '');
  return {
    slug,
    termino: d['termino'].trim(),
    sigla: typeof d['sigla'] === 'string' && d['sigla'].trim() ? d['sigla'].trim() : undefined,
    sinonimos: textos(d['sinonimos']),
    definicion: typeof d['definicion'] === 'string' ? d['definicion'].trim() : '',
    autoenlace: d['autoenlace'] !== false,
    estado: typeof d['estado'] === 'string' ? d['estado'] : 'borrador',
  };
}

/**
 * Lee (con caché) todos los términos PUBLICABLES (estado ≠ borrador) de `dir`.
 * Si la carpeta no existe devuelve [].
 */
export function cargarGlosario(dir: string = './src/content/glosario'): TerminoGlosario[] {
  const abs = path.resolve(dir);
  const guardado = cache.get(abs);
  if (guardado) return guardado;
  let archivos: string[] = [];
  try {
    archivos = fs.readdirSync(abs).filter((f) => /\.md$/i.test(f) && !f.startsWith('_')).sort();
  } catch {
    cache.set(abs, []);
    return [];
  }
  const lista: TerminoGlosario[] = [];
  for (const f of archivos) {
    const ruta = path.join(abs, f);
    const t = leerTermino(ruta, fs.readFileSync(ruta, 'utf8'));
    if (t && t.estado !== 'borrador') lista.push(t);
  }
  cache.set(abs, lista);
  return lista;
}

/* ------------------------------------------------------------------ buscador */

interface Alias {
  termino: TerminoGlosario;
  /** Si existe, la coincidencia debe ser exactamente este texto (siglas en mayúsculas). */
  exacto?: string;
}

interface Buscador {
  regex: RegExp;
  alias: Map<string, Alias>;
}

let buscadores = new WeakMap<readonly TerminoGlosario[], Buscador | null>();

/** Normaliza para comparar: NFC, minúsculas, espacios simples. */
export const clave = (s: string): string => s.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();

/** «corriente nominal (uso común)» → «corriente nominal». */
const limpiarAlias = (s: string): string => s.replace(/\s*\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();

const escaparRegex = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Construye el buscador (regex única, más largo primero) para una lista de términos. */
export function crearBuscador(terminos: readonly TerminoGlosario[]): Buscador | null {
  const alias = new Map<string, Alias>();
  const agregar = (texto: string, termino: TerminoGlosario, esSigla: boolean) => {
    const limpio = limpiarAlias(texto).normalize('NFC');
    if (limpio.length < 2) return;
    const k = clave(limpio);
    if (alias.has(k)) return; // el primero (orden alfabético de slug) gana
    const exacto = esSigla && limpio === limpio.toUpperCase() && /\p{Lu}/u.test(limpio) ? limpio : undefined;
    alias.set(k, exacto ? { termino, exacto } : { termino });
  };
  const ordenados = [...terminos].filter((t) => t.autoenlace && t.estado !== 'borrador').sort((a, b) => a.slug.localeCompare(b.slug));
  for (const t of ordenados) {
    agregar(t.termino, t, false);
    for (const s of t.sinonimos) agregar(s, t, false);
    if (t.sigla) agregar(t.sigla, t, true);
  }
  if (alias.size === 0) return null;
  const alternativas = [...alias.keys()]
    .sort((a, b) => b.length - a.length || a.localeCompare(b))
    .map((k) => escaparRegex(k).replace(/ /g, '\\s+'));
  const regex = new RegExp(`(?<![\\p{L}\\p{N}_])(?:${alternativas.join('|')})(?![\\p{L}\\p{N}_])`, 'giu');
  return { regex, alias };
}

function obtenerBuscador(terminos: readonly TerminoGlosario[]): Buscador | null {
  if (buscadores.has(terminos)) return buscadores.get(terminos) ?? null;
  const b = crearBuscador(terminos);
  buscadores.set(terminos, b);
  return b;
}

/* ------------------------------------------------------------------ transformación */

/** Nodos cuyo contenido NUNCA se enlaza. */
const SALTAR = new Set([
  'heading',
  'link',
  'linkReference',
  'definition',
  'footnoteDefinition',
  'code',
  'inlineCode',
  'math',
  'inlineMath',
  'html',
  'image',
  'imageReference',
  'yaml',
  'toml',
  'mdxJsxFlowElement',
  'mdxJsxTextElement',
  'mdxFlowExpression',
  'mdxTextExpression',
  'mdxjsEsm',
]);

interface NodoConHijos {
  type: string;
  children: Array<{ type: string; value?: unknown; children?: unknown }>;
}

interface ArchivoVFile {
  path?: string | undefined;
  data: Record<string, unknown>;
}

function frontmatterDe(file: ArchivoVFile): Record<string, unknown> | undefined {
  const astro = file.data['astro'] as { frontmatter?: Record<string, unknown> } | undefined;
  return astro?.frontmatter;
}

/** Slug propio si el archivo procesado es una entrada del glosario (no se enlaza a sí misma). */
function slugPropio(file: ArchivoVFile, dir: string): string | undefined {
  if (!file.path) return undefined;
  const abs = path.resolve(file.path);
  if (path.dirname(abs) !== path.resolve(dir)) return undefined;
  return path.basename(abs).replace(/\.mdx?$/i, '');
}

/** Nombre del componente de enlace manual al glosario. */
const COMPONENTE_TERMINO = 'Termino';

interface NodoMdxJsx {
  type: 'mdxJsxFlowElement' | 'mdxJsxTextElement';
  name?: string | null;
  attributes?: Array<{ type: string; name?: string; value?: unknown }>;
  children?: unknown[];
}

const esMdxJsx = (n: { type: string }): n is NodoMdxJsx => n.type === 'mdxJsxFlowElement' || n.type === 'mdxJsxTextElement';

/** slug literal de un <Termino slug="…"> (undefined si no lo es o si el slug es una expresión). */
function slugDeTermino(n: { type: string }): string | undefined {
  if (!esMdxJsx(n) || n.name !== COMPONENTE_TERMINO) return undefined;
  const a = n.attributes?.find((x) => x.type === 'mdxJsxAttribute' && x.name === 'slug');
  return typeof a?.value === 'string' && a.value.trim() ? a.value.trim() : undefined;
}

/** Recorre todo el árbol (también dentro de componentes MDX) y devuelve los slugs de <Termino>. */
function slugsDeTermino(raiz: { type: string; children?: unknown }): string[] {
  const slugs: string[] = [];
  const pila: Array<{ type: string; children?: unknown }> = [raiz];
  while (pila.length > 0) {
    const n = pila.pop()!;
    const s = slugDeTermino(n);
    if (s) slugs.push(s);
    if (Array.isArray(n.children)) for (let i = n.children.length - 1; i >= 0; i--) pila.push(n.children[i] as { type: string });
  }
  return slugs;
}

export default function remarkGlosario(opciones: OpcionesGlosario = {}) {
  const dir = opciones.dir ?? './src/content/glosario';
  const base = opciones.base ?? '/recursos/glosario/';

  return (tree: Root, file: ArchivoVFile): void => {
    const fm = frontmatterDe(file);
    const auto = !(fm && fm['glosarioAuto'] === false);
    const terminos = opciones.terminos ?? cargarGlosario(dir);
    const publicables = new Set(terminos.filter((t) => t.estado !== 'borrador').map((t) => t.slug));

    const propio = slugPropio(file, dir);
    const enlazados = new Set<string>();
    if (propio) enlazados.add(propio);
    const detectados: string[] = [];
    const anotar = (slug: string): void => {
      if (!detectados.includes(slug)) detectados.push(slug);
    };
    // <Termino> manuales: cuentan como enlazados en TODO el documento (aunque aparezcan después).
    const manuales = new Set(slugsDeTermino(tree as unknown as { type: string }).filter((s) => publicables.has(s)));
    for (const s of manuales) enlazados.add(s);

    const escribir = (): void => {
      if (detectados.length === 0) return;
      const astro = (file.data['astro'] ??= {}) as { frontmatter?: Record<string, unknown> };
      astro.frontmatter ??= {};
      astro.frontmatter['terminosDetectados'] = detectados;
    };

    const buscador = auto ? obtenerBuscador(terminos) : null;
    if (!buscador) {
      // Sin autoenlace: solo se registran los <Termino> en orden del documento.
      for (const s of slugsDeTermino(tree as unknown as { type: string })) if (manuales.has(s)) anotar(s);
      escribir();
      return;
    }

    const enlazarTexto = (valor: string): Array<Text | Link> | null => {
      const texto = valor.normalize('NFC');
      const re = buscador.regex;
      re.lastIndex = 0;
      const salida: Array<Text | Link> = [];
      let ultimo = 0;
      let m: RegExpExecArray | null;
      while ((m = re.exec(texto))) {
        const encontrado = m[0];
        const a = buscador.alias.get(clave(encontrado));
        if (!a || enlazados.has(a.termino.slug)) continue;
        if (a.exacto !== undefined && encontrado !== a.exacto) continue;
        enlazados.add(a.termino.slug);
        anotar(a.termino.slug);
        if (m.index > ultimo) salida.push({ type: 'text', value: texto.slice(ultimo, m.index) });
        salida.push({
          type: 'link',
          url: `${base}${a.termino.slug}/`,
          title: null,
          children: [{ type: 'text', value: encontrado }],
          data: { hProperties: { className: ['term'], dataDef: a.termino.definicion } },
        });
        ultimo = m.index + encontrado.length;
      }
      if (salida.length === 0) return null;
      if (ultimo < texto.length) salida.push({ type: 'text', value: texto.slice(ultimo) });
      return salida;
    };

    const recorrer = (padre: NodoConHijos): void => {
      for (let i = 0; i < padre.children.length; i++) {
        const hijo = padre.children[i]!;
        const manual = slugDeTermino(hijo);
        if (manual && manuales.has(manual)) {
          anotar(manual);
          continue;
        }
        if (SALTAR.has(hijo.type)) {
          // Ahí no se autoenlaza, pero sí se registran (en orden) los <Termino> que contenga.
          for (const s of slugsDeTermino(hijo)) if (manuales.has(s)) anotar(s);
          continue;
        }
        if (hijo.type === 'text' && typeof hijo.value === 'string') {
          const nuevos = enlazarTexto(hijo.value);
          if (nuevos) {
            padre.children.splice(i, 1, ...nuevos);
            i += nuevos.length - 1;
          }
          continue;
        }
        if (Array.isArray(hijo.children)) recorrer(hijo as NodoConHijos);
      }
    };
    recorrer(tree as unknown as NodoConHijos);
    escribir();
  };
}
