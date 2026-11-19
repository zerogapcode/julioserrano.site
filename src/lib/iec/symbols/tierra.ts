/** Puesta a tierra (símbolo general): tres trazos decrecientes. */
import type { SymbolDef } from '../types.ts';
import { designacion, linea, raiz } from '../svg.ts';

const AX = 15;

const def: SymbolDef = {
  id: 'tierra',
  iec: 'S00200',
  nombre: 'Puesta a tierra',
  descripcion: 'Conexión al sistema de puesta a tierra; en los planos se acompaña del conductor de puesta a tierra de equipos (verde o verde con franjas amarillas).',
  categoria: 'varios',
  w: 6,
  h: 6,
  anchors: { top: { x: AX, y: 0 }, bottom: { x: AX, y: 25 } },
  render(o) {
    return raiz('tierra', o, o.elId ? { dataEl: o.elId } : {}, [
      linea(AX, 0, AX, 15, 'iec-w iec-a'),
      linea(AX - 12, 15, AX + 12, 15, 'iec-w'),
      linea(AX - 8, 20, AX + 8, 20, 'iec-w'),
      linea(AX - 4, 25, AX + 4, 25, 'iec-w'),
      o.tag ? designacion(AX + 18, 19, o.tag) : null,
    ]);
  },
};

export default def;
