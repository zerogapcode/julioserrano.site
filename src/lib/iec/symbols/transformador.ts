/** Transformador de dos devanados (forma de dos círculos): primario arriba, secundario abajo. data-el = «T1». */
import type { SymbolDef } from '../types.ts';
import { bornes, CELDA, rotulos } from '../partes.ts';
import { circulo, DX_TAG, idCarga, linea, raiz } from '../svg.ts';

const AX = CELDA.AX;

const def: SymbolDef = {
  id: 'transformador',
  iec: 'S00841',
  nombre: 'Transformador',
  descripcion: 'Transformador de dos devanados; en mando, el de control baja la tensión de la red (p. ej., 480 V) a 120 V o 24 V.',
  categoria: 'potencia',
  w: CELDA.W,
  h: 14,
  anchors: { top: { x: AX, y: 0 }, bottom: { x: AX, y: 70 } },
  render(o) {
    const el = idCarga(o);
    return raiz('transformador', o, el ? { dataEl: el } : {}, [
      linea(AX, 0, AX, 11, 'iec-w iec-a'),
      circulo(AX, 25, 14, 'iec-w'),
      circulo(AX, 45, 14, 'iec-w'),
      linea(AX, 59, AX, 70, 'iec-w iec-b'),
      ...bornes(o, AX - 18, 9, AX - 18, 69),
      ...rotulos(o, AX + DX_TAG, 39),
    ]);
  },
};

export default def;
