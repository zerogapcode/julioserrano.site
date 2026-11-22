/**
 * Pruebas de los scripts de QA y del dueño con fixtures:
 * check-links, check-katex, check-budget, informe-revisiones, aprobar, captura (servidor) y fichas-pdf.
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { decodificar, dentroDe, idsDe, resolverRuta, revisarEnlaces, urlDeArchivo, urlsDe } from '../../scripts/check-links.ts';
import { buscarErroresKatex, versionesKatex } from '../../scripts/check-katex.ts';
import { archivoDeUrl, importsDe, medirPagina, revisarPresupuesto, tipoDePagina } from '../../scripts/check-budget.ts';
import { aCsv, aMarkdown, recolectarRevisiones, tablasPendientes } from '../../scripts/informe-revisiones.ts';
import { aprobarRevision, aprobarTabla, fijarAtributo } from '../../scripts/aprobar.ts';
import { servirEstatico } from '../../scripts/captura.ts';
import { contarPaginasPdf, fichasEnDist, generarFichas, paginasDeclaradas } from '../../scripts/fichas-pdf.ts';
import { RAIZ_REPO } from '../../scripts/lib-validacion.ts';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(AQUI, 'fixtures', 'dist');
const SITIO = path.join(AQUI, 'fixtures', 'sitio');
const temporales: string[] = [];
const copiaTemporal = (origen: string) => {
  const d = mkdtempSync(path.join(tmpdir(), 'qa-julioserrano-'));
  temporales.push(d);
  cpSync(origen, d, { recursive: true });
  return d;
};
afterAll(() => {
  for (const d of temporales) rmSync(d, { recursive: true, force: true });
});
/** Carpeta temporal con «dist» y una hermana «dist-secreto» (mismo prefijo, como dist-revision). */
const distConHermana = () => {
  const base = mkdtempSync(path.join(tmpdir(), 'qa-hermana-'));
  temporales.push(base);
  const dist = path.join(base, 'dist');
  cpSync(DIST, dist, { recursive: true });
  mkdirSync(path.join(base, 'dist-secreto'));
  writeFileSync(path.join(base, 'dist-secreto', 'x.txt'), 'SECRETO');
  writeFileSync(path.join(base, 'dist-secreto', 'index.html'), '<p>SECRETO</p>');
  return { base, dist };
};

describe('check-links', () => {
  const r = revisarEnlaces(DIST);
  const rotos = r.rotos.map((x) => `${x.pagina} ${x.url}`);
  const avisos = r.avisos.map((x) => `${x.pagina} ${x.url}`);

  it('detecta rutas inexistentes y anclas rotas', () => {
    expect(rotos).toContain('/ /no-existe/');
    expect(rotos).toContain('/ a/#no-existe');
    expect(rotos).toContain('/ #icono');
    expect(rotos).toContain('/ https://julioserrano.site/no-existe.png');
    expect(rotos).toContain('/ /recursos/fichas/f99-nada.pdf');
    expect(rotos).toContain('/simuladores/arranque-directo/ /_astro/no-existe.js');
  });
  it('acepta enlaces válidos (relativos, absolutos internos, anclas existentes)', () => {
    for (const ok of ['/a/', '/a/#seccion', 'https://julioserrano.site/a/', '#contenido', '../', '/_astro/app.js', '/_astro/estilo.css'])
      expect(rotos.some((x) => x.endsWith(` ${ok}`)), ok).toBe(false);
  });
  it('ignora externos, mailto, comentarios y el interior de <script>', () => {
    const todo = [...rotos, ...avisos].join('\n');
    expect(todo).not.toContain('example.com');
    expect(todo).not.toContain('mailto');
    expect(todo).not.toContain('/comentado/');
    expect(todo).not.toContain('/dentro-de-script/');
    expect(todo).not.toContain('/ignorado/');
  });
  it('avisa del PDF de ficha pendiente y de la barra final', () => {
    expect(avisos).toContain('/ /recursos/fichas/f01-formulas.pdf');
    expect(avisos).toContain('/ /a');
  });
  it('utilidades: URL de archivo, resolución y extracción', () => {
    expect(urlDeArchivo(DIST, path.join(DIST, 'index.html'))).toBe('/');
    expect(urlDeArchivo(DIST, path.join(DIST, 'a', 'index.html'))).toBe('/a/');
    expect(resolverRuta(DIST, '/a').sinBarra).toBe(true);
    expect(resolverRuta(DIST, '/../package.json').archivo).toBeNull();
    expect(idsDe('<h2 id="x">a</h2><a name="y"></a>')).toEqual(new Set(['x', 'y']));
    expect(decodificar('/a%20b/')).toBe('/a b/');
    expect(decodificar('/recursos/%E0%A4%A.pdf')).toBeNull();
    expect(urlsDe('<img srcset="/a.png 1x, /b.png 2x"><link rel="preconnect" href="https://f.example">')).toEqual(['/a.png', '/b.png']);
  });
});

describe('check-links: entradas hostiles', () => {
  it('una URL mal codificada se informa como rota y no detiene el informe', () => {
    const d = copiaTemporal(DIST);
    const f = path.join(d, 'index.html');
    writeFileSync(f, readFileSync(f, 'utf8').replace('</body>', '<a href="/recursos/%E0%A4%A.pdf">roto</a></body>'));
    const r = revisarEnlaces(d);
    expect(r.rotos).toContainEqual({ pagina: '/', url: '/recursos/%E0%A4%A.pdf', motivo: 'URL mal codificada' });
    expect(r.rotos.map((x) => x.url)).toContain('/no-existe/'); // el resto del informe sigue
  });
  it('no resuelve rutas en carpetas hermanas con el mismo prefijo («dist-secreto» junto a «dist»)', () => {
    const { base, dist } = distConHermana();
    expect(dentroDe(dist, path.join(base, 'dist-secreto', 'x.txt'))).toBe(false);
    expect(dentroDe(dist, path.join(dist, 'a', 'index.html'))).toBe(true);
    expect(dentroDe(dist, dist)).toBe(true);
    expect(resolverRuta(dist, '/..%2fdist-secreto/x.txt').archivo).toBeNull();
    expect(resolverRuta(dist, '/..%2fdist-secreto/').archivo).toBeNull();
    expect(resolverRuta(dist, '/a/').archivo).toBe(path.join(dist, 'a', 'index.html'));
  });
});

describe('check-katex', () => {
  it('encuentra .katex-error y páginas con fórmulas sin CSS', () => {
    const r = buscarErroresKatex(DIST);
    expect(r.errores.map((e) => e.pagina)).toEqual(['/']);
    expect(r.errores[0]?.mensaje).toContain('fraccion');
    expect(r.sinCss).toEqual(['/simuladores/arranque-directo/']);
    expect(r.paginasConFormulas).toContain('/cursos/control/arranque/');
  });
  it('hay exactamente una versión de katex instalada (0.16.x)', () => {
    const v = versionesKatex(RAIZ_REPO);
    expect([...v.keys()]).toHaveLength(1);
    expect([...v.keys()][0]).toMatch(/^0\.16\./);
  });
});

describe('check-budget', () => {
  it('clasifica las páginas', () => {
    expect(tipoDePagina('/')).toBe('inicio');
    expect(tipoDePagina('/cursos/control/arranque-directo/')).toBe('leccion');
    expect(tipoDePagina('/cursos/control/ejercicios/')).toBe('otra');
    expect(tipoDePagina('/simuladores/inversion-de-giro/')).toBe('simulador');
    expect(tipoDePagina('/calculadoras/transformador/')).toBe('calculadora');
  });
  it('lee import estáticos y dinámicos de la salida de Vite', () => {
    expect(importsDe('import{a as b}from"./chunk.js";import"./e.js";const c=()=>import("./lazy.js");export*from"./x.js"')).toEqual({
      estaticos: ['./chunk.js', './e.js', './x.js'],
      dinamicos: ['./lazy.js'],
    });
    // Vite minificado escribe import(`./x.js`); una plantilla con ${…} no es una ruta fija.
    expect(importsDe('const a=()=>import(`./sim-element.UW5.js`),b=n=>import(`./${n}.js`)').dinamicos).toEqual(['./sim-element.UW5.js']);
  });
  it('sigue el grafo estático y separa lo diferido', () => {
    const m = medirPagina(DIST, path.join(DIST, 'index.html'));
    expect(m.archivosJs.sort()).toEqual(['_astro/app.js', '_astro/chunk.js', '_astro/efecto.js']);
    expect(m.jsDiferido).toBeGreaterThan(0);
    expect(m.archivosCss).toEqual(['_astro/estilo.css']);
    const l = medirPagina(DIST, path.join(DIST, 'cursos', 'control', 'arranque', 'index.html'));
    expect(l.archivosJs.sort()).toEqual(m.archivosJs);
    const soloArchivos = medirPagina(DIST, path.join(DIST, 'a', 'index.html'));
    expect(soloArchivos.js).toBe(0);
    expect(l.css).toBeGreaterThan(m.css); // + <style> en línea
  });
  it('marca una lección que supera 25 KB de JS y un recurso inexistente', () => {
    const d = copiaTemporal(DIST);
    writeFileSync(path.join(d, '_astro', 'grande.js'), `export const x="${randomBytes(30 * 1024).toString('base64')}";`);
    const html = path.join(d, 'cursos', 'control', 'arranque', 'index.html');
    writeFileSync(html, readFileSync(html, 'utf8').replace('</body>', '<script type="module" src="/_astro/grande.js"></script></body>'));
    const r = revisarPresupuesto(d);
    expect(r.errores.some((e) => e.startsWith('/cursos/control/arranque/: JS'))).toBe(true);
    expect(r.errores.some((e) => e.includes('falta el recurso _astro/no-existe.js'))).toBe(true);
  });
});

describe('check-budget: entradas hostiles', () => {
  it('una URL mal codificada o fuera de dist cuenta como recurso que falta, sin lanzar', () => {
    const faltan: string[] = [];
    expect(archivoDeUrl(DIST, '/', '/_astro/%E0%A4%A.js', faltan)).toBeNull();
    expect(archivoDeUrl(DIST, '/', '/..%2f..%2fpackage.json', faltan)).toBeNull();
    expect(faltan).toEqual(['/_astro/%E0%A4%A.js (URL mal codificada)', '/..%2f..%2fpackage.json (fuera de dist)']);
    expect(archivoDeUrl(DIST, '/', 'https://example.com/x.js')).toBeNull();
    expect(archivoDeUrl(DIST, '/a/', '../_astro/app.js')).toBe(path.join(DIST, '_astro', 'app.js'));
    const d = copiaTemporal(DIST);
    const html = path.join(d, 'cursos', 'control', 'arranque', 'index.html');
    writeFileSync(html, readFileSync(html, 'utf8').replace('</body>', '<script type="module" src="/_astro/%E0%A4%A.js"></script></body>'));
    const r = revisarPresupuesto(d);
    expect(r.errores).toContain('/cursos/control/arranque/: falta el recurso /_astro/%E0%A4%A.js (URL mal codificada)');
  });
});

describe('informe-revisiones', () => {
  const filas = recolectarRevisiones(SITIO);
  it('recolecta todas las marcas con archivo, línea y retención', () => {
    expect(filas.map((f) => f.id).sort()).toEqual(['empieza-aqui-r01', 'm1-l02-r01', 'm1-l03-r02', 'm5-l03-r01']);
    const legal = filas.find((f) => f.id === 'empieza-aqui-r01')!;
    expect(legal).toMatchObject({ archivo: 'src/content/paginas/empieza-aqui.mdx', linea: 9, tipo: 'legal', severidad: 'alta', retiene: true, estadoContenido: 'generado' });
    expect(filas.find((f) => f.id === 'm1-l02-r01')?.retiene).toBe(false);
  });
  it('CSV con cabecera, comillas y sí/no', () => {
    const csv = aCsv(filas.filter((f) => f.id === 'm1-l02-r01'));
    const [cab, fila] = csv.trim().split('\r\n');
    expect(cab).toBe('archivo,línea,id,tipo,severidad,estado,confianza,ref,motivo,retiene,estado del contenido,revisado por,fecha,extracto');
    expect(fila).toContain('"CEN, Sección 310.16"');
    expect(fila).toContain(',no,generado,');
    expect(aCsv([], ';').startsWith('archivo;línea;')).toBe(true);
  });
  it('CSV sin inyección de fórmulas: celdas que empiezan por - + = @ van como texto', () => {
    const base = filas.find((f) => f.id === 'm1-l02-r01')!;
    const f = { ...base, ref: '+125 % según NEC 2008', motivo: '=HIPERVINCULO("x")', revisadoPor: '@Julio', extracto: '-F2 se ajusta a no más del 125 % de la corriente de placa' };
    const [, fila] = aCsv([f], ';').trim().split('\r\n');
    const celdas = fila!.split(';');
    expect(celdas).toContain(`"'+125 % según NEC 2008"`);
    expect(celdas).toContain(`"'=HIPERVINCULO(""x"")"`);
    expect(celdas).toContain(`"'@Julio"`);
    expect(celdas[celdas.length - 1]).toBe(`"'-F2 se ajusta a no más del 125 % de la corriente de placa"`);
    // Ninguna celda empieza (fuera de comillas) por un carácter de fórmula.
    expect(celdas.some((c) => /^[=+\-@]/.test(c))).toBe(false);
    // Los números (línea) no se tocan.
    expect(celdas[1]).toBe(String(base.linea));
  });
  it('Markdown con páginas retenidas, tabla de marcas y tablas sin verificar', () => {
    const md = aMarkdown(filas, tablasPendientes(SITIO), '18-11-2026');
    expect(md).toContain('# Informe de revisiones técnicas');
    expect(md).toContain('Generado el 18-11-2026 · 4 marcas');
    expect(md).toContain('- `src/content/paginas/empieza-aqui.mdx` (generado): empieza-aqui-r01 (legal, alta)');
    expect(md).toContain('| cen-310-16 | Ampacidades admisibles (extracto de prueba) | ley-de-ohm-y-potencia |');
  });
});

describe('aprobar', () => {
  it('fija o añade atributos sin tocar el resto de la etiqueta', () => {
    expect(fijarAtributo('<Revision id="a" estado="pendiente">', 'estado', 'aprobado')).toBe('<Revision id="a" estado="aprobado">');
    expect(fijarAtributo('<Revision id="a">', 'fecha', '2026-11-20')).toBe('<Revision id="a" fecha="2026-11-20">');
    expect(fijarAtributo('<Revision\n  id="a"\n  estado="pendiente"\n>', 'estado', 'aprobado')).toBe('<Revision\n  id="a"\n  estado="aprobado"\n>');
  });
  it('aprueba una marca, libera la página y lo refleja el informe', () => {
    const d = copiaTemporal(SITIO);
    const r = aprobarRevision('empieza-aqui-r01', d, { revisor: 'Julio Serrano', fecha: '2026-11-20' });
    expect(r.ok).toBe(true);
    expect(r.mensajes.join('\n')).toContain('ya no tiene marcas que retengan su publicación');
    const texto = readFileSync(path.join(d, 'src/content/paginas/empieza-aqui.mdx'), 'utf8');
    expect(texto).toContain('estado="aprobado"');
    expect(texto).toContain('revisadoPor="Julio Serrano" fecha="2026-11-20"');
    expect(texto).toContain('Este curso no sustituye la firma'); // el cuerpo no cambia
    const f = recolectarRevisiones(d).find((x) => x.id === 'empieza-aqui-r01')!;
    expect(f).toMatchObject({ estado: 'aprobado', retiene: false, revisadoPor: 'Julio Serrano', fecha: '2026-11-20' });
  });
  it('rechaza ids inexistentes, repetidos y valores peligrosos', () => {
    const d = copiaTemporal(SITIO);
    expect(aprobarRevision('no-existe-r01', d).ok).toBe(false);
    const f = path.join(d, 'src/content/paginas/empieza-aqui.mdx');
    writeFileSync(f, `${readFileSync(f, 'utf8')}\n<Revision id="m1-l02-r01" tipo="tabla" severidad="baja" estado="pendiente" motivo="copia">x</Revision>\n`);
    const r = aprobarRevision('m1-l02-r01', d);
    expect(r.ok).toBe(false);
    expect(r.mensajes[0]).toContain('repetido');
    expect(aprobarRevision('empieza-aqui-r01', d, { revisor: 'X" onload="y' }).ok).toBe(false);
    expect(aprobarRevision('empieza-aqui-r01', d, { fecha: '20-11-2026' }).ok).toBe(false);
  });
  it('--simular no escribe', () => {
    const d = copiaTemporal(SITIO);
    const f = path.join(d, 'src/content/paginas/empieza-aqui.mdx');
    const antes = readFileSync(f, 'utf8');
    expect(aprobarRevision('empieza-aqui-r01', d, { simular: true }).ok).toBe(true);
    expect(readFileSync(f, 'utf8')).toBe(antes);
  });
  it('verifica una tabla conservando el formato e informa de la calculadora', () => {
    const d = copiaTemporal(SITIO);
    const f = path.join(d, 'src/data/tablas/cen-310-16.json');
    const antes = readFileSync(f, 'utf8');
    const r = aprobarTabla('cen-310-16', d, { revisor: 'Julio Serrano', fecha: '2026-11-20' });
    expect(r.ok).toBe(true);
    const despues = readFileSync(f, 'utf8');
    expect(JSON.parse(despues)).toMatchObject({ verificado: true, verificadoPor: 'Julio Serrano', fechaVerificacion: '2026-11-20' });
    expect(despues.split('\n').length).toBe(antes.split('\n').length);
    expect(r.mensajes.join('\n')).toContain('ley-de-ohm-y-potencia');
    expect(aprobarTabla('no-existe', d).ok).toBe(false);
  });
});

describe('servidor estático de captura y fichas', () => {
  it('sirve dist en formato directory, redirige sin barra y no sale de la carpeta', async () => {
    const s = await servirEstatico(DIST);
    try {
      const a = await fetch(`${s.url}/a/`);
      expect(a.status).toBe(200);
      expect(a.headers.get('content-type')).toContain('text/html');
      expect(await a.text()).toContain('id="seccion"');
      expect((await fetch(`${s.url}/a`, { redirect: 'manual' })).status).toBe(301);
      expect((await fetch(`${s.url}/no-existe/`)).status).toBe(404);
      expect((await fetch(`${s.url}/_astro/app.js`)).headers.get('content-type')).toContain('javascript');
      expect((await fetch(`${s.url}/%2e%2e/%2e%2e/package.json`)).status).not.toBe(200);
    } finally {
      await s.cerrar();
    }
  });

  it('no sirve carpetas hermanas con el mismo prefijo («dist-secreto» junto a «dist»)', async () => {
    const { dist } = distConHermana();
    const s = await servirEstatico(dist);
    try {
      for (const ruta of ['/..%2fdist-secreto/x.txt', '/..%2Fdist-secreto/index.html', '/%2e%2e%2fdist-secreto/x.txt', '/..%5cdist-secreto/x.txt']) {
        const r = await fetch(`${s.url}${ruta}`);
        expect(r.status, ruta).not.toBe(200);
        expect(await r.text(), ruta).not.toContain('SECRETO');
      }
      expect((await fetch(`${s.url}/a/`)).status).toBe(200);
    } finally {
      await s.cerrar();
    }
  });

  it('fichas: detecta las publicadas y lee las páginas declaradas', () => {
    expect(fichasEnDist(DIST)).toEqual(['f01-formulas']);
    expect(paginasDeclaradas('<meta name="ficha:paginas" content="2">')).toBe(2);
    expect(paginasDeclaradas('<main data-paginas="1">')).toBe(1);
    expect(paginasDeclaradas('<main>')).toBeNull();
    expect(contarPaginasPdf(Buffer.from('<< /Type /Pages /Count 2 >> << /Type /Page >> << /Type /Page >>'))).toBe(2);
  });

  it('genera el PDF Carta de una ficha (si Chromium está instalado)', async (t) => {
    const { chromium } = await import('@playwright/test');
    if (!existsSync(chromium.executablePath())) t.skip();
    const d = copiaTemporal(DIST);
    const { hechas, fallos } = await generarFichas(d);
    expect(fallos).toEqual([]);
    expect(hechas).toHaveLength(1);
    expect(hechas[0]).toMatchObject({ slug: 'f01-formulas', paginas: 1, paginasDeclaradas: 1, avisos: [] });
    const pdf = readFileSync(path.join(d, 'recursos', 'fichas', 'f01-formulas.pdf'));
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    // Carta = 612 × 792 puntos
    expect(pdf.toString('latin1')).toMatch(/\/MediaBox\s*\[\s*0\s+0\s+612(?:\.0+)?\s+792(?:\.0+)?\s*\]/);
  }, 60_000);
});
