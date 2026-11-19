/**
 * Validación, saneamiento y combinación de datos de progreso. Puro.
 * Todo lo que entra desde localStorage o desde un archivo importado pasa por `sanear`.
 */
import type {
  LeccionProgreso, PracticaProgreso, ProgresoV1, QuizProgreso, SimuladorProgreso, UltimaVisita,
} from './tipos.ts';

type Obj = Record<string, unknown>;

export const esObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);

/** id de lección «modulo/leccion», id de práctica «p10-slug» o slug de simulador. Rechaza «__proto__» y similares. */
const RE_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)?$/;
export const idValido = (id: unknown): id is string => typeof id === 'string' && id.length <= 160 && RE_ID.test(id);

/** Las prácticas («p10-arranque-directo») se guardan en `practicas`; todo lo demás, en `lecciones`. */
export const esPractica = (id: string): boolean => /^p\d\d-/.test(id);

/** Solo rutas internas («/cursos/x/y/»): nada de «//dominio», «javascript:» ni espacios. */
export const urlValida = (u: unknown): u is string =>
  typeof u === 'string' && u.length <= 300 && /^\/(?![/\\])[^\s<>"'`\\]*$/.test(u);

export const fechaValida = (s: unknown): s is string =>
  typeof s === 'string' && s.length >= 4 && s.length <= 40 && !Number.isNaN(Date.parse(s));

const entero = (n: unknown, max = 1e6): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= max;

export const recortar = (s: string, max = 200): string => s.replace(/\s+/g, ' ').trim().slice(0, max);

export const vacio = (): ProgresoV1 => ({ v: 1, lecciones: {} });

export const clonar = (p: ProgresoV1): ProgresoV1 => JSON.parse(JSON.stringify(p)) as ProgresoV1;

/** La más antigua (a) o la más reciente (b) de dos fechas ISO opcionales. */
const fecha = (a: string | undefined, b: string | undefined, reciente: boolean): string | undefined => {
  if (!a) return b;
  if (!b) return a;
  return (Date.parse(b) > Date.parse(a)) === reciente ? b : a;
};

function sanearQuiz(x: unknown): QuizProgreso | null {
  if (!esObj(x)) return null;
  const { mejor, intentos, ultima } = x;
  if (typeof mejor !== 'number' || !(mejor >= 0 && mejor <= 1) || !entero(intentos) || intentos < 1 || !fechaValida(ultima)) return null;
  return { mejor, intentos, ultima };
}

/** Entrada de lección o práctica. `null` si no tiene ninguna fecha utilizable. */
function sanearEntrada(x: unknown, conQuiz: boolean, cuenta: { n: number }): LeccionProgreso | null {
  if (!esObj(x)) return null;
  const quiz = conQuiz && x['quiz'] !== undefined ? sanearQuiz(x['quiz']) : null;
  if (conQuiz && x['quiz'] !== undefined && !quiz) cuenta.n++;
  const completada = fechaValida(x['completada']) ? x['completada'] : undefined;
  const visitada = fechaValida(x['visitada']) ? x['visitada'] : (completada ?? quiz?.ultima);
  if (!visitada) return null;
  const e: LeccionProgreso = { visitada };
  if (completada) e.completada = completada;
  if (quiz) e.quiz = quiz;
  return e;
}

function sanearMapa<T>(x: unknown, f: (v: unknown) => T | null, cuenta: { n: number }): Record<string, T> {
  const r: Record<string, T> = {};
  if (!esObj(x)) {
    if (x !== undefined) cuenta.n++;
    return r;
  }
  for (const [k, v] of Object.entries(x)) {
    const s = idValido(k) ? f(v) : null;
    if (s) r[k] = s;
    else cuenta.n++;
  }
  return r;
}

function sanearSimulador(x: unknown): SimuladorProgreso | null {
  if (!esObj(x)) return null;
  const { diagnosticos, aciertos } = x;
  if (!entero(diagnosticos) || !entero(aciertos) || aciertos > diagnosticos) return null;
  return { diagnosticos, aciertos };
}

function sanearUltima(x: unknown): UltimaVisita | null {
  if (!esObj(x)) return null;
  const { id, url, titulo, at } = x;
  if (!idValido(id) || !urlValida(url) || typeof titulo !== 'string' || !fechaValida(at)) return null;
  return { id, url, titulo: recortar(titulo) || id, at };
}

/**
 * Devuelve un ProgresoV1 limpio (solo campos conocidos y válidos) a partir de datos YA migrados a v1.
 * `descartados` cuenta las entradas eliminadas. `null` si no parece un progreso.
 */
export function sanear(x: unknown): { datos: ProgresoV1; descartados: number } | null {
  if (!esObj(x) || x['v'] !== 1 || !esObj(x['lecciones'])) return null;
  const cuenta = { n: 0 };
  const datos: ProgresoV1 = { v: 1, lecciones: sanearMapa(x['lecciones'], (v) => sanearEntrada(v, true, cuenta), cuenta) };
  const practicas = sanearMapa<PracticaProgreso>(x['practicas'], (v) => sanearEntrada(v, false, cuenta), cuenta);
  if (Object.keys(practicas).length) datos.practicas = practicas;
  const simuladores = sanearMapa(x['simuladores'], sanearSimulador, cuenta);
  if (Object.keys(simuladores).length) datos.simuladores = simuladores;
  if (x['ultima'] !== undefined) {
    const u = sanearUltima(x['ultima']);
    if (u) datos.ultima = u;
    else cuenta.n++;
  }
  return { datos, descartados: cuenta.n };
}

/** Une dos entradas de la misma lección: primera visita, primera compleción, mejor quiz. */
export function combinarEntrada(a: LeccionProgreso | undefined, b: LeccionProgreso | undefined): LeccionProgreso {
  if (!a || !b) return { ...(a ?? b)! };
  const e: LeccionProgreso = { visitada: fecha(a.visitada, b.visitada, false)! };
  const completada = fecha(a.completada, b.completada, false);
  if (completada) e.completada = completada;
  const qa = a.quiz;
  const qb = b.quiz;
  if (qa || qb) {
    e.quiz = qa && qb
      ? { mejor: Math.max(qa.mejor, qb.mejor), intentos: Math.max(qa.intentos, qb.intentos), ultima: fecha(qa.ultima, qb.ultima, true)! }
      : { ...(qa ?? qb)! };
  }
  return e;
}

/**
 * Une dos registros del mismo simulador: gana el que tiene más diagnósticos (a igualdad, más aciertos).
 * No se suman porque ambos pueden contar los mismos diagnósticos (archivo exportado desde aquí, otra pestaña).
 */
export function combinarSimulador(x: SimuladorProgreso | undefined, y: SimuladorProgreso | undefined): SimuladorProgreso {
  const gana = !x || (y && (y.diagnosticos > x.diagnosticos || (y.diagnosticos === x.diagnosticos && y.aciertos > x.aciertos))) ? y : x;
  return { ...gana! };
}

function combinarMapa<T>(a: Record<string, T> | undefined, b: Record<string, T> | undefined, f: (x: T | undefined, y: T | undefined) => T): Record<string, T> | undefined {
  if (!a && !b) return undefined;
  const r: Record<string, T> = {};
  for (const k of new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])) r[k] = f(a?.[k], b?.[k]);
  return r;
}

/** Combina dos progresos sin perder nada (útil al importar desde otro equipo). */
export function combinar(a: ProgresoV1, b: ProgresoV1): ProgresoV1 {
  const r: ProgresoV1 = { v: 1, lecciones: combinarMapa(a.lecciones, b.lecciones, combinarEntrada)! };
  const practicas = combinarMapa(a.practicas, b.practicas, combinarEntrada);
  if (practicas) r.practicas = practicas;
  const simuladores = combinarMapa(a.simuladores, b.simuladores, combinarSimulador);
  if (simuladores) r.simuladores = simuladores;
  const ultima = !a.ultima ? b.ultima : !b.ultima ? a.ultima : Date.parse(b.ultima.at) > Date.parse(a.ultima.at) ? b.ultima : a.ultima;
  if (ultima) r.ultima = ultima;
  return clonar(r);
}
