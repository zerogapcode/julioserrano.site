/** Resistor (símbolo general): rectángulo 10 × 30. */
import type { SymbolDef } from '../types.ts';
import { bornes, CELDA, rotulos } from '../partes.ts';
import { DX_TAG, idCarga, linea, raiz, rect } from '../svg.ts';

const AX = CELDA.AX;

const def: SymbolDef = {
  id: 'resistencia',
  iec: 'S00555',
  nombre: 'Resistencia (resistor)',
  descripcion: 'Elemento que se opone al paso de la corriente y convierte energía eléctrica en calor; su valor se expresa en ohmios (Ω).',
  categoria: 'varios',
  w: CELDA.W,
  h: CELDA.H,
  anchors: { top: { x: AX, y: 0 }, bottom: { x: AX, y: 50 } },
  render(o) {
    const el = idCarga(o);
    return raiz('resistencia', o, el ? { dataLoad: el } : {}, [
      linea(AX, 0, AX, 10, 'iec-w iec-a'),
      rect(AX - 5, 10, 10, 30, 'iec-w'),
      linea(AX, 40, AX, 50, 'iec-w iec-b'),
      ...bornes(o, AX - 9, 9, AX - 9, 49),
      ...rotulos(o, AX + DX_TAG, 29),
    ]);
  },
};

export default def;
