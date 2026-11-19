/** Borne de conexión (regleta): círculo r = 4. El número de borne (terms[0]) va a la izquierda y «-X1» a la derecha. */
import type { SymbolDef } from '../types.ts';
import { borneTxt, circulo, designacion, linea, raiz } from '../svg.ts';

const AX = 15;

const def: SymbolDef = {
  id: 'borne',
  nombre: 'Borne de conexión',
  descripcion: 'Punto de conexión de una regleta de bornes (-X1); se identifica con la regleta y el número del borne, por ejemplo X1:3.',
  categoria: 'varios',
  w: 6,
  h: 4,
  anchors: { top: { x: AX, y: 0 }, bottom: { x: AX, y: 20 } },
  render(o) {
    const tag = o.tag?.replace(/^-/, '');
    const n = o.terms?.[0];
    const el = o.elId ?? (tag ? (n ? `${tag}:${n}` : tag) : undefined);
    return raiz('borne', o, el ? { dataEl: el } : {}, [
      linea(AX, 0, AX, 6, 'iec-w iec-a'),
      circulo(AX, 10, 4, 'iec-w iec-borne'),
      linea(AX, 14, AX, 20, 'iec-w iec-b'),
      n ? borneTxt(AX - 8, 14, n) : null,
      tag ? designacion(AX + 9, 14, tag) : null,
    ]);
  },
};

export default def;
