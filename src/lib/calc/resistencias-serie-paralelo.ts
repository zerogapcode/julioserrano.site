/**
 * C02 · Resistencias en serie, paralelo y mixtas (lógica pura, ejecutable en Node y en el navegador).
 *
 * El circuito es un árbol: cada grupo une sus elementos en serie o en paralelo, y un elemento es una
 * resistencia o otro grupo. Con la tensión aplicada (opcional) se reparte de afuera hacia adentro:
 * en serie, la misma corriente y V_k = I·R_k; en paralelo, la misma tensión e I_k = V/R_k.
 *
 * Convención de símbolos en los textos: «R_1», «V_A», «I_eq»… (lo que sigue al «_» es subíndice;
 * la interfaz lo convierte en <sub>). Resistencias R_1…R_n en orden de lectura; grupos A, B, C… en
 * orden de lectura (sin contar el circuito completo, que es «eq» para R y sin subíndice para V, I, P).
 *
 *   calcular(circuito, tension?)      → Resultado (R_eq, reparto, pasos «Cómo se calculó», errores, avisos)
 *   resistenciaEquivalente(nodo)      → número (Ω)
 *   leerValor('4,7k') → 4700          (coma o punto; prefijos k, M, m, µ; notación 4k7 y 2R2)
 *   parsearExpresion('4 + (6 // 12)') → { circuito, errores }   (+ serie; // | ∥ paralelo; paréntesis)
 *   aTexto(nodo)                      → '4 + (6 // 12)'   (expresión editable, se vuelve a leer igual)
 *   formatear(0.01846, 'A')           → '18,46 mA'        (coma decimal, prefijo SI, 4 cifras)
 */
import { leerNumero } from '../markdown/numeros.ts';

export type Conexion = 'serie' | 'paralelo';

export interface Resistencia {
  tipo: 'r';
  /** Valor en ohmios (≥ 0). NaN = sin valor válido. */
  valor: number;
}
export interface Grupo {
  tipo: Conexion;
  hijos: Nodo[];
}
export type Nodo = Resistencia | Grupo;

/** Límites de la interfaz (y del lector de expresiones). */
export const MAX_RESISTENCIAS = 40;
/** Niveles de grupos dentro del circuito completo. */
export const MAX_NIVELES = 4;
/** Cifras significativas de los resultados. */
export const CIFRAS = 4;

const NBSP = '\u00A0';
/** En pantalla, paralelo = «//» (como en la expresión; «∥» no está en las fuentes del sitio). */
const PARALELO = '//';

/* ------------------------------------------------------------------ formato */

const ESCALAS: readonly (readonly [number, string])[] = [
  [1e9, 'G'],
  [1e6, 'M'],
  [1e3, 'k'],
  [1, ''],
  [1e-3, 'm'],
  [1e-6, '\u00B5'],
  [1e-9, 'n'],
];

/** Número con coma decimal y `cifras` significativas, sin ceros sobrantes: 3.63636 → «3,636». */
export function formatearNumero(x: number, cifras = CIFRAS): string {
  if (!Number.isFinite(x)) return '—';
  if (x === 0) return '0';
  const n = Number(x.toPrecision(cifras));
  let s = String(Math.abs(n));
  if (/e/i.test(s)) s = Math.abs(n).toFixed(Math.min(20, Math.max(0, cifras - 1 - Math.floor(Math.log10(Math.abs(n)))))).replace(/\.?0+$/, '');
  return (n < 0 ? '−' : '') + s.replace('.', ',');
}

/** Valor con prefijo SI y unidad: formatear(4700, 'Ω') → «4,7 kΩ» (espacio no separable). */
export function formatear(x: number, unidad: string, cifras = CIFRAS): string {
  if (!Number.isFinite(x)) return '—';
  if (x === 0) return `0${NBSP}${unidad}`;
  const abs = Math.abs(Number(x.toPrecision(cifras)));
  const esc = ESCALAS.find(([f]) => abs >= f) ?? ESCALAS[ESCALAS.length - 1]!;
  const m = Number((abs / esc[0]).toPrecision(cifras));
  return `${x < 0 ? '−' : ''}${formatearNumero(m, cifras)}${NBSP}${esc[1]}${unidad}`;
}

/* ------------------------------------------------------------------ lectura de valores */

const MULTIPLICADOR: Readonly<Record<string, number>> = {
  G: 1e9, M: 1e6, k: 1e3, K: 1e3, R: 1, r: 1, m: 1e-3, '\u03BC': 1e-6, u: 1e-6,
};
// Tras NFKC, «Ω» (U+2126) pasa a U+03A9 y «µ» (U+00B5) a U+03BC.
const OHM_RE = '(?:\u03A9|[oO]hm(?:io)?s?)';
const VALOR_RE = {
  'Ω': new RegExp(`^([\\d.,]+)([GMkKRrmu\u03BC]?)(\\d*)${OHM_RE}?$`),
  V: new RegExp(`^([\\d.,]+)([kKmu\u03BC]?)(\\d*)(?:[vV]|[vV]oltios?)?$`),
} as const;

/**
 * Lee un valor escrito por una persona. Resistencia (Ω): «220», «4,7k», «4.7 kΩ», «4k7», «2R2», «R47»,
 * «1 M», «10 ohm». Tensión (V): «24», «120 V», «13,8 kV», «500 mV». Devuelve null si no es un número ≥ 0.
 * Un solo separador es decimal («1.000» = 1); con los dos, el último es el decimal («1.000,5»).
 */
export function leerValor(texto: string, unidad: 'Ω' | 'V' = 'Ω'): number | null {
  const s = String(texto ?? '')
    .normalize('NFKC')
    .replace(/[\s\u00A0\u202F\u2009]+/g, '');
  if (!s) return null;
  if (unidad === 'Ω') {
    const r = new RegExp(`^[Rr](\\d+)${OHM_RE}?$`).exec(s); // R47 = 0,47 Ω
    if (r) return Number(`0.${r[1]}`);
  }
  const m = VALOR_RE[unidad].exec(s);
  if (!m) return null;
  const [, num = '', pre = '', cola = ''] = m;
  let base: number | null;
  if (cola) {
    // Notación 4k7 / 2R2: el prefijo hace de coma; la parte entera no puede llevar separador.
    if (!pre || !/^\d+$/.test(num)) return null;
    base = Number(`${num}.${cola}`);
  } else {
    base = leerNumero(num);
  }
  if (base === null || !Number.isFinite(base) || base < 0) return null;
  const v = base * (pre ? (MULTIPLICADOR[pre] ?? 1) : 1);
  return Number.isFinite(v) ? Number(v.toPrecision(15)) : null;
}

/* ------------------------------------------------------------------ cálculo */

/** Resistencia equivalente de un nodo, en Ω. Un paralelo con una rama de 0 Ω vale 0 Ω. */
export function resistenciaEquivalente(n: Nodo): number {
  if (n.tipo === 'r') return n.valor;
  const rs = n.hijos.map(resistenciaEquivalente);
  if (!rs.length) return NaN;
  if (n.tipo === 'serie') return rs.reduce((a, b) => a + b, 0);
  if (rs.some((r) => r === 0)) return 0;
  return 1 / rs.reduce((a, r) => a + 1 / r, 0);
}

function letras(k: number): string {
  const A = 65;
  return k < 26 ? String.fromCharCode(A + k) : String.fromCharCode(A + Math.floor(k / 26) - 1) + String.fromCharCode(A + (k % 26));
}

/**
 * Etiquetas de cada nodo en orden de lectura: resistencias «1», «2»…; grupos «A», «B»…; la raíz «eq».
 * Las claves son los mismos objetos del árbol (la interfaz las usa para ubicar sus campos).
 */
export function etiquetar(raiz: Nodo): Map<Nodo, string> {
  const m = new Map<Nodo, string>();
  let nr = 0;
  let ng = 0;
  const ir = (n: Nodo, esRaiz: boolean) => {
    if (n.tipo === 'r') {
      m.set(n, String(++nr));
      return;
    }
    m.set(n, esRaiz ? 'eq' : letras(ng++));
    for (const h of n.hijos) ir(h, false);
  };
  ir(raiz, true);
  return m;
}

export interface Elemento {
  /** «1», «2»… (resistencia), «A», «B»… (grupo) o «eq» (circuito completo). */
  etiqueta: string;
  tipo: 'r' | Conexion;
  /** Símbolo de la resistencia: «R_1», «R_A», «R_eq». */
  simbolo: string;
  /** Resistencia o resistencia equivalente (Ω). */
  r: number;
  /** Solo con tensión aplicada. */
  v?: number;
  i?: number;
  p?: number;
  /** 0 = circuito completo. */
  nivel: number;
  /** Etiquetas de los elementos de un grupo. */
  hijos: string[];
}

export interface PasoCalculo {
  titulo: string;
  lineas: string[];
}

export interface ErrorCalculo {
  mensaje: string;
  /** Etiqueta del elemento afectado (ubica el campo) o «tension». */
  etiqueta?: string;
}

export interface Resultado {
  ok: boolean;
  errores: ErrorCalculo[];
  avisos: string[];
  /** Topología con símbolos: «R_1 + (R_2 // R_3)». */
  expresion: string;
  req?: number;
  tension?: number;
  corriente?: number;
  potencia?: number;
  /** Todos los elementos en orden de lectura; el primero es el circuito completo. */
  elementos: Elemento[];
  resistencias: Elemento[];
  grupos: Elemento[];
  pasos: PasoCalculo[];
}

interface Interno {
  nodo: Nodo;
  e: Elemento;
  hijos: Interno[];
}

const simR = (et: string) => `R_${et}`;
const simV = (et: string) => (et === 'eq' ? 'V' : `V_${et}`);
const simI = (et: string) => (et === 'eq' ? 'I' : `I_${et}`);
const simP = (et: string) => (et === 'eq' ? 'P' : `P_${et}`);
const ohm = (x: number) => formatear(x, 'Ω');
const volt = (x: number) => formatear(x, 'V');
const amp = (x: number) => formatear(x, 'A');
const vat = (x: number) => formatear(x, 'W');
const sie = (x: number) => formatear(x, 'S');
const nombreGrupo = (x: Interno) => (x.e.etiqueta === 'eq' ? 'el circuito completo' : `el grupo ${x.e.etiqueta}`);
const NOMBRE_CONEXION: Record<Conexion, string> = { serie: 'serie', paralelo: 'paralelo' };

function expresionDe(x: Interno, raiz = true): string {
  if (x.nodo.tipo === 'r') return x.e.simbolo;
  const sep = x.nodo.tipo === 'serie' ? ' + ' : ` ${PARALELO} `;
  const s = x.hijos.map((h) => expresionDe(h, false)).join(sep);
  return raiz || x.hijos.length < 2 ? s : `(${s})`;
}

/**
 * Calcula R_eq y, si `tension` es un número, la corriente total y la tensión, corriente y potencia de
 * cada elemento. Con errores (valores no válidos, grupos vacíos, cortocircuito con tensión) devuelve
 * ok: false y los mensajes; R_eq se informa siempre que se pueda calcular.
 */
export function calcular(entrada: Nodo, tension?: number | null): Resultado {
  const circuito: Grupo = entrada.tipo === 'r' ? { tipo: 'serie', hijos: [entrada] } : entrada;
  const etq = etiquetar(circuito);
  const errores: ErrorCalculo[] = [];
  const avisos: string[] = [];
  const elementos: Elemento[] = [];

  const armar = (n: Nodo, nivel: number): Interno => {
    const et = etq.get(n)!;
    const e: Elemento = { etiqueta: et, tipo: n.tipo, simbolo: simR(et), r: NaN, nivel, hijos: [] };
    elementos.push(e);
    if (n.tipo === 'r') {
      if (!Number.isFinite(n.valor) || n.valor < 0)
        errores.push({ etiqueta: et, mensaje: `${simR(et)}: escribe un valor válido, por ejemplo 220 o 4,7k.` });
      e.r = n.valor;
      return { nodo: n, e, hijos: [] };
    }
    const hijos = n.hijos.map((h) => armar(h, nivel + 1));
    e.hijos = hijos.map((h) => h.e.etiqueta);
    if (!hijos.length)
      errores.push({
        etiqueta: et,
        mensaje: et === 'eq' ? 'Añade al menos una resistencia al circuito.' : `El grupo ${et} está vacío: añádele resistencias o quítalo.`,
      });
    const rs = hijos.map((h) => h.e.r);
    if (hijos.length && rs.every(Number.isFinite)) {
      if (n.tipo === 'serie') e.r = rs.reduce((a, b) => a + b, 0);
      else e.r = rs.some((r) => r === 0) ? 0 : 1 / rs.reduce((a, r) => a + 1 / r, 0);
    }
    return { nodo: n, e, hijos };
  };
  const raiz = armar(circuito, 0);
  const resistencias = elementos.filter((e) => e.tipo === 'r');
  const grupos = elementos.filter((e) => e.tipo !== 'r' && e.etiqueta !== 'eq');
  if (resistencias.length > MAX_RESISTENCIAS) errores.push({ mensaje: `El circuito admite hasta ${MAX_RESISTENCIAS} resistencias.` });
  if (!resistencias.length && !errores.length) errores.push({ etiqueta: 'eq', mensaje: 'Añade al menos una resistencia al circuito.' });

  const conV = tension !== undefined && tension !== null;
  if (conV && (!Number.isFinite(tension) || tension < 0))
    errores.push({ etiqueta: 'tension', mensaje: 'Tensión: escribe un número mayor o igual que 0, por ejemplo 24 o 13,8k; o déjala vacía.' });

  const expresion = expresionDe(raiz);
  const req = raiz.e.r;
  const base: Resultado = { ok: false, errores, avisos, expresion, elementos, resistencias, grupos, pasos: [] };
  if (Number.isFinite(req)) base.req = req;
  if (errores.length) return base;

  // Avisos didácticos.
  const recorrer = (x: Interno) => {
    if (x.nodo.tipo === 'r') return;
    if (x.hijos.length === 1 && x.e.etiqueta !== 'eq')
      avisos.push(`El grupo ${x.e.etiqueta} tiene un solo elemento: equivale a ese elemento, sea serie o paralelo.`);
    if (x.nodo.tipo === 'paralelo') {
      const ceros = x.hijos.filter((h) => h.e.r === 0);
      if (ceros.length && x.hijos.length > 1)
        avisos.push(
          `En ${nombreGrupo(x)}, ${ceros.map((h) => h.e.simbolo).join(' y ')} vale ${ohm(0)}: pone en cortocircuito las demás ramas, que quedan sin corriente.` +
            (ceros.length > 1 ? ' Con varias ramas de 0 Ω, el modelo ideal reparte la corriente por igual entre ellas.' : ''),
        );
    }
    x.hijos.forEach(recorrer);
  };
  recorrer(raiz);

  const pasos: PasoCalculo[] = [];
  base.pasos = pasos;

  // 1. Datos.
  const datos = [`Circuito: ${expresion}`, resistencias.map((e) => `${e.simbolo} = ${ohm(e.r)}`).join(' · ')];
  datos.push(conV ? `Tensión aplicada: V = ${volt(tension)}` : 'Sin tensión aplicada: solo se calcula la resistencia equivalente.');
  pasos.push({ titulo: 'Datos', lineas: datos });

  // 2. Reducción, de los grupos internos hacia afuera.
  let primerParalelo = true;
  const reducir = (x: Interno) => {
    if (x.nodo.tipo === 'r') return;
    x.hijos.forEach(reducir);
    const R = x.e.simbolo;
    const nombres = x.hijos.map((h) => h.e.simbolo);
    const valores = x.hijos.map((h) => ohm(h.e.r));
    const titulo =
      x.e.etiqueta === 'eq'
        ? `Resistencia equivalente del circuito completo (${NOMBRE_CONEXION[x.nodo.tipo]})`
        : `Grupo ${x.e.etiqueta} (${NOMBRE_CONEXION[x.nodo.tipo]})`;
    const lineas: string[] = [];
    if (x.hijos.length === 1) {
      lineas.push(`${R} = ${nombres[0]} = ${ohm(x.e.r)} (un solo elemento)`);
    } else if (x.nodo.tipo === 'serie') {
      lineas.push(`${R} = ${nombres.join(' + ')} = ${valores.join(' + ')} = ${ohm(x.e.r)}`);
    } else {
      const ceros = x.hijos.filter((h) => h.e.r === 0);
      if (ceros.length) {
        lineas.push(`${ceros.map((h) => h.e.simbolo).join(', ')} = ${ohm(0)}: esa rama pone el grupo en cortocircuito, así que ${R} = ${ohm(0)}.`);
      } else {
        const gs = x.hijos.map((h) => 1 / h.e.r);
        const g = gs.reduce((a, b) => a + b, 0);
        lineas.push(
          `1/${R} = ${nombres.map((s) => `1/${s}`).join(' + ')} = ${gs.map(sie).join(' + ')} = ${sie(g)}` +
            (primerParalelo ? ' (siemens: 1 S = 1/Ω)' : ''),
        );
        lineas.push(`${R} = 1 / ${sie(g)} = ${ohm(x.e.r)}`);
        primerParalelo = false;
        const r0 = x.hijos[0]!.e.r;
        if (x.hijos.length === 2) {
          const [a, b] = x.hijos as [Interno, Interno];
          lineas.push(
            `Con dos ramas también sirve el producto entre la suma: ${R} = (${a.e.simbolo} · ${b.e.simbolo}) / (${a.e.simbolo} + ${b.e.simbolo}) = (${ohm(a.e.r)} · ${ohm(b.e.r)}) / (${ohm(a.e.r)} + ${ohm(b.e.r)}) = ${ohm(x.e.r)}`,
          );
        }
        if (x.hijos.length >= 2 && x.hijos.every((h) => h.e.r === r0))
          lineas.push(`Las ${x.hijos.length} ramas son iguales: ${R} = R / n = ${ohm(r0)} / ${x.hijos.length} = ${ohm(x.e.r)}`);
      }
    }
    pasos.push({ titulo, lineas });
  };
  reducir(raiz);

  if (!conV) {
    base.ok = true;
    return base;
  }

  // 3. Corriente total.
  const V = tension;
  if (req === 0 && V > 0) {
    errores.push({
      etiqueta: 'eq',
      mensaje: `La resistencia equivalente es ${ohm(0)}: con ${volt(V)} aplicados, la corriente sería infinita (cortocircuito).`,
    });
    return base;
  }
  const I = req === 0 ? 0 : V / req;
  base.tension = V;
  base.corriente = I;
  base.potencia = V * I;
  raiz.e.v = V;
  raiz.e.i = I;
  pasos.push({
    titulo: 'Corriente total (ley de Ohm)',
    lineas: [req === 0 ? `I = ${amp(0)} (no hay tensión aplicada)` : `I = V / R_eq = ${volt(V)} / ${ohm(req)} = ${amp(I)}`],
  });

  // 4. Reparto, de afuera hacia adentro.
  const repartir = (x: Interno) => {
    if (x.nodo.tipo === 'r') return;
    const et = x.e.etiqueta;
    const vx = x.e.v!;
    const ix = x.e.i!;
    const lineas: string[] = [];
    if (x.nodo.tipo === 'serie') {
      for (const h of x.hijos) {
        h.e.i = ix;
        h.e.v = ix * h.e.r;
        lineas.push(`${simV(h.e.etiqueta)} = ${simI(et)} · ${h.e.simbolo} = ${amp(ix)} · ${ohm(h.e.r)} = ${volt(h.e.v)}`);
      }
      if (x.hijos.length > 1)
        lineas.push(
          `Comprobación: ${x.hijos.map((h) => simV(h.e.etiqueta)).join(' + ')} = ${x.hijos.map((h) => volt(h.e.v!)).join(' + ')} = ${volt(sumar(x.hijos.map((h) => h.e.v!)))} = ${simV(et)} ✓ (segunda ley de Kirchhoff)`,
        );
      pasos.push({ titulo: `Reparto en ${nombreGrupo(x)} (serie): la misma corriente, ${amp(ix)}, por cada elemento`, lineas });
    } else {
      const ceros = x.hijos.filter((h) => h.e.r === 0);
      for (const h of x.hijos) {
        h.e.v = vx;
        if (ceros.length) {
          h.e.i = h.e.r === 0 ? ix / ceros.length : 0;
          lineas.push(
            h.e.r === 0
              ? `${simI(h.e.etiqueta)} = ${ceros.length > 1 ? `${simI(et)} / ${ceros.length}` : simI(et)} = ${amp(h.e.i)} (rama de ${ohm(0)})`
              : `${simI(h.e.etiqueta)} = ${amp(0)} (rama en cortocircuito)`,
          );
        } else {
          h.e.i = vx / h.e.r;
          lineas.push(`${simI(h.e.etiqueta)} = ${simV(et)} / ${h.e.simbolo} = ${volt(vx)} / ${ohm(h.e.r)} = ${amp(h.e.i)}`);
        }
      }
      if (x.hijos.length > 1)
        lineas.push(
          `Comprobación: ${x.hijos.map((h) => simI(h.e.etiqueta)).join(' + ')} = ${x.hijos.map((h) => amp(h.e.i!)).join(' + ')} = ${amp(sumar(x.hijos.map((h) => h.e.i!)))} = ${simI(et)} ✓ (primera ley de Kirchhoff)`,
        );
      pasos.push({ titulo: `Reparto en ${nombreGrupo(x)} (paralelo): la misma tensión, ${volt(vx)}, en cada rama`, lineas });
    }
    x.hijos.forEach(repartir);
  };
  repartir(raiz);

  // 5. Potencias.
  for (const e of elementos) e.p = e.v! * e.i!;
  const lineasP = resistencias.map(
    (e) => `${simP(e.etiqueta)} = ${simI(e.etiqueta)}² · ${e.simbolo} = (${amp(e.i!)})² · ${ohm(e.r)} = ${vat(e.p!)}`,
  );
  const P = V * I;
  lineasP.push(
    `Total: P = V · I = ${volt(V)} · ${amp(I)} = ${vat(P)}` +
      (resistencias.length > 1 ? `; suma de potencias: ${resistencias.map((e) => vat(e.p!)).join(' + ')} = ${vat(sumar(resistencias.map((e) => e.p!)))} ✓` : ''),
  );
  pasos.push({ titulo: 'Potencia en cada resistencia (P = I² · R)', lineas: lineasP });

  base.ok = true;
  return base;
}

/** Suma con compensación (evita 11,999999 en las comprobaciones). */
function sumar(xs: number[]): number {
  let s = 0;
  let c = 0;
  for (const x of xs) {
    const y = x - c;
    const t = s + y;
    c = t - s - y;
    s = t;
  }
  return s;
}

/* ------------------------------------------------------------------ expresiones */

type Token = { t: '(' | ')' | '+' | '|'; pos: number } | { t: 'v'; texto: string; pos: number } | { t: '/'; pos: number };

function tokenizar(src: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i]!;
    if (/\s/.test(c)) {
      i++;
    } else if (c === '(' || c === ')' || c === '+') {
      out.push({ t: c, pos: i++ });
    } else if (c === '/' && src[i + 1] === '/') {
      out.push({ t: '|', pos: i });
      i += 2;
    } else if (c === '|' && src[i + 1] === '|') {
      out.push({ t: '|', pos: i });
      i += 2;
    } else if (c === '|' || c === '∥' || c === '‖') {
      out.push({ t: '|', pos: i++ });
    } else if (c === '/') {
      out.push({ t: '/', pos: i++ });
    } else {
      const ini = i;
      while (i < src.length && !/[()+|/∥‖]/.test(src[i]!)) i++;
      out.push({ t: 'v', texto: src.slice(ini, i).trim(), pos: ini });
    }
  }
  return out;
}

class ErrorExpresion extends Error {}

/**
 * Lee una topología escrita como expresión: «+» une en serie; «//», «||», «|» o «∥» en paralelo; los
 * paréntesis agrupan. El paralelo se resuelve antes que la serie (4 + 6 // 12 = 4 + (6 // 12)).
 * Los valores aceptan lo mismo que `leerValor`. La raíz es siempre un grupo.
 */
export function parsearExpresion(texto: string): { circuito: Grupo | null; errores: string[] } {
  const src = String(texto ?? '').normalize('NFKC');
  if (!src.trim()) return { circuito: null, errores: ['Escribe el circuito, por ejemplo: 4 + (6 // 12).'] };
  if (src.length > 600) return { circuito: null, errores: ['La expresión es demasiado larga (máximo 600 caracteres).'] };
  const tk = tokenizar(src);
  let k = 0;
  let cuenta = 0;
  const cerca = (pos: number) => `«${src.slice(Math.max(0, pos - 8), pos + 8).trim()}»`;
  const verAtomo = (prof: number): Nodo => {
    const t = tk[k];
    if (!t) throw new ErrorExpresion('Falta un valor al final de la expresión.');
    if (t.t === '(') {
      if (prof >= 8) throw new ErrorExpresion('Hay demasiados niveles de paréntesis (máximo 8).');
      k++;
      const n = verSerie(prof + 1);
      if (tk[k]?.t !== ')') throw new ErrorExpresion('Falta cerrar un paréntesis «)».');
      k++;
      return n;
    }
    if (t.t === 'v') {
      k++;
      if (/\d[\s\u00A0\u202F]+[\d.,]/.test(t.texto)) throw new ErrorExpresion(`Falta «+» o «//» entre dos valores en «${t.texto}».`);
      const v = leerValor(t.texto, 'Ω');
      if (v === null) throw new ErrorExpresion(`«${t.texto}» no es un valor de resistencia válido (ejemplos: 220, 4,7k, 1M).`);
      if (++cuenta > MAX_RESISTENCIAS) throw new ErrorExpresion(`La expresión admite hasta ${MAX_RESISTENCIAS} resistencias.`);
      return { tipo: 'r', valor: v };
    }
    if (t.t === '/') throw new ErrorExpresion(`Para paralelo escribe // o |; una sola «/» no vale (cerca de ${cerca(t.pos)}).`);
    if (t.t === ')') throw new ErrorExpresion(`Falta un valor antes de «)» (cerca de ${cerca(t.pos)}).`);
    throw new ErrorExpresion(`Falta un valor antes de «${t.t === '|' ? '//' : t.t}» (cerca de ${cerca(t.pos)}).`);
  };
  const unir = (tipo: Conexion, items: Nodo[]): Nodo =>
    items.length === 1 ? items[0]! : { tipo, hijos: items.flatMap((n) => (n.tipo === tipo ? n.hijos : [n])) };
  const verParalelo = (prof: number): Nodo => {
    const items = [verAtomo(prof)];
    while (tk[k]?.t === '|' || tk[k]?.t === '/') {
      if (tk[k]!.t === '/') throw new ErrorExpresion(`Para paralelo escribe // o |; una sola «/» no vale (cerca de ${cerca(tk[k]!.pos)}).`);
      k++;
      items.push(verAtomo(prof));
    }
    return unir('paralelo', items);
  };
  function verSerie(prof: number): Nodo {
    const items = [verParalelo(prof)];
    while (tk[k]?.t === '+') {
      k++;
      items.push(verParalelo(prof));
    }
    return unir('serie', items);
  }
  try {
    const n = verSerie(0);
    const t = tk[k];
    if (t) {
      if (t.t === ')') throw new ErrorExpresion(`Sobra un paréntesis de cierre «)» (cerca de ${cerca(t.pos)}).`);
      throw new ErrorExpresion(`Falta «+» o «//» entre dos valores (cerca de ${cerca(t.pos)}).`);
    }
    return { circuito: n.tipo === 'r' ? { tipo: 'serie', hijos: [n] } : n, errores: [] };
  } catch (e) {
    if (e instanceof ErrorExpresion) return { circuito: null, errores: [e.message] };
    throw e;
  }
}

/** Valor corto y exacto para la expresión editable: 4700 → «4,7k», 1e6 → «1M», 0,5 → «0,5». */
export function valorCorto(v: number): string {
  if (!Number.isFinite(v)) return '?';
  const [f, p] = v >= 1e6 ? [1e6, 'M'] : v >= 1e3 ? [1e3, 'k'] : v > 0 && v < 1e-6 ? [1e-6, '\u00B5'] : [1, ''];
  return String(Number((v / f).toPrecision(12))).replace('.', ',') + p;
}

/** Expresión editable de un circuito: «4 + (6 // 12)». `parsearExpresion(aTexto(c))` da el mismo circuito. */
export function aTexto(n: Nodo, raiz = true): string {
  if (n.tipo === 'r') return valorCorto(n.valor);
  const sep = n.tipo === 'serie' ? ' + ' : ' // ';
  const s = n.hijos.map((h) => aTexto(h, false)).join(sep);
  return raiz || n.hijos.length < 2 ? s : `(${s})`;
}

/* ------------------------------------------------------------------ ejemplos */

const r = (valor: number): Resistencia => ({ tipo: 'r', valor });

/** Ejemplos que carga la interfaz (y que usan las pruebas). */
export const EJEMPLOS = {
  mixto: {
    titulo: 'Mixto: R1 en serie con R2 // R3 a 24 V',
    circuito: { tipo: 'serie', hijos: [r(4), { tipo: 'paralelo', hijos: [r(6), r(12)] }] } as Grupo,
    tension: 24 as number | null,
  },
  serie: {
    titulo: 'Serie: tres resistencias a 12 V',
    circuito: { tipo: 'serie', hijos: [r(100), r(220), r(330)] } as Grupo,
    tension: 12 as number | null,
  },
  paralelo: {
    titulo: 'Paralelo: tres resistencias de calefacción de 24 Ω a 240 V',
    circuito: { tipo: 'paralelo', hijos: [r(24), r(24), r(24)] } as Grupo,
    tension: 240 as number | null,
  },
} as const;
export type NombreEjemplo = keyof typeof EJEMPLOS;
