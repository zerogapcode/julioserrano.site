/**
 * Render del componente real (src/components/sim/personalizados/diagnostico/Simulador.astro) con la
 * Container API de Astro y `astro:content` simulado con el frontmatter real. Con la variable de
 * entorno DX_HTML=<ruta> guarda el HTML para probar la interacción en un navegador.
 */
import { writeFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { HtmlValidate } from 'html-validate';
import { simuladorSchema } from '../../content/schemas.ts';
import { leerFrontmatter } from './prueba-datos.ts';
import type { ConfigBanco } from './tipos.ts';

const datos = simuladorSchema.parse(leerFrontmatter());

vi.mock('astro:content', () => ({
  getEntry: async (c: string, id: string) => (c === 'simuladores' && id === 'diagnostico' ? { id, data: datos, body: '' } : undefined),
  getCollection: async () => [],
}));

let html = '';

beforeAll(async () => {
  const { default: Simulador } = await import('../../../components/sim/personalizados/diagnostico/Simulador.astro');
  const c = await AstroContainer.create();
  html = await c.renderToString(Simulador, { props: { id: 'diagnostico' } });
  const destino = process.env['DX_HTML'];
  if (destino) writeFileSync(destino, html);
});

describe('<Simulador> de diagnóstico (componente)', () => {
  it('dibuja el custom element con el esquema de mando, la potencia y los puntos de prueba', () => {
    expect(html).toContain('<sim-diagnostico');
    expect(html).toContain('data-lienzo="mando"');
    expect(html).toContain('data-lienzo="potencia"');
    for (const tp of ['F3:2', 'F2:96', 'S1:12', 'K1:A2', 'H1:X1']) expect(html).toContain(`data-tp="${tp}"`);
  });

  it('genera los controles del circuito: Marcha, Paro, -Q1, rearme de -F2 y prueba manual de -K1', () => {
    expect(html).toMatch(/data-ctl="pulsador" data-dev="S2" data-rol="marcha"/);
    expect(html).toMatch(/data-ctl="pulsador" data-dev="S1" data-rol="paro"/);
    expect(html).toMatch(/data-ctl="interruptor" data-dev="Q1"/);
    expect(html).toMatch(/data-ctl="rearmar" data-dev="F2"/);
    expect(html).toMatch(/data-dx="manual" data-dev="K1"/);
  });

  it('deja la configuración del banco en JSON válido, sin «<» crudo', () => {
    const m = /<script type="application\/json" data-dx-datos>([\s\S]*?)<\/script>/.exec(html);
    expect(m?.[1]).toBeDefined();
    expect(m?.[1]).not.toContain('<');
    const cfg = JSON.parse(m?.[1] ?? '{}') as ConfigBanco;
    expect(cfg.id).toBe('diagnostico');
    expect(cfg.fallas).toHaveLength(datos.fallas.length);
    expect(Object.keys(cfg.rutas)).toHaveLength(datos.fallas.length);
    expect(cfg.cableados).toHaveLength(1);
  });

  it('el formulario agrupa los elementos por aparato', () => {
    expect(html).toContain('<optgroup label="-F2 (relé térmico)">');
    expect(html).toContain('<optgroup label="Conductores numerados">');
    expect(html).toContain('value="K1|principales"');
  });

  it('HTML válido', async () => {
    const v = new HtmlValidate({
      extends: ['html-validate:recommended'],
      rules: { 'no-inline-style': 'off', 'attribute-boolean-style': 'off', 'void-style': 'off', 'no-trailing-whitespace': 'off' },
    });
    const doc = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>x</title></head><body><main>${html}</main></body></html>`;
    const r = await v.validateString(doc);
    const msgs = r.results.flatMap((x) => x.messages.map((m) => `${m.ruleId}: ${m.message} [${doc.slice(Math.max(0, m.offset - 60), m.offset + 60)}]`));
    expect(msgs).toEqual([]);
  });
});
