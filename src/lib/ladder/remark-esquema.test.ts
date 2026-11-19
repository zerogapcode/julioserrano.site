import { describe, expect, it } from 'vitest';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkRehype from 'remark-rehype';
import rehypeStringify from 'rehype-stringify';
import { compile, nodeTypes } from '@mdx-js/mdx';
import remarkEsquema, { leerMeta } from './remark-esquema.ts';

// rehype-raw no es dependencia declarada del proyecto (llega con Astro): solo la prueba de MDX lo usa
// y se omite si no está instalado. Las demás pruebas emiten el HTML en crudo con rehype-stringify.
const rehypeRaw = await import('rehype-raw').then((m) => m.default).catch(() => undefined);

const MD = `## Arranque directo

Texto previo.

\`\`\`esquema titulo="Arranque directo: circuito de mando" id="m5-l04-f02"
alimentacion: 120 V CA, F3
F3 = fusible
F2 = rele-termico
S1 = pulsador "Paro"
S2 = pulsador "Marcha"
K1 = contactor
H1 = lampara verde "Marcha"
H2 = lampara ambar "Falla"
via: F2[95-96] S1[11-12] ( S2[13-14] | K1[13-14] ) K1
via: K1[43-44] H1
via: F2[97-98] H2
potencia: directo Q1 K1 F2 M1
\`\`\`

Texto posterior.

\`\`\`js
const x = 1;
\`\`\`
`;

const md = () =>
  unified()
    .use(remarkParse)
    .use(remarkEsquema)
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(rehypeStringify, { allowDangerousHtml: true });

describe('remark-esquema', () => {
  it('convierte el bloque en <figure class="esquema"> con SVG de mando y de potencia; deja los demás bloques', async () => {
    const html = String(await md().process({ path: 'leccion.md', value: MD }));
    expect(html).toContain('<figure class="esquema" id="m5-l04-f02" data-esquema="m5-l04-f02">');
    expect(html.match(/<svg class="iec iec-esquema/g)?.length).toBe(2);
    expect(html).toMatch(/<section class="esquema-lienzo" tabindex="0" aria-label="Esquema: Arranque directo: circuito de mando" data-pagefind-ignore(="")?>/);
    expect(html).toContain('<span class="esquema-titulo">Arranque directo: circuito de mando</span>');
    expect(html).toContain('<summary>Descripción del esquema</summary>');
    expect(html).toContain('data-node=');
    expect(html).toContain('data-tp="K1:A1"');
    expect(html).toContain('<code class="language-js">');
    expect(html.indexOf('Texto previo')).toBeLessThan(html.indexOf('<figure'));
    expect(html.indexOf('</figure>')).toBeLessThan(html.indexOf('Texto posterior'));
  });

  it('un error del DSL rompe el proceso con archivo, línea del archivo, columna y mensaje', async () => {
    const malo = '# T\n\n```esquema titulo="Malo" id="malo"\nK1 = contactor\nvia: K9[13-14] K1\n```\n';
    await expect(md().process({ path: 'src/content/cursos/x/index.mdx', value: malo })).rejects.toThrow(
      /src\/content\/cursos\/x\/index\.mdx:5:6: -K9 no está declarado/,
    );
  });

  it('ids repetidos en el mismo archivo: error', async () => {
    const doble = '```esquema titulo="A" id="f1"\nK1 = contactor\nvia: K1\n```\n\n```esquema titulo="B" id="f1"\nK2 = contactor\nvia: K2\n```\n';
    await expect(md().process({ path: 'a.md', value: doble })).rejects.toThrow(/el id de esquema «f1» se repite/);
  });

  it('avisos como mensajes del archivo (no detienen el proceso)', async () => {
    const f = await md().process({ path: 'a.md', value: '```esquema titulo="A" id="f1"\nK1 = contactor\nS9 = pulsador\nvia: K1\n```\n' });
    expect(f.messages.map((m) => m.reason)).toEqual(['esquema f1: línea 3, columna 1: -S9 está declarado pero no se usa']);
  });

  it.skipIf(!rehypeRaw)('en MDX (con rehype-raw como Astro) compila y conserva los atributos del SVG', async () => {
    if (!rehypeRaw) return;
    const mdx = `import X from './x.js'\n\n${MD}`;
    const js = String(
      await compile(
        { path: 'leccion.mdx', value: mdx },
        { remarkPlugins: [remarkEsquema], rehypePlugins: [[rehypeRaw, { passThrough: [...nodeTypes] }]], development: false },
      ),
    );
    expect(js).toContain('"data-node"');
    expect(js).toContain('"data-tp": "K1:A1"');
    expect(js).toContain('Descripción del esquema');
  });

  it('leerMeta: comillas dobles, simples, «» y sin comillas', () => {
    expect(leerMeta('titulo="Arranque directo" id=m5-l04-f02')).toEqual({ titulo: 'Arranque directo', id: 'm5-l04-f02' });
    expect(leerMeta("titulo='Uno' ID=«dos»")).toEqual({ titulo: 'Uno', id: 'dos' });
    expect(leerMeta(undefined)).toEqual({});
  });

  it('leerMeta: claves con tilde o mayúsculas se normalizan (título= → titulo)', () => {
    expect(leerMeta('título="Con tilde" id="t1"')).toEqual({ titulo: 'Con tilde', id: 't1' });
    expect(leerMeta('Título=«Otro»')).toEqual({ titulo: 'Otro' });
  });

  const titulo = (html: string) => /<title id="[^"]+">([^<]*)<\/title>/.exec(html)?.[1];

  it('título=… con tilde en la línea de apertura', async () => {
    const f = await md().process({ path: 'a.md', value: '```esquema título="Con tilde" id="t1"\nK1 = contactor\nvia: K1\n```\n' });
    expect(titulo(String(f))).toBe('Con tilde');
    expect(String(f)).toContain('<span class="esquema-titulo">Con tilde</span>');
    expect(f.messages).toEqual([]);
  });

  it('sin titulo="…": usa el «titulo:» del esquema, sin aviso', async () => {
    const f = await md().process({ path: 'a.md', value: '```esquema id="t2"\ntitulo: Desde el DSL\nK1 = contactor\nvia: K1\n```\n' });
    expect(titulo(String(f))).toBe('Desde el DSL');
    expect(String(f)).toContain('aria-label="Esquema: Desde el DSL"');
    expect(f.messages).toEqual([]);
  });

  it('sin ningún título: título por defecto y aviso del archivo', async () => {
    const f = await md().process({ path: 'a.md', value: '```esquema id="t3"\nK1 = contactor\nvia: K1\n```\n' });
    expect(titulo(String(f))).toBe('Esquema de mando');
    expect(f.messages.map((m) => m.reason)).toEqual([
      'esquema t3: el bloque no tiene título (ni titulo="…" en la línea de apertura ni «titulo:» en el esquema); se usa «Esquema de mando». Cada figura necesita un título propio',
    ]);
  });

  it('bloque con sangría (dentro de una lista): la columna del error es la del archivo', async () => {
    const lista = '# T\n\n- Paso 1:\n\n  ```esquema titulo="Malo" id="malo"\n  K1 = contactor\n  via: K9[13-14] K1\n  ```\n';
    await expect(md().process({ path: 'c.md', value: lista })).rejects.toThrow(/c\.md:7:8: -K9 no está declarado/);
  });
});
