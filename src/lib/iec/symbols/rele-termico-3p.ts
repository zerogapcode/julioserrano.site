/**
 * Relé térmico (de sobrecarga), parte de potencia: tres elementos térmicos dentro de un recuadro.
 * Polos 1/L1-2/T1, 3/L2-4/T2, 5/L3-6/T3 con data-el «F2:1-2»…; el grupo raíz lleva data-el «F2».
 * Sus contactos auxiliares (95-96 NC, 97-98 NA) se dibujan con contacto-nc / contacto-na y actuador «termico».
 */
import type { Properties } from 'hastscript';
import type { SymbolDef } from '../types.ts';
import { rotulos } from '../partes.ts';
import { borneTxt, grupo, idCarga, PASO_POLOS, raiz, rect, ruta, type Hijo } from '../svg.ts';

const X0 = 25;
export const polos = [0, 1, 2].map((k) => ({ top: { x: X0 + k * PASO_POLOS, y: 0 }, bottom: { x: X0 + k * PASO_POLOS, y: 50 } }));

const def: SymbolDef = {
  id: 'rele-termico-3p',
  nombre: 'Relé térmico de sobrecarga',
  descripcion: 'Mide la corriente de las tres fases con elementos bimetálicos y, si el motor se sobrecarga, abre su contacto 95-96 del circuito de mando.',
  categoria: 'proteccion',
  w: 20,
  h: 10,
  anchors: { top: polos[0]!.top, bottom: polos[0]!.bottom },
  render(o) {
    const el = idCarga(o);
    const tag = o.tag?.replace(/^-/, '');
    const pares: Array<[string, string]> = [['1', '2'], ['3', '4'], ['5', '6']];
    const hijos: Hijo[] = [rect(X0 - 10, 12, 2 * PASO_POLOS + 25, 26, 'iec-ink iec-caja')];
    pares.forEach(([a, b], k) => {
      const x = X0 + k * PASO_POLOS;
      const attrs: Properties = { className: ['iec-polo'] };
      if (tag) attrs['dataEl'] = `${tag}:${a}-${b}`;
      hijos.push(grupo(attrs, [ruta(`M${x} 0V17H${x + 7}V33H${x}V50`, 'iec-w')]), borneTxt(x - 4, 9, a), borneTxt(x - 4, 49, b));
    });
    return raiz('rele-termico-3p', o, el ? { dataEl: el } : {}, [...hijos, ...rotulos(o, X0 + 2 * PASO_POLOS + 21, 29)]);
  },
};

export default def;
