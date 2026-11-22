/**
 * Informe de marcas <Revision> para el dueño (CSV o Markdown).
 *
 *   node scripts/informe-revisiones.ts                       → Markdown a stdout
 *   node scripts/informe-revisiones.ts --formato csv         → CSV a stdout
 *   node scripts/informe-revisiones.ts --salida revisiones.csv [--separador ";"]
 *   node scripts/informe-revisiones.ts --salida revisiones.md --pendientes
 *
 *   --formato md|csv   (si no se da, se deduce de la extensión de --salida; por defecto md)
 *   --salida <archivo> escribe el informe en ese archivo (CSV con BOM UTF-8 para Excel)
 *   --pendientes       omite las marcas con estado="aprobado"
 *   --separador <c>    separador del CSV («,» por defecto; «;» para Excel en español)
 *   --raiz <dir>       carpeta que contiene src/content (por defecto, el repositorio)
 *
 * Lee las marcas con el MISMO lector que la regla de retención (src/lib/content/revisiones.ts).
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml } from 'yaml';
import { extraerRevisiones, retiene } from '../src/lib/content/revisiones.ts';

const RAIZ_REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export interface FilaRevision {
  archivo: string;
  linea: number;
  id: string;
  tipo: string;
  severidad: string;
  estado: string;
  confianza: string;
  ref: string;
  motivo: string;
  retiene: boolean;
  estadoContenido: string;
  revisadoPor: string;
  fecha: string;
  extracto: string;
}

export interface TablaPendiente {
  id: string;
  titulo: string;
  calculadoras: string[];
}

const leerDir = (d: string) => readdirSync(d, { withFileTypes: true });

function listar(dir: string): string[] {
  const out: string[] = [];
  if (!existsSync(dir)) return out;
  const pila = [dir];
  while (pila.length) {
    const d = pila.pop()!;
    let entradas: ReturnType<typeof leerDir> = [];
    try {
      entradas = leerDir(d);
    } catch {
      entradas = [];
    }
    for (const e of entradas) {
      if (e.name.startsWith('.')) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) pila.push(p);
      else out.push(p);
    }
  }
  return out.sort();
}

function frontmatter(texto: string): { datos: Record<string, unknown>; cuerpo: string } {
  const m = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n?---[ \t]*(?:\r?\n|$)/.exec(texto);
  if (!m) return { datos: {}, cuerpo: texto };
  let datos: Record<string, unknown> = {};
  try {
    const v: unknown = parseYaml(m[1] ?? '');
    if (v && typeof v === 'object' && !Array.isArray(v)) datos = v as Record<string, unknown>;
  } catch {
    datos = {};
  }
  return { datos, cuerpo: texto.slice(m[0].length) };
}

function atributoDeEtiqueta(etiqueta: string, nombre: string): string {
  const m = new RegExp(`\\s${nombre}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(etiqueta);
  return m ? (m[1] ?? m[2] ?? '') : '';
}

/** Todas las marcas <Revision> de src/content (MDX y MD). */
export function recolectarRevisiones(raiz: string = RAIZ_REPO): FilaRevision[] {
  const filas: FilaRevision[] = [];
  for (const archivo of listar(path.join(raiz, 'src', 'content'))) {
    if (!/\.mdx?$/.test(archivo)) continue;
    const texto = readFileSync(archivo, 'utf8');
    if (!texto.includes('<Revision')) continue;
    const { datos, cuerpo } = frontmatter(texto);
    const desplazamiento = texto.length - cuerpo.length;
    const rel = path.relative(raiz, archivo).split(path.sep).join('/');
    for (const r of extraerRevisiones(cuerpo)) {
      const re = new RegExp(`<Revision\\b[^>]*\\sid\\s*=\\s*["']${r.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["'][^>]*>`);
      const m = re.exec(cuerpo);
      const indice = m ? desplazamiento + m.index : -1;
      const linea = indice >= 0 ? texto.slice(0, indice).split('\n').length : 0;
      const etiqueta = m?.[0] ?? '';
      filas.push({
        archivo: rel,
        linea,
        id: r.id,
        tipo: r.tipo,
        severidad: r.severidad,
        estado: r.estado,
        confianza: r.confianza ?? '',
        ref: r.ref ?? '',
        motivo: r.motivo ?? '',
        retiene: retiene(r),
        estadoContenido: typeof datos['estado'] === 'string' ? datos['estado'] : '',
        revisadoPor: atributoDeEtiqueta(etiqueta, 'revisadoPor'),
        fecha: atributoDeEtiqueta(etiqueta, 'fecha'),
        extracto: r.extracto,
      });
    }
  }
  return filas;
}

/** Tablas con verificado ≠ true y las calculadoras que retienen. */
export function tablasPendientes(raiz: string = RAIZ_REPO): TablaPendiente[] {
  const calcs: { slug: string; tablas: string[] }[] = [];
  for (const f of listar(path.join(raiz, 'src', 'content', 'calculadoras'))) {
    if (!f.endsWith('.mdx')) continue;
    const { datos } = frontmatter(readFileSync(f, 'utf8'));
    const t = Array.isArray(datos['tablas']) ? datos['tablas'].filter((x): x is string => typeof x === 'string') : [];
    calcs.push({ slug: path.basename(f, '.mdx'), tablas: t });
  }
  const out: TablaPendiente[] = [];
  for (const f of listar(path.join(raiz, 'src', 'data', 'tablas'))) {
    if (!f.endsWith('.json')) continue;
    let d: Record<string, unknown> = {};
    try {
      d = JSON.parse(readFileSync(f, 'utf8')) as Record<string, unknown>;
    } catch {
      d = {};
    }
    if (d['verificado'] === true) continue;
    const id = path.basename(f, '.json');
    out.push({ id, titulo: String(d['titulo'] ?? ''), calculadoras: calcs.filter((c) => c.tablas.includes(id)).map((c) => c.slug) });
  }
  return out;
}

const COLUMNAS: [keyof FilaRevision, string][] = [
  ['archivo', 'archivo'],
  ['linea', 'línea'],
  ['id', 'id'],
  ['tipo', 'tipo'],
  ['severidad', 'severidad'],
  ['estado', 'estado'],
  ['confianza', 'confianza'],
  ['ref', 'ref'],
  ['motivo', 'motivo'],
  ['retiene', 'retiene'],
  ['estadoContenido', 'estado del contenido'],
  ['revisadoPor', 'revisado por'],
  ['fecha', 'fecha'],
  ['extracto', 'extracto'],
];

const siNo = (b: boolean) => (b ? 'sí' : 'no');

/**
 * Celda que una hoja de cálculo interpretaría como fórmula (inyección CSV): «-F2 se ajusta…», «+125 %»,
 * «=…», «@…». Los códigos IEC empiezan por guion (-F2, -K1), así que pasa a menudo.
 */
const RE_FORMULA = /^[=+\-@\t\r\uFF1D\uFF0B\uFF0D\uFF20]/;

export function aCsv(filas: readonly FilaRevision[], separador = ','): string {
  const celda = (v: unknown) => {
    let s = typeof v === 'boolean' ? siNo(v) : String(v ?? '');
    // Apóstrofo delante y entre comillas: Excel/LibreOffice lo muestran como texto, sin evaluarlo.
    const formula = typeof v === 'string' && RE_FORMULA.test(s);
    if (formula) s = `'${s}`;
    return formula || /["\n\r]/.test(s) || s.includes(separador) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lineas = [COLUMNAS.map(([, t]) => celda(t)).join(separador)];
  for (const f of filas) lineas.push(COLUMNAS.map(([k]) => celda(f[k])).join(separador));
  return lineas.join('\r\n') + '\r\n';
}

const hoy = () => {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
};

export function aMarkdown(filas: readonly FilaRevision[], tablas: readonly TablaPendiente[] = [], fecha = hoy()): string {
  const md = (s: string) => s.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
  const pendientes = filas.filter((f) => f.estado !== 'aprobado');
  const retenedoras = filas.filter((f) => f.retiene);
  const out: string[] = [];
  out.push('# Informe de revisiones técnicas', '');
  out.push(
    `Generado el ${fecha} · ${filas.length} marca${filas.length === 1 ? '' : 's'} · ${pendientes.length} sin aprobar · ` +
      `${retenedoras.length} retiene${retenedoras.length === 1 ? '' : 'n'} la publicación`,
    '',
  );
  out.push('Para aprobar una marca: `npm run aprobar -- <id>`. Para verificar una tabla: `npm run aprobar -- --tabla <id>`.', '');

  out.push('## Páginas retenidas', '');
  const porArchivo = new Map<string, FilaRevision[]>();
  for (const f of retenedoras) porArchivo.set(f.archivo, [...(porArchivo.get(f.archivo) ?? []), f]);
  if (!porArchivo.size) out.push('Ninguna página está retenida por marcas de revisión.', '');
  else {
    for (const [archivo, fs] of porArchivo)
      out.push(`- \`${archivo}\` (${fs[0]?.estadoContenido || 'sin estado'}): ${fs.map((f) => `${f.id} (${f.tipo}, ${f.severidad})`).join(', ')}`);
    out.push('');
  }

  out.push('## Resumen por tipo', '', '| Tipo | Total | Sin aprobar | Severidad alta sin aprobar |', '|---|---:|---:|---:|');
  const tipos = [...new Set(filas.map((f) => f.tipo))].sort();
  for (const t of tipos) {
    const de = filas.filter((f) => f.tipo === t);
    const sin = de.filter((f) => f.estado !== 'aprobado');
    out.push(`| ${md(t) || '(sin tipo)'} | ${de.length} | ${sin.length} | ${sin.filter((f) => f.severidad === 'alta').length} |`);
  }
  if (!tipos.length) out.push('| — | 0 | 0 | 0 |');
  out.push('');

  out.push('## Marcas', '');
  if (!filas.length) out.push('No hay marcas <Revision> en el contenido.', '');
  else {
    out.push('| Archivo | Línea | Id | Tipo | Severidad | Estado | Ref | Motivo | Retiene |', '|---|---:|---|---|---|---|---|---|---|');
    const orden = { alta: 0, media: 1, baja: 2 } as Record<string, number>;
    const ordenadas = [...filas].sort(
      (a, b) => Number(b.retiene) - Number(a.retiene) || (orden[a.severidad] ?? 3) - (orden[b.severidad] ?? 3) || a.archivo.localeCompare(b.archivo) || a.linea - b.linea,
    );
    for (const f of ordenadas)
      out.push(`| \`${md(f.archivo)}\` | ${f.linea} | ${md(f.id)} | ${md(f.tipo)} | ${md(f.severidad)} | ${md(f.estado)} | ${md(f.ref)} | ${md(f.motivo)} | ${siNo(f.retiene)} |`);
    out.push('');
  }

  out.push('## Tablas normativas sin verificar', '');
  if (!tablas.length) out.push('Todas las tablas están verificadas.', '');
  else {
    out.push('| Tabla | Título | Calculadoras retenidas |', '|---|---|---|');
    for (const t of tablas) out.push(`| ${md(t.id)} | ${md(t.titulo)} | ${t.calculadoras.length ? md(t.calculadoras.join(', ')) : '—'} |`);
    out.push('');
  }
  return out.join('\n');
}

function leerOpcion(args: string[], nombre: string): string | undefined {
  const i = args.indexOf(nombre);
  return i >= 0 ? args[i + 1] : undefined;
}

export function main(args: string[]): number {
  const salida = leerOpcion(args, '--salida');
  const raiz = path.resolve(leerOpcion(args, '--raiz') ?? RAIZ_REPO);
  const separador = leerOpcion(args, '--separador') ?? ',';
  let formato = leerOpcion(args, '--formato') ?? (salida?.toLowerCase().endsWith('.csv') ? 'csv' : 'md');
  if (formato === 'markdown') formato = 'md';
  if (formato !== 'md' && formato !== 'csv') {
    console.error(`✖ Formato desconocido «${formato}» (md | csv)`);
    return 2;
  }
  if (!existsSync(path.join(raiz, 'src', 'content'))) {
    console.error(`✖ No existe ${path.join(raiz, 'src', 'content')}`);
    return 2;
  }
  let filas = recolectarRevisiones(raiz);
  if (args.includes('--pendientes')) filas = filas.filter((f) => f.estado !== 'aprobado');
  const texto = formato === 'csv' ? aCsv(filas, separador) : aMarkdown(filas, tablasPendientes(raiz));
  if (salida) {
    writeFileSync(salida, formato === 'csv' ? `\uFEFF${texto}` : texto, 'utf8');
    const ret = filas.filter((f) => f.retiene).length;
    console.error(`✔ ${filas.length} marca(s) (${ret} retienen la publicación) → ${salida}`);
  } else process.stdout.write(texto);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
