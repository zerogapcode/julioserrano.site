import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import { simuladorSchema } from '../../content/schemas.ts';
import { renderEsquema } from '../../ladder/index.ts';
import type { Netlist } from '../../ladder/types.ts';
import { CIRCUITOS, INSTALACIONES, type Instalacion } from './circuitos.ts';
import { AUTOMATICAS, comprobar, ejecutarEscenario, parsearAccion, parsearTiempo, textoAccion } from './escenarios.ts';
import { SimBomba, etiquetaFalla } from './modelo.ts';

const netlists = Object.fromEntries(INSTALACIONES.map((i) => [i, renderEsquema(CIRCUITOS[i]).netlist])) as Record<Instalacion, Netlist>;

const MDX = new URL('../../../content/simuladores/control-de-bomba-por-nivel.mdx', import.meta.url);
const crudo = readFileSync(MDX, 'utf8');
const fm = /^---\n([\s\S]*?)\n---/.exec(crudo)?.[1] ?? '';
const datos = simuladorSchema.parse(parse(fm));

describe('lenguaje de acciones', () => {
  it('tiempos con coma decimal y unidades', () => {
    expect(parsearTiempo('5s')).toBe(5000);
    expect(parsearTiempo('5,5 s')).toBe(5500);
    expect(parsearTiempo('500 ms')).toBe(500);
    expect(parsearTiempo('2 min')).toBe(120000);
    expect(parsearTiempo('cinco')).toBeNull();
  });

  it('reconoce todas las acciones (con o sin tildes y guion)', () => {
    const casos: [string, unknown][] = [
      ['selector -S5 on', { tipo: 'selector', on: true }],
      ['Abrir Q1', { tipo: 'q1', on: false }],
      ['rearmar F2', { tipo: 'rearmar' }],
      ['corte', { tipo: 'corte' }],
      ['retorno inestable', { tipo: 'retorno', inestable: true }],
      ['perder L3', { tipo: 'fase', fase: 'L3', perdida: true }],
      ['tensión muy baja', { tipo: 'tension', valor: 'muy-baja' }],
      ['agua intermitente', { tipo: 'agua', valor: 'intermitente' }],
      ['consumo alto', { tipo: 'consumo', valor: 'alto' }],
      ['diferencial estrecho', { tipo: 'diferencial', valor: 'estrecho' }],
      ['retardo -F4 10 s', { tipo: 'retardo', ms: 10000 }],
      ['quitar puente K5', { tipo: 'puente', dev: 'K5', on: false }],
      ['instalación hidroneumático', { tipo: 'instalacion', valor: 'hidroneumatico' }],
      ['nivel cisterna 30', { tipo: 'nivel', recipiente: 'cisterna', valor: 30 }],
      ['presión 25', { tipo: 'nivel', recipiente: 'presion', valor: 25 }],
      ['falla d03', { tipo: 'falla', id: 'D03' }],
    ];
    for (const [t, esperado] of casos) expect(parsearAccion(t), t).toEqual(esperado);
    expect(parsearAccion('bailar')).toHaveProperty('error');
  });

  it('cada acción tiene una instrucción en español', () => {
    for (const e of datos.escenarios)
      for (const p of e.pasos) {
        const a = parsearAccion(p.accion);
        expect('error' in a, p.accion).toBe(false);
        if (!('error' in a)) expect(textoAccion(a)).toMatch(/\.$/);
      }
    expect(AUTOMATICAS.has('esperar')).toBe(true);
  });

  it('las comprobaciones informan claves desconocidas y comparan números', () => {
    const f = new SimBomba(netlists).foto();
    expect(comprobar(f, { 'cisterna>=': 80, K1: false })).toEqual([]);
    expect(comprobar(f, { 'cisterna<': 50 })).toHaveLength(1);
    expect(comprobar(f, { inventada: true })[0]).toMatch(/clave desconocida/);
  });
});

describe('frontmatter de SIM-06', () => {
  it('cumple el esquema y es personalizado sin circuito ladder', () => {
    expect(datos.motor).toBe('personalizado');
    expect(datos.componente).toBe('control-de-bomba-por-nivel');
    expect(datos.circuito).toBeUndefined();
    expect(datos.estado).toBe('generado');
  });

  it('retos r1…r6 en orden', () => {
    expect(datos.retos.map((r) => r.id)).toEqual(['r1', 'r2', 'r3', 'r4', 'r5', 'r6']);
  });

  it('las fallas tienen objetivos que el modelo entiende', () => {
    const ids = new Set<string>();
    for (const f of datos.fallas) {
      expect(ids.has(f.id), f.id).toBe(false);
      ids.add(f.id);
      expect(etiquetaFalla(f.objetivo, f.tipo)).not.toMatch(/: /);
      const sim = new SimBomba(netlists, { s5: true });
      expect(() => sim.falla(f.objetivo, f.tipo)).not.toThrow();
    }
  });

  for (const e of datos.escenarios) {
    it(`escenario «${e.id}»`, () => {
      const r = ejecutarEscenario(netlists, e.pasos, datos.fallas);
      const fallidos = r.pasos.filter((p) => !p.ok).map((p) => `paso ${p.n} «${p.accion}»: ${p.errores.join('; ')}`);
      expect(fallidos, fallidos.join('\n')).toEqual([]);
    });
  }
});
