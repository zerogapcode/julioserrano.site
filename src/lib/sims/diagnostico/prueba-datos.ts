/**
 * Solo para las pruebas: lee el catálogo real del simulador (src/content/simuladores/diagnostico.mdx)
 * y arma la configuración del banco, como hace el componente en el build.
 */
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { crearConfig } from './config.ts';
import type { FallaEntrada } from './config.ts';
import type { ConfigBanco } from './tipos.ts';

export interface Frontmatter {
  circuito: string;
  fallas: FallaEntrada[];
  escenarios: { id: string; pasos: { accion: string; espera?: Record<string, unknown> }[] }[];
  retos: { id: string }[];
  [k: string]: unknown;
}

export function leerFrontmatter(): Frontmatter {
  const ruta = new URL('../../../content/simuladores/diagnostico.mdx', import.meta.url);
  const texto = readFileSync(ruta, 'utf8');
  const m = /^---\n([\s\S]*?)\n---\n/.exec(texto);
  if (!m?.[1]) throw new Error('diagnostico.mdx sin frontmatter');
  return parse(m[1]) as Frontmatter;
}

let cache: ConfigBanco | null = null;

export function configReal(): ConfigBanco {
  if (cache) return cache;
  const fm = leerFrontmatter();
  cache = crearConfig('diagnostico', fm.circuito, fm.fallas);
  return cache;
}
