/**
 * Sensor de proximidad de 3 hilos (PNP o NPN): bloque con el rombo de detección, indicador de
 * salida y los hilos BN (+), BK (salida) y BU (−) según IEC 60947-5-2.
 * opts.rotulo: «PNP» (por defecto) o «NPN», seguido opcionalmente de un texto («NPN Pieza»).
 * Anclajes: top = BN, bottom = BK (salida), right = BU. data-el = «B1» (o «B1:…» con terms).
 * .is-actuated rellena el indicador de salida.
 */
import type { SymbolDef } from '../types.ts';
import { borneTxt, circulo, designacion, grupo, idContacto, linea, poligono, raiz, rect, rotuloTxt, simboloTxt } from '../svg.ts';

const AX = 25;

const def: SymbolDef = {
  id: 'sensor-3h',
  nombre: 'Sensor de proximidad de 3 hilos (PNP/NPN)',
  descripcion: 'Sensor electrónico con hilos BN (+), BU (−) y BK (salida): el PNP entrega + a la carga; el NPN la conecta a −.',
  categoria: 'mando',
  w: 13,
  h: 12,
  anchors: { top: { x: AX, y: 0 }, bottom: { x: AX, y: 60 }, right: { x: AX + 25, y: 60 } },
  render(o) {
    const el = idContacto(o);
    const txt = (o.rotulo ?? '').trim();
    const tipo = /^npn\b/i.test(txt) ? 'NPN' : 'PNP';
    const resto = txt.replace(/^(pnp|npn)\b\s*/i, '');
    return raiz('sensor-3h', o, el ? { dataEl: el, dataTipo: tipo } : { dataTipo: tipo }, [
      linea(AX, 0, AX, 15, 'iec-w iec-a'),
      grupo({ className: ['iec-cuerpo'] }, [
        rect(5, 15, 55, 30, 'iec-w iec-sensor'),
        poligono([[13, 30], [20, 23], [27, 30], [20, 37]], 'iec-ink'),
        circulo(53, 22, 3, 'iec-ink iec-led'),
        simboloTxt(40, 34, tipo, 11),
      ]),
      linea(AX, 45, AX, 60, 'iec-w iec-b'),
      linea(AX + 25, 45, AX + 25, 60, 'iec-w iec-c'),
      borneTxt(AX + 4, 10, 'BN', 'start'),
      borneTxt(AX - 4, 58, 'BK'),
      borneTxt(AX + 21, 58, 'BU'),
      o.tag ? designacion(66, 34, o.tag) : null,
      resto ? rotuloTxt(66, 47, resto) : null,
    ]);
  },
};

export default def;
