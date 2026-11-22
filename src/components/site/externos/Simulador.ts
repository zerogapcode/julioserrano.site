/** src/components/mdx/Simulador.astro {id, compacto?} (integrador K). Solo la portada y /simuladores/[slug]/. Ver comun.ts. */
import { unico, type ModuloExterno } from './comun.ts';

export const Simulador = unico(import.meta.glob<ModuloExterno>('../../mdx/Simulador.astro', { eager: true }));
