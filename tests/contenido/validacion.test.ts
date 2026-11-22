/**
 * Pruebas del validador (scripts/lib-validacion.ts) con el sitio de prueba de tests/contenido/fixtures/sitio.
 */
import { cpSync, existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  buscarProhibidos,
  cargarLadder,
  coincideFila,
  COMPONENTES_CONTRATO,
  contarPalabrasMdx,
  contarPalabrasTexto,
  crearContexto,
  detectarTipo,
  encontrarRaiz,
  errores,
  filasCandidatas,
  formatearInforme,
  normalizar,
  normalizarEscenario,
  normalizarParse,
  nombreYamlCorrecto,
  objetivoEnEsquema,
  RAIZ_REPO,
  SECCIONES_PLANTILLA,
  separarFrontmatter,
  validarArchivo,
  validarGlobal,
  validarRutas,
  type Contexto,
  type ResultadoArchivo,
} from '../../scripts/lib-validacion.ts';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const SITIO = path.join(AQUI, 'fixtures', 'sitio');
const L02 = 'src/content/cursos/01-fundamentos/02-ley-de-ohm';
const L03 = 'src/content/cursos/01-fundamentos/03-leccion-con-errores';

let ctx: Contexto;
beforeAll(() => {
  ctx = crearContexto(SITIO, { componentes: [...COMPONENTES_CONTRATO] });
});
const validar = (rel: string) => validarArchivo(path.join(SITIO, rel), ctx);
const errs = (r: ResultadoArchivo) => errores(r.hallazgos);
const tiene = (r: ResultadoArchivo, regla: string, texto: string | RegExp, nivel = 'error') =>
  r.hallazgos.some((h) => h.nivel === nivel && h.regla === regla && (typeof texto === 'string' ? h.mensaje.includes(texto) : texto.test(h.mensaje)));
const listado = (r: ResultadoArchivo) => r.hallazgos.map((h) => `${h.nivel} ${h.linea ?? '-'} [${h.regla}] ${h.mensaje}`).join('\n');
/** Línea (1-based) de la primera aparición de `aguja` en un archivo del sitio de prueba. */
const lineaDe = (rel: string, aguja: string) => {
  const t = readFileSync(path.join(SITIO, rel), 'utf8');
  const i = t.indexOf(aguja);
  if (i < 0) throw new Error(`«${aguja}» no está en ${rel}`);
  return t.slice(0, i).split('\n').length;
};
const temporales: string[] = [];
const copiaSitio = (prefijo: string) => {
  const d = mkdtempSync(path.join(tmpdir(), prefijo));
  temporales.push(d);
  cpSync(SITIO, d, { recursive: true });
  return d;
};
afterAll(() => {
  for (const d of temporales) rmSync(d, { recursive: true, force: true });
});

describe('detección de tipo por ruta', () => {
  it.each([
    ['src/content/cursos/05-control/modulo.mdx', 'modulo'],
    ['src/content/cursos/05-control/04-arranque/index.mdx', 'leccion'],
    ['src/content/cursos/05-control/04-arranque/quiz.yaml', 'quiz'],
    ['src/content/cursos/05-control/04-arranque/terminos-propuestos.yaml', 'terminos-propuestos'],
    ['src/content/cursos/05-control/04-arranque/img/m5-l04-f01.svg', 'svg'],
    ['src/content/practicas/p10-arranque/index.mdx', 'practica'],
    ['src/content/glosario/contactor.md', 'glosario'],
    ['src/content/fichas/f11-esquemas/index.mdx', 'ficha'],
    ['src/content/ejercicios/05-control/serie-b.mdx', 'ejercicio'],
    ['src/content/casos/ci-02-bombeo/index.mdx', 'caso'],
    ['src/content/simuladores/arranque-directo.mdx', 'simulador'],
    ['src/content/calculadoras/transformador.mdx', 'calculadora'],
    ['src/content/enlaces/normas.yaml', 'enlaces'],
    ['src/content/paginas/acerca.mdx', 'pagina'],
    ['src/data/tablas/cen-310-16.json', 'tabla'],
  ])('%s → %s', (ruta, tipo) => expect(detectarTipo(ruta)).toBe(tipo));

  it('no reconoce rutas fuera de las colecciones', () => {
    expect(detectarTipo('src/content/cursos/05-control/04-arranque/notas.mdx')).toBeNull();
    // src/content.config.ts solo carga «.yaml»
    expect(detectarTipo('src/content/cursos/05-control/04-arranque/quiz.yml')).toBeNull();
    expect(detectarTipo('src/content/enlaces/normas.yml')).toBeNull();
    expect(detectarTipo('src/content/ejercicios/05-control/serie-d.mdx')).toBeNull();
    expect(detectarTipo('README.md')).toBeNull();
  });

  it('encuentra la raíz de contenido de un archivo', () => {
    expect(encontrarRaiz(path.join(SITIO, L02, 'index.mdx'))).toBe(SITIO);
    expect(encontrarRaiz(path.join(RAIZ_REPO, 'src/content/paginas/acerca.mdx'))).toBe(RAIZ_REPO);
  });
});

describe('utilidades', () => {
  it('separa el frontmatter conservando la numeración de líneas', () => {
    const t = '---\na: 1\nb: 2\n---\n\n## Hola\n';
    const s = separarFrontmatter(t);
    expect(s.yaml).toBe('a: 1\nb: 2');
    expect(s.fuente.split('\n').length).toBe(t.split('\n').length);
    expect(s.fuente.split('\n')[5]).toBe('## Hola');
  });

  it('cuenta palabras de prosa sin código ni matemáticas', () => {
    expect(contarPalabrasTexto('La corriente de 12,5 A circula.')).toBe(6);
    const mdx = '---\na: 1\n---\n\nUna dos tres $x^2 + y$ cuatro.\n\n```\ncodigo que no cuenta\n```\n\n<Nota tipo="dato">cinco seis</Nota>\n';
    expect(contarPalabrasMdx(mdx)).toBe(6);
  });

  it('normaliza títulos (sin acentos ni signos)', () => {
    expect(normalizar('¿Por qué importa?')).toBe('por que importa');
    expect(normalizar('  Ahora   tú ')).toBe('ahora tu');
  });

  it('comprueba objetivos de falla contra el texto del esquema', () => {
    const esq = 'K1 = contactor\nS1 = pulsador "Paro"\nvia: S1[11-12] {3} K1';
    expect(objetivoEnEsquema('K1', esq)).toBe(true);
    expect(objetivoEnEsquema('S1:11-12', esq)).toBe(true);
    expect(objetivoEnEsquema('{3}', esq)).toBe(true);
    expect(objetivoEnEsquema('L2', esq)).toBe(true);
    expect(objetivoEnEsquema('S1:13-14', esq)).toBe(false);
    expect(objetivoEnEsquema('K2', esq)).toBe(false);
    expect(objetivoEnEsquema('{9}', esq)).toBe(false);
  });

  it('normaliza las respuestas del motor ladder', () => {
    expect(normalizarParse({ programa: { vias: [] }, errores: [{ linea: 2, columna: 3, mensaje: 'x' }] }).errores).toEqual([{ linea: 2, columna: 3, mensaje: 'x' }]);
    expect(normalizarParse({ errores: [{ linea: 1, columna: 1, mensaje: 'a', nivel: 'aviso' }] }).avisos).toHaveLength(1);
    expect(normalizarParse({ devices: {}, vias: [] }).programa).toEqual({ devices: {}, vias: [] });
    expect(normalizarEscenario(true)).toEqual({ ok: true, detalles: [] });
    expect(normalizarEscenario({ ok: false, fallos: [{ paso: 2, mensaje: 'K1 debía estar energizado' }] })).toEqual({ ok: false, detalles: ['paso 2: K1 debía estar energizado'] });
    expect(normalizarEscenario({ fallos: [] }).ok).toBe(true);
    // Forma real de src/lib/ladder/escenarios.ts
    const real = {
      ok: false,
      errores: [],
      pasos: [
        { n: 1, accion: 'pulsar S2', ok: true, comprobaciones: [{ ok: true, mensaje: 'bien' }] },
        { n: 2, accion: 'soltar S2', ok: false, comprobaciones: [{ ok: false, mensaje: '-K1: se esperaba «energizado», pero está «desenergizado».' }] },
      ],
    };
    expect(normalizarEscenario(real)).toEqual({ ok: false, detalles: ['paso 2 («soltar S2»): -K1: se esperaba «energizado», pero está «desenergizado».'] });
  });
});

describe('adaptador del motor de escenarios (src/lib/ladder/escenarios.ts)', () => {
  it('ejecuta escenarios reales sobre una netlist de prueba del agente C', async (t) => {
    const ladder = await cargarLadder();
    const testing = path.join(RAIZ_REPO, 'src', 'lib', 'ladder', 'testing.ts');
    if (!ladder.ejecutarEscenario || !existsSync(testing)) t.skip();
    const mod = (await import(pathToFileURL(testing).href)) as { arranqueDirecto?: () => unknown };
    if (typeof mod.arranqueDirecto !== 'function') t.skip();
    const n = mod.arranqueDirecto!();
    const bien = {
      id: 'e1',
      pasos: [
        { accion: 'pulsar S2', espera: { K1: true } },
        { accion: 'soltar S2', espera: { K1: true } },
        { accion: 'pulsar S1', espera: { K1: false } },
      ],
    };
    expect(await ladder.ejecutarEscenario!(n, bien, {})).toEqual({ ok: true, detalles: [] });
    const mal = await ladder.ejecutarEscenario!(n, { id: 'e2', pasos: [{ accion: 'pulsar S2', espera: { K1: false } }] }, {});
    expect(mal.ok).toBe(false);
    expect(mal.detalles[0]).toMatch(/^paso 1 \(«pulsar S2»\): /);
    const estatico = ladder.validarEscenario?.(n, { id: 'e3', pasos: [{ accion: 'pulsar S9' }] }, {}) ?? [];
    if (ladder.validarEscenario) expect(estatico.join(' ')).toContain('S9');
  });
});

describe('textos prohibidos', () => {
  const reglas = (t: string) => buscarProhibidos(t).map((h) => `${h.nivel}:${h.regla}`);
  it('NT-01-2008 solo junto a «derogada»', () => {
    expect(reglas('Aplica la NT-01-2008 en el taller.')).toContain('error:nt-01-2008');
    expect(reglas('La NT-01-2008 está derogada; hoy rige la NT-04-2023.')).toEqual([]);
  });
  it('«Artículo» junto al CEN', () => {
    expect(reglas('Según el Artículo 430 del CEN, el motor…')).toContain('error:articulo-cen');
    expect(reglas('LOPCYMAT, artículo 59.')).toEqual([]);
    expect(reglas('CEN, Sección 430.32(A)(1)')).toEqual([]);
  });
  it('menciones a IA', () => {
    expect(reglas('Lo hizo una IA.')).toContain('error:ia');
    expect(reglas('Hecho con ChatGPT o Claude.')).toEqual(['error:ia', 'error:ia']);
    expect(reglas('Usa inteligencia artificial.')).toContain('error:ia');
    expect(reglas('MEDIA TENSIÓN y VÍA 3; la Ia de arranque.')).toEqual([]);
  });
  it('menciones a IA: variantes con puntos, siglas en inglés y nombres de productos', () => {
    const hs = buscarProhibidos('Texto de I.A. aquí. También uso de A.I. y del modelo GPT y Gemini y Copilot.');
    expect(hs.map((h) => h.regla)).toEqual(['ia', 'ia', 'ia', 'ia', 'ia']);
    expect(hs.map((h) => /«([^«»]+)»$/.exec(h.mensaje)?.[1]).sort()).toEqual(['A.I.', 'Copilot', 'GPT', 'Gemini', 'I.A.']);
    expect(reglas('La I. A. y la A. I.')).toEqual(['error:ia', 'error:ia']);
    expect(reglas('Con GPT-4, GPT4o, Bard o un LLM.')).toEqual(['error:ia', 'error:ia', 'error:ia', 'error:ia']);
    // Sin falsos positivos del oficio: entrada analógica «AI» de un PLC, la llama del arco, siglas más largas.
    expect(reglas('El módulo AI del PLC; la llama del arco; norma A.I.S. y Anexo x.I.A.')).toEqual([]);
  });
  it('«generado por»: error si describe el contenido, aviso en física', () => {
    expect(reglas('Este contenido fue generado por un asistente.')).toEqual(['error:generado-por']);
    expect(reglas('El campo magnético generado por la bobina.')).toEqual(['aviso:generado-por']);
  });
  it('informa la línea', () => {
    expect(buscarProhibidos('uno\ndos\nNT-01-2008 vigente')[0]?.linea).toBe(3);
  });
});

describe('plantilla de lección', () => {
  it('SECCIONES_PLANTILLA coincide con docs/escritura/plantilla-leccion.mdx', () => {
    const t = readFileSync(path.join(RAIZ_REPO, 'docs/escritura/plantilla-leccion.mdx'), 'utf8');
    const h2 = [...t.matchAll(/^## (.+)$/gm)].map((m) => normalizar(m[1]!));
    const fijas = SECCIONES_PLANTILLA.map((s) => normalizar(s.titulo));
    for (const f of fijas) expect(h2, `falta «${f}» en la plantilla`).toContain(f);
    const orden = h2.filter((h) => fijas.includes(h));
    expect(orden).toEqual(fijas);
  });
});

describe('lección y quiz correctos', () => {
  it('la lección completa no tiene errores', async () => {
    const r = await validar(`${L02}/index.mdx`);
    expect(errs(r), listado(r)).toEqual([]);
    expect(r.tipo).toBe('leccion');
    expect(r.estado).toBe('generado');
    expect(tiene(r, 'palabras', /se esperan 1400–2600/, 'aviso')).toBe(true);
  });

  it('el quiz correcto no tiene errores', async () => {
    const r = await validar(`${L02}/quiz.yaml`);
    expect(errs(r), listado(r)).toEqual([]);
  });

  it('la figura SVG cumple las reglas', async () => {
    const r = await validar(`${L02}/img/m1-l02-f01.svg`);
    expect(r.hallazgos, listado(r)).toEqual([]);
  });

  it('una tabla bien formada y el módulo no tienen errores', async () => {
    expect(errs(await validar('src/data/tablas/cen-310-16.json'))).toEqual([]);
    expect(errs(await validar('src/content/cursos/01-fundamentos/modulo.mdx'))).toEqual([]);
  });
});

describe('lección con errores', () => {
  let r: ResultadoArchivo;
  beforeAll(async () => {
    r = await validar(`${L03}/index.mdx`);
  });
  it.each([
    ['encabezado', 'no uses encabezados «# »'],
    ['ia', 'ChatGPT'],
    ['ia', 'inteligencia artificial'],
    ['nt-01-2008', 'NT-01-2008'],
    ['articulo-cen', 'Artículo'],
    ['pendiente', 'no puede quedar en contenido «generado»'],
    ['verificar', '«1500/120» = 12.5 pero el texto dice 13'],
    ['revision', 'formato incorrecto'],
    ['revision', 'tipo «opinion» inválido'],
    ['revision', 'severidad «altisima» inválida'],
    ['revision-lectura', 'm1-l03-r02'],
    ['tabla', 'no tiene la fila «8 AWG»'],
    ['tabla', 'está vacía'],
    ['tabla', 'la tabla «no-existe» no existe'],
    ['tabla', /la fila «14 awg» es ambigua.*«tabla-mala»/],
    ['tabla', /la fila «12 AWG» es ambigua.*«tabla-con-clave».*«12 AWG · cobre», «12 AWG · aluminio»/],
    ['tabla', /la fila «10 AWG cobre» es ambigua.*por «clave»/],
    ['tabla', 'fila="14 AWG" no es ninguna clave (solo coincide por la 1.ª columna «calibre»). Usa fila="14 AWG cobre"'],
    ['figura', '<Figura src="./figuras/m1-l03-f05.svg">: la figura debe estar en una carpeta img/'],
    ['figura', /<Figura src="\.\/img\/m1-l03-f06\.svg">: el build rechaza este SVG: .*javascript:/],
    ['figura', /<Figura src="\.\/img\/m1-l03-f01\.svg">: el build rechaza este SVG: .*<script/],
    ['figura', 'el archivo no existe'],
    ['figura', 'se repite en src/content'],
    ['componente', '<Inventado> no existe'],
    ['componente', '<Seguridad nivel="mortal">'],
    ['katex', 'fraccion'],
    ['seccion', '«## ¿Por qué importa?»'],
    ['seccion', 'no hay bloques de concepto'],
    ['quiz', 'falta <Autoevaluacion />'],
    ['quiz', '5 preguntas (se esperan 6–8)'],
    ['quiz', 'de repaso'],
    ['referencia', 'la lección M1-L09 no existe'],
    ['referencia', 'no existe simulador «no-existe»'],
  ])('[%s] %s', (regla, texto) => {
    expect(tiene(r, regla, texto), listado(r)).toBe(true);
  });
  it('<ValorTabla> válidos en una tabla con «clave»: clave exacta, fila compuesta y lista', () => {
    const rel = `${L03}/index.mdx`;
    for (const aguja of ['fila="12 AWG cobre"', 'fila="12 AWG · aluminio"', "fila={['12 AWG', 'cobre']}"]) {
      const l = lineaDe(rel, aguja);
      expect(r.hallazgos.filter((h) => h.linea === l), `${aguja}\n${listado(r)}`).toEqual([]);
    }
  });
  it('cada <ValorTabla> ambiguo da UN solo error (el del componente), sin duplicados', () => {
    for (const aguja of ['fila="12 AWG" columna="maximo_a"', 'fila="14 awg"']) {
      const l = lineaDe(`${L03}/index.mdx`, aguja);
      expect(r.hallazgos.filter((h) => h.linea === l && h.nivel === 'error'), listado(r)).toHaveLength(1);
    }
  });
  it('avisos: palabras, «generado por» de física, coma decimal, glosario', () => {
    expect(tiene(r, 'generado-por', 'generado por', 'aviso')).toBe(true);
    expect(tiene(r, 'numero-con-punto', '12.5 A', 'aviso')).toBe(true);
    expect(tiene(r, 'glosario', 'termino-inexistente', 'aviso')).toBe(true);
  });
  it('una marca mal leída por el lector de retención no retiene: por eso es error', () => {
    expect(r.hallazgos.some((h) => h.nivel === 'info' && h.regla === 'retencion')).toBe(false);
    expect(tiene(r, 'revision-lectura', 'se lee distinto en la retención')).toBe(true);
  });
  it('da números de línea', () => {
    const h = r.hallazgos.find((x) => x.regla === 'encabezado');
    expect(h?.linea).toBe(15);
  });
});

describe('quiz con errores', () => {
  let r: ResultadoArchivo;
  beforeAll(async () => {
    r = await validar(`${L03}/quiz.yaml`);
  });
  it.each([
    ['verificar', '«1500/100» = 15 pero respuesta.valor = 12.5'],
    ['verificar', 'sin verificar'],
    ['quiz', 'candidato «K7:13-14» no existe'],
    ['katex', 'fraccion'],
    ['quiz', 'elementos repetidos'],
    ['referencia', 'repasoDe M1-L09 no existe'],
    ['esquema', 'enunciado'],
  ])('[%s] %s', (regla, texto) => {
    expect(tiene(r, regla, texto), listado(r)).toBe(true);
  });
  it('la línea del error de verificar apunta a la expresión', () => {
    expect(r.hallazgos.find((h) => h.mensaje.includes('1500/100'))?.linea).toBe(6);
  });
});

describe('otros tipos de contenido', () => {
  it('práctica con error de sintaxis MDX (línea y pista)', async () => {
    const r = await validar('src/content/practicas/p01-medicion-segura/index.mdx');
    const h = r.hallazgos.find((x) => x.regla === 'mdx');
    expect(h?.linea).toBe(12);
    expect(h?.mensaje).toContain('menor que');
  });

  it('serie de ejercicios: verificar y atributos', async () => {
    const r = await validar('src/content/ejercicios/01-fundamentos/serie-a.mdx');
    expect(tiene(r, 'verificar', 'EJ-M1-002')).toBe(true);
    expect(tiene(r, 'ejercicio', 'no corresponde al módulo 1')).toBe(true);
    expect(tiene(r, 'ejercicio', 'dificultad')).toBe(true);
    expect(tiene(r, 'ejercicio', 'tipo «adivinanza»')).toBe(true);
    expect(tiene(r, 'ejercicio', 'sin <Solucion>')).toBe(true);
    expect(r.hallazgos.some((h) => h.mensaje.includes('EJ-M1-001'))).toBe(false);
  });

  it('tabla con metadatos y claves incorrectos', async () => {
    const r = await validar('src/data/tablas/tabla-mala.json');
    for (const t of ['debe coincidir con el nombre', '«seccion» vacío', 'no es una columna', 'requiere verificadoPor', 'requiere fechaVerificacion'])
      expect(tiene(r, 'tabla', t), listado(r)).toBe(true);
    expect(tiene(r, 'tabla', 'añade un campo «clave»', 'aviso'), listado(r)).toBe(true);
  });

  it('enlaces: url repetida, código de lección inválido', async () => {
    const r = await validar('src/content/enlaces/normas.yaml');
    expect(tiene(r, 'enlaces', 'url repetida')).toBe(true);
    expect(tiene(r, 'esquema', 'Código de lección')).toBe(true);
  });

  it('SVG con enlace javascript: (lo rechaza el build) y SVG fuera de img/', async () => {
    const js = await validar(`${L03}/img/m1-l03-f06.svg`);
    expect(tiene(js, 'svg', 'javascript: no permitido'), listado(js)).toBe(true);
    expect(errs(js).find((h) => h.mensaje.includes('javascript:'))?.linea).toBe(3);
    const fuera = await validar(`${L03}/figuras/m1-l03-f05.svg`);
    expect(tiene(fuera, 'svg', 'no está en una carpeta img/', 'aviso'), listado(fuera)).toBe(true);
    expect(errs(fuera)).toEqual([]);
  });

  it('SVG con script, sin title ni role y colores fuera de paleta', async () => {
    const r = await validar(`${L03}/img/m1-l03-f01.svg`);
    expect(tiene(r, 'svg', '<script>')).toBe(true);
    expect(tiene(r, 'svg', 'role="img"', 'aviso')).toBe(true);
    expect(tiene(r, 'svg', '#ff0000', 'aviso')).toBe(true);
    expect(tiene(r, 'svg', '300 de ancho', 'aviso')).toBe(true);
  });

  it('página con marca legal alta: retenida, sin errores', async () => {
    const r = await validar('src/content/paginas/empieza-aqui.mdx');
    expect(errs(r), listado(r)).toEqual([]);
    expect(tiene(r, 'retencion', 'empieza-aqui-r01', 'info')).toBe(true);
  });

  it('simulador: objetivo de falla inexistente', async () => {
    const r = await validar('src/content/simuladores/arranque-directo.mdx');
    expect(tiene(r, 'simulador', 'el objetivo «K9» no existe')).toBe(true);
    expect(errs(r)).toHaveLength(1);
  });

  it('glosario: frontmatter y fórmula válidos', async () => {
    expect(errs(await validar('src/content/glosario/ley-de-ohm.md'))).toEqual([]);
  });

  it('componente fuera de la lista configurada', async () => {
    const c = crearContexto(SITIO, { componentes: ['Comprueba'] });
    const r = await validarArchivo(path.join(SITIO, L02, 'index.mdx'), c);
    expect(tiene(r, 'componente', '<Formula> no existe')).toBe(true);
  });
});

describe('<ValorTabla>: misma búsqueda que el componente (src/lib/markdown/tablas.ts)', () => {
  const tabla = JSON.parse(readFileSync(path.join(SITIO, 'src/data/tablas/tabla-con-clave.json'), 'utf8')) as Record<string, unknown>;
  const valor = (fila: Parameters<typeof filasCandidatas>[1]) => filasCandidatas(tabla, fila).usadas.map((f) => f['maximo_a']);
  it('clave → primera columna → fila compuesta', () => {
    expect(filasCandidatas(tabla, '12 AWG cobre')).toMatchObject({ criterio: 'clave', conClave: true, primera: 'calibre' });
    expect(valor('12 AWG cobre')).toEqual([20]);
    expect(valor('12 awg  ALUMINIO')).toEqual([15]);
    // Por la 1.ª columna «12 AWG» es cobre Y aluminio: el componente lanza (nunca toma la primera, 15 A de aluminio).
    expect(filasCandidatas(tabla, '12 AWG')).toMatchObject({ criterio: 'primera' });
    expect(valor('12 AWG')).toEqual([20, 15]);
    expect(filasCandidatas(tabla, '12 AWG · cobre')).toMatchObject({ criterio: 'compuesta' });
    expect(valor('12 AWG · aluminio')).toEqual([15]);
    expect(valor(['12 AWG', 'cobre'])).toEqual([20]);
    expect(valor(['12 AWG'])).toEqual([20, 15]);
    expect(valor('10 AWG cobre')).toEqual([30, 35]);
    expect(filasCandidatas(tabla, '8 AWG')).toMatchObject({ criterio: 'ninguno', usadas: [] });
  });
  it('compara números como el componente (0.5 == «0,5»)', () => {
    expect(coincideFila(0.5, '0,5')).toBe(true);
    expect(coincideFila(0.5, '0.5')).toBe(true);
    expect(coincideFila('4–6', '4-6')).toBe(true);
    expect(coincideFila(5, '5 AWG')).toBe(false);
    expect(coincideFila(null, '')).toBe(false);
  });
  it('caso del revisor: copia de cen-240-4-d con «clave» única y fila="12 AWG" no pasa la validación', async () => {
    const real = JSON.parse(readFileSync(path.join(RAIZ_REPO, 'src/data/tablas/cen-240-4-d.json'), 'utf8')) as { columnas: { id: string }[]; filas: Record<string, unknown>[] };
    const ids = real.columnas.map((c) => c.id);
    const repetidas = real.filas.filter((f) => String(f[ids[0]!]).trim() === '12 AWG');
    expect(repetidas.length, 'cen-240-4-d.json ya no repite «12 AWG» en la 1.ª columna: revisa este caso').toBeGreaterThan(1);
    const d = copiaSitio('qa-valortabla-');
    // «clave» única por fila: valores de todas las columnas de texto («12 AWG cobre», «12 AWG aluminio»…)
    const clave = (f: Record<string, unknown>) => ids.map((k) => f[k]).filter((v) => typeof v === 'string').join(' ');
    const prueba = { ...real, id: 'prueba-240', filas: real.filas.map((f) => ({ clave: clave(f), ...f })) };
    expect(new Set(prueba.filas.map((f) => f.clave)).size).toBe(prueba.filas.length);
    writeFileSync(path.join(d, 'src/data/tablas/prueba-240.json'), JSON.stringify(prueba, null, 2));
    const col = ids[ids.length - 1]!;
    const lec = path.join(d, L02, 'index.mdx');
    writeFileSync(lec, `${readFileSync(lec, 'utf8')}\n<ValorTabla tabla="prueba-240" fila="12 AWG" columna="${col}" />\n`);
    const c = crearContexto(d, { componentes: [...COMPONENTES_CONTRATO] });
    const res = await validarArchivo(lec, c);
    const e = errores(res.hallazgos).filter((h) => h.regla === 'tabla');
    expect(e, listado(res)).toHaveLength(1);
    expect(e[0]!.mensaje).toMatch(/fila «12 AWG» es ambigua/);
  });
});

describe('YAML de contenido: solo «.yaml» (src/content.config.ts no carga «.yml»)', () => {
  it('nombre correcto', () => {
    expect(nombreYamlCorrecto('src/content/cursos/05-control/04-arranque/quiz.yml')).toBe('quiz.yaml');
    expect(nombreYamlCorrecto('src/content/cursos/05-control/04-arranque/terminos-propuestos.YML')).toBe('terminos-propuestos.yaml');
    expect(nombreYamlCorrecto('src/content/enlaces/normas.yml')).toBe('normas.yaml');
    expect(nombreYamlCorrecto('src/content/cursos/05-control/04-arranque/quiz.yaml')).toBeNull();
    expect(nombreYamlCorrecto('src/content/cursos/05-control/04-arranque/notas.yml')).toBeNull();
  });
  it('una lección con quiz.yml no pasa (ni el archivo ni la lección)', async () => {
    const d = copiaSitio('qa-yml-');
    renameSync(path.join(d, L02, 'quiz.yaml'), path.join(d, L02, 'quiz.yml'));
    const inf = await validarRutas([path.join(d, L02)], { raiz: d, componentes: [...COMPONENTES_CONTRATO] });
    const de = (n: string) => inf.resultados.find((x) => x.relativo === `${L02}/${n}`)!;
    expect(tiene(de('quiz.yml'), 'ruta', 'Astro solo carga archivos «.yaml»: renombra quiz.yml a quiz.yaml'), listado(de('quiz.yml'))).toBe(true);
    expect(tiene(de('index.mdx'), 'quiz', 'hay «quiz.yml», pero Astro solo carga «quiz.yaml»'), listado(de('index.mdx'))).toBe(true);
    expect(formatearInforme(inf).errores).toBeGreaterThanOrEqual(2);
  });
});

describe('consistencia global del sitio de prueba', () => {
  it('detecta duplicados y referencias rotas', () => {
    const g = validarGlobal(ctx);
    const hay = (regla: string, t: string) => g.some((h) => h.regla === regla && h.mensaje.includes(t));
    expect(hay('glosario', '«ley de ohm» está en varias entradas')).toBe(true);
    expect(hay('figura', 'm1-l03-f01.svg se repite')).toBe(true);
    expect(hay('referencia', 'M1-L09')).toBe(true);
    expect(g.some((h) => h.regla === 'ids-globales')).toBe(false);
  });

  it('valida una carpeta completa y formatea el informe', async () => {
    const inf = await validarRutas([path.join(SITIO, 'src')], { raiz: SITIO, componentes: [...COMPONENTES_CONTRATO], global: true });
    expect(inf.resultados.length).toBeGreaterThanOrEqual(18);
    const { texto, errores: n } = formatearInforme(inf, { color: false });
    expect(n).toBeGreaterThan(0);
    expect(texto).toMatch(/✖ \d+ archivo\(s\) · \d+ error\(es\)/);
    expect(texto).toContain('✔ src/content/cursos/01-fundamentos/02-ley-de-ohm/index.mdx');
  });
});
