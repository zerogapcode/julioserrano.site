import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Element, ElementContent } from 'hast';
import { GRID, type Actuador, type RenderOpts, type SymbolDef } from './types.ts';
import { ALIAS, anclajesPolos, getSymbol, hasSymbol, POLOS, SIMBOLOS } from './symbols/index.ts';
import { aHtml, anclajesAbs, medir, svgDeSimbolo } from './svg.ts';
import { bornesConmutado, bornesDeElId, CELDA, GIRO, xConmutado } from './partes.ts';
import { CATALOGO, CATEGORIAS, ESTADOS, seccionesCatalogo, svgEntrada, svgEstado } from './catalogo.ts';
import { leerRotuloLampara } from './symbols/lampara.ts';

const IDS_MINIMOS = [
  'contacto-na', 'contacto-nc', 'bobina', 'bobina-retardo-on', 'bobina-retardo-off', 'lampara', 'bocina', 'fusible',
  'interruptor-automatico', 'seccionador-3p', 'interruptor-3p', 'guardamotor-3p', 'contactor-3p', 'rele-termico-3p',
  'motor-3f', 'motor-1f', 'transformador', 'tierra', 'borne', 'rele-supervision', 'sensor-3h', 'capacitor',
  'resistencia', 'inductancia', 'amperimetro', 'voltimetro', 'dps',
];

const ACTUADORES: Actuador[] = [
  'pulsar', 'termico', 'seta', 'girar', 'temporizado-on', 'temporizado-off', 'mecanico', 'flotador', 'presion', 'ninguno',
];

const DEFS = Object.values(SIMBOLOS);
const o = (extra: Partial<RenderOpts> = {}): RenderOpts => ({ x: 0, y: 0, ...extra });

/** Opciones completas de ejemplo para cada símbolo (rótulos, bornes y designación). */
const EJEMPLO: Record<string, Partial<RenderOpts>> = {
  'contacto-na': { tag: 'K1', terms: ['13', '14'] },
  'contacto-nc': { tag: 'K1', terms: ['21', '22'] },
  'contacto-conmutado': { tag: 'K1', terms: ['11', '14'] },
  lampara: { tag: 'H1', rotulo: 'verde Marcha' },
  borne: { tag: 'X1', terms: ['3', '3'] },
  'interruptor-automatico': { tag: 'F1', terms: ['1', '2'] },
  transformador: { tag: 'T1', terms: ['H1', 'X1'], rotulo: '480/120 V' },
};
const ejemplo = (d: SymbolDef): RenderOpts => o(EJEMPLO[d.id] ?? { tag: 'Q9', rotulo: 'Prueba' });

function todos(n: ElementContent): Element[] {
  if (n.type !== 'element') return [];
  return [n, ...n.children.flatMap(todos)];
}
const clasesDe = (e: Element): string[] =>
  Array.isArray(e.properties['className']) ? (e.properties['className'] as Array<string | number>).map(String) : [];
const conClase = (n: Element, c: string) => todos(n).filter((e) => clasesDe(e).includes(c));
const dataEls = (n: Element) => todos(n).map((e) => e.properties['dataEl']).filter((v): v is string => typeof v === 'string');

describe('registro de símbolos', () => {
  it('contiene todos los ids mínimos y cada clave coincide con su id', () => {
    for (const id of IDS_MINIMOS) expect(SIMBOLOS, id).toHaveProperty(id);
    for (const [k, d] of Object.entries(SIMBOLOS)) expect(d.id).toBe(k);
  });

  it('metadatos completos y en español', () => {
    const cats = new Set(CATEGORIAS.map((c) => c.id));
    for (const d of DEFS) {
      expect(d.nombre.length, d.id).toBeGreaterThan(3);
      expect(d.descripcion, d.id).toMatch(/\.$/);
      expect(cats.has(d.categoria), d.id).toBe(true);
      expect(Number.isInteger(d.w) && Number.isInteger(d.h), d.id).toBe(true);
      if (d.iec) expect(d.iec, d.id).toMatch(/^S\d{5}$/);
    }
  });

  it('getSymbol devuelve el símbolo, resuelve alias y lanza un error claro', () => {
    expect(getSymbol('bobina').id).toBe('bobina');
    expect(getSymbol('pararrayos')).toBe(SIMBOLOS['dps']);
    expect(Object.keys(ALIAS)).toContain('pararrayos');
    expect(hasSymbol('pararrayos')).toBe(true);
    expect(hasSymbol('no-existe')).toBe(false);
    expect(() => getSymbol('no-existe')).toThrow(/Símbolo IEC desconocido: «no-existe»\. Ids válidos: .*contacto-na/);
  });

  it('anclajes por polo de los tripolares coinciden en paso con el motor', () => {
    for (const [id, polos] of Object.entries(POLOS)) {
      expect(polos, id).toHaveLength(3);
      expect(polos[1]!.top.x - polos[0]!.top.x, id).toBe(30);
      expect(polos[2]!.top.x - polos[1]!.top.x, id).toBe(30);
      expect(polos[0]!.top, id).toEqual(getSymbol(id).anchors.top);
    }
    expect(anclajesPolos('bobina')).toEqual([{ top: { x: 45, y: 0 }, bottom: { x: 45, y: 50 } }]);
  });
});

describe('dibujo', () => {
  it('todos los símbolos se dibujan, con y sin opciones', () => {
    for (const d of DEFS) {
      for (const op of [o(), ejemplo(d)]) {
        const el = d.render(op);
        expect(el.type).toBe('element');
        expect(el.tagName).toBe('g');
        expect(clasesDe(el), d.id).toContain('iec-sym');
        expect(el.properties['dataSym']).toBe(d.id);
        expect(aHtml(el).length).toBeGreaterThan(50);
      }
    }
  });

  it('el origen (x, y) se aplica como traslación', () => {
    const el = getSymbol('bobina').render(o({ x: 120, y: 260 }));
    expect(el.properties['transform']).toBe('translate(120 260)');
    expect(getSymbol('bobina').render(o()).properties['transform']).toBeUndefined();
    expect(anclajesAbs(getSymbol('bobina'), 120, 260)).toEqual({ top: { x: 165, y: 260 }, bottom: { x: 165, y: 310 } });
  });

  it('anclajes dentro de la caja y sobre la rejilla de 5 px', () => {
    for (const d of DEFS) {
      const W = d.w * GRID;
      const H = d.h * GRID;
      for (const [k, p] of Object.entries(d.anchors)) {
        expect(p.x, `${d.id}.${k}.x`).toBeGreaterThanOrEqual(0);
        expect(p.x, `${d.id}.${k}.x`).toBeLessThanOrEqual(W);
        expect(p.y, `${d.id}.${k}.y`).toBeGreaterThanOrEqual(0);
        expect(p.y, `${d.id}.${k}.y`).toBeLessThanOrEqual(H);
        expect(p.x % GRID, `${d.id}.${k} en rejilla`).toBe(0);
        expect(p.y % GRID, `${d.id}.${k} en rejilla`).toBe(0);
      }
      expect(d.anchors.top.y, d.id).toBe(0);
    }
  });

  it('la geometría y los números de borne caben en la caja (los rótulos -K1 van a la derecha)', () => {
    for (const d of DEFS) {
      const variantes = d.id.startsWith('contacto-') ? ACTUADORES.map((a) => ({ ...ejemplo(d), actuador: a })) : [ejemplo(d)];
      for (const op of variantes) {
        const c = medir(d.render(op), { textos: (cls) => cls.includes('iec-term') });
        const tol = 1.5; // medio trazo
        const etiqueta = `${d.id}${op.actuador ? `+${op.actuador}` : ''}`;
        expect(c.minX, etiqueta).toBeGreaterThanOrEqual(-tol);
        expect(c.minY, etiqueta).toBeGreaterThanOrEqual(-tol);
        expect(c.maxX, etiqueta).toBeLessThanOrEqual(d.w * GRID + tol);
        expect(c.maxY, etiqueta).toBeLessThanOrEqual(d.h * GRID + tol);
      }
    }
  });

  it('sin colores literales: solo clases, none y currentColor', () => {
    const html = DEFS.flatMap((d) =>
      d.id.startsWith('contacto-') ? ACTUADORES.map((a) => aHtml(d.render(o({ ...ejemplo(d), actuador: a })))) : [aHtml(d.render(ejemplo(d)))],
    ).join('\n');
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(html).not.toMatch(/\b(?:rgba?|hsla?|oklch|lab|lch)\(/);
    const valores = [...html.matchAll(/\s(?:fill|stroke)="([^"]*)"/g)].map((m) => m[1]);
    expect(new Set(valores)).toEqual(new Set(['none', 'currentColor']));
    expect(html).not.toMatch(/style="[^"]*(?:fill|stroke|color)\s*:/);
  });

  it('textos legibles: designación 12 px, bornes y rótulos ≥ 11 px', () => {
    for (const d of DEFS) {
      const el = d.render(ejemplo(d));
      for (const t of todos(el).filter((e) => e.tagName === 'text')) {
        const tam = Number(t.properties['fontSize']);
        expect(tam, d.id).toBeGreaterThanOrEqual(11);
        if (clasesDe(t).includes('iec-tag')) expect(tam).toBe(12);
        if (clasesDe(t).includes('iec-term')) expect(tam).toBeGreaterThanOrEqual(11);
      }
    }
  });
});

describe('contactos y accionamientos', () => {
  it('data-el «K1:13-14», cuchilla .blade con --blade-rot y enlace mecánico discontinuo', () => {
    for (const id of ['contacto-na', 'contacto-nc']) {
      for (const a of ACTUADORES) {
        const el = getSymbol(id).render(o({ tag: 'S2', terms: ['13', '14'], actuador: a }));
        expect(el.properties['dataEl']).toBe('S2:13-14');
        const blades = conClase(el, 'blade');
        expect(blades, `${id}+${a}`).toHaveLength(1);
        expect(String(blades[0]!.properties['style'])).toMatch(/--blade-rot:-?\d+deg;--blade-origin:(?:100% 100%|0% 100%)/);
        const html = aHtml(el);
        if (a === 'ninguno') {
          expect(conClase(el, 'iec-act'), `${id}+${a}`).toHaveLength(0);
        } else {
          expect(conClase(el, 'iec-act'), `${id}+${a}`).toHaveLength(1);
          expect(el.properties['dataActuador']).toBe(a);
          if (a.startsWith('temporizado')) {
            expect(html, `${id}+${a}`).not.toContain('stroke-dasharray');
            expect(html, `${id}+${a}`).toMatch(/<path class="iec-ink" d="M\d+ \d+A8 8 0 0 [01] /);
          } else {
            expect(html, `${id}+${a}`).toContain('stroke-dasharray="3 3"');
          }
        }
      }
    }
  });

  it('cada accionamiento se dibuja distinto', () => {
    const htmls = ACTUADORES.map((a) => aHtml(getSymbol('contacto-na').render(o({ actuador: a }))));
    expect(new Set(htmls).size).toBe(ACTUADORES.length);
  });

  it('elId manda sobre la designación; sin bornes, data-el es la designación', () => {
    expect(getSymbol('contacto-na').render(o({ tag: 'K1', terms: ['13', '14'], elId: 'X:1' })).properties['dataEl']).toBe('X:1');
    expect(getSymbol('contacto-na').render(o({ tag: '-K1' })).properties['dataEl']).toBe('K1');
    expect(getSymbol('contacto-na').render(o()).properties['dataEl']).toBeUndefined();
  });

  it('la cuchilla NA accionada llega al borne superior; la NC accionada se separa del gancho', () => {
    const { AX, GT, GB } = CELDA;
    const girar = (x: number, y: number, deg: number) => {
      const a = (deg * Math.PI) / 180;
      const dx = x - AX;
      const dy = y - GB;
      return { x: AX + dx * Math.cos(a) - dy * Math.sin(a), y: GB + dx * Math.sin(a) + dy * Math.cos(a) };
    };
    const na = girar(AX - 11, GT + 3, GIRO.na);
    expect(Math.abs(na.x - AX)).toBeLessThan(0.5);
    expect(Math.abs(na.y - GT)).toBeLessThan(1);
    const nc = girar(AX + 12, GT - 3, GIRO.nc);
    expect(nc.y - GT).toBeGreaterThan(0); // por debajo del gancho
    expect(nc.x - AX).toBeLessThan(22); // sin invadir el rótulo -K1 (x = AX + 20, y ≥ 20)
  });

  it('contacto conmutado: data-el por lado y bornes derivados del común', () => {
    const el = getSymbol('contacto-conmutado').render(o({ tag: 'K4', terms: ['21', '24'] }));
    expect(dataEls(el)).toEqual(['K4:21-22', 'K4:21-24']);
    const html = aHtml(el);
    for (const t of ['21', '22', '24']) expect(html).toContain(`>${t}</text>`);
  });

  it('bornesConmutado: el común termina en 1 o 5, en cualquier orden', () => {
    expect(bornesConmutado()).toEqual({ com: '11', nc: '12', na: '14' });
    expect(bornesConmutado(['14', '11'])).toEqual({ com: '11', nc: '12', na: '14' }); // orden del contrato [NA, común]
    expect(bornesConmutado(['11', '14'])).toEqual({ com: '11', nc: '12', na: '14' });
    expect(bornesConmutado(['12', '14'])).toEqual({ com: '11', nc: '12', na: '14' });
    expect(bornesConmutado(['18', '15'])).toEqual({ com: '15', nc: '16', na: '18' });
    expect(bornesConmutado(['15', '16'])).toEqual({ com: '15', nc: '16', na: '18' });
    expect(bornesConmutado(['95', '98'])).toEqual({ com: '95', nc: '96', na: '98' });
    expect(bornesConmutado([' 98', '95 '])).toEqual({ com: '95', nc: '96', na: '98' });
    expect(() => bornesConmutado(['97', '98'])).toThrow(/«97» y «98» no forman un conmutado IEC/);
    expect(() => bornesConmutado(['21', '14'])).toThrow(/no forman un conmutado/);
    expect(() => bornesConmutado(['11', '18'])).toThrow(/no forman un conmutado/);
    expect(bornesDeElId('K2:15-18')).toEqual(['15', '18']);
    expect(bornesDeElId('K2')).toBeUndefined();
    expect(bornesDeElId(undefined)).toBeUndefined();
  });

  it('contacto conmutado temporizado y del relé térmico: 15-16 / 15-18 y 95-96 / 95-98', () => {
    const casos: Array<[string, [string, string], string[], string[]]> = [
      ['K2', ['15', '18'], ['K2:15-16', 'K2:15-18'], ['15', '16', '18']],
      ['K2', ['18', '15'], ['K2:15-16', 'K2:15-18'], ['15', '16', '18']],
      ['F2', ['95', '98'], ['F2:95-96', 'F2:95-98'], ['95', '96', '98']],
      ['F2', ['98', '95'], ['F2:95-96', 'F2:95-98'], ['95', '96', '98']],
      ['K1', ['14', '11'], ['K1:11-12', 'K1:11-14'], ['11', '12', '14']],
    ];
    for (const [tag, terms, els, textos] of casos) {
      const el = getSymbol('contacto-conmutado').render(o({ tag, terms }));
      expect(dataEls(el), terms.join('-')).toEqual(els);
      const bornesTxt = conClase(el, 'iec-term').map((t) => (t.children[0] as { value: string }).value).sort();
      expect(bornesTxt, terms.join('-')).toEqual(textos);
    }
    expect(() => getSymbol('contacto-conmutado').render(o({ tag: 'F2', terms: ['97', '98'] }))).toThrow(/no forman un conmutado/);
  });

  it('contacto conmutado con elId: sin data-el en la raíz ni duplicados; designación y bornes desde elId', () => {
    const conTodo = getSymbol('contacto-conmutado').render(o({ tag: 'K1', terms: ['21', '24'], elId: 'K1:21-24' }));
    expect(conTodo.properties['dataEl']).toBeUndefined();
    expect(dataEls(conTodo)).toEqual(['K1:21-22', 'K1:21-24']);
    const soloElId = getSymbol('contacto-conmutado').render(o({ elId: 'K2:15-18' }));
    expect(soloElId.properties['dataEl']).toBeUndefined();
    expect(dataEls(soloElId)).toEqual(['K2:15-16', 'K2:15-18']);
    expect(dataEls(getSymbol('contacto-conmutado').render(o({ elId: 'K3' })))).toEqual(['K3:11-12', 'K3:11-14']);
    expect(dataEls(getSymbol('contacto-conmutado').render(o()))).toEqual([]);
  });

  it('contacto conmutado: cuchilla y común en .iec-cc-com, después de los dos lados', () => {
    for (const id of ['contacto-conmutado', 'rele-supervision']) {
      const el = getSymbol(id).render(o({ tag: 'K1' }));
      const hijos = el.children.filter((c): c is Element => c.type === 'element');
      const pos = (c: string) => hijos.findIndex((h) => clasesDe(h).includes(c));
      expect(pos('iec-cc-nc'), id).toBeGreaterThanOrEqual(0);
      expect(pos('iec-cc-na'), id).toBeGreaterThan(pos('iec-cc-nc'));
      expect(pos('iec-cc-com'), id).toBeGreaterThan(pos('iec-cc-na'));
      const com = hijos[pos('iec-cc-com')]!;
      expect(com.properties['dataEl'], id).toBeUndefined();
      expect(conClase(com, 'blade'), id).toHaveLength(1);
      expect(String(conClase(com, 'blade')[0]!.properties['style'])).toContain(`--blade-rot:${GIRO.cc}deg`);
      expect(conClase(com, 'iec-b').filter((e) => !clasesDe(e).includes('blade')), id).toHaveLength(1); // tramo común
      for (const lado of ['iec-cc-nc', 'iec-cc-na']) {
        const g = hijos[pos(lado)]!;
        expect(conClase(g, 'blade'), `${id} ${lado}`).toHaveLength(0);
        expect(conClase(g, 'iec-a'), `${id} ${lado}`).toHaveLength(1);
      }
    }
  });

  it('contacto conmutado accionado: la cuchilla gira hasta el borne NA', () => {
    const ax = 40;
    const gt = 10;
    const gb = 40;
    const a = (GIRO.cc * Math.PI) / 180;
    const [dx, dy] = [12, gt - 3 - gb];
    const tip = { x: ax + dx * Math.cos(a) - dy * Math.sin(a), y: gb + dx * Math.sin(a) + dy * Math.cos(a) };
    expect(Math.abs(tip.x - (ax - 10))).toBeLessThan(2.5); // NA en ax − 10
    expect(Math.abs(tip.y - (gt - 3))).toBeLessThan(0.5);
    expect(xConmutado(ax, gt, gb, 25)).toBeCloseTo(45.45, 2);
    expect(xConmutado(ax, gt, gb, 25, true)).toBeCloseTo(34.54, 1);
  });
});

describe('aparatos y cargas', () => {
  it('contactor tripolar: polos 1-2, 3-4, 5-6 con su cuchilla', () => {
    const el = getSymbol('contactor-3p').render(o({ tag: 'K1' }));
    expect(dataEls(el)).toEqual(['K1:1-2', 'K1:3-4', 'K1:5-6']);
    expect(conClase(el, 'blade')).toHaveLength(3);
    expect(el.properties['dataEl']).toBeUndefined(); // «K1» es la bobina
    const html = aHtml(el);
    for (const t of ['1', '2', '3', '4', '5', '6']) expect(html).toContain(`>${t}</text>`);
  });

  it('guardamotor, seccionador, interruptor y relé térmico: data-el del aparato y de cada polo', () => {
    for (const id of ['guardamotor-3p', 'seccionador-3p', 'interruptor-3p', 'rele-termico-3p']) {
      const el = getSymbol(id).render(o({ tag: 'Q1' }));
      expect(dataEls(el), id).toEqual(['Q1', 'Q1:1-2', 'Q1:3-4', 'Q1:5-6']);
    }
  });

  it('cargas con data-load; protecciones con data-el', () => {
    for (const id of ['bobina', 'bobina-retardo-on', 'bobina-retardo-off', 'lampara', 'bocina', 'motor-3f', 'motor-1f', 'voltimetro']) {
      expect(getSymbol(id).render(o({ tag: 'K1' })).properties['dataLoad'], id).toBe('K1');
    }
    for (const id of ['fusible', 'interruptor-automatico', 'dps', 'transformador', 'amperimetro']) {
      expect(getSymbol(id).render(o({ tag: 'F3' })).properties['dataEl'], id).toBe('F3');
    }
    expect(getSymbol('bobina').render(o({ tag: 'K1', elId: 'K1' })).properties['dataLoad']).toBe('K1');
  });

  it('bobina con bornes A1-A2 por defecto y rectángulo 28 × 20', () => {
    const el = getSymbol('bobina').render(o({ tag: 'K1' }));
    const html = aHtml(el);
    expect(html).toContain('>A1</text>');
    expect(html).toContain('>A2</text>');
    expect(html).toContain('>-K1</text>');
    expect(html).toMatch(/<rect class="iec-w iec-coil" x="31" y="15" width="28" height="20">/);
  });

  it('lámpara: color en data-color y escrito en el rótulo', () => {
    const el = getSymbol('lampara').render(o({ tag: 'H2', rotulo: 'ámbar Falla' }));
    expect(el.properties['dataColor']).toBe('ambar');
    expect(aHtml(el)).toContain('>ámbar · Falla</text>');
    expect(conClase(el, 'iec-bulb')).toHaveLength(1);
    expect(conClase(el, 'iec-rays')).toHaveLength(1);
    expect(leerRotuloLampara('verde')).toEqual({ color: 'verde' });
    expect(leerRotuloLampara('Amarillo Alarma')).toEqual({ color: 'ambar', funcion: 'Alarma' });
    expect(leerRotuloLampara('Marcha')).toEqual({ funcion: 'Marcha' });
    expect(leerRotuloLampara(undefined)).toEqual({});
  });

  it('relé de supervisión: bloque con data-load y contactos 11-12 / 11-14', () => {
    const el = getSymbol('rele-supervision').render(o({ tag: 'F4' }));
    expect(dataEls(el)).toEqual(['F4:11-12', 'F4:11-14']);
    expect(todos(el).some((e) => e.properties['dataLoad'] === 'F4')).toBe(true);
    expect(dataEls(getSymbol('rele-supervision').render(o({ tag: 'F4', terms: ['18', '15'] })))).toEqual(['F4:15-16', 'F4:15-18']);
    expect(dataEls(getSymbol('rele-supervision').render(o({ elId: 'F4' })))).toEqual(['F4:11-12', 'F4:11-14']);
  });

  it('relé de supervisión: el enlace va con la cuchilla y se acorta hasta ella al accionarse', () => {
    const el = getSymbol('rele-supervision').render(o({ tag: 'F4' }));
    const com = conClase(el, 'iec-cc-com')[0]!;
    const links = conClase(el, 'iec-link');
    expect(links).toHaveLength(1);
    expect(conClase(com, 'iec-link-cc')).toHaveLength(1); // dentro del grupo de la cuchilla
    const l = links[0]!.properties;
    const [x1, x2, y] = [Number(l['x1']), Number(l['x2']), Number(l['y1'])];
    expect(x1).toBe(65);
    expect(x2).toBeCloseTo(xConmutado(100, 10, 40, y), 2); // en reposo termina sobre la cuchilla
    const sx = Number(/--link-sx:([\d.]+)/.exec(String(l['style']))![1]);
    expect(x1 + sx * (x2 - x1)).toBeCloseTo(xConmutado(100, 10, 40, y, true), 0); // accionado también
    expect(x1 + sx * (x2 - x1)).toBeGreaterThan(65 + 20); // sin invadir el recuadro
  });

  it('sensor de 3 hilos: PNP por defecto, NPN por rótulo, hilos BN/BK/BU', () => {
    const pnp = getSymbol('sensor-3h').render(o({ tag: 'B3' }));
    expect(pnp.properties['dataTipo']).toBe('PNP');
    expect(pnp.properties['dataEl']).toBe('B3');
    const npn = getSymbol('sensor-3h').render(o({ tag: 'B3', rotulo: 'NPN Pieza' }));
    expect(npn.properties['dataTipo']).toBe('NPN');
    const html = aHtml(npn);
    for (const t of ['BN', 'BK', 'BU', 'NPN', 'Pieza']) expect(html).toContain(`>${t}</text>`);
  });
});

describe('iec.css', () => {
  const css = readFileSync(new URL('../../styles/iec.css', import.meta.url), 'utf8');
  const sinComentarios = css.replace(/\/\*[\s\S]*?\*\//g, '');

  it('los dos lados del conmutado propagan estado a la cuchilla y al común', () => {
    for (const lado of ['iec-cc-nc', 'iec-cc-na']) {
      for (const estado of ['is-live', 'is-current', 'has-fault']) {
        expect(sinComentarios, `${lado} ${estado}`).toContain(`.iec .${lado}.${estado} ~ .iec-cc-com .iec-w`);
      }
      expect(sinComentarios).toContain(`.iec .${lado}.is-live-b ~ .iec-cc-com .iec-b`);
      expect(sinComentarios).toContain(`.iec .${lado}.is-actuated ~ .iec-cc-com .blade`);
      expect(sinComentarios).toContain(`.iec .${lado}.is-actuated ~ .iec-cc-com .iec-link-cc`);
    }
  });

  it('el enlace de los tripolares se mueve con los polos', () => {
    expect(sinComentarios).toContain('.iec .iec-polo.is-actuated ~ .iec-act');
  });

  it('sin animaciones infinitas (WCAG 2.2.2) y lámpara en negro al imprimir / Highlight en alto contraste', () => {
    expect(sinComentarios).not.toMatch(/infinite/);
    expect(sinComentarios).not.toMatch(/animation\s*:(?!\s*none)/);
    const bloque = (q: string) => {
      const i = sinComentarios.indexOf(q);
      expect(i, q).toBeGreaterThanOrEqual(0);
      return sinComentarios.slice(i, sinComentarios.indexOf('\n}', i));
    };
    expect(bloque('@media print')).toMatch(/\.iec \[data-color\] \{ --lamp: black; \}/);
    expect(bloque('@media (forced-colors: active)')).toMatch(/\.iec \[data-color\] \{ --lamp: Highlight; \}/);
  });

  it('sin colores literales en hexadecimal', () => {
    expect(sinComentarios).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});

describe('medir', () => {
  it('mide arcos, trayectorias y traslaciones', () => {
    const c = medir(getSymbol('bocina').render(o({ x: 100, y: 10 })), { textos: false });
    expect(c.minX).toBeCloseTo(131, 5);
    expect(c.maxX).toBeCloseTo(159, 5);
    expect(c.minY).toBeCloseTo(10, 5);
    expect(c.maxY).toBeCloseTo(60, 5);
  });
});

describe('catálogo de /recursos/simbologia/', () => {
  it('incluye todos los símbolos, con claves únicas y categorías conocidas', () => {
    const enCatalogo = new Set(CATALOGO.map((e) => e.simbolo));
    for (const id of Object.keys(SIMBOLOS)) expect(enCatalogo.has(id), id).toBe(true);
    const claves = CATALOGO.map((e) => e.clave);
    expect(new Set(claves).size).toBe(claves.length);
    const total = seccionesCatalogo().reduce((n, s) => n + s.entradas.length, 0);
    expect(total).toBe(CATALOGO.length);
  });

  it('cada entrada produce un SVG accesible con <title> e id único', () => {
    const ids = new Set<string>();
    for (const e of [...CATALOGO]) {
      const svg = svgEntrada(e);
      expect(svg).toMatch(/^<svg class="iec" viewBox="-?\d+ -?\d+ \d+ \d+" width="[\d.]+" height="[\d.]+" role="img"/);
      const m = /aria-labelledby="([^"]+)"/.exec(svg);
      expect(m).not.toBeNull();
      expect(svg).toContain(`<title id="${m![1]}">Símbolo: `);
      ids.add(m![1]!);
    }
    for (const e of ESTADOS) {
      const svg = svgEstado(e);
      if (e.clase) expect(svg).toContain(`class="${e.clase} iec-sym `);
      ids.add(/aria-labelledby="([^"]+)"/.exec(svg)![1]!);
    }
    expect(ids.size).toBe(CATALOGO.length + ESTADOS.length);
  });

  it('svgDeSimbolo ajusta el viewBox al contenido (incluidos los rótulos)', () => {
    const svg = svgDeSimbolo(getSymbol('lampara'), { tag: 'H1', rotulo: 'verde Marcha' }, { titulo: 'x', margen: 0 });
    const [, , w] = /viewBox="(-?\d+) (-?\d+) (\d+) (\d+)"/.exec(svg)!.slice(1).map(Number);
    expect(w).toBeGreaterThan(100); // el rótulo «verde · Marcha» queda dentro
  });
});

describe('instantánea estable', () => {
  it('SVG de todos los símbolos del catálogo', () => {
    const salida = Object.fromEntries(CATALOGO.map((e) => [e.clave, aHtml(getSymbol(e.simbolo).render(o(e.opts)))]));
    expect(salida).toMatchSnapshot();
  });
});
