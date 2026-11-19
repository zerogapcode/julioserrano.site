/**
 * Valida TODO el contenido real del sitio con las mismas reglas que `npm run validar`.
 * - Borradores: frontmatter (esquema zod) y sintaxis MDX (Astro también los carga en el build).
 * - Contenido generado/aprobado: todas las reglas (verificar, quiz, plantilla, marcas, tablas, figuras…).
 * Solo los ERRORES hacen fallar; los avisos se ven con `npm run validar`.
 */
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  archivosValidables,
  crearContexto,
  detectarTipo,
  errores,
  NOMBRE_TIPO,
  RAIZ_REPO,
  validarArchivo,
  type ResultadoArchivo,
} from '../../scripts/lib-validacion.ts';

const ctx = crearContexto(RAIZ_REPO);
const archivos = [
  ...archivosValidables(path.join(RAIZ_REPO, 'src', 'content'), RAIZ_REPO),
  ...archivosValidables(path.join(RAIZ_REPO, 'src', 'data', 'tablas'), RAIZ_REPO),
].map((f) => path.relative(RAIZ_REPO, f).split(path.sep).join('/'));

const porTipo = new Map<string, string[]>();
for (const f of archivos) {
  const t = detectarTipo(f);
  const k = t ? NOMBRE_TIPO[t] : 'sin colección';
  porTipo.set(k, [...(porTipo.get(k) ?? []), f]);
}

const detalle = (r: ResultadoArchivo) =>
  `${r.relativo}\n${errores(r.hallazgos)
    .map((h) => `  ✖ ${h.linea ? `línea ${h.linea}: ` : ''}${h.mensaje} [${h.regla}]`)
    .join('\n')}\n  (detalle: npm run validar -- ${r.relativo})`;

describe('contenido del sitio', () => {
  it('hay contenido que validar', () => {
    expect(archivos.length).toBeGreaterThan(0);
  });

  for (const [tipo, lista] of [...porTipo].sort()) {
    describe(tipo, () => {
      it.each(lista)('%s', async (rel) => {
        const r = await validarArchivo(path.join(RAIZ_REPO, rel), ctx);
        expect(errores(r.hallazgos), detalle(r)).toEqual([]);
      });
    });
  }
});
