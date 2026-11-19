/**
 * Renderizado en servidor de los componentes de progreso (API de contenedor de Astro):
 * enlaces solo a módulos que existen, numeración y textos iniciales de ContinuarCard.
 */
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { beforeAll, describe, expect, it } from 'vitest';
import ContinuarCard from '../../components/progreso/ContinuarCard.astro';
import PanelProgreso from '../../components/progreso/PanelProgreso.astro';

let c: AstroContainer;
beforeAll(async () => {
  c = await AstroContainer.create();
});

const atributo = (html: string, sel: RegExp) => sel.exec(html)?.[1];

describe('ContinuarCard', () => {
  it('sin módulo abierto enlaza a /cursos/', async () => {
    const html = await c.renderToString(ContinuarCard);
    expect(atributo(html, /class="c-enlace[^"]*"[^>]*href="([^"]+)"/)).toBe('/cursos/');
    expect(html).toContain('Empieza por los cursos');
    expect(html).toContain('Tu avance se guarda en este navegador.');
    expect(html).toContain('data-alt="Continúa donde quedaste"');
    expect(html).toContain('data-alt="{titulo}"');
  });

  it('con el primer módulo abierto', async () => {
    const html = await c.renderToString(ContinuarCard, {
      props: { inicio: '/cursos/medicion/', moduloInicio: 2, tituloInicio: 'Medición' },
    });
    expect(atributo(html, /class="c-enlace[^"]*"[^>]*href="([^"]+)"/)).toBe('/cursos/medicion/');
    expect(html).toContain('Empieza por el Módulo 2: Medición');
  });
});

describe('PanelProgreso', () => {
  const modulos = [
    { slug: 'fundamentos', numero: 1, titulo: 'Fundamentos de electricidad', tituloCorto: 'Fundamentos', url: undefined, lecciones: [] },
    {
      slug: 'medicion', numero: 2, titulo: 'Medición', tituloCorto: 'Medición', url: '/cursos/medicion/',
      lecciones: [{ id: 'medicion/multimetro', titulo: 'El multímetro', url: '/cursos/medicion/multimetro/' }],
    },
    { slug: 'control', numero: 5, titulo: 'Control industrial', lecciones: [] },
  ];

  it('enlaza solo los módulos con `url` y usa `numero`', async () => {
    const html = await c.renderToString(PanelProgreso, { props: { modulos } });
    expect(html).not.toContain('href="/cursos/fundamentos/"');
    expect(html).not.toContain('href="/cursos/control/"');
    expect(html).toContain('href="/cursos/medicion/"');
    expect(html).toMatch(/Módulo 01<\/span>\s*<span[^>]*>Fundamentos de electricidad<\/span>/);
    expect(html).toContain('Módulo 02');
    expect(html).toContain('Módulo 05');
    // La tarjeta del resumen apunta al primer módulo abierto.
    expect(html).toContain('Empieza por el Módulo 2: Medición');
  });

  it('sin `numero` numera por posición', async () => {
    const html = await c.renderToString(PanelProgreso, {
      props: { modulos: [{ slug: 'a', titulo: 'A', lecciones: [] }, { slug: 'b', titulo: 'B', lecciones: [] }] },
    });
    expect(html).toContain('Módulo 01');
    expect(html).toContain('Módulo 02');
    expect(html).not.toMatch(/<h3[^>]*>[\s\S]*?<a /);
    expect(html).toContain('Empieza por los cursos');
  });
});
