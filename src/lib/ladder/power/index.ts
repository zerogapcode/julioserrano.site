/** Despacho de plantillas de potencia. */
import type { EntradaPotencia, Plantilla, ResultadoPotencia } from './comun.ts';
import { directo } from './directo.ts';
import { estrellaTriangulo } from './estrella-triangulo.ts';
import { inversion } from './inversion.ts';

export * from './comun.ts';
export { directo } from './directo.ts';
export { inversion } from './inversion.ts';
export { estrellaTriangulo } from './estrella-triangulo.ts';

export const PLANTILLAS: Readonly<Record<Plantilla, (e: EntradaPotencia) => ResultadoPotencia>> = {
  directo,
  inversion,
  'estrella-triangulo': estrellaTriangulo,
};

export function evaluarPlantilla(p: Plantilla, e: EntradaPotencia): ResultadoPotencia {
  return PLANTILLAS[p](e);
}
