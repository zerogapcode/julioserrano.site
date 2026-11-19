/**
 * Barajado determinista (igual en el build y en el navegador: sin desajustes al hidratar).
 * Semilla = «<leccionId>:<preguntaId>» + número de intento («Reintentar» suma 1 y re-baraja).
 */

/** Hash FNV-1a de 32 bits. */
export function hash32(texto: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Generador mulberry32: devuelve números en [0, 1). */
export function generador(semilla: number): () => number {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Permutación de 0…n-1 (posición → índice original), Fisher-Yates con semilla.
 * `evitarIdentidad`: si sale el orden original, se rota una posición (para «ordenar» y «relacionar»,
 * donde el orden original es la respuesta).
 */
export function permutacion(n: number, semilla: string, intento = 0, evitarIdentidad = false): number[] {
  const r = generador(hash32(`${semilla}#${intento}`));
  const p = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [p[i], p[j]] = [p[j]!, p[i]!];
  }
  if (evitarIdentidad && n > 1 && p.every((v, i) => v === i)) p.push(p.shift()!);
  return p;
}

/** Copia barajada de `xs`. */
export function barajar<T>(xs: readonly T[], semilla: string, intento = 0, evitarIdentidad = false): T[] {
  return permutacion(xs.length, semilla, intento, evitarIdentidad).map((i) => xs[i]!);
}

/** Semilla estable de una pregunta: incluye la lección para que «p01» no se baraje igual en todo el curso. */
export const semillaPregunta = (leccionId: string, preguntaId: string): string => `${leccionId}:${preguntaId}`;

/**
 * Orden de presentación según el tipo de pregunta (política única para build y navegador):
 * opciones y candidatos se barajan; «ordenar» y «relacionar» (columna derecha) se barajan sin dejar
 * el orden correcto; el resto no se baraja.
 * `previo` (al reintentar): si el nuevo orden coincide con el que había, se prueba otra sub-semilla
 * (determinista) para que el cambio se note (n > 2).
 */
export function ordenPara(tipo: string, n: number, semilla: string, intento = 0, previo?: readonly number[]): number[] {
  if (tipo === 'verdadero-falso' || tipo === 'numerica') return Array.from({ length: n }, (_, i) => i);
  const ev = tipo === 'ordenar' || tipo === 'relacionar';
  let p = permutacion(n, semilla, intento, ev);
  for (let k = 1; previo && n > 2 && k < 20 && p.join() === previo.join(); k++) p = permutacion(n, `${semilla}~${k}`, intento, ev);
  return p;
}
