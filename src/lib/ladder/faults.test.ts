import { describe, expect, it } from 'vitest';
import {
  SIN_FALLAS, bornesSueltosCarga, combinarFallas, conFalla, contactorRetenido, describirFalla, efectoConductor, elegirFalla, fallaPolo,
  fallaPrincipal, fasesPerdidas, objetivosDeFalla, poloDeObjetivo, prng, sinFalla, validarFalla,
} from './faults.ts';
import { arranqueDirecto, arranqueEstrellaTriangulo, entradas, inversionDeGiro } from './testing.ts';

describe('superposición de fallas', () => {
  it('conFalla / sinFalla no mutan', () => {
    const a = conFalla(SIN_FALLAS, 'K1:13-14', 'contacto-soldado');
    const b = conFalla(a, 'F3', 'fusible-fundido');
    expect(a).toEqual({ 'K1:13-14': 'contacto-soldado' });
    expect(b).toEqual({ 'K1:13-14': 'contacto-soldado', F3: 'fusible-fundido' });
    expect(sinFalla(b, 'F3')).toEqual(a);
    expect(Object.isFrozen(b)).toBe(true);
    expect(combinarFallas(a, { L3: 'perdida-de-fase' })).toEqual({ 'K1:13-14': 'contacto-soldado', L3: 'perdida-de-fase' });
  });

  it('efecto sobre conductores', () => {
    const c = { id: 'K1:13-14', kind: 'contact', dev: 'K1' };
    expect(efectoConductor({ 'K1:13-14': 'contacto-abierto' }, c)).toBe(false);
    expect(efectoConductor({ 'K1:13-14': 'contacto-soldado' }, c)).toBe(true);
    expect(efectoConductor({ 'K1:13-14': 'error-de-cableado' }, c)).toBe('invertir');
    expect(efectoConductor({ 'K1:14': 'cable-abierto' }, c)).toBe(false);
    expect(efectoConductor({}, c)).toBeNull();
    expect(efectoConductor({ '{3}': 'cable-abierto' }, { id: '{3}', kind: 'wire' })).toBe(false);
    expect(efectoConductor({ F3: 'fusible-fundido' }, { id: 'F3', kind: 'fuse', dev: 'F3' })).toBe(false);
  });

  it('contactos principales y fases', () => {
    expect(fallaPrincipal({ K1: 'contacto-soldado' }, 'K1')).toBe('contacto-soldado');
    // Un polo abierto no es una falla del contactor entero…
    expect(fallaPrincipal({ 'K1:1-2': 'contacto-abierto' }, 'K1')).toBeUndefined();
    expect(fallaPolo({ 'K1:1-2': 'contacto-abierto' }, 'K1', 'L1')).toBe('contacto-abierto');
    expect(fallaPolo({ 'K1:1-2': 'contacto-abierto' }, 'K1', 'L2')).toBeUndefined();
    expect(fallaPolo({ K1: 'contacto-abierto', 'K1:3/L2-4/T2': 'contacto-soldado' }, 'K1', 'L2')).toBe('contacto-soldado');
    expect(fallaPolo({ K1: 'contacto-abierto' }, 'K1', 'L3')).toBe('contacto-abierto');
    // …pero un polo soldado retiene el portacontactos (contactos espejo).
    expect(contactorRetenido({ 'K1:5-6': 'contacto-soldado' }, 'K1')).toBe(true);
    expect(fallaPrincipal({ 'K1:5-6': 'contacto-soldado' }, 'K1')).toBe('contacto-soldado');
    expect(contactorRetenido({ 'K1:13-14': 'contacto-soldado' }, 'K1')).toBe(false);
    expect(poloDeObjetivo('K2:3-4')).toEqual({ dev: 'K2', fase: 'L2' });
    expect(poloDeObjetivo('K2:13-14')).toBeNull();
    expect(poloDeObjetivo('K2:1-4')).toBeNull();
    expect(fallaPrincipal({ 'K1:13-14': 'contacto-soldado' }, 'K1')).toBeUndefined();
    expect(bornesSueltosCarga({ 'K1:A2': 'cable-abierto' }, { id: 'K1', dev: 'K1', kind: 'coil' })).toEqual([false, true]);
    expect([...fasesPerdidas(entradas({ lostPhases: ['L1'] }), { L3: 'perdida-de-fase' })].sort()).toEqual(['L1', 'L3']);
  });
});

describe('validación y catálogo', () => {
  const n = arranqueDirecto();
  it('acepta objetivos y tipos válidos', () => {
    expect(validarFalla(n, 'K1:13-14', 'contacto-soldado')).toBeNull();
    expect(validarFalla(n, 'K1', 'bobina-abierta')).toBeNull();
    expect(validarFalla(n, 'F3', 'fusible-fundido')).toBeNull();
    expect(validarFalla(n, '{3}', 'cable-abierto')).toBeNull();
    expect(validarFalla(n, 'F2:96', 'cable-abierto')).toBeNull();
    expect(validarFalla(n, 'L3', 'perdida-de-fase')).toBeNull();
    expect(validarFalla(n, 'K1', 'contacto-soldado')).toBeNull();
    expect(validarFalla(n, 'H1', 'lampara-fundida')).toBeNull();
    expect(validarFalla(n, 'S2', 'pulsador-trabado')).toBeNull();
  });
  it('rechaza con mensajes en español', () => {
    expect(validarFalla(n, 'K9:13-14', 'contacto-abierto')).toBe('El objetivo «K9:13-14» no existe en el esquema.');
    expect(validarFalla(n, 'H1', 'bobina-abierta')).toBe('La falla «bobina-abierta» no se aplica a -H1. Solo se aplica a bobinas.');
    expect(validarFalla(n, 'F2:99', 'cable-abierto')).toBe('No existe el borne 99 de -F2 en el esquema.');
    expect(validarFalla(n, 'F2:96', 'contacto-abierto')).toBe('La falla «contacto-abierto» no se aplica a un borne (-F2, borne 96): usa «cable-abierto».');
  });

  it('solo acepta fallas con efecto: tipos según el dispositivo', () => {
    const et = arranqueEstrellaTriangulo();
    // El temporizador no es un contactor de potencia: sus «contactos principales» no existen.
    expect(validarFalla(et, 'K4', 'contacto-soldado')).toBe(
      'La falla «contacto-soldado» no se aplica a bobina de -K4. En una designación solo se aplica a los contactores del circuito de potencia; para un contacto auxiliar usa su id (p. ej. «K1:13-14»).',
    );
    expect(validarFalla(et, 'K4:15-18', 'contacto-soldado')).toBeNull();
    expect(validarFalla(et, 'K3', 'error-de-cableado')).toBeNull();
    expect(validarFalla(n, 'K1', 'error-de-cableado')).toContain('solo se aplica al contactor de triángulo');
    expect(validarFalla(inversionDeGiro(), 'K2', 'error-de-cableado')).toContain('solo se aplica al contactor de triángulo');
    // «pulsador-trabado» solo en pulsadores, selectores y sensores.
    expect(validarFalla(n, 'K1:13-14', 'pulsador-trabado')).toBe(
      'La falla «pulsador-trabado» no se aplica a -K1 (13-14). Solo se aplica a pulsadores, setas, selectores y sensores, o a sus contactos.',
    );
    expect(validarFalla(n, 'F2:95-96', 'pulsador-trabado')).toContain('no se aplica');
    expect(validarFalla(n, 'S2:13-14', 'pulsador-trabado')).toBeNull();
    // Polos principales: solo de contactores de potencia y solo abierto/soldado.
    expect(validarFalla(n, 'K1:1-2', 'contacto-abierto')).toBeNull();
    expect(validarFalla(n, 'K1:5-6', 'contacto-soldado')).toBeNull();
    expect(validarFalla(n, 'K1:3-4', 'error-de-cableado')).toContain('no se aplica a -K1 (polo principal 3-4)');
    expect(validarFalla(et, 'K4:1-2', 'contacto-abierto')).toBe('El objetivo «K4:1-2» no existe: -K4 no es un contactor del circuito de potencia.');
  });
  it('lista objetivos y describe fallas', () => {
    const o = objetivosDeFalla(n).map((x) => x.objetivo);
    expect(o).toEqual(expect.arrayContaining(['K1:13-14', 'F3', '{3}', 'K1', 'H1', 'L1', 'L2', 'L3', 'F2', 'K1:1-2', 'K1:3-4', 'K1:5-6']));
    // Cada objetivo listado con cada uno de sus tipos es válido.
    for (const x of objetivosDeFalla(arranqueEstrellaTriangulo())) {
      for (const t of x.tipos) expect(validarFalla(arranqueEstrellaTriangulo(), x.objetivo, t)).toBeNull();
    }
    expect(describirFalla('K1:13-14', 'contacto-soldado')).toBe('-K1 (13-14): contacto soldado');
    expect(describirFalla('L3', 'perdida-de-fase')).toBe('fase L3: pérdida de fase');
    expect(describirFalla('{3}', 'cable-abierto')).toBe('conductor {3}: cable suelto o cortado');
  });
  it('azar con semilla: reproducible', () => {
    const a = prng('abc');
    const b = prng('abc');
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    const cat = [
      { id: 'D01', nivel: 'basico' },
      { id: 'D02', nivel: 'intermedio' },
      { id: 'D03', nivel: 'basico' },
    ];
    expect(elegirFalla(cat, 42)).toEqual(elegirFalla(cat, 42));
    expect(elegirFalla(cat, 'x', 'intermedio')?.id).toBe('D02');
    expect(elegirFalla(cat, 1, 'avanzado')).toBeNull();
  });
});
