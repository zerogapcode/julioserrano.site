import { describe, expect, it } from 'vitest';
import { ejecutarEscenario, parsearAccion, validarEscenario } from './escenarios.ts';
import type { FallaCatalogo, PasoEscenario } from './escenarios.ts';
import { arranqueDirecto, arranqueEstrellaTriangulo, inversionDeGiro } from './testing.ts';

describe('parsearAccion', () => {
  it('reconoce las acciones del contrato', () => {
    expect(parsearAccion('pulsar S2')).toEqual({ tipo: 'pulsar', dev: 'S2' });
    expect(parsearAccion('Pulsar -S2')).toEqual({ tipo: 'pulsar', dev: 'S2' });
    expect(parsearAccion('mantener S1')).toEqual({ tipo: 'pulsar', dev: 'S1' });
    expect(parsearAccion('soltar S2')).toEqual({ tipo: 'soltar', dev: 'S2' });
    expect(parsearAccion('pulsar y soltar S2')).toEqual({ tipo: 'pulso', dev: 'S2' });
    expect(parsearAccion('esperar 5s')).toEqual({ tipo: 'esperar', ms: 5000 });
    expect(parsearAccion('esperar 0,5 s')).toEqual({ tipo: 'esperar', ms: 500 });
    expect(parsearAccion('esperar 250 ms')).toEqual({ tipo: 'esperar', ms: 250 });
    expect(parsearAccion('rearmar F2')).toEqual({ tipo: 'rearmar', dev: 'F2' });
    expect(parsearAccion('reponer F3')).toEqual({ tipo: 'rearmar', dev: 'F3' });
    expect(parsearAccion('abrir Q1')).toEqual({ tipo: 'abrir', dev: 'Q1' });
    expect(parsearAccion('cerrar Q1')).toEqual({ tipo: 'cerrar', dev: 'Q1' });
    expect(parsearAccion('corte')).toEqual({ tipo: 'red', on: false });
    expect(parsearAccion('retorno')).toEqual({ tipo: 'red', on: true });
    expect(parsearAccion('perder L3')).toEqual({ tipo: 'fase', fase: 'L3', perdida: true });
    expect(parsearAccion('restaurar L3')).toEqual({ tipo: 'fase', fase: 'L3', perdida: false });
    expect(parsearAccion('sobrecarga')).toEqual({ tipo: 'sobrecarga', on: true });
    expect(parsearAccion('fin-sobrecarga')).toEqual({ tipo: 'sobrecarga', on: false });
    expect(parsearAccion('falla D05')).toEqual({ tipo: 'falla', id: 'D05' });
    expect(parsearAccion('falla K1:13-14 contacto-soldado')).toEqual({ tipo: 'falla', id: 'K1:13-14', tipoFalla: 'contacto-soldado' });
    expect(parsearAccion('selector S5 on')).toEqual({ tipo: 'enclavar', dev: 'S5', on: true });
    expect(parsearAccion('selector S5 off')).toEqual({ tipo: 'enclavar', dev: 'S5', on: false });
    expect(parsearAccion('enclavar S0')).toEqual({ tipo: 'enclavar', dev: 'S0', on: true });
    expect(parsearAccion('desenclavar S0')).toEqual({ tipo: 'enclavar', dev: 'S0', on: false });
    expect(parsearAccion('sin fallas')).toEqual({ tipo: 'reparar', id: null });
    expect(parsearAccion('observar')).toEqual({ tipo: 'observar' });
  });
  it('mensaje claro si no entiende', () => {
    const r = parsearAccion('apretar fuerte S2');
    expect('error' in r && r.error).toContain('Acción no reconocida: «apretar fuerte S2»');
    const t = parsearAccion('falla K1 derretido');
    expect('error' in t && t.error).toBe('Tipo de falla desconocido: «derretido».');
  });
});

describe('ejecutarEscenario', () => {
  it('SIM-01 R1–R3: retención, paro prioritario, térmico y corte de red', () => {
    const pasos: PasoEscenario[] = [
      { accion: 'pulsar S2', espera: { K1: true, H1: true, motor: 'marcha' } },
      { accion: 'soltar S2', espera: { K1: 'energizado', 'K1:13-14': 'cerrado' } },
      { accion: 'mantener S1', espera: { K1: false, motor: 'detenido' } },
      { accion: 'pulsar S2', espera: { K1: false } },
      { accion: 'soltar S2' },
      { accion: 'soltar S1', espera: { K1: false } },
      { accion: 'pulsar y soltar S2', espera: { K1: true } },
      { accion: 'sobrecarga' },
      { accion: 'esperar 4s', espera: { F2: 'disparado', K1: false, H2: 'encendida', evento: 'dispara' } },
      { accion: 'rearmar F2', espera: { F2: 'caliente', evento: 'aún está caliente' } },
      { accion: 'esperar 5s', espera: { F2: 'rearmable' } },
      { accion: 'rearmar F2', espera: { F2: 'normal', K1: false, H2: false } },
      { accion: 'fin-sobrecarga' },
      { accion: 'pulsar y soltar S2', espera: { K1: true } },
      { accion: 'corte', espera: { K1: false, H1: 'apagada' } },
      { accion: 'retorno', espera: { K1: false, motor: 'parado' } },
    ];
    const r = ejecutarEscenario(arranqueDirecto(), pasos);
    const fallos = r.pasos.flatMap((p) => p.comprobaciones.filter((c) => !c.ok).map((c) => `${p.n}: ${c.mensaje}`));
    expect(fallos).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.errores).toEqual([]);
    expect(r.pasos[8]?.t).toBe(4300);
  });

  it('mensajes de comprobación en español cuando algo no coincide', () => {
    const r = ejecutarEscenario(arranqueDirecto(), [{ accion: 'pulsar S2', espera: { K1: false, motor: 'parado', H1: 'apagada' } }]);
    expect(r.ok).toBe(false);
    const m = r.pasos[0]?.comprobaciones.map((c) => c.mensaje);
    expect(m).toEqual([
      '-K1: se esperaba «desenergizado», pero está «energizado».',
      'motor: se esperaba «parado», pero está «marcha».',
      '-H1: se esperaba «apagada», pero está «encendida».',
    ]);
  });

  it('fallas del catálogo, 2 hilos con selector y supervisión', () => {
    const catalogo: FallaCatalogo[] = [{ id: 'D05', tipo: 'contacto-abierto', objetivo: 'K1:13-14' }];
    const r = ejecutarEscenario(
      arranqueDirecto(),
      [
        { accion: 'falla D05' },
        { accion: 'pulsar S2', espera: { K1: true, 'K1:14': 120 } },
        { accion: 'soltar S2', espera: { K1: false, 'K1:14': 0, 'K1:13': 120 } },
        { accion: 'reparar D05' },
        { accion: 'pulsar y soltar S2', espera: { K1: true } },
      ],
      {},
      { fallas: catalogo },
    );
    expect(r.pasos.flatMap((p) => p.comprobaciones.filter((c) => !c.ok).map((c) => c.mensaje))).toEqual([]);
    expect(r.ok).toBe(true);

    const s = ejecutarEscenario(arranqueDirecto({ dosHilos: true, supervision: true }), [
      { accion: 'selector S5 on', espera: { K1: true, F4: 'red-sana' } },
      { accion: 'perder L3', espera: { K1: false, H3: true, F4: 'falla' } },
      { accion: 'restaurar L3', espera: { F4: 'reconectando', K1: false } },
      { accion: 'esperar 5s', espera: { K1: true, F4: 'red-sana', evento: 'Rearranque automático' } },
    ]);
    expect(s.pasos.flatMap((p) => p.comprobaciones.filter((c) => !c.ok).map((c) => c.mensaje))).toEqual([]);
  });

  it('inversión y estrella–triángulo con claves de velocidad, corriente y etapa', () => {
    const inv = ejecutarEscenario(inversionDeGiro({ electrico: false, mecanico: false }), [
      { accion: 'pulsar S2' },
      { accion: 'pulsar S3', espera: { motor: 'cortocircuito', corto: true, Q1: 'disparado', evento: 'cortocircuito' } },
      { accion: 'soltar S2' },
      { accion: 'soltar S3' },
      { accion: 'rearmar Q1', espera: { Q1: 'cerrado', corto: false, motor: 'parado' } },
    ]);
    expect(inv.pasos.flatMap((p) => p.comprobaciones.filter((c) => !c.ok).map((c) => c.mensaje))).toEqual([]);

    const et = ejecutarEscenario(arranqueEstrellaTriangulo({ presetMs: 6000 }), [
      { accion: 'pulsar y soltar S2', espera: { motor: 'estrella', K4: 'contando', corriente: 1.9 } },
      // El pulso dura 300 ms: t = 5900 ms, aún en estrella.
      { accion: 'esperar 5,6s', espera: { motor: 'estrella', velocidad: 0.93 } },
      { accion: 'esperar 120 ms', espera: { etapa: 'conmutacion', K2: false, K3: false, K1: true, K4: 'cumplido' } },
      { accion: 'esperar 50 ms', espera: { motor: 'triangulo', corriente: 2.4, M1: 'marcha' } },
    ]);
    expect(et.pasos.flatMap((p) => p.comprobaciones.filter((c) => !c.ok).map((c) => `${c.clave}: ${c.mensaje}`))).toEqual([]);
  });

  it('errores: acción, dispositivo y falla inexistentes', () => {
    const r = ejecutarEscenario(arranqueDirecto(), [{ accion: 'pulsar S9' }, { accion: 'bailar' }, { accion: 'falla D99' }]);
    expect(r.ok).toBe(false);
    expect(r.pasos.map((p) => p.error)).toEqual([
      'El dispositivo -S9 no existe en el esquema.',
      expect.stringContaining('Acción no reconocida'),
      'La falla «D99» no está en el catálogo del simulador.',
    ]);
  });

  it('acciones previas (estado inicial) y entradas de partida', () => {
    const r = ejecutarEscenario(arranqueDirecto(), [{ accion: 'observar', espera: { K1: true } }], {}, { previas: ['pulsar y soltar S2'] });
    expect(r.ok).toBe(true);
    const q = ejecutarEscenario(arranqueDirecto(), [{ accion: 'pulsar S2', espera: { K1: false, Q1: 'abierto' } }], {}, { inicial: { breakersOn: [] } });
    expect(q.ok).toBe(true);
  });
});

describe('validarEscenario', () => {
  it('detecta problemas sin ejecutar', () => {
    const errores = validarEscenario(
      arranqueDirecto(),
      [
        { accion: 'pulsar S7' },
        { accion: 'pulsar S2', espera: { K7: true, 'Z1:A1': 120 } },
        { accion: 'falla X1' },
        { accion: 'brincar' },
      ],
      { fallas: [{ id: 'D01', tipo: 'bobina-abierta', objetivo: 'H1' }] },
    );
    expect(errores).toEqual([
      'Paso 1 («pulsar S7»): el dispositivo -S7 no existe en el esquema.',
      'Paso 2 («pulsar S2»): Clave desconocida en «espera»: «K7».',
      'Paso 2 («pulsar S2»): El punto de prueba «Z1:A1» no existe en el esquema.',
      'Paso 3 («falla X1»): la falla «X1» no está en el catálogo del simulador.',
      expect.stringContaining('Paso 4 («brincar»): Acción no reconocida'),
      'Falla D01 (-H1: bobina abierta): La falla «bobina-abierta» no se aplica a -H1. Solo se aplica a bobinas.',
    ]);
  });

  it('acciones que no corresponden al tipo del dispositivo', () => {
    const errores = validarEscenario(arranqueDirecto({ seta: true }), [
      { accion: 'abrir S1' },
      { accion: 'pulsar Q1' },
      { accion: 'enclavar S2' },
      { accion: 'rearmar K1' },
      { accion: 'enclavar S0' },
      { accion: 'cerrar Q1' },
      { accion: 'reponer F3' },
      { accion: 'esperar 1.000 ms' },
    ]);
    expect(errores).toEqual([
      'Paso 1 («abrir S1»): -S1 es un pulsador: «abrir» y «cerrar» solo se aplican a interruptores y guardamotores (p. ej. -Q1).',
      'Paso 2 («pulsar Q1»): -Q1 es un interruptor: usa «abrir Q1» o «cerrar Q1».',
      'Paso 3 («enclavar S2»): -S2 es un pulsador sin retención: usa «pulsar S2» y «soltar S2».',
      'Paso 4 («rearmar K1»): -K1 es un contactor: «rearmar» y «reponer» solo se aplican a relés térmicos, guardamotores, interruptores y fusibles.',
      'Paso 8 («esperar 1.000 ms»): Tiempo no válido en «esperar 1.000 ms»: usa coma decimal y no separes los miles (p. ej. «esperar 1500 ms» o «esperar 1,5 s»).',
    ]);
    expect(validarEscenario(arranqueDirecto({ dosHilos: true }), [{ accion: 'pulsar S5' }])).toEqual([
      'Paso 1 («pulsar S5»): -S5 es un selector: usa «selector S5 on» o «selector S5 off».',
    ]);
  });
});

describe('ejecutarEscenario: tipos de acción y bornes de carga', () => {
  it('una acción que no corresponde al dispositivo es un error del paso (no se ignora en silencio)', () => {
    const r = ejecutarEscenario(arranqueDirecto(), [{ accion: 'abrir S1' }, { accion: 'pulsar Q1' }, { accion: 'enclavar S2' }]);
    expect(r.ok).toBe(false);
    expect(r.errores).toHaveLength(3);
    expect(r.pasos.map((p) => p.error)).toEqual([
      expect.stringContaining('-S1 es un pulsador'),
      expect.stringContaining('-Q1 es un interruptor'),
      expect.stringContaining('-S2 es un pulsador sin retención'),
    ]);
  });

  it('«esperar» con separador de miles da error; con coma decimal funciona', () => {
    expect(parsearAccion('esperar 1.000 ms')).toHaveProperty('error');
    expect(parsearAccion('esperar 1.000.000 ms')).toHaveProperty('error');
    expect(parsearAccion('esperar 1,5 s')).toEqual({ tipo: 'esperar', ms: 1500 });
    expect(parsearAccion('esperar 1500 ms')).toEqual({ tipo: 'esperar', ms: 1500 });
  });

  it('D07 con la falla «K1:A2 cable-abierto»: A1 y A2 leen 120 V', () => {
    const r = ejecutarEscenario(arranqueDirecto(), [
      { accion: 'falla K1:A2 cable-abierto' },
      { accion: 'pulsar S2', espera: { K1: false, 'K1:A1': 120, 'K1:A2': 120 } },
    ]);
    expect(r.pasos.flatMap((p) => p.comprobaciones.filter((c) => !c.ok).map((c) => c.mensaje))).toEqual([]);
    expect(r.ok).toBe(true);
  });

  it('«rearmar» con una falla de térmico activa informa que no se puede', () => {
    const r = ejecutarEscenario(arranqueDirecto(), [
      { accion: 'falla F2 termico-disparado', espera: { F2: 'disparado', H2: 'encendida' } },
      { accion: 'rearmar F2', espera: { F2: 'disparado', evento: 'no se puede rearmar en esta práctica' } },
    ]);
    expect(r.pasos.flatMap((p) => p.comprobaciones.filter((c) => !c.ok).map((c) => c.mensaje))).toEqual([]);
  });
});
