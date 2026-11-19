/**
 * Guardamotor tripolar: tres contactos con aspa (función de interruptor automático) y disparadores
 * térmico y magnético «I>». Polos 1-2, 3-4, 5-6 con data-el «Q1:1-2»…; el grupo raíz lleva
 * data-el «Q1» (estado del aparato completo).
 */
import type { SymbolDef } from '../types.ts';
import { polosTripolar, rotulos } from '../partes.ts';
import { DX_TAG, idCarga, PASO_POLOS, raiz } from '../svg.ts';

const X0 = 65;
export const polos = [0, 1, 2].map((k) => ({ top: { x: X0 + k * PASO_POLOS, y: 0 }, bottom: { x: X0 + k * PASO_POLOS, y: 50 } }));

const def: SymbolDef = {
  id: 'guardamotor-3p',
  nombre: 'Guardamotor (interruptor de protección de motor)',
  descripcion: 'Interruptor tripolar con protección térmica regulable y magnética: protege al motor y permite maniobrarlo a mano.',
  categoria: 'proteccion',
  w: 27,
  h: 10,
  anchors: { top: polos[0]!.top, bottom: polos[0]!.bottom },
  render(o) {
    const el = idCarga(o);
    return raiz('guardamotor-3p', o, el ? { dataEl: el } : {}, [
      ...polosTripolar(o, {
        x0: X0,
        paso: PASO_POLOS,
        cual: 'interruptor',
        mando: 'disparadores',
        bornes: [['1', '2'], ['3', '4'], ['5', '6']],
        dxBorneSup: 8,
      }),
      ...rotulos(o, X0 + 2 * PASO_POLOS + DX_TAG, 29),
    ]);
  },
};

export default def;
