/**
 * Lectura de marcas <Revision …> directamente del cuerpo MDX (sin renderizar).
 * Lo usan: la regla de retención (publish.ts), la página /revision/ y scripts/informe-revisiones.ts.
 */
export const TIPOS_REVISION = ['normativa', 'tabla', 'seguridad', 'medico', 'legal', 'dato-local', 'fabricante'] as const;
export type TipoRevision = (typeof TIPOS_REVISION)[number];
export interface MarcaRevision {
  id: string;
  tipo: TipoRevision | string;
  severidad: 'baja' | 'media' | 'alta' | string;
  estado: 'pendiente' | 'corregido' | 'aprobado' | string;
  ref?: string | undefined;
  motivo?: string | undefined;
  confianza?: string | undefined;
  /** Texto marcado (primeros 400 caracteres, sin etiquetas). */
  extracto: string;
}

const ATTR = /([a-zA-Z]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|\{\s*["'`]([^"'`]*)["'`]\s*\})/g;

export function extraerRevisiones(cuerpo: string | undefined): MarcaRevision[] {
  if (!cuerpo) return [];
  const out: MarcaRevision[] = [];
  const re = /<Revision\b([^>]*?)>([\s\S]*?)<\/Revision>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(cuerpo))) {
    const attrs: Record<string, string> = {};
    let a: RegExpExecArray | null;
    ATTR.lastIndex = 0;
    while ((a = ATTR.exec(m[1] ?? ''))) attrs[a[1]!] = a[2] ?? a[3] ?? a[4] ?? '';
    out.push({
      id: attrs.id ?? '',
      tipo: attrs.tipo ?? '',
      severidad: attrs.severidad ?? 'media',
      estado: attrs.estado ?? 'pendiente',
      ref: attrs.ref,
      motivo: attrs.motivo,
      confianza: attrs.confianza,
      extracto: (m[2] ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 400),
    });
  }
  return out;
}

/** Una marca RETIENE la página si es de seguridad, médica o legal, severidad alta y no está aprobada. */
export const retiene = (r: MarcaRevision) =>
  ['seguridad', 'medico', 'legal'].includes(r.tipo) && r.severidad === 'alta' && r.estado !== 'aprobado';
