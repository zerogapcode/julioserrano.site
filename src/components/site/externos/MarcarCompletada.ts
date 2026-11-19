/** src/components/progreso/MarcarCompletada.astro {leccionId} (agente E). Solo LessonLayout. Ver comun.ts. */
import { unico, type ModuloExterno } from './comun.ts';

export const MarcarCompletada = unico(import.meta.glob<ModuloExterno>('../../progreso/MarcarCompletada.astro', { eager: true }));
