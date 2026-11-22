/** Descargador de sobretensiones (DPS, «pararrayos» de tablero): rectángulo con flecha hacia tierra. */
import type { SymbolDef } from '../types.ts';
import { bornes, CELDA, rotulos } from '../partes.ts';
import { DX_TAG, idCarga, linea, poligono, raiz, rect } from '../svg.ts';

const AX = CELDA.AX;

const def: SymbolDef = {
  id: 'dps',
  nombre: 'Descargador de sobretensiones (DPS)',
  descripcion: 'Dispositivo de protección contra sobretensiones: deriva a tierra los picos de tensión de rayos y maniobras.',
  categoria: 'proteccion',
  w: CELDA.W,
  h: CELDA.H,
  anchors: { top: { x: AX, y: 0 }, bottom: { x: AX, y: 50 } },
  render(o) {
    const el = idCarga(o);
    return raiz('dps', o, el ? { dataEl: el } : {}, [
      linea(AX, 0, AX, 10, 'iec-w iec-a'),
      rect(AX - 6, 10, 12, 30, 'iec-w'),
      linea(AX, 14, AX, 29, 'iec-w'),
      poligono([[AX - 4, 29], [AX + 4, 29], [AX, 36]], 'iec-w iec-solid', { fill: 'currentColor' }),
      linea(AX, 40, AX, 50, 'iec-w iec-b'),
      ...bornes(o, AX - 10, 9, AX - 10, 49),
      ...rotulos(o, AX + DX_TAG, 29),
    ]);
  },
};

export default def;
