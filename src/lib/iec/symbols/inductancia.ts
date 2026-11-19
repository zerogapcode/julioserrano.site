/** Inductor (bobina de núcleo de aire, símbolo general): cuatro semicírculos. */
import type { SymbolDef } from '../types.ts';
import { bornes, CELDA, rotulos } from '../partes.ts';
import { DX_TAG, idCarga, linea, raiz, ruta } from '../svg.ts';

const AX = CELDA.AX;

const def: SymbolDef = {
  id: 'inductancia',
  iec: 'S00583',
  nombre: 'Inductancia (inductor)',
  descripcion: 'Devanado que almacena energía en un campo magnético y se opone a los cambios de corriente; su valor se expresa en henrios (H).',
  categoria: 'varios',
  w: CELDA.W,
  h: CELDA.H,
  anchors: { top: { x: AX, y: 0 }, bottom: { x: AX, y: 50 } },
  render(o) {
    const el = idCarga(o);
    const arcos = [17.5, 25, 32.5, 40].map((y) => `A3.75 3.75 0 0 1 ${AX} ${y}`).join('');
    return raiz('inductancia', o, el ? { dataLoad: el } : {}, [
      linea(AX, 0, AX, 10, 'iec-w iec-a'),
      ruta(`M${AX} 10${arcos}`, 'iec-w'),
      linea(AX, 40, AX, 50, 'iec-w iec-b'),
      ...bornes(o, AX - 4, 9, AX - 4, 49),
      ...rotulos(o, AX + DX_TAG, 29),
    ]);
  },
};

export default def;
