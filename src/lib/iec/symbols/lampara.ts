/**
 * Lámpara de señalización (X1-X2): círculo r = 14 con aspa, como en index.html.
 * opts.rotulo admite un color al inicio («verde», «ámbar», «rojo», «blanco», «azul»), seguido
 * opcionalmente de la función: «verde Marcha». El color va en data-color (lo usa iec.css al
 * encenderse) y además se escribe en el rótulo: nunca se depende solo del color.
 */
import type { SymbolDef } from '../types.ts';
import { bornes, CELDA } from '../partes.ts';
import { designacion, DX_TAG, grupo, idCarga, linea, raiz, rotuloTxt, circulo } from '../svg.ts';
import type { Properties } from 'hastscript';

const AX = CELDA.AX;
const CY = 25;

export const COLORES_LAMPARA = { verde: 'verde', ambar: 'ámbar', rojo: 'rojo', blanco: 'blanco', azul: 'azul' } as const;
export type ColorLampara = keyof typeof COLORES_LAMPARA;

const normal = (t: string) => t.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** Separa «ámbar Falla» → { color: 'ambar', funcion: 'Falla' }. «amarillo» se trata como ámbar. */
export function leerRotuloLampara(rotulo: string | undefined): { color?: ColorLampara; funcion?: string } {
  if (!rotulo) return {};
  const [primera = '', ...resto] = rotulo.trim().split(/\s+/);
  const p = normal(primera).replace(/[^a-z]/g, '');
  const c = p === 'amarillo' ? 'ambar' : p;
  if (c in COLORES_LAMPARA) {
    const out: { color?: ColorLampara; funcion?: string } = { color: c as ColorLampara };
    if (resto.length) out.funcion = resto.join(' ');
    return out;
  }
  return { funcion: rotulo.trim() };
}

const def: SymbolDef = {
  id: 'lampara',
  iec: 'S00965',
  nombre: 'Lámpara de señalización',
  descripcion: 'Piloto luminoso (X1-X2); su color indica la función: verde = marcha, ámbar = falla o condición anormal.',
  categoria: 'senalizacion',
  w: CELDA.W,
  h: CELDA.H,
  anchors: { top: { x: AX, y: 0 }, bottom: { x: AX, y: 50 } },
  render(o) {
    const el = idCarga(o);
    const { color, funcion } = leerRotuloLampara(o.rotulo);
    const attrs: Properties = {};
    if (el) attrs['dataLoad'] = el;
    if (color) attrs['dataColor'] = color;
    const texto = [color ? COLORES_LAMPARA[color] : '', funcion ?? ''].filter(Boolean).join(' · ');
    const rayos = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([sx = 0, sy = 0]) => linea(AX + sx * 12, CY + sy * 12, AX + sx * 16, CY + sy * 16, 'iec-ray'));
    return raiz('lampara', o, attrs, [
      linea(AX, 0, AX, CY - 14, 'iec-w iec-a'),
      circulo(AX, CY, 14, 'iec-w iec-bulb'),
      linea(AX - 10, CY - 10, AX + 10, CY + 10, 'iec-w'),
      linea(AX + 10, CY - 10, AX - 10, CY + 10, 'iec-w'),
      linea(AX, CY + 14, AX, 50, 'iec-w iec-b'),
      grupo({ className: ['iec-rays'] }, rayos),
      ...bornes(o, AX - 18, 9, AX - 18, 49, ['X1', 'X2']),
      o.tag ? designacion(AX + DX_TAG, CY + 4, o.tag) : null,
      texto ? rotuloTxt(AX + DX_TAG, CY + 17, texto) : null,
    ]);
  },
};

export default def;
