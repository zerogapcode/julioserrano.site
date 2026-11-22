import { describe, expect, it } from 'vitest';
import { banco, inversionDeGiro } from '../testing.ts';

const textos = (evs: { texto: string }[]) => evs.map((e) => e.texto).join(' | ');

describe('SIM-03 inversión de giro (motor de simulación + plantilla)', () => {
  it('adelante → paro → atrás', () => {
    const b = banco(inversionDeGiro());
    b.pulsar('S2').soltar('S2');
    expect(b.motor()).toBe('adelante');
    expect(b.encendida('H1')).toBe(true);
    b.pulsar('S1').soltar('S1');
    expect(b.motor()).toBe('parado');
    b.pulsar('S3').soltar('S3');
    expect(b.motor()).toBe('atras');
    expect(b.encendida('H3')).toBe(true);
    expect(b.encendida('H1')).toBe(false);
  });

  it('con enclavamiento eléctrico, -K2 no entra mientras -K1 está cerrado', () => {
    const b = banco(inversionDeGiro({ mecanico: false }));
    b.pulsar('S2').soltar('S2').pulsar('S3');
    expect(b.bobina('K1')).toBe(true);
    expect(b.bobina('K2')).toBe(false);
    expect(b.vista().short).toBe(false);
  });

  it('carrera de pulsadores (S2 y S3 a la vez) con enclavamiento eléctrico: gana -K1, sin cortocircuito', () => {
    const b = banco(inversionDeGiro({ mecanico: false }));
    b.eventos();
    b.inputs = { ...b.inputs, pressed: new Set(['S2', 'S3']) };
    b.soltar('__ninguno__'); // asienta con ambos pulsados en el mismo instante
    expect(b.bobina('K1')).toBe(true);
    expect(b.bobina('K2')).toBe(false);
    expect(b.eventos().some((e) => e.tipo === 'cortocircuito')).toBe(false);
    b.soltar('S2').soltar('S3');
    expect(b.motor()).toBe('adelante');
  });

  it('solo enclavamiento mecánico: la segunda bobina queda bloqueada (zumbido)', () => {
    const b = banco(inversionDeGiro({ electrico: false, mecanico: true }));
    b.pulsar('S2').soltar('S2');
    b.eventos();
    b.pulsar('S3');
    expect(b.bobina('K2')).toBe(false);
    expect(b.vista().bloqueadas.has('K2')).toBe(true);
    expect(b.vista().energized.has('K2')).toBe(true);
    expect(textos(b.eventos())).toContain('-K2: bobina bloqueada por el enclavamiento mecánico con -K1');
    expect(b.vista().short).toBe(false);
    b.soltar('S3');
    expect(b.vista().bloqueadas.size).toBe(0);
    expect(b.motor()).toBe('adelante');
  });

  it('sin enclavamientos: -K1 y -K2 a la vez = cortocircuito L1–L3, -Q1 dispara y todo se apaga', () => {
    const b = banco(inversionDeGiro({ electrico: false, mecanico: false }));
    b.pulsar('S2').soltar('S2');
    b.eventos();
    b.pulsar('S3');
    const ev = b.eventos();
    expect(ev.some((e) => e.tipo === 'cortocircuito' && e.texto.includes('L1–L3'))).toBe(true);
    expect(ev.some((e) => e.tipo === 'dispara' && e.dev === 'Q1')).toBe(true);
    expect(b.s.blown.has('Q1')).toBe(true);
    expect(b.bobina('K1')).toBe(false);
    expect(b.bobina('K2')).toBe(false);
    expect(b.vista().energized.size).toBe(0);
    expect(b.motor()).toBe('cortocircuito');
    expect(b.vista().short).toBe(true);
    expect(b.s.blown.has('F3')).toBe(false);
    b.soltar('S3').rearmar('Q1');
    expect(b.vista().short).toBe(false);
    expect(b.motor()).toBe('parado');
  });

  it('sin enclavamientos y S2+S3 pulsados a la vez: cortocircuito', () => {
    const b = banco(inversionDeGiro({ electrico: false, mecanico: false }));
    b.inputs = { ...b.inputs, pressed: new Set(['S2', 'S3']) };
    b.soltar('__ninguno__');
    expect(b.s.blown.has('Q1')).toBe(true);
    expect(b.motor()).toBe('cortocircuito');
  });

  it('inversión directa con enclavamiento por pulsadores: contracorriente y pico de corriente', () => {
    const b = banco(inversionDeGiro({ pulsadores: true }));
    b.pulsar('S2').soltar('S2').esperar(3000);
    expect(b.vista().potencia?.velocidad).toBeGreaterThan(0.9);
    b.eventos();
    b.pulsar('S3');
    expect(b.bobina('K1')).toBe(false);
    expect(b.bobina('K2')).toBe(true);
    expect(b.motor()).toBe('atras');
    expect(textos(b.eventos())).toContain('contracorriente');
    expect(b.vista().potencia?.corriente).toBeGreaterThan(11);
    b.soltar('S3').esperar(3000);
    expect(b.vista().potencia?.velocidad).toBeLessThan(-0.9);
    expect(b.vista().potencia?.corriente).toBeLessThan(1.5);
  });

  it('contactos principales de -K1 soldados + enclavamiento mecánico: -K2 queda bloqueado, sin cortocircuito', () => {
    const b = banco(inversionDeGiro(), { K1: 'contacto-soldado' });
    b.pulsar('S2').soltar('S2').pulsar('S1').soltar('S1');
    expect(b.bobina('K1')).toBe(false);
    expect(b.motor()).toBe('adelante');
    b.pulsar('S3');
    expect(b.bobina('K2')).toBe(false);
    expect(b.vista().bloqueadas.has('K2')).toBe(true);
    expect(b.vista().short).toBe(false);
  });

  it('contactos principales de -K1 soldados sin enclavamiento mecánico: -K2 provoca cortocircuito', () => {
    const b = banco(inversionDeGiro({ mecanico: false }), { K1: 'contacto-soldado' });
    b.pulsar('S2').soltar('S2').pulsar('S1').soltar('S1').pulsar('S3');
    expect(b.s.blown.has('Q1')).toBe(true);
    expect(b.motor()).toBe('cortocircuito');
  });
});
