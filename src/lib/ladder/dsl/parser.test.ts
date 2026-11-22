import { describe, expect, it } from 'vitest';
import { parseEsquema, parsearDuracion } from './parser.ts';
import { analizarBornes } from './dispositivos.ts';

const CANONICO = `alimentacion: 120 V CA, F3
F3 = fusible
F2 = rele-termico
S1 = pulsador "Paro"
S2 = pulsador "Marcha"
K1 = contactor
H1 = lampara verde "Marcha"
H2 = lampara ambar "Falla"
via: F2[95-96] S1[11-12] ( S2[13-14] | K1[13-14] ) K1
via: K1[43-44] H1
via: F2[97-98] H2
potencia: directo Q1 K1 F2 M1`;

/** Declaraciones comunes (líneas 1–6). */
const D = 'K1 = contactor\nS1 = pulsador "Paro"\nS2 = pulsador "Marcha"\nF2 = rele-termico\nH1 = lampara verde\nK4 = temporizador-on\n';

const errores = (src: string) => parseEsquema(src).errores.map((e) => [e.linea, e.columna, e.mensaje]);
const avisos = (src: string) => parseEsquema(src).avisos.map((e) => [e.linea, e.columna, e.mensaje]);

describe('parseEsquema: esquema válido (contrato §6)', () => {
  const r = parseEsquema(CANONICO);

  it('sin errores ni avisos', () => {
    expect(r.errores).toEqual([]);
    expect(r.avisos).toEqual([]);
    expect(r.programa).toBeDefined();
  });

  it('declaraciones con rótulo, color y alimentación', () => {
    const p = r.programa!;
    expect(p.devices['S1']).toEqual({ tag: 'S1', kind: 'pulsador', label: 'Paro' });
    expect(p.devices['H2']).toEqual({ tag: 'H2', kind: 'lampara', color: 'ambar', label: 'Falla' });
    expect(p.alimentacion).toEqual({ texto: '120 V CA', fusible: 'F3' });
    expect(p.potencia).toEqual({ plantilla: 'directo', map: { interruptor: 'Q1', linea: 'K1', termico: 'F2', motor: 'M1' } });
    expect(p.enclavamientos).toEqual([]);
  });

  it('árbol serie/paralelo con NA/NC por la última cifra y posición de cada contacto', () => {
    const v = r.programa!.vias[0]!;
    expect(v.n).toBe(1);
    expect(v.load).toEqual({ dev: 'K1', terms: ['A1', 'A2'] });
    expect(v.body).toEqual({
      t: 'series',
      items: [
        { t: 'contact', dev: 'F2', terms: ['95', '96'], nc: true, line: 9, col: 6 },
        { t: 'contact', dev: 'S1', terms: ['11', '12'], nc: true, line: 9, col: 16 },
        {
          t: 'parallel',
          branches: [
            { t: 'series', items: [{ t: 'contact', dev: 'S2', terms: ['13', '14'], nc: false, line: 9, col: 28 }] },
            { t: 'series', items: [{ t: 'contact', dev: 'K1', terms: ['13', '14'], nc: false, line: 9, col: 40 }] },
          ],
        },
      ],
    });
    expect(r.programa!.vias[1]!.load).toEqual({ dev: 'H1', terms: ['X1', 'X2'] });
  });

  it('comentarios, tildes, mayúsculas, guion inicial y «vía:»', () => {
    const p = parseEsquema('# título\n-k1 = Contactor  # bobina\nS1 = Pulsador «Paro»\nVía: s1[11-12] -K1   # vía 1').programa!;
    expect(p.devices['K1']?.kind).toBe('contactor');
    expect(p.devices['S1']?.label).toBe('Paro');
    expect(p.vias[0]!.load?.dev).toBe('K1');
  });

  it('paralelo anidado y conductores numerados', () => {
    const p = parseEsquema(`${D}via: S1[11-12] {3} ( S2[13-14] ( K1[13-14] | K4[13-14] ) | K1[23-24] ) K4\nretardo: K4 6s\nvia: {3} H1`).programa!;
    const items = p.vias[0]!.body.t === 'series' ? p.vias[0]!.body.items : [];
    expect(items[1]).toEqual({ t: 'wire', label: '3' });
    const par = items[2];
    expect(par?.t).toBe('parallel');
    if (par?.t === 'parallel') {
      const r1 = par.branches[0];
      expect(r1?.t === 'series' && r1.items[1]?.t).toBe('parallel');
    }
    // La vía 2 arranca en {3}: el primer elemento del cuerpo es la referencia al conductor.
    expect(p.vias[1]!.body).toEqual({ t: 'series', items: [{ t: 'wire', label: '3' }] });
    expect(p.devices['K4']?.presetMs).toBe(6000);
  });

  it('temporizados: 15-16 NC y 15-18 NA según temporizador-on / -off', () => {
    const p = parseEsquema('K4 = temporizador-on\nK5 = temporizador-off\nK1 = contactor\nK2 = contactor\nretardo: K4 6s\nretardo: K5 1,5 s\nvia: K4\nvia: K5\nvia: K4[15-16] K5[15-18] K4[13-14] K1\nvia: K5[55-56] K2').programa!;
    const items = p.vias[2]!.body.t === 'series' ? p.vias[2]!.body.items : [];
    expect(items.map((x) => (x.t === 'contact' ? [x.dev, x.nc, x.timed ?? null] : null))).toEqual([
      ['K4', true, 'on'],
      ['K5', false, 'off'],
      ['K4', false, null],
    ]);
    expect(p.devices['K5']?.presetMs).toBe(1500);
  });

  it('retención por defecto (seta, selector, flotador) y explícita', () => {
    const p = parseEsquema('S0 = pulsador-emergencia\nS5 = selector\nS7 = pulsador retencion\nK1 = contactor\nvia: S0[11-12] S5[13-14] S7[13-14] K1').programa!;
    expect(p.devices['S0']?.latching).toBe(true);
    expect(p.devices['S5']?.latching).toBe(true);
    expect(p.devices['S7']?.latching).toBe(true);
  });

  it('fusible e interruptor en serie dentro de una vía; transformador en la alimentación', () => {
    const r2 = parseEsquema('alimentacion: 24 V CA, T1, F3\nT1 = transformador\nF3 = fusible\nF5 = fusible\nQ2 = interruptor\nK1 = contactor\nvia: F5 Q2 Q2[13-14] K1');
    expect(r2.errores).toEqual([]);
    expect(r2.programa!.alimentacion).toEqual({ texto: '24 V CA', transformador: 'T1', fusible: 'F3' });
    const items = r2.programa!.vias[0]!.body.t === 'series' ? r2.programa!.vias[0]!.body.items : [];
    expect(items.map((x) => (x.t === 'contact' ? `${x.dev}:${x.terms.join('-')}` : x.t))).toEqual(['F5:1-2', 'Q2:1-2', 'Q2:13-14']);
  });

  it('potencia: roles por tipo, guardamotor sin térmico, enclavamiento', () => {
    const p = parseEsquema('Q1 = guardamotor\nK1 = contactor\nK2 = contactor\nS1 = pulsador\nS2 = pulsador\nvia: S1[13-14] K1\nvia: S2[13-14] K2\nenclavamiento: K1 K2\npotencia: inversion Q1 K1 K2 M1').programa!;
    expect(p.potencia).toEqual({ plantilla: 'inversion', map: { interruptor: 'Q1', motor: 'M1', adelante: 'K1', atras: 'K2' } });
    expect(p.enclavamientos).toEqual([['K1', 'K2']]);
  });
});

describe('parseEsquema: errores (mensaje, línea y columna exactos)', () => {
  const casos: [string, string, (string | number)[][]][] = [
    ['línea sin sentido', 'hola mundo', [[1, 1, 'No entiendo esta línea: se esperaba una declaración («K1 = contactor») o una directiva (via:, alimentacion:, potencia:, enclavamiento:, retardo:)']]],
    ['designación no válida', 'k-1 = contactor', [[1, 1, '«k-1» no es una designación válida: usa letras y un número, p. ej. K1, S2 o H1']]],
    ['tipo desconocido con sugerencia', 'K1 = contactora\nvia: K1', [[1, 6, 'Tipo de dispositivo desconocido: «contactora». ¿Quisiste decir «contactor»?']]],
    ['declaración repetida', 'K1 = contactor\nK1 = rele', [[2, 1, '-K1 ya está declarado en la línea 1']]],
    ['color fuera de una lámpara', 'S1 = pulsador rojo', [[1, 15, 'El color solo se usa en lámparas (-S1 es un pulsador)']]],
    [
      'palabra desconocida',
      'H1 = lampara verde grande',
      [[1, 20, 'No entiendo «grande» en la declaración de -H1: después del tipo puede ir un color (solo lámparas: verde, ámbar, rojo, blanco, azul), un rótulo entre comillas y «retencion»']],
    ],
    ['comillas sin cerrar', 'H1 = lampara verde "Marcha', [[1, 20, 'Falta cerrar las comillas del rótulo']]],
    ['tiempo en la declaración', 'K4 = temporizador-on 6s\nvia: K4', [[1, 22, 'Escribe el tiempo en una línea aparte: «retardo: K4 6s»']]],
    ['dispositivo sin declarar', 'K1 = contactor\nvia: K9[13-14] K1', [[2, 6, '-K9 no está declarado: añade una línea como «K9 = contactor»']]],
    [
      'bornes que no son de un contactor',
      `${D}via: K1[13-15] K1`,
      [[7, 6, 'Los bornes 13-15 no corresponden a un contactor (-K1): usa NA 13-14, 23-24, 33-34, 43-44; NC 11-12, 21-22, 31-32, 41-42']],
    ],
    [
      'contactos principales en el mando',
      `${D}via: K1[1-2] K1`,
      [[7, 6, '1-2, 3-4 y 5-6 son contactos principales de -K1 (circuito de potencia): en el mando usa contactos auxiliares (NA 13-14, 23-24, 33-34, 43-44; NC 11-12, 21-22, 31-32, 41-42)']],
    ],
    ['relé térmico con bornes de contactor', `${D}via: F2[13-14] K1`, [[7, 6, 'Los bornes 13-14 no corresponden a un relé térmico (-F2): usa 95-96 (NC) y 97-98 (NA)']]],
    ['bornes al revés', `${D}via: S1[12-11] K1`, [[7, 6, 'Escribe los bornes en orden: 11-12']]],
    [
      'temporizado en un contactor',
      `${D}via: K1[15-16] K1`,
      [[7, 6, 'Los bornes 15-16 son de un contacto temporizado o especial: declara un temporizador (p. ej. «K4 = temporizador-on») o usa en -K1 NA 13-14, 23-24, 33-34, 43-44; NC 11-12, 21-22, 31-32, 41-42']],
    ],
    [
      'contacto físico repetido',
      `${D}via: K1[13-14] K1\nvia: K1[13-14] H1`,
      [[8, 6, 'El contacto 13-14 de -K1 ya se usó en la vía 1 (línea 7): cada contacto físico aparece una sola vez; usa otro contacto libre, p. ej. 23-24']],
    ],
    ['vía vacía', `${D}via:`, [[7, 1, 'La vía está vacía: escribe los contactos y, al final, la carga (p. ej. «via: S1[11-12] K1»)']]],
    ['vía sin carga', `${D}via: S1[11-12] S2[13-14]`, [[7, 16, 'La vía no termina en una carga: después del último contacto escribe la bobina o la lámpara (p. ej. «K1» o «H1»)']]],
    ['algo después de la carga', `${D}via: S1[11-12] K1 S2[13-14]`, [[7, 19, 'Nada puede ir después de la carga -K1: mueve lo que sigue antes de la carga o llévalo a otra vía']]],
    ['carga dentro de un paralelo', `${D}via: ( S1[11-12] | K1 ) H1`, [[7, 20, 'La carga -K1 no puede ir dentro de un paralelo: cada vía tiene una sola carga, al final']]],
    ['contacto de una lámpara', `${D}via: H1[13-14] K1`, [[7, 6, '-H1 es una lámpara: no tiene contactos; va sola al final de la vía, como carga']]],
    ['pulsador sin bornes', `${D}via: S1 K1`, [[7, 6, 'Faltan los bornes de -S1: escribe, p. ej., S1[11-12] (NC) o S1[13-14] (NA)']]],
    ['paréntesis sin «|»', `${D}via: ( S1[11-12] ) K1`, [[7, 6, 'Un paréntesis sin «|» no es un paralelo: escribe «( a | b )» o quita los paréntesis']]],
    ['rama vacía', `${D}via: ( S1[11-12] | ) K1`, [[7, 6, 'Rama vacía en el paralelo: cada rama necesita al menos un contacto o un conductor']]],
    ['paréntesis sin cerrar', `${D}via: ( S1[11-12] | S2[13-14] K1`, [[7, 6, 'Falta cerrar el paréntesis abierto en la columna 6']]],
    ['paréntesis de más', `${D}via: S1[11-12] ) K1`, [[7, 16, 'Sobra un «)»: no hay paréntesis abierto']]],
    ['«|» fuera de paréntesis', `${D}via: S1[11-12] | S2[13-14] K1`, [[7, 16, '«|» solo va dentro de un paréntesis: «( a | b )»']]],
    [
      'carácter extraño',
      `${D}via: S1[11-12] ; K1`,
      [[7, 16, 'Carácter inesperado «;»: en una vía solo van contactos (K1[13-14]), conductores ({3}), paréntesis, «|» y la carga al final']],
    ],
    ['bornes mal escritos', `${D}via: S1[11] K1`, [[7, 6, 'Bornes mal escritos en «S1[11]»: escribe dos bornes separados por un guion, p. ej. S1[13-14]']]],
    ['conductor vacío', `${D}via: S1[11-12] {} K1`, [[7, 16, 'Número de conductor vacío: escribe, p. ej., {3}']]],
    [
      'conductor repetido',
      `${D}via: S1[11-12] {3} K1\nvia: S2[13-14] {3} H1`,
      [[8, 16, 'El conductor {3} ya aparece en la vía 1 (línea 7): para arrancar una vía en ese punto, empieza la vía con {3}']],
    ],
    ['vía que arranca en un conductor inexistente', `${D}via: {5} K1`, [[7, 6, 'La vía empieza en el conductor {5}, pero {5} no aparece en ninguna vía anterior']]],
    [
      'carga repetida',
      `${D}via: S1[11-12] K1\nvia: S2[13-14] K1`,
      [[8, 16, 'La bobina de -K1 ya es la carga de la vía 1 (línea 7): cada carga se dibuja una sola vez; usa un contacto de -K1 si lo necesitas en otra vía']],
    ],
    ['bornes de carga equivocados', `${D}via: S1[11-12] K1[X1-X2]`, [[7, 16, 'La bobina de -K1 se conecta por A1-A2, no por X1-X2']]],
    ['motor en una vía', 'M1 = motor\nK1 = contactor\nvia: M1[13-14] K1', [[3, 6, '-M1 es un motor: va en el circuito de potencia («potencia: …»), no en una vía de mando']]],
    ['fusible con bornes', 'F5 = fusible\nK1 = contactor\nvia: F5[13-14] K1', [[3, 6, '-F5 es un fusible: escríbelo sin bornes (F5)']]],
    ['alimentación repetida', `${D}alimentacion: 120 V\nalimentacion: 24 V\nvia: S1[11-12] K1`, [[8, 1, '«alimentacion:» ya se indicó en la línea 7']]],
    ['contactor en la alimentación', `${D}alimentacion: 120 V CA, K1\nvia: S1[11-12] K1`, [[7, 25, 'En «alimentacion:» solo van el fusible y el transformador del mando; -K1 es un contactor']]],
    [
      'plantilla desconocida',
      `${D}via: S1[11-12] K1\npotencia: directa Q1 K1 F2 M1`,
      [[8, 11, 'Plantilla de potencia desconocida: «directa». ¿Quisiste decir «directo»? Usa directo, inversion o estrella-triangulo']],
    ],
    [
      'faltan contactores en la plantilla',
      `${D}via: S1[11-12] K1\npotencia: inversion Q1 K1 F2 M1`,
      [[8, 11, 'La plantilla «inversion» necesita 2 contactores (adelante, atrás) y hay 1: p. ej. «potencia: inversion Q1 K1 K2 F2 M1»']],
    ],
    ['falta el motor', `${D}via: S1[11-12] K1\npotencia: directo Q1 K1 F2`, [[8, 11, 'Falta el motor (p. ej. M1): p. ej. «potencia: directo Q1 K1 F2 M1»']]],
    [
      'falta el térmico',
      `${D}via: S1[11-12] K1\npotencia: directo Q1 K1 M1`,
      [[8, 11, 'Falta el relé térmico (p. ej. F2) o un guardamotor como interruptor: p. ej. «potencia: directo Q1 K1 F2 M1»']],
    ],
    ['contactor de potencia sin bobina', `${D}K2 = contactor\nvia: S1[11-12] K1\npotencia: directo Q1 K2 F2 M1`, [[9, 1, '-K2 está en el circuito de potencia, pero su bobina no aparece en ninguna vía']]],
    ['pulsador en la potencia', `${D}via: S1[11-12] K1\npotencia: directo Q1 K1 S2 F2 M1`, [[8, 25, '-S2 no puede ir en el circuito de potencia: es un pulsador']]],
    ['enclavamiento incompleto', `${D}via: S1[11-12] K1\nenclavamiento: K1`, [[8, 1, '«enclavamiento:» une dos contactores: escribe, p. ej., «enclavamiento: K1 K2»']]],
    ['enclavamiento con un pulsador', `${D}via: S1[11-12] K1\nenclavamiento: K1 S1`, [[8, 19, '-S1 es un pulsador: el enclavamiento mecánico une dos contactores']]],
    ['retardo sin tiempo', `${D}via: S1[11-12] K4\nretardo: K4`, [[8, 1, '«retardo:» lleva el temporizador y el tiempo, p. ej. «retardo: K4 6s»']]],
    ['tiempo no válido', `${D}via: S1[11-12] K4\nretardo: K4 seis s`, [[8, 13, 'Tiempo no válido «seis s»: usa segundos o milisegundos, p. ej. 6s, 1,5 s o 500ms']]],
    [
      'retardo en un contactor',
      `${D}via: S1[11-12] K1\nretardo: K1 5s`,
      [[8, 10, '-K1 es un contactor: «retardo:» solo se usa con temporizador-on, temporizador-off o rele-supervision']],
    ],
    ['retardo fuera de rango', `${D}via: S1[11-12] K4\nretardo: K4 50ms`, [[8, 13, 'El retardo debe estar entre 0,1 s y 3600 s']]],
    ['sin vías', 'K1 = contactor', [[1, 1, 'El esquema no tiene ninguna vía: añade al menos una línea «via: …» (p. ej. «via: S1[11-12] K1»)']]],
  ];
  for (const [nombre, src, esperado] of casos) {
    it(nombre, () => {
      expect(errores(src)).toEqual(esperado);
      expect(parseEsquema(src).programa).toBeUndefined();
    });
  }

  it('reúne varios errores ordenados por línea y columna, sin repetir los de una declaración fallida', () => {
    const r = parseEsquema('K1 = contactora\nS1 = pulsador\nvia: S1[11-12] K9[13-14] K1\nvia: S1 K1');
    expect(r.errores.map((e) => [e.linea, e.columna])).toEqual([
      [1, 6],
      [3, 16],
      [4, 6],
    ]);
  });
});

describe('parseEsquema: avisos', () => {
  it('lámpara sin color; falla que no es ámbar', () => {
    expect(avisos('H1 = lampara\nvia: H1')).toEqual([[1, 1, 'La lámpara -H1 no tiene color: añade verde, ámbar, rojo, blanco o azul']]);
    expect(avisos('H2 = lampara verde "Falla"\nvia: H2')).toEqual([[1, 1, '-H2 señaliza una falla: según IEC 60204-1 la lámpara de falla es ámbar']]);
  });
  it('dispositivo sin usar; bobina ausente; temporizador sin retardo', () => {
    expect(avisos('K1 = contactor\nS9 = pulsador\nvia: K1')).toEqual([[2, 1, '-S9 está declarado pero no se usa']]);
    expect(avisos('K1 = contactor\nK3 = contactor\nvia: K3[13-14] K1')).toEqual([[2, 1, '-K3 tiene contactos en el esquema, pero su bobina no está en ninguna vía']]);
    expect(avisos('K4 = temporizador-on\nvia: K4')).toEqual([[1, 1, 'El temporizador -K4 no tiene «retardo:»; se usarán 5 s (p. ej. «retardo: K4 6s»)']]);
  });
  it('conmutado con el borne común en dos puntos distintos', () => {
    const src = 'K4 = temporizador-on\nK1 = contactor\nK2 = contactor\nS1 = pulsador\nretardo: K4 3s\nvia: S1[11-12] {1} K4\nvia: {1} K4[15-16] K1\nvia: K4[15-18] K2';
    expect(avisos(src)).toEqual([[8, 6, 'Los contactos 15-16 y 15-18 de -K4 comparten el borne común 15, pero arrancan en puntos distintos (vías 2 y 3)']]);
    expect(avisos(src.replace('via: K4[15-18]', 'via: {1} K4[15-18]'))).toEqual([]);
  });
});

describe('bornes por tipo de dispositivo', () => {
  const ok = (k: Parameters<typeof analizarBornes>[0], a: string, b: string) => analizarBornes(k, 'X1', a, b);
  it('NA/NC por la última cifra y temporizados solo en temporizadores', () => {
    expect(ok('contactor', '13', '14')).toEqual({ nc: false });
    expect(ok('contactor', '21', '22')).toEqual({ nc: true });
    expect(ok('rele-termico', '95', '96')).toEqual({ nc: true });
    expect(ok('rele-termico', '97', '98')).toEqual({ nc: false });
    expect(ok('pulsador', '11', '12')).toEqual({ nc: true });
    expect(ok('rele-supervision', '11', '14')).toEqual({ nc: false });
    expect(ok('temporizador-on', '15', '16')).toEqual({ nc: true, timed: 'on' });
    expect(ok('temporizador-off', '15', '18')).toEqual({ nc: false, timed: 'off' });
    expect(ok('temporizador-on', '67', '68')).toEqual({ nc: false, timed: 'on' });
    expect(ok('temporizador-on', '13', '14')).toEqual({ nc: false });
    expect(ok('guardamotor', '97', '98')).toEqual({ nc: false });
  });
  it('rechaza combinaciones imposibles', () => {
    for (const [k, a, b] of [
      ['contactor', '11', '14'],
      ['pulsador', '95', '96'],
      ['rele-termico', '55', '56'],
      ['rele-supervision', '13', '14'],
      ['contactor', '13', '24'],
      ['lampara', '13', '14'],
    ] as const) {
      expect('error' in ok(k, a, b), `${k} ${a}-${b}`).toBe(true);
    }
  });
});

describe('parsearDuracion', () => {
  it('segundos, coma decimal, milisegundos y minutos', () => {
    expect(parsearDuracion('6s')).toBe(6000);
    expect(parsearDuracion('6 s')).toBe(6000);
    expect(parsearDuracion('1,5 s')).toBe(1500);
    expect(parsearDuracion('500ms')).toBe(500);
    expect(parsearDuracion('2 min')).toBe(120000);
    expect(parsearDuracion('seis')).toBeNull();
  });
});

describe('parseEsquema: correcciones de la revisión', () => {
  it('un borne pertenece a un solo contacto (salvo el común de un conmutado)', () => {
    const rele = 'K6 = rele\nK1 = contactor\nK2 = contactor\nvia: K6[13-14] K1\nvia: K6[11-14] K2\nvia: K1[13-14] K6';
    expect(errores(rele)).toEqual([[5, 6, 'El borne 14 de -K6 ya es del contacto 13-14 (vía 1): un borne pertenece a un solo contacto']]);
    const temp = 'K4 = temporizador-on\nK1 = contactor\nK2 = contactor\nS1 = pulsador\nretardo: K4 3s\nvia: S1[13-14] K4\nvia: K4[15-18] K1\nvia: K4[17-18] K2';
    expect(errores(temp)).toEqual([[8, 6, 'El borne 18 de -K4 ya es del contacto 15-18 (vía 2): un borne pertenece a un solo contacto']]);
    // Conmutados: el borne común (x1, x5) sí se comparte.
    expect(errores(rele.replace('K6[13-14]', 'K6[11-12]'))).toEqual([]);
    expect(errores(temp.replace('K4[17-18]', 'K4[15-16]'))).toEqual([]);
  });

  it('carga con los bornes invertidos: un solo mensaje, el de los bornes', () => {
    expect(errores(`${D}via: S1[11-12] K1[A2-A1]`)).toEqual([[7, 16, 'La bobina de -K1 se conecta por A1-A2, no por A2-A1']]);
    expect(errores(`${D}via: S1[11-12] H1[X2-X1]`)).toEqual([[7, 16, 'La lámpara de -H1 se conecta por X1-X2, no por X2-X1']]);
  });

  it('una vía con error de sintaxis no provoca errores ni avisos en cascada', () => {
    const src = 'F2 = rele-termico\nS1 = pulsador\nK1 = contactor\nvia: F2[95-96] S1[11-12 K1\npotencia: directo Q1 K1 F2 M1';
    expect(errores(src)).toEqual([[4, 16, 'Falta cerrar «]» en los bornes de -S1 (p. ej. S1[11-12])']]);
    expect(avisos(src)).toEqual([]);
    // Otro corchete antes del cierre: también falta cerrar el primero.
    expect(errores('S1 = pulsador\nK1 = contactor\nvia: S1[11-12 K1[A1-A2]')).toEqual([[3, 6, 'Falta cerrar «]» en los bornes de -S1 (p. ej. S1[11-12])']]);
    // Los conductores de la vía errónea siguen existiendo para las vías siguientes.
    const hilo = 'S1 = pulsador\nS2 = pulsador\nK1 = contactor\nK2 = contactor\nvia: S1[11-12] {1} ( S2[13-14] K1\nvia: {1} K1[13-14] K2\nenclavamiento: K1 K2';
    expect(errores(hilo)).toEqual([[5, 20, 'Falta cerrar el paréntesis abierto en la columna 20']]);
    expect(avisos(hilo)).toEqual([]);
  });

  it('avisa si el NC de un relé de supervisión va en serie con una bobina', () => {
    const src = 'F4 = rele-supervision\nS1 = pulsador\nK1 = contactor\nH3 = lampara ambar "Falla de red"\nvia: F4[11-12] S1[13-14] K1\nvia: F4[21-22] H3';
    expect(avisos(src)).toEqual([
      [
        5,
        6,
        'El contacto 11-12 de -F4 se cierra con falla de red (el relé de supervisión está energizado con la red sana): para que -K1 funcione solo con la red sana usa F4[11-14] en serie con el mando',
      ],
    ]);
    expect(avisos(src.replace('F4[11-12] S1', 'F4[11-14] S1'))).toEqual([]);
  });
});
