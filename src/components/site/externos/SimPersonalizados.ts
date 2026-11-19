/**
 * src/components/sim/personalizados/<carpeta>/Simulador.astro {id, compacto?} (constructores de simuladores
 * con `motor: personalizado`). Solo /simuladores/[slug]/: el glob arrastra el CSS de TODOS los simuladores
 * personalizados a la página que lo importe. Ver comun.ts.
 * <carpeta> = `componente` del frontmatter o, si falta, el slug del simulador.
 */
import type { ComponenteExterno, ModuloExterno } from './comun.ts';

const mods = import.meta.glob<ModuloExterno>('../../sim/personalizados/*/Simulador.astro', { eager: true });

/** carpeta → componente. */
export const simPersonalizados: Record<string, ComponenteExterno> = Object.fromEntries(
  Object.entries(mods).flatMap(([ruta, mod]) => {
    const m = /\/personalizados\/([^/]+)\/Simulador\.astro$/.exec(ruta);
    return m ? [[m[1]!, mod.default] as const] : [];
  }),
);
