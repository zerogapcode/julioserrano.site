/** Textos y formatos compartidos por los componentes (servidor) y los scripts (cliente). Puro. */

/** «3 de 9 lecciones» · «1 de 1 lección» · sin lecciones: «Lecciones en preparación». */
export const textoLecciones = (c: number, n: number): string =>
  n ? `${c} de ${n} ${n === 1 ? 'lección' : 'lecciones'}` : 'Lecciones en preparación';

/** dd-mm-aaaa en hora local. */
export function fechaCorta(iso: string): string {
  const d = new Date(iso);
  const dos = (n: number) => String(n).padStart(2, '0');
  return `${dos(d.getDate())}-${dos(d.getMonth() + 1)}-${d.getFullYear()}`;
}

/** 0,8333 → «83 %». */
export const porcentaje = (x: number): string => `${Math.round(x * 100)} %`;
