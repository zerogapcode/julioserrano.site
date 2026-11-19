/**
 * Interruptor automático unipolar (de mando): contacto con aspa en el borne fijo y disparadores
 * térmico y magnético «I>» unidos por el enlace mecánico. Se dibuja abierto (reposo);
 * .is-actuated lo muestra cerrado. data-el = «F1» / «Q1».
 */
import type { SymbolDef } from '../types.ts';
import { bornes, CELDA, cualificador, cuchilla, disparadores, dxAccionado, rotulos, xCuchilla } from '../partes.ts';
import { DX_TAG, grupo, idCarga, linea, raiz } from '../svg.ts';

const AX = 65;
const { GT, GB, M } = CELDA;

const def: SymbolDef = {
  id: 'interruptor-automatico',
  iec: 'S00287',
  nombre: 'Interruptor automático (1 polo)',
  descripcion: 'Interruptor automático (breaker) de un polo: abre solo por sobrecarga (disparo térmico) o por cortocircuito (disparo magnético) y se rearma a mano.',
  categoria: 'proteccion',
  w: 14,
  h: CELDA.H,
  anchors: { top: { x: AX, y: 0 }, bottom: { x: AX, y: 50 } },
  render(o) {
    const el = idCarga(o);
    return raiz('interruptor-automatico', o, el ? { dataEl: el } : {}, [
      linea(AX, 0, AX, GT, 'iec-w iec-a'),
      cualificador('interruptor', AX, GT),
      cuchilla(false, AX, GT, GB),
      linea(AX, GB, AX, 50, 'iec-w iec-b'),
      grupo(
        { className: ['iec-act', 'iec-act-disparadores'], style: `--act-dx:${dxAccionado(false, AX, GT, GB, M)}px` },
        disparadores(xCuchilla(false, AX, GT, GB, M), AX - 22, M),
      ),
      ...bornes(o, AX - 8, 9, AX - 4, 49),
      ...rotulos(o, AX + DX_TAG, M + 4),
    ]);
  },
};

export default def;
