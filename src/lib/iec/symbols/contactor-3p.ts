/**
 * Contactos principales de un contactor (tripolar): semicírculo de función de contactor en cada
 * borne fijo y enlace mecánico entre polos. Bornes 1/L1-2/T1, 3/L2-4/T2, 5/L3-6/T3;
 * cada polo lleva data-el «K1:1-2», «K1:3-4», «K1:5-6» (la bobina «K1» se dibuja aparte).
 */
import type { SymbolDef } from '../types.ts';
import { polosTripolar, rotulos } from '../partes.ts';
import { DX_TAG, PASO_POLOS, raiz } from '../svg.ts';

const X0 = 25;
export const polos = [0, 1, 2].map((k) => ({ top: { x: X0 + k * PASO_POLOS, y: 0 }, bottom: { x: X0 + k * PASO_POLOS, y: 50 } }));

const def: SymbolDef = {
  id: 'contactor-3p',
  iec: 'S00284',
  nombre: 'Contactor tripolar (contactos principales)',
  descripcion: 'Contactos de potencia 1/L1-2/T1, 3/L2-4/T2 y 5/L3-6/T3 que se cierran cuando se energiza la bobina del contactor.',
  categoria: 'potencia',
  w: 20,
  h: 10,
  anchors: { top: polos[0]!.top, bottom: polos[0]!.bottom },
  render(o) {
    return raiz('contactor-3p', o, o.elId ? { dataEl: o.elId } : {}, [
      ...polosTripolar(o, {
        x0: X0,
        paso: PASO_POLOS,
        cual: 'contactor',
        mando: 'ninguno',
        bornes: [['1', '2'], ['3', '4'], ['5', '6']],
        dxBorneSup: 4,
      }),
      ...rotulos(o, X0 + 2 * PASO_POLOS + DX_TAG, 29),
    ]);
  },
};

export default def;
