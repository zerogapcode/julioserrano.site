import { describe, expect, it } from 'vitest';
import {
  AVISO_OHMETRO_CON_TENSION, AVISO_OHMETRO_Q1_CERRADO, formatoOhmios, probe, puntosDePrueba, resolverPunto, tensionesPotencia,
} from './probe.ts';
import { PAUSA_CONMUTACION_MS } from './engine.ts';
import { arranqueDirecto, arranqueEstrellaTriangulo, banco, circuito, inversionDeGiro } from './testing.ts';
import type { Banco } from './testing.ts';

const V = (b: Banco, a: string, c = 'N') => probe(b.n, b.s, b.inputs, b.faults, a, c);
const R = (b: Banco, a: string, c: string) => probe(b.n, b.s, b.inputs, b.faults, a, c, { modo: 'ohmios' });
const T = (b: Banco) => tensionesPotencia(b.n, b.s, b.inputs, b.faults);

describe('voltímetro (catálogo D de SIM-05)', () => {
  it('D01 -F3 fundido: F3:1 = 120 V, F3:2 = 0 V', () => {
    const b = banco(arranqueDirecto(), { F3: 'fusible-fundido' });
    expect(V(b, 'F3:1')).toMatchObject({ volts: 120, lectura: '120 V', flotante: false });
    expect(V(b, 'F3:2').volts).toBe(0);
  });

  it('D03 -S1 (11-12) abierto: S1:11 = 120 V, S1:12 = 0 V', () => {
    const b = banco(arranqueDirecto(), { 'S1:11-12': 'contacto-abierto' });
    expect(V(b, 'S1:11').volts).toBe(120);
    expect(V(b, 'S1:12').volts).toBe(0);
  });

  it('D02 cable suelto en -F2:96 sin disparo: 95 = 120 V, 96 = 0 V', () => {
    const b = banco(arranqueDirecto(), { 'F2:96': 'cable-abierto' });
    expect(V(b, 'F2:95').volts).toBe(120);
    expect(V(b, 'F2:96').volts).toBe(0);
  });

  it('D05 retención abierta: K1:14 = 0 V tras soltar S2', () => {
    const b = banco(arranqueDirecto(), { 'K1:13-14': 'contacto-abierto' });
    b.pulsar('S2');
    expect(V(b, 'K1:14').volts).toBe(120);
    b.soltar('S2');
    expect(V(b, 'K1:14').volts).toBe(0);
    expect(V(b, 'K1:13').volts).toBe(120);
  });

  it('D06 bobina abierta: 120 V entre A1 y A2 con S2 pulsado', () => {
    const b = banco(arranqueDirecto(), { K1: 'bobina-abierta' });
    b.pulsar('S2');
    expect(V(b, 'K1:A1', 'K1:A2').volts).toBe(120);
  });

  it('D07 retorno A2–N abierto: A1 y A2 leen 120 V respecto de N', () => {
    const n = circuito({
      dispositivos: { F3: 'fusible', S1: 'pulsador', S2: 'pulsador', K1: 'contactor' },
      alimentacion: 'F3',
      vias: ['S1[11-12] (S2[13-14] | K1[13-14]) K1 {7}'],
    });
    const b = banco(n, { '{7}': 'cable-abierto' });
    b.pulsar('S2');
    expect(b.bobina('K1')).toBe(false);
    expect(V(b, 'K1:A1').volts).toBe(120);
    expect(V(b, 'K1:A2').volts).toBe(120); // por la bobina, con el voltímetro de alta impedancia
    expect(V(b, 'K1:A1', 'K1:A2').volts).toBe(0);
  });

  it('D07 en la netlist estándar: borne A2 suelto («K1:A2»): A1 = 120 V y A2 = 120 V respecto de N', () => {
    const b = banco(arranqueDirecto(), { 'K1:A2': 'cable-abierto' });
    b.pulsar('S2');
    expect(b.bobina('K1')).toBe(false);
    expect(V(b, 'K1:A1').volts).toBe(120);
    expect(V(b, 'K1:A2')).toMatchObject({ volts: 120, flotante: false }); // a través de la bobina
    expect(V(b, 'K1:A1', 'K1:A2').volts).toBe(0);
    // Bajo bloqueo: la bobina mide 80 Ω en sus bornes, pero A2–N está abierto.
    b.soltar('S2').abrir('Q1');
    expect(R(b, 'K1:A1', 'K1:A2').lectura).toBe('80,0 Ω');
    expect(R(b, 'K1:A2', 'N').lectura).toBe('OL');
    // Sin la falla, A2 es el neutro.
    const c = banco(arranqueDirecto());
    c.pulsar('S2');
    expect(V(c, 'K1:A2').volts).toBe(0);
    c.soltar('S1').abrir('Q1');
    expect(R(c, 'K1:A2', 'N').lectura).toBe('0,0 Ω');
  });

  it('borne A1 suelto: el conductor tiene tensión, el borne de la bobina no', () => {
    const b = banco(arranqueDirecto(), { 'K1:A1': 'cable-abierto' });
    b.pulsar('S2');
    expect(b.bobina('K1')).toBe(false);
    expect(V(b, '{4}').volts).toBe(120);
    expect(V(b, 'K1:A1').volts).toBe(0);
  });

  it('D08 -H1 fundida: 120 V en sus bornes con el motor en marcha', () => {
    const b = banco(arranqueDirecto(), { H1: 'lampara-fundida' });
    b.pulsar('S2').soltar('S2');
    expect(V(b, 'H1:X1', 'H1:X2').volts).toBe(120);
  });

  it('nodo flotante: 0 V (o tensión fantasma con voltímetro de alta impedancia en nivel avanzado)', () => {
    const b = banco(arranqueDirecto());
    b.pulsar('S1'); // {3} queda aislado: S1 abierto y S2/K1 abiertos
    const m = V(b, 'S1:12');
    expect(m.flotante).toBe(true);
    expect(m.volts).toBe(0);
    const f = probe(b.n, b.s, b.inputs, b.faults, 'S1:12', 'N', { fantasma: true });
    expect(f.volts).toBe(48);
    expect(f.lectura).toBe('48 V (tensión fantasma)');
    const loz = probe(b.n, b.s, b.inputs, b.faults, 'S1:12', 'N', { fantasma: true, loz: true });
    expect(loz.volts).toBe(0);
  });

  it('variante de 24 V', () => {
    const b = banco(arranqueDirecto());
    expect(probe(b.n, b.s, b.inputs, b.faults, 'F3:1', 'N', { tension: 24 }).lectura).toBe('24 V');
  });

  it('punto inexistente: error claro', () => {
    const b = banco(arranqueDirecto());
    expect(V(b, 'K9:A1').error).toContain('«K9:A1» no existe');
  });
});

describe('óhmetro', () => {
  it('con tensión: error didáctico y sin lectura', () => {
    const b = banco(arranqueDirecto());
    const m = R(b, 'K1:A1', 'K1:A2');
    expect(m.error).toBe(AVISO_OHMETRO_CON_TENSION);
    expect(m.lectura).toBe('—');
    expect(m.ohmios).toBeNull();
  });

  it('con -Q1 abierto: bobina ≈ 80 Ω, contacto cerrado 0,1 Ω, contacto abierto OL', () => {
    const b = banco(arranqueDirecto());
    b.abrir('Q1');
    expect(R(b, 'K1:A1', 'K1:A2')).toMatchObject({ ohmios: 80, lectura: '80,0 Ω' });
    expect(R(b, 'S1:11', 'S1:12')).toMatchObject({ lectura: '0,1 Ω' });
    expect(R(b, 'S2:13', 'S2:14')).toMatchObject({ ohmios: null, lectura: 'OL' });
  });

  it('con -Q1 cerrado aunque no haya tensión (corte de red o L1 perdida): exige abrir -Q1', () => {
    const b = banco(arranqueDirecto());
    b.red(false);
    expect(b.vista().fuente).toBe(false);
    expect(R(b, 'K1:A1', 'K1:A2')).toMatchObject({ error: AVISO_OHMETRO_Q1_CERRADO, lectura: '—', ohmios: null, volts: 0 });
    b.red(true).perder('L1');
    expect(R(b, 'K1:A1', 'K1:A2').error).toBe(AVISO_OHMETRO_Q1_CERRADO);
    b.abrir('Q1');
    expect(R(b, 'K1:A1', 'K1:A2')).toMatchObject({ lectura: '80,0 Ω' });
    expect(R(b, 'K1:A1', 'K1:A2').error).toBeUndefined();
  });

  it('D06 bajo bloqueo: bobina abierta lee OL', () => {
    const b = banco(arranqueDirecto(), { K1: 'bobina-abierta' });
    b.abrir('Q1');
    expect(R(b, 'K1:A1', 'K1:A2').lectura).toBe('OL');
  });

  it('formato de resistencias', () => {
    expect(formatoOhmios(0.1)).toBe('0,1 Ω');
    expect(formatoOhmios(1250)).toBe('1,25 kΩ');
    expect(formatoOhmios(null)).toBe('OL');
  });
});

describe('puntos de prueba y potencia', () => {
  it('lista bornes rotulados y resuelve conductores numerados', () => {
    const n = arranqueDirecto();
    const ids = puntosDePrueba(n).map((p) => p.id);
    for (const id of ['L1', 'N', 'F3:1', 'F3:2', 'F2:95', 'F2:96', 'S1:11', 'S1:12', 'S2:13', 'S2:14', 'K1:13', 'K1:14', 'K1:A1', 'K1:A2', 'H1:X1', '{3}']) {
      expect(ids).toContain(id);
    }
    expect(resolverPunto(n, '{3}')).toBe(n.nodes.find((x) => x.label === '3')?.id);
    expect(resolverPunto(n, 'K1:A1')).toBe(n.loads.find((l) => l.id === 'K1')?.a);
    expect(resolverPunto(n, 'nada')).toBeNull();
    // Mismo potencial a ambos lados de un conductor numerado sano.
    const b = banco(n);
    b.pulsar('S2');
    expect(V(b, '{4}').volts).toBe(V(b, 'K1:14').volts);
  });

  it('D10 pérdida de L3 aguas arriba: falta tensión entre fases en bornes del motor', () => {
    const b = banco(arranqueDirecto());
    b.pulsar('S2').soltar('S2');
    expect(tensionesPotencia(b.n, b.s, b.inputs, b.faults)).toMatchObject({ 'L1-L2': 208, 'L2-L3': 208, 'L3-L1': 208 });
    b.perder('L3');
    expect(tensionesPotencia(b.n, b.s, b.inputs, b.faults)).toMatchObject({ 'L1-L2': 208, 'L2-L3': 0, 'L3-L1': 0 });
    expect(T(b).aguasArriba).toEqual({ L1: true, L2: true, L3: false });
  });

  it('las tensiones en bornes del motor concuerdan con el estado del motor (polos y fallas)', () => {
    const inv = banco(inversionDeGiro(), { K1: 'contacto-abierto' });
    inv.pulsar('S2').soltar('S2');
    expect(inv.bobina('K1')).toBe(true);
    expect(inv.motor()).toBe('parado');
    expect(T(inv)).toMatchObject({ 'L1-L2': 0, 'L2-L3': 0, 'L3-L1': 0, aguasArriba: { L1: true, L2: true, L3: true } });

    const abierto = banco(arranqueDirecto(), { 'K1:1-2': 'contacto-abierto' });
    abierto.pulsar('S2').soltar('S2');
    expect(abierto.motor()).toBe('dos-fases');
    expect(T(abierto)).toMatchObject({ 'L1-L2': 0, 'L2-L3': 208, 'L3-L1': 0 });

    const soldado = banco(arranqueDirecto(), { 'K1:1-2': 'contacto-soldado' });
    expect(soldado.motor()).toBe('marcha');
    expect(T(soldado)).toMatchObject({ 'L1-L2': 208, 'L2-L3': 208, 'L3-L1': 208 });

    // Conmutación estrella → triángulo: sin corriente, pero con tensión en U1-V1-W1.
    const et = banco(arranqueEstrellaTriangulo({ presetMs: 2000 }));
    et.pulsar('S2').soltar('S2').esperar(2000 + PAUSA_CONMUTACION_MS / 2);
    expect(et.vista().potencia?.etapa).toBe('conmutacion');
    expect(T(et)).toMatchObject({ 'L1-L2': 208, 'L2-L3': 208, 'L3-L1': 208 });

    // Cortocircuito de potencia: -Q1 dispara y no queda tensión.
    const corto = banco(inversionDeGiro({ electrico: false, mecanico: false }));
    corto.pulsar('S2').soltar('S2').pulsar('S3');
    expect(T(corto)).toMatchObject({ 'L1-L2': 0, 'L2-L3': 0, 'L3-L1': 0, aguasArriba: { L1: false, L2: false, L3: false } });
  });
});
