/**
 * Marcado de una fila de la lista de cargas de C11. Lo usan el servidor (filas del ejemplo, con set:html)
 * y el navegador (botón «Añadir carga»), así las dos salen iguales. Sin APIs del navegador.
 * Los valores de la persona se escapan siempre.
 */
import { formatearNumero } from '../../../lib/markdown/numeros.ts';
import type { LetraCodigo } from '../../../lib/calc/respaldo-baterias-y-planta.ts';

export interface ValoresFila {
  nombre?: string | undefined;
  cantidad?: string | undefined;
  potencia?: string | undefined;
  fp?: string | undefined;
  horas?: string | undefined;
  motor?: boolean | undefined;
  hp?: string | undefined;
  letra?: string | undefined;
  multiplicador?: string | undefined;
}

export const CAMPOS_NUM_FILA = ['cantidad', 'potencia', 'fp', 'horas', 'hp', 'multiplicador'] as const;

export const INSIGNIA = '<span class="c11-rev">En revisión técnica</span>';

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Texto de la opción de una letra: «K: 8 a 8,99 kVA/HP». */
export function textoLetra(l: LetraCodigo): string {
  const f = (x: number): string => formatearNumero(x);
  if (l.max === null) return `${l.letra}: ${f(l.min)} kVA/HP o más`;
  if (l.min === 0) return `${l.letra}: hasta ${f(l.max)} kVA/HP`;
  return `${l.letra}: ${f(l.min)} a ${f(l.max)} kVA/HP`;
}

function campo(id: string, nombre: string, etiqueta: string, unidad: string, valor: string, modo: 'decimal' | 'numeric' = 'decimal'): string {
  return (
    `<div class="c11-campo"><label for="${id}-${nombre}">${etiqueta}</label>` +
    `<span class="c11-entrada"><input id="${id}-${nombre}" data-campo="${nombre}" type="text" inputmode="${modo}" autocomplete="off" spellcheck="false" value="${esc(valor)}" aria-describedby="${id}-${nombre}-e" />` +
    (unidad ? `<span class="c11-u" aria-hidden="true">${unidad}</span>` : '') +
    `</span><p class="c11-error" id="${id}-${nombre}-e" data-error="${nombre}"></p></div>`
  );
}

/**
 * Fila de carga.
 * @param n      número único (para los id; no se reutiliza al quitar filas)
 * @param pos    posición visible (1, 2, …)
 * @param v      valores iniciales (texto, como los escribe la persona)
 * @param letras filas de la Tabla 430.7(B) (de src/data/tablas, vía prepararDatos)
 * @param revision la tabla está sin verificar: muestra la insignia
 */
export function filaCargaHtml(n: number, pos: number, v: ValoresFila, letras: readonly LetraCodigo[], revision: boolean): string {
  const id = `c11-c${n}`;
  const motor = v.motor === true;
  const letra = (v.letra ?? '').trim().toUpperCase();
  const opciones =
    `<option value=""${letra ? '' : ' selected'}>No la sé (usar multiplicador)</option>` +
    letras.map((l) => `<option value="${esc(l.letra)}"${l.letra === letra ? ' selected' : ''}>${esc(textoLetra(l))}</option>`).join('');
  return (
    `<fieldset class="c11-carga" data-fila="${n}">` +
    `<legend>Carga <span data-pos>${pos}</span></legend>` +
    `<div class="c11-campos">` +
    `<div class="c11-campo c11-nombre"><label for="${id}-nombre">Descripción</label>` +
    `<span class="c11-entrada"><input id="${id}-nombre" data-campo="nombre" type="text" autocomplete="off" maxlength="60" value="${esc(v.nombre ?? '')}" /></span></div>` +
    campo(id, 'cantidad', 'Cantidad', '', v.cantidad ?? '', 'numeric') +
    campo(id, 'potencia', 'Potencia de cada una', 'W', v.potencia ?? '') +
    campo(id, 'fp', 'Factor de potencia', 'FP', v.fp ?? '') +
    campo(id, 'horas', 'Horas de uso en el corte', 'h', v.horas ?? '') +
    `</div>` +
    `<label class="c11-chk"><input type="checkbox" data-campo="motor"${motor ? ' checked' : ''} /> Es un motor (bomba, compresor, nevera…)</label>` +
    `<div class="c11-motor c11-campos" data-motor${motor ? '' : ' hidden'}>` +
    campo(id, 'hp', 'Potencia del motor', 'HP', v.hp ?? '') +
    `<div class="c11-campo"><label for="${id}-letra">Letra de código</label>` +
    `<span class="c11-entrada"><select id="${id}-letra" data-campo="letra" class="c11-sel" aria-describedby="${id}-letra-a ${id}-letra-e">${opciones}</select></span>` +
    `<p class="c11-ayuda" id="${id}-letra-a">De la placa. Rangos de la Tabla 430.7(B)${revision ? ` ${INSIGNIA}` : ''}</p>` +
    `<p class="c11-error" id="${id}-letra-e" data-error="letra"></p></div>` +
    `<div class="c11-mult" data-mult${letra ? ' hidden' : ''}>` +
    campo(id, 'multiplicador', 'Multiplicador de arranque', '×', v.multiplicador ?? '') +
    `</div>` +
    `</div>` +
    `<button type="button" class="btn c11-quitar" data-accion="quitar" aria-label="Quitar la carga ${pos}">Quitar</button>` +
    `</fieldset>`
  );
}
