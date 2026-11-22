/**
 * Migración del progreso guardado: versiones del formato y ids renombrados. Puro.
 *
 * Para crear la versión 2: añade `MIGRACIONES[1]` (v1 → v2), sube VERSION en tipos.ts, cambia CLAVE a
 * 'js:progreso:v2' y pasa 'js:progreso:v1' en `opciones.anteriores` de createStore para que se lea una vez.
 */
import { combinarEntrada, combinarSimulador, esObj, esPractica, idValido } from './datos.ts';
import { VERSION } from './tipos.ts';
import type { ProgresoV1 } from './tipos.ts';

type Obj = Record<string, unknown>;

/** `MIGRACIONES[n]` convierte datos de la versión n en la n + 1. */
export const MIGRACIONES: Readonly<Record<number, (d: Obj) => Obj>> = {
  /** v0: datos sin campo `v` (borradores del formato con `lecciones` suelto). Solo se fija la versión. */
  0: (d) => ({ ...d, v: 1 }),
};

export type ErrorMigracion = 'formato' | 'version' | 'futura';
export type ResultadoMigracion = { ok: true; datos: Obj } | { ok: false; error: ErrorMigracion };

/** Lleva cualquier versión conocida hasta `hasta` (por defecto, la actual). No valida el contenido: eso lo hace `sanear`. */
export function migrar(entrada: unknown, hasta: number = VERSION): ResultadoMigracion {
  if (!esObj(entrada)) return { ok: false, error: 'formato' };
  let v = entrada['v'] ?? 0;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) return { ok: false, error: 'version' };
  if (v > hasta) return { ok: false, error: 'futura' };
  let d: Obj = entrada;
  while (v < hasta) {
    const paso = MIGRACIONES[v];
    if (!paso) return { ok: false, error: 'version' };
    d = paso(d);
    v++;
    d = { ...d, v };
  }
  return { ok: true, datos: d };
}

/**
 * Prefijo de los renombres de simuladores en el mapa de renombres: `{ 'simulador:viejo': 'simulador:nuevo' }`.
 * Los ids de progreso nunca llevan «:», así que no se confunden con lecciones ni prácticas.
 */
export const PREFIJO_SIMULADOR = 'simulador:';

/**
 * Sigue cadenas de renombres (a→b, b→c ⇒ a→c) sin caer en ciclos. Con `prefijo`, busca `prefijo + id`
 * y solo acepta destinos con el mismo prefijo; si el destino no es un id válido, conserva `id`.
 */
function destino(id: string, renombres: Readonly<Record<string, string>>, prefijo = ''): string {
  let actual = prefijo + id;
  for (let i = 0; i < 10 && Object.hasOwn(renombres, actual); i++) actual = renombres[actual]!;
  if (!actual.startsWith(prefijo)) return id;
  const n = actual.slice(prefijo.length);
  return idValido(n) ? n : id;
}

/**
 * Aplica renombres de ids (anterior → nuevo) a lecciones, prácticas, `ultima` y simuladores
 * (estos con PREFIJO_SIMULADOR en ambos lados). Si existen ambos ids, se combinan sin perder
 * compleciones ni puntajes; en simuladores queda el registro con más diagnósticos (como en `combinar`).
 */
export function aplicarRenombres(p: ProgresoV1, renombres?: Readonly<Record<string, string>>): ProgresoV1 {
  if (!renombres || !Object.keys(renombres).length) return p;
  const r: ProgresoV1 = { ...p, lecciones: {} };
  const mover = <T extends ProgresoV1['lecciones'][string]>(origen: Record<string, T>, dest: Record<string, T>) => {
    for (const [id, e] of Object.entries(origen)) {
      const n = destino(id, renombres);
      dest[n] = dest[n] ? (combinarEntrada(dest[n], e) as T) : e;
    }
  };
  mover(p.lecciones, r.lecciones);
  if (p.practicas) mover(p.practicas, (r.practicas = {}));
  if (p.simuladores) {
    const sims: NonNullable<ProgresoV1['simuladores']> = (r.simuladores = {});
    for (const [id, s] of Object.entries(p.simuladores)) {
      const n = destino(id, renombres, PREFIJO_SIMULADOR);
      sims[n] = sims[n] ? combinarSimulador(sims[n], s) : s;
    }
  }
  if (p.ultima) {
    const n = destino(p.ultima.id, renombres);
    if (n !== p.ultima.id) {
      const url = esPractica(n) ? `/practicas/${n}/` : `/cursos/${n}/`;
      r.ultima = { ...p.ultima, id: n, url };
    }
  }
  return r;
}

type Redireccion = string | { destination: string; status?: number };
const RE_LECCION = /^\/cursos\/([a-z0-9-]+)\/([a-z0-9-]+)\/?$/;
const RE_PRACTICA = /^\/practicas\/(p\d\d-[a-z0-9-]+)\/?$/;
const RE_SIMULADOR = /^\/simuladores\/([a-z0-9-]+)\/?$/;

/** Clave de renombre de una ruta: «modulo/leccion», «pNN-slug», «simulador:slug» o null. */
const idDeRuta = (ruta: string): string | null => {
  const l = RE_LECCION.exec(ruta);
  if (l && l[2] !== 'ejercicios') return `${l[1]}/${l[2]}`;
  const s = RE_SIMULADOR.exec(ruta);
  if (s) return PREFIJO_SIMULADOR + s[1];
  return RE_PRACTICA.exec(ruta)?.[1] ?? null;
};

/**
 * Convierte el mapa de redirecciones de Astro (src/data/redirects.json: «/cursos/a/b/» → «/cursos/a/c/»)
 * en renombres de ids de progreso ({ 'a/b': 'a/c' }). Las de simuladores («/simuladores/x/» → «/simuladores/y/»)
 * dan `{ 'simulador:x': 'simulador:y' }`. Ignora el resto y las que cambian de tipo (lección → simulador).
 */
export function renombresDesdeRedirects(redirects: Readonly<Record<string, Redireccion>>): Record<string, string> {
  const r: Record<string, string> = {};
  for (const [desde, hacia] of Object.entries(redirects)) {
    const a = idDeRuta(desde);
    const b = idDeRuta(typeof hacia === 'string' ? hacia : hacia.destination);
    if (a && b && a !== b && a.startsWith(PREFIJO_SIMULADOR) === b.startsWith(PREFIJO_SIMULADOR)) r[a] = b;
  }
  return r;
}
