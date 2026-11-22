import { describe, expect, it } from 'vitest';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkMath from 'remark-math';
import remarkRehype from 'remark-rehype';
import rehypeKatex from 'rehype-katex';
import rehypeStringify from 'rehype-stringify';
import remarkDecimalComma, { comaDecimal } from './remark-decimal-comma.ts';

describe('comaDecimal', () => {
  it('protege la coma decimal entre dígitos', () => {
    expect(comaDecimal('I = 12,5')).toBe('I = 12{,}5');
    expect(comaDecimal('0,85 \\cdot 3,46')).toBe('0{,}85 \\cdot 3{,}46');
    expect(comaDecimal('1,2,3')).toBe('1{,}2{,}3');
  });
  it('es idempotente y no toca listas con espacio ni comandos', () => {
    expect(comaDecimal('3{,}5')).toBe('3{,}5');
    expect(comaDecimal('f(x, y) = 1, 2')).toBe('f(x, y) = 1, 2');
    expect(comaDecimal('13\\,800')).toBe('13\\,800');
  });
});

async function procesar(md: string, katex = false): Promise<string> {
  const p = unified().use(remarkParse).use(remarkMath).use(remarkDecimalComma).use(remarkRehype);
  if (katex) p.use(rehypeKatex, { output: 'html', strict: 'ignore' });
  const out = await p.use(rehypeStringify).process(md);
  return String(out.value);
}

describe('remark-decimal-comma', () => {
  it('cambia matemáticas en línea y en bloque (incluido hChildren)', async () => {
    const h = await procesar('Texto 12,5 sin tocar y $I = 12,5\\ \\text{A}$.\n\n$$\nP = 0,85\n$$\n');
    expect(h).toContain('Texto 12,5 sin tocar');
    expect(h).toContain('I = 12{,}5');
    expect(h).toContain('P = 0{,}85');
  });

  it('KaTeX recibe la versión protegida (sin espacio tras la coma)', async () => {
    const h = await procesar('$12,5$', true);
    // Con {,} KaTeX agrupa la coma dentro de un «mord» (sin el espacio de puntuación).
    expect(h).toContain('<span class="mord"><span class="mpunct">,</span></span>');
    expect(h).not.toContain('mspace');
  });
});
