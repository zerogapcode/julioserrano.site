import { readFileSync } from 'node:fs';
import type { Element } from 'hast';
import { describe, expect, it } from 'vitest';
import { compilarDetallado } from './compile.ts';
import { parseEsquema } from './dsl/parser.ts';
import { describirEsquema } from './describe.ts';
import { disponerMando, disponerPotencia } from './layout.ts';
import { calcularEstado, estadoPotencia, svgDePlano, svgTexto, type EstadoEsquema } from './render.ts';
import { renderEsquema } from './index.ts';

const fuente = (f: string) => readFileSync(new URL(`./dsl/ejemplos/${f}.esq`, import.meta.url), 'utf8');

function arbol(f: string, estado?: EstadoEsquema): Element {
  const pr = parseEsquema(fuente(f));
  const c = compilarDetallado(pr.programa!);
  const pl = disponerMando(c);
  const est = estado ? calcularEstado(c.netlist, estado, pl.puntos) : undefined;
  return svgDePlano(pl, { id: 'x', titulo: 'T', descripcion: describirEsquema(pr.programa!).texto, ...(est ? { estado: est } : {}) });
}

function todos(e: Element): Element[] {
  const out: Element[] = [e];
  for (const c of e.children) if (c.type === 'element') out.push(...todos(c));
  return out;
}

const clases = (e: Element | undefined): string[] => (Array.isArray(e?.properties['className']) ? (e.properties['className'] as string[]) : []);

describe('svg del mando', () => {
  const svg = arbol('01-arranque-directo');
  const els = todos(svg);

  it('raíz accesible: viewBox, role="img", <title> y <desc> enlazados', () => {
    expect(svg.tagName).toBe('svg');
    expect(clases(svg)).toEqual(['iec', 'iec-esquema']);
    expect(String(svg.properties['viewBox'])).toMatch(/^-?\d+ -?\d+ \d+ \d+$/);
    expect(svg.properties['role']).toBe('img');
    expect(svg.properties['ariaLabelledBy']).toEqual(['x-titulo']);
    expect(svg.properties['ariaDescribedBy']).toEqual(['x-desc']);
    const [t, d] = svg.children as Element[];
    expect([t?.tagName, t?.properties['id']]).toEqual(['title', 'x-titulo']);
    expect([d?.tagName, d?.properties['id']]).toEqual(['desc', 'x-desc']);
    expect(JSON.stringify(d?.children)).toContain('Vía 1: desde L1');
  });

  it('cada tramo de conductor lleva data-node; cada elemento data-el (o data-load) con data-a y data-b', () => {
    const capa = els.find((e) => clases(e).includes('iec-capa-cable'))!;
    const tramos = todos(capa).filter((e) => (e.tagName === 'line' || e.tagName === 'polyline') && clases(e).includes('iec-w'));
    expect(tramos.length).toBeGreaterThan(10);
    for (const t of tramos) expect(typeof t.properties['dataNode']).toBe('string');
    const conEl = els.filter((e) => typeof e.properties['dataEl'] === 'string' && !clases(e).includes('iec-hilo') && e.properties['dataEl'] !== 'F3');
    expect(conEl.map((e) => e.properties['dataEl']).sort()).toEqual(['F2:95-96', 'F2:97-98', 'K1:13-14', 'K1:43-44', 'S1:11-12', 'S2:13-14']);
    for (const e of conEl) {
      expect(typeof e.properties['dataA']).toBe('string');
      expect(typeof e.properties['dataB']).toBe('string');
    }
    expect(els.filter((e) => typeof e.properties['dataLoad'] === 'string').map((e) => e.properties['dataLoad'])).toEqual(['K1', 'H1', 'H2']);
    const hilos = els.filter((e) => clases(e).includes('iec-hilo')).map((e) => e.properties['dataEl']);
    expect(hilos).toEqual(['{2}', '{3}', '{4}']);
  });

  it('puntos de prueba invisibles con data-tp y data-node', () => {
    const tps = els.filter((e) => typeof e.properties['dataTp'] === 'string');
    expect(tps.map((e) => e.properties['dataTp'])).toEqual(expect.arrayContaining(['L1', 'N', 'F3:1', 'F3:2', 'F2:95', 'S1:12', 'K1:14', 'K1:A1', 'H2:X2', '{3}']));
    for (const t of tps) {
      expect(t.properties['fill']).toBe('transparent');
      expect(typeof t.properties['dataNode']).toBe('string');
    }
  });

  it('sin colores literales: solo clases y currentColor', () => {
    expect(JSON.stringify(svg)).not.toMatch(/#[0-9a-fA-F]{3,6}\b/);
  });
});

describe('estado estático', () => {
  it('marcha sostenida: S2 soltado, K1 energizado → retención accionada, corriente hasta la bobina y H1 encendida', () => {
    const els = todos(arbol('01-arranque-directo', { energizados: ['K1'] }));
    const por = (k: string, v: string) => els.find((e) => e.properties[k] === v);
    expect(clases(por('dataEl', 'K1:13-14'))).toEqual(expect.arrayContaining(['is-actuated', 'is-current']));
    expect(clases(por('dataEl', 'K1:43-44'))).toEqual(expect.arrayContaining(['is-actuated', 'is-current']));
    expect(clases(por('dataEl', 'S2:13-14'))).toContain('is-live-a');
    expect(clases(por('dataEl', 'S2:13-14'))).not.toContain('is-actuated');
    expect(clases(por('dataLoad', 'K1'))).toEqual(expect.arrayContaining(['is-on', 'is-current']));
    expect(clases(por('dataLoad', 'H1'))).toContain('is-on');
    expect(clases(por('dataLoad', 'H2'))).not.toContain('is-on');
    expect(clases(por('dataEl', 'F2:97-98'))).toContain('is-live-a');
    expect(clases(por('dataEl', 'F2:97-98'))).not.toContain('is-actuated');
    expect(clases(por('dataEl', 'F3'))).toEqual(expect.arrayContaining(['is-current']));
  });

  it('térmico disparado: 95-96 abre, 97-98 cierra y enciende H2', () => {
    const els = todos(arbol('01-arranque-directo', { disparados: ['F2'] }));
    const por = (k: string, v: string) => els.find((e) => e.properties[k] === v);
    expect(clases(por('dataEl', 'F2:95-96'))).toEqual(expect.arrayContaining(['is-actuated', 'is-live-a']));
    expect(clases(por('dataEl', 'F2:95-96'))).not.toContain('is-live');
    expect(clases(por('dataEl', 'F2:97-98'))).toEqual(expect.arrayContaining(['is-actuated', 'is-current']));
    expect(clases(por('dataLoad', 'H2'))).toContain('is-on');
  });

  it('avisa de un estado incoherente', () => {
    const pr = parseEsquema(fuente('01-arranque-directo'));
    const c = compilarDetallado(pr.programa!);
    expect(calcularEstado(c.netlist, { energizados: ['K1'], disparados: ['F2'] }).avisos).toEqual([
      'Estado: -K1 figura como energizado, pero con ese estado su vía no tiene tensión',
    ]);
    expect(calcularEstado(c.netlist, { pulsados: ['S2'] }).avisos).toEqual(['Estado: la bobina -K1 tiene tensión con ese estado; añádela a «energizados»']);
    expect(calcularEstado(c.netlist, { pulsados: ['S9'] }).avisos[0]).toBe('Estado: «S9» no está en el esquema');
  });

  it('temporizados solo si se indican; vivos adicionales', () => {
    const pr = parseEsquema(fuente('04-estrella-triangulo'));
    const c = compilarDetallado(pr.programa!);
    const e1 = calcularEstado(c.netlist, { energizados: ['K4', 'K1', 'K2'] });
    expect(e1.accionados.has('K4:15-16')).toBe(false);
    const e2 = calcularEstado(c.netlist, { energizados: ['K4', 'K1', 'K3'], pulsados: ['K4:15-16', 'K4:15-18'] });
    expect([e2.accionados.has('K4:15-16'), e2.accionados.has('K4:15-18')]).toEqual([true, true]);
    expect(e2.avisos).toEqual([]);
    const e3 = calcularEstado(c.netlist, { vivos: ['{3}'] });
    expect(e3.vivos.has(c.hilos.get('3')!)).toBe(true);
  });

  it('potencia: estrella con K1 y K2; motor en marcha y polos con corriente', () => {
    const p = parseEsquema(fuente('04-estrella-triangulo')).programa!;
    const e = estadoPotencia(p, { energizados: ['K1', 'K2', 'K4'] });
    expect(e.encendidas.has('M1')).toBe(true);
    expect([...e.accionados].sort()).toEqual(['K1:1-2', 'K1:3-4', 'K1:5-6', 'K2:1-2', 'K2:3-4', 'K2:5-6', 'Q1:1-2', 'Q1:3-4', 'Q1:5-6']);
    expect(e.clases?.get('K3:1-2')).toEqual(['is-live-a']);
    expect(e.corriente.has('pot:estrella')).toBe(true);
    const corto = estadoPotencia(p, { disparados: ['Q1'] });
    expect(corto.encendidas.size).toBe(0);
  });
});

describe('estado estático: correcciones de la revisión', () => {
  const estado = (src: string, e: EstadoEsquema) => {
    const pr = parseEsquema(src);
    if (!pr.programa) throw new Error(JSON.stringify(pr.errores));
    return calcularEstado(compilarDetallado(pr.programa).netlist, e);
  };

  it('temporizador a la desconexión energizado: sus temporizados se accionan solos (ejemplo 07)', () => {
    const e = estado(fuente('07-mando-24v'), { energizados: ['K1', 'K3', 'K2', 'H1'] });
    expect(e.accionados.has('K3:15-18')).toBe(true);
    expect(e.conducen.has('K3:15-18')).toBe(true);
    expect(e.encendidas.has('K2')).toBe(true);
    expect(e.avisos).toEqual([]);
    // Sin -K2 en «energizados», el estado avisa: su vía sí tiene tensión.
    expect(estado(fuente('07-mando-24v'), { energizados: ['K1', 'K3', 'H1'] }).avisos).toEqual([
      'Estado: la bobina -K2 tiene tensión con ese estado; añádela a «energizados»',
    ]);
    // Tras parar: bobina sin tensión y contacto aún accionado durante el retardo (en «pulsados»).
    const tras = estado(fuente('07-mando-24v'), { energizados: ['K2'], pulsados: ['K3:15-18'] });
    expect(tras.accionados.has('K3:15-18')).toBe(true);
    expect(tras.avisos).toEqual([]);
  });

  it('temporizador a la conexión energizado: sus temporizados NO se accionan sin indicarlo', () => {
    const e = estado(fuente('04-estrella-triangulo'), { energizados: ['K4', 'K1', 'K2'] });
    expect([e.accionados.has('K4:15-16'), e.accionados.has('K4:15-18')]).toEqual([false, false]);
  });

  it('interruptor en serie en una vía: cerrado (accionado) mientras conduce; abierto si está en «disparados»', () => {
    const src = 'Q2 = interruptor\nS1 = pulsador\nK1 = contactor\nvia: Q2 S1[11-12] K1';
    const e = estado(src, { energizados: ['K1'] });
    expect([e.accionados.has('Q2'), e.conducen.has('Q2'), e.fallas.has('Q2')]).toEqual([true, true, false]);
    const abierto = estado(src, { disparados: ['Q2'] });
    expect([abierto.accionados.has('Q2'), abierto.conducen.has('Q2'), abierto.fallas.has('Q2')]).toEqual([false, false, false]);
    const pr = parseEsquema(src);
    const c = compilarDetallado(pr.programa!);
    const pl = disponerMando(c);
    const els = todos(svgDePlano(pl, { id: 'q', titulo: 'Q', descripcion: 'Q', estado: calcularEstado(c.netlist, { energizados: ['K1'] }, pl.puntos) }));
    expect(clases(els.find((x) => x.properties['dataEl'] === 'Q2'))).toEqual(expect.arrayContaining(['is-actuated', 'is-current']));
  });

  it('relé de supervisión (seguridad positiva): con la red sana 11-14 cerrado y 11-12 abierto; en «disparados», al revés', () => {
    const sana = estado(fuente('05-bomba-nivel'), { pulsados: ['S5'], energizados: ['K5', 'K1', 'H1'] });
    expect([sana.accionados.has('F4:11-14'), sana.conducen.has('F4:11-14')]).toEqual([true, true]);
    expect([sana.accionados.has('F4:11-12'), sana.conducen.has('F4:11-12')]).toEqual([true, false]);
    expect(sana.encendidas.has('H3')).toBe(false);
    expect(sana.avisos).toEqual([]);
    const falla = estado(fuente('05-bomba-nivel'), { pulsados: ['S5'], disparados: ['F4'] });
    expect([falla.conducen.has('F4:11-14'), falla.conducen.has('F4:11-12')]).toEqual([false, true]);
    expect(falla.encendidas.has('H3')).toBe(true);
    expect(falla.avisos).toEqual([]);
  });
});

describe('instantáneas', () => {
  it('arranque directo: mando y potencia', () => {
    const r = renderEsquema(fuente('01-arranque-directo'), { id: 'arranque-directo' });
    expect(r.svg).toMatchSnapshot();
    expect(r.svgPotencia).toMatchSnapshot();
  });
  it('potencia de inversión y de estrella–triángulo', () => {
    for (const f of ['03-inversion', '04-estrella-triangulo']) {
      const p = parseEsquema(fuente(f)).programa!;
      const pot = disponerPotencia(p)!;
      expect(svgTexto(pot, { id: f, titulo: f, descripcion: f })).toMatchSnapshot();
    }
  });
});
