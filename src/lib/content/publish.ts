/**
 * Reglas de publicación y RETENCIÓN (decisión del dueño, 2026-11-18):
 *  - estado «borrador» → no se publica (aparece como «Próximamente»).
 *  - lecciones, prácticas, fichas, casos y páginas con alguna marca <Revision> de tipo
 *    seguridad/medico/legal, severidad alta y estado ≠ aprobado → RETENIDAS (no se publican).
 *  - calculadoras que usan alguna tabla con verificado:false → RETENIDAS.
 *  - MOSTRAR_RETENIDO=1 (npm run revisar) publica todo, con aviso, para la revisión del dueño.
 */
import { extraerRevisiones, retiene } from './revisiones.ts';

export const mostrarTodo = (): boolean => {
  try {
    return (import.meta as any).env?.MOSTRAR_RETENIDO === '1' || (globalThis as any).process?.env?.MOSTRAR_RETENIDO === '1';
  } catch {
    return false;
  }
};

interface EntradaConCuerpo {
  body?: string;
  data: { estado: string };
}

export function retenidaPorRevision(e: EntradaConCuerpo): boolean {
  return extraerRevisiones(e.body).some(retiene);
}

export function esPublica(e: EntradaConCuerpo): boolean {
  if (e.data.estado === 'borrador') return false;
  if (mostrarTodo()) return true;
  return !retenidaPorRevision(e);
}

export function calculadoraPublica(
  e: { data: { estado: string; tablas: string[] } },
  tablas: Map<string, { verificado: boolean }>,
): boolean {
  if (e.data.estado === 'borrador') return false;
  if (mostrarTodo()) return true;
  return e.data.tablas.every((t) => tablas.get(t)?.verificado === true);
}

/** Motivo legible de la retención (para /revision/ y el aviso en modo revisar). */
export function motivoRetencion(e: EntradaConCuerpo): string[] {
  return extraerRevisiones(e.body)
    .filter(retiene)
    .map((r) => `${r.id} (${r.tipo}, ${r.severidad})`);
}
