/**
 * Orden del curso: SIEMPRE por los prefijos numéricos de carpeta (NN-), nunca por el orden de getCollection.
 */
import { numPrefix } from './ids.ts';

export interface EntradaOrdenable {
  id: string;
  filePath?: string;
}

/** Devuelve [numModulo, numLeccion] a partir de «src/content/cursos/05-control/04-x/index.mdx». */
export function ordenDesdeRuta(filePath: string | undefined): [number, number] {
  if (!filePath) return [Infinity, Infinity];
  const partes = filePath.split('/');
  const i = partes.indexOf('cursos');
  const mod = partes[i + 1] ?? '';
  const lec = partes[i + 2] ?? '';
  return [numPrefix(mod), lec.endsWith('.mdx') || lec.endsWith('.yaml') ? 0 : numPrefix(lec)];
}

export function ordenarLecciones<T extends EntradaOrdenable>(xs: T[]): T[] {
  return [...xs].sort((a, b) => {
    const [ma, la] = ordenDesdeRuta(a.filePath);
    const [mb, lb] = ordenDesdeRuta(b.filePath);
    return ma - mb || la - lb || a.id.localeCompare(b.id);
  });
}

export function prevNext<T extends EntradaOrdenable>(ordenadas: T[], id: string): { prev?: T; next?: T } {
  const i = ordenadas.findIndex((x) => x.id === id);
  if (i < 0) return {};
  const prev = ordenadas[i - 1];
  const next = ordenadas[i + 1];
  return { ...(prev ? { prev } : {}), ...(next ? { next } : {}) };
}

/** Ordena por un código con número final (P07, F12, C05, SIM-03, CI-02). */
export const porCodigo = <T extends { data: { codigo: string } }>(xs: T[]) =>
  [...xs].sort((a, b) => a.data.codigo.localeCompare(b.data.codigo, 'es', { numeric: true }));
