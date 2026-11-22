import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import pagefind from 'astro-pagefind';
import { unified } from '@astrojs/markdown-remark';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import remarkDecimalComma from './src/lib/markdown/remark-decimal-comma.ts';
import remarkGlosario from './src/lib/markdown/remark-glosario.ts';
import remarkEsquema from './src/lib/ladder/remark-esquema.ts';
import rehypeSinCortes from './src/lib/markdown/rehype-sin-cortes.ts';
import rehypeIdsSerie from './src/lib/markdown/rehype-ids-serie.ts';
import rehypeAlinearCeldas from './src/lib/markdown/rehype-alinear-celdas.ts';
import rehypeCasillas from './src/lib/markdown/rehype-casillas.ts';

const NO_INDEXAR = ['/revision/', '/progreso/', '/buscar/', '/interno/'];

export default defineConfig({
  site: 'https://julioserrano.site',
  trailingSlash: 'always',
  build: { format: 'directory' },
  compressHTML: true,
  markdown: {
    processor: unified({
      remarkPlugins: [remarkMath, remarkDecimalComma, remarkEsquema, [remarkGlosario, { dir: './src/content/glosario' }]],
      // rehypeSinCortes después de KaTeX: designaciones (-K1), bornes (13-14) y «460 V» sin cortes de línea.
      rehypePlugins: [[rehypeKatex, { output: 'htmlAndMathml', throwOnError: true, strict: 'ignore' }], rehypeSinCortes, rehypeIdsSerie, rehypeAlinearCeldas, rehypeCasillas],
    }),
  },
  integrations: [
    mdx(),
    sitemap({ filter: (page) => !NO_INDEXAR.some((p) => new URL(page).pathname.startsWith(p)) }),
    pagefind(),
  ],
  vite: { cacheDir: '.vite' },
});
