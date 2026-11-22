import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { comaEnTexto, decimalesEscritos, dentroDeTolerancia, ESPACIO_MILES, formatearNumero, leerNumero, parsearTolerancia } from './numeros.ts';
import { contieneBloques, dividirAntesDe, escaparHtml, nuevoId, slugTexto } from './html.ts';
import { buscarValorTabla, type DatosTabla } from './tablas.ts';
import { aislarCss, buscarSvg, decodificarEntidades, prepararSvg } from './svg-inline.ts';

const M = ESPACIO_MILES;

describe('numeros', () => {
  it('leerNumero acepta coma, punto, signo, espacios y unidad', () => {
    expect(leerNumero('6,25')).toBe(6.25);
    expect(leerNumero('6.25')).toBe(6.25);
    expect(leerNumero(' 25 A ')).toBe(25);
    expect(leerNumero('−3,5')).toBe(-3.5);
    expect(leerNumero('+2')).toBe(2);
    expect(leerNumero('0,85 %')).toBe(0.85);
    expect(leerNumero(',5')).toBe(0.5);
    expect(leerNumero('12.')).toBe(12);
    expect(leerNumero('1.234,5')).toBe(1234.5);
    expect(leerNumero('1,234.5')).toBe(1234.5);
    expect(leerNumero('1.000.000')).toBe(1000000);
    expect(leerNumero(`13${M}800`)).toBe(13800);
    expect(leerNumero(7)).toBe(7);
  });
  it('leerNumero rechaza lo que no es número', () => {
    for (const s of ['', 'abc', '-', '1,2.3,4', 'A25', '--3', null, undefined]) expect(leerNumero(s as string)).toBeNull();
    expect(leerNumero(Number.NaN)).toBeNull();
  });
  it('formatearNumero usa coma y espacio fino de miles desde 5 cifras', () => {
    expect(formatearNumero(12.5)).toBe('12,5');
    expect(formatearNumero(1800)).toBe('1800');
    expect(formatearNumero(13800)).toBe(`13${M}800`);
    expect(formatearNumero(1234567.25)).toBe(`1${M}234${M}567,25`);
    expect(formatearNumero(0.1 + 0.2)).toBe('0,3');
    expect(formatearNumero(-0)).toBe('0');
    expect(formatearNumero(6.25, { decimales: 1 })).toBe('6,3');
    expect(formatearNumero(-4.5)).toBe('-4,5');
    expect(formatearNumero(0.0000005)).toBe('0,0000005');
  });
  it('leerNumero(formatearNumero(x)) ≈ x', () => {
    fc.assert(
      fc.property(fc.double({ min: -1e9, max: 1e9, noNaN: true }), (x) => {
        const y = leerNumero(formatearNumero(x));
        return y !== null && Math.abs(y - x) <= Math.abs(x) * 1e-9 + 1e-9;
      }),
    );
  });
  it('dentroDeTolerancia', () => {
    expect(dentroDeTolerancia(6.3, 6.25, { abs: 0.05 })).toBe(true);
    expect(dentroDeTolerancia(6.31, 6.25, { abs: 0.05 })).toBe(false);
    expect(dentroDeTolerancia(12.7, 12.5)).toBe(true); // 2 % por defecto
    expect(dentroDeTolerancia(12.8, 12.5)).toBe(false);
    expect(dentroDeTolerancia(0, 0, { rel: 0.01 })).toBe(true);
  });
  it('parsearTolerancia', () => {
    expect(parsearTolerancia('0.05')).toEqual({ abs: 0.05 });
    expect(parsearTolerancia('0,1')).toEqual({ abs: 0.1 });
    expect(parsearTolerancia(0.2)).toEqual({ abs: 0.2 });
    expect(parsearTolerancia('2 %')).toEqual({ rel: 0.02 });
    expect(parsearTolerancia(undefined)).toEqual({ rel: 0.02 });
    expect(parsearTolerancia({ rel: 0.01 })).toEqual({ rel: 0.01 });
    expect(() => parsearTolerancia('x')).toThrow();
  });
  it('decimalesEscritos sigue la lectura de leerNumero', () => {
    expect(decimalesEscritos('6.25')).toBe(2);
    expect(decimalesEscritos('6.20')).toBe(2);
    expect(decimalesEscritos('6,25 A')).toBe(2);
    expect(decimalesEscritos('1.234,5')).toBe(1);
    expect(decimalesEscritos('1,234.56')).toBe(2);
    expect(decimalesEscritos('1.000.000')).toBe(0);
    expect(decimalesEscritos('12')).toBe(0);
    expect(decimalesEscritos('12.')).toBe(0);
    expect(decimalesEscritos(6.25)).toBeUndefined();
    expect(decimalesEscritos(undefined)).toBeUndefined();
  });
  it('comaEnTexto', () => {
    expect(comaEnTexto('0.5')).toBe('0,5');
    expect(comaEnTexto('12 AWG')).toBe('12 AWG');
  });
});

describe('html', () => {
  it('contieneBloques distingue bloque de línea', () => {
    expect(contieneBloques('texto <strong>x</strong> <span class="katex">y</span>')).toBe(false);
    expect(contieneBloques('<p>x</p>')).toBe(true);
    expect(contieneBloques('<svg><path d=""/></svg>')).toBe(false);
    expect(contieneBloques('<ul><li>x</li></ul>')).toBe(true);
    expect(contieneBloques(undefined)).toBe(false);
  });
  it('escaparHtml, slugTexto, nuevoId, dividirAntesDe', () => {
    expect(escaparHtml(`<a "b" & 'c'>`)).toBe('&lt;a &quot;b&quot; &amp; &#39;c&#39;&gt;');
    expect(slugTexto('Corriente de un calentador (1500 W) – fácil')).toBe('corriente-de-un-calentador-1500-w-facil');
    expect(nuevoId('t')).not.toBe(nuevoId('t'));
    expect(dividirAntesDe('<p>a</p><details data-x>b</details>', /<details\b/)).toEqual(['<p>a</p>', '<details data-x>b</details>']);
    expect(dividirAntesDe('<p>a</p>', /<details\b/)).toEqual(['<p>a</p>', '']);
  });
});

describe('tablas', () => {
  const tabla: DatosTabla = {
    titulo: 'Ampacidad',
    columnas: [
      { id: 'calibre', titulo: 'Calibre' },
      { id: 'cu75', titulo: 'Cobre 75 °C', unidad: 'A' },
      { id: 'fac', titulo: 'Factor' },
    ],
    filas: [
      { calibre: '14 AWG', cu75: 20, fac: 0.5 },
      { calibre: '12 AWG', cu75: 25, fac: null },
      { calibre: '4–6', cu75: 80, fac: '0.8' },
      { clave: 'especial', calibre: '1/0 AWG', cu75: 150, fac: 1 },
      { calibre: 250, cu75: 255, fac: 1 },
    ],
    verificado: false,
  };
  it('busca por primera columna o por clave y formatea con coma', () => {
    expect(buscarValorTabla(tabla, { tabla: 't', fila: '12 AWG', columna: 'cu75' }).texto).toBe('25');
    expect(buscarValorTabla(tabla, { tabla: 't', fila: '14 awg', columna: 'fac' }).texto).toBe('0,5');
    expect(buscarValorTabla(tabla, { tabla: 't', fila: '4-6', columna: 'fac' }).texto).toBe('0,8');
    expect(buscarValorTabla(tabla, { tabla: 't', fila: 'especial', columna: 'cu75' }).valor).toBe(150);
    expect(buscarValorTabla(tabla, { tabla: 't', fila: '250', columna: 'cu75' }).valor).toBe(255);
    expect(buscarValorTabla(tabla, { tabla: 't', fila: 250, columna: 'cu75' }).verificado).toBe(false);
  });
  it('errores claros', () => {
    expect(() => buscarValorTabla(undefined, { tabla: 'no', fila: '1', columna: 'c' })).toThrow(/no existe la tabla «no»/);
    expect(() => buscarValorTabla(tabla, { tabla: 't', fila: '12 AWG · cobre · x · y', columna: 'cu75' })).toThrow(/4 partes y la tabla solo 3 columnas/);
    expect(() => buscarValorTabla(tabla, { tabla: 't', fila: '12 AWG · ', columna: 'cu75' })).toThrow(/parte vacía/);
    expect(() => buscarValorTabla(tabla, { tabla: 't', fila: '12 AWG', columna: 'al90' })).toThrow(/no tiene la columna «al90»/);
    expect(() => buscarValorTabla(tabla, { tabla: 't', fila: '10 AWG', columna: 'cu75' })).toThrow(/no tiene la fila «10 AWG»/);
    expect(() => buscarValorTabla(tabla, { tabla: 't', fila: '12 AWG', columna: 'fac' })).toThrow(/está vacía/);
  });
});

describe('tablas con la primera columna repetida', () => {
  // Como cen-240-4-d (calibre, material) y cen-cap9-tabla-5 (tipo, calibre): sin «clave».
  const t240: DatosTabla = {
    titulo: 'Protección de conductores pequeños',
    columnas: [
      { id: 'calibre', titulo: 'Calibre' },
      { id: 'material', titulo: 'Material' },
      { id: 'maximo_a', titulo: 'Máximo', unidad: 'A' },
    ],
    filas: [
      { calibre: '14 AWG', material: 'cobre', maximo_a: 15 },
      { calibre: '12 AWG', material: 'aluminio', maximo_a: 15 },
      { calibre: '12 AWG', material: 'cobre', maximo_a: 20 },
      { calibre: '10 AWG', material: 'aluminio', maximo_a: 25 },
      { calibre: '10 AWG', material: 'cobre', maximo_a: 30 },
    ],
    verificado: true,
  };
  const t5: DatosTabla = {
    titulo: 'Dimensiones de conductores aislados',
    columnas: [
      { id: 'tipo', titulo: 'Tipo' },
      { id: 'calibre', titulo: 'Calibre' },
      { id: 'area_mm2', titulo: 'Área', unidad: 'mm²' },
    ],
    filas: [
      { tipo: 'THHN/THWN-2', calibre: '14', area_mm2: 6.258 },
      { tipo: 'THHN/THWN-2', calibre: '12', area_mm2: 8.581 },
      { tipo: 'THHN/THWN-2', calibre: '1/0', area_mm2: 119.7 },
      { tipo: 'THW', calibre: '12', area_mm2: 11.68 },
    ],
    verificado: false,
  };
  const q = (t: DatosTabla, fila: string | string[], columna: string) => buscarValorTabla(t, { tabla: 'x', fila, columna });

  it('nunca devuelve la primera coincidencia: una fila ambigua es un error con las candidatas', () => {
    expect(() => q(t240, '12 AWG', 'maximo_a')).toThrow(/«12 AWG» es ambigua: coincide con 2 filas[^]*«12 AWG · aluminio», «12 AWG · cobre»/);
    expect(() => q(t5, 'THHN/THWN-2', 'area_mm2')).toThrow(/coincide con 3 filas[^]*«THHN\/THWN-2 · 14», «THHN\/THWN-2 · 12», «THHN\/THWN-2 · 1\/0»/);
  });
  it('fila compuesta con « · » (con o sin espacios) o como lista', () => {
    expect(q(t240, '12 AWG · cobre', 'maximo_a').valor).toBe(20);
    expect(q(t240, '12 AWG·aluminio', 'maximo_a').valor).toBe(15);
    expect(q(t240, ['10 AWG', 'cobre'], 'maximo_a').valor).toBe(30);
    expect(q(t240, '12 awg · COBRE', 'maximo_a').etiquetaFila).toBe('12 AWG · cobre');
    expect(q(t5, 'THHN/THWN-2 · 12', 'area_mm2').texto).toBe('8,581');
    expect(q(t5, 'THHN/THWN-2 · 1/0', 'area_mm2').texto).toBe('119,7');
    expect(q(t5, 'THW · 12', 'area_mm2').texto).toBe('11,68');
  });
  it('una fila única por la primera columna sigue funcionando sin componer', () => {
    expect(q(t240, '14 AWG', 'maximo_a').valor).toBe(15);
    expect(q(t5, 'THW', 'area_mm2').valor).toBe(11.68);
  });
  it('fila inexistente: el mensaje muestra las filas compuestas necesarias', () => {
    expect(() => q(t240, '8 AWG', 'maximo_a')).toThrow(/Filas: 14 AWG · cobre \| 12 AWG · aluminio \| 12 AWG · cobre/);
    expect(() => q(t240, '12 AWG · plata', 'maximo_a')).toThrow(/no tiene la fila «12 AWG · plata»/);
  });
  it('filas idénticas en los datos → error que pide corregir la tabla', () => {
    const dup: DatosTabla = { ...t240, filas: [...t240.filas, { calibre: '14 AWG', material: 'cobre', maximo_a: 15 }] };
    expect(() => q(dup, '14 AWG', 'maximo_a')).toThrow(/filas idénticas[^]*datos duplicados/);
  });
  it('una «clave» repetida también es ambigua', () => {
    const conClave: DatosTabla = { ...t240, filas: [{ clave: 'a', calibre: '1', material: 'x', maximo_a: 1 }, { clave: 'a', calibre: '2', material: 'y', maximo_a: 2 }] };
    expect(() => q(conClave, 'a', 'maximo_a')).toThrow(/ambigua[^]*por «clave»/);
  });
  it('propiedad: con datos distintos, cada fila se alcanza exactamente por su fila compuesta completa', () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.tuple(fc.constantFrom('12 AWG', '10 AWG', '8 AWG'), fc.constantFrom('cobre', 'aluminio'), fc.integer({ min: 1, max: 999 })), {
          minLength: 1,
          maxLength: 6,
          selector: ([a, b]) => `${a}|${b}`,
        }),
        (filas) => {
          const t: DatosTabla = { ...t240, filas: filas.map(([calibre, material, maximo_a]) => ({ calibre, material, maximo_a })) };
          return filas.every(([c, m, v]) => q(t, `${c} · ${m}`, 'maximo_a').valor === v);
        },
      ),
    );
  });
});

describe('svg-inline', () => {
  const svg = `<?xml version="1.0"?>
<!-- comentario -->
<svg xmlns="http://www.w3.org/2000/svg" width="460" height="200" viewBox="0 0 460 200" role="img" class="x">
  <title id="t">Título</title>
  <defs><marker id="flecha"><path d="M0 0"/></marker><linearGradient id="g"/></defs>
  <path marker-end="url(#flecha)" fill="url('#g')" d="M0 0"/><use href="#flecha"/>
</svg>`;
  it('pone role/aria-label, quita width/height y antepone prefijo a los id', () => {
    const out = prepararSvg(svg, { alt: 'Conexión "A" & B', prefijo: 'm3-l03-f02.svg', clase: 'mx-figura-svg' });
    expect(out.startsWith('<svg')).toBe(true);
    expect(out).toContain('role="img" aria-label="Conexión &quot;A&quot; &amp; B"');
    expect(out).toContain('class="x mx-figura-svg"');
    expect(out).not.toMatch(/<svg[^>]*\swidth=/);
    expect(out).toContain('viewBox="0 0 460 200"');
    expect(out).toContain('id="m3-l03-f02-flecha"');
    expect(out).toContain('url(#m3-l03-f02-flecha)');
    expect(out).toContain(`url('#m3-l03-f02-g')`);
    expect(out).toContain('href="#m3-l03-f02-flecha"');
    expect(out).not.toContain('comentario');
    expect(out).not.toContain('<?xml');
  });
  it('crea viewBox desde width/height si falta', () => {
    expect(prepararSvg('<svg width="100" height="50"></svg>', { alt: 'a', prefijo: 'p' })).toContain('viewBox="0 0 100 50"');
    expect(() => prepararSvg('<svg></svg>', { alt: 'a', prefijo: 'p' })).toThrow(/viewBox/);
  });
  it('rechaza contenido prohibido y alt vacío', () => {
    expect(() => prepararSvg('<svg viewBox="0 0 1 1"><script>x</script></svg>', { alt: 'a', prefijo: 'p' })).toThrow(/no está permitido/);
    expect(() => prepararSvg('<svg viewBox="0 0 1 1" onload="x()"></svg>', { alt: 'a', prefijo: 'p' })).toThrow(/no está permitido/);
    expect(() => prepararSvg('<svg viewBox="0 0 1 1"><foreignObject/></svg>', { alt: 'a', prefijo: 'p' })).toThrow();
    expect(() => prepararSvg('<svg viewBox="0 0 1 1"></svg>', { alt: ' ', prefijo: 'p' })).toThrow(/falta «alt»/);
  });
  it('rechaza on* tras «/», javascript: con entidades y referencias externas', () => {
    const o = { alt: 'a', prefijo: 'p' };
    const malos = [
      '<svg viewBox="0 0 1 1"><rect/onload="alert(1)"/></svg>',
      '<svg viewBox="0 0 1 1"><rect x="0"\nonclick="x()"/></svg>',
      '<svg viewBox="0 0 1 1"><a href="&#106;avascript:alert(1)">x</a></svg>',
      '<svg viewBox="0 0 1 1"><a href="&#x6A;avascript:alert(1)">x</a></svg>',
      '<svg viewBox="0 0 1 1"><a xlink:href="java&Tab;script:alert(1)">x</a></svg>',
      '<svg viewBox="0 0 1 1"><image href="//dominio/x.png"/></svg>',
      '<svg viewBox="0 0 1 1"><image href="#a"/></svg>',
      '<svg viewBox="0 0 1 1"><use href="https://dominio/s.svg#a"/></svg>',
      '<svg viewBox="0 0 1 1"><use xlink:href="otro.svg#a"/></svg>',
      '<svg viewBox="0 0 1 1"><rect style="fill:url(https://dominio/x)"/></svg>',
      '<svg viewBox="0 0 1 1"><rect fill="url(//dominio/x)"/></svg>',
      '<svg viewBox="0 0 1 1"><rect style="background:image-set(\'x.png\' 1x)"/></svg>',
      '<svg viewBox="0 0 1 1"><a href="#x"><set attributeName="href" to="javascript:alert(1)"/></a></svg>',
      '<svg viewBox="0 0 1 1"><animate attributeName="xlink:href" values="#a;#b"/></svg>',
      '<svg viewBox="0 0 1 1"><iframe></iframe></svg>',
      '<svg viewBox="0 0 1 1"><SCRIPT>x</SCRIPT></svg>',
    ];
    for (const m of malos) expect(() => prepararSvg(m, o), m).toThrow(/no está permitido/);
  });
  it('no confunde texto con atributos on* y admite referencias internas', () => {
    const out = prepararSvg('<svg viewBox="0 0 1 1"><defs><g id="b"/></defs><text>Longitud de onda = 5 m; one=1</text><use href="#b" fill="url(#b)"/></svg>', { alt: 'a', prefijo: 'p' });
    expect(out).toContain('Longitud de onda = 5 m');
    expect(out).toContain('href="#p-b" fill="url(#p-b)"');
  });
  it('<style>: limita cada selector a la figura y renombra los #id', () => {
    const out = prepararSvg(
      '<svg viewBox="0 0 1 1"><style>text{fill:red} .prose p, svg > .cls-1{display:none} #g:hover{stroke:var(--fg)} @media (prefers-reduced-motion: reduce){.a{opacity:1}}</style><g id="g"/></svg>',
      { alt: 'a', prefijo: 'm3-l03-f02.svg' },
    );
    expect(out).toContain('class="mx-svg-m3-l03-f02"');
    expect(out).toContain(
      '<style>.mx-svg-m3-l03-f02 text{fill:red}.mx-svg-m3-l03-f02 .prose p,.mx-svg-m3-l03-f02 > .cls-1{display:none}.mx-svg-m3-l03-f02 #m3-l03-f02-g:hover{stroke:var(--fg)}@media (prefers-reduced-motion: reduce){.mx-svg-m3-l03-f02 .a{opacity:1}}</style>',
    );
    // CDATA (exportadores) y referencias de carácter dentro de <style> (el analizador HTML las decodifica).
    expect(prepararSvg('<svg viewBox="0 0 1 1"><style><![CDATA[.cls-1{fill:currentColor}]]></style></svg>', { alt: 'a', prefijo: 'p' })).toContain(
      '<style>.mx-svg-p .cls-1{fill:currentColor}</style>',
    );
    const malos = [
      '<style>a{fill:&#x75;rl(//dominio/x)}</style>',
      '<style>@import "x.css";</style>',
      '<style>@font-face{font-family:x}</style>',
      '<style>:root{--fg:red}</style>',
      'html body{display:none}',
      '<style>a{fill:u\\72l(x)}</style>',
      '<style>a{b:c</style>',
    ];
    for (const m of malos) expect(() => prepararSvg(`<svg viewBox="0 0 1 1">${m.startsWith('<style') ? m : `<style>${m}</style>`}</svg>`, { alt: 'a', prefijo: 'p' }), m).toThrow();
  });
  it('aislarCss y decodificarEntidades', () => {
    expect(aislarCss('svg{color:x} a, :is(b, c) d{e:f}', '.s', (id) => id, 'X')).toBe('.s{color:x}.s a,.s :is(b, c) d{e:f}');
    expect(() => aislarCss('a{b:url(x.png)}', '.s', (id) => id, 'X')).toThrow(/solo se permite url\(#id\)/);
    expect(decodificarEntidades('&#106;&#x61;va&Tab;&colon;&amp;&desconocida;')).toBe('java\t:&&desconocida;');
  });
  it('buscarSvg por nombre base', () => {
    const mapa = { '/src/content/a/img/f1.svg': '<svg/>', '/src/content/b/img/f2.svg': '<svg/>', '/src/content/c/img/f2.svg': '<svg/>' };
    expect(buscarSvg('./img/f1.svg', mapa).ruta).toBe('/src/content/a/img/f1.svg');
    expect(() => buscarSvg('./img/f9.svg', mapa)).toThrow(/no existe «f9\.svg»/);
    expect(() => buscarSvg('./img/f2.svg', mapa)).toThrow(/repetido/);
    expect(() => buscarSvg('./img/f1.png', mapa)).toThrow(/solo se admiten/);
  });
});
