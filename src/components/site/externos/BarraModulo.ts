/** src/components/progreso/BarraModulo.astro {modulo, ids, titulo?} (agente E). ModuleLayout y TarjetaModulo. Ver comun.ts. */
import { unico, type ModuloExterno } from './comun.ts';

export const BarraModulo = unico(import.meta.glob<ModuloExterno>('../../progreso/BarraModulo.astro', { eager: true }));
