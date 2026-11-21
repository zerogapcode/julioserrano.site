/**
 * Escenarios, fallas y retos del frontmatter de src/content/simuladores/variador-de-frecuencia.mdx:
 * cada escenario se ejecuta con el modelo y cada falla del catálogo produce su síntoma.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import { simuladorSchema } from '../../content/schemas.ts';
import type { FallaCatalogo, PasoEscenario } from './escenarios.ts';
import {
  aplicarAccion, aplicarPlanta, comparar, detallesFallidos, ejecutarEscenario, parsearAccion, textoAccion, validarEscenario,
} from './escenarios.ts';
import { avanzar, crearEstado, entradaAnalogica, entradaDigital, estadoVariador, instalarFalla, lamparas, tensionesEntrada } from './modelo.ts';
import type { EstadoVfd } from './modelo.ts';
import { pulsarTecla } from './teclado.ts';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const MDX = path.join(RAIZ, 'src', 'content', 'simuladores', 'variador-de-frecuencia.mdx');

function frontmatter(): Record<string, unknown> {
  const texto = readFileSync(MDX, 'utf8');
  const m = /^---\n([\s\S]*?)\n---/.exec(texto);
  if (!m?.[1]) throw new Error('El .mdx no tiene frontmatter');
  return parse(m[1]) as Record<string, unknown>;
}

const crudo = frontmatter();
const r = simuladorSchema.safeParse(crudo);
const datos = r.success ? r.data : null;
const catalogo: FallaCatalogo[] = (datos?.fallas ?? []).map((f) => ({ id: f.id, tipo: f.tipo, objetivo: f.objetivo }));

describe('frontmatter del simulador', () => {
  it('cumple simuladorSchema', () => {
    expect(r.success, r.success ? '' : JSON.stringify(r.error.issues, null, 2)).toBe(true);
  });
  it('es un simulador personalizado con su componente', () => {
    expect(datos?.motor).toBe('personalizado');
    expect(datos?.componente).toBe('variador-de-frecuencia');
    expect(datos?.estado).toBe('generado');
  });
  it('tiene retos r1…rN consecutivos', () => {
    const ids = (datos?.retos ?? []).map((x) => x.id);
    expect(ids.length).toBeGreaterThanOrEqual(5);
    expect(ids).toEqual(ids.map((_, i) => `r${i + 1}`));
  });
  it('el título cabe en el <title> y lleva tildes', () => {
    expect(datos?.titulo.length ?? 99).toBeLessThanOrEqual(54);
    expect(datos?.titulo).toMatch(/[áéíóú]/);
  });
});

describe('escenarios del frontmatter', () => {
  const escenarios = datos?.escenarios ?? [];
  it('hay escenarios', () => expect(escenarios.length).toBeGreaterThanOrEqual(5));
  for (const esc of escenarios) {
    it(`«${esc.id}» es válido y se cumple`, () => {
      const pasos: PasoEscenario[] = esc.pasos;
      expect(validarEscenario(pasos, { fallas: catalogo, previas: datos?.estadoInicial ?? [] })).toEqual([]);
      const res = ejecutarEscenario(pasos, { fallas: catalogo, previas: datos?.estadoInicial ?? [] });
      expect(detallesFallidos(res)).toEqual([]);
      expect(res.ok).toBe(true);
    });
    it(`«${esc.id}»: cada paso tiene texto para el modo guiado`, () => {
      for (const p of esc.pasos) expect(textoAccion(p.accion)).not.toBe(p.accion);
    });
  }
});

/** Estado de la planta (modo diagnóstico) con una falla del catálogo instalada. */
function planta(id?: string): EstadoVfd {
  const s = crearEstado();
  aplicarPlanta(s);
  if (id) {
    const f = catalogo.find((x) => x.id === id);
    if (!f) throw new Error(`falta la falla ${id}`);
    expect(instalarFalla(s, { tipo: f.tipo, objetivo: f.objetivo })).toBeNull();
  }
  s.eventos = [];
  return s;
}

function accion(s: EstadoVfd, t: string): void {
  const a = parsearAccion(t);
  if ('error' in a) throw new Error(a.error);
  const err = aplicarAccion(s, a, { fallas: catalogo });
  if (err) throw new Error(`${t}: ${err}`);
}

describe('catálogo de fallas (modo diagnóstico)', () => {
  it('todas las fallas existen en el modelo', () => {
    expect(catalogo.length).toBeGreaterThanOrEqual(5);
    for (const f of catalogo) expect(instalarFalla(crearEstado(), { tipo: f.tipo, objetivo: f.objetivo }), f.id).toBeNull();
  });

  it('sin falla, la planta arranca por bornes con -R1 al máximo y llega a 60 Hz', () => {
    const s = planta();
    accion(s, 'cerrar S1');
    avanzar(s, 12000);
    expect(estadoVariador(s)).toBe('marcha');
    expect(Math.abs(s.f)).toBeCloseTo(60, 1);
    expect(s.falla).toBeNull();
  });

  it('D01: AI1 abierto → marcha a 0 Hz con -H1 encendida', () => {
    const s = planta('D01');
    accion(s, 'cerrar S1');
    avanzar(s, 5000);
    expect(lamparas(s).H1).toBe(true);
    expect(s.f).toBe(0);
    expect(entradaAnalogica(s)).toBe(0);
    expect(s.i).toBeGreaterThan(3);
    expect(s.w).toBe(0);
  });

  it('D02: -S1 no cierra → no arranca adelante; atrás sí', () => {
    const s = planta('D02');
    accion(s, 'cerrar S1');
    avanzar(s, 3000);
    expect(s.inversor).toBe(false);
    expect(entradaDigital(s, 1)).toBe(false);
    accion(s, 'abrir S1');
    accion(s, 'cerrar S2');
    avanzar(s, 3000);
    expect(s.inversor).toBe(true);
    expect(s.f).toBeLessThan(0);
  });

  it('D03: falta L3 → en vacío marcha, con carga dispara UV', () => {
    const s = planta('D03');
    expect(tensionesEntrada(s)).toEqual([480, 0, 0]);
    accion(s, 'carga ligera');
    accion(s, 'cerrar S1');
    avanzar(s, 12000);
    expect(s.falla).toBeNull();
    accion(s, 'abrir S1');
    avanzar(s, 11000);
    accion(s, 'carga nominal');
    accion(s, 'cerrar S1');
    avanzar(s, 12000);
    expect(s.falla).toBe('UV');
  });

  it('D04: -K2 cierra tarde → OC al arrancar, incluso en vacío', () => {
    const s = planta('D04');
    accion(s, 'carga ligera');
    accion(s, 'cerrar S1');
    expect(s.k2).toBe(false);
    avanzar(s, 2000);
    expect(s.falla).toBe('OC');
  });

  it('D05: P02 = 8 A → OL con la carga normal', () => {
    const s = planta('D05');
    expect(s.p.P02).toBe(8);
    accion(s, 'cerrar S1');
    avanzar(s, 30000);
    expect(s.falla).toBe('OL');
    expect(s.devanado).toBeLessThan(1.44);
  });

  it('D06: bobina de -K2 abierta → 60 Hz y 0 A, motor quieto', () => {
    const s = planta('D06');
    accion(s, 'cerrar S1');
    avanzar(s, 12000);
    expect(Math.abs(s.f)).toBeCloseTo(60, 1);
    expect(s.i).toBe(0);
    expect(s.w).toBe(0);
    expect(lamparas(s).H1).toBe(true);
  });
});

describe('gramática de acciones', () => {
  it.each([
    ['marcha', 'tecla'],
    ['ajustar P05 1,5', 'ajustar'],
    ['Ajustar p05 a 1.5 s', 'ajustar'],
    ['referencia 45 Hz', 'referencia'],
    ['potenciómetro 7,5 V', 'potenciometro'],
    ['cerrar -S1', 'selector'],
    ['pulsar y soltar S3', 'pulso'],
    ['abrir Q1', 'q1'],
    ['cerrar K2', 'k2'],
    ['carga inercia', 'carga'],
    ['red hundimiento', 'red'],
    ['corte', 'red'],
    ['hueco', 'hueco'],
    ['perder L3', 'fase'],
    ['frenado sí', 'frenado'],
    ['esperar 1,5 s', 'esperar'],
    ['esperar 300 ms', 'esperar'],
    ['falla D01', 'falla'],
    ['sin fallas', 'reparar'],
  ])('«%s» → %s', (t, tipo) => {
    const a = parsearAccion(t);
    expect('error' in a ? a.error : a.tipo).toBe(tipo);
  });

  it('rechaza acciones desconocidas, tiempos ambiguos y parámetros inexistentes', () => {
    for (const t of ['volar', 'esperar 1.000 s', 'ajustar P99 3', 'potenciometro 12'])
      expect('error' in parsearAccion(t), t).toBe(true);
  });

  it('esperar convierte s y ms', () => {
    expect(parsearAccion('esperar 1,5 s')).toEqual({ tipo: 'esperar', ms: 1500 });
    expect(parsearAccion('esperar 250 ms')).toEqual({ tipo: 'esperar', ms: 250 });
  });

  it('comparar admite números con tolerancia y rangos con coma', () => {
    const s = crearEstado();
    expect(comparar(s, 'bus', 680).ok).toBe(true);
    expect(comparar(s, 'bus', '670..690').ok).toBe(true);
    expect(comparar(s, 'bus', '>700').ok).toBe(false);
    expect(comparar(s, 'AI1', '<0,5').ok).toBe(true);
    expect(comparar(s, 'estado', 'listo').ok).toBe(true);
    expect(comparar(s, 'falla', 'ninguna').ok).toBe(true);
    expect(comparar(s, 'H1', false).ok).toBe(true);
    expect(comparar(s, 'desconocida', 1).error).toBeTruthy();
    expect(comparar(s, 'I', '9.5..11').esp).toBe('9,5 a 11');
    expect(comparar(s, 'estado', 'volando').error).toBeTruthy();
  });

  it('validarEscenario detecta fallas fuera del catálogo y claves desconocidas', () => {
    const errs = validarEscenario([{ accion: 'falla D99' }, { accion: 'marcha', espera: { velocidad: 3 } }], { fallas: catalogo });
    expect(errs.length).toBe(2);
  });

  it('un paso que no se cumple se informa con su número', () => {
    const res = ejecutarEscenario([{ accion: 'marcha', espera: { estado: 'falla' } }]);
    expect(res.ok).toBe(false);
    expect(detallesFallidos(res)[0]).toMatch(/^paso 1/);
  });

  it('la tecla I con mando por bornes no arranca (error del escenario)', () => {
    const s = crearEstado({ parametros: { P09: 1 } });
    const a = parsearAccion('marcha');
    if ('error' in a) throw new Error(a.error);
    expect(aplicarAccion(s, a)).toMatch(/no arrancó/);
    expect(pulsarTecla(s, 'marcha')).toMatch(/bornes/);
  });
});
