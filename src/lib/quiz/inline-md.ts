/**
 * Markdown + $matemática$ de quiz.yaml → HTML, EN EL BUILD (no se envía KaTeX al navegador).
 * unified: remark-parse → remark-math → remark-decimal-comma → remark-rehype → (enlaces seguros)
 *          → rehype-katex → rehype-stringify.
 *
 * - Sin HTML crudo: «<b>» o «< 5 A» se muestran como texto (escapado).
 * - Coma decimal dentro de la matemática: «3,5» → «3{,}5», con el MISMO plugin que las lecciones
 *   (src/lib/markdown/remark-decimal-comma.ts).
 * - Enlaces: solo http(s), mailto, tel y rutas relativas; con otro esquema («javascript:», «data:»…)
 *   se quita el href y queda el texto. Imágenes: no se admiten (error de build): nada de peticiones a terceros.
 * - Un error de KaTeX lanza una excepción con el texto de origen (el build falla y se ve dónde).
 */
import { unified, type Processor } from 'unified';
import remarkParse from 'remark-parse';
import remarkMath from 'remark-math';
import remarkRehype from 'remark-rehype';
import rehypeKatex from 'rehype-katex';
import rehypeStringify from 'rehype-stringify';
import { visit } from 'unist-util-visit';
import remarkDecimalComma, { comaDecimal } from '../markdown/remark-decimal-comma.ts';
import rehypeSinCortes from '../markdown/rehype-sin-cortes.ts';

/** Construcciones de bloque desactivadas en modo «en línea»: «- K1», «> 5 A» o «# 3» quedan como texto. */
const BLOQUES = [
  'blockQuote', 'codeFenced', 'codeIndented', 'definition', 'headingAtx', 'list', 'setextUnderline', 'thematicBreak', 'mathFlow',
];

function restringir(this: Processor, opciones?: { enLinea?: boolean }) {
  const data = this.data();
  const desactivar = ['htmlFlow', 'htmlText', ...(opciones?.enLinea ? BLOQUES : [])];
  (data.micromarkExtensions ??= []).push({ disable: { null: desactivar } });
}

/** «3,5» → «3{,}5» en una fuente LaTeX. Alias de `comaDecimal` de src/lib/markdown/remark-decimal-comma.ts. */
export const comaDecimalTex: (tex: string) => string = comaDecimal;

/** Esquemas de URL permitidos en enlaces; sin esquema = ruta relativa o ancla. */
const ESQUEMAS = new Set(['http', 'https', 'mailto', 'tel']);

/** true si el href es seguro (http/https/mailto/tel, relativo o ancla). */
export function hrefSeguro(href: string): boolean {
  // Los navegadores ignoran tabuladores, saltos y espacios de control dentro del esquema («java\tscript:»).
  const limpio = href.replace(/[\u0000-\u0020\u007F]/g, '');
  const m = /^([a-z][a-z0-9+.-]*):/i.exec(limpio);
  return !m || ESQUEMAS.has(m[1]!.toLowerCase());
}

/** Quita los href inseguros y rechaza las imágenes (el texto del quiz no carga recursos). */
function enlacesSeguros() {
  return (tree: any) => {
    visit(tree, 'element', (el: any) => {
      if (el.tagName === 'img') {
        throw new Error(
          `el texto del quiz no admite imágenes (${String(el.properties?.src ?? '')}); usa una figura en la lección o un esquema «encontrar-falla».`,
        );
      }
      if (el.tagName === 'a' && el.properties && !hrefSeguro(String(el.properties.href ?? ''))) delete el.properties.href;
    });
  };
}

/** Párrafos → contenido de frase separado por <br> (válido dentro de <legend>, <label>, <span>). */
function aplanar() {
  return (tree: any) => {
    const out: any[] = [];
    for (const n of tree.children) {
      if (n.type === 'element' && n.tagName === 'p') {
        if (out.length) out.push({ type: 'element', tagName: 'br', properties: {}, children: [] });
        out.push(...n.children);
      } else if (!(n.type === 'text' && !n.value.trim())) out.push(n);
    }
    tree.children = out;
  };
}

const KATEX = { output: 'htmlAndMathml', throwOnError: true, strict: 'ignore' } as const;

const procLinea = unified()
  .use(remarkParse)
  .use(remarkMath)
  .use(restringir, { enLinea: true })
  .use(remarkDecimalComma)
  .use(remarkRehype)
  .use(enlacesSeguros)
  .use(rehypeKatex, KATEX)
  .use(rehypeSinCortes)
  .use(aplanar)
  .use(rehypeStringify);

const procBloque = unified()
  .use(remarkParse)
  .use(remarkMath)
  .use(restringir)
  .use(remarkDecimalComma)
  .use(remarkRehype)
  .use(enlacesSeguros)
  .use(rehypeKatex, KATEX)
  .use(rehypeSinCortes)
  .use(rehypeStringify);

const cache = new Map<string, string>();

function procesar(src: string, enLinea: boolean): string {
  const clave = `${enLinea ? 'L' : 'B'}${src}`;
  const previo = cache.get(clave);
  if (previo !== undefined) return previo;
  let file: ReturnType<typeof procLinea.processSync>;
  try {
    file = (enLinea ? procLinea : procBloque).processSync(src.trim());
  } catch (e) {
    throw new Error(`Texto del quiz «${src}»: ${e instanceof Error ? e.message : String(e)}`);
  }
  const err = file.messages.find((m) => m.source === 'rehype-katex');
  if (err) {
    const causa = err.cause instanceof Error ? err.cause.message : err.reason;
    throw new Error(`KaTeX no pudo procesar la matemática de «${src}»: ${causa}`);
  }
  const html = String(file).trim();
  cache.set(clave, html);
  return html;
}

/** Markdown en línea → HTML de frase (sin <p>; varios párrafos se unen con <br>). Para enunciados, opciones, etiquetas. */
export const mdEnLinea = (src: string): string => procesar(src, true);

/** Markdown de bloque → HTML con <p>, listas, etc. Para explicaciones y retroalimentación. */
export const mdBloque = (src: string): string => procesar(src, false);

const SUP: Record<string, string> = { '°': '°', '′': '′', "'": '′', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻', '+': '⁺' };
const SUB: Record<string, string> = { '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉' };
const CMD: Record<string, string> = {
  cdot: '·', times: '×', div: '÷', Omega: 'Ω', omega: 'ω', varphi: 'φ', phi: 'φ', Phi: 'Φ', eta: 'η', pi: 'π',
  Delta: 'Δ', delta: 'δ', theta: 'θ', alpha: 'α', beta: 'β', mu: 'µ', lambda: 'λ', rho: 'ρ', sigma: 'σ', tau: 'τ',
  approx: '≈', le: '≤', leq: '≤', ge: '≥', geq: '≥', neq: '≠', ne: '≠', pm: '±', to: '→', rightarrow: '→',
  Rightarrow: '⇒', infty: '∞', angle: '∠', degree: '°', circ: '°', '%': '%', ',': ' ', ';': ' ', ':': ' ', quad: ' ', qquad: ' ',
  left: '', right: '', sqrt: '√', prime: '′',
};
/** Funciones con nombre: se escriben con espacios alrededor («I cos φ», no «Icosφ»). */
const FUNCIONES = 'arcsin|arccos|arctan|sinh|cosh|tanh|sin|cos|tan|cot|sec|csc|ln|log|exp|min|max';
const mapa = (s: string, tabla: Record<string, string>, pre: string) =>
  [...s].every((c) => tabla[c]) ? [...s].map((c) => tabla[c]).join('') : pre + s;

/** LaTeX sencillo → texto plano legible (para <option>, aria-label). Aproximado a propósito. */
export function latexATexto(tex: string): string {
  let s = tex.replace(/\{,\}/g, ',');
  for (let i = 0; i < 3; i++) {
    s = s
      .replace(/\\(?:text|mathrm|mathit|mathbf|operatorname|textbf)\s*\{([^{}]*)\}/g, '$1')
      .replace(/\\frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, (_, a: string, b: string) =>
        `${a.length > 1 ? `(${a})` : a}/${b.length > 1 ? `(${b})` : b}`)
      .replace(/\\sqrt\s*\{([^{}]*)\}/g, (_, a: string) => (a.length > 1 ? `√(${a})` : `√${a}`));
  }
  s = s
    .replace(/\^\s*(?:\\circ\b|\{\s*\\circ\s*\})/g, '°')
    .replace(new RegExp(`\\\\(${FUNCIONES})(?![A-Za-z])`, 'g'), ' $1 ')
    .replace(/\\([A-Za-z]+|[%,;:])/g, (_m, c: string) => CMD[c] ?? c)
    .replace(/\^\{([^{}]*)\}|\^(\S)/g, (_, a?: string, b?: string) => mapa(a ?? b ?? '', SUP, '^'))
    .replace(/_\{([^{}]*)\}|_(\S)/g, (_, a?: string, b?: string) => mapa(a ?? b ?? '', SUB, ''))
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .replace(new RegExp(`\\b(${FUNCIONES}) (?=\\()`, 'g'), '$1')
    .replace(/\( /g, '(')
    .replace(/ \)/g, ')');
  return s.trim();
}

const parser = unified().use(remarkParse).use(remarkMath).use(restringir, { enLinea: true });

/** Markdown en línea → texto plano (sin marcas; la matemática pasa por `latexATexto`). */
export function mdTexto(src: string): string {
  let out = '';
  const walk = (n: any): void => {
    if (n.type === 'inlineMath' || n.type === 'math') out += latexATexto(n.value);
    else if (n.type === 'text' || n.type === 'inlineCode') out += n.value;
    else if (n.type === 'break' || n.type === 'paragraph') out += ' ';
    if (Array.isArray(n.children)) n.children.forEach(walk);
  };
  walk(parser.parse(src));
  return out.replace(/\s+/g, ' ').trim();
}
