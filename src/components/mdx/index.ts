/**
 * Registro automático de componentes MDX: cada `./<Nombre>.astro` queda disponible en el MDX
 * como `<Nombre>` sin importarlo (contratos §3). La página lo pasa así:
 *   <Content components={mdxComponents} />
 * También importa los estilos de prosa y de los componentes (deduplicados con los del layout).
 */
import '../../styles/prose.css';

const mods = import.meta.glob('./*.astro', { eager: true }) as Record<string, { default: unknown }>;

export const mdxComponents: Record<string, unknown> = Object.fromEntries(
  Object.entries(mods)
    .filter(([p]) => /^\.\/[A-Z][A-Za-z0-9]*\.astro$/.test(p))
    .map(([p, m]) => [p.replace(/^\.\/(.*)\.astro$/, '$1'), m.default]),
);

/** Nombres registrados (útil para el validador y las pruebas). */
export const nombresComponentes: readonly string[] = Object.keys(mdxComponents).sort();
