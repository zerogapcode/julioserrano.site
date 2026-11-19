/** Bobina de contactor o relé (A1-A2): rectángulo 28 × 20 como en index.html. data-load = «K1». */
import type { SymbolDef } from '../types.ts';
import { bornes, CELDA, rotulos } from '../partes.ts';
import { DX_TAG, idCarga, linea, raiz, rect } from '../svg.ts';

const AX = CELDA.AX;

const def: SymbolDef = {
  id: 'bobina',
  iec: 'S00305',
  nombre: 'Bobina de contactor o relé',
  descripcion: 'Bobina de mando (A1-A2): al recibir tensión mueve todos los contactos del mismo aparato.',
  categoria: 'bobinas',
  w: CELDA.W,
  h: CELDA.H,
  anchors: { top: { x: AX, y: 0 }, bottom: { x: AX, y: 50 } },
  render(o) {
    const el = idCarga(o);
    return raiz('bobina', o, el ? { dataLoad: el } : {}, [
      linea(AX, 0, AX, 15, 'iec-w iec-a'),
      rect(AX - 14, 15, 28, 20, 'iec-w iec-coil'),
      linea(AX, 35, AX, 50, 'iec-w iec-b'),
      ...bornes(o, AX - 18, 13, AX - 18, 45, ['A1', 'A2']),
      ...rotulos(o, AX + DX_TAG, 29),
    ]);
  },
};

export default def;
