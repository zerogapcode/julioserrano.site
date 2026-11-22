/**
 * src/components/calc/<slug>/Calculadora.astro (agentes de calculadoras). Solo /calculadoras/[slug]/:
 * el glob arrastra el CSS de TODAS las calculadoras a la página que lo importe. Ver comun.ts.
 */
import type { ComponenteExterno, ModuloExterno } from './comun.ts';

const calc = import.meta.glob<ModuloExterno>('../../calc/*/Calculadora.astro', { eager: true });

/** slug de la calculadora → su componente. */
export const calculadoras: Record<string, ComponenteExterno> = Object.fromEntries(
  Object.entries(calc).flatMap(([ruta, mod]) => {
    const m = /\/calc\/([^/]+)\/Calculadora\.astro$/.exec(ruta);
    return m ? [[m[1]!, mod.default] as const] : [];
  }),
);
