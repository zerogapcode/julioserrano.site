/** Contacto NC (de apertura). Acepta opts.actuador igual que el NA. */
import type { SymbolDef } from '../types.ts';
import { CELDA, contactoMando } from '../partes.ts';

const def: SymbolDef = {
  id: 'contacto-nc',
  iec: 'S00229',
  nombre: 'Contacto normalmente cerrado (NC)',
  descripcion: 'Contacto de apertura: en reposo deja pasar la corriente y se abre cuando se acciona el aparato que lo mueve.',
  categoria: 'contactos',
  w: CELDA.W,
  h: CELDA.H,
  anchors: { top: { x: CELDA.AX, y: 0 }, bottom: { x: CELDA.AX, y: CELDA.H * 5 } },
  render: (o) => contactoMando('contacto-nc', true, o),
};

export default def;
