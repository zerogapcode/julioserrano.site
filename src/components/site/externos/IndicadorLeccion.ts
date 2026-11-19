/** src/components/progreso/IndicadorLeccion.astro {leccionId} (agente E). CourseNav y ListaEntradas. Ver comun.ts. */
import { unico, type ModuloExterno } from './comun.ts';

export const IndicadorLeccion = unico(import.meta.glob<ModuloExterno>('../../progreso/IndicadorLeccion.astro', { eager: true }));
