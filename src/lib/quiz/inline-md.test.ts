import { describe, expect, it } from 'vitest';
import { comaDecimalTex, hrefSeguro, latexATexto, mdBloque, mdEnLinea, mdTexto } from './inline-md.ts';
import { comaDecimal } from '../markdown/remark-decimal-comma.ts';

describe('mdEnLinea', () => {
  it('markdown en línea sin <p>', () => {
    expect(mdEnLinea('**Corriente** de *placa* y `K1`')).toBe('<strong>Corriente</strong> de <em>placa</em> y <code>K1</code>');
  });

  it('varios párrafos se unen con <br>', () => {
    expect(mdEnLinea('Uno.\n\nDos.')).toBe('Uno.<br>Dos.');
  });

  it('no interpreta bloques: «- K1», «> 5 A», «# 3» quedan como texto', () => {
    expect(mdEnLinea('- K1 abre')).toBe('- K1 abre');
    expect(mdEnLinea('> 5 A')).toBe('> 5\u00A0A'); // número y unidad sin corte (rehype-sin-cortes)
    expect(mdEnLinea('# 3')).toBe('# 3');
    expect(mdEnLinea('1. Paso')).toBe('1. Paso');
  });

  it('no deja pasar HTML crudo', () => {
    const html = mdEnLinea('Hola <script>alert(1)</script> <b>x</b>');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<b>');
    expect(html).toContain('&#x3C;script>');
  });

  it('renderiza KaTeX en el build (HTML + MathML)', () => {
    const html = mdEnLinea('La corriente es $I = \\frac{P}{V}$.');
    expect(html).toContain('class="katex"');
    expect(html).toContain('<math');
    expect(html).toContain('<annotation encoding="application/x-tex">I = \\frac{P}{V}</annotation>');
    expect(html).not.toContain('<p>');
  });

  it('coma decimal dentro de la matemática: 3,5 → 3{,}5', () => {
    const html = mdEnLinea('$I = 12,5\\,\\text{A}$ y $1,2,3$');
    expect(html).toContain('<mn>12,5</mn>');
    expect(html).toContain('12{,}5');
    expect(html).toContain('1{,}2{,}3');
    // KaTeX envuelve «{,}» en un ordinario: sin el espacio de puntuación (mspace) que pondría tras «12,».
    expect(html).toContain('<span class="mord">12</span><span class="mord"><span class="mpunct">,</span></span><span class="mord">5</span>');
    expect(mdEnLinea('$12{,}5$')).toBe(mdEnLinea('$12,5$'));
  });

  it('no toca comas fuera de la matemática ni comas ya protegidas', () => {
    expect(mdEnLinea('Son 12,5 A')).toBe('Son 12,5\u00A0A');
    expect(mdEnLinea('$3{,}5$')).toContain('3{,}5</annotation>');
    expect(mdEnLinea('$f(x, y)$')).toContain('f(x, y)</annotation>');
  });

  it('coma decimal también en matemática de bloque y en listas (mismo plugin que las lecciones)', () => {
    expect(mdBloque('- $P = 0,85$')).toContain('0{,}85</annotation>');
    expect(mdEnLinea('$S = \\sqrt{3}\\cdot 0,48\\cdot 40$')).toContain('0{,}48');
  });

  it('enlaces: quita href con esquemas peligrosos y conserva http(s), mailto, tel y rutas relativas', () => {
    expect(mdEnLinea('[clic](javascript:alert(1))')).toBe('<a>clic</a>');
    expect(mdEnLinea('[x](JaVaScRiPt:alert(1))')).toBe('<a>x</a>');
    expect(mdEnLinea('[x](data:text/html,hola)')).toBe('<a>x</a>');
    expect(mdEnLinea('<javascript:alert(1)>')).not.toContain('href');
    expect(mdBloque('[x][r]\n\n[r]: vbscript:msgbox')).toBe('<p><a>x</a></p>');
    expect(mdEnLinea('[CEN](https://ejemplo.org/a)')).toBe('<a href="https://ejemplo.org/a">CEN</a>');
    expect(mdEnLinea('[glosario](/recursos/glosario/contactor/)')).toContain('href="/recursos/glosario/contactor/"');
    expect(mdEnLinea('[abajo](#p02)')).toContain('href="#p02"');
    expect(mdEnLinea('[correo](mailto:a@b.ve)')).toContain('href="mailto:a@b.ve"');
  });

  it('hrefSeguro', () => {
    expect(hrefSeguro('https://x.ve')).toBe(true);
    expect(hrefSeguro('../a')).toBe(true);
    expect(hrefSeguro('a/b:c')).toBe(true);
    expect(hrefSeguro('')).toBe(true);
    expect(hrefSeguro('java\tscript:alert(1)')).toBe(false);
    expect(hrefSeguro(' javascript:alert(1)')).toBe(false);
    expect(hrefSeguro('file:///etc/passwd')).toBe(false);
  });

  it('rechaza imágenes (no se cargan recursos de terceros desde el quiz)', () => {
    expect(() => mdEnLinea('Mira ![x](https://tercero.example/a.png)')).toThrow(/no admite imágenes \(https:\/\/tercero\.example\/a\.png\)/);
    expect(() => mdBloque('![x](./img/a.svg)')).toThrow(/Texto del quiz «!\[x\]\(\.\/img\/a\.svg\)»/);
  });

  it('falla con un mensaje claro si KaTeX no puede procesar', () => {
    expect(() => mdEnLinea('Mal: $\\frac{1}{$')).toThrow(/KaTeX no pudo procesar la matemática de «Mal: \$\\frac\{1\}\{\$»/);
  });
});

describe('mdBloque', () => {
  it('conserva párrafos y listas', () => {
    expect(mdBloque('Uno.\n\n- a\n- b')).toBe('<p>Uno.</p>\n<ul>\n<li>a</li>\n<li>b</li>\n</ul>');
  });
  it('matemática en bloque con $$', () => {
    const html = mdBloque('$$\nS = \\sqrt{3}\\cdot 0,48\n$$');
    expect(html).toContain('katex-display');
    expect(html).toContain('0{,}48');
  });
  it('tampoco deja pasar HTML crudo', () => {
    expect(mdBloque('<div>x</div>')).not.toContain('<div>');
  });
});

describe('texto plano', () => {
  it('mdTexto quita marcas y convierte LaTeX sencillo', () => {
    expect(mdTexto('**Bobina** de -K1')).toBe('Bobina de -K1');
    expect(mdTexto('$I_n = \\frac{P}{\\sqrt{3} \\cdot V}$')).toBe('In = P/(√3 · V)');
    expect(mdTexto('$S = \\sqrt{P^2 + Q^2}$ en $\\text{kVA}$')).toBe('S = √(P² + Q²) en kVA');
    expect(mdTexto('$3{,}5\\,\\Omega$')).toBe('3,5 Ω');
  });
  it('latexATexto', () => {
    expect(latexATexto('30^\\circ')).toBe('30°');
    expect(latexATexto('X_L = 2\\pi f L')).toBe('XL = 2π f L');
    expect(latexATexto('V_{2}')).toBe('V₂');
    expect(latexATexto('10^{-3}')).toBe('10⁻³');
    expect(latexATexto('I \\approx 12{,}5')).toBe('I ≈ 12,5');
  });
  it('latexATexto: grados con llaves y funciones con nombre', () => {
    expect(latexATexto('30^{\\circ}')).toBe('30°');
    expect(latexATexto('-36{,}87^{\\circ}')).toBe('-36,87°');
    expect(latexATexto('I\\cos\\varphi')).toBe('I cos φ');
    expect(latexATexto('P = \\sqrt{3}\\,V I\\cos\\varphi')).toBe('P = √3 V I cos φ');
    expect(latexATexto('\\cos(\\varphi)')).toBe('cos(φ)');
    expect(latexATexto('\\ln 2')).toBe('ln 2');
    expect(latexATexto('\\cosh')).toBe('cosh');
    expect(latexATexto('x^{\\prime}')).toBe('x′');
  });
  it('comaDecimalTex es el mismo que comaDecimal de remark-decimal-comma', () => {
    expect(comaDecimalTex).toBe(comaDecimal);
  });
  it('comaDecimalTex', () => {
    expect(comaDecimalTex('0,85 + 1,2,3')).toBe('0{,}85 + 1{,}2{,}3');
    expect(comaDecimalTex('3{,}5')).toBe('3{,}5');
    expect(comaDecimalTex('a, b')).toBe('a, b');
  });
});
