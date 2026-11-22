/** Bobina de relé temporizado a la conexión (al trabajo): recuadro lateral con aspa. */
import type { SymbolDef } from '../types.ts';
import { bornes, CELDA, rotulos } from '../partes.ts';
import { DX_TAG, idCarga, linea, raiz, rect } from '../svg.ts';

const AX = CELDA.AX;

const def: SymbolDef = {
  id: 'bobina-retardo-on',
  iec: 'S00312',
  nombre: 'Bobina de temporizador a la conexión',
  descripcion: 'Bobina de relé con retardo al trabajo: sus contactos temporizados cambian un tiempo después de recibir tensión.',
  categoria: 'bobinas',
  w: CELDA.W,
  h: CELDA.H,
  anchors: { top: { x: AX, y: 0 }, bottom: { x: AX, y: 50 } },
  render(o) {
    const el = idCarga(o);
    return raiz('bobina-retardo-on', o, el ? { dataLoad: el } : {}, [
      linea(AX, 0, AX, 15, 'iec-w iec-a'),
      rect(AX - 14, 15, 28, 20, 'iec-w iec-coil'),
      rect(AX - 24, 15, 10, 20, 'iec-w iec-coil-aux'),
      linea(AX - 24, 15, AX - 14, 35, 'iec-w'),
      linea(AX - 14, 15, AX - 24, 35, 'iec-w'),
      linea(AX, 35, AX, 50, 'iec-w iec-b'),
      ...bornes(o, AX - 28, 13, AX - 28, 45, ['A1', 'A2']),
      ...rotulos(o, AX + DX_TAG, 29),
    ]);
  },
};

export default def;
