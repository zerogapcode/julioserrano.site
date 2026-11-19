/**
 * Escenarios de los simuladores: cada escenario de src/content/simuladores/*.mdx se ejecuta con
 * ejecutarEscenario (src/lib/ladder/escenarios.ts) sobre la netlist compilada del circuito
 * (parseEsquema + compilar de src/lib/ladder/index.ts). Si el motor aún no existe, se omite con el motivo.
 */
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { simuladorSchema } from '../../src/lib/content/schemas.ts';
import { cargarLadder, ejecutarEscenariosSimulador, leerFrontmatter, RAIZ_REPO } from '../../scripts/lib-validacion.ts';

const DIR = path.join(RAIZ_REPO, 'src', 'content', 'simuladores');
const ladder = await cargarLadder();

const simuladores = readdirSync(DIR)
  .filter((f) => f.endsWith('.mdx'))
  .map((f) => {
    const crudo = leerFrontmatter(path.join(DIR, f));
    const r = simuladorSchema.safeParse(crudo);
    return { slug: f.replace(/\.mdx$/, ''), datos: (r.success ? r.data : crudo) as Record<string, unknown> };
  })
  .filter((s) => s.datos['motor'] === 'ladder' && typeof s.datos['circuito'] === 'string' && Array.isArray(s.datos['escenarios']) && s.datos['escenarios'].length > 0);

describe('escenarios de simuladores', () => {
  if (!ladder.ejecutarEscenario || !ladder.parsear || !ladder.compilar) {
    it.skip(`motor no disponible: ${[ladder.motivo, ladder.motivoEscenarios].filter(Boolean).join(' · ')}`, () => {});
    return;
  }
  if (!simuladores.length) {
    it.skip('ningún simulador ladder tiene circuito y escenarios todavía', () => {});
    return;
  }
  for (const s of simuladores) {
    it(`${s.slug}`, async () => {
      const resultados = await ejecutarEscenariosSimulador(s.datos, ladder);
      expect(resultados, 'no se pudo ejecutar').not.toBeNull();
      const fallidos = resultados!.filter((r) => !r.ok).map((r) => `escenario «${r.id}»: ${r.detalles.join('; ')}`);
      expect(fallidos, fallidos.join('\n')).toEqual([]);
    });
  }
});
