/**
 * Tipos y constantes del progreso del alumno (solo cliente, localStorage).
 * Puro: sin APIs del navegador.
 */

/** Clave de localStorage. La versión va en la clave y también dentro de los datos (`v`). */
export const CLAVE = 'js:progreso:v1';
/** Copia del último contenido ilegible encontrado en CLAVE (nunca se pierde un progreso dañado sin respaldo). */
export const CLAVE_RESPALDO = 'js:progreso:respaldo';
export const VERSION = 1;
/** Marca del archivo exportado. */
export const SITIO = 'julioserrano.site';
/** Tamaño máximo de un archivo importado (caracteres). */
export const MAX_IMPORTAR = 1_000_000;

export interface QuizProgreso {
  /** Mejor puntaje obtenido, fracción 0–1. */
  mejor: number;
  intentos: number;
  /** Fecha ISO del último intento. */
  ultima: string;
}

export interface LeccionProgreso {
  /** Fecha ISO de la primera visita. */
  visitada: string;
  /** Fecha ISO en que se completó (ausente = pendiente). */
  completada?: string;
  quiz?: QuizProgreso;
}

export interface PracticaProgreso {
  visitada: string;
  completada?: string;
}

export interface SimuladorProgreso {
  /** Diagnósticos de falla respondidos. */
  diagnosticos: number;
  /** De ellos, acertados. */
  aciertos: number;
}

export interface UltimaVisita {
  id: string;
  /** Ruta del sitio («/cursos/…/»); nunca una URL absoluta. */
  url: string;
  titulo: string;
  /** Fecha ISO. */
  at: string;
}

export interface ProgresoV1 {
  v: 1;
  /** Clave: id de lección «<modulo>/<leccion>». */
  lecciones: Record<string, LeccionProgreso>;
  /** Clave: id de práctica «pNN-<slug>». */
  practicas?: Record<string, PracticaProgreso>;
  /** Clave: slug del simulador. */
  simuladores?: Record<string, SimuladorProgreso>;
  ultima?: UltimaVisita;
}

/** Detalle del evento `progreso:quiz`. */
export interface ResultadoQuiz {
  leccionId: string;
  correctas: number;
  total: number;
  /** Fracción 0–1. Si falta o no es válida se usa correctas/total. */
  puntaje?: number;
  aprobado: boolean;
}

/** Detalle del evento `progreso:diagnostico`. */
export interface ResultadoDiagnostico {
  simulador: string;
  acierto: boolean;
}

export interface Visita {
  id: string;
  url: string;
  titulo: string;
}

/** Almacenamiento mínimo que necesita el store (window.localStorage cumple). */
export interface AlmacenProgreso {
  getItem(clave: string): string | null;
  setItem(clave: string, valor: string): void;
  removeItem(clave: string): void;
}
