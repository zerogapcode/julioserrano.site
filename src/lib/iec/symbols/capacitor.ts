/** Capacitor (símbolo general): dos placas paralelas. */
import type { SymbolDef } from '../types.ts';
import { bornes, CELDA, rotulos } from '../partes.ts';
import { DX_TAG, idCarga, linea, raiz } from '../svg.ts';

const AX = CELDA.AX;

const def: SymbolDef = {
  id: 'capacitor',
  iec: 'S00567',
  nombre: 'Capacitor (condensador)',
  descripcion: 'Almacena energía en un campo eléctrico; en la industria se usa para corregir el factor de potencia y para arrancar motores monofásicos.',
  categoria: 'varios',
  w: CELDA.W,
  h: CELDA.H,
  anchors: { top: { x: AX, y: 0 }, bottom: { x: AX, y: 50 } },
  render(o) {
    const el = idCarga(o);
    return raiz('capacitor', o, el ? { dataLoad: el } : {}, [
      linea(AX, 0, AX, 21, 'iec-w iec-a'),
      linea(AX - 12, 21, AX + 12, 21, 'iec-w iec-a'),
      linea(AX - 12, 29, AX + 12, 29, 'iec-w iec-b'),
      linea(AX, 29, AX, 50, 'iec-w iec-b'),
      ...bornes(o, AX - 4, 9, AX - 4, 49),
      ...rotulos(o, AX + DX_TAG, 29),
    ]);
  },
};

export default def;
