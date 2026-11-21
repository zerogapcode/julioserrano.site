/**
 * Igual que ./index.ts pero SIN <Simulador>: Astro adjunta a la página el CSS de todo lo que importa, y
 * <Simulador> arrastra el de SimPanel y todos los simuladores personalizados (~3,6 KB gzip). Las páginas
 * cuyo contenido no incrusta simuladores (calculadoras) usan este registro para quedar dentro del
 * presupuesto de CSS. Si su MDX incluyera <Simulador>, usa ./index.ts.
 */
import '../../styles/prose.css';

const mods = import.meta.glob(['./*.astro', '!./Simulador.astro'], { eager: true }) as Record<string, { default: unknown }>;

export const mdxComponentsSinSimulador: Record<string, unknown> = Object.fromEntries(
  Object.entries(mods)
    .filter(([p]) => /^\.\/[A-Z][A-Za-z0-9]*\.astro$/.test(p))
    .map(([p, m]) => [p.replace(/^\.\/(.*)\.astro$/, '$1'), m.default]),
);
