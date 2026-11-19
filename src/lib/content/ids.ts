/** Utilidades de identificadores. Puras: sin dependencias de Astro. */
export const stripNum = (s: string): string => s.replace(/^\d\d-/, '');
export const numPrefix = (s: string): number => {
  const m = /^(\d\d)-/.exec(s);
  return m ? Number(m[1]) : Number.POSITIVE_INFINITY;
};
/** «control/arranque-directo-con-retencion» → { modulo, leccion } */
export function splitLeccionId(id: string): { modulo: string; leccion: string } {
  const [modulo = '', leccion = ''] = id.split('/');
  return { modulo, leccion };
}
export const urlLeccion = (id: string) => {
  const { modulo, leccion } = splitLeccionId(id);
  return `/cursos/${modulo}/${leccion}/`;
};
export const urlModulo = (modulo: string) => `/cursos/${modulo}/`;
export const urlPractica = (id: string) => `/practicas/${id}/`;
export const urlFicha = (id: string) => `/recursos/fichas/${id}/`;
export const urlTermino = (slug: string) => `/recursos/glosario/${slug}/`;
export const urlSimulador = (slug: string) => `/simuladores/${slug}/`;
export const urlCalculadora = (slug: string) => `/calculadoras/${slug}/`;
export const urlCaso = (id: string) => `/recursos/casos/${id}/`;
