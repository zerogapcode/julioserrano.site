import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseEsquema } from './dsl/parser.ts';
import { describirEsquema, textoTiempo } from './describe.ts';
import { espejos, referenciasCruzadas } from './crossref.ts';
import type { Programa } from './types.ts';

const ejemplo = (f: string): Programa => parseEsquema(readFileSync(new URL(`./dsl/ejemplos/${f}.esq`, import.meta.url), 'utf8')).programa!;

describe('describirEsquema', () => {
  it('arranque directo: alimentación, cada vía, contactos de -K1 y potencia', () => {
    expect(describirEsquema(ejemplo('01-arranque-directo')).lineas).toEqual([
      'Alimentación del mando: 120 V CA, protegida por el fusible -F3.',
      'Vía 1: desde L1, contacto NC 95-96 del relé térmico -F2, conductor 2, contacto NC 11-12 del pulsador -S1 «Paro», conductor 3, en paralelo (contacto NA 13-14 del pulsador -S2 «Marcha» o contacto NA 13-14 del contactor -K1), conductor 4; carga: bobina A1-A2 del contactor -K1, hasta N.',
      'Vía 2: desde L1, contacto NA 43-44 del contactor -K1; carga: lámpara verde -H1 «Marcha», hasta N.',
      'Vía 3: desde L1, contacto NA 97-98 del relé térmico -F2; carga: lámpara ámbar -H2 «Falla», hasta N.',
      'Contactos de -K1 (bobina en la vía 1): NA 13-14 en la vía 1; NA 43-44 en la vía 2; contactos principales 1-2, 3-4 y 5-6 en el circuito de potencia.',
      'Circuito de potencia (arranque directo): L1, L2 y L3 pasan por el interruptor automático -Q1, los contactos principales del contactor -K1, el relé térmico -F2 y llegan a U1, V1 y W1 del motor -M1.',
    ]);
  });

  it('vías que arrancan en un conductor, temporizados y enclavamiento', () => {
    const et = describirEsquema(ejemplo('04-estrella-triangulo')).lineas;
    expect(et).toContain(
      'Vía 2: desde el conductor 4 (vía 1), contacto NC temporizado 15-16 del temporizador a la conexión -K4, contacto NC 21-22 del contactor -K3; carga: bobina A1-A2 del contactor -K2 «Estrella», hasta N.',
    );
    expect(et).toContain('Contactos de -K4 (bobina en la vía 1): NA temporizado 15-18 en la vía 4; NC temporizado 15-16 en la vía 2.');
    expect(et.at(-1)).toBe(
      'Circuito de potencia (arranque estrella-triángulo): L1, L2 y L3 pasan por el interruptor automático -Q1, el contactor de línea -K1 y el relé térmico -F2 hasta U1, V1 y W1 del motor -M1; el contactor de estrella -K2 une U2, V2 y W2, y el contactor de triángulo -K3 conecta U1 con W2, V1 con U2 y W1 con V2.',
    );
    const inv = describirEsquema(ejemplo('03-inversion'));
    expect(inv.lineas).toContain('Enclavamiento mecánico entre -K1 y -K2: no pueden cerrar a la vez.');
    expect(inv.texto.startsWith('Alimentación del mando: 120 V CA, protegida por el fusible -F3. Vía 1: desde L1,')).toBe(true);
  });

  it('transformador, temporizador a la desconexión, fusible e interruptor en serie, bocina', () => {
    expect(describirEsquema(ejemplo('07-mando-24v')).lineas[0]).toBe('Alimentación del mando: 24 V CA, desde el transformador -T1, protegida por el fusible -F3.');
    const p = parseEsquema('F5 = fusible\nQ2 = interruptor\nH5 = bocina "Alarma"\nvia: F5 Q2 H5').programa!;
    expect(describirEsquema(p).lineas).toEqual([
      'Alimentación del mando: entre L1 y N.',
      'Vía 1: desde L1, fusible -F5, interruptor automático -Q2; carga: bocina -H5 «Alarma», hasta N.',
    ]);
  });

  it('textoTiempo con coma decimal', () => {
    expect([textoTiempo(6000), textoTiempo(1500), textoTiempo(500), textoTiempo(10000)]).toEqual(['6 s', '1,5 s', '500 ms', '10 s']);
  });
});

describe('referencias cruzadas', () => {
  it('vía de la bobina y de cada contacto (NA primero), y contactos principales en potencia', () => {
    const r = referenciasCruzadas(ejemplo('03-inversion'));
    expect(r['K1']).toEqual({
      tag: 'K1',
      kind: 'contactor',
      viaCarga: 1,
      potencia: true,
      contactos: [
        { elId: 'K1:13-14', terms: ['13', '14'], nc: false, via: 1 },
        { elId: 'K1:43-44', terms: ['43', '44'], nc: false, via: 3 },
        { elId: 'K1:21-22', terms: ['21', '22'], nc: true, via: 2 },
      ],
    });
    expect(r['S3']?.contactos.map((c) => [c.elId, c.via])).toEqual([
      ['S3:13-14', 2],
      ['S3:21-22', 1],
    ]);
    expect(r['F3']?.contactos).toEqual([]);
  });

  it('espejos: solo aparatos con bobina en el esquema', () => {
    expect(espejos(ejemplo('04-estrella-triangulo')).map((x) => x.tag)).toEqual(['K1', 'K2', 'K3', 'K4']);
    expect(espejos(ejemplo('05-bomba-nivel')).map((x) => x.tag)).toEqual(['K5', 'K1']);
  });
});
