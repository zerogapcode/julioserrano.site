/** Bobina de relé temporizado a la desconexión (al reposo): recuadro lateral relleno. */
import type { SymbolDef } from '../types.ts';
import { bornes, CELDA, rotulos } from '../partes.ts';
import { DX_TAG, idCarga, linea, raiz, rect } from '../svg.ts';

const AX = CELDA.AX;

const def: SymbolDef = {
  id: 'bobina-retardo-off',
  iec: 'S00311',
  nombre: 'Bobina de temporizador a la desconexión',
  descripcion: 'Bobina de relé con retardo al reposo: sus contactos temporizados vuelven a reposo un tiempo después de quitarle la tensión.',
  categoria: 'bobinas',
  w: CELDA.W,
  h: CELDA.H,
  anchors: { top: { x: AX, y: 0 }, bottom: { x: AX, y: 50 } },
  render(o) {
    const el = idCarga(o);
    return raiz('bobina-retardo-off', o, el ? { dataLoad: el } : {}, [
      linea(AX, 0, AX, 15, 'iec-w iec-a'),
      rect(AX - 14, 15, 28, 20, 'iec-w iec-coil'),
      rect(AX - 24, 15, 10, 20, 'iec-w iec-solid', { fill: 'currentColor' }),
      linea(AX, 35, AX, 50, 'iec-w iec-b'),
      ...bornes(o, AX - 28, 13, AX - 28, 45, ['A1', 'A2']),
      ...rotulos(o, AX + DX_TAG, 29),
    ]);
  },
};

export default def;
