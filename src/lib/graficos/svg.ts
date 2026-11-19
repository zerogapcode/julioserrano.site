/**
 * Utilidades SVG puras (sin DOM) para los gráficos paramétricos.
 * Reglas (contratos §7): colores solo con variables CSS, textos ≥ 12 unidades en JetBrains Mono,
 * role="img" + <title> + <desc>, sin <script>, <foreignObject> ni imágenes.
 */

export type Punto = readonly [number, number];
export type ValorAtributo = string | number | boolean | null | undefined;
export type Atributos = Readonly<Record<string, ValorAtributo>>;

/** Colores permitidos (nombres de variables CSS del sitio, sin `--`). */
export const COLORES = ['fg', 'fg-2', 'muted', 'accent', 'info', 'ok', 'fault', 'line-2', 'off'] as const;
export type Color = (typeof COLORES)[number];

export const FUENTE = 'JetBrains Mono, monospace';
export const TAM_TEXTO = 13;
export const TAM_MIN = 12;

export function escapar(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Coordenada redondeada a 2 decimales, sin «-0». */
export function n(x: number): string {
  if (!Number.isFinite(x)) throw new RangeError(`Coordenada no finita: ${x}`);
  const r = Math.round(x * 100) / 100;
  return Object.is(r, -0) || r === 0 ? '0' : String(r);
}

export function el(tag: string, atributos: Atributos, ...hijos: string[]): string {
  let a = '';
  for (const [k, v] of Object.entries(atributos)) {
    if (v === undefined || v === null || v === false) continue;
    if (v === true) a += ` ${k}`;
    else a += ` ${k}="${escapar(typeof v === 'number' ? n(v) : v)}"`;
  }
  return hijos.length > 0 ? `<${tag}${a}>${hijos.join('')}</${tag}>` : `<${tag}${a}/>`;
}

/** `var(--accent)` a partir de un nombre de color permitido. */
export function c(color: Color): string {
  return `var(--${color})`;
}

/** Acepta 'accent', '--accent' o 'var(--accent)'; lanza si no es un color permitido. */
export function normalizarColor(valor: string): Color {
  const m = /^(?:var\(\s*)?(?:--)?([a-z0-9-]+)\s*\)?$/.exec(valor.trim());
  const nombre = m?.[1];
  if (nombre && (COLORES as readonly string[]).includes(nombre)) return nombre as Color;
  throw new Error(`Color no permitido: «${valor}». Usa uno de: ${COLORES.join(', ')}.`);
}

export function texto(x: number, y: number, contenido: string, atributos: Atributos = {}): string {
  return el('text', { x, y, fill: c('fg'), ...atributos }, escapar(contenido));
}

export function linea(a: Punto, b: Punto, atributos: Atributos = {}): string {
  return el('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], ...atributos });
}

/** Trayectoria abierta "M x y L x y …". */
export function ruta(puntos: readonly Punto[], cerrar = false): string {
  if (puntos.length === 0) return '';
  const partes = puntos.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${n(x)} ${n(y)}`);
  return partes.join(' ') + (cerrar ? ' Z' : '');
}

export function puntosAttr(puntos: readonly Punto[]): string {
  return puntos.map(([x, y]) => `${n(x)},${n(y)}`).join(' ');
}

/**
 * Punta de flecha que termina en (x2, y2). Devuelve la base (donde debe acabar el trazo)
 * y el triángulo [punta, izquierda, derecha].
 */
export function flecha(
  x1: number, y1: number, x2: number, y2: number, largo = 11, mitad = 4.5,
): { base: Punto; triangulo: [Punto, Punto, Punto] } {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const L = Math.hypot(dx, dy);
  if (L === 0) return { base: [x2, y2], triangulo: [[x2, y2], [x2, y2], [x2, y2]] };
  const l = Math.min(largo, L * 0.6);
  const ux = dx / L;
  const uy = dy / L;
  const bx = x2 - ux * l;
  const by = y2 - uy * l;
  return {
    base: [bx, by],
    triangulo: [[x2, y2], [bx - uy * mitad, by + ux * mitad], [bx + uy * mitad, by - ux * mitad]],
  };
}

/** Línea con punta de flecha en el extremo b (y opcionalmente en a). */
export function lineaConFlecha(
  a: Punto, b: Punto, color: Color, opciones: { ancho?: number; ambas?: boolean; largo?: number; mitad?: number } = {},
): string {
  const ancho = opciones.ancho ?? 2;
  const fb = flecha(a[0], a[1], b[0], b[1], opciones.largo, opciones.mitad);
  let inicio: Punto = a;
  let extra = '';
  if (opciones.ambas) {
    const fa = flecha(b[0], b[1], a[0], a[1], opciones.largo, opciones.mitad);
    inicio = fa.base;
    extra = el('polygon', { points: puntosAttr(fa.triangulo), fill: c(color) });
  }
  return (
    linea(inicio, fb.base, { stroke: c(color), 'stroke-width': ancho }) +
    el('polygon', { points: puntosAttr(fb.triangulo), fill: c(color) }) +
    extra
  );
}

/** Ángulo matemático (grados, antihorario) → punto en coordenadas SVG (y hacia abajo). */
export function polarSvg(cx: number, cy: number, r: number, gradosMat: number): Punto {
  const a = (gradosMat * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy - r * Math.sin(a)];
}

/** Diferencia angular b − a normalizada a (−180, 180]. */
export function diferenciaAngular(a: number, b: number): number {
  let d = (b - a) % 360;
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return d;
}

/** Normaliza un ángulo a [0, 360). */
export function angulo360(a: number): number {
  const r = a % 360;
  return r < 0 ? r + 360 : r;
}

/**
 * Arco (atributo d) de radio r centrado en (cx, cy) desde el ángulo matemático `desde`
 * recorriendo `barrido` grados (positivo = antihorario en pantalla).
 */
export function arco(cx: number, cy: number, r: number, desde: number, barrido: number): string {
  const [x1, y1] = polarSvg(cx, cy, r, desde);
  const [x2, y2] = polarSvg(cx, cy, r, desde + barrido);
  const grande = Math.abs(barrido) > 180 ? 1 : 0;
  const sentido = barrido > 0 ? 0 : 1; // en SVG, sweep=1 es horario en pantalla
  return `M${n(x1)} ${n(y1)} A${n(r)} ${n(r)} 0 ${grande} ${sentido} ${n(x2)} ${n(y2)}`;
}

/** Anclaje de texto según la dirección (ángulo matemático) hacia la que se aparta un rótulo. */
export function anclaje(gradosMat: number): { 'text-anchor': 'start' | 'middle' | 'end'; dy: number } {
  const a = (gradosMat * Math.PI) / 180;
  const cx = Math.cos(a);
  const sy = Math.sin(a);
  const ancla = cx > 0.35 ? 'start' : cx < -0.35 ? 'end' : 'middle';
  const dy = sy > 0.35 ? 0 : sy < -0.35 ? 10 : 4.5;
  return { 'text-anchor': ancla, dy };
}

/** Ancho aproximado de un texto en JetBrains Mono (0,6 em por carácter). */
export function anchoTexto(s: string, tam = TAM_TEXTO): number {
  return [...s].length * tam * 0.6;
}

/* ------------------------------------------------------------------ colocación de rótulos */

/** Caja alineada con los ejes: [x1, y1, x2, y2] (coordenadas SVG). */
export type Caja = [number, number, number, number];

/** Puntos equiespaciados (cada `paso` unidades como máximo) del segmento a→b, extremos incluidos. */
export function muestrear(a: Punto, b: Punto, paso = 3): Punto[] {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const m = Math.max(1, Math.ceil(L / paso));
  return Array.from({ length: m + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / m, a[1] + ((b[1] - a[1]) * i) / m] as Punto);
}

/** Puntos de un arco (mismos parámetros que `arco`), cada `paso` unidades como máximo. */
export function muestrearArco(cx: number, cy: number, r: number, desde: number, barrido: number, paso = 3): Punto[] {
  const largo = (Math.abs(barrido) * Math.PI * r) / 180;
  const m = Math.max(2, Math.ceil(largo / paso));
  return Array.from({ length: m + 1 }, (_, i) => polarSvg(cx, cy, r, desde + (barrido * i) / m));
}

/**
 * Caja de w × h junto a una recta: su punto más cercano a la recta queda a `separacion` del
 * punto `p`, del lado que indica `normal` (no hace falta que sea unitaria).
 */
export function cajaJunto(p: Punto, normal: Punto, separacion: number, w: number, h: number): Caja {
  const L = Math.hypot(normal[0], normal[1]) || 1;
  const nx = normal[0] / L;
  const ny = normal[1] / L;
  const ext = (Math.abs(nx) * w) / 2 + (Math.abs(ny) * h) / 2;
  const cx = p[0] + nx * (separacion + ext);
  const cy = p[1] + ny * (separacion + ext);
  return [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2];
}

/** ¿Se tocan dos cajas (con `margen` de separación mínima)? */
export function solapan(a: Caja, b: Caja, margen = 0): boolean {
  return !(a[2] + margen <= b[0] || b[2] + margen <= a[0] || a[3] + margen <= b[1] || b[3] + margen <= a[1]);
}

/** ¿Está el punto dentro de la caja ampliada `holgura` por cada lado? */
export function puntoEnCaja(p: Punto, k: Caja, holgura = 0): boolean {
  return p[0] >= k[0] - holgura && p[0] <= k[2] + holgura && p[1] >= k[1] - holgura && p[1] <= k[3] + holgura;
}

/** ¿Cabe la caja `k` dentro de los límites `lim`? */
export function cajaDentro(k: Caja, lim: Caja): boolean {
  return k[0] >= lim[0] && k[1] >= lim[1] && k[2] <= lim[2] && k[3] <= lim[3];
}

/** Desplaza la caja lo mínimo para que quede dentro de `lim` (si es más grande, la alinea arriba a la izquierda). */
export function ajustarCaja(k: Caja, lim: Caja): Caja {
  const dx = k[0] < lim[0] ? lim[0] - k[0] : k[2] > lim[2] ? lim[2] - k[2] : 0;
  const dy = k[1] < lim[1] ? lim[1] - k[1] : k[3] > lim[3] ? lim[3] - k[3] : 0;
  return [k[0] + dx, k[1] + dy, k[2] + dx, k[3] + dy];
}

export interface Raiz {
  ancho: number;
  alto: number;
  id: string;
  titulo: string;
  descripcion: string;
  clase?: string;
}

/** Elemento <svg> raíz accesible: role="img", <title> y <desc> enlazados por id. */
export function svgRaiz(r: Raiz, contenido: string): string {
  return el(
    'svg',
    {
      xmlns: 'http://www.w3.org/2000/svg',
      viewBox: `0 0 ${n(r.ancho)} ${n(r.alto)}`,
      role: 'img',
      'aria-labelledby': `${r.id}-t`,
      'aria-describedby': `${r.id}-d`,
      class: r.clase ?? 'grafico-svg',
      'font-family': FUENTE,
      'font-size': TAM_TEXTO,
      fill: 'none',
    },
    el('title', { id: `${r.id}-t` }, escapar(r.titulo)),
    el('desc', { id: `${r.id}-d` }, escapar(r.descripcion)),
    contenido,
  );
}

/** Id único por página: usa un contador guardado en `contenedor` (p. ej., Astro.locals). */
let contadorGlobal = 0;
export function siguienteId(tipo: string, contenedor?: object): string {
  const slug = tipo.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  if (contenedor && typeof contenedor === 'object') {
    const caja = contenedor as Record<string, unknown>;
    const previo = caja['__graficosN'];
    const k = (typeof previo === 'number' ? previo : 0) + 1;
    try {
      caja['__graficosN'] = k;
      return `graf-${slug}-${k}`;
    } catch {
      /* contenedor congelado: usa el contador del módulo */
    }
  }
  contadorGlobal += 1;
  return `graf-${slug}-g${contadorGlobal}`;
}

/**
 * Revisa un SVG generado contra las reglas de figuras del sitio. Devuelve la lista de
 * incumplimientos (vacía si todo está bien). Útil en pruebas y scripts de QA.
 */
export function revisarSvg(svg: string): string[] {
  const errores: string[] = [];
  if (!/^<svg[^>]*\srole="img"/.test(svg)) errores.push('falta role="img" en <svg>');
  if (!/<title id="[^"]+">[^<]+<\/title>/.test(svg)) errores.push('falta <title> con id y texto');
  if (!/<desc id="[^"]+">[^<]+<\/desc>/.test(svg)) errores.push('falta <desc> con id y texto');
  if (/<(script|foreignObject|image)\b/i.test(svg)) errores.push('contiene <script>, <foreignObject> o <image>');
  const vb = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
  if (!vb) errores.push('falta viewBox');
  else if (Number(vb[1]) < 440 || Number(vb[1]) > 480) errores.push(`ancho de viewBox fuera de 440–480: ${vb[1]}`);
  const permitidos = new Set(['none', 'currentColor', ...COLORES.map((k) => `var(--${k})`)]);
  for (const m of svg.matchAll(/\s(fill|stroke|color|stop-color)="([^"]*)"/g)) {
    if (!permitidos.has(m[2] ?? '')) errores.push(`color no permitido en ${m[1]}: ${m[2]}`);
  }
  if (/style="/.test(svg)) errores.push('usa atributo style (no permitido)');
  for (const m of svg.matchAll(/font-size="([\d.]+)"/g)) {
    if (Number(m[1]) < TAM_MIN) errores.push(`texto menor que ${TAM_MIN}: ${m[1]}`);
  }
  if (!svg.includes(`font-family="${FUENTE}"`)) errores.push('falta font-family JetBrains Mono');
  return errores;
}
