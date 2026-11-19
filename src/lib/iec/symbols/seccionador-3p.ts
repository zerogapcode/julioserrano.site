/** Seccionador tripolar: barra (función de seccionador) en cada borne fijo y mando manual. data-el «Q0»; polos «Q0:1-2»… */
import type { SymbolDef } from '../types.ts';
import { polosTripolar, rotulos } from '../partes.ts';
import { DX_TAG, idCarga, PASO_POLOS, raiz } from '../svg.ts';

const X0 = 50;
export const polos = [0, 1, 2].map((k) => ({ top: { x: X0 + k * PASO_POLOS, y: 0 }, bottom: { x: X0 + k * PASO_POLOS, y: 50 } }));

const def: SymbolDef = {
  id: 'seccionador-3p',
  iec: 'S00288',
  nombre: 'Seccionador tripolar',
  descripcion: 'Aísla el circuito de la red con una separación visible; se maniobra sin carga y sirve para trabajar con el equipo desenergizado.',
  categoria: 'potencia',
  w: 24,
  h: 10,
  anchors: { top: polos[0]!.top, bottom: polos[0]!.bottom },
  render(o) {
    const el = idCarga(o);
    return raiz('seccionador-3p', o, el ? { dataEl: el } : {}, [
      ...polosTripolar(o, {
        x0: X0,
        paso: PASO_POLOS,
        cual: 'seccionador',
        mando: 'manual',
        bornes: [['1', '2'], ['3', '4'], ['5', '6']],
        dxBorneSup: 7,
      }),
      ...rotulos(o, X0 + 2 * PASO_POLOS + DX_TAG, 29),
    ]);
  },
};

export default def;
