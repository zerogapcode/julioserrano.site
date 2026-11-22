/** Fusible: rectángulo 10 × 30 atravesado por el conductor. data-el = «F3». */
import type { SymbolDef } from '../types.ts';
import { bornes, CELDA, rotulos } from '../partes.ts';
import { DX_TAG, idCarga, linea, raiz, rect } from '../svg.ts';

const AX = CELDA.AX;

const def: SymbolDef = {
  id: 'fusible',
  iec: 'S00362',
  nombre: 'Fusible',
  descripcion: 'Protección contra cortocircuito y sobrecarga que se funde y abre el circuito; hay que reponerlo.',
  categoria: 'proteccion',
  w: CELDA.W,
  h: CELDA.H,
  anchors: { top: { x: AX, y: 0 }, bottom: { x: AX, y: 50 } },
  render(o) {
    const el = idCarga(o);
    return raiz('fusible', o, el ? { dataEl: el } : {}, [
      rect(AX - 5, 10, 10, 30, 'iec-w iec-fuse'),
      linea(AX, 0, AX, 25, 'iec-w iec-a'),
      linea(AX, 25, AX, 50, 'iec-w iec-b'),
      ...bornes(o, AX - 9, 9, AX - 9, 49),
      ...rotulos(o, AX + DX_TAG, 29),
    ]);
  },
};

export default def;
