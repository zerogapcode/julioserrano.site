/**
 * Dibujos de SIM-08 «ladder-plc» (en el build; el navegador solo alterna clases):
 *
 *   svgLadder(op)    → programa en lenguaje ladder (IEC 61131-3): barras de alimentación, contactos | | y |/|,
 *                      bobinas ( ), direcciones con su valor y comentarios de cada renglón.
 *   svgCableado(op)  → cableado de entradas y salidas del PLC -A1 con símbolos IEC 60617 (src/lib/iec).
 *
 * Atributos que usa el cliente (plc-element.ts):
 *   ladder:   [data-n="r1-0"] tramos por nodo · [data-ct="r1-0"] contactos · [data-val="r1-0"] valor leído
 *             [data-coil="r1"] bobinas · [data-cursor="1"] marco del renglón en curso · [data-riel] barra izquierda
 *             [data-instr-nc] barra oblicua del contacto configurable (%IX0.0)
 *   cableado: [data-n="Lmas|L1|L1f|e0-a|e0-b|s0|s0-b…"] tramos · [data-el="S1:11-12"…] contactos (iec.css)
 *             [data-load="K1|H1|H2"] cargas · [data-led="%IX0.0|…|run"] LED · [data-rotura="%IX0.0"] marca de cable roto
 *             [data-cableado="nc|na"] las dos formas de cablear -S1
 *
 * Colores: solo clases iec-* (iec.css) y plc-* (plc.css); nunca valores literales.
 */
import { s } from 'hastscript';
import type { Element, ElementContent } from 'hast';
import type { Properties } from 'hastscript';
import { aHtml, circulo, grupo, linea, rect, ruta, svgAjustado, texto } from '../../iec/svg.ts';
import { getSymbol } from '../../iec/symbols/index.ts';
import { crearPlc, type EstadoPlc } from './motor.ts';

/* ------------------------------------------------------------------ comunes */

export interface OpcionesDibujo {
  /** Prefijo único en la página para los ids de <title>/<desc>. */
  id: string;
  /** Estado con que se dibuja (por defecto, el reposo). */
  estado?: EstadoPlc;
}

export interface Dibujo {
  svg: string;
  titulo: string;
  /** Descripción accesible, una frase por línea. */
  lineas: string[];
  ancho: number;
}

function conClases(el: Element, clases: string[]): Element {
  const prev = el.properties['className'];
  const lista = Array.isArray(prev) ? prev.map(String) : [];
  el.properties['className'] = [...lista, ...clases];
  return el;
}

function svgFinal(hijos: Element[], op: { id: string; titulo: string; descripcion: string; clase: string }): Dibujo {
  const el = svgAjustado(hijos, { titulo: op.titulo, id: `${op.id}-t`, descripcion: op.descripcion, clase: op.clase, margen: 8 });
  const vb = String(el.properties['viewBox'] ?? '0 0 600 400').split(/\s+/).map(Number);
  const ancho = Math.round(vb[2] ?? 600);
  el.properties['style'] = `--esq-ancho:${ancho}px`;
  return { svg: aHtml(el), titulo: op.titulo, lineas: op.descripcion.split(/(?<=\.)\s+/), ancho };
}

const tx = (x: number, y: number, t: string, clase: string, ancla: 'start' | 'middle' | 'end' = 'start', extra?: Properties) =>
  texto(x, y, t, clase, clase.includes('iec-tag') ? 12 : 11, ancla, extra);

/* ------------------------------------------------------------------ ladder */

/** Coordenadas del programa ladder. */
const LD = {
  rielIzq: 30,
  rielDer: 560,
  c: [100, 205, 330] as const, // contactos en serie del renglón 1 (el 3.º comparte x con el de la rama)
  jl: 270,
  jr: 390,
  bobina: 480,
  y1: 66,
  y1b: 140,
  y2: 244,
  y3: 344,
  arriba: 34,
  abajo: 384,
} as const;

/** Contacto IEC 61131-3 en (x, y): `| |` o `|/|`. `configurable`: dibuja la barra oblicua aparte (data-instr-nc). */
function contactoLd(
  id: string,
  x: number,
  y: number,
  dir: string,
  comentario: string,
  tipo: 'na' | 'nc' | 'configurable',
  valor: boolean,
  conduce: boolean,
): Element {
  const hijos: (ElementContent | null)[] = [
    linea(x - 8, y - 13, x - 8, y + 13, 'iec-w plc-barra'),
    linea(x + 8, y - 13, x + 8, y + 13, 'iec-w plc-barra'),
    tipo === 'na' ? null : linea(x - 6, y + 11, x + 6, y - 11, 'iec-w plc-barra', tipo === 'configurable' ? { dataInstrNc: '' } : undefined),
    s('text', { className: ['iec-tag', 'plc-dir'], x, y: y - 20, fontSize: 12, fill: 'currentColor', stroke: 'none', textAnchor: 'middle' }, [
      dir,
      s('tspan', { className: ['plc-val'], dataVal: id }, ` = ${valor ? '1' : '0'}`),
    ]),
    tx(x, y + 30, comentario, 'iec-rotulo', 'middle'),
  ];
  return grupo({ className: ['plc-ct', ...(conduce ? ['plc-true'] : []), ...(valor ? ['plc-val-1'] : [])], dataCt: id }, hijos);
}

/** Bobina `( )` en (x, y). */
function bobinaLd(id: string, x: number, y: number, dir: string, comentario: string, on: boolean): Element {
  return grupo({ className: ['plc-bobina', ...(on ? ['is-on'] : [])], dataCoil: id }, [
    s('ellipse', { className: ['iec-coil'], cx: x, cy: y, rx: 10, ry: 12 }),
    ruta(`M${x - 5} ${y - 13}A15 15 0 0 0 ${x - 5} ${y + 13}`, 'iec-w plc-barra'),
    ruta(`M${x + 5} ${y - 13}A15 15 0 0 1 ${x + 5} ${y + 13}`, 'iec-w plc-barra'),
    tx(x, y - 20, dir, 'iec-tag plc-dir', 'middle'),
    tx(x, y + 30, comentario, 'iec-rotulo', 'middle'),
  ]);
}

function tramo(x1: number, y1: number, x2: number, y2: number, n: string, vivo: boolean): Element {
  return linea(x1, y1, x2, y2, ['iec-w', 'plc-tramo', ...(vivo ? ['is-current'] : [])], { dataN: n });
}

function cursor(n: number, y0: number, y1: number): Element {
  return rect(6, y0, LD.rielDer + 14, y1 - y0, 'plc-cursor', { dataCursor: String(n), rx: 0 });
}

/** Programa ladder del PLC (estado de reposo por defecto). */
export function svgLadder(op: OpcionesDibujo): Dibujo {
  const st = op.estado ?? crearPlc();
  const r1 = st.renglones[0];
  const r2 = st.renglones[1];
  const r3 = st.renglones[2];
  const n1 = (i: number) => (r1?.nodos[i] ?? false) && st.run && st.red;
  const n2 = (i: number) => (r2?.nodos[i] ?? false) && st.run && st.red;
  const n3 = (i: number) => (r3?.nodos[i] ?? false) && st.run && st.red;
  const v = (r: typeof r1, i: number) => r?.leidos[i] ?? false;
  const c = (r: typeof r1, i: number) => r?.conducen[i] ?? false;
  const { rielIzq: L, rielDer: R, y1, y1b, y2, y3 } = LD;
  const [xa, xb, xc] = LD.c;
  const hijos: Element[] = [
    cursor(1, 6, 186),
    cursor(2, 190, 286),
    cursor(3, 290, 386),
    // Barras de alimentación (izquierda: con «tensión» lógica mientras el PLC está en RUN).
    linea(L, LD.arriba, L, LD.abajo, ['iec-w', 'plc-riel', ...(st.run && st.red ? ['is-current'] : [])], { dataRiel: '' }),
    linea(R, LD.arriba, R, LD.abajo, 'iec-w plc-riel'),
    // Números y comentarios de los renglones.
    tx(14, y1 + 4, '1', 'iec-tag plc-num', 'middle'),
    tx(14, y2 + 4, '2', 'iec-tag plc-num', 'middle'),
    tx(14, y3 + 4, '3', 'iec-tag plc-num', 'middle'),
    tx(L + 8, 22, 'Marcha con retención de -K1', 'iec-rotulo plc-coment'),
    tx(L + 8, 202, 'Lámpara de marcha -H1', 'iec-rotulo plc-coment'),
    tx(L + 8, 302, 'Lámpara de falla -H2 (térmico disparado)', 'iec-rotulo plc-coment'),
    // Renglón 1: %IX0.2 · %IX0.0 · (%IX0.1 ∥ %QX0.0) → (%QX0.0)
    tramo(L, y1, xa - 8, y1, 'r1-0', n1(0)),
    tramo(xa + 8, y1, xb - 8, y1, 'r1-1', n1(1)),
    tramo(xb + 8, y1, LD.jl, y1, 'r1-2', n1(2)),
    tramo(LD.jl, y1, LD.jl, y1b, 'r1-2', n1(2)),
    tramo(LD.jl, y1, xc - 8, y1, 'r1-2', n1(2)),
    tramo(LD.jl, y1b, xc - 8, y1b, 'r1-2', n1(2)),
    tramo(xc + 8, y1, LD.jr, y1, 'r1-3', n1(3)),
    tramo(xc + 8, y1b, LD.jr, y1b, 'r1-3', n1(3)),
    tramo(LD.jr, y1b, LD.jr, y1, 'r1-3', n1(3)),
    tramo(LD.jr, y1, LD.bobina - 10, y1, 'r1-3', n1(3)),
    linea(LD.bobina + 10, y1, R, y1, 'iec-w plc-tramo'),
    circulo(LD.jl, y1, 3.5, ['iec-dot', 'plc-union', ...(n1(2) ? ['is-current'] : [])], { dataN: 'r1-2', fill: 'currentColor', stroke: 'none' }),
    circulo(LD.jr, y1, 3.5, ['iec-dot', 'plc-union', ...(n1(3) ? ['is-current'] : [])], { dataN: 'r1-3', fill: 'currentColor', stroke: 'none' }),
    contactoLd('r1-0', xa, y1, '%IX0.2', '-F2 95-96', 'na', v(r1, 0), c(r1, 0)),
    contactoLd('r1-1', xb, y1, '%IX0.0', '-S1 Paro', 'configurable', v(r1, 1), c(r1, 1)),
    contactoLd('r1-2', xc, y1, '%IX0.1', '-S2 Marcha', 'na', v(r1, 2), c(r1, 2)),
    contactoLd('r1-3', xc, y1b, '%QX0.0', '-K1 retención', 'na', v(r1, 3), c(r1, 3)),
    bobinaLd('r1', LD.bobina, y1, '%QX0.0', '-K1', r1?.bobina ?? false),
    // Renglón 2: %QX0.0 → (%QX0.1)
    tramo(L, y2, xa - 8, y2, 'r2-0', n2(0)),
    tramo(xa + 8, y2, LD.bobina - 10, y2, 'r2-1', n2(1)),
    linea(LD.bobina + 10, y2, R, y2, 'iec-w plc-tramo'),
    contactoLd('r2-0', xa, y2, '%QX0.0', '-K1', 'na', v(r2, 0), c(r2, 0)),
    bobinaLd('r2', LD.bobina, y2, '%QX0.1', '-H1 Marcha', r2?.bobina ?? false),
    // Renglón 3: %IX0.2 |/| → (%QX0.2)
    tramo(L, y3, xa - 8, y3, 'r3-0', n3(0)),
    tramo(xa + 8, y3, LD.bobina - 10, y3, 'r3-1', n3(1)),
    linea(LD.bobina + 10, y3, R, y3, 'iec-w plc-tramo'),
    contactoLd('r3-0', xa, y3, '%IX0.2', '-F2 disparado', 'nc', v(r3, 0), c(r3, 0)),
    bobinaLd('r3', LD.bobina, y3, '%QX0.2', '-H2 Falla', r3?.bobina ?? false),
  ];
  const descripcion = [
    'Programa ladder (IEC 61131-3) con tres renglones entre la barra de alimentación izquierda y la derecha.',
    'Renglón 1: contacto NA de %IX0.2 (-F2 95-96), contacto NA de %IX0.0 (-S1 Paro) y, en paralelo, contacto NA de %IX0.1 (-S2 Marcha) o contacto NA de %QX0.0 (retención); bobina %QX0.0 (-K1).',
    'Renglón 2: contacto NA de %QX0.0; bobina %QX0.1 (-H1, lámpara de marcha).',
    'Renglón 3: contacto NC de %IX0.2; bobina %QX0.2 (-H2, lámpara de falla): se enciende cuando -F2 dispara.',
  ].join(' ');
  return svgFinal(hijos, { id: `${op.id}-ld`, titulo: 'Programa ladder del PLC', descripcion, clase: 'plc-ld' });
}

/* ------------------------------------------------------------------ cableado de E/S */

const XS = [210, 360, 510] as const;
const IO = { rail: 40, cTop: 60, cBot: 110, rotura: 150, cajaTop: 190, bus: 290, rTop: 290, rBot: 340, cajaBot: 390, cargaTop: 410, cargaBot: 460, n: 480, izq: 100, der: 650 } as const;

function sym(id: string, x: number, y: number, o: Record<string, unknown>): Element {
  return getSymbol(id).render({ x: x - 45, y, ...(o as object) });
}

function marcaRotura(dir: string, x: number, y: number): Element {
  return grupo({ className: ['plc-rotura'], dataRotura: dir }, [
    linea(x - 7, y + 2, x + 3, y - 8, 'plc-rotura-trazo'),
    linea(x - 3, y + 8, x + 7, y - 2, 'plc-rotura-trazo'),
    tx(x + 10, y + 4, 'roto', 'iec-rotulo plc-rotura-txt'),
  ]);
}

function led(x: number, y: number, id: string, on: boolean): Element {
  return circulo(x, y, 6, ['plc-led', ...(on ? ['is-on'] : [])], { dataLed: id });
}

/** Cableado de entradas (24 V CC) y salidas a relé (120 V CA) del PLC -A1. */
export function svgCableado(op: OpcionesDibujo): Dibujo {
  const st = op.estado ?? crearPlc();
  const red = st.red;
  const [x0, x1, x2] = XS;
  const vivo = (on: boolean) => (on ? ['is-live'] : []);
  const cab = (x1_: number, y1_: number, x2_: number, y2_: number, n: string, on: boolean) =>
    linea(x1_, y1_, x2_, y2_, ['iec-w', ...vivo(on)], { dataN: n });
  const entradasCerradas = [!st.pulsados.has('S1'), st.pulsados.has('S2'), !st.f2.disparado];
  const hijos: Element[] = [];

  // Alimentaciones.
  hijos.push(
    tx(44, 20, 'L1', 'iec-tag'),
    tx(66, 20, '120 V CA', 'iec-rotulo'),
    cab(50, 28, 50, 130, 'L1', red),
    conClases(sym('fusible', 50, 130, { tag: 'F3', terms: ['1', '2'] }), red ? ['is-live-a', 'is-live-b'] : []),
    cab(50, 180, 50, IO.bus, 'L1f', red),
    cab(50, IO.bus, IO.izq, IO.bus, 'L1f', red),
    tx(144, IO.rail + 4, 'L+ 24 V CC', 'iec-tag', 'end'),
    cab(150, IO.rail, x2, IO.rail, 'Lmas', red),
  );

  // Entradas: L+ → contacto → (cable) → borne %IXn.
  const entradas: { x: number; dir: string; sims: Element[] }[] = [
    {
      x: x0,
      dir: '%IX0.0',
      sims: [
        grupo({ dataCableado: 'nc' }, [sym('contacto-nc', x0, IO.cTop, { tag: 'S1', terms: ['11', '12'], actuador: 'pulsar', rotulo: 'Paro', elId: 'S1:11-12' })]),
        grupo({ dataCableado: 'na' }, [sym('contacto-na', x0, IO.cTop, { tag: 'S1', terms: ['13', '14'], actuador: 'pulsar', rotulo: 'Paro', elId: 'S1:13-14' })]),
      ],
    },
    { x: x1, dir: '%IX0.1', sims: [sym('contacto-na', x1, IO.cTop, { tag: 'S2', terms: ['13', '14'], actuador: 'pulsar', rotulo: 'Marcha', elId: 'S2:13-14' })] },
    { x: x2, dir: '%IX0.2', sims: [sym('contacto-nc', x2, IO.cTop, { tag: 'F2', terms: ['95', '96'], actuador: 'termico', elId: 'F2:95-96' })] },
  ];
  entradas.forEach((e, i) => {
    const cerrado = red && (entradasCerradas[i] ?? false);
    hijos.push(
      cab(e.x, IO.rail, e.x, IO.cTop, 'Lmas', red),
      circulo(e.x, IO.rail, 3.5, ['iec-dot', ...vivo(red)], { dataN: 'Lmas', fill: 'currentColor', stroke: 'none' }),
      ...e.sims,
      cab(e.x, IO.cBot, e.x, IO.rotura, `e${i}-a`, cerrado),
      cab(e.x, IO.rotura, e.x, IO.cajaTop, `e${i}-b`, cerrado),
      marcaRotura(e.dir, e.x, IO.rotura),
      circulo(e.x, IO.cajaTop, 4, 'iec-w plc-borne'),
      led(e.x - 16, 214, e.dir, cerrado),
      tx(e.x + 10, 218, e.dir, 'iec-tag'),
    );
  });

  // Caja del PLC.
  hijos.push(
    rect(IO.izq, IO.cajaTop, IO.der - IO.izq, IO.cajaBot - IO.cajaTop, 'iec-ink plc-caja'),
    tx(IO.izq + 12, 212, '-A1', 'iec-tag'),
    tx(IO.izq + 12, 226, 'PLC', 'iec-rotulo'),
    led(IO.izq + 18, 250, 'run', st.run && red),
    tx(IO.izq + 30, 254, 'RUN', 'iec-rotulo'),
    tx(IO.izq + 12, 270, 'CPU 24 V CC', 'iec-rotulo'),
    // Común de entradas 1M → M (0 V).
    linea(610, IO.cajaTop, 610, 150, 'iec-w'),
    circulo(610, IO.cajaTop, 4, 'iec-w plc-borne'),
    tx(610, 142, 'M (0 V)', 'iec-rotulo', 'middle'),
    tx(610, 212, '1M', 'iec-term', 'middle'),
    // Común de salidas 1L (120 V CA de L1 por -F3) y bus interno.
    circulo(IO.izq, IO.bus, 4, ['iec-w', 'plc-borne', ...vivo(red)], { dataN: 'L1f' }),
    tx(IO.izq + 8, IO.bus - 6, '1L', 'iec-term'),
    cab(IO.izq, IO.bus, x2, IO.bus, 'L1f', red),
  );

  // Salidas: relé interno → borne %QXn → (cable) → carga → N.
  const cargas = [
    sym('bobina', x0, IO.cargaTop, { tag: 'K1' }),
    sym('lampara', x1, IO.cargaTop, { tag: 'H1', rotulo: 'verde Marcha' }),
    sym('lampara', x2, IO.cargaTop, { tag: 'H2', rotulo: 'ambar Falla' }),
  ];
  (['%QX0.0', '%QX0.1', '%QX0.2'] as const).forEach((dir, i) => {
    const x = XS[i] ?? x0;
    const cerrado = (st.rele[i] ?? false) || (st.soldado[i] ?? false);
    const v = red && cerrado;
    hijos.push(
      circulo(x, IO.bus, 3.5, ['iec-dot', ...vivo(red)], { dataN: 'L1f', fill: 'currentColor', stroke: 'none' }),
      grupo({ className: ['plc-rele'], dataRele: dir }, [sym('contacto-na', x, IO.rTop, { elId: `A1:${dir}` })]),
      cab(x, IO.rBot, x, IO.cajaBot, `s${i}`, v),
      led(x - 16, 364, dir, red && st.run && (st.rele[i] ?? false)),
      tx(x + 10, 368, dir, 'iec-tag'),
      circulo(x, IO.cajaBot, 4, 'iec-w plc-borne'),
      cab(x, IO.cajaBot, x, 400, `s${i}`, v),
      cab(x, 400, x, IO.cargaTop, `s${i}-b`, v),
      marcaRotura(dir, x, 400),
      cargas[i] ?? cargas[0]!,
      linea(x, IO.cargaBot, x, IO.n, 'iec-w'),
      circulo(x, IO.n, 3.5, 'iec-dot', { fill: 'currentColor', stroke: 'none' }),
    );
  });
  hijos.push(linea(150, IO.n, x2, IO.n, 'iec-w'), tx(140, IO.n + 4, 'N', 'iec-tag', 'end'));

  const descripcion = [
    'Cableado de entradas y salidas del PLC -A1.',
    'Entradas a 24 V CC desde L+: el contacto NC 11-12 del pulsador -S1 «Paro» llega a la entrada %IX0.0 (o su NA 13-14, si se cablea mal); el NA 13-14 de -S2 «Marcha» a %IX0.1; el NC 95-96 del relé térmico -F2 a %IX0.2. El común de entradas 1M va a M (0 V).',
    'Salidas a relé: el común 1L recibe 120 V CA de L1 a través del fusible -F3; la salida %QX0.0 alimenta la bobina A1-A2 de -K1; %QX0.1 la lámpara verde -H1 «Marcha» y %QX0.2 la lámpara ámbar -H2 «Falla»; las tres vuelven a N.',
  ].join(' ');
  return svgFinal(hijos, { id: `${op.id}-io`, titulo: 'Cableado de entradas y salidas del PLC -A1', descripcion, clase: 'plc-io' });
}
