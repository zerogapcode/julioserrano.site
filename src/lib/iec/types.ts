/**
 * CONTRATO de la biblioteca de símbolos IEC 60617 (congelado en la fase 0).
 * Cada símbolo vive en src/lib/iec/symbols/<id>.ts y exporta `default` un SymbolDef.
 * Se descubren con import.meta.glob — no hay registro compartido que editar.
 *
 * Geometría: rejilla GRID = 5 px de viewBox. Los conductores se dibujan en vertical
 * (L1 arriba, N abajo). Colores: NUNCA hex; solo clases (`iec-…`) y variables CSS
 * definidas en src/styles/iec.css (--wire, --wire-live, --wire-fault, --ink, --term).
 */
import type { Element as HastElement } from 'hast';

export const GRID = 5;

export interface Pt {
  x: number;
  y: number;
}

export type Actuador = 'pulsar' | 'termico' | 'seta' | 'girar' | 'temporizado-on' | 'temporizado-off' | 'mecanico' | 'flotador' | 'presion' | 'ninguno';

export interface RenderOpts {
  /** Origen (esquina superior izquierda de la caja del símbolo) en px de viewBox. */
  x: number;
  y: number;
  /** Designación sin guion: «K1» (se muestra «-K1»). */
  tag?: string;
  /** Números de borne [superior, inferior], p. ej. ['13','14'] o ['A1','A2']. */
  terms?: [string, string];
  /** Identificador de elemento para estados y fallas: «K1:13-14», «K1» (bobina), «F3». */
  elId?: string;
  actuador?: Actuador;
  /** Texto adicional (color de lámpara «verde», «Marcha»…). */
  rotulo?: string;
}

export interface SymbolDef {
  /** 'contacto-na', 'contacto-nc', 'bobina', 'lampara', 'fusible', 'motor-3f', … */
  id: string;
  /** Identificador de la base IEC 60617 (S00…) — a verificar por el dueño. */
  iec?: string;
  /** Nombre en español para /recursos/simbologia/. */
  nombre: string;
  /** Descripción corta (1 frase). */
  descripcion: string;
  /** Categoría para la página de simbología. */
  categoria: 'contactos' | 'mando' | 'bobinas' | 'proteccion' | 'senalizacion' | 'potencia' | 'maquinas' | 'medida' | 'varios';
  /** Tamaño en unidades de rejilla (contactos 6×6 = 30 px). */
  w: number;
  h: number;
  /** Puntos de conexión en px RELATIVOS al origen. */
  anchors: { top: Pt; bottom: Pt; left?: Pt; right?: Pt };
  /** Devuelve un <g> hast con clases `iec-…` y data-el / data-load cuando corresponda. */
  render(o: RenderOpts): HastElement;
}
