/**
 * Contacto conmutado: común abajo (11), NC arriba a la derecha (12), NA arriba a la izquierda (14).
 *
 * Bornes: `opts.terms` según el contrato es [superior, inferior] = [NA, común] (['14', '11'],
 * ['18', '15'], ['98', '95']), pero se acepta cualquier par de bornes del mismo conmutado en
 * cualquier orden: el común es el que termina en 1 o 5 y los otros salen de su última cifra
 * (x1 → x2 NC / x4 NA; x5 → x6 NC / x8 NA): 11 → 12/14, 15 → 16/18, 95 → 96/98. Ver bornesConmutado().
 * Sin `terms` se toman de `elId` («K2:15-18») y, si tampoco, 11/12/14. Bornes que no forman un
 * conmutado (p. ej. 97-98) lanzan un error claro.
 *
 * data-el: SOLO en los grupos de cada lado, «K1:11-12» (NC) y «K1:11-14» (NA); la raíz no lleva
 * data-el (un conmutado son dos contactos para el simulador). La designación sale de `tag` o, si
 * falta, de la parte de `elId` antes de «:». La cuchilla y el común van en `.iec-cc-com` y siguen
 * el estado de cualquiera de los dos lados (iec.css).
 * Anclajes: top = NA (14), right = NC (12, también arriba), bottom = común (11).
 */
import type { SymbolDef } from '../types.ts';
import { aparatoConmutado, bornesConmutado, bornesDeElId, conmutado, rotulos } from '../partes.ts';
import { raiz } from '../svg.ts';

const AX = 40;

const def: SymbolDef = {
  id: 'contacto-conmutado',
  iec: 'S00230',
  nombre: 'Contacto conmutado',
  descripcion: 'Un contacto NC y uno NA con borne común: en reposo une 11 con 12 y, al accionarse, 11 con 14.',
  categoria: 'contactos',
  w: 16,
  h: 10,
  anchors: { top: { x: AX - 10, y: 0 }, bottom: { x: AX, y: 50 }, right: { x: AX + 15, y: 0 } },
  render(o) {
    const b = bornesConmutado(o.terms ?? bornesDeElId(o.elId));
    return raiz('contacto-conmutado', o, {}, [...conmutado(AX, 10, 40, 50, aparatoConmutado(o), b), ...rotulos(o, AX + 25, 29)]);
  },
};

export default def;
