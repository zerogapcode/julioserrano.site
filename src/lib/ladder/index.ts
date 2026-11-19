/**
 * API pública del lenguaje de esquemas (DSL → Programa → Netlist → disposición → SVG).
 *
 *   parseEsquema(src)            → { programa?, errores, avisos }        (nunca lanza)
 *   compilar(programa)           → Netlist                               (para el motor de simulación)
 *   renderEsquema(src, opts?)    → { svg, svgPotencia?, descripcion, netlist, puntosPrueba, errores, avisos, … }
 *   figuraEsquema(src, opts)     → { html, id, titulo, errores, avisos }  <figure class="esquema"> lista para insertar
 *
 * Ids: sin `id`, el prefijo de ids (title/desc, figura) se deriva SOLO del texto del esquema (y del
 * estado, en figuraEsquema). NO es único en la página: el mismo esquema dibujado dos veces da los
 * mismos ids. Quien pueda repetir un esquema en una página (p. ej. varias preguntas sobre el mismo
 * circuito) debe pasar un `id` propio y único.
 *
 * Gramática: docs/escritura/esquemas-dsl.md. Contrato de tipos: ./types.ts.
 */
import { compilarDetallado } from './compile.ts';
import { describirEsquema } from './describe.ts';
import { ErrorEsquema, formatear, type DslError } from './dsl/errores.ts';
import { parseEsquemaDetallado } from './dsl/parser.ts';
import { disponerMando, disponerPotencia, type PuntoPrueba } from './layout.ts';
import { calcularEstado, estadoPotencia, svgTexto, type EstadoEsquema } from './render.ts';
import type { Netlist, Programa } from './types.ts';

export { parseEsquema, parseEsquemaDetallado, type ResultadoParse } from './dsl/parser.ts';
export { compilar, compilarDetallado } from './compile.ts';
export { describirEsquema } from './describe.ts';
export { referenciasCruzadas, espejos } from './crossref.ts';
export { ErrorEsquema, formatear } from './dsl/errores.ts';
export type { EstadoEsquema } from './render.ts';
export type { PuntoPrueba } from './layout.ts';
export type { DslError, Netlist, Programa } from './types.ts';

export interface OpcionesRender {
  /** Estado estático que se resalta (pulsados, energizados, disparados, vivos). */
  estado?: EstadoEsquema;
  /** Texto del <title>. Si falta, el `titulo:` del esquema; si tampoco, `tituloPorDefecto`. */
  titulo?: string;
  /** Título si ni `titulo` ni el `titulo:` del esquema lo dan (por defecto «Esquema de mando»). */
  tituloPorDefecto?: string;
  /**
   * Prefijo de ids (title/desc). Por defecto se deriva del texto del esquema, así que NO es único
   * si el mismo esquema aparece dos veces en la página: en ese caso pasa un id propio.
   */
  id?: string;
}

export interface ResultadoRender {
  /** SVG del circuito de mando ('' si hay errores). */
  svg: string;
  /** Título usado (opts.titulo → `titulo:` del esquema → opts.tituloPorDefecto → «Esquema de mando»). */
  titulo: string;
  /** SVG del circuito de potencia (si el esquema tiene «potencia:»). */
  svgPotencia?: string;
  /** Descripción accesible en un párrafo. */
  descripcion: string;
  /** La misma descripción, una frase por vía (para listas). */
  lineasDescripcion: string[];
  netlist: Netlist;
  puntosPrueba: PuntoPrueba[];
  /** Errores del DSL con línea y columna (si hay alguno, no hay dibujo). */
  errores: DslError[];
  /** Avisos (no impiden dibujar): dispositivos sin usar, rótulos encimados, estado incoherente… */
  avisos: DslError[];
  programa?: Programa;
}

const NETLIST_VACIA: Netlist = { rails: { live: 'L1', neutral: 'N' }, nodes: [], conductors: [], loads: [], devices: {}, interlocks: [] };

/** Identificador estable derivado del texto («esq-1a2b3c4d»). */
export function idEsquema(src: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < src.length; i++) {
    h ^= src.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `esq-${h.toString(16).padStart(8, '0')}`;
}

/** Normaliza un id para usarlo en atributos id (solo [a-z0-9-]). */
function idSeguro(id: string): string {
  const x = id
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return /^[a-z]/.test(x) ? x : `esq-${x || 'x'}`;
}

/** Valida, compila, dispone y dibuja un esquema. No lanza: los errores van en `errores`. */
export function renderEsquema(src: string, opts: OpcionesRender = {}): ResultadoRender {
  const pr = parseEsquemaDetallado(src);
  const porDefecto = opts.tituloPorDefecto || 'Esquema de mando';
  if (!pr.programa || pr.errores.length) {
    const titulo = opts.titulo || porDefecto;
    return { svg: '', titulo, descripcion: '', lineasDescripcion: [], netlist: NETLIST_VACIA, puntosPrueba: [], errores: pr.errores, avisos: pr.avisos };
  }
  const programa = pr.programa;
  const comp = compilarDetallado(programa);
  const id = idSeguro(opts.id ?? idEsquema(src));
  const titulo = opts.titulo || programa.titulo || porDefecto;
  const desc = describirEsquema(programa);
  const plano = disponerMando(comp, { lineaVia: (n) => pr.origen.vias[n - 1]?.linea ?? 1 });
  const avisos: DslError[] = [...pr.avisos, ...plano.avisos];
  let estado: ReturnType<typeof calcularEstado> | undefined;
  if (opts.estado) {
    estado = calcularEstado(comp.netlist, opts.estado, plano.puntos);
    avisos.push(...estado.avisos.map((m) => ({ linea: 1, columna: 1, mensaje: m })));
  }
  const svg = svgTexto(plano, { id, titulo, descripcion: desc.texto, ...(estado ? { estado } : {}) });
  const res: ResultadoRender = {
    svg,
    titulo,
    descripcion: desc.texto,
    lineasDescripcion: desc.lineas,
    netlist: comp.netlist,
    puntosPrueba: plano.puntos,
    errores: [],
    avisos,
    programa,
  };
  const pot = disponerPotencia(programa);
  if (pot) {
    const lineaPot = desc.lineas.find((l) => l.startsWith('Circuito de potencia')) ?? 'Circuito de potencia.';
    const estP = opts.estado ? estadoPotencia(programa, opts.estado) : undefined;
    res.svgPotencia = svgTexto(pot, {
      id: `${id}-pot`,
      titulo: `${titulo}: circuito de potencia`,
      descripcion: lineaPot,
      clase: 'iec-potencia',
      ...(estP ? { estado: estP } : {}),
    });
  }
  return res;
}

/** Igual que renderEsquema, pero lanza ErrorEsquema si el DSL no es válido. */
export function renderEsquemaOLanzar(src: string, opts: OpcionesRender = {}): ResultadoRender {
  const r = renderEsquema(src, opts);
  if (r.errores.length) throw new ErrorEsquema(r.errores);
  return r;
}

const ESC: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c] ?? c);

/** Como OpcionesRender: el título sale de `titulo`, del `titulo:` del esquema o de `tituloPorDefecto`. */
export type OpcionesFigura = OpcionesRender;

export interface ResultadoFigura {
  /** <figure class="esquema"> (vacío si hay errores). */
  html: string;
  id: string;
  /** Título usado en el pie, el <title> y las regiones (ver ResultadoRender.titulo). */
  titulo: string;
  errores: DslError[];
  avisos: DslError[];
  render: ResultadoRender;
}

/**
 * Figura completa: <figure class="esquema" id> con un contenedor desplazable por cada SVG
 * (<section tabindex="0" aria-label="…">: región con nombre, enfocable con el teclado para desplazarla;
 * se usa <section> y no role="region" porque así lo exige .htmlvalidate.json), <figcaption> con el
 * título y <details> «Descripción del esquema».
 */
export function figuraEsquema(src: string, opts: OpcionesFigura = {}): ResultadoFigura {
  const id = idSeguro(opts.id ?? idEsquema(src + JSON.stringify(opts.estado ?? null)));
  const render = renderEsquema(src, { ...opts, id });
  const titulo = render.titulo;
  if (render.errores.length) return { html: '', id, titulo, errores: render.errores, avisos: render.avisos, render };
  const t = esc(titulo);
  const lienzo = (svg: string, etiqueta: string, extra = '') =>
    `<section class="esquema-lienzo${extra}" tabindex="0" aria-label="${esc(etiqueta)}" data-pagefind-ignore>${svg}</section>`;
  const partes = [
    `<figure class="esquema" id="${id}" data-esquema="${id}">`,
    lienzo(render.svg, `Esquema: ${titulo}`),
    render.svgPotencia ? lienzo(render.svgPotencia, `Circuito de potencia: ${titulo}`, ' esquema-potencia') : '',
    `<figcaption class="esquema-pie"><span class="esquema-titulo">${t}</span>`,
    `<details class="esquema-descripcion"><summary>Descripción del esquema</summary><ul>${render.lineasDescripcion.map((l) => `<li>${esc(l)}</li>`).join('')}</ul></details>`,
    '</figcaption></figure>',
  ];
  return { html: partes.join(''), id, titulo, errores: [], avisos: render.avisos, render };
}

/** «línea 3, columna 7: …; línea 5, columna 1: …» */
export function textoErrores(es: readonly DslError[]): string {
  return es.map(formatear).join('; ');
}
