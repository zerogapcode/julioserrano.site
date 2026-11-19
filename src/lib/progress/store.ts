/**
 * Progreso del alumno: store puro con almacenamiento inyectado.
 *
 * - Toda lectura/escritura del almacenamiento va en try/catch; si falla (modo privado, cuota llena,
 *   almacenamiento bloqueado o `storage = null`) el store sigue funcionando en memoria.
 * - Cada cambio relee primero el almacenamiento (leer‑modificar‑escribir) para no pisar lo que otra
 *   pestaña acaba de guardar; `sincronizar(evento storage)` aplica los cambios de otras pestañas.
 * - Lo que viene del almacenamiento o de un archivo importado se migra (`migrate.ts`) y se sanea (`datos.ts`).
 */
import { clonar, combinar, esObj, esPractica, idValido, recortar, sanear, urlValida, vacio } from './datos.ts';
import { migrar } from './migrate.ts';
import { CLAVE, CLAVE_RESPALDO, MAX_IMPORTAR, SITIO } from './tipos.ts';
import type {
  AlmacenProgreso, LeccionProgreso, ProgresoV1, ResultadoQuiz, Visita,
} from './tipos.ts';

export * from './tipos.ts';
export { combinar, combinarSimulador, esPractica, idValido, sanear, urlValida, vacio } from './datos.ts';
export { PREFIJO_SIMULADOR, aplicarRenombres, migrar, renombresDesdeRedirects } from './migrate.ts';

export interface OpcionesStore {
  /** Clave de almacenamiento (por defecto CLAVE). */
  clave?: string;
  /** Claves de versiones anteriores que se leen una vez si la actual está vacía. */
  anteriores?: readonly string[];
  /**
   * Transformación aplicada a lo que se lee del almacenamiento, p. ej. ids renombrados:
   * `{ renombrar: (p) => aplicarRenombres(p, renombresDesdeRedirects(redirects)) }`.
   * Es una función (y no un mapa) para que el script de cada página no cargue ese código si no se usa.
   */
  renombrar?: (p: ProgresoV1) => ProgresoV1;
}

export type ModoImportar = 'reemplazar' | 'combinar';

export type ResultadoImportacion =
  | { ok: true; datos: ProgresoV1; descartados: number }
  | { ok: false; error: string };

export interface ProgresoStore {
  /** false si el almacenamiento falló o no existe: el progreso solo dura mientras la pestaña esté abierta. */
  readonly persistente: boolean;
  /** Estado actual (no lo mutes). */
  leer(): Readonly<ProgresoV1>;
  /** Entrada de una lección o práctica. */
  entrada(id: string): Readonly<LeccionProgreso> | undefined;
  completada(id: string): boolean;
  contarCompletadas(ids: readonly string[]): number;
  /** Registra la visita (primera fecha) y la fija como `ultima`. */
  registrarVisita(v: Visita): boolean;
  /** true marca (conserva la fecha si ya estaba), false desmarca. */
  marcarCompletada(id: string, valor?: boolean): boolean;
  /** Suma un intento, guarda el mejor puntaje y, si `aprobado`, marca la lección completada. */
  registrarQuiz(r: ResultadoQuiz): boolean;
  registrarDiagnostico(simulador: string, acierto: boolean): boolean;
  /** JSON legible para descargar (incluye `sitio` y `exportado`). */
  exportar(): string;
  /** Sustituye el estado por `f(estado recién releído)` y lo guarda. Lo usa `importar`. */
  transformar(f: (actual: Readonly<ProgresoV1>) => ProgresoV1): void;
  reiniciar(): void;
  /** Relee el almacenamiento; true si el estado cambió. */
  recargar(): boolean;
  /** Para el evento `storage` de window: true si el estado cambió. */
  sincronizar(e: { key: string | null }): boolean;
}

const MENSAJES = {
  grande: 'El archivo es demasiado grande para ser un progreso (máximo 1 MB).',
  json: 'El archivo no es un JSON válido.',
  formato: 'El archivo no contiene un progreso de este sitio.',
  version: 'La versión del archivo de progreso no es compatible.',
  futura: 'El archivo viene de una versión más nueva del sitio. Recarga la página e inténtalo de nuevo.',
} as const;

/** Valida un JSON de progreso (exportado por este sitio) sin tocar el almacenamiento. */
export function validarImportacion(json: string, renombrar: (p: ProgresoV1) => ProgresoV1 = (p) => p): ResultadoImportacion {
  if (typeof json !== 'string' || json.length > MAX_IMPORTAR) return { ok: false, error: MENSAJES.grande };
  let x: unknown;
  try {
    x = JSON.parse(json);
  } catch {
    return { ok: false, error: MENSAJES.json };
  }
  if (!esObj(x) || !esObj(x['lecciones']) || (x['sitio'] !== undefined && x['sitio'] !== SITIO)) {
    return { ok: false, error: MENSAJES.formato };
  }
  const m = migrar(x);
  if (!m.ok) return { ok: false, error: MENSAJES[m.error] };
  const s = sanear(m.datos);
  if (!s) return { ok: false, error: MENSAJES.formato };
  return { ok: true, datos: renombrar(s.datos), descartados: s.descartados };
}

/**
 * Importa un JSON exportado. «reemplazar» descarta lo local; «combinar» une ambos sin perder nada
 * (primera visita, primera compleción, mejor puntaje). Si el archivo no es válido no cambia nada.
 */
export function importar(
  store: ProgresoStore,
  json: string,
  modo: ModoImportar = 'reemplazar',
  renombrar?: (p: ProgresoV1) => ProgresoV1,
): ResultadoImportacion {
  const r = validarImportacion(json, renombrar);
  if (r.ok) store.transformar((p) => (modo === 'combinar' ? combinar(p, r.datos) : clonar(r.datos)));
  return r;
}

const redondear = (x: number) => Math.round(x * 1e4) / 1e4;

export function createStore(
  storage: AlmacenProgreso | null,
  now: () => string = () => new Date().toISOString(),
  opciones: OpcionesStore = {},
): ProgresoStore {
  const clave = opciones.clave ?? CLAVE;
  let estado = vacio();
  /** Último texto leído o escrito con éxito en `clave` (undefined = nunca leído). */
  let crudo: string | null | undefined;
  let ok = storage !== null;

  const leerItem = (k: string): string | null | undefined => {
    if (!storage) return undefined;
    try {
      return storage.getItem(k);
    } catch {
      ok = false;
      return undefined;
    }
  };
  const escribir = (k: string, v: string | null): boolean => {
    if (!storage) return false;
    try {
      if (v === null) storage.removeItem(k);
      else storage.setItem(k, v);
      return (ok = true);
    } catch {
      return (ok = false);
    }
  };
  const persistir = (p: ProgresoV1) => {
    const t = JSON.stringify(p);
    if (escribir(clave, t)) crudo = t;
  };
  const interpretar = (t: string): ProgresoV1 | null => {
    try {
      const m = migrar(JSON.parse(t));
      const s = m.ok ? sanear(m.datos) : null;
      return s ? (opciones.renombrar ? opciones.renombrar(s.datos) : s.datos) : null;
    } catch {
      return null;
    }
  };

  function recargar(): boolean {
    const t = leerItem(clave);
    if (t === undefined || t === crudo) return false;
    crudo = t;
    let nuevo: ProgresoV1 | null = null;
    if (t !== null) {
      nuevo = interpretar(t);
      if (!nuevo) escribir(CLAVE_RESPALDO, t); // ilegible: se respalda antes de que una escritura lo pise
    } else {
      for (const k of opciones.anteriores ?? []) {
        const a = leerItem(k);
        nuevo = a ? interpretar(a) : null;
        if (nuevo) {
          persistir(nuevo);
          if (crudo) escribir(k, null); // ya copiado a la clave actual: un «reiniciar» no lo resucita
          break;
        }
      }
    }
    nuevo ??= vacio();
    const cambio = JSON.stringify(nuevo) !== JSON.stringify(estado);
    estado = nuevo;
    return cambio;
  }

  /** Leer‑modificar‑escribir. `f` devuelve false si no hay nada que cambiar. */
  function mutar(f: (p: ProgresoV1) => boolean): boolean {
    recargar();
    const p = clonar(estado);
    if (!f(p)) return false;
    estado = p;
    persistir(p);
    return true;
  }

  const mapa = (p: ProgresoV1, id: string): Record<string, LeccionProgreso> =>
    esPractica(id) ? (p.practicas ??= {}) : p.lecciones;
  const entrada = (id: string) => (esPractica(id) ? estado.practicas?.[id] : estado.lecciones[id]);
  const completada = (id: string) => !!entrada(id)?.completada;

  // Detecta almacenamiento que lee pero no escribe (Safari privado antiguo, cuota 0).
  if (escribir('js:progreso:prueba', '1')) escribir('js:progreso:prueba', null);
  recargar();

  return {
    get persistente() {
      return ok;
    },
    leer: () => estado,
    entrada,
    completada,
    contarCompletadas: (ids) => ids.filter(completada).length,

    registrarVisita: ({ id, url, titulo }) =>
      mutar((p) => {
        if (!idValido(id) || !urlValida(url)) return false;
        const at = now();
        const m = mapa(p, id);
        m[id] ??= { visitada: at };
        p.ultima = { id, url, titulo: recortar(String(titulo)) || id, at };
        return true;
      }),

    marcarCompletada: (id, valor = true) =>
      mutar((p) => {
        if (!idValido(id)) return false;
        const m = mapa(p, id);
        const e = m[id];
        if (!valor) {
          if (!e?.completada) return false;
          delete e.completada;
          return true;
        }
        if (e?.completada) return false;
        const at = now();
        m[id] = { ...(e ?? { visitada: at }), completada: at };
        return true;
      }),

    registrarQuiz: (r) =>
      mutar((p) => {
        const id = r?.leccionId;
        const correctas = r?.correctas;
        const total = r?.total;
        if (!idValido(id) || esPractica(id) || !Number.isInteger(total) || total < 1
          || !Number.isInteger(correctas) || correctas < 0 || correctas > total) return false;
        const puntaje = typeof r.puntaje === 'number' && r.puntaje >= 0 && r.puntaje <= 1 ? r.puntaje : correctas / total;
        const at = now();
        const e = (p.lecciones[id] ??= { visitada: at });
        e.quiz = { mejor: redondear(Math.max(e.quiz?.mejor ?? 0, puntaje)), intentos: (e.quiz?.intentos ?? 0) + 1, ultima: at };
        if (r.aprobado === true) e.completada ??= at;
        return true;
      }),

    registrarDiagnostico: (simulador, acierto) =>
      mutar((p) => {
        if (!idValido(simulador)) return false;
        const s = ((p.simuladores ??= {})[simulador] ??= { diagnosticos: 0, aciertos: 0 });
        s.diagnosticos++;
        if (acierto === true) s.aciertos++;
        return true;
      }),

    exportar: () => {
      recargar();
      return JSON.stringify({ sitio: SITIO, exportado: now(), ...estado }, null, 2);
    },

    transformar: (f) => {
      recargar();
      persistir((estado = f(estado)));
    },

    reiniciar: () => {
      estado = vacio();
      if (escribir(clave, null)) crudo = null;
    },

    recargar,
    sincronizar: (e) => (e.key === null || e.key === clave ? recargar() : false),
  };
}
