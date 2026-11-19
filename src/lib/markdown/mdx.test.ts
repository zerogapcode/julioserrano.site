/**
 * Comprueba que un MDX de lección realista compila con @mdx-js/mdx + remark-math + los plugins
 * de este directorio + rehype-katex (la misma cadena que configura astro.config.ts), y que los
 * componentes reciben las props tal como las escribe el redactor.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compile, evaluate } from '@mdx-js/mdx';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import remarkDecimalComma from './remark-decimal-comma.ts';
import remarkGlosario from './remark-glosario.ts';

const FIXTURES = new URL('./fixtures/', import.meta.url);
const fuente = readFileSync(new URL('leccion.mdx', FIXTURES), 'utf8').replace(/^---[\s\S]*?---\n/, '');
const opciones = {
  remarkPlugins: [remarkGfm, remarkMath, remarkDecimalComma, [remarkGlosario, { dir: fileURLToPath(new URL('glosario/', FIXTURES)) }]],
  rehypePlugins: [[rehypeKatex, { output: 'htmlAndMathml', throwOnError: true, strict: 'ignore' }]],
} as const;

/* Mini runtime JSX → HTML (solo para la prueba). */
type Nodo = { tipo: unknown; props: Record<string, unknown> } | string | number | null | undefined | boolean | Nodo[];
const Fragment = Symbol('Fragment');
const jsx = (tipo: unknown, props: Record<string, unknown>): Nodo => ({ tipo, props });
const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ESC[c]!);
function html(n: Nodo): string {
  if (n === null || n === undefined || typeof n === 'boolean') return '';
  if (typeof n === 'string' || typeof n === 'number') return esc(String(n));
  if (Array.isArray(n)) return n.map(html).join('');
  const { tipo, props } = n;
  if (tipo === Fragment) return html(props['children'] as Nodo);
  if (typeof tipo === 'function') return html((tipo as (p: unknown) => Nodo)(props));
  const attrs = Object.entries(props)
    .filter(([k, v]) => k !== 'children' && v !== undefined && v !== null && v !== false)
    .map(([k, v]) => ` ${k === 'className' ? 'class' : k}="${esc(Array.isArray(v) ? v.join(' ') : String(v))}"`)
    .join('');
  return `<${String(tipo)}${attrs}>${html(props['children'] as Nodo)}</${String(tipo)}>`;
}

/** Componentes falsos que registran sus props y renderizan <x-Nombre>. */
function componentesFalsos(registro: Array<[string, Record<string, unknown>]>) {
  const nombres = [
    'Formula', 'Comprueba', 'EjemploResuelto', 'Datos', 'Paso', 'Porque', 'Resultado', 'Comprobacion', 'EjemploGuiado',
    'Revision', 'ValorTabla', 'Norma', 'Termino', 'Seguridad', 'Nota', 'EnVenezuela', 'ErroresComunes', 'Tabla', 'Figura',
    'Pendiente', 'Pasos', 'Ejercicio', 'Enunciado', 'Solucion', 'Resumen',
  ];
  return Object.fromEntries(
    nombres.map((n) => [
      n,
      (props: Record<string, unknown>) => {
        const { children, ...resto } = props;
        registro.push([n, resto]);
        return jsx(`x-${n}`, { children });
      },
    ]),
  );
}

describe('MDX de lección', () => {
  it('compila sin errores con la cadena de plugins', async () => {
    const out = String(await compile(fuente, { ...opciones, jsxImportSource: 'astro' } as never));
    // Componentes globales: se resuelven desde `components` (no se importan en el MDX).
    expect(out).toContain('_missingMdxReference("EjemploResuelto", true)');
    expect(out).toContain('_missingMdxReference("Revision", true)');
  });

  it('terminosDetectados incluye los autoenlazados y los <Termino> manuales, en orden del documento', async () => {
    const { VFile } = await import('vfile');
    const file = new VFile({ value: fuente, data: { astro: { frontmatter: {} } } });
    await compile(file, { ...opciones, jsxImportSource: 'astro' } as never);
    const fm = (file.data as { astro: { frontmatter: Record<string, unknown> } }).astro.frontmatter;
    expect(fm['terminosDetectados']).toEqual(['rele-termico', 'contactor']);
  });

  it('pasa las props exactas a los componentes y aplica coma decimal y glosario', async () => {
    const registro: Array<[string, Record<string, unknown>]> = [];
    const mod = await evaluate(fuente, { ...opciones, Fragment, jsx, jsxs: jsx } as never);
    const Contenido = mod.default as (p: unknown) => Nodo;
    const salida = html(Contenido({ components: componentesFalsos(registro) }));
    const props = (n: string) => registro.filter(([c]) => c === n).map(([, p]) => p);

    expect(props('EjemploResuelto')[0]).toEqual({
      titulo: 'Corriente de un calentador de 1500 W a 120 V',
      verificar: [
        { expr: '1500/120', esperado: 12.5 },
        { expr: '120^2/1500', esperado: 9.6 },
      ],
    });
    expect(props('Paso')).toEqual([
      { n: '1', titulo: 'Elige la fórmula' },
      { n: '2', titulo: 'Sustituye con unidades' },
      { n: '1', visible: true },
      { n: '2', oculto: true, respuesta: '25', unidad: 'A', tolerancia: '0.1' },
      { n: '3', oculto: true, pregunta: '¿Qué pasa con la potencia y por qué es peligroso?' },
    ]);
    expect(props('Ejercicio')[0]).toEqual({
      id: 'EJ-M1-001',
      dificultad: 1,
      tipo: 'calculo',
      respuesta: { valor: 12.5, unidad: 'A', tolerancia: { rel: 0.02 } },
      verificar: { expr: '1500/120' },
    });
    expect(props('Formula')[0]?.['variables']).toHaveLength(3);
    expect(props('Revision')).toHaveLength(2);
    expect(props('ValorTabla')[0]).toEqual({ tabla: 'cen-310-15-b-2-a', fila: '4-6', columna: 'porcentaje' });
    expect(props('ValorTabla')[1]).toEqual({ tabla: 'cen-240-4-d', fila: '12 AWG · cobre', columna: 'maximo_a' });

    // Los hijos de bloque de EjemploResuelto quedan como elementos de flujo (no dentro de <p>).
    expect(salida).toMatch(/<x-EjemploResuelto><x-Datos>/);
    expect(salida).not.toMatch(/<p><x-Paso>/);
    // Revision en línea queda dentro del párrafo; la de bloque envuelve un <p>.
    expect(salida).toMatch(/<p>El relé de sobrecarga[^]*<x-Revision>No más de 125/);
    expect(salida).toMatch(/<x-Revision><p>Verifica ausencia/);

    // remark-decimal-comma: 12,5 llega a KaTeX como 12{,}5 (sin espacio de puntuación).
    expect(salida).toContain('<annotation encoding="application/x-tex">V = I \\cdot R = 12{,}5 \\cdot 9{,}6</annotation>');
    // Texto fuera de matemáticas no cambia.
    expect(salida).toContain('R = 9,6 Ω');

    // remark-glosario: 1.ª aparición enlazada en prosa; nada dentro de componentes MDX.
    // «contactor» NO se autoenlaza: el documento ya lo enlaza a mano con <Termino slug="contactor"> (más abajo).
    expect(salida).not.toContain('href="/recursos/glosario/contactor/"');
    expect(salida).toContain('<x-Termino>aparato de maniobra</x-Termino>');
    expect(salida).toContain('<a href="/recursos/glosario/rele-termico/" class="term" data-def="Dispositivo que protege al motor');
    // Solo relé térmico; «relé de sobrecarga» es sinónimo del mismo término → no se repite.
    expect(salida.match(/class="term"/g)?.length).toBe(1);
    expect(salida).not.toMatch(/<x-Seguridad>[^]*class="term"[^]*<\/x-Seguridad>/);

    // Tabla GFM dentro de <Tabla>.
    expect(salida).toMatch(/<x-Tabla><table>/);
  });
});
