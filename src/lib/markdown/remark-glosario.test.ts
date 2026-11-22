import { beforeEach, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkMdx from 'remark-mdx';
import remarkMath from 'remark-math';
import remarkRehype from 'remark-rehype';
import rehypeStringify from 'rehype-stringify';
import { VFile } from 'vfile';
import remarkGlosario, { cargarGlosario, crearBuscador, leerTermino, limpiarCacheGlosario } from './remark-glosario.ts';

const DIR = fileURLToPath(new URL('./fixtures/glosario/', import.meta.url));

async function html(md: string, data: Record<string, unknown> = {}): Promise<{ html: string; file: VFile }> {
  const file = new VFile({ value: md, data });
  const out = await unified()
    .use(remarkParse)
    .use(remarkMath)
    .use(remarkGlosario, { dir: DIR })
    .use(remarkRehype)
    .use(rehypeStringify)
    .process(file);
  return { html: String(out.value), file };
}

/** MDX → mdast con el plugin; devuelve los enlaces automáticos y terminosDetectados. */
async function mdx(fuente: string, data: Record<string, unknown> = { astro: { frontmatter: {} } }) {
  const file = new VFile({ value: fuente, data });
  const proc = unified().use(remarkParse).use(remarkMdx).use(remarkGlosario, { dir: DIR });
  const tree = await proc.run(proc.parse(file), file);
  const urls: string[] = [];
  const pila: Array<{ type: string; url?: string; children?: unknown[] }> = [tree as never];
  while (pila.length) {
    const n = pila.pop()!;
    if (n.type === 'link' && n.url) urls.push(n.url);
    if (Array.isArray(n.children)) pila.push(...(n.children as never[]));
  }
  const fm = (file.data as { astro?: { frontmatter?: Record<string, unknown> } }).astro?.frontmatter ?? {};
  return { urls, detectados: fm['terminosDetectados'] as string[] | undefined };
}

const enlaces = (h: string) => [...h.matchAll(/<a href="([^"]+)" class="term"[^>]*>([^<]*)<\/a>/g)].map((m) => [m[1], m[2]]);

beforeEach(() => limpiarCacheGlosario());

describe('cargarGlosario', () => {
  it('lee los términos publicables y salta borradores y archivos con _', () => {
    const slugs = cargarGlosario(DIR).map((t) => t.slug);
    expect(slugs).toContain('contactor');
    expect(slugs).toContain('fase'); // se carga, pero autoenlace:false
    expect(slugs).not.toContain('guardamotor'); // borrador
    expect(slugs).not.toContain('_ignorar');
  });
  it('carpeta inexistente → lista vacía', () => {
    expect(cargarGlosario(DIR + 'no-existe')).toEqual([]);
  });
  it('usa caché', () => {
    expect(cargarGlosario(DIR)).toBe(cargarGlosario(DIR));
  });
  it('leerTermino: slug del frontmatter o del archivo', () => {
    const t = leerTermino('/x/foo.md', '---\ntermino: Foo\nslug: bar\nestado: generado\n---\n');
    expect(t?.slug).toBe('bar');
    expect(leerTermino('/x/foo.md', 'sin frontmatter')).toBeNull();
  });
});

describe('remark-glosario', () => {
  it('enlaza solo la primera aparición, con clase term y data-def', async () => {
    const { html: h } = await html('El contactor cierra. Otro contactor más.\n\nY un tercer contactor.');
    const e = enlaces(h);
    expect(e).toEqual([['/recursos/glosario/contactor/', 'contactor']]);
    expect(h).toContain('data-def="Interruptor accionado por electroimán');
  });

  it('prefiere la coincidencia más larga y no enlaza el término corto dentro', async () => {
    const { html: h } = await html('El relé térmico protege. El relé de mando conmuta.');
    expect(enlaces(h)).toEqual([
      ['/recursos/glosario/rele-termico/', 'relé térmico'],
      ['/recursos/glosario/rele/', 'relé'],
    ]);
  });

  it('no distingue mayúsculas y conserva el texto original', async () => {
    const { html: h } = await html('CONTACTOR en mayúsculas.');
    expect(enlaces(h)).toEqual([['/recursos/glosario/contactor/', 'CONTACTOR']]);
  });

  it('respeta límites de palabra Unicode', async () => {
    const { html: h } = await html('Los contactores y el subcontactor no son el término exacto.');
    expect(enlaces(h)).toEqual([]);
  });

  it('enlaza sinónimos (sin el paréntesis) y siglas exactas', async () => {
    const { html: h } = await html('La corriente nominal del motor (FLC) es 28 A.');
    expect(enlaces(h)).toEqual([['/recursos/glosario/corriente-de-plena-carga/', 'corriente nominal']]);
    const { html: h2 } = await html('Ver la FLC del motor.');
    expect(enlaces(h2)).toEqual([['/recursos/glosario/corriente-de-plena-carga/', 'FLC']]);
  });

  it('una sigla en mayúsculas no coincide con una palabra en minúsculas', async () => {
    const { html: h } = await html('Según la LOPCYMAT, art. 53, haz el ART antes de empezar.');
    expect(enlaces(h)).toEqual([['/recursos/glosario/analisis-de-riesgo/', 'ART']]);
  });

  it('acepta saltos de línea dentro del término', async () => {
    const { html: h } = await html('El relé\ntérmico dispara.');
    expect(enlaces(h)[0]?.[0]).toBe('/recursos/glosario/rele-termico/');
  });

  it('salta encabezados, enlaces, código y matemáticas', async () => {
    const md = [
      '## El contactor',
      '',
      'Un [contactor](/x/) enlazado, `contactor` en código y $contactor$ en matemáticas.',
      '',
      '```',
      'contactor',
      '```',
      '',
      'Aquí sí: contactor.',
    ].join('\n');
    const { html: h } = await html(md);
    expect(enlaces(h)).toEqual([['/recursos/glosario/contactor/', 'contactor']]);
    expect(h).toContain('Aquí sí: <a href="/recursos/glosario/contactor/" class="term"');
  });

  it('respeta autoenlace:false y borradores', async () => {
    const { html: h } = await html('La fase L1 y el guardamotor.');
    expect(enlaces(h)).toEqual([]);
  });

  it('escribe terminosDetectados en el frontmatter de Astro', async () => {
    const { file } = await html('Contactor y relé térmico.', { astro: { frontmatter: { titulo: 'x' } } });
    const fm = (file.data as { astro: { frontmatter: Record<string, unknown> } }).astro.frontmatter;
    expect(fm['terminosDetectados']).toEqual(['contactor', 'rele-termico']);
    expect(fm['titulo']).toBe('x');
  });

  it('glosarioAuto:false desactiva el plugin en ese documento', async () => {
    const { html: h } = await html('Contactor.', { astro: { frontmatter: { glosarioAuto: false } } });
    expect(enlaces(h)).toEqual([]);
  });

  it('una entrada del glosario no se enlaza a sí misma', async () => {
    const file = new VFile({ value: 'Un contactor y un relé.', path: DIR + 'contactor.md' });
    const out = await unified().use(remarkParse).use(remarkGlosario, { dir: DIR }).use(remarkRehype).use(rehypeStringify).process(file);
    expect(enlaces(String(out.value))).toEqual([['/recursos/glosario/rele/', 'relé']]);
  });

  it('sin glosario no hace nada', async () => {
    const out = await unified()
      .use(remarkParse)
      .use(remarkGlosario, { dir: DIR + 'vacio' })
      .use(remarkRehype)
      .use(rehypeStringify)
      .process('Contactor.');
    expect(String(out.value)).toBe('<p>Contactor.</p>');
  });

  it('<Termino> cuenta como enlazado en todo el documento (antes o después) y entra en terminosDetectados', async () => {
    const despues = await mdx('El <Termino slug="contactor">aparato</Termino> manda. Luego el contactor cierra.');
    expect(despues.urls).toEqual([]);
    expect(despues.detectados).toEqual(['contactor']);
    const antes = await mdx('El contactor cierra. Luego el <Termino slug="contactor">aparato</Termino> manda y el relé térmico dispara.');
    expect(antes.urls).toEqual(['/recursos/glosario/rele-termico/']);
    expect(antes.detectados).toEqual(['contactor', 'rele-termico']);
  });

  it('<Termino> dentro de otros componentes o encabezados también se registra; borradores e inexistentes no', async () => {
    const r = await mdx(
      '## Sobre el <Termino slug="rele">relé</Termino>\n\n<Nota>\nUn <Termino slug="fase">conductor activo</Termino>.\n</Nota>\n\nEl <Termino slug="guardamotor">guardamotor</Termino> y <Termino slug="no-existe">x</Termino>. Un relé y una fase.',
    );
    expect(r.detectados).toEqual(['rele', 'fase']); // fase tiene autoenlace:false, pero <Termino> la enlaza a mano
    expect(r.urls).toEqual([]); // «relé» ya enlazado a mano; fase no se autoenlaza
  });

  it('con glosarioAuto:false no autoenlaza pero registra los <Termino>', async () => {
    const r = await mdx('El contactor y el <Termino slug="rele">relé</Termino>.', { astro: { frontmatter: { glosarioAuto: false } } });
    expect(r.urls).toEqual([]);
    expect(r.detectados).toEqual(['rele']);
  });

  it('crearBuscador: más largo primero', () => {
    const b = crearBuscador(cargarGlosario(DIR))!;
    const alternativas = /\(\?:(.*)\)\(\?!/.exec(b.regex.source)![1]!.split('|');
    expect(alternativas.indexOf('relé\\s+térmico')).toBeGreaterThanOrEqual(0);
    expect(alternativas.indexOf('relé\\s+térmico')).toBeLessThan(alternativas.indexOf('relé'));
  });
});
