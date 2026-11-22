/** Amperímetro: círculo r = 14 con «A». */
import type { SymbolDef } from '../types.ts';
import { bornes, CELDA, rotulos } from '../partes.ts';
import { circulo, DX_TAG, idCarga, linea, raiz, simboloTxt } from '../svg.ts';

const AX = CELDA.AX;

const def: SymbolDef = {
  id: 'amperimetro',
  nombre: 'Amperímetro',
  descripcion: 'Instrumento que mide la corriente; se conecta en serie con la carga (o con pinza alrededor del conductor).',
  categoria: 'medida',
  w: CELDA.W,
  h: CELDA.H,
  anchors: { top: { x: AX, y: 0 }, bottom: { x: AX, y: 50 } },
  render(o) {
    const el = idCarga(o);
    return raiz('amperimetro', o, el ? { dataEl: el } : {}, [
      linea(AX, 0, AX, 11, 'iec-w iec-a'),
      circulo(AX, 25, 14, 'iec-w iec-instr'),
      simboloTxt(AX, 30, 'A', 14),
      linea(AX, 39, AX, 50, 'iec-w iec-b'),
      ...bornes(o, AX - 18, 9, AX - 18, 49),
      ...rotulos(o, AX + DX_TAG, 29),
    ]);
  },
};

export default def;
