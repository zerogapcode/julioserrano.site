/**
 * Esquemas del simulador del variador (SIM-09), generados en el build con la biblioteca IEC 60617
 * (src/lib/iec): potencia (-Q1 → -T1 rectificador / bus de CC / inversor → -K2 → -M1) y bornes de mando
 * (-S1, -S2, -S3, -R1 → DI1, DI2, DI3, AI1; RO1/RO2 → -H2, -H1).
 *
 * Los estados los pone el custom element con clases de iec.css sobre:
 *   [data-vf="…"]  tramos propios (red-L1…, entrada-L1…, dc, salida-U…, motor-U…, di1…, ai1, ro…)
 *   [data-el]      polos de -Q1 y -K2, contactos -S1/-S2/-S3 y RO1/RO2 (.is-actuated)
 *   [data-load]    lámparas -H1/-H2 (.is-on) y motor -M1
 *   [data-vf-txt]  textos con valores (tensión del bus, tensiones de entrada)
 */
import { s } from 'hastscript';
import type { Element } from 'hast';
import { getSymbol } from '../../../../lib/iec/symbols/index.ts';
import {
  aHtml, borneTxt, circulo, designacion, grupo, linea, polilinea, rect, rotuloTxt, ruta, simboloTxt, svgAjustado, texto,
} from '../../../../lib/iec/svg.ts';

const FASES = ['L1', 'L2', 'L3'] as const;
const SALIDAS = ['U', 'V', 'W'] as const;

/** Tramo propio con data-vf (estado) y clase iec-w. */
function tramo(id: string, puntos: ReadonlyArray<readonly [number, number]>): Element {
  return polilinea(puntos, 'iec-w', { dataVf: id });
}

function borne(x: number, y: number): Element {
  return circulo(x, y, 3.5, 'iec-ink', { fill: 'none' });
}

function sim(id: string, x: number, y: number, o: Record<string, unknown> = {}): Element {
  return getSymbol(id).render({ x, y, ...o });
}

/** Bloque convertidor IEC 60617 (cuadrado con diagonal y los signos de corriente en las esquinas). */
function convertidor(x: number, y: number, w: number, h: number, arriba: string, abajo: string, nombre: string, id: string, rotulo: 'arriba' | 'abajo'): Element {
  return grupo({ dataVf: id, className: ['vf-bloque'] }, [
    rect(x, y, w, h, 'iec-ink vf-caja'),
    linea(x, y + h, x + w, y, 'iec-ink'),
    simboloTxt(x + 18, y + 22, arriba, 16),
    simboloTxt(x + w - 18, y + h - 10, abajo, 16),
    rotuloTxt(x + w / 2, rotulo === 'abajo' ? y + h + 14 : y - 6, nombre, 'middle'),
  ]);
}

/** Esquema de potencia. */
export function svgPotencia(idTitulo: string): string {
  const X = [100, 130, 160] as const;
  const XO = [355, 385, 415] as const;
  const hijos: Element[] = [];

  // Red y -Q1.
  FASES.forEach((f, k) => {
    hijos.push(texto(X[k]!, 12, f, 'iec-tag', 12, 'middle'), tramo(`red-${f}`, [[X[k]!, 18], [X[k]!, 40]]));
  });
  hijos.push(sim('guardamotor-3p', 35, 40, { tag: 'Q1' }));
  // Tensiones entre fases a la entrada de -T1.
  hijos.push(
    rotuloTxt(200, 84, 'Entrada de -T1:'),
    texto(200, 98, 'L1-L2 480 V · L2-L3 480 V · L3-L1 480 V', 'iec-rotulo', 11, 'start', { dataVfTxt: 'vll' }),
  );
  FASES.forEach((f, k) => hijos.push(tramo(`entrada-${f}`, [[X[k]!, 90], [X[k]!, 126]]), borne(X[k]!, 129.5), borneTxt(X[k]! - 6, 133, f)));

  // -T1: rectificador → bus de CC → inversor.
  hijos.push(rect(68, 108, 380, 146, 'iec-ink vf-t1', { strokeDasharray: '6 4', strokeWidth: 1.5 }));
  FASES.forEach((_, k) => hijos.push(tramo('rect-entrada', [[X[k]!, 133], [X[k]!, 145]])));
  hijos.push(convertidor(85, 145, 90, 70, '~', '=', 'Rectificador', 'rectificador', 'abajo'));
  // Rieles del bus de CC (DC+ arriba, DC− abajo) y capacitor.
  hijos.push(tramo('dc', [[175, 155], [340, 155]]), tramo('dc', [[175, 205], [340, 205]]));
  hijos.push(texto(180, 150, '+', 'iec-term', 12), texto(180, 218, '−', 'iec-term', 12));
  hijos.push(grupo({ dataVf: 'dc' }, [sim('capacitor', 155, 155)]));
  hijos.push(
    texto(216, 176, 'Bus de CC', 'iec-rotulo', 11),
    texto(216, 193, '679 V', 'iec-tag vf-bus-txt', 14, 'start', { dataVfTxt: 'bus' }),
  );
  // Flujo de energía en el bus.
  hijos.push(
    grupo({ className: ['vf-flujo'], dataVfFlujo: 'motor' }, [ruta('M190 136h34m-8 -5l8 5l-8 5', 'iec-ink'), texto(230, 140, 'al motor', 'iec-rotulo', 11)]),
    grupo({ className: ['vf-flujo'], dataVfFlujo: 'regen' }, [ruta('M224 136h-34m8 -5l-8 5l8 5', 'iec-ink'), texto(230, 140, 'regenera', 'iec-rotulo', 11)]),
  );
  // Chopper y resistencia de frenado -R2 (se muestra solo si está instalada).
  hijos.push(grupo({ dataVf: 'frenado', className: ['vf-frenado'] }, [sim('resistencia', 252, 155, { tag: 'R2', elId: 'R2' })]));
  hijos.push(convertidor(340, 145, 90, 70, '=', '~', 'Inversor (IGBT)', 'inversor', 'arriba'));
  // Salida U-V-W.
  SALIDAS.forEach((u, k) => hijos.push(tramo('salida', [[XO[k]!, 215], [XO[k]!, 236]]), borne(XO[k]!, 239.5), borneTxt(XO[k]! - 6, 243, u)));
  hijos.push(designacion(70, 272, 'T1'), rotuloTxt(70, 285, 'Variador de frecuencia 7,5 kW, 480 V'), rotuloTxt(70, 298, '⚠ Bus de CC: espera 5 min'));

  // -K2, cable apantallado y -M1.
  SALIDAS.forEach((_, k) => hijos.push(tramo('salida', [[XO[k]!, 243], [XO[k]!, 270]])));
  hijos.push(sim('contactor-3p', 330, 270, { tag: 'K2' }));
  SALIDAS.forEach((_, k) => hijos.push(tramo('motor', [[XO[k]!, 320], [XO[k]!, 360]])));
  hijos.push(
    s('ellipse', { cx: 385, cy: 340, rx: 46, ry: 7, className: ['iec-ink'], fill: 'none', stroke: 'currentColor', strokeDasharray: '4 3', strokeWidth: 1.5 }),
    rotuloTxt(436, 344, 'apantallado'),
  );
  hijos.push(sim('motor-3f', 335, 360, { tag: 'M1', rotulo: '7,5 kW · 12,5 A' }));

  return aHtml(
    svgAjustado(hijos, {
      titulo: 'Circuito de potencia: -Q1, variador -T1 (rectificador, bus de CC, inversor), contactor de salida -K2 y motor -M1',
      id: idTitulo,
      clase: 'vf-svg vf-potencia',
    }),
  );
}

/** Esquema de los bornes de mando y de las salidas de relé. */
export function svgMando(idTitulo: string): string {
  const hijos: Element[] = [];
  const YB = 140; // bornes de -T1
  // +24 V del propio variador.
  hijos.push(texto(30, 16, '+24 V', 'iec-tag', 12), tramo('mando-24v', [[30, 24], [260, 24]]));
  const entradas = [
    { x: 60, dev: 'S1', act: 'girar', rot: 'Adelante', di: 'DI1' },
    { x: 160, dev: 'S2', act: 'girar', rot: 'Atrás', di: 'DI2' },
    { x: 260, dev: 'S3', act: 'pulsar', rot: 'Rearme', di: 'DI3' },
  ];
  for (const e of entradas) {
    hijos.push(
      tramo('mando-24v', [[e.x, 24], [e.x, 50]]),
      sim('contacto-na', e.x - 45, 50, { tag: e.dev, terms: ['13', '14'], actuador: e.act, rotulo: e.rot, elId: `${e.dev}:13-14` }),
      tramo(e.di.toLowerCase(), [[e.x, 100], [e.x, YB - 4]]),
      borne(e.x, YB),
      texto(e.x, YB + 18, e.di, 'iec-term', 11, 'middle'),
    );
  }
  hijos.push(
    s('circle', { cx: 60, cy: 24, r: 3, className: ['iec-dot'], fill: 'currentColor', dataVf: 'mando-24v' }),
    s('circle', { cx: 160, cy: 24, r: 3, className: ['iec-dot'], fill: 'currentColor', dataVf: 'mando-24v' }),
  );
  // Potenciómetro -R1 entre +10 V y GND; el cursor (a la izquierda) va a AI1.
  const XR = 390;
  hijos.push(
    texto(XR, 16, '+10 V', 'iec-tag', 12, 'middle'),
    tramo('pot', [[XR, 22], [XR, 50]]),
    sim('resistencia', XR - 45, 50, { tag: 'R1', rotulo: 'potenciómetro' }),
    tramo('pot-gnd', [[XR, 100], [XR, YB - 4]]),
    borne(XR, YB),
    texto(XR, YB + 18, 'GND', 'iec-term', 11, 'middle'),
    ruta(`M${XR - 45} 75H${XR - 7}m-6 -4l6 4l-6 4`, 'iec-w', { dataVf: 'ai1' }),
    tramo('ai1', [[XR - 45, 75], [XR - 45, YB - 4]]),
    borne(XR - 45, YB),
    texto(XR - 45, YB + 18, 'AI1', 'iec-term', 11, 'middle'),
    texto(XR - 40, 118, '0,0 V', 'iec-rotulo', 11, 'start', { dataVfTxt: 'ai1' }),
  );
  // Regleta de bornes de mando de -T1.
  hijos.push(rect(38, YB - 14, 372, 40, 'iec-ink', { strokeDasharray: '6 4', strokeWidth: 1.5 }), designacion(38, YB + 44, 'T1'), rotuloTxt(64, YB + 44, 'bornes de mando'));

  // Salidas de relé RO1 (falla) y RO2 (marcha) a 120 V CA entre L1 y N, debajo.
  const Y0 = 225;
  hijos.push(
    texto(30, Y0 - 8, 'L1 120 V', 'iec-tag', 12),
    tramo('ro-l1', [[30, Y0], [300, Y0]]),
    texto(30, Y0 + 222, 'N', 'iec-tag', 12),
    tramo('ro-n', [[30, Y0 + 206], [300, Y0 + 206]]),
  );
  const reles = [
    { x: 80, ro: 'RO1', h: 'H2', color: 'ambar Falla', bornes: ['C1', 'NA1'] as [string, string] },
    { x: 230, ro: 'RO2', h: 'H1', color: 'verde Marcha', bornes: ['C2', 'NA2'] as [string, string] },
  ];
  for (const r of reles) {
    hijos.push(
      tramo('ro-l1', [[r.x, Y0], [r.x, Y0 + 26]]),
      sim('contacto-na', r.x - 45, Y0 + 26, { tag: 'T1', terms: r.bornes, rotulo: r.ro, elId: `T1:${r.ro}` }),
      tramo(`ro-${r.h.toLowerCase()}`, [[r.x, Y0 + 76], [r.x, Y0 + 106]]),
      sim('lampara', r.x - 45, Y0 + 106, { tag: r.h, rotulo: r.color }),
      tramo('ro-n', [[r.x, Y0 + 156], [r.x, Y0 + 206]]),
    );
  }
  hijos.push(
    s('circle', { cx: 80, cy: Y0, r: 3, className: ['iec-dot'], fill: 'currentColor', dataVf: 'ro-l1' }),
    s('circle', { cx: 80, cy: Y0 + 206, r: 3, className: ['iec-dot'], fill: 'currentColor', dataVf: 'ro-n' }),
  );
  return aHtml(
    svgAjustado(hijos, {
      titulo: 'Bornes de mando del variador: -S1 (DI1 adelante), -S2 (DI2 atrás), -S3 (DI3 rearme), potenciómetro -R1 en AI1 y salidas de relé RO1 (lámpara de falla -H2) y RO2 (lámpara de marcha -H1)',
      id: idTitulo,
      clase: 'vf-svg vf-mando',
    }),
  );
}

/** Descripción accesible de los dos esquemas (lista para el desplegable). */
export const DESCRIPCION_ESQUEMAS: readonly string[] = [
  'Potencia: L1, L2 y L3 pasan por el interruptor automático -Q1 a los bornes L1, L2 y L3 del variador -T1.',
  'Dentro de -T1, el rectificador convierte la alterna en continua y carga el bus de CC (capacitor, + y −); el inversor de IGBT arma con ese bus una tensión alterna de frecuencia variable en los bornes U, V y W.',
  'La resistencia de frenado -R2 (opcional) se conecta al bus por un chopper y quema la energía que devuelve el motor cuando el bus sube demasiado.',
  'De U, V y W, el contactor de salida -K2 y un cable apantallado llevan la energía al motor -M1 (7,5 kW, 460 V, 12,5 A, 1765 r/min).',
  'Mando: los selectores -S1 (adelante) y -S2 (atrás) llevan +24 V del variador a las entradas DI1 y DI2; el pulsador -S3 a DI3 (rearme).',
  'El potenciómetro -R1, entre +10 V y GND, entrega en su cursor de 0 a 10 V a la entrada analógica AI1 (referencia de frecuencia).',
  'Las salidas de relé del variador mandan las lámparas a 120 V: RO1 enciende -H2 (ámbar, falla) y RO2 enciende -H1 (verde, marcha).',
];
