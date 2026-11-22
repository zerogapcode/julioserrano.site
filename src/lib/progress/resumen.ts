/** Textos de resumen del progreso (panel /progreso/). Puro. */
import type { ProgresoV1 } from './tipos.ts';

/** «1 intento» · «3 intentos». */
export const plural = (n: number, uno: string, varios: string): string => `${n} ${n === 1 ? uno : varios}`;

/** «a» · «a y b» · «a, b y c». */
export const lista = (p: readonly string[]): string =>
  p.length > 1 ? `${p.slice(0, -1).join(', ')} y ${p[p.length - 1]}` : (p[0] ?? '');

/**
 * Qué trae un archivo de progreso ya validado, para el diálogo de importación:
 * «El archivo trae 2 lecciones (1 completada), 1 práctica (0 completadas) y 3 diagnósticos de simulador.»
 */
export function resumenImportacion(d: Readonly<ProgresoV1>): string {
  const completadas = (es: readonly { completada?: string }[]) =>
    plural(es.filter((e) => e.completada).length, 'completada', 'completadas');
  const ls = Object.values(d.lecciones);
  const ps = Object.values(d.practicas ?? {});
  const diag = Object.values(d.simuladores ?? {}).reduce((s, x) => s + x.diagnosticos, 0);
  const partes: string[] = [];
  if (ls.length) partes.push(`${plural(ls.length, 'lección', 'lecciones')} (${completadas(ls)})`);
  if (ps.length) partes.push(`${plural(ps.length, 'práctica', 'prácticas')} (${completadas(ps)})`);
  if (diag) partes.push(plural(diag, 'diagnóstico de simulador', 'diagnósticos de simulador'));
  return partes.length
    ? `El archivo trae ${lista(partes)}.`
    : 'El archivo no trae lecciones, prácticas ni diagnósticos registrados. Si eliges Reemplazar, tu progreso aquí quedará vacío.';
}
