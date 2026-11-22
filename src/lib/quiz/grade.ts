/**
 * Calificación pura de cada tipo de pregunta y del total. Se ejecuta en el navegador (<quiz-leccion>)
 * y en las pruebas. Solo importa TIPOS de schemas.ts (nada de zod en el cliente).
 */
import type { Pregunta } from '../content/schemas.ts';
import { calificarNumerica, type ErrorComun, type RespuestaNumerica, type ResultadoNumerica } from './numeric.ts';

/** Clave de corrección compacta (va como JSON a la página). Índices = orden original del YAML. */
export type Clave =
  | { tipo: 'opcion-unica' | 'opcion-multiple' | 'encontrar-falla'; n: number; correctas: number[] }
  | { tipo: 'verdadero-falso'; respuesta: boolean }
  | { tipo: 'numerica'; respuesta: RespuestaNumerica; errores: ErrorComun[] }
  | { tipo: 'ordenar' | 'relacionar'; n: number };

/**
 * Lo que respondió la persona, según el tipo:
 * - opcion-unica, opcion-multiple, encontrar-falla: índices originales marcados;
 * - verdadero-falso: true | false | null (sin responder);
 * - numerica: el texto escrito;
 * - ordenar: índices originales en el orden actual de la lista;
 * - relacionar: para cada elemento i de la izquierda, el índice original de la derecha elegido (o null).
 */
export type Respuesta = readonly (number | null)[] | boolean | string | null;

/** bien = elegida/colocada bien; mal = elegida/colocada mal; omitida = correcta no elegida. */
export type Marca = 'bien' | 'mal' | 'omitida';

export interface Resultado {
  /** false = falta responder o la entrada no es válida: no cuenta como intento. */
  completa: boolean;
  correcta: boolean;
  /** Detalle breve en español ('' si no hace falta). */
  mensaje: string;
  /**
   * Índice original → marca (opciones, candidatos, elementos de «ordenar», filas de «relacionar»).
   * En verdadero-falso: 0 = Verdadero, 1 = Falso.
   */
  marcas: Record<number, Marca>;
  numerica?: ResultadoNumerica;
}

export interface Total {
  correctas: number;
  total: number;
  /** correctas / total, de 0 a 1 (4 decimales). */
  puntaje: number;
  /** Correctas necesarias para aprobar: ceil(aprobacion × total). */
  necesarias: number;
  aprobado: boolean;
  /** «5/6 · Aprobado» | «3/6 · No aprobado». */
  texto: string;
}

const indicesCorrectos = (xs: readonly { correcta: boolean }[]) =>
  xs.flatMap((x, i) => (x.correcta ? [i] : []));

/** Clave de corrección a partir de una pregunta validada por `preguntaSchema`. */
export function claveDe(p: Pregunta): Clave {
  switch (p.tipo) {
    case 'opcion-unica':
    case 'opcion-multiple':
      return { tipo: p.tipo, n: p.opciones.length, correctas: indicesCorrectos(p.opciones) };
    case 'encontrar-falla':
      return { tipo: p.tipo, n: p.candidatos.length, correctas: indicesCorrectos(p.candidatos) };
    case 'verdadero-falso':
      return { tipo: p.tipo, respuesta: p.respuesta };
    case 'numerica': {
      const { valor, unidad, tolerancia, decimales } = p.respuesta;
      return {
        tipo: p.tipo,
        respuesta: { valor, unidad, tolerancia, decimales },
        errores: p.erroresComunes.map((e) => (e.tolerancia ? { valor: e.valor, tolerancia: e.tolerancia } : { valor: e.valor })),
      };
    }
    case 'ordenar':
      return { tipo: p.tipo, n: p.elementos.length };
    case 'relacionar':
      return { tipo: p.tipo, n: p.pares.length };
  }
}

const res = (correcta: boolean, mensaje = '', marcas: Record<number, Marca> = {}, completa = true): Resultado => ({
  completa,
  correcta,
  mensaje,
  marcas,
});

/** Califica una respuesta. Puro y determinista. */
export function calificar(c: Clave, r: Respuesta): Resultado {
  const lista: readonly (number | null)[] = Array.isArray(r) ? r : [];
  const marcas: Record<number, Marca> = {};
  let k = 0;
  switch (c.tipo) {
    case 'verdadero-falso': {
      if (typeof r !== 'boolean') return res(false, 'Elige Verdadero o Falso antes de comprobar.', {}, false);
      // Índices de presentación: 0 = Verdadero, 1 = Falso.
      const ok = r === c.respuesta;
      marcas[r ? 0 : 1] = ok ? 'bien' : 'mal';
      if (!ok) marcas[r ? 1 : 0] = 'omitida';
      return res(ok, '', marcas);
    }
    case 'numerica': {
      const n = calificarNumerica(typeof r === 'string' ? r : '', c.respuesta, c.errores);
      return { ...res(n.correcta, n.mensaje, {}, n.completa), numerica: n };
    }
    case 'ordenar': {
      lista.forEach((i, pos) => {
        if (i === null) return;
        marcas[i] = i === pos ? 'bien' : 'mal';
        if (i === pos) k++;
      });
      const ok = k === c.n && lista.length === c.n;
      return res(ok, ok ? '' : `${k} de ${c.n} en su lugar.`, marcas);
    }
    case 'relacionar': {
      if (lista.length < c.n || lista.slice(0, c.n).some((x) => x === null))
        return res(false, 'Relaciona todos los elementos antes de comprobar.', {}, false);
      for (let i = 0; i < c.n; i++) {
        marcas[i] = lista[i] === i ? 'bien' : 'mal';
        if (lista[i] === i) k++;
      }
      return res(k === c.n, k === c.n ? '' : `${k} de ${c.n} pares correctos.`, marcas);
    }
    default: {
      const unica = c.tipo !== 'opcion-multiple';
      const sel = new Set(lista.filter((x): x is number => x !== null));
      if (!sel.size)
        return res(false, unica ? 'Elige una opción antes de comprobar.' : 'Marca al menos una opción antes de comprobar.', {}, false);
      const corr = new Set(c.correctas);
      for (let i = 0; i < c.n; i++) {
        if (sel.has(i)) {
          marcas[i] = corr.has(i) ? 'bien' : 'mal';
          if (corr.has(i)) k++;
        } else if (corr.has(i)) marcas[i] = 'omitida';
      }
      const malas = sel.size - k;
      const ok = malas === 0 && k === corr.size;
      const detalle =
        unica || ok ? '' : `Marcaste ${k} de ${corr.size} correctas${malas ? ` y ${malas} incorrecta${malas > 1 ? 's' : ''}` : ''}.`;
      return res(ok, detalle, marcas);
    }
  }
}

/** Total del quiz. `aprobacion` en [0,5; 1] (quizSchema). */
export function calificarTotal(correctas: number, total: number, aprobacion: number): Total {
  const necesarias = Math.ceil(aprobacion * total - 1e-9);
  const aprobado = total > 0 && correctas >= necesarias;
  return {
    correctas,
    total,
    puntaje: total ? Math.round((correctas / total) * 1e4) / 1e4 : 0,
    necesarias,
    aprobado,
    texto: `${correctas}/${total} · ${aprobado ? 'Aprobado' : 'No aprobado'}`,
  };
}
