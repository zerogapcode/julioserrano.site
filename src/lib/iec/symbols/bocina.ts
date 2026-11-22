/** Bocina o sirena (señal acústica). data-load = «H3». */
import type { SymbolDef } from '../types.ts';
import { bornes, CELDA, rotulos } from '../partes.ts';
import { DX_TAG, idCarga, linea, raiz, ruta } from '../svg.ts';

const AX = CELDA.AX;

const def: SymbolDef = {
  id: 'bocina',
  nombre: 'Bocina o sirena',
  descripcion: 'Señal acústica de alarma; se usa junto a una lámpara para que el aviso no dependa de un solo sentido.',
  categoria: 'senalizacion',
  w: CELDA.W,
  h: CELDA.H,
  anchors: { top: { x: AX, y: 0 }, bottom: { x: AX, y: 50 } },
  render(o) {
    const el = idCarga(o);
    return raiz('bocina', o, el ? { dataLoad: el } : {}, [
      linea(AX, 0, AX, 18, 'iec-w iec-a'),
      ruta(`M${AX - 14} 32A14 14 0 0 1 ${AX + 14} 32Z`, 'iec-w iec-horn'),
      linea(AX, 32, AX, 50, 'iec-w iec-b'),
      ...bornes(o, AX - 18, 13, AX - 18, 49),
      ...rotulos(o, AX + DX_TAG, 29),
    ]);
  },
};

export default def;
