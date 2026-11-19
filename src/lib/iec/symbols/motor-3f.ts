/**
 * Motor trifásico de inducción: círculo r = 25 con «M» y «3~»; bornes U1, V1, W1 a paso de polos
 * (coinciden con los polos de contactor-3p y rele-termico-3p). data-load = «M1».
 */
import type { SymbolDef } from '../types.ts';
import { rotulos } from '../partes.ts';
import { borneTxt, circulo, idCarga, linea, PASO_POLOS, polilinea, raiz, simboloTxt } from '../svg.ts';

const CX = 50;
const CY = 45;
export const polos = [-1, 0, 1].map((k) => ({ top: { x: CX + k * PASO_POLOS, y: 0 }, bottom: { x: CX, y: 70 } }));

const def: SymbolDef = {
  id: 'motor-3f',
  nombre: 'Motor trifásico',
  descripcion: 'Motor de inducción trifásico; se conecta por sus bornes U1, V1 y W1 a las tres fases.',
  categoria: 'maquinas',
  w: 17,
  h: 14,
  anchors: { top: { x: CX - PASO_POLOS, y: 0 }, bottom: { x: CX, y: 70 } },
  render(o) {
    const el = idCarga(o);
    const t = o.terms ? [o.terms[0], 'V1', o.terms[1]] : ['U1', 'V1', 'W1'];
    return raiz('motor-3f', o, el ? { dataLoad: el } : {}, [
      polilinea([[CX - 30, 0], [CX - 30, 10], [CX - 15, 25]], 'iec-w'),
      linea(CX, 0, CX, 20, 'iec-w'),
      polilinea([[CX + 30, 0], [CX + 30, 10], [CX + 15, 25]], 'iec-w'),
      circulo(CX, CY, 25, 'iec-w iec-motor'),
      simboloTxt(CX, CY + 3, 'M', 16),
      simboloTxt(CX, CY + 17, '3~', 12),
      borneTxt(CX - 34, 9, t[0] ?? 'U1'),
      borneTxt(CX - 4, 9, t[1] ?? 'V1'),
      borneTxt(CX + 26, 9, t[2] ?? 'W1'),
      ...rotulos(o, CX + 31, CY + 4),
    ]);
  },
};

export default def;
