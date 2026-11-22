/** Datos que <sim-estrella-triangulo> recibe del build (JSON en <script type="application/json">). */
import type { FaultKind, Netlist } from '../../../../lib/ladder/types.ts';

export type { EtapaET } from '../../../../lib/sims/estrella-triangulo/modelo.ts';

export type ModoET = 'libre' | 'guiado' | 'diagnostico';
export type NivelET = 'basico' | 'intermedio' | 'avanzado';

export interface FallaET {
  id: string;
  nivel: NivelET;
  tipo: FaultKind;
  objetivo: string;
  /** «-K4: bobina abierta» (para las listas). */
  etiqueta: string;
  sintoma: string;
  explicacion: string;
  medicionClave?: string;
}

export interface PasoET {
  accion: string;
  espera: Record<string, boolean | string | number>;
  texto?: string;
}

export interface EscenarioET {
  id: string;
  titulo: string;
  pasos: PasoET[];
}

export interface ConfigET {
  id: string;
  codigo: string;
  titulo: string;
  compacto: boolean;
  modos: ModoET[];
  netlist: Netlist;
  fallas: FallaET[];
  escenarios: EscenarioET[];
}
