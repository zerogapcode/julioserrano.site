/** src/components/progreso/ContinuarCard.astro {inicio?, moduloInicio?, tituloInicio?} (agente E). Portada y /cursos/. Ver comun.ts. */
import { unico, type ModuloExterno } from './comun.ts';

export const ContinuarCard = unico(import.meta.glob<ModuloExterno>('../../progreso/ContinuarCard.astro', { eager: true }));
