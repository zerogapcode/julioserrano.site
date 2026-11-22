/** Errores y avisos del DSL de esquemas (mensajes en español con línea y columna, base 1). */
import type { DslError } from '../types.ts';

export type { DslError };

export function err(linea: number, columna: number, mensaje: string): DslError {
  return { linea, columna, mensaje };
}

/** Orden estable: por línea, luego por columna. */
export function ordenar(xs: readonly DslError[]): DslError[] {
  return [...xs].sort((a, b) => a.linea - b.linea || a.columna - b.columna);
}

/** «línea 3, columna 7: mensaje». */
export function formatear(e: DslError): string {
  return `línea ${e.linea}, columna ${e.columna}: ${e.mensaje}`;
}

/** Error lanzado cuando un esquema no es válido (lleva la lista completa en `errores`). */
export class ErrorEsquema extends Error {
  readonly errores: DslError[];
  constructor(errores: readonly DslError[], prefijo = 'Esquema no válido') {
    const lista = ordenar(errores);
    super(`${prefijo}: ${lista.map(formatear).join('; ')}`);
    this.name = 'ErrorEsquema';
    this.errores = lista;
  }
}
