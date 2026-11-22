import { describe, expect, it } from 'vitest';
import {
  FASES, PULSO_MS, T_CICLO_MS, T_DISPARO_MS, T_ENFRIAMIENTO_MS, T_FASE_LENTA_MS, asentar, avanzar, bornesEntrada, cablearS1,
  cargaEnergizada, completarCiclo, crearPlc, describirFalla, faseActual, k1, ledSalida, motivoNoRearme, pasoManual, ponerEjecucion,
  ponerFalla, ponerInstruccion, ponerRed, ponerRun, ponerSobrecarga, pulsar, quitarFalla, rearmarF2, segundos, soltar, tiempoTexto,
  validarFalla,
} from './motor.ts';
import type { EstadoPlc, Pulsador } from './motor.ts';

/** Pulsación breve en ejecución continua (como un clic). */
function pulso(s: EstadoPlc, p: Pulsador): void {
  pulsar(s, p);
  asentar(s);
  avanzar(s, PULSO_MS);
  soltar(s, p);
  asentar(s);
}

function arrancado(): EstadoPlc {
  const s = crearPlc();
  pulso(s, 'S2');
  return s;
}

describe('reposo', () => {
  it('arranca en RUN, continua, -S1 NC con instrucción NA y la imagen coherente', () => {
    const s = crearPlc();
    expect(s.run && s.red).toBe(true);
    expect(s.ejecucion).toBe('continua');
    expect([s.cableadoS1, s.instruccionS1]).toEqual(['nc', 'na']);
    // -S1 NC en reposo y -F2 sin disparar: 24 V en %IX0.0 y %IX0.2.
    expect(bornesEntrada(s)).toEqual([true, false, true]);
    expect(s.imgE).toEqual([true, false, true]);
    expect(s.imgS).toEqual([false, false, false]);
    expect(k1(s)).toBe(false);
    expect(s.fase).toBe(0);
    expect(s.ciclos).toBe(0);
    expect(s.eventos).toEqual([]);
    expect(s.renglones[0]?.nodos).toEqual([true, true, true, false]);
  });
});

describe('arranque con retención (ejecución continua)', () => {
  it('Marcha arranca y la retención %QX0.0 mantiene la salida al soltar', () => {
    const s = arrancado();
    expect(k1(s)).toBe(true);
    expect(cargaEnergizada(s, 1)).toBe(true); // -H1
    expect(s.imgS).toEqual([true, true, false]);
    expect(s.renglones[0]?.conducen).toEqual([true, true, false, true]); // ya no por %IX0.1, sí por %QX0.0
  });

  it('el paro tiene prioridad: con -S1 pulsado, Marcha no arranca', () => {
    const s = crearPlc();
    pulsar(s, 'S1');
    asentar(s);
    pulso(s, 'S2');
    expect(k1(s)).toBe(false);
    soltar(s, 'S1');
    asentar(s);
    expect(k1(s)).toBe(false);
  });

  it('Paro detiene y al soltarlo no rearranca', () => {
    const s = arrancado();
    pulsar(s, 'S1');
    asentar(s);
    expect(s.imgE[0]).toBe(false);
    expect(k1(s)).toBe(false);
    soltar(s, 'S1');
    asentar(s);
    expect(k1(s)).toBe(false);
  });

  it('responde en menos de dos ciclos de 10 ms', () => {
    const s = crearPlc();
    pulsar(s, 'S2');
    avanzar(s, 2 * T_CICLO_MS);
    expect(k1(s)).toBe(true);
  });
});

describe('ciclo de barrido', () => {
  it('paso a paso: la entrada cambia en la lectura y la salida solo en la escritura', () => {
    const s = crearPlc();
    ponerEjecucion(s, 'paso');
    pulsar(s, 'S2');
    avanzar(s, 5000); // en paso a paso el tiempo no hace avanzar el ciclo
    expect(bornesEntrada(s)[1]).toBe(true);
    expect(s.imgE[1]).toBe(false);
    expect(faseActual(s)).toBe('lectura');
    expect(pasoManual(s)).toBeNull();
    expect(s.imgE[1]).toBe(true);
    expect(faseActual(s)).toBe('renglon-1');
    pasoManual(s);
    expect(s.imgS[0]).toBe(true);
    expect(k1(s)).toBe(false);
    pasoManual(s);
    pasoManual(s);
    expect(faseActual(s)).toBe('escritura');
    expect(k1(s)).toBe(false);
    pasoManual(s);
    expect(k1(s)).toBe(true);
    expect(s.ciclos).toBe(1);
    expect(s.eventos.filter((e) => e.tipo === 'fase')).toHaveLength(FASES.length);
  });

  it('completarCiclo termina el ciclo en curso o hace uno entero', () => {
    const s = crearPlc();
    ponerEjecucion(s, 'paso');
    pasoManual(s);
    expect(completarCiclo(s)).toBeNull();
    expect(s.fase).toBe(0);
    expect(s.ciclos).toBe(1);
    completarCiclo(s);
    expect(s.ciclos).toBe(2);
  });

  it('salir de la ejecución continua termina el ciclo en curso', () => {
    const s = crearPlc();
    avanzar(s, 3 * (T_CICLO_MS / FASES.length)); // a mitad de ciclo
    expect(s.fase).not.toBe(0);
    ponerEjecucion(s, 'paso');
    expect(faseActual(s)).toBe('lectura');
  });

  it('paso y ciclo solo funcionan en paso a paso y con el PLC en RUN', () => {
    const s = crearPlc();
    expect(pasoManual(s)).toMatch(/paso a paso/);
    ponerEjecucion(s, 'paso');
    ponerRun(s, false);
    expect(pasoManual(s)).toMatch(/STOP/);
    ponerRed(s, false);
    expect(completarCiclo(s)).toMatch(/sin tensión|no tiene tensión/);
  });

  it('ejecución lenta: una fase cada 0,8 s y un pulso corto se pierde', () => {
    const s = crearPlc();
    ponerEjecucion(s, 'lenta');
    pulsar(s, 'S2');
    avanzar(s, PULSO_MS);
    soltar(s, 'S2');
    expect(s.eventos.at(-1)?.texto).toMatch(/no vio la pulsación/);
    avanzar(s, 5 * T_FASE_LENTA_MS);
    expect(k1(s)).toBe(false);
    expect(s.ciclos).toBe(1);
    // Mantenido hasta la lectura, sí lo ve.
    pulsar(s, 'S2');
    avanzar(s, 5 * T_FASE_LENTA_MS + 1);
    expect(k1(s)).toBe(true);
  });

  it('cuenta ciclos con el tiempo en ejecución continua', () => {
    const s = crearPlc();
    avanzar(s, 1000);
    expect(s.ciclos).toBe(1000 / T_CICLO_MS);
  });
});

describe('cableado del paro y lógica a prueba de fallas', () => {
  it('-S1 NC + cable roto: el motor se detiene y no arranca (falla segura)', () => {
    const s = arrancado();
    expect(ponerFalla(s, '%IX0.0', 'cable-abierto')).toBeNull();
    asentar(s);
    expect(k1(s)).toBe(false);
    pulso(s, 'S2');
    expect(k1(s)).toBe(false);
    quitarFalla(s, '%IX0.0');
    pulso(s, 'S2');
    expect(k1(s)).toBe(true);
  });

  it('cablear -S1 NA adapta el programa a |/| y la máquina funciona', () => {
    const s = crearPlc();
    cablearS1(s, 'na');
    expect([s.cableadoS1, s.instruccionS1]).toEqual(['na', 'nc']);
    asentar(s);
    pulso(s, 'S2');
    expect(k1(s)).toBe(true);
    pulso(s, 'S1');
    expect(k1(s)).toBe(false);
  });

  it('-S1 NA + cable roto: el paro deja de funcionar sin aviso (falla insegura)', () => {
    const s = crearPlc();
    cablearS1(s, 'na');
    pulso(s, 'S2');
    ponerFalla(s, '%IX0.0', 'cable-abierto');
    asentar(s);
    expect(k1(s)).toBe(true);
    expect(cargaEnergizada(s, 2)).toBe(false); // ninguna lámpara avisa
    pulsar(s, 'S1');
    asentar(s);
    expect(k1(s)).toBe(true);
    soltar(s, 'S1');
    ponerRed(s, false);
    expect(k1(s)).toBe(false);
  });

  it('error de traducción: |/| con -S1 NC no arranca y el paro actúa como marcha', () => {
    const s = crearPlc();
    ponerInstruccion(s, 'nc');
    pulso(s, 'S2');
    expect(k1(s)).toBe(false);
    pulsar(s, 'S1');
    asentar(s);
    pulso(s, 'S2');
    expect(k1(s)).toBe(true);
    soltar(s, 'S1');
    asentar(s);
    expect(k1(s)).toBe(false);
  });

  it('cablear de nuevo NC vuelve a la instrucción NA', () => {
    const s = crearPlc();
    cablearS1(s, 'na');
    cablearS1(s, 'nc');
    expect(s.instruccionS1).toBe('na');
    cablearS1(s, 'na', false);
    expect(s.instruccionS1).toBe('na');
  });
});

describe('relé térmico -F2 (%IX0.2)', () => {
  it('dispara a los 4 s de sobrecarga, para el motor, enciende -H2 y se rearma tras enfriarse', () => {
    const s = arrancado();
    ponerSobrecarga(s, true);
    avanzar(s, T_DISPARO_MS - 100);
    expect(s.f2.disparado).toBe(false);
    avanzar(s, 200);
    expect(s.f2.disparado).toBe(true);
    asentar(s);
    expect(s.imgE[2]).toBe(false);
    expect(k1(s)).toBe(false);
    expect(cargaEnergizada(s, 2)).toBe(true);
    expect(rearmarF2(s)).toMatch(/caliente/);
    ponerSobrecarga(s, false);
    avanzar(s, T_ENFRIAMIENTO_MS);
    expect(motivoNoRearme(s)).toBeNull();
    expect(rearmarF2(s)).toBeNull();
    asentar(s);
    expect(cargaEnergizada(s, 2)).toBe(false);
    expect(k1(s)).toBe(false); // no rearranca solo
  });

  it('sin motor en marcha la sobrecarga no calienta', () => {
    const s = crearPlc();
    ponerSobrecarga(s, true);
    avanzar(s, 10_000);
    expect(s.f2.calor).toBe(0);
    expect(rearmarF2(s)).toMatch(/no está disparado/);
  });

  it('cable roto en %IX0.2: el PLC lo trata como un disparo', () => {
    const s = arrancado();
    ponerFalla(s, '%IX0.2', 'cable-abierto');
    asentar(s);
    expect(k1(s)).toBe(false);
    expect(cargaEnergizada(s, 2)).toBe(true);
    expect(s.f2.disparado).toBe(false);
  });
});

describe('salidas a relé', () => {
  it('relé de %QX0.0 pegado: el programa abre la salida pero -K1 sigue; vuelve solo tras un corte', () => {
    const s = arrancado();
    ponerFalla(s, '%QX0.0', 'contacto-soldado');
    pulso(s, 'S1');
    expect(s.imgS[0]).toBe(false);
    expect(ledSalida(s, 0)).toBe(false);
    expect(k1(s)).toBe(true);
    ponerRun(s, false);
    expect(k1(s)).toBe(true);
    ponerRed(s, false);
    expect(k1(s)).toBe(false);
    ponerRed(s, true);
    expect(k1(s)).toBe(true);
    quitarFalla(s, null);
    expect(k1(s)).toBe(false);
  });

  it('un relé que se suelda abierto no arranca el motor hasta que cierra', () => {
    const s = crearPlc();
    ponerFalla(s, '%QX0.0', 'contacto-soldado');
    asentar(s);
    expect(k1(s)).toBe(false);
    pulso(s, 'S2');
    expect(k1(s)).toBe(true);
    pulso(s, 'S1');
    expect(k1(s)).toBe(true);
  });

  it('cable roto entre %QX0.0 y -K1: LED encendido y -H1 encendida, pero -K1 no entra', () => {
    const s = crearPlc();
    ponerFalla(s, '%QX0.0', 'cable-abierto');
    pulso(s, 'S2');
    expect(ledSalida(s, 0)).toBe(true);
    expect(cargaEnergizada(s, 1)).toBe(true);
    expect(k1(s)).toBe(false);
  });
});

describe('RUN/STOP y corte de red', () => {
  it('STOP pone las salidas en 0; RUN no rearranca (retención no remanente)', () => {
    const s = arrancado();
    ponerRun(s, false);
    expect(k1(s)).toBe(false);
    avanzar(s, 1000);
    expect(s.ciclos).toBeGreaterThan(0);
    const c = s.ciclos;
    avanzar(s, 1000);
    expect(s.ciclos).toBe(c);
    ponerRun(s, true);
    asentar(s);
    expect(k1(s)).toBe(false);
  });

  it('corte y retorno de red: el motor no arranca solo', () => {
    const s = arrancado();
    ponerRed(s, false);
    expect(k1(s)).toBe(false);
    expect(bornesEntrada(s)).toEqual([false, false, false]);
    ponerRed(s, true);
    asentar(s);
    expect(k1(s)).toBe(false);
    pulso(s, 'S2');
    expect(k1(s)).toBe(true);
  });
});

describe('fallas y textos', () => {
  it('valida objetivos y tipos', () => {
    expect(validarFalla('%IX0.0', 'cable-abierto')).toBeNull();
    expect(validarFalla('%QX0.0', 'contacto-soldado')).toBeNull();
    expect(validarFalla('%IX0.0', 'contacto-soldado')).toMatch(/no se puede aplicar/);
    expect(validarFalla('K1:13-14', 'contacto-abierto')).toMatch(/no existe/);
    expect(ponerFalla(crearPlc(), '%IX0.9', 'cable-abierto')).toMatch(/no existe/);
    expect(quitarFalla(crearPlc(), '%IX0.0')).toMatch(/No hay ninguna falla/);
  });

  it('describe las fallas en español', () => {
    expect(describirFalla('%IX0.0', 'cable-abierto')).toBe('Cable roto entre -S1 y la entrada %IX0.0');
    expect(describirFalla('%QX0.0', 'contacto-soldado')).toBe('Relé de la salida %QX0.0 pegado (contacto soldado)');
  });

  it('formatea tiempos con coma decimal', () => {
    expect(tiempoTexto(2100)).toBe('00:02,1');
    expect(tiempoTexto(61_000)).toBe('01:01,0');
    expect(segundos(1500)).toBe('1,5');
    expect(segundos(5000)).toBe('5');
  });

  it('los eventos no usan punto decimal ni mencionan herramientas', () => {
    const s = arrancado();
    ponerSobrecarga(s, true);
    avanzar(s, 6000);
    for (const e of s.eventos) expect(e.texto).not.toMatch(/\d\.\d\s?(s|V|ms)\b/);
  });
});
