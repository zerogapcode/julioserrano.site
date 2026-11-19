import { describe, expect, it } from 'vitest';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkMath from 'remark-math';
import remarkMdx from 'remark-mdx';
import remarkRehype from 'remark-rehype';
import rehypeKatex from 'rehype-katex';
import rehypeStringify from 'rehype-stringify';
import { HtmlValidate } from 'html-validate';
import type { Element, Root } from 'hast';
import rehypeKatexDesplazable from './rehype-katex-desplazable.ts';

const KATEX = { output: 'htmlAndMathml', throwOnError: true, strict: 'ignore' } as const;

async function md(fuente: string, veces = 1): Promise<string> {
  let p = unified().use(remarkParse).use(remarkMath).use(remarkRehype).use(rehypeKatex, KATEX);
  for (let i = 0; i < veces; i++) p = p.use(rehypeKatexDesplazable);
  return String(await p.use(rehypeStringify).process(fuente));
}

/** MDX → hast (sin compilar a JS) para ver qué envuelve el plugin. */
async function mdxHast(fuente: string): Promise<Root> {
  const MDX = ['mdxJsxFlowElement', 'mdxJsxTextElement', 'mdxFlowExpression', 'mdxTextExpression', 'mdxjsEsm'];
  const p = unified().use(remarkParse).use(remarkMdx).use(remarkMath).use(remarkRehype, { passThrough: MDX } as Parameters<typeof remarkRehype>[1]).use(rehypeKatex, KATEX).use(rehypeKatexDesplazable);
  return (await p.run(p.parse(fuente))) as Root;
}

function buscar(n: unknown, f: (e: Element) => boolean, out: Element[] = []): Element[] {
  const nodo = n as { type: string; children?: unknown[] };
  if (nodo.type === 'element' && f(nodo as Element)) out.push(nodo as Element);
  for (const h of nodo.children ?? []) buscar(h, f, out);
  return out;
}
const clase = (c: string) => (e: Element) => Array.isArray(e.properties['className']) && (e.properties['className'] as string[]).includes(c);

describe('rehype-katex-desplazable', () => {
  const LARGA = '$$\nP = \\sqrt{3} \\cdot V_L \\cdot I_L \\cdot FP = \\sqrt{3} \\cdot 480\\ \\text{V} \\cdot 40\\ \\text{A} \\cdot 0{,}85 = 28{,}3\\ \\text{kW}\n$$';

  it('envuelve cada fórmula en bloque en un contenedor enfocable con nombre', async () => {
    const h = await md(`Texto con $x$ en línea.\n\n${LARGA}\n\n- lista\n\n  $$\n  a = b\n  $$\n`);
    const envoltorios = h.match(/<div class="mx-katex-desplazable" tabindex="0" role="group" aria-label="Fórmula"><span class="katex-display">/g);
    expect(envoltorios).toHaveLength(2);
    // La matemática en línea no se toca.
    expect(h).toMatch(/<p>Texto con <span class="katex">/);
  });

  it('es idempotente', async () => {
    const h = await md(LARGA, 2);
    expect(h.match(/mx-katex-desplazable/g)).toHaveLength(1);
  });

  it('no toca las fórmulas dentro de <Formula> (ya tiene su contenedor enfocable)', async () => {
    const tree = await mdxHast(`<Formula nombre="Potencia">\n\n${LARGA}\n\n</Formula>\n\n${LARGA}\n`);
    expect(buscar(tree, clase('katex-display'))).toHaveLength(2);
    expect(buscar(tree, clase('mx-katex-desplazable'))).toHaveLength(1);
  });

  it('dentro de otros componentes sí envuelve', async () => {
    const tree = await mdxHast(`<EjemploResuelto titulo="x">\n\n${LARGA}\n\n</EjemploResuelto>\n`);
    expect(buscar(tree, clase('mx-katex-desplazable'))).toHaveLength(1);
  });

  it('en contexto de texto en línea usa <span> (HTML válido)', async () => {
    const tree: Root = {
      type: 'root',
      children: [{ type: 'element', tagName: 'p', properties: {}, children: [{ type: 'element', tagName: 'span', properties: { className: ['katex-display'] }, children: [{ type: 'text', value: 'x' }] }] }],
    };
    rehypeKatexDesplazable()(tree);
    const [e] = buscar(tree, clase('mx-katex-desplazable'));
    expect(e?.tagName).toBe('span');
  });

  it('el HTML resultante es válido (html-validate recomendado)', async () => {
    const h = await md(`${LARGA}\n\n${LARGA}\n`);
    const v = new HtmlValidate({ extends: ['html-validate:recommended'], rules: { 'no-inline-style': 'off', 'attribute-boolean-style': 'off', 'void-style': 'off' } });
    const r = await v.validateString(`<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>x</title></head><body><main>${h}</main></body></html>`);
    expect(r.results.flatMap((x) => x.messages.map((m) => `${m.ruleId}: ${m.message}`))).toEqual([]);
  });

  it('opciones: etiqueta y clase', async () => {
    const p = unified().use(remarkParse).use(remarkMath).use(remarkRehype).use(rehypeKatex, KATEX).use(rehypeKatexDesplazable, { etiqueta: 'Ecuación', clase: 'eq' }).use(rehypeStringify);
    expect(String(await p.process('$$\na\n$$'))).toContain('<div class="eq" tabindex="0" role="group" aria-label="Ecuación">');
  });
});
