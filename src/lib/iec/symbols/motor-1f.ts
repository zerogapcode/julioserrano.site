/** Motor monofásico: círculo r = 20 con «M» y «1~», conectado en una vía vertical. data-load = «M2». */
import type { SymbolDef } from '../types.ts';
import { bornes, CELDA, rotulos } from '../partes.ts';
import { circulo, idCarga, linea, raiz, simboloTxt } from '../svg.ts';

const AX = CELDA.AX;

const def: SymbolDef = {
  id: 'motor-1f',
  nombre: 'Motor monofásico',
  descripcion: 'Motor de corriente alterna de una fase, como los de bombas pequeñas, compresores y ventiladores.',
  categoria: 'maquinas',
  w: 14,
  h: 12,
  anchors: { top: { x: AX, y: 0 }, bottom: { x: AX, y: 60 } },
  render(o) {
    const el = idCarga(o);
    return raiz('motor-1f', o, el ? { dataLoad: el } : {}, [
      linea(AX, 0, AX, 10, 'iec-w iec-a'),
      circulo(AX, 30, 20, 'iec-w iec-motor'),
      simboloTxt(AX, 33, 'M', 16),
      simboloTxt(AX, 46, '1~', 12),
      linea(AX, 50, AX, 60, 'iec-w iec-b'),
      ...bornes(o, AX - 4, 9, AX - 4, 59),
      ...rotulos(o, AX + 26, 34),
    ]);
  },
};

export default def;
