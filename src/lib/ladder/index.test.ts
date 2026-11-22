import { readFileSync } from 'node:fs';
import { HtmlValidate, StaticConfigLoader } from 'html-validate';
import { describe, expect, it } from 'vitest';
import { compilar, ErrorEsquema, figuraEsquema, idEsquema, parseEsquema, renderEsquema, renderEsquemaOLanzar } from './index.ts';
import { puntosDePrueba } from './probe.ts';

const fuente = (f: string) => readFileSync(new URL(`./dsl/ejemplos/${f}.esq`, import.meta.url), 'utf8');
const CONFIG = JSON.parse(readFileSync(new URL('../../../.htmlvalidate.json', import.meta.url), 'utf8')) as Record<string, unknown>;

describe('renderEsquema', () => {
  const src = fuente('01-arranque-directo');
  const r = renderEsquema(src);

  it('devuelve svg, svgPotencia, descripción, netlist, puntos de prueba, errores y avisos', () => {
    expect(r.errores).toEqual([]);
    expect(r.avisos).toEqual([]);
    expect(r.svg).toMatch(/^<svg class="iec iec-esquema" viewBox="[-\d ]+" width="\d+" height="\d+" role="img" aria-labelledby="esq-[0-9a-f]{8}-titulo"/);
    expect(r.svg).toContain('<title id="');
    expect(r.svg).toContain('>Arranque directo con retención</title>');
    expect(r.svgPotencia).toContain('Arranque directo con retención: circuito de potencia</title>');
    expect(r.descripcion).toBe(r.lineasDescripcion.join(' '));
    expect(r.netlist).toEqual(compilar(parseEsquema(src).programa!));
  });

  it('los puntos de prueba coinciden con los del motor (src/lib/ladder/probe.ts)', () => {
    const motor = new Map(puntosDePrueba(r.netlist).map((p) => [p.id, p.nodo]));
    for (const p of r.puntosPrueba) {
      if (motor.has(p.id)) expect([p.id, p.node]).toEqual([p.id, motor.get(p.id)]);
    }
    expect(r.puntosPrueba.find((p) => p.id === 'S1:12')).toEqual({ id: 'S1:12', node: r.netlist.conductors.find((c) => c.id === 'S1:11-12')?.b, etiqueta: '-S1, borne 12' });
  });

  it('título e id propios; estado con avisos si no cuadra', () => {
    const r2 = renderEsquema(src, { titulo: 'Otro título', id: 'M5 L04 F02', estado: { energizados: ['K1'], disparados: ['F2'] } });
    expect(r2.svg).toContain('aria-labelledby="m5-l04-f02-titulo"');
    expect(r2.svg).toContain('>Otro título</title>');
    expect(r2.avisos.map((a) => a.mensaje)).toEqual(['Estado: -K1 figura como energizado, pero con ese estado su vía no tiene tensión']);
  });

  it('con errores: no dibuja y devuelve los errores (no lanza)', () => {
    const malo = renderEsquema('K1 = contactor\nvia: K9[13-14] K1');
    expect(malo.svg).toBe('');
    expect(malo.errores).toEqual([{ linea: 2, columna: 6, mensaje: '-K9 no está declarado: añade una línea como «K9 = contactor»' }]);
    expect(malo.netlist.conductors).toEqual([]);
    expect(() => renderEsquemaOLanzar('K1 = contactor\nvia: K9[13-14] K1')).toThrow(ErrorEsquema);
    expect(() => renderEsquemaOLanzar('K1 = contactor\nvia: K9[13-14] K1')).toThrow(/línea 2, columna 6: -K9 no está declarado/);
  });

  it('id derivado estable', () => {
    expect(idEsquema('abc')).toBe(idEsquema('abc'));
    expect(idEsquema('abc')).not.toBe(idEsquema('abd'));
    expect(idEsquema('abc')).toMatch(/^esq-[0-9a-f]{8}$/);
  });
});

describe('figuraEsquema', () => {
  const f = figuraEsquema(fuente('04-estrella-triangulo'), { titulo: 'Arranque estrella-triángulo', id: 'm5-l06-f02' });

  it('<figure> con contenedores desplazables accesibles, pie y descripción desplegable', () => {
    expect(f.errores).toEqual([]);
    expect(f.html.startsWith('<figure class="esquema" id="m5-l06-f02" data-esquema="m5-l06-f02">')).toBe(true);
    expect(f.html.match(/<section class="esquema-lienzo[^"]*" tabindex="0" aria-label="[^"]+" data-pagefind-ignore>/g)).toEqual([
      '<section class="esquema-lienzo" tabindex="0" aria-label="Esquema: Arranque estrella-triángulo" data-pagefind-ignore>',
      '<section class="esquema-lienzo esquema-potencia" tabindex="0" aria-label="Circuito de potencia: Arranque estrella-triángulo" data-pagefind-ignore>',
    ]);
    expect(f.html).toContain('<figcaption class="esquema-pie"><span class="esquema-titulo">Arranque estrella-triángulo</span>');
    expect(f.html).toContain('<details class="esquema-descripcion"><summary>Descripción del esquema</summary><ul><li>Alimentación del mando:');
    expect(f.html.match(/<li>/g)?.length).toBe(f.render.lineasDescripcion.length);
    expect(f.html.endsWith('</ul></details></figcaption></figure>')).toBe(true);
  });

  it('HTML válido según .htmlvalidate.json del proyecto', async () => {
    const hv = new HtmlValidate(new StaticConfigLoader(CONFIG));
    const doc = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Prueba</title></head><body><main>${f.html}</main></body></html>`;
    const rep = await hv.validateString(doc);
    const errores = rep.results.flatMap((x) => x.messages.filter((m) => m.severity === 2).map((m) => `${m.ruleId}: ${m.message}`));
    expect(errores).toEqual([]);
  });

  it('título: el de las opciones, si no el «titulo:» del esquema, si no tituloPorDefecto o «Esquema de mando»', () => {
    const conDsl = figuraEsquema('titulo: Desde el DSL\nK1 = contactor\nvia: K1');
    expect([conDsl.titulo, conDsl.render.titulo]).toEqual(['Desde el DSL', 'Desde el DSL']);
    expect(conDsl.html).toContain('<span class="esquema-titulo">Desde el DSL</span>');
    expect(conDsl.html).toContain('>Desde el DSL</title>');
    expect(figuraEsquema('titulo: Desde el DSL\nK1 = contactor\nvia: K1', { titulo: 'Propio' }).titulo).toBe('Propio');
    expect(figuraEsquema('K1 = contactor\nvia: K1', { tituloPorDefecto: 'Por defecto' }).titulo).toBe('Por defecto');
    expect(renderEsquema('K1 = contactor\nvia: K1').titulo).toBe('Esquema de mando');
    expect(renderEsquema('via: K1').titulo).toBe('Esquema de mando');
  });

  it('sin id, el mismo esquema da el mismo id (el consumidor debe pasar uno propio si lo repite)', () => {
    const a = renderEsquema('K1 = contactor\nvia: K1');
    const b = renderEsquema('K1 = contactor\nvia: K1');
    const c = renderEsquema('K1 = contactor\nvia: K1', { id: 'quiz-x-p2' });
    const id = (svg: string) => /aria-labelledby="([^"]+)-titulo"/.exec(svg)?.[1];
    expect(id(a.svg)).toBe(id(b.svg));
    expect(id(c.svg)).toBe('quiz-x-p2');
  });

  it('escapa el título y no dibuja nada con errores', () => {
    const g = figuraEsquema('K1 = contactor\nvia: K1', { titulo: 'Bobina <sola> & "lista"' });
    expect(g.html).toContain('Bobina &lt;sola&gt; &amp; &quot;lista&quot;');
    expect(figuraEsquema('via: K1', { titulo: 'x' }).html).toBe('');
  });
});

describe('<Esquema> (Container API de Astro)', () => {
  const CODIGO = 'F2 = rele-termico\nS1 = pulsador "Paro"\nS2 = pulsador "Marcha"\nK1 = contactor\nvia: F2[95-96] S1[11-12] ( S2[13-14] | K1[13-14] ) K1';

  async function render(props: Record<string, unknown>, locals: Record<string, unknown> = {}) {
    const { experimental_AstroContainer: AstroContainer } = await import('astro/container');
    const { default: Esquema } = await import('../../components/mdx/Esquema.astro');
    const c = await AstroContainer.create();
    return c.renderToString(Esquema, { props, locals });
  }

  it('dibuja la figura con el estado resaltado', async () => {
    const html = await render({ codigo: CODIGO, titulo: 'Motor en marcha', id: 'm5-l04-f03', estado: { energizados: ['K1'] } });
    expect(html).toContain('<figure class="esquema" id="m5-l04-f03"');
    expect(html).toMatch(/<g class="iec-sym iec-contacto-na iec-na is-actuated is-current" [^>]*data-el="K1:13-14"/);
    expect(html).toContain('<summary>Descripción del esquema</summary>');
  });

  it('dos veces el mismo esquema sin id en una página: ids distintos', async () => {
    const locals: Record<string, unknown> = {};
    const a = await render({ codigo: CODIGO, titulo: 'A' }, locals);
    const b = await render({ codigo: CODIGO, titulo: 'A' }, locals);
    const id = (h: string) => /<figure class="esquema" id="([^"]+)"/.exec(h)?.[1];
    expect(id(a)).toBeDefined();
    expect(id(b)).toBe(`${id(a)}-2`);
  });

  it('un DSL no válido rompe el render con línea y columna', async () => {
    await expect(render({ codigo: 'K1 = contactor\nvia: K9[13-14] K1', titulo: 'Malo' })).rejects.toThrow(
      /<Esquema titulo="Malo">: el esquema no es válido — línea 2, columna 6: -K9 no está declarado/,
    );
  });
});
