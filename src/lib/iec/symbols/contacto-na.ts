/** Contacto NA (de cierre). Acepta opts.actuador: pulsar, termico, seta, girar, temporizado-on/off, mecanico, flotador, presion. */
import type { SymbolDef } from '../types.ts';
import { CELDA, contactoMando } from '../partes.ts';

const def: SymbolDef = {
  id: 'contacto-na',
  iec: 'S00227',
  nombre: 'Contacto normalmente abierto (NA)',
  descripcion: 'Contacto de cierre: en reposo está abierto y se cierra cuando se acciona el aparato que lo mueve.',
  categoria: 'contactos',
  w: CELDA.W,
  h: CELDA.H,
  anchors: { top: { x: CELDA.AX, y: 0 }, bottom: { x: CELDA.AX, y: CELDA.H * 5 } },
  render: (o) => contactoMando('contacto-na', false, o),
};

export default def;
