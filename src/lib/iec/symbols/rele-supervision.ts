/**
 * Relé de supervisión de red (falta y secuencia de fases, tensión): bloque alimentado por L1-L2-L3
 * con un contacto conmutado de salida 11-12 / 11-14 unido por enlace mecánico.
 * data-load (bloque) = «F4» (o elId); contactos: data-el «F4:11-12» y «F4:11-14».
 * `opts.terms` admite otro conmutado (['18', '15'] → 15-16 / 15-18), igual que contacto-conmutado.
 * El enlace mecánico va en el grupo de la cuchilla (.iec-cc-com) y se acorta con ella al accionarse
 * (clase iec-link-cc, --link-sx), de modo que siempre termina sobre la cuchilla.
 * Anclajes: left = entrada L1 (L2 y L3 a +20 y +40), top = 14, right = 12, bottom = 11.
 */
import type { SymbolDef } from '../types.ts';
import { aparatoConmutado, bornesConmutado, conmutado, enlaceConmutado, rotulos } from '../partes.ts';
import { borneTxt, grupo, idCarga, linea, raiz, rect, simboloTxt } from '../svg.ts';

const AX = 100;
const GT = 10;
const GB = 40;

const def: SymbolDef = {
  id: 'rele-supervision',
  nombre: 'Relé de supervisión de red',
  descripcion:
    'Vigila las tres fases (falta de fase, secuencia, tensión). Con la red sana su relé está energizado (11-14 cerrado); con falla de red o sin alimentación cae: abre 11-14 y cierra 11-12.',
  categoria: 'proteccion',
  w: 27,
  h: 10,
  anchors: { top: { x: AX - 10, y: 0 }, bottom: { x: AX, y: 50 }, left: { x: 15, y: 0 }, right: { x: AX + 15, y: 0 } },
  render(o) {
    const el = idCarga(o);
    const entradas = [0, 1, 2].map((k) => linea(15 + 20 * k, 0, 15 + 20 * k, 10, 'iec-w'));
    return raiz('rele-supervision', o, {}, [
      ...entradas,
      grupo(el ? { className: ['iec-bloque'], dataLoad: el } : { className: ['iec-bloque'] }, [
        rect(5, 10, 60, 30, 'iec-w iec-coil'),
        borneTxt(15, 23, 'L1', 'middle'),
        borneTxt(35, 23, 'L2', 'middle'),
        borneTxt(55, 23, 'L3', 'middle'),
        simboloTxt(35, 36, '3~'),
      ]),
      ...conmutado(AX, GT, GB, 50, aparatoConmutado(o), bornesConmutado(o.terms), [
        enlaceConmutado(65, AX, GT, GB, (GT + GB) / 2),
      ]),
      ...rotulos(o, AX + 20, 29),
    ]);
  },
};

export default def;
