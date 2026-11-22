import { describe, expect, it } from 'vitest';
import { avanzar, crearEstado, PARAMETROS, ajustarEntrada } from './modelo.ts';
import type { EstadoVfd } from './modelo.ts';
import { MONITORES, describirPantalla, pantalla, pulsarTecla, siguienteValor } from './teclado.ts';
import type { Tecla } from './teclado.ts';

const teclas = (s: EstadoVfd, ...ts: Tecla[]) => ts.map((t) => pulsarTecla(s, t)).at(-1) ?? '';

/** Navega con MENÚ y ▲ hasta el parámetro `id`. */
function irA(s: EstadoVfd, id: string): void {
  if (s.tec.modo !== 'menu') pulsarTecla(s, 'menu');
  for (let k = 0; k < PARAMETROS.length && PARAMETROS[s.tec.param]?.id !== id; k++) pulsarTecla(s, 'arriba');
}

describe('teclado del variador', () => {
  it('arranca en el monitor de frecuencia y ▲/▼ recorren las variables dando la vuelta', () => {
    const s = crearEstado();
    expect(pantalla(s).titulo).toBe('Frecuencia de salida');
    pulsarTecla(s, 'arriba');
    expect(pantalla(s).titulo).toBe(MONITORES[1]!.nombre);
    pulsarTecla(s, 'abajo');
    pulsarTecla(s, 'abajo');
    expect(pantalla(s).titulo).toBe(MONITORES.at(-1)!.nombre);
  });

  it('edita P05 con MENÚ, ▲, OK, ▼… OK y lo guarda', () => {
    const s = crearEstado();
    irA(s, 'P05');
    expect(pantalla(s).titulo).toMatch(/^P05/);
    pulsarTecla(s, 'ok');
    expect(s.tec.modo).toBe('edicion');
    expect(pantalla(s).editando).toBe(true);
    for (let k = 0; k < 4; k++) pulsarTecla(s, 'abajo');
    expect(s.p.P05).toBe(10);
    const dicho = pulsarTecla(s, 'ok');
    expect(s.p.P05).toBe(8);
    expect(s.tec.modo).toBe('menu');
    expect(dicho).toMatch(/P05, Tiempo de aceleración: 8,0 s/);
    expect(s.eventos.at(-1)?.texto).toMatch(/P05 Tiempo de aceleración = 8,0 s/);
  });

  it('MENÚ cancela la edición sin cambiar el valor', () => {
    const s = crearEstado();
    irA(s, 'P06');
    teclas(s, 'ok', 'arriba', 'arriba', 'menu');
    expect(s.p.P06).toBe(10);
    expect(s.tec.modo).toBe('menu');
  });

  it('no deja cambiar P02 en marcha y rechaza P07 ≥ P08', () => {
    const s = crearEstado();
    teclas(s, 'marcha');
    avanzar(s, 1000);
    irA(s, 'P02');
    expect(pulsarTecla(s, 'ok')).toMatch(/no se cambia en marcha/);
    expect(s.tec.modo).toBe('menu');
    irA(s, 'P07');
    pulsarTecla(s, 'ok');
    s.tec.valor = 60;
    expect(pulsarTecla(s, 'ok')).toMatch(/menor que la máxima/);
    expect(s.p.P07).toBe(0);
  });

  it('ajusta la referencia en el monitor «Referencia» con OK y ▲', () => {
    const s = crearEstado();
    pulsarTecla(s, 'arriba');
    pulsarTecla(s, 'ok');
    expect(s.tec.modo).toBe('ref');
    for (let k = 0; k < 5; k++) pulsarTecla(s, 'arriba');
    pulsarTecla(s, 'ok');
    expect(s.refTeclado).toBe(35);
    expect(s.tec.modo).toBe('monitor');
  });

  it('con referencia por AI1 el monitor de referencia no se edita', () => {
    const s = crearEstado({ parametros: { P10: 1 } });
    pulsarTecla(s, 'arriba');
    expect(pulsarTecla(s, 'ok')).toMatch(/AI1/);
  });

  it('I arranca, O para y ⇄ invierte solo con mando por teclado', () => {
    const s = crearEstado();
    pulsarTecla(s, 'marcha');
    expect(s.inversor).toBe(true);
    pulsarTecla(s, 'sentido');
    expect(s.sentidoTeclado).toBe(-1);
    pulsarTecla(s, 'paro');
    expect(s.marchaTeclado).toBe(false);
    const b = crearEstado({ parametros: { P09: 1 } });
    expect(pulsarTecla(b, 'marcha')).toMatch(/bornes/);
    expect(pulsarTecla(b, 'sentido')).toMatch(/DI1 y DI2/);
  });

  it('O rearma la falla y muestra el motivo si todavía no se puede', () => {
    const s = crearEstado({ parametros: { P02: 12.5 } });
    pulsarTecla(s, 'marcha');
    avanzar(s, 6000);
    ajustarEntrada(s, 'k2', false);
    expect(s.falla).toBe('OPL');
    expect(pantalla(s).titulo).toBe('FALLA OPL');
    expect(pantalla(s).falla).toBe(true);
    pulsarTecla(s, 'paro');
    expect(s.falla).toBeNull();
  });

  it('O con mando por bornes para y exige un flanco', () => {
    const s = crearEstado({ parametros: { P09: 1, P10: 1 }, entradas: { ai1: 5 } });
    ajustarEntrada(s, 's1', true);
    expect(s.inversor).toBe(true);
    pulsarTecla(s, 'paro');
    expect(s.requiereFlanco).toBe(true);
    avanzar(s, 6000);
    expect(s.inversor).toBe(false);
  });

  it('pantalla apagada sin alimentación', () => {
    const s = crearEstado();
    ajustarEntrada(s, 'q1', false);
    avanzar(s, 20000);
    expect(pantalla(s).encendida).toBe(false);
    expect(describirPantalla(s)).toBe('Pantalla apagada.');
    expect(pulsarTecla(s, 'menu')).toMatch(/apagada/);
  });

  it('siguienteValor respeta el paso variable de las rampas y los límites', () => {
    expect(siguienteValor('P05', 10, -1)).toBe(9.5);
    expect(siguienteValor('P05', 10, 1)).toBe(11);
    expect(siguienteValor('P05', 9.5, 1)).toBe(10);
    expect(siguienteValor('P05', 0.5, -1)).toBe(0.5);
    expect(siguienteValor('P02', 12.4, 1)).toBe(12.5);
    expect(siguienteValor('P09', 1, 1)).toBe(1);
  });

  it('describirPantalla da un texto con coma decimal para el lector de pantalla', () => {
    const s = crearEstado();
    expect(describirPantalla(s)).toBe('Frecuencia de salida: 0,0 Hz. Listo.');
  });
});
