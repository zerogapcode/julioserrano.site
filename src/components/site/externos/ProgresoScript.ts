/** src/components/progreso/ProgresoScript.astro (agente E). Solo lo importa BaseLayout. Ver comun.ts. */
import { unico, type ModuloExterno } from './comun.ts';

export const ProgresoScript = unico(import.meta.glob<ModuloExterno>('../../progreso/ProgresoScript.astro', { eager: true }));
