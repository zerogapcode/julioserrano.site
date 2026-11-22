import { describe, expect, it } from 'vitest';
import {
  MAX_MICROPASOS, PAUSA_CONMUTACION_MS, initialState, nextEventIn, puedeRearmar, rolesPotencia, settle, step, tiempoTexto, view,
} from './engine.ts';
import { arranqueDirecto, banco, circuito, entradas, arranqueEstrellaTriangulo, inversionDeGiro, netlistManual } from './testing.ts';

const tipos = (evs: { tipo: string }[]) => evs.map((e) => e.tipo);
const textos = (evs: { texto: string }[]) => evs.map((e) => e.texto).join(' | ');

describe('arranque directo: retención y paro', () => {
  it('estado inicial: detenido, lámparas apagadas', () => {
    const b = banco(arranqueDirecto());
    expect(b.bobina('K1')).toBe(false);
    expect(b.motor()).toBe('parado');
    expect(b.vista().energized.size).toBe(0);
    expect(b.vista().short).toBe(false);
  });

  it('S2 energiza -K1; al soltar, -K1 (13-14) lo retiene; S1 lo para', () => {
    const b = banco(arranqueDirecto());
    b.pulsar('S2');
    expect(b.bobina('K1')).toBe(true);
    expect(b.encendida('H1')).toBe(true);
    expect(b.motor()).toBe('marcha');
    expect(b.vista().actuated.has('K1:13-14')).toBe(true);
    b.soltar('S2');
    expect(b.bobina('K1')).toBe(true);
    b.pulsar('S1');
    expect(b.bobina('K1')).toBe(false);
    expect(b.encendida('H1')).toBe(false);
    expect(b.motor()).toBe('parado');
    b.soltar('S1');
    expect(b.bobina('K1')).toBe(false);
  });

  it('el paro es prioritario: S1 mantenido y S2 pulsado no arranca', () => {
    const b = banco(arranqueDirecto());
    b.pulsar('S1').pulsar('S2');
    expect(b.bobina('K1')).toBe(false);
    b.soltar('S2').soltar('S1');
    expect(b.bobina('K1')).toBe(false);
  });

  it('settle es idempotente: sin cambios de entradas no hay eventos nuevos', () => {
    const n = arranqueDirecto();
    const i = entradas({ pressed: ['S2'] }, n);
    const s1 = settle(n, initialState(n), i, {});
    const s2 = settle(n, s1, i, {});
    expect(s2.events.length).toBe(s1.events.length);
    expect(s2.coils).toEqual(s1.coils);
  });

  it('no muta el estado de entrada', () => {
    const n = arranqueDirecto();
    const s0 = initialState(n);
    const copia = JSON.stringify({ ...s0, blown: [...s0.blown] });
    settle(n, s0, entradas({ pressed: ['S2'] }, n), {});
    step(n, s0, entradas({ pressed: ['S2'] }, n), {}, 1000);
    expect(JSON.stringify({ ...s0, blown: [...s0.blown] })).toBe(copia);
  });

  it('eventos en español con el registro de energización', () => {
    const b = banco(arranqueDirecto());
    b.eventos();
    b.pulsar('S2');
    const ev = b.eventos();
    expect(ev.some((e) => e.tipo === 'energiza' && e.dev === 'K1' && e.texto === '-K1 energizado')).toBe(true);
    expect(textos(ev)).toContain('-H1 encendida');
    expect(textos(ev)).toContain('Motor -M1 en marcha');
  });

  it('modo potencial vs. corriente: tramos vivos sin corriente', () => {
    const n = circuito({
      dispositivos: { F3: 'fusible', K1: 'contactor', S2: 'pulsador', S9: 'pulsador', H1: 'lampara', H9: 'lampara' },
      alimentacion: 'F3',
      vias: ['S2[13-14] {4} K1', 'K1[43-44] H1', 'K1[53-54] {9} S9[13-14] H9'],
    });
    const b = banco(n);
    b.pulsar('S2');
    const v = b.vista();
    const nodo9 = n.nodes.find((x) => x.label === '9')?.id ?? '';
    expect(v.liveNodes.has(nodo9)).toBe(true); // hay potencial hasta S9 abierto
    expect(v.currentNodes.has(nodo9)).toBe(false); // pero no circula corriente
    const nodo4 = n.nodes.find((x) => x.label === '4')?.id ?? '';
    expect(v.currentNodes.has(nodo4)).toBe(true);
    expect(v.currentNodes.has('L1')).toBe(true);
    expect(v.currentNodes.has('N')).toBe(true);
  });
});

describe('relé térmico: disparo, enfriamiento y rearme', () => {
  it('dispara a los 4 s de sobrecarga, enciende -H2, exige 5 s de enfriamiento', () => {
    const b = banco(arranqueDirecto());
    b.pulsar('S2').soltar('S2').sobrecarga(true);
    expect(b.proximo()).toBe(4000);
    b.esperar(3900);
    expect(b.s.overloads.F2?.tripped).toBe(false);
    expect(b.s.overloads.F2?.heat).toBeCloseTo(0.975, 6);
    b.eventos();
    b.esperar(200);
    const ev = b.eventos();
    expect(ev.find((e) => e.tipo === 'dispara')?.texto).toBe('-F2 disparado por sobrecarga');
    expect(ev.find((e) => e.tipo === 'dispara')?.t).toBe(4000);
    expect(b.bobina('K1')).toBe(false);
    expect(b.encendida('H2')).toBe(true);
    expect(b.vista().disparados.has('F2')).toBe(true);
    // Rearme prematuro: no se permite.
    expect(puedeRearmar(b.n, b.s, 'F2').ok).toBe(false);
    b.rearmar('F2');
    expect(b.s.overloads.F2?.tripped).toBe(true);
    expect(textos(b.eventos())).toContain('aún está caliente');
    b.esperar(4800); // t = 8900: faltan 100 ms
    expect(puedeRearmar(b.n, b.s, 'F2').ok).toBe(false);
    b.esperar(100);
    expect(textos(b.eventos())).toContain('-F2 se enfrió: ya puedes rearmarlo');
    b.rearmar('F2');
    expect(b.s.overloads.F2?.tripped).toBe(false);
    expect(b.encendida('H2')).toBe(false);
    expect(b.bobina('K1')).toBe(false); // 3 hilos: no rearranca solo
    b.sobrecarga(false).pulsar('S2').soltar('S2');
    expect(b.motor()).toBe('marcha');
  });

  it('falla «termico-disparado» mantiene abierto 95-96 aunque se pulse S2', () => {
    const b = banco(arranqueDirecto(), { F2: 'termico-disparado' });
    b.pulsar('S2');
    expect(b.bobina('K1')).toBe(false);
    expect(b.encendida('H2')).toBe(true);
  });

  it('rearme automático en 2 hilos: rearranca y avisa del peligro', () => {
    const b = banco(arranqueDirecto({ dosHilos: true }), {}, { rearmeAutomatico: true });
    b.enclavar('S5');
    expect(b.motor()).toBe('marcha');
    b.sobrecarga(true).esperar(4000);
    expect(b.bobina('K1')).toBe(false);
    b.sobrecarga(false);
    b.eventos();
    b.esperar(5000);
    const ev = b.eventos();
    expect(tipos(ev)).toContain('rearma');
    expect(b.bobina('K1')).toBe(true);
    expect(textos(ev)).toContain('Rearranque automático sin orden del operador: peligro para el personal');
  });
});

describe('corte de red y retorno', () => {
  it('3 hilos: al volver la red NO rearranca', () => {
    const b = banco(arranqueDirecto());
    b.pulsar('S2').soltar('S2');
    b.red(false);
    expect(b.bobina('K1')).toBe(false);
    expect(b.vista().liveNodes.size).toBe(0);
    b.red(true);
    expect(b.bobina('K1')).toBe(false);
    expect(b.motor()).toBe('parado');
  });

  it('2 hilos: al volver la red rearranca solo (con aviso)', () => {
    const b = banco(arranqueDirecto({ dosHilos: true }));
    b.enclavar('S5');
    expect(b.bobina('K1')).toBe(true);
    b.red(false);
    expect(b.bobina('K1')).toBe(false);
    b.eventos();
    b.red(true);
    expect(b.bobina('K1')).toBe(true);
    expect(textos(b.eventos())).toContain('Rearranque automático');
  });

  it('abrir -Q1 deja sin tensión el mando (tomado aguas abajo de -Q1)', () => {
    const b = banco(arranqueDirecto());
    b.pulsar('S2').soltar('S2').abrir('Q1');
    expect(b.bobina('K1')).toBe(false);
    expect(b.vista().fuente).toBe(false);
    b.cerrar('Q1');
    expect(b.bobina('K1')).toBe(false);
  });

  it('seta de emergencia enclavada impide arrancar hasta desenclavarla', () => {
    const b = banco(arranqueDirecto({ seta: true }));
    b.pulsar('S2').soltar('S2').enclavar('S0');
    expect(b.bobina('K1')).toBe(false);
    b.pulsar('S2').soltar('S2');
    expect(b.bobina('K1')).toBe(false);
    b.enclavar('S0', false);
    expect(b.bobina('K1')).toBe(false);
    b.pulsar('S2').soltar('S2');
    expect(b.bobina('K1')).toBe(true);
  });
});

describe('pérdida de fase', () => {
  it('perder L1 (fase del mando) apaga todo el mando', () => {
    const b = banco(arranqueDirecto());
    b.pulsar('S2').soltar('S2').perder('L1');
    expect(b.bobina('K1')).toBe(false);
    expect(b.vista().liveNodes.size).toBe(0);
    expect(b.vista().energized.size).toBe(0);
    expect(b.motor()).toBe('parado');
    b.restaurar('L1');
    expect(b.bobina('K1')).toBe(false);
  });

  it('perder L3 sin relé de supervisión: motor en dos fases y -F2 dispara a los 3 s', () => {
    const b = banco(arranqueDirecto());
    b.pulsar('S2').soltar('S2');
    b.eventos();
    b.perder('L3');
    expect(b.bobina('K1')).toBe(true);
    expect(b.motor()).toBe('dos-fases');
    expect(textos(b.eventos())).toContain('dos fases');
    expect(b.proximo()).toBe(3000);
    b.esperar(2999);
    expect(b.bobina('K1')).toBe(true);
    b.esperar(1);
    expect(b.s.overloads.F2?.tripped).toBe(true);
    expect(textos(b.eventos())).toContain('-F2 disparado por falta de fase');
    expect(b.bobina('K1')).toBe(false);
    expect(b.encendida('H2')).toBe(true);
    expect(b.motor()).toBe('parado');
  });

  it('falla «perdida-de-fase» en L2 equivale a perder la fase', () => {
    const b = banco(arranqueDirecto(), { L2: 'perdida-de-fase' });
    b.pulsar('S2').soltar('S2');
    expect(b.motor()).toBe('dos-fases');
  });

  it('perder L3 con relé de supervisión: -K1 cae al instante, -H3 avisa; al volver, 5 s de retardo y no rearranca (3 hilos)', () => {
    const b = banco(arranqueDirecto({ supervision: true }));
    b.pulsar('S2').soltar('S2');
    expect(b.bobina('K1')).toBe(true);
    expect(b.encendida('H3')).toBe(false);
    b.perder('L3');
    expect(b.bobina('K1')).toBe(false);
    expect(b.encendida('H3')).toBe(true);
    expect(b.motor()).toBe('parado');
    expect(b.vista().redSana.F4).toBe(false);
    b.esperar(4000);
    expect(b.s.overloads.F2?.tripped).toBe(false); // el térmico no llegó a calentar
    b.restaurar('L3');
    expect(b.encendida('H3')).toBe(true); // aún en retardo de reconexión
    expect(b.proximo()).toBe(5000);
    b.esperar(4999);
    expect(b.encendida('H3')).toBe(true);
    b.esperar(1);
    expect(b.encendida('H3')).toBe(false);
    expect(b.vista().redSana.F4).toBe(true);
    expect(b.bobina('K1')).toBe(false);
  });

  it('2 hilos con relé de supervisión: rearranca tras el retardo de reconexión', () => {
    const b = banco(arranqueDirecto({ supervision: true, dosHilos: true }));
    b.enclavar('S5');
    expect(b.bobina('K1')).toBe(true);
    b.perder('L3');
    expect(b.bobina('K1')).toBe(false);
    b.restaurar('L3').esperar(4999);
    expect(b.bobina('K1')).toBe(false);
    b.eventos();
    b.esperar(1);
    expect(b.bobina('K1')).toBe(true);
    expect(textos(b.eventos())).toContain('Rearranque automático');
  });

  it('perder L1 con relé de supervisión: todo el mando muere (ni -H3 enciende)', () => {
    const b = banco(arranqueDirecto({ supervision: true }));
    b.pulsar('S2').soltar('S2').perder('L1');
    expect(b.bobina('K1')).toBe(false);
    expect(b.encendida('H3')).toBe(false);
    expect(b.vista().fuente).toBe(false);
  });

  it('corte de red con supervisión: retardo de reconexión al volver', () => {
    const b = banco(arranqueDirecto({ supervision: true, dosHilos: true }));
    b.enclavar('S5').red(false).red(true);
    expect(b.bobina('K1')).toBe(false);
    b.esperar(5000);
    expect(b.bobina('K1')).toBe(true);
  });
});

describe('fallas en el mando', () => {
  it('contacto de retención soldado: arranca al energizar y rearranca al soltar S1 (peligro)', () => {
    const b = banco(arranqueDirecto(), { 'K1:13-14': 'contacto-soldado' });
    expect(b.bobina('K1')).toBe(true); // arranca sin que nadie pulse S2
    b.pulsar('S1');
    expect(b.bobina('K1')).toBe(false);
    b.soltar('S1');
    expect(b.bobina('K1')).toBe(true);
    expect(b.motor()).toBe('marcha');
  });

  it('bobina abierta: S2 no arranca, pero hay tensión en bornes', () => {
    const b = banco(arranqueDirecto(), { K1: 'bobina-abierta' });
    b.pulsar('S2');
    expect(b.bobina('K1')).toBe(false);
    expect(b.vista().tension.has('K1')).toBe(true);
    expect(b.vista().energized.has('K1')).toBe(false);
    expect(b.motor()).toBe('parado');
    expect(b.encendida('H1')).toBe(false);
  });

  it('retención abierta: marcha solo mientras se mantiene S2', () => {
    const b = banco(arranqueDirecto(), { 'K1:13-14': 'contacto-abierto' });
    b.pulsar('S2');
    expect(b.bobina('K1')).toBe(true);
    b.soltar('S2');
    expect(b.bobina('K1')).toBe(false);
  });

  it('lámpara fundida: el motor marcha y -H1 queda apagada', () => {
    const b = banco(arranqueDirecto(), { H1: 'lampara-fundida' });
    b.pulsar('S2').soltar('S2');
    expect(b.motor()).toBe('marcha');
    expect(b.encendida('H1')).toBe(false);
    expect(b.vista().tension.has('H1')).toBe(true);
  });

  it('contactos principales soldados: S1 cae la bobina pero el motor sigue; solo -Q1 lo para', () => {
    const b = banco(arranqueDirecto(), { K1: 'contacto-soldado' });
    b.pulsar('S2').soltar('S2').pulsar('S1');
    expect(b.bobina('K1')).toBe(false);
    expect(b.motor()).toBe('marcha');
    b.abrir('Q1');
    expect(b.motor()).toBe('parado');
  });

  it('contactos principales abiertos: -K1 cierra, -H1 enciende, el motor no gira', () => {
    const b = banco(arranqueDirecto(), { K1: 'contacto-abierto' });
    b.pulsar('S2').soltar('S2');
    expect(b.bobina('K1')).toBe(true);
    expect(b.encendida('H1')).toBe(true);
    expect(b.motor()).toBe('parado');
  });

  it('pulsador trabado (dispositivo) queda pulsado; en un contacto queda en reposo', () => {
    const b1 = banco(arranqueDirecto(), { S2: 'pulsador-trabado' });
    expect(b1.bobina('K1')).toBe(true);
    const b2 = banco(arranqueDirecto(), { 'S2:13-14': 'pulsador-trabado' });
    b2.pulsar('S2');
    expect(b2.bobina('K1')).toBe(false);
  });

  it('cable abierto en un conductor numerado o en un borne', () => {
    const b = banco(arranqueDirecto(), { '{2}': 'cable-abierto' });
    b.pulsar('S2');
    expect(b.bobina('K1')).toBe(false);
    const c = banco(arranqueDirecto(), { 'F2:96': 'cable-abierto' });
    c.pulsar('S2');
    expect(c.bobina('K1')).toBe(false);
    expect(c.encendida('H2')).toBe(false); // sin disparo: -H2 apagada (D02)
  });

  it('error de cableado: S1 cableado como NA impide arrancar', () => {
    const b = banco(arranqueDirecto(), { 'S1:11-12': 'error-de-cableado' });
    b.pulsar('S2');
    expect(b.bobina('K1')).toBe(false);
  });

  it('fusible de mando fundido (falla): nada funciona', () => {
    const b = banco(arranqueDirecto(), { F3: 'fusible-fundido' });
    b.pulsar('S2');
    expect(b.bobina('K1')).toBe(false);
    expect(b.vista().liveNodes.has('L1')).toBe(true);
    expect(b.vista().liveNodes.has('B')).toBe(false);
  });
});

describe('cortocircuito en el mando', () => {
  const corto = () =>
    netlistManual({
      dispositivos: { F1: 'fusible', F3: 'fusible', S9: 'pulsador', S2: 'pulsador', K1: 'contactor' },
      conductores: [
        { id: 'F1', kind: 'fuse', dev: 'F1', a: 'L1', b: 'a' },
        { id: 'F3', kind: 'fuse', dev: 'F3', a: 'a', b: 'B' },
        { id: 'S2:13-14', kind: 'contact', dev: 'S2', nc: false, a: 'B', b: 'x' },
        { id: 'S9:13-14', kind: 'contact', dev: 'S9', nc: false, a: 'B', b: 'N' },
      ],
      cargas: [{ id: 'K1', dev: 'K1', kind: 'coil', a: 'x', b: 'N', order: 1 }],
    });

  it('se funde el primer fusible aguas arriba del cortocircuito (-F3, no -F1)', () => {
    const b = banco(corto());
    b.pulsar('S2');
    expect(b.bobina('K1')).toBe(true);
    b.eventos();
    b.pulsar('S9');
    const ev = b.eventos();
    expect(tipos(ev)).toContain('cortocircuito');
    expect(ev.find((e) => e.tipo === 'funde')?.dev).toBe('F3');
    expect(b.s.blown.has('F3')).toBe(true);
    expect(b.s.blown.has('F1')).toBe(false);
    expect(b.bobina('K1')).toBe(false);
    expect(b.vista().short).toBe(true);
    expect(b.vista().fundidos.has('F3')).toBe(true);
  });

  it('reponer el fusible con el cortocircuito presente lo vuelve a fundir', () => {
    const b = banco(corto());
    b.pulsar('S9').rearmar('F3');
    expect(b.s.blown.has('F3')).toBe(true);
    b.soltar('S9').rearmar('F3');
    expect(b.s.blown.has('F3')).toBe(false);
    expect(b.vista().short).toBe(false);
    b.pulsar('S2');
    expect(b.bobina('K1')).toBe(true);
  });

  it('sin fusibles dispara -Q1 (interruptor de la potencia)', () => {
    const n = netlistManual({
      dispositivos: { S9: 'pulsador', K1: 'contactor' },
      conductores: [{ id: 'S9:13-14', kind: 'contact', dev: 'S9', nc: false, a: 'L1', b: 'N' }],
      cargas: [{ id: 'K1', dev: 'K1', kind: 'coil', a: 'L1', b: 'N', order: 1 }],
      potencia: { plantilla: 'directo', map: { interruptor: 'Q1', linea: 'K1' } },
    });
    const b = banco(n);
    expect(b.bobina('K1')).toBe(true);
    b.pulsar('S9');
    expect(b.s.blown.has('Q1')).toBe(true);
    expect(b.vista().disparados.has('Q1')).toBe(true);
    expect(b.bobina('K1')).toBe(false);
    // Abrir -Q1 (palanca a 0) lo rearma; con S9 suelto todo vuelve.
    b.soltar('S9').abrir('Q1').cerrar('Q1');
    expect(b.s.blown.has('Q1')).toBe(false);
    expect(b.bobina('K1')).toBe(true);
  });
});

describe('asentamiento y oscilación', () => {
  it('un relé que se corta a sí mismo oscila: evento tras 64 micropasos', () => {
    const n = circuito({ dispositivos: { S7: 'pulsador', K5: 'rele' }, vias: ['S7[13-14] K5[11-12] K5'] });
    const b = banco(n);
    b.eventos();
    b.pulsar('S7');
    const ev = b.eventos();
    expect(tipos(ev)).toContain('oscilacion');
    expect(ev.filter((e) => e.tipo === 'energiza' || e.tipo === 'desenergiza').length).toBe(MAX_MICROPASOS);
  });

  it('carrera determinista: gana la vía de la izquierda', () => {
    const n = circuito({
      dispositivos: { S2: 'pulsador', KA: 'rele', KB: 'rele' },
      vias: ['S2[13-14] KB[21-22] KA', 'S2[23-24] KA[21-22] KB'],
    });
    for (let i = 0; i < 5; i++) {
      const b = banco(n);
      b.pulsar('S2');
      expect(b.bobina('KA')).toBe(true);
      expect(b.bobina('KB')).toBe(false);
    }
  });
});

describe('temporizadores', () => {
  const n = circuito({
    dispositivos: {
      S7: 'pulsador',
      K6: { kind: 'temporizador-on', presetMs: 3000 },
      K7: { kind: 'temporizador-off', presetMs: 2000 },
      S8: 'pulsador',
      H5: 'lampara',
      H6: 'lampara',
      H7: 'lampara',
    },
    vias: ['S7[13-14] K6', 'K6[15-18] H5', 'K6[13-14] H7', 'S8[13-14] K7', 'K7[15-18] H6'],
  });

  it('a la conexión (on-delay): el NA temporizado cierra al cumplir el tiempo; el instantáneo al instante', () => {
    const b = banco(n);
    b.pulsar('S7');
    expect(b.encendida('H7')).toBe(true);
    expect(b.encendida('H5')).toBe(false);
    expect(b.proximo()).toBe(3000);
    b.esperar(2999);
    expect(b.encendida('H5')).toBe(false);
    b.esperar(1);
    expect(b.encendida('H5')).toBe(true);
    expect(b.s.timers.K6?.done).toBe(true);
    b.soltar('S7');
    expect(b.encendida('H5')).toBe(false);
    expect(b.s.timers.K6).toEqual({ since: null, done: false });
  });

  it('soltar antes del tiempo reinicia la cuenta', () => {
    const b = banco(n);
    b.pulsar('S7').esperar(2000).soltar('S7').pulsar('S7').esperar(2000);
    expect(b.encendida('H5')).toBe(false);
    b.esperar(1000);
    expect(b.encendida('H5')).toBe(true);
  });

  it('a la desconexión (off-delay): el contacto sigue accionado 2 s tras quitar tensión', () => {
    const b = banco(n);
    b.pulsar('S8');
    expect(b.encendida('H6')).toBe(true);
    b.soltar('S8');
    expect(b.bobina('K7')).toBe(false);
    expect(b.encendida('H6')).toBe(true);
    expect(b.proximo()).toBe(2000);
    b.esperar(1999);
    expect(b.encendida('H6')).toBe(true);
    b.esperar(1);
    expect(b.encendida('H6')).toBe(false);
  });

  it(`pausa de conmutación de ${PAUSA_CONMUTACION_MS} ms entre el NC y el NA temporizados de un mismo temporizador`, () => {
    const b = banco(arranqueEstrellaTriangulo({ presetMs: 2000 }));
    b.pulsar('S2').soltar('S2').esperar(2000);
    expect(b.vista().actuated.has('K4:15-16')).toBe(true);
    expect(b.vista().actuated.has('K4:15-18')).toBe(false);
    expect(b.proximo()).toBe(PAUSA_CONMUTACION_MS);
    b.esperar(PAUSA_CONMUTACION_MS);
    expect(b.vista().actuated.has('K4:15-18')).toBe(true);
  });
});

describe('tiempo explícito y determinismo', () => {
  it('el resultado no depende del tamaño de los pasos', () => {
    const n = arranqueEstrellaTriangulo();
    const i0 = entradas({ pressed: ['S2'] }, n);
    const i1 = entradas({}, n);
    const a0 = settle(n, settle(n, initialState(n), i0, {}), i1, {});
    const grande = step(n, a0, i1, {}, 10000);
    let chico = a0;
    for (let k = 0; k < 100; k++) chico = step(n, chico, i1, {}, 100);
    expect(chico.t).toBe(grande.t);
    expect(chico.coils).toEqual(grande.coils);
    expect(chico.timers).toEqual(grande.timers);
    expect(chico.events.map((e) => `${e.t} ${e.texto}`)).toEqual(grande.events.map((e) => `${e.t} ${e.texto}`));
    expect(view(n, chico, i1, {}).potencia?.velocidad).toBeCloseTo(view(n, grande, i1, {}).potencia?.velocidad ?? 0, 9);
  });

  it('nextEventIn es null cuando no hay nada pendiente', () => {
    const n = arranqueDirecto();
    const s = settle(n, initialState(n), entradas({}, n), {});
    expect(nextEventIn(n, s, entradas({}, n), {})).toBeNull();
  });

  it('step con dt = 0 solo asienta', () => {
    const n = arranqueDirecto();
    const s = step(n, initialState(n), entradas({ pressed: ['S2'] }, n), {}, 0);
    expect(s.t).toBe(0);
    expect(s.coils.K1).toBe(true);
  });

  it('tiempoTexto da mm:ss,d (redondea antes de separar los minutos)', () => {
    expect(tiempoTexto(2100)).toBe('00:02,1');
    expect(tiempoTexto(65000)).toBe('01:05,0');
    expect(tiempoTexto(59940)).toBe('00:59,9');
    expect(tiempoTexto(59960)).toBe('01:00,0');
    expect(tiempoTexto(119960)).toBe('02:00,0');
    expect(tiempoTexto(3599960)).toBe('60:00,0');
  });

  it('si se agota la guarda de eventos, el tiempo igual llega al final y queda un aviso', () => {
    // Intermitente de 20 ms con dos temporizadores a la conexión.
    const n = circuito({
      dispositivos: {
        S7: { kind: 'selector', latching: true },
        K6: { kind: 'temporizador-on', presetMs: 10 },
        K7: { kind: 'temporizador-on', presetMs: 10 },
      },
      vias: ['S7[13-14] {5} K7[15-16] K6', '{5} K6[15-18] K7'],
    });
    const b = banco(n, {}, { maxEventosPorPaso: 500 });
    b.enclavar('S7');
    b.eventos();
    b.esperar(3600000);
    expect(b.s.t).toBe(3600000);
    const ev = b.eventos();
    expect(ev.filter((e) => e.texto.startsWith('Demasiados eventos en un solo paso')).length).toBe(1);
    expect(ev.some((e) => e.tipo === 'aviso' && e.texto.includes('se avanzan de una vez'))).toBe(true);
    // Con la guarda por defecto, un paso corto se resuelve evento a evento y sin aviso.
    const c = banco(n);
    c.enclavar('S7');
    c.eventos();
    c.esperar(1000);
    expect(c.s.t).toBe(1000);
    const evc = c.eventos();
    expect(evc.some((e) => e.texto.startsWith('Demasiados eventos'))).toBe(false);
    expect(evc.filter((e) => e.tipo === 'energiza' && e.dev === 'K7').length).toBe(50);
  });
});

describe('robustez ante netlists de otro compilador', () => {
  it('mapa de potencia con la designación como clave (posicional)', () => {
    const n = circuito({
      dispositivos: { F3: 'fusible', F2: 'rele-termico', S1: 'pulsador', S2: 'pulsador', K1: 'contactor' },
      alimentacion: 'F3',
      vias: ['F2[95-96] S1[11-12] (S2[13-14] | K1[13-14]) K1'],
      potencia: 'directo Q1 K1 F2 M1',
      mapaPotencia: 'etiquetas',
    });
    const b = banco(n);
    b.pulsar('S2').soltar('S2').sobrecarga(true).esperar(4000);
    expect(b.s.overloads.F2?.tripped).toBe(true);
    expect(b.bobina('K1')).toBe(false);
    b.abrir('Q1');
    expect(b.vista().fuente).toBe(false);
  });

  it('fusible de mando declarado sin conductor: corta la fuente si se funde', () => {
    const n = netlistManual({
      dispositivos: { F3: 'fusible', S2: 'pulsador', K1: 'contactor' },
      conductores: [{ id: 'S2:13-14', kind: 'contact', dev: 'S2', a: 'L1', b: 'x' }],
      cargas: [{ id: 'K1', dev: 'K1', kind: 'coil', a: 'x', b: 'N', order: 1 }],
    });
    const b = banco(n, { F3: 'fusible-fundido' });
    b.pulsar('S2');
    expect(b.bobina('K1')).toBe(false);
    b.reparar();
    expect(b.bobina('K1')).toBe(true);
  });

  it('contactos sin `nc` explícito: se infiere por el borne', () => {
    const n = netlistManual({
      dispositivos: { S1: 'pulsador', K1: 'contactor' },
      conductores: [{ id: 'S1:11-12', kind: 'contact', dev: 'S1', a: 'L1', b: 'x' }],
      cargas: [{ id: 'K1', dev: 'K1', kind: 'coil', a: 'x', b: 'N', order: 1 }],
    });
    const b = banco(n);
    expect(b.bobina('K1')).toBe(true);
    b.pulsar('S1');
    expect(b.bobina('K1')).toBe(false);
  });
});

describe('asentamiento: abre antes de cerrar', () => {
  it('enclavamiento solo por pulsadores: la inversión directa es simétrica y sin cortocircuito', () => {
    const b = banco(inversionDeGiro({ electrico: false, mecanico: false, pulsadores: true }));
    b.pulsar('S2').soltar('S2');
    expect(b.motor()).toBe('adelante');
    for (const [boton, entra, sale, motor] of [
      ['S3', 'K2', 'K1', 'atras'],
      ['S2', 'K1', 'K2', 'adelante'],
      ['S3', 'K2', 'K1', 'atras'],
    ] as const) {
      b.eventos();
      b.pulsar(boton);
      const ev = b.eventos();
      expect(tipos(ev)).not.toContain('cortocircuito');
      expect(b.bobina(entra)).toBe(true);
      expect(b.bobina(sale)).toBe(false);
      const cae = ev.findIndex((e) => e.tipo === 'desenergiza' && e.dev === sale);
      const sube = ev.findIndex((e) => e.tipo === 'energiza' && e.dev === entra);
      expect(cae).toBeGreaterThanOrEqual(0);
      expect(cae).toBeLessThan(sube);
      expect(b.motor()).toBe(motor);
      b.soltar(boton);
    }
    expect(b.s.blown.size).toBe(0);
  });

  it('desde el reposo, con ambos pulsados, sigue ganando la vía de la izquierda', () => {
    const b = banco(inversionDeGiro({ mecanico: false }));
    b.inputs = { ...b.inputs, pressed: new Set(['S2', 'S3']) };
    b.soltar('__ninguno__');
    expect(b.bobina('K1')).toBe(true);
    expect(b.bobina('K2')).toBe(false);
  });
});

describe('aviso de rearranque automático', () => {
  it('un arranque temporizado ordenado por el operador no avisa de peligro', () => {
    const n = circuito({
      dispositivos: { F3: 'fusible', S1: 'pulsador', S2: 'pulsador', K4: { kind: 'temporizador-on', presetMs: 3000 }, K1: 'contactor' },
      alimentacion: 'F3',
      vias: ['S1[11-12] {3} (S2[13-14] | K4[13-14]) {4} K4', '{4} K4[15-18] K1'],
      potencia: 'directo Q1 K1 F2 M1',
    });
    const b = banco(n);
    b.pulsar('S2').soltar('S2');
    expect(b.bobina('K4')).toBe(true);
    expect(b.motor()).toBe('parado');
    b.eventos();
    b.esperar(3000);
    const ev = b.eventos();
    expect(b.motor()).toBe('marcha');
    expect(textos(ev)).toContain('Motor -M1 en marcha');
    expect(textos(ev)).not.toContain('Rearranque automático');
  });
});

describe('fusibles de potencia en la línea «potencia:»', () => {
  const mando = {
    dispositivos: { F1: 'fusible', F3: 'fusible', F2: 'rele-termico', S1: 'pulsador', S2: 'pulsador', K1: 'contactor' },
    alimentacion: 'F3',
    vias: ['F2[95-96] {2} S1[11-12] {3} (S2[13-14] | K1[13-14]) {4} K1'],
  } as const;

  it('«directo F1 K1 F2 M1» y «directo Q1 F1 K1 F2 M1»: -F1 es protección y -K1 mueve el motor', () => {
    for (const potencia of ['directo F1 K1 F2 M1', 'directo Q1 F1 K1 F2 M1']) {
      for (const mapaPotencia of ['etiquetas', 'posicional', 'roles'] as const) {
        const b = banco(circuito({ ...mando, potencia, mapaPotencia }));
        expect(rolesPotencia(b.n)).toMatchObject({ proteccion: 'F1', linea: 'K1', termico: 'F2' });
        b.pulsar('S2').soltar('S2');
        expect(b.motor()).toBe('marcha');
        b.pulsar('S1');
        expect(b.motor()).toBe('parado');
      }
    }
  });

  it('-F1 fundido por falla: sin potencia ni mando (el mando se toma aguas abajo)', () => {
    const b = banco(circuito({ ...mando, potencia: 'directo F1 K1 F2 M1' }), { F1: 'fusible-fundido' });
    b.pulsar('S2');
    expect(b.vista().fuente).toBe(false);
    expect(b.bobina('K1')).toBe(false);
    expect(b.motor()).toBe('parado');
    expect(b.vista().fundidos.has('F1')).toBe(true);
  });

  it('cortocircuito de potencia sin -Q1: se funde -F1, todo cae; se repone -F1', () => {
    const n = circuito({
      dispositivos: { F1: 'fusible', F3: 'fusible', F2: 'rele-termico', S1: 'pulsador', S2: 'pulsador', S3: 'pulsador', K1: 'contactor', K2: 'contactor' },
      alimentacion: 'F3',
      vias: ['F2[95-96] {2} S1[11-12] {3} (S2[13-14] | K1[13-14]) K1', '{3} (S3[13-14] | K2[13-14]) K2'],
      potencia: 'inversion F1 K1 K2 F2 M1',
    });
    const b = banco(n);
    b.pulsar('S2').soltar('S2');
    b.eventos();
    b.pulsar('S3');
    const ev = b.eventos();
    expect(tipos(ev)).toContain('cortocircuito');
    expect(ev.find((e) => e.tipo === 'funde')?.texto).toBe('-F1 se funde por el cortocircuito');
    expect(b.s.blown.has('F1')).toBe(true);
    expect(b.motor()).toBe('cortocircuito');
    expect(b.bobina('K1') || b.bobina('K2')).toBe(false);
    expect(b.vista().fundidos.has('F1')).toBe(true);
    b.soltar('S3');
    expect(puedeRearmar(n, b.s, 'F1').motivo).toBe('Reponer -F1 (fusible nuevo del mismo valor)');
    b.rearmar('F1');
    expect(b.s.blown.has('F1')).toBe(false);
    expect(b.vista().short).toBe(false);
    expect(b.motor()).toBe('parado');
  });
});

describe('fallas en un solo polo principal', () => {
  it('«K1:1-2» abierto con -K1 cerrado: dos fases y -F2 dispara a los 3 s', () => {
    const b = banco(arranqueDirecto(), { 'K1:1-2': 'contacto-abierto' });
    b.pulsar('S2').soltar('S2');
    expect(b.bobina('K1')).toBe(true);
    expect(b.motor()).toBe('dos-fases');
    expect(b.vista().potencia?.fasesMotor).toEqual({ L1: false, L2: true, L3: true });
    b.esperar(3000);
    expect(b.s.overloads.F2?.tripped).toBe(true);
    expect(b.bobina('K1')).toBe(false);
    expect(b.motor()).toBe('parado');
  });

  it('«K1:1-2» abierto con la bobina sin tensión: motor parado', () => {
    const b = banco(arranqueDirecto(), { 'K1:1-2': 'contacto-abierto' });
    expect(b.motor()).toBe('parado');
  });

  it('«K1:5-6» soldado retiene el portacontactos: el motor sigue al pulsar S1 (como D09); solo -Q1 lo para', () => {
    const b = banco(arranqueDirecto(), { 'K1:5-6': 'contacto-soldado' });
    b.pulsar('S2').soltar('S2').pulsar('S1');
    expect(b.bobina('K1')).toBe(false);
    expect(b.motor()).toBe('marcha');
    b.abrir('Q1');
    expect(b.motor()).toBe('parado');
  });

  it('inversión: un polo de -K1 soldado + enclavamiento mecánico bloquea -K2', () => {
    const b = banco(inversionDeGiro(), { 'K1:3-4': 'contacto-soldado' });
    b.pulsar('S3');
    expect(b.bobina('K2')).toBe(false);
    expect(b.vista().bloqueadas.has('K2')).toBe(true);
    expect(b.vista().short).toBe(false);
  });

  it('estrella–triángulo: un polo de -K3 abierto deja el triángulo abierto y -F2 dispara por desequilibrio', () => {
    const b = banco(arranqueEstrellaTriangulo({ presetMs: 2000 }), { 'K3:3-4': 'contacto-abierto' });
    b.pulsar('S2').soltar('S2').esperar(2000 + PAUSA_CONMUTACION_MS);
    expect(b.vista().potencia?.causaCalor).toBe('desequilibrio');
    b.eventos();
    b.esperar(3000);
    expect(textos(b.eventos())).toContain('-F2 disparado por corriente desequilibrada');
  });
});

describe('rearme con fallas inyectadas', () => {
  it('térmico o fusible forzados: no se pueden rearmar y lo explica; la vista los muestra a ambos', () => {
    const b = banco(arranqueDirecto(), { F3: 'fusible-fundido', F2: 'termico-disparado' });
    expect(puedeRearmar(b.n, b.s, 'F3', b.faults)).toMatchObject({
      ok: false,
      motivo: '-F3 está fundido por la falla inyectada: no se puede reponer en esta práctica',
    });
    expect(puedeRearmar(b.n, b.s, 'F2', b.faults).motivo).toBe('-F2 está disparado por la falla inyectada: no se puede rearmar en esta práctica');
    const v = b.vista();
    expect(v.fundidos.has('F3')).toBe(true);
    expect(v.disparados.has('F2')).toBe(true);
    expect([...v.forzados].sort()).toEqual(['F2', 'F3']);
    b.eventos();
    b.rearmar('F3');
    expect(textos(b.eventos())).toContain('no se puede reponer en esta práctica');
    // Sin pasar las fallas, se sigue respondiendo por el estado del circuito.
    expect(puedeRearmar(b.n, b.s, 'F3').motivo).toBe('-F3 no está fundido');
  });

  it('«Protección de la red rearmada» (concordancia)', () => {
    const n = netlistManual({
      dispositivos: { S9: 'pulsador', K1: 'contactor' },
      conductores: [{ id: 'S9:13-14', kind: 'contact', dev: 'S9', nc: false, a: 'L1', b: 'N' }],
      cargas: [{ id: 'K1', dev: 'K1', kind: 'coil', a: 'L1', b: 'N', order: 1 }],
    });
    const b = banco(n);
    b.pulsar('S9');
    expect(b.s.blown.has('red')).toBe(true);
    b.soltar('S9');
    b.eventos();
    b.rearmar('red');
    expect(textos(b.eventos())).toContain('Protección de la red rearmada');
    expect(b.bobina('K1')).toBe(true);
  });
});
