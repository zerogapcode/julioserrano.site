/**
 * Componentes de OTROS agentes cargados por su ruta con import.meta.glob, para que el sitio compile
 * aunque alguno todavía no exista: si falta, la exportación es `undefined` y quien lo usa muestra un
 * respaldo (o nada).
 *
 * IMPORTANTE (CSS): Astro adjunta el CSS de un componente a TODAS las páginas que lo importan, directa o
 * indirectamente (también por import dinámico). Por eso hay un módulo por componente y cada uno se importa
 * solo donde se usa. Este archivo no hace ningún glob: nunca añadas aquí un glob de `*.astro`.
 *
 *  - ProgresoScript.ts     → BaseLayout (todas las páginas; sin estilos)
 *  - MarcarCompletada.ts   → LessonLayout
 *  - IndicadorLeccion.ts   → CourseNav, ListaEntradas
 *  - BarraModulo.ts        → ModuleLayout, TarjetaModulo
 *  - ContinuarCard.ts      → portada y /cursos/
 *  - PanelProgreso.ts      → /progreso/
 *  - Simulador.ts          → portada y /simuladores/[slug]/
 *  - calculadoras.ts       → /calculadoras/[slug]/
 */

// Límite con componentes .astro de otros agentes: sus props no se pueden tipar desde aquí.
export type ComponenteExterno = (props: any) => any;
export type ModuloExterno = { default: ComponenteExterno };

/** Primer (único) componente encontrado por un glob de un solo archivo. */
export function unico(mods: Record<string, ModuloExterno>): ComponenteExterno | undefined {
  return Object.values(mods)[0]?.default;
}
