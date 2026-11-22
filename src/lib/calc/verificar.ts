/**
 * Verificación de cálculos en el BUILD (contratos §3 y §9).
 *
 * <EjemploResuelto verificar={[{expr:'1500/120', esperado:12.5}]}> y
 * <Ejercicio respuesta={{valor:12.5,…}} verificar={{expr:'1500/120'}}> llaman a `verificarCalculos()`
 * desde su frontmatter: si un número del texto no coincide con su expresión, se lanza un Error y
 * el build se detiene con un mensaje que nombra el componente, el título y la expresión.
 *
 * Puro y ejecutable en Node (`node scripts/x.ts`).
 */
import { comprobar, type Verificacion } from './expr.ts';
import { leerNumero } from '../markdown/numeros.ts';

/** Una entrada de la prop `verificar` tal como la escribe el redactor. */
export interface EntradaVerificar {
  /** Expresión aritmética (src/lib/calc/expr.ts), con punto decimal. */
  expr: string;
  /** Valor que dice el texto. En <Ejercicio> se toma de `respuesta.valor` si se omite. */
  esperado?: number | string;
  /** Tolerancia relativa (defecto 0,005 = 0,5 %). */
  tol?: number | string;
  /** Tolerancia absoluta (si se da, sustituye a la relativa). */
  abs?: number | string;
}

/** Prop `verificar`: una entrada o una lista. */
export type PropVerificar = EntradaVerificar | readonly EntradaVerificar[];

export interface CalculoVerificado {
  expr: string;
  esperado: number;
  obtenido: number;
}

export interface OpcionesVerificar {
  /** Nombre del componente para el mensaje de error (defecto «EjemploResuelto»). */
  componente?: string;
  /** Valor esperado cuando una entrada no trae `esperado` (en <Ejercicio>: respuesta.valor). */
  esperadoPorDefecto?: number | undefined;
}

/** Error de verificación: rompe el build. */
export class ErrorVerificacion extends Error {
  override name = 'ErrorVerificacion';
}

function numero(v: unknown, campo: string, donde: string): number | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  const n = typeof v === 'number' ? v : typeof v === 'string' ? leerNumero(v) : null;
  if (n === null || !Number.isFinite(n)) throw new ErrorVerificacion(`${donde}: «${campo}» no es un número (${JSON.stringify(v)})`);
  return n;
}

/** Convierte la prop (objeto, lista, vacía) en una lista validada de `Verificacion`. */
export function normalizarVerificar(
  verificar: unknown,
  donde: string,
  esperadoPorDefecto?: number,
): Verificacion[] {
  if (verificar === undefined || verificar === null || verificar === false) return [];
  const lista: unknown[] = Array.isArray(verificar) ? verificar : [verificar];
  return lista.map((item, i) => {
    const sitio = lista.length > 1 ? `${donde} (verificar #${i + 1})` : donde;
    if (typeof item !== 'object' || item === null) {
      throw new ErrorVerificacion(`${sitio}: cada entrada de «verificar» debe ser un objeto { expr, esperado? }`);
    }
    const e = item as Record<string, unknown>;
    if (typeof e['expr'] !== 'string' || e['expr'].trim() === '') {
      throw new ErrorVerificacion(`${sitio}: falta «expr» (expresión con punto decimal, p. ej. '1500/120')`);
    }
    const esperado = numero(e['esperado'], 'esperado', sitio) ?? esperadoPorDefecto;
    if (esperado === undefined) {
      throw new ErrorVerificacion(`${sitio}: falta «esperado» para «${e['expr']}»`);
    }
    const tol = numero(e['tol'], 'tol', sitio);
    const abs = numero(e['abs'], 'abs', sitio);
    if (tol !== undefined && (tol < 0 || tol > 0.2)) {
      throw new ErrorVerificacion(`${sitio}: «tol» es relativa (0,005 = 0,5 %); ${tol} está fuera de 0\u20130,2`);
    }
    if (abs !== undefined && abs < 0) throw new ErrorVerificacion(`${sitio}: «abs» no puede ser negativa`);
    const v: Verificacion = { expr: e['expr'], esperado };
    if (tol !== undefined) v.tol = tol;
    if (abs !== undefined) v.abs = abs;
    return v;
  });
}

/**
 * Recalcula cada expresión y compara con el valor del texto. Lanza `ErrorVerificacion`
 * (que rompe el build) en el primer desacuerdo o expresión inválida. Devuelve lo verificado.
 */
export function verificarCalculos(
  titulo: string,
  verificar: unknown,
  opciones: OpcionesVerificar = {},
): CalculoVerificado[] {
  const componente = opciones.componente ?? 'EjemploResuelto';
  const donde = `<${componente}> «${titulo}»`;
  const lista = normalizarVerificar(verificar, donde, opciones.esperadoPorDefecto);
  return lista.map((v, i) => {
    const sitio = lista.length > 1 ? `${donde} (verificar #${i + 1})` : donde;
    let r: ReturnType<typeof comprobar>;
    try {
      r = comprobar(v);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new ErrorVerificacion(`${sitio}: expresión inválida «${v.expr}»: ${msg}`);
    }
    if (!r.ok) throw new ErrorVerificacion(`${sitio}: ${r.mensaje}`);
    return { expr: v.expr, esperado: v.esperado, obtenido: r.obtenido };
  });
}
