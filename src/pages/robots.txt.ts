import type { APIRoute } from 'astro';

/** robots.txt: todo indexable salvo páginas internas; apunta al índice del sitemap. */
export const GET: APIRoute = ({ site }) => {
  const base = site ?? new URL('https://julioserrano.site');
  const cuerpo = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /revision/',
    'Disallow: /interno/',
    '',
    `Sitemap: ${new URL('sitemap-index.xml', base).href}`,
    '',
  ].join('\n');
  return new Response(cuerpo, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
