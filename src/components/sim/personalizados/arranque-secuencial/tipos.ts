/**
 * Datos que el build (Simulador.astro) deja en <script type="application/json"> para <sim-secuencial>.
 * Solo tipos: no añade código al navegador.
 */
import type { EscenarioCliente, FallaCliente, ModoSim, VarianteCliente } from '../../datos.ts';
import type { Ramal } from '../../../../lib/sims/arranque-secuencial/linea.ts';

export interface ConfigSecuencial {
  id: string;
  codigo: string;
  titulo: string;
  compacto: boolean;
  modos: ModoSim[];
  /** Circuitos del modo libre (el primero es el principal; guiado y diagnóstico usan solo ese). */
  variantes: VarianteCliente[];
  /** Circuitos realmente cableados de las fallas de diseño (índice = FallaCliente.cableado). */
  cableados: VarianteCliente[];
  fallas: FallaCliente[];
  escenarios: EscenarioCliente[];
  /** Designaciones del ramal del segundo motor (-Q2, -K2, -F5, -M2). */
  ramal: Ramal;
}
