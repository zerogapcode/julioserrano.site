import { describe, expect, it } from 'vitest';
import { parseEsquema } from '../../ladder/index.ts';
import { svgCableado, svgLadder } from './dibujo.ts';
import { construirSimulador, EQUIVALENCIAS, RELES_DSL } from './vista.ts';
import type { ConfigPlc } from './vista.ts';
import { cablearS1, crearPlc, ponerFalla, pulsar, asentar } from './motor.ts';

const FALLA = { id: 'F01', nivel: 'basico' as const, tipo: 'cable-abierto', objetivo: '%IX0.0', sintoma: 's', explicacion: 'e' };
const ESC = { id: 'e1', titulo: 'Uno <y> dos', pasos: [{ accion: 'pulsar y soltar S2', espera: { K1: true } }] };

function datos(html: string): ConfigPlc {
  const m = /<script type="application\/json" data-plc-datos>([\s\S]*?)<\/script>/.exec(html);
  if (!m?.[1]) throw new Error('sin datos');
  return JSON.parse(m[1]) as ConfigPlc;
}

describe('esquema de relés equivalente', () => {
  it('es DSL válido y sin avisos', () => {
    const r = parseEsquema(RELES_DSL);
    expect(r.errores).toEqual([]);
    expect(r.avisos).toEqual([]);
  });
});

describe('svgLadder', () => {
  it('dibuja los tres renglones con direcciones IEC y sus valores', () => {
    const d = svgLadder({ id: 'x' });
    expect(d.svg).toMatch(/^<svg class="iec plc-ld"/);
    for (const t of ['%IX0.0', '%IX0.1', '%IX0.2', '%QX0.0', '%QX0.1', '%QX0.2']) expect(d.svg).toContain(t);
    for (const id of ['r1-0', 'r1-1', 'r1-2', 'r1-3', 'r2-0', 'r3-0']) expect(d.svg).toContain(`data-ct="${id}"`);
    for (const c of ['r1', 'r2', 'r3']) expect(d.svg).toContain(`data-coil="${c}"`);
    expect(d.svg).toContain('data-instr-nc');
    expect(d.svg).toContain('<title id="x-ld-t">');
    expect(d.lineas.length).toBeGreaterThan(2);
  });

  it('en reposo la barra izquierda y los contactos cerrados llevan flujo', () => {
    const d = svgLadder({ id: 'x' });
    expect(d.svg).toMatch(/data-riel[^>]*class="[^"]*is-current|class="[^"]*is-current[^"]*"[^>]*data-riel/);
    expect(d.svg).toMatch(/class="plc-ct plc-true plc-val-1" data-ct="r1-0"/);
    expect(d.svg).not.toMatch(/class="plc-bobina is-on" data-coil="r1"/);
  });

  it('con el motor en marcha la bobina %QX0.0 se dibuja energizada', () => {
    const s = crearPlc();
    pulsar(s, 'S2');
    asentar(s);
    expect(svgLadder({ id: 'x', estado: s }).svg).toMatch(/class="plc-bobina is-on" data-coil="r1"/);
  });

  it('sin colores literales', () => {
    expect(svgLadder({ id: 'x' }).svg).not.toMatch(/#[0-9a-f]{3,6}\b|rgb\(/i);
    expect(svgCableado({ id: 'x' }).svg).not.toMatch(/#[0-9a-f]{3,6}\b|rgb\(/i);
  });
});

describe('svgCableado', () => {
  it('dibuja -S1 de las dos formas, -S2, -F2, las salidas y los LED', () => {
    const d = svgCableado({ id: 'x' });
    for (const el of ['S1:11-12', 'S1:13-14', 'S2:13-14', 'F2:95-96', 'F3', 'A1:%QX0.0', 'A1:%QX0.1', 'A1:%QX0.2']) expect(d.svg).toContain(`data-el="${el}"`);
    for (const l of ['K1', 'H1', 'H2']) expect(d.svg).toContain(`data-load="${l}"`);
    for (const l of ['%IX0.0', '%IX0.1', '%IX0.2', '%QX0.0', '%QX0.1', '%QX0.2', 'run']) expect(d.svg).toContain(`data-led="${l}"`);
    expect(d.svg).toContain('data-cableado="nc"');
    expect(d.svg).toContain('data-cableado="na"');
    expect(d.svg).toContain('data-rotura="%IX0.0"');
    expect(d.svg).toContain('L+ 24 V CC');
    expect(d.svg).toContain('120 V CA');
  });

  it('refleja el estado inicial: LED de %IX0.0 y %IX0.2 encendidos', () => {
    const svg = svgCableado({ id: 'x' }).svg;
    const clase = (led: string) => new RegExp(`<circle[^>]*data-led="${led}"[^>]*>`).exec(svg)?.[0].match(/class="([^"]*)"/)?.[1];
    expect(clase('%IX0.0')).toBe('plc-led is-on');
    expect(clase('%IX0.1')).toBe('plc-led');
    expect(clase('%IX0.2')).toBe('plc-led is-on');
    expect(clase('run')).toBe('plc-led is-on');
  });

  it('acepta cualquier estado (cableado NA con cable roto)', () => {
    const s = crearPlc();
    cablearS1(s, 'na');
    ponerFalla(s, '%IX0.0', 'cable-abierto');
    expect(() => svgCableado({ id: 'x', estado: s })).not.toThrow();
  });
});

describe('construirSimulador', () => {
  const { html, avisos } = construirSimulador({ id: 'ladder-plc', codigo: 'SIM-08', titulo: 'Prueba', fallas: [FALLA], escenarios: [ESC] });

  it('arma el elemento con los tres dibujos, el ciclo y los controles', () => {
    expect(html.startsWith('<plc-sim class="sim plc"')).toBe(true);
    expect(html).toContain('id="sim-ladder-plc"');
    expect(html).toContain('class="iec plc-ld"');
    expect(html).toContain('class="iec plc-io"');
    expect(html).toContain('class="iec iec-esquema"');
    for (const c of ['pulsador', 'paso', 'ciclo', 'run', 'red', 'cablear', 'instr', 'sobrecarga', 'rearmar', 'falla', 'retener', 'reiniciar', 'ejecucion', 'modo', 'escenario']) {
      expect(html, c).toContain(`data-ctl="${c}"`);
    }
    expect(html).toContain('role="status"');
    expect(html).toContain('data-sim-log');
    expect(avisos).toEqual([]);
  });

  it('los ids del documento no se repiten', () => {
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('cada aria-labelledby apunta a un id existente', () => {
    const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
    for (const m of html.matchAll(/aria-labelledby="([^"]+)"/g)) expect(ids.has(m[1]), m[1]).toBe(true);
  });

  it('pasa los datos al cliente sin romper el <script>', () => {
    const d = datos(html);
    expect(d.fallas[0]?.nombre).toBe('Cable roto entre -S1 y la entrada %IX0.0');
    expect(d.escenarios[0]?.titulo).toBe('Uno <y> dos');
    expect(html).not.toContain('Uno <y> dos</script>');
  });

  it('coma decimal en los textos visibles', () => {
    const visible = html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ');
    expect(visible).not.toMatch(/\d\.\d\s?(s|V|ms)\b/);
  });

  it('versión compacta: solo programa, estado y pulsadores', () => {
    const c = construirSimulador({ id: 'ladder-plc', codigo: 'SIM-08', titulo: 'Prueba', compacto: true, fallas: [FALLA], escenarios: [ESC] }).html;
    expect(c).toContain('sim-compacto');
    expect(c).toContain('id="sim-ladder-plc-c"');
    expect(c).toContain('class="iec plc-ld"');
    expect(c).not.toContain('class="iec plc-io"');
    expect(c).not.toContain('data-ctl="escenario"');
    expect(datos(c).fallas).toEqual([]);
  });

  it('rechaza fallas que el modelo no conoce', () => {
    expect(() => construirSimulador({ id: 'x', codigo: 'SIM-08', titulo: 't', fallas: [{ ...FALLA, objetivo: 'K1:13-14' }] })).toThrow(/no existe/);
  });

  it('la tabla de equivalencias cubre cada elemento del esquema de relés', () => {
    expect(EQUIVALENCIAS).toHaveLength(7);
    for (const e of EQUIVALENCIAS) expect(e).toHaveLength(3);
  });
});
