/**
 * Renderiza los componentes MDX reales (Astro Container API) con `astro:content` simulado, y
 * el MDX de ejemplo completo (fixtures/leccion.mdx) a través de la cadena real de astro.config.ts.
 * Valida el HTML resultante con html-validate (las mismas reglas que `npm run qa:html`).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import katex from 'katex';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkMath from 'remark-math';
import remarkRehype from 'remark-rehype';
import rehypeKatex from 'rehype-katex';
import rehypeStringify from 'rehype-stringify';
import { chromium, type Browser } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import rehypeKatexDesplazable from './rehype-katex-desplazable.ts';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { getContainerRenderer } from '@astrojs/mdx/container-renderer';
import { loadRenderers } from 'astro:container';
import { HtmlValidate } from 'html-validate';

/** Copia reducida de src/data/tablas/cen-310-15-b-2-a.json (independiente del archivo real). */
const tablaReal = {
  id: 'cen-310-15-b-2-a',
  titulo: 'Factores de ajuste para más de tres conductores portadores de corriente',
  columnas: [
    { id: 'conductores', titulo: 'Número de conductores portadores de corriente' },
    { id: 'porcentaje', titulo: 'Porcentaje de los valores de las Tablas 310.16 a 310.19', unidad: '%' },
  ],
  filas: [
    { conductores: '4–6', porcentaje: 80 },
    { conductores: '7–9', porcentaje: 70 },
  ],
  verificado: false,
};

const COLECCIONES: Record<string, Record<string, { id: string; data: Record<string, unknown>; body?: string }>> = {
  glosario: {
    contactor: { id: 'contactor', data: { termino: 'Contactor', definicion: 'Interruptor accionado por electroimán.', estado: 'generado' } },
    borrador: { id: 'borrador', data: { termino: 'Borrador', definicion: 'x', estado: 'borrador' } },
  },
  tablas: {
    'cen-310-15-b-2-a': { id: 'cen-310-15-b-2-a', data: tablaReal as unknown as Record<string, unknown> },
    'cen-240-4-d': {
      id: 'cen-240-4-d',
      data: {
        titulo: 'Protección de conductores pequeños',
        columnas: [{ id: 'calibre', titulo: 'Calibre' }, { id: 'material', titulo: 'Material' }, { id: 'maximo_a', titulo: 'Máximo', unidad: 'A' }],
        filas: [
          { calibre: '14 AWG', material: 'cobre', maximo_a: 15 },
          { calibre: '12 AWG', material: 'aluminio', maximo_a: 15 },
          { calibre: '12 AWG', material: 'cobre', maximo_a: 20 },
        ],
        verificado: true,
      },
    },
    verificada: {
      id: 'verificada',
      data: { titulo: 'T', columnas: [{ id: 'k', titulo: 'K' }, { id: 'v', titulo: 'V', unidad: 'A' }], filas: [{ k: '12 AWG', v: 25.5 }], verificado: true },
    },
  },
  simuladores: {
    'arranque-directo': { id: 'arranque-directo', data: { titulo: 'Arranque directo', estado: 'generado', retos: [{ id: 'r1', titulo: 'Arranca y para' }] } },
    'inversion-de-giro': { id: 'inversion-de-giro', data: { titulo: 'Inversión de giro', estado: 'borrador', retos: [] } },
  },
  calculadoras: {
    'ley-de-ohm-y-potencia': { id: 'ley-de-ohm-y-potencia', data: { titulo: 'Ley de Ohm y potencia', estado: 'generado', tablas: [] } },
    'ampacidad-de-conductores': { id: 'ampacidad-de-conductores', data: { titulo: 'Ampacidad', estado: 'generado', tablas: ['cen-310-15-b-2-a'] } },
  },
  fichas: {
    'f01-formulas-esenciales-de-electricidad': {
      id: 'f01-formulas-esenciales-de-electricidad',
      data: { codigo: 'F01', titulo: 'Fórmulas esenciales', descripcion: 'Ohm, potencia y energía.', paginas: 1, estado: 'generado' },
      body: 'texto',
    },
    'f02-sistemas-de-tension-en-venezuela': {
      id: 'f02-sistemas-de-tension-en-venezuela',
      data: { codigo: 'F02', titulo: 'Tensiones', descripcion: '', paginas: 2, estado: 'borrador' },
      body: '',
    },
  },
};

vi.mock('astro:content', () => ({
  getEntry: async (c: string, id: string) => COLECCIONES[c]?.[id],
  getCollection: async (c: string) => Object.values(COLECCIONES[c] ?? {}),
}));

const importar = async (n: string) => (await import(`../../components/mdx/${n}.astro`)).default;
const MIOS = [
  'Termino', 'Formula', 'Comprueba', 'EjemploResuelto', 'Datos', 'Paso', 'Porque', 'Resultado', 'Comprobacion',
  'EjemploGuiado', 'EnVenezuela', 'Seguridad', 'Nota', 'ErroresComunes', 'Herramienta', 'Resumen', 'FichaDescarga',
  'Norma', 'Revision', 'ValorTabla', 'Tabla', 'Figura', 'Pendiente', 'Pasos', 'Ejercicio', 'Enunciado', 'Solucion',
];

let c: AstroContainer;
let componentes: Record<string, unknown>;
const validador = new HtmlValidate({
  extends: ['html-validate:recommended'],
  rules: { 'no-inline-style': 'off', 'attribute-boolean-style': 'off', 'void-style': 'off', 'no-trailing-whitespace': 'off' },
});

async function render(nombre: string, props: Record<string, unknown> = {}, hijo?: string): Promise<string> {
  const C = componentes[nombre] as Parameters<AstroContainer['renderToString']>[0];
  return c.renderToString(C, { props, ...(hijo !== undefined ? { slots: { default: hijo } } : {}) });
}

async function validar(html: string): Promise<string[]> {
  const doc = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>x</title></head><body><main>${html}</main></body></html>`;
  const r = await validador.validateString(doc);
  return r.results.flatMap((x) => x.messages.map((m) => `${m.ruleId}: ${m.message} [${doc.slice(Math.max(0, m.offset - 60), m.offset + 60)}]`));
}

beforeAll(async () => {
  const renderers = await loadRenderers([getContainerRenderer()]);
  c = await AstroContainer.create({ renderers });
  componentes = Object.fromEntries(await Promise.all(MIOS.map(async (n) => [n, await importar(n)] as const)));
});

describe('componentes sueltos', () => {
  it('Seguridad: palabra de señal, role=note, icono; nivel inválido rompe', async () => {
    const h = await render('Seguridad', { nivel: 'peligro', titulo: 'Tensión de red' }, '<p>Texto</p>');
    expect(h).toContain('role="note"');
    expect(h).toContain('aria-label="Peligro: Tensión de red"');
    expect(h).toContain('mx-seg-franja');
    expect(h).toContain('<span class="mx-seg-palabra">Peligro</span>');
    expect(await render('Seguridad', { nivel: 'precaucion' }, 'x')).toContain('Precaución');
    expect(await render('Seguridad', { nivel: 'advertencia' }, 'x')).not.toContain('mx-seg-franja');
    await expect(render('Seguridad', { nivel: 'alerta' }, 'x')).rejects.toThrow(/nivel inválido/);
  });

  it('Termino: enlaza si existe y no es borrador', async () => {
    expect(await render('Termino', { slug: 'contactor' }, 'aparato')).toBe(
      '<a class="term" href="/recursos/glosario/contactor/" data-def="Interruptor accionado por electroimán.">aparato</a>',
    );
    expect(await render('Termino', { slug: 'contactor' })).toContain('>Contactor</a>');
    expect(await render('Termino', { slug: 'borrador' }, 'texto')).toBe('texto');
    expect(await render('Termino', { slug: 'no-existe' }, 'texto')).toBe('texto');
  });

  it('ValorTabla: coma decimal, marca visible si no está verificada, error si falta', async () => {
    const h = await render('ValorTabla', { tabla: 'cen-310-15-b-2-a', fila: '4-6', columna: 'porcentaje' });
    // Texto visible «sin verificar» en un botón que abre un popover con la fuente (nada depende del hover).
    expect(h).toMatch(/^<span class="mx-valor-tabla"[^>]*>80 <button type="button" class="mx-chip mx-vt-pend" popovertarget="(vt-[\w-]+)" data-pagefind-ignore>sin verificar<\/button><span class="mx-tt-pop" id="\1" popover/);
    expect(h).toContain('Valor pendiente de verificación.');
    expect(h).toContain('Factores de ajuste para más de tres conductores portadores de corriente — Porcentaje de los valores de las Tablas 310.16 a 310.19 (%), fila «4–6»');
    expect(h).toContain('popovertargetaction="hide">Cerrar</button>');
    expect(h).not.toContain(' title=');
    const v = await render('ValorTabla', { tabla: 'verificada', fila: '12 AWG', columna: 'v' });
    expect(v).toContain('>25,5</span>');
    expect(v).not.toContain('mx-vt-pend');
    expect(v).toContain('title="T — V (A), fila «12 AWG»"');
    await expect(render('ValorTabla', { tabla: 'nada', fila: '1', columna: 'v' })).rejects.toThrow(/no existe la tabla/);
    await expect(render('ValorTabla', { tabla: 'verificada', fila: '10 AWG', columna: 'v' })).rejects.toThrow(/no tiene la fila/);
  });

  it('ValorTabla: fila repetida → error con las filas compuestas; fila compuesta → valor correcto', async () => {
    await expect(render('ValorTabla', { tabla: 'cen-240-4-d', fila: '12 AWG', columna: 'maximo_a' })).rejects.toThrow(
      /la fila «12 AWG» es ambigua: coincide con 2 filas[^]*«12 AWG · aluminio», «12 AWG · cobre»/,
    );
    const cu = await render('ValorTabla', { tabla: 'cen-240-4-d', fila: '12 AWG · cobre', columna: 'maximo_a' });
    expect(cu).toMatch(/data-fila="12 AWG · cobre"[^>]*>20<\/span>$/);
    const al = await render('ValorTabla', { tabla: 'cen-240-4-d', fila: ['12 AWG', 'aluminio'], columna: 'maximo_a' });
    expect(al).toMatch(/data-fila="12 AWG · aluminio"[^>]*>15<\/span>$/);
    expect(await render('ValorTabla', { tabla: 'cen-240-4-d', fila: '14 AWG', columna: 'maximo_a' })).toMatch(/>15<\/span>$/);
  });

  it('Revision: insignia si pendiente/corregido; nada si aprobado; en línea o bloque', async () => {
    const base = { id: 'm1-l02-r01', tipo: 'normativa', severidad: 'media', ref: 'CEN, Sección 430.32', motivo: 'm' };
    const linea = await render('Revision', { ...base, estado: 'pendiente' }, 'frase');
    expect(linea).toMatch(/^<span class="mx-rev mx-rev--linea mx-rev--pendiente"/);
    expect(linea).toContain('data-revision-id="m1-l02-r01"');
    expect(linea).toContain('En revisión técnica');
    expect(linea).toContain('Referencia: CEN, Sección 430.32');
    // Botón visible que abre (toque/teclado) un popover con tipo y referencia; nada en title.
    expect(linea).toMatch(
      /data-revision-ref="CEN, Sección 430.32">frase <button type="button" class="mx-chip mx-rev-chip" popovertarget="rev-m1-l02-r01" data-pagefind-ignore>En revisión técnica<\/button><span class="mx-tt-pop" id="rev-m1-l02-r01" popover/,
    );
    expect(linea).toContain('Tipo: Norma. Referencia: CEN, Sección 430.32.');
    expect(linea).not.toContain(' title=');
    const bloque = await render('Revision', { ...base, estado: 'corregido' }, '<p>Bloque</p>');
    expect(bloque).toMatch(/^<div class="mx-rev mx-rev--bloque mx-rev--corregido"/);
    expect(bloque).toContain('<details class="mx-rev-insignia"');
    const ok = await render('Revision', { ...base, estado: 'aprobado' }, 'frase');
    expect(ok).not.toContain('En revisión');
    expect(ok).toContain('data-revision-estado="aprobado"');
    expect(ok).not.toContain('mx-rev-retenido');
    await expect(render('Revision', { ...base, tipo: 'otro' }, 'x')).rejects.toThrow(/tipo «otro» inválido/);
    await expect(render('Revision', { ...base, id: 'R1' }, 'x')).rejects.toThrow(/id inválido/);
  });

  it('Revision con MOSTRAR_RETENIDO=1 muestra id y motivo', async () => {
    process.env['MOSTRAR_RETENIDO'] = '1';
    try {
      const h = await render('Revision', { id: 'm1-l02-r03', tipo: 'legal', severidad: 'alta', motivo: 'Artículo de ley.', estado: 'pendiente' }, 'x');
      expect(h).toContain('m1-l02-r03 · pendiente · severidad alta · Artículo de ley.');
    } finally {
      delete process.env['MOSTRAR_RETENIDO'];
    }
  });

  it('EjemploResuelto: verificar rompe el build si no coincide', async () => {
    const h = await render('EjemploResuelto', { titulo: 'Calentador', verificar: [{ expr: '1500/120', esperado: 12.5 }] }, '<div>x</div>');
    expect(h).toContain('data-verificados="1"');
    expect(h).toContain('<h3 class="mx-ejemplo-titulo">Calentador</h3>');
    await expect(render('EjemploResuelto', { titulo: 'Calentador', verificar: { expr: '1500/120', esperado: 12 } }, 'x')).rejects.toThrow(
      /<EjemploResuelto> «Calentador»: verificar: «1500\/120» = 12.5 pero el texto dice 12/,
    );
  });

  it('Paso: modo resuelto, oculto, con pregunta y con respuesta numérica', async () => {
    const r = await render('Paso', { n: '1', titulo: 'Elige' }, 'cuerpo');
    expect(r).toContain('<span class="mx-paso-n">Paso 1</span> <span class="mx-paso-titulo">Elige</span>');
    expect(r).not.toContain('respuesta-numerica');
    const v = await render('Paso', { n: '1', visible: true }, 'visible');
    expect(v).toContain('mx-paso--visible');
    const o = await render('Paso', { n: '2', oculto: true }, 'secreto');
    expect(o).toMatch(/<details class="mx-paso-revelar" data-rn-revelar data-pagefind-ignore> <summary>Mostrar el paso 2/);
    const p = await render('Paso', { n: '3', oculto: true, pregunta: '¿Por qué?' }, 'porque sí');
    expect(p).toContain('<p class="mx-paso-pregunta">¿Por qué?</p>');
    expect(p).toMatch(/Ver la respuesta[^]*porque sí/);
    const n = await render('Paso', { n: '2', oculto: true, respuesta: '6.25', unidad: 'A', tolerancia: '0.05' }, 'Calcula I.');
    expect(n).toContain('<respuesta-numerica class="mx-rn" data-pagefind-ignore="all" data-valor="6.25" data-abs="0.05" data-unidad="A" data-decimales="2">');
    expect(n).toContain('inputmode="decimal"');
    expect(n).toContain('6,25 A');
    expect(n).toContain('<div class="mx-paso-cuerpo">Calcula I.</div>');
    await expect(render('Paso', { n: '2', oculto: true, respuesta: 'seis' }, 'x')).rejects.toThrow(/no es un número/);
    expect(await render('Paso', { n: '4', oculto: true, respuesta: '12', tolerancia: '2 %' }, 'x')).toContain('data-rel="0.02"');
  });

  it('Paso: respuesta numérica (no texto) conserva sus decimales', async () => {
    const n = await render('Paso', { n: '2', oculto: true, respuesta: 6.25, unidad: 'A' }, 'Calcula I.');
    expect(n).toContain('data-valor="6.25"');
    expect(n).not.toContain('data-decimales');
    expect(n).toContain('6,25\u00A0A');
    const t = await render('Paso', { n: '2', oculto: true, respuesta: '6.20', unidad: 'A' }, 'x');
    expect(t).toContain('data-decimales="2"');
    expect(t).toContain('6,20\u00A0A');
    expect(await render('Paso', { n: '2', oculto: true, respuesta: '6,25 A' }, 'x')).toContain('data-decimales="2"');
  });

  it('Paso: «visible» con respuesta, pregunta, oculto o tolerancia rompe el build', async () => {
    await expect(render('Paso', { n: '1', visible: true, respuesta: '3' }, 'x')).rejects.toThrow(/«visible» no se puede combinar con «respuesta»/);
    await expect(render('Paso', { n: '1', visible: true, pregunta: '¿?' }, 'x')).rejects.toThrow(/«pregunta»/);
    await expect(render('Paso', { n: '1', visible: true, oculto: true }, 'x')).rejects.toThrow(/«oculto»/);
    await expect(render('Paso', { n: '1', oculto: true, tolerancia: '0.1' }, 'x')).rejects.toThrow(/«tolerancia» sin «respuesta»/);
  });

  it('Ejercicio: verifica con respuesta.valor y coloca el campo antes de la solución', async () => {
    const sol = await render('Solucion', {}, 'S');
    const hijo = `<div class="mx-enunciado">E</div>${sol}`;
    const h = await render(
      'Ejercicio',
      { id: 'EJ-M1-001', dificultad: 2, tipo: 'calculo', respuesta: { valor: 12.5, unidad: 'A', tolerancia: { rel: 0.02 } }, verificar: { expr: '1500/120' } },
      hijo,
    );
    expect(h).toContain('id="ej-m1-001"');
    expect(h).toContain('Dificultad 2 de 3');
    expect(h.indexOf('mx-enunciado')).toBeLessThan(h.indexOf('<respuesta-numerica'));
    expect(h.indexOf('<respuesta-numerica')).toBeLessThan(h.indexOf('data-mx-solucion'));
    expect(h).toContain('data-rel="0.02"');
    await expect(
      render('Ejercicio', { id: 'EJ-M1-002', respuesta: { valor: 13 }, verificar: { expr: '1500/120' } }, 'x'),
    ).rejects.toThrow(/<Ejercicio> «EJ-M1-002»/);
    const sinR = await render('Ejercicio', { id: 'EJ-M1-003', tipo: 'concepto' }, hijo);
    expect(sinR).not.toContain('respuesta-numerica');
    expect(sinR).toContain('Concepto');
  });

  it('Herramienta: enlace con reto; «próximamente» si no se publica; error si no existe', async () => {
    const s = await render('Herramienta', { tipo: 'simulador', id: 'arranque-directo', reto: 'r1' }, 'Tarea');
    expect(s).toContain('href="/simuladores/arranque-directo/#reto-r1"');
    expect(s).toContain('Arranque directo');
    expect(s).toContain('Simulador · Reto: Arranca y para');
    const b = await render('Herramienta', { tipo: 'simulador', id: 'inversion-de-giro' }, 'Tarea');
    expect(b).toContain('disponible próximamente');
    expect(b).not.toContain('href=');
    const k = await render('Herramienta', { tipo: 'calculadora', id: 'ley-de-ohm-y-potencia' }, 'Tarea');
    expect(k).toContain('href="/calculadoras/ley-de-ohm-y-potencia/"');
    const ret = await render('Herramienta', { tipo: 'calculadora', id: 'ampacidad-de-conductores' }, 'Tarea');
    expect(ret).toContain('disponible próximamente'); // tabla verificado:false → retenida
    await expect(render('Herramienta', { tipo: 'simulador', id: 'nada' }, 'x')).rejects.toThrow(/no existe/);
  });

  it('FichaDescarga: página y PDF', async () => {
    const f = await render('FichaDescarga', { id: 'f01-formulas-esenciales-de-electricidad' });
    expect(f).toContain('href="/recursos/fichas/f01-formulas-esenciales-de-electricidad.pdf"');
    expect(f).toContain('href="/recursos/fichas/f01-formulas-esenciales-de-electricidad/"');
    expect(await render('FichaDescarga', { id: 'f02-sistemas-de-tension-en-venezuela' })).toContain('próximamente');
    await expect(render('FichaDescarga', { id: 'f99' })).rejects.toThrow(/no existe/);
  });

  it('Formula: leyenda «donde:» con KaTeX', async () => {
    const h = await render('Formula', { nombre: 'Ley de Ohm', variables: [{ s: 'V', d: 'tensión', u: 'V' }, { s: '\\eta', d: 'rendimiento', u: '—' }] }, '<span class="katex-display">x</span>');
    expect(h).toContain('<figcaption class="mx-formula-nombre">');
    // Contenedor desplazable enfocable (WCAG 2.1.1 / axe scrollable-region-focusable).
    expect(h).toContain('<div class="mx-formula-expr" tabindex="0" role="group" aria-label="Fórmula: Ley de Ohm">');
    expect(h).toContain('donde:');
    expect(h).toContain('class="katex"');
    expect(h).toContain('tensión<span class="mx-unidad">, en V</span>');
    expect(h).toMatch(/rendimiento<\/dd>/);
    await expect(render('Formula', { nombre: 'X', variables: [{ s: '\\frac{', d: 'x' }] }, 'x')).rejects.toThrow(/símbolo KaTeX inválido/);
  });

  it('Tabla, Pendiente, Norma, Comprueba', async () => {
    const t = await render('Tabla', { titulo: 'Resistividad', fuente: 'Valores típicos' }, '<table><tr><td>x</td></tr></table>');
    expect(t).toMatch(/<figure class="mx-tabla"> <figcaption class="mx-tabla-titulo" id="(tabla-resistividad-\d+)">Resistividad<\/figcaption> <section class="mx-tabla-desplazable" tabindex="0" aria-labelledby="\1">/);
    expect(t).toContain('Fuente: Valores típicos');
    const p = await render('Pendiente', { tipo: 'diagrama', id: 'm2-l02-f01', descripcion: 'Conexión del amperímetro.' });
    expect(p).toContain('class="pendiente mx-pendiente"');
    expect(p).toContain('data-pendiente-id="m2-l02-f01"');
    expect(await render('Norma', { ref: 'CEN, Sección 430.32(A)(1)' })).toBe('<cite class="mx-norma" data-norma="CEN, Sección 430.32(A)(1)">CEN, Sección 430.32(A)(1)</cite>');
    expect(await render('Comprueba', { pregunta: '¿Qué?' }, 'Eso.')).toMatch(/<details class="mx-comprueba"> <summary><span class="mx-etq">Comprueba<\/span> <span class="mx-comprueba-pregunta">¿Qué\?<\/span>/);
  });

  it('Figura: error claro si el SVG no existe', async () => {
    await expect(render('Figura', { src: './img/zz-no-existe-f99.svg', alt: 'x' })).rejects.toThrow(/no existe «zz-no-existe-f99\.svg»/);
  });
});

describe('MDX de ejemplo con los componentes reales', () => {
  it('renderiza toda la lección y el HTML es válido', async () => {
    const mod = await import('./fixtures/leccion.mdx');
    // La figura de prueba no está en src/content/**/img: se sustituye por un componente que solo comprueba props.
    const comps = { ...componentes, Figura: componentes['Pendiente'] };
    let html = '';
    try {
      html = await c.renderToString(mod.default, { props: { components: comps } });
    } catch (err) {
      // La cadena real exige el atributo id/tipo/descripcion de Pendiente; si no, este error explica el fallo.
      throw err;
    }
    expect(html).toContain('mx-ejemplo--resuelto');
    expect(html).toContain('<respuesta-numerica');
    expect(html).toContain('12{,}5'); // anotación TeX de KaTeX
    expect(html).toContain('<span class="mx-valor-tabla"');
    expect(html).toMatch(/data-fila="12 AWG · cobre" data-columna="maximo_a"[^>]*>20<\/span> A como máximo/);
    const errores = await validar(html.replace(/<script\b[^>]*><\/script>/g, ''));
    expect(errores).toEqual([]);
    if (process.env['VOLCAR_HTML']) (await import('node:fs')).writeFileSync(process.env['VOLCAR_HTML'], html);
  });

  it('cada componente suelto produce HTML válido dentro de un párrafo o de main', async () => {
    const piezas = [
      `<p>Texto ${await render('Revision', { id: 'a-r01', tipo: 'tabla', severidad: 'alta', ref: 'X', estado: 'pendiente' }, 'frase <em>énfasis</em>')} sigue.</p>`,
      `<p>Valor ${await render('ValorTabla', { tabla: 'cen-310-15-b-2-a', fila: '7-9', columna: 'porcentaje' })} %.</p>`,
      `<p>Máximo ${await render('ValorTabla', { tabla: 'cen-240-4-d', fila: '12 AWG · cobre', columna: 'maximo_a' })} A.</p>`,
      await render('Formula', { nombre: 'Potencia', variables: [{ s: 'P', d: 'potencia', u: 'W' }] }, '<span class="katex-display">x</span>'),
      `<p>Ver ${await render('Norma', { ref: 'CEN' })} y ${await render('Termino', { slug: 'contactor' }, 'x')}.</p>`,
      `<p>${await render('Porque', {}, 'Porque sí')}</p>`,
      await render('Porque', {}, '<p>Bloque</p>'),
      await render('Nota', { tipo: 'recuerda' }, '<p>Nota</p>'),
      await render('EnVenezuela', {}, '<p>120/240 V</p>'),
      await render('ErroresComunes', {}, '<ul><li><strong>Error</strong> → corrección</li></ul>'),
      await render('Resumen', {}, '<ul><li>Uno</li></ul>'),
      await render('Pasos', {}, '<ol><li>Uno</li></ol>'),
      await render('Herramienta', { tipo: 'simulador', id: 'arranque-directo' }, '<p>Tarea</p>'),
      await render('FichaDescarga', { id: 'f01-formulas-esenciales-de-electricidad' }),
      await render('Pendiente', { tipo: 'grafico', id: 'x-f01', descripcion: 'd' }),
      await render('Paso', { n: '2', oculto: true, pregunta: '¿?', respuesta: '3', unidad: 'V' }, '<p>sol</p>'),
    ];
    const errores = await validar(piezas.join('\n').replace(/<script\b[^>]*><\/script>/g, ''));
    expect(errores).toEqual([]);
  });
});

/* ---------------------------------------------------------------------------------------------
 * En el navegador: Chromium (Playwright) + axe con WCAG 2.2 AA, con los CSS reales del sitio.
 * Se omite si Chromium no está instalado (npx playwright install chromium).
 * ------------------------------------------------------------------------------------------- */
describe('en el navegador (Chromium + axe, CSS reales)', () => {
  const RAIZ = fileURLToPath(new URL('../../../', import.meta.url));
  const LARGA = 'P = \\sqrt{3} \\cdot V_L \\cdot I_L \\cdot FP = \\sqrt{3} \\cdot 480\\ \\text{V} \\cdot 40\\ \\text{A} \\cdot 0{,}85 = 28{,}3\\ \\text{kW}';
  let navegador: Browser | undefined;
  let pagina = '';
  let dir = '';

  const css = (ruta: string) => readFileSync(join(RAIZ, ruta), 'utf8').replace(/@import\s+[^;]+;/g, '');

  beforeAll(async () => {
    try {
      navegador = await chromium.launch();
    } catch {
      navegador = undefined;
      return;
    }
    const formula = await render(
      'Formula',
      { nombre: 'Potencia trifásica', variables: [{ s: 'P', d: 'potencia activa', u: 'W' }, { s: 'FP', d: 'factor de potencia', u: '—' }] },
      katex.renderToString(LARGA, { displayMode: true, output: 'htmlAndMathml', throwOnError: true }),
    );
    const suelta = String(
      await unified().use(remarkParse).use(remarkMath).use(remarkRehype).use(rehypeKatex, { output: 'htmlAndMathml' }).use(rehypeKatexDesplazable).use(rehypeStringify).process(`$$\n${LARGA}\n$$`),
    );
    const paso = await render('Paso', { n: '1', titulo: 'Elige la fórmula' }, '<p>Texto del paso.</p>');
    const resultado = await render('Resultado', {}, 'P = 28,3 kW');
    const ejemplo = await render('EjemploResuelto', { titulo: 'Motor de 40 A' }, `${paso}${resultado}`);
    const rev = await render('Revision', { id: 'm1-l02-r01', tipo: 'normativa', severidad: 'media', ref: 'CEN, Sección 430.32(A)(1)', estado: 'pendiente' }, 'el relé se ajusta al 125 %');
    const vt = await render('ValorTabla', { tabla: 'cen-310-15-b-2-a', fila: '4-6', columna: 'porcentaje' });
    const tabla = await render(
      'Tabla',
      { titulo: 'Colores de pulsadores' },
      '<table><thead><tr><th>Color</th><th>Significado</th><th>Ejemplos de uso en el tablero</th></tr></thead><tbody><tr><td>Rojo</td><td>Emergencia o parada; condición peligrosa que exige acción inmediata</td><td>Parada de emergencia, parada general del proceso, apagado de la máquina</td></tr></tbody></table>',
    );
    const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Prueba de prosa</title>
<style>${css('node_modules/katex/dist/katex-swap.min.css').replace(/url\(fonts\//g, `url(${pathToFileURL(join(RAIZ, 'node_modules/katex/dist/fonts')).href}/`)}</style>
<style>${css('src/styles/tokens.css')}</style><style>${css('src/styles/base.css')}</style><style>${css('src/styles/prose.css')}</style><style>${css('src/styles/print.css')}</style>
</head><body><main><article class="prose" style="padding: 0 16px">
<h2>Corrientes de 30 mA en mm²</h2>
<p>Texto con <strong>negrita importante</strong> y ${rev}. El ajuste es ${vt} %.</p>
${formula}
${suelta}
${ejemplo}
${tabla}
</article></main></body></html>`;
    dir = mkdtempSync(join(tmpdir(), 'prosa-'));
    pagina = join(dir, 'prosa.html');
    // Sin los <script> de los componentes (los procesa Vite en el sitio real).
    writeFileSync(pagina, html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, ''));
  }, 60_000);

  afterAll(async () => {
    await navegador?.close();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  const abrir = async (ancho: number, tactil = false) => {
    const contexto = await navegador!.newContext({ viewport: { width: ancho, height: 800 }, hasTouch: tactil });
    const page = await contexto.newPage();
    await page.goto(pathToFileURL(pagina).href);
    return page;
  };

  for (const ancho of [320, 360]) {
    it(`fórmula larga a ${ancho} px: sin violaciones WCAG 2.2 AA y la zona desplazable es enfocable`, async (ctx) => {
      if (!navegador) return ctx.skip();
      const page = await abrir(ancho);
      try {
        const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
        expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
        const zonas = await page.$$eval('.mx-formula-expr, .mx-katex-desplazable', (els) =>
          els.map((e) => ({ desborda: e.scrollWidth > e.clientWidth + 1, tab: (e as HTMLElement).tabIndex })),
        );
        expect(zonas).toHaveLength(2);
        expect(zonas.every((z) => z.desborda && z.tab === 0)).toBe(true);
        // .katex-display no es otra zona desplazable dentro del envoltorio.
        expect(await page.$$eval('.katex-display', (els) => els.every((e) => getComputedStyle(e).overflowX === 'visible'))).toBe(true);
        // La página no se desplaza en horizontal (WCAG 1.4.10).
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      } finally {
        await page.context().close();
      }
    }, 60_000);
  }

  it('chip de revisión y de valor sin verificar: se abren con teclado o toque, Esc cierra, cabe a 320 px', async (ctx) => {
    if (!navegador) return ctx.skip();
    const page = await abrir(320, true);
    try {
      for (const sel of ['.mx-rev-chip', '.mx-vt-pend']) {
        const pop = await page.$eval(sel, (b) => b.getAttribute('popovertarget'));
        await page.focus(sel);
        await page.keyboard.press('Enter');
        expect(await page.$eval(`#${pop}`, (e) => e.matches(':popover-open'))).toBe(true);
        const caja = await page.$eval(`#${pop}`, (e) => e.getBoundingClientRect().toJSON() as DOMRect);
        expect(caja.left).toBeGreaterThanOrEqual(0);
        expect(caja.right).toBeLessThanOrEqual(320);
        await page.keyboard.press('Escape');
        expect(await page.$eval(`#${pop}`, (e) => e.matches(':popover-open'))).toBe(false);
        await page.tap(sel);
        expect(await page.$eval(`#${pop}`, (e) => e.matches(':popover-open'))).toBe(true);
        await page.tap(`#${pop} .mx-tt-cerrar`);
        expect(await page.$eval(`#${pop}`, (e) => e.matches(':popover-open'))).toBe(false);
        const alto = await page.$eval(sel, (b) => b.getBoundingClientRect().height);
        expect(alto).toBeGreaterThanOrEqual(24);
      }
    } finally {
      await page.context().close();
    }
  }, 60_000);

  it('impresión (fichas PDF): negrita, títulos de paso y resultado en tinta negra; popover en línea', async (ctx) => {
    if (!navegador) return ctx.skip();
    const page = await abrir(800);
    try {
      await page.emulateMedia({ media: 'print' });
      const colores = await page.$$eval('.prose strong, .mx-paso-titulo, .mx-resultado, .mx-resultado-cuerpo', (els) => els.map((e) => getComputedStyle(e).color));
      expect(colores.length).toBeGreaterThanOrEqual(4);
      for (const c of colores) expect(c).toBe('rgb(0, 0, 0)');
      expect(await page.$eval('.mx-rev--linea .mx-tt-pop', (e) => getComputedStyle(e).display)).toBe('inline');
    } finally {
      await page.context().close();
    }
  }, 60_000);

  it('h2 sin mayúsculas forzadas (unidades) y celdas de texto que se parten', async (ctx) => {
    if (!navegador) return ctx.skip();
    const page = await abrir(360);
    try {
      expect(await page.$eval('.prose h2', (e) => getComputedStyle(e).textTransform)).toBe('none');
      const celda = await page.$eval('.mx-tabla-desplazable td:nth-child(2)', (e) => ({ ws: getComputedStyle(e).whiteSpace, ancho: e.getBoundingClientRect().width }));
      expect(celda.ws).toBe('normal');
      expect(celda.ancho).toBeLessThan(360);
    } finally {
      await page.context().close();
    }
  }, 60_000);
});
