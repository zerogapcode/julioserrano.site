const mods = import.meta.glob('./*.astro', { eager: true }) as Record<string, { default: unknown }>;
export const mdxComponents: Record<string, unknown> = Object.fromEntries(
  Object.entries(mods).map(([p, m]) => [p.replace(/^\.\/(.*)\.astro$/, '$1'), m.default]),
);
