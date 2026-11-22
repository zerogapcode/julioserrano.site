/**
 * Búsqueda PURA de un valor en una tabla normativa de src/data/tablas (contratos §8).
 * La usa <ValorTabla>; cualquier error se lanza para que el build se detenga.
 *
 * Cómo se identifica la fila (`fila`):
 *  1. por el campo «clave» de la fila, si la tabla lo tiene;
 *  2. por el valor de la PRIMERA columna;
 *  3. fila COMPUESTA: valores de las primeras columnas, en orden, separados por « · »
 *     («12 AWG · cobre», «THHN/THWN-2 · 12») o como lista (fila={['12 AWG', 'cobre']}).
 * Si la fila coincide con más de una fila de la tabla, se lanza Error (nunca se elige la primera):
 * el mensaje lista las candidatas con la fila compuesta que hay que escribir.
 */
import { comaEnTexto, formatearNumero, leerNumero } from './numeros.ts';

export interface ColumnaTabla {
  id: string;
  titulo: string;
  unidad?: string | undefined;
}

export type Celda = string | number | null;

/** Subconjunto de `tablaSchema` (src/lib/content/schemas.ts) que hace falta aquí. */
export interface DatosTabla {
  id?: string;
  titulo: string;
  columnas: readonly ColumnaTabla[];
  filas: readonly Record<string, Celda>[];
  verificado: boolean;
}

export interface ValorDeTabla {
  /** Valor crudo de la celda. */
  valor: string | number;
  /** Texto listo para mostrar (coma decimal). */
  texto: string;
  columna: ColumnaTabla;
  fila: Record<string, Celda>;
  /** Identificador legible de la fila encontrada («12 AWG · cobre» si hizo falta componerla). */
  etiquetaFila: string;
  verificado: boolean;
}

export type FilaConsulta = string | number | readonly (string | number)[];

export interface ConsultaTabla {
  tabla: string;
  fila: FilaConsulta;
  columna: string;
}

/** Separador de las filas compuestas: punto medio (U+00B7) con espacios. */
export const SEPARADOR_FILA = ' · ';

const norm = (v: unknown): string =>
  String(v ?? '')
    .normalize('NFC')
    .trim()
    .replace(/[‐-―−]/g, '-') // «4–6» == «4-6»
    .replace(/\s+/g, ' ')
    .toLowerCase();

function coincideCelda(celda: Celda | undefined, buscado: string): boolean {
  if (celda === undefined || celda === null) return false;
  if (norm(celda) === norm(buscado)) return true;
  // 0.5 (número) == «0,5» / «0.5» (texto)
  const a = typeof celda === 'number' ? celda : null;
  const b = leerNumero(buscado);
  if (a !== null && b !== null && /^[\s\d.,+-]+$/.test(buscado)) return a === b;
  return false;
}

/** Texto de una celda: números con coma decimal; textos con «0.5» pasan a «0,5». */
export function textoCelda(v: string | number): string {
  return typeof v === 'number' ? formatearNumero(v) : comaEnTexto(v);
}

/** Texto de la consulta tal como lo escribió el redactor (para mensajes y data-fila). */
export function textoFila(fila: FilaConsulta): string {
  return Array.isArray(fila) ? fila.map((p) => String(p)).join(SEPARADOR_FILA) : String(fila);
}

/** Partes de una fila compuesta, o null si no lo es. */
function partesCompuestas(fila: FilaConsulta): string[] | null {
  if (Array.isArray(fila)) return fila.length > 1 ? fila.map((p) => String(p).trim()) : null;
  const s = String(fila);
  if (!s.includes('·')) return null;
  const partes = s.split('·').map((p) => p.trim());
  return partes.length > 1 ? partes : null;
}

const celdaTxt = (v: Celda | undefined): string => (v === undefined || v === null ? '' : String(v));

/** Etiqueta de una fila con las `k` primeras columnas (o su «clave»). */
function etiquetaCon(fila: Record<string, Celda>, ids: readonly string[], k: number, porClave: boolean): string {
  if (porClave && fila['clave'] !== undefined && fila['clave'] !== null) return celdaTxt(fila['clave']);
  return ids
    .slice(0, Math.max(1, k))
    .map((id) => celdaTxt(fila[id]))
    .join(SEPARADOR_FILA);
}

/**
 * Menor número de columnas iniciales (≥ `minimo`) que distingue todas las `filas` entre sí.
 * Devuelve null si ni con todas las columnas se distinguen (filas duplicadas en los datos).
 */
function columnasNecesarias(filas: readonly Record<string, Celda>[], ids: readonly string[], minimo = 1): number | null {
  for (let k = Math.max(1, minimo); k <= ids.length; k++) {
    const vistas = new Set(filas.map((f) => norm(etiquetaCon(f, ids, k, false))));
    if (vistas.size === filas.length) return k;
  }
  return null;
}

/**
 * Busca la celda (fila, columna). Lanza Error con un mensaje claro si la tabla, la columna,
 * la fila o la celda no existen, o si la fila es AMBIGUA (coincide con varias filas).
 */
export function buscarValorTabla(tabla: DatosTabla | undefined | null, q: ConsultaTabla): ValorDeTabla {
  const buscado = textoFila(q.fila);
  const donde = `<ValorTabla tabla="${q.tabla}" fila="${buscado}" columna="${q.columna}">`;
  if (!tabla) throw new Error(`${donde}: no existe la tabla «${q.tabla}» en src/data/tablas/.`);
  const columna = tabla.columnas.find((c) => c.id === q.columna);
  if (!columna) {
    throw new Error(
      `${donde}: la tabla «${q.tabla}» no tiene la columna «${q.columna}». Columnas: ${tabla.columnas.map((c) => c.id).join(', ')}.`,
    );
  }
  const ids = tabla.columnas.map((c) => c.id);
  const primera = ids[0];
  const filas = tabla.filas;
  const tieneClave = filas.some((f) => f['clave'] !== undefined && f['clave'] !== null);

  let candidatas: Record<string, Celda>[] = [];
  let criterio = '';
  let usadas = 1;
  const simple = Array.isArray(q.fila) ? (q.fila.length === 1 ? String(q.fila[0]) : null) : buscado;
  if (simple !== null) {
    if (tieneClave) {
      candidatas = filas.filter((f) => coincideCelda(f['clave'], simple));
      criterio = '«clave»';
    }
    if (candidatas.length === 0 && primera !== undefined) {
      candidatas = filas.filter((f) => coincideCelda(f[primera], simple));
      criterio = `la primera columna «${primera}»`;
    }
  }
  const partes = candidatas.length === 0 ? partesCompuestas(q.fila) : null;
  if (partes) {
    if (partes.some((p) => p === '')) throw new Error(`${donde}: la fila compuesta tiene una parte vacía.`);
    if (partes.length > ids.length) {
      throw new Error(`${donde}: la fila compuesta tiene ${partes.length} partes y la tabla solo ${ids.length} columnas (${ids.join(', ')}).`);
    }
    candidatas = filas.filter((f) => partes.every((p, i) => coincideCelda(f[ids[i]!], p)));
    criterio = `las columnas ${ids.slice(0, partes.length).map((id) => `«${id}»`).join(' + ')}`;
    usadas = partes.length;
  }

  if (candidatas.length === 0) {
    const k = columnasNecesarias(filas, ids) ?? ids.length;
    const ejemplos = filas
      .slice(0, 12)
      .map((f) => etiquetaCon(f, ids, k, tieneClave))
      .join(' | ');
    throw new Error(
      `${donde}: la tabla «${q.tabla}» no tiene la fila «${buscado}» (se busca en «clave», en la primera columna «${primera}» ` +
        `o en una fila compuesta «valor1${SEPARADOR_FILA}valor2» con las primeras columnas). Filas: ${ejemplos}${filas.length > 12 ? ' …' : ''}.`,
    );
  }
  if (candidatas.length > 1) {
    const k = columnasNecesarias(candidatas, ids, usadas + 1);
    if (k === null) {
      throw new Error(
        `${donde}: la fila «${buscado}» coincide con ${candidatas.length} filas idénticas de «${q.tabla}» (datos duplicados). ` +
          'Corrige la tabla en src/data/tablas/ o añade un campo «clave» único a cada fila.',
      );
    }
    const opciones = candidatas.map((f) => `«${etiquetaCon(f, ids, k, false)}»`).join(', ');
    throw new Error(
      `${donde}: la fila «${buscado}» es ambigua: coincide con ${candidatas.length} filas de «${q.tabla}» (por ${criterio}). ` +
        `Escribe una fila compuesta con las primeras columnas separadas por «${SEPARADOR_FILA.trim()}»: ${opciones}; ` +
        'o pide un campo «clave» único en la tabla.',
    );
  }

  const fila = candidatas[0]!;
  const valor = fila[columna.id];
  if (valor === undefined || valor === null || (typeof valor === 'string' && valor.trim() === '')) {
    throw new Error(`${donde}: la celda [${buscado}, ${columna.id}] de «${q.tabla}» está vacía.`);
  }
  const kEtiqueta = partes ? usadas : 1;
  return {
    valor,
    texto: textoCelda(valor),
    columna,
    fila,
    etiquetaFila: etiquetaCon(fila, ids, kEtiqueta, !partes && tieneClave && criterio === '«clave»'),
    verificado: tabla.verificado === true,
  };
}
