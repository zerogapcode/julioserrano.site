import { describe, expect, it } from 'vitest';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkMath from 'remark-math';
import remarkRehype from 'remark-rehype';
import rehypeKatex from 'rehype-katex';
import rehypeStringify from 'rehype-stringify';
import rehypeSinCortes, { NBSP, partirSinCortes, unidadesSinCorte } from './rehype-sin-cortes.ts';

const html = (md: string) =>
  String(unified().use(remarkParse).use(remarkMath).use(remarkRehype).use(rehypeKatex).use(rehypeSinCortes).use(rehypeStringify).processSync(md));

const juntos = (t: string) => partirSinCortes(t).filter((p) => p.junto).map((p) => p.valor);

describe('partirSinCortes', () => {
  it('designaciones IEC', () => {
    expect(juntos('Pulsa Marcha (-S2) y luego -K1 retiene; el paro -S7.')).toEqual(['-S2', '-K1', '-S7']);
    expect(juntos('-F2 dispara')).toEqual(['-F2']);
  });
  it('pares de bornes', () => {
    expect(juntos('NC (11-12), 13-14 de -K1, A1-A2 y los polos 1-2, 3-4, 5-6')).toEqual(['11-12', '13-14', '-K1', 'A1-A2', '1-2', '3-4', '5-6']);
  });
  it('no toca normas, fechas ni números negativos; los códigos de lección quedan juntos', () => {
    expect(juntos('IEC 60947-4-1:2018, 2026-11-19, NT-04-2023, −15 y -15')).toEqual([]);
    expect(juntos('repaso de M5-L02')).toEqual(['M5-L02']);
    expect(juntos('Tabla 310-16 y 430.32(A)(1)')).toEqual([]);
  });
  it('conserva el texto completo', () => {
    const t = 'El 13-14 de -K1 retiene a 120 V.';
    expect(partirSinCortes(t).map((p) => p.valor).join('')).toBe(unidadesSinCorte(t));
  });
});

describe('unidadesSinCorte', () => {
  it('número + unidad con espacio no separable', () => {
    expect(unidadesSinCorte('460 V, 12,4 A, 7,5 kW, 75 °C, 3 %, 60 Hz, 1800 rpm, 2 s, 10 HP, 500 MΩ')).toBe(
      ['460', 'V, 12,4', 'A, 7,5', 'kW, 75', '°C, 3', '%, 60', 'Hz, 1800', 'rpm, 2', 's, 10', 'HP, 500', 'MΩ'].join(NBSP),
    );
  });
  it('no une palabras que solo empiezan como una unidad', () => {
    expect(unidadesSinCorte('con 2 hilos, 3 motores y 5 amperios')).toBe('con 2 hilos, 3 motores y 5 amperios');
  });
});

describe('rehypeSinCortes', () => {
  it('envuelve en span.nw y pone NBSP en la prosa', () => {
    const h = html('Pulsa -S2: se cierra su 13-14 y -K1 recibe 120 V.');
    expect(h).toContain('<span class="nw">-S2</span>');
    expect(h).toContain('<span class="nw">13-14</span>');
    expect(h).toContain(`120${NBSP}V`);
  });
  it('no toca código ni fórmulas', () => {
    const h = html('`-K1 13-14` y $I = 12{,}4\\ \\text{A}$ con -K1');
    expect(h).toContain('<code>-K1 13-14</code>');
    expect(h.match(/class="nw"/g)).toHaveLength(1);
  });
});
