/**
 * Consistencia global del contenido real: referencias entre entradas, ids únicos, glosario sin duplicados,
 * numeración de carpetas, tablas completas y una sola versión de KaTeX.
 */
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { versionesKatex } from '../../scripts/check-katex.ts';
import { crearContexto, errores, RAIZ_REPO, validarArchivo, validarGlobal, type HallazgoGlobal } from '../../scripts/lib-validacion.ts';

const ctx = crearContexto(RAIZ_REPO);
const globales = validarGlobal(ctx);
const de = (...reglas: string[]) => errores(globales.filter((h) => reglas.includes(h.regla))) as HallazgoGlobal[];
const listar = (hs: HallazgoGlobal[]) => hs.map((h) => `${h.archivo}${h.linea ? `:${h.linea}` : ''} — ${h.mensaje}`).join('\n');

describe('consistencia global', () => {
  it('prerrequisitos, repasoDe, prácticas, fichas, simuladores y tablas referidos existen', () => {
    const hs = de('referencia');
    expect(hs, listar(hs)).toEqual([]);
  });

  it('ids de <Revision> y de <Ejercicio> únicos en todo el sitio', () => {
    const hs = de('ids-globales');
    expect(hs, listar(hs)).toEqual([]);
  });

  it('códigos (M#-L##, P##, F##, CI-##, SIM-##, C##) únicos', () => {
    const hs = de('codigo');
    expect(hs, listar(hs)).toEqual([]);
  });

  it('glosario sin términos, siglas ni sinónimos duplicados entre entradas', () => {
    const hs = de('glosario');
    expect(hs, listar(hs)).toEqual([]);
  });

  it('nombres de SVG únicos en src/content', () => {
    const hs = de('figura');
    expect(hs, listar(hs)).toEqual([]);
  });

  it('numeración de módulos y lecciones contigua (01, 02, …)', () => {
    const hs = de('numeracion');
    expect(hs, listar(hs)).toEqual([]);
  });

  it('toda lección publicada tiene quiz.yaml', () => {
    const hs = de('quiz');
    expect(hs, listar(hs)).toEqual([]);
  });

  it('cada lección tiene el código que corresponde a su carpeta', () => {
    for (const [codigo, l] of ctx.lecciones) {
      const m = /cursos\/(\d\d)-[^/]+\/(\d\d)-/.exec(l.ruta);
      expect(m, l.ruta).not.toBeNull();
      expect(codigo, l.ruta).toBe(`M${Number(m![1])}-L${m![2]}`);
    }
  });

  it('tablas normativas con metadatos completos', async () => {
    for (const [id, t] of ctx.tablas) {
      const r = await validarArchivo(path.join(RAIZ_REPO, t.ruta), ctx);
      expect(errores(r.hallazgos), `${id}: ${errores(r.hallazgos).map((h) => h.mensaje).join('; ')}`).toEqual([]);
    }
  });

  it('una sola versión de katex instalada', () => {
    const v = versionesKatex(RAIZ_REPO);
    expect([...v.keys()], JSON.stringify(Object.fromEntries(v))).toHaveLength(1);
  });
});
