/**
 * Datos que el build (Simulador.astro) deja en <script type="application/json"> para el custom element
 * <sim-bomba-nivel> (elemento.ts). Puro: sin APIs del navegador.
 */
import type { FaultKind, Netlist } from '../../../../lib/ladder/types.ts';
import type { Instalacion } from '../../../../lib/sims/control-de-bomba-por-nivel/circuitos.ts';

export type ModoBomba = 'libre' | 'guiado' | 'diagnostico';
export type NivelFalla = 'basico' | 'intermedio' | 'avanzado';

export interface FallaBomba {
  id: string;
  nivel: NivelFalla;
  tipo: FaultKind;
  objetivo: string;
  /** Texto de la opción en «¿Cuál es la causa?». */
  etiqueta: string;
  sintoma: string;
  explicacion: string;
  medicionClave?: string;
}

export interface EscenarioBomba {
  id: string;
  titulo: string;
  pasos: { accion: string; espera: Record<string, boolean | string | number>; texto?: string }[];
}

export interface ConfigBomba {
  id: string;
  codigo: string;
  compacto: boolean;
  modos: ModoBomba[];
  netlists: Record<Instalacion, Netlist>;
  fallas: FallaBomba[];
  escenarios: EscenarioBomba[];
}
