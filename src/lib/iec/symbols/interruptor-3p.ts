/** Interruptor tripolar de maniobra con mando giratorio. data-el «Q2»; polos «Q2:1-2»… */
import type { SymbolDef } from '../types.ts';
import { polosTripolar, rotulos } from '../partes.ts';
import { DX_TAG, idCarga, PASO_POLOS, raiz } from '../svg.ts';

const X0 = 50;
export const polos = [0, 1, 2].map((k) => ({ top: { x: X0 + k * PASO_POLOS, y: 0 }, bottom: { x: X0 + k * PASO_POLOS, y: 50 } }));

const def: SymbolDef = {
  id: 'interruptor-3p',
  nombre: 'Interruptor tripolar',
  descripcion: 'Interruptor de maniobra de tres polos accionado a mano con un mando giratorio; conecta y desconecta las tres fases a la vez.',
  categoria: 'potencia',
  w: 24,
  h: 10,
  anchors: { top: polos[0]!.top, bottom: polos[0]!.bottom },
  render(o) {
    const el = idCarga(o);
    return raiz('interruptor-3p', o, el ? { dataEl: el } : {}, [
      ...polosTripolar(o, {
        x0: X0,
        paso: PASO_POLOS,
        cual: 'ninguno',
        mando: 'girar',
        bornes: [['1', '2'], ['3', '4'], ['5', '6']],
        dxBorneSup: 4,
      }),
      ...rotulos(o, X0 + 2 * PASO_POLOS + DX_TAG, 29),
    ]);
  },
};

export default def;
