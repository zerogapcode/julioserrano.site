/**
 * Instancia única del store en el navegador (un módulo ES se evalúa una sola vez por página,
 * así que todo script que lo importe comparte el mismo estado).
 */
import { createStore } from '../../lib/progress/store.ts';
import type { ProgresoV1 } from '../../lib/progress/store.ts';

export type MotivoCambio =
  | 'visita' | 'completada' | 'quiz' | 'diagnostico' | 'importar' | 'reiniciar' | 'sincronizar';

export interface DetalleCambio {
  motivo: MotivoCambio;
  progreso: Readonly<ProgresoV1>;
}

function almacen(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null; // acceder a localStorage puede lanzar SecurityError
  }
}

export const progreso = createStore(almacen());

/** Avisa a toda la página: window `progreso:cambio` con detail { motivo, progreso }. */
export function emitir(motivo: MotivoCambio): void {
  window.dispatchEvent(new CustomEvent<DetalleCambio>('progreso:cambio', { detail: { motivo, progreso: progreso.leer() } }));
}
