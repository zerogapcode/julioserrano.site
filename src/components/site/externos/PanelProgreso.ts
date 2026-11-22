/** src/components/progreso/PanelProgreso.astro {modulos, simuladores?} (agente E). Solo /progreso/. Ver comun.ts. */
import { unico, type ModuloExterno } from './comun.ts';

export const PanelProgreso = unico(import.meta.glob<ModuloExterno>('../../progreso/PanelProgreso.astro', { eager: true }));
