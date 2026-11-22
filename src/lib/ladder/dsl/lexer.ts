/**
 * Léxico del DSL de esquemas: líneas sin comentarios y tokens de una expresión de vía.
 * Columnas en base 1 sobre la línea original (para los mensajes de error).
 */
import { err, type DslError } from './errores.ts';

export interface Linea {
  /** Número de línea (base 1). */
  n: number;
  /** Texto sin el comentario (# …) ni espacios finales. */
  texto: string;
  /** Columna (base 1) del primer carácter no blanco. */
  col: number;
}

/** Quita el comentario «# …» (fuera de comillas) de una línea. */
export function sinComentario(s: string): string {
  let q: string | null = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === q || (q === '«' && c === '»')) q = null;
    } else if (c === '"' || c === '«') q = c;
    else if (c === '#') return s.slice(0, i);
  }
  return s;
}

/** Divide la fuente en líneas útiles (sin comentarios ni líneas vacías). */
export function lineas(src: string): Linea[] {
  const out: Linea[] = [];
  src.replace(/\r\n?/g, '\n').split('\n').forEach((crudo, i) => {
    const t = sinComentario(crudo.replace(/\t/g, '  ')).replace(/\s+$/, '');
    const m = /\S/.exec(t);
    if (!m) return;
    out.push({ n: i + 1, texto: t, col: m.index + 1 });
  });
  return out;
}

/** Designación válida: 1–3 letras y 1–3 cifras (K1, S0, KM1, F21). */
export const RE_TAG = /^[A-Z]{1,3}[0-9]{1,3}$/;

/** «-k1» → «K1». */
export function normalizarTag(s: string): string {
  return s.replace(/^-/, '').toUpperCase();
}

export type Tok =
  | { t: '(' | ')' | '|'; col: number }
  | { t: 'hilo'; label: string; col: number }
  | { t: 'contacto'; tag: string; a: string; b: string; col: number; texto: string }
  | { t: 'tag'; tag: string; col: number; texto: string };

/**
 * Tokens de una expresión de vía. `s` es la línea completa y `desde` el índice (base 0) donde
 * empieza la expresión (después de «via:»).
 */
export function tokensVia(s: string, desde: number, linea: number): { toks: Tok[]; errores: DslError[] } {
  const toks: Tok[] = [];
  const errores: DslError[] = [];
  let i = desde;
  while (i < s.length) {
    const c = s[i] ?? '';
    const col = i + 1;
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (c === '(' || c === ')' || c === '|') {
      toks.push({ t: c, col });
      i++;
      continue;
    }
    if (c === '{') {
      const fin = s.indexOf('}', i);
      if (fin < 0) {
        errores.push(err(linea, col, 'Falta cerrar «}» en el número de conductor (p. ej. {3})'));
        return { toks, errores };
      }
      const label = s.slice(i + 1, fin).trim();
      if (!label) errores.push(err(linea, col, 'Número de conductor vacío: escribe, p. ej., {3}'));
      else if (!/^[A-Za-z0-9.]+$/.test(label)) errores.push(err(linea, col, `Número de conductor no válido «{${label}}»: usa cifras o letras, p. ej. {3} o {3a}`));
      else toks.push({ t: 'hilo', label, col });
      i = fin + 1;
      continue;
    }
    const m = /^-?[A-Za-z][A-Za-z0-9]*/.exec(s.slice(i));
    if (m) {
      const crudo = m[0];
      const tag = normalizarTag(crudo);
      let j = i + crudo.length;
      if (!RE_TAG.test(tag)) {
        errores.push(err(linea, col, `«${crudo}» no es una designación válida: usa letras y un número, p. ej. K1, S2 o H1`));
      }
      if (s[j] === '[') {
        const fin = s.indexOf(']', j);
        const otro = s.indexOf('[', j + 1);
        if (fin < 0 || (otro >= 0 && otro < fin)) {
          // El ejemplo repite los bornes que escribió el redactor («S1[11-12 K1» → S1[11-12]).
          const escrito = /^\s*([A-Za-z0-9]+\s*-\s*[A-Za-z0-9]+)/.exec(s.slice(j + 1))?.[1]?.replace(/\s+/g, '').toUpperCase();
          errores.push(err(linea, col, `Falta cerrar «]» en los bornes de -${tag} (p. ej. ${tag}[${escrito ?? '13-14'}])`));
          return { toks, errores };
        }
        const dentro = s.slice(j + 1, fin).replace(/\s+/g, '');
        const mb = /^([A-Za-z0-9]+)-([A-Za-z0-9]+)$/.exec(dentro);
        const texto = s.slice(i, fin + 1);
        if (!mb) errores.push(err(linea, col, `Bornes mal escritos en «${texto}»: escribe dos bornes separados por un guion, p. ej. ${tag}[13-14]`));
        else toks.push({ t: 'contacto', tag, a: (mb[1] ?? '').toUpperCase(), b: (mb[2] ?? '').toUpperCase(), col, texto });
        j = fin + 1;
      } else {
        toks.push({ t: 'tag', tag, col, texto: crudo });
      }
      i = j;
      continue;
    }
    errores.push(err(linea, col, `Carácter inesperado «${c}»: en una vía solo van contactos (K1[13-14]), conductores ({3}), paréntesis, «|» y la carga al final`));
    i++;
  }
  return { toks, errores };
}

/** Palabra de una declaración (tipo, color, opción) o rótulo entre comillas. */
export type PalabraDecl = { t: 'palabra'; v: string; col: number } | { t: 'rotulo'; v: string; col: number };

/** Palabras y rótulos de la parte derecha de «K1 = contactor …». */
export function palabrasDeclaracion(s: string, desde: number, linea: number): { ps: PalabraDecl[]; errores: DslError[] } {
  const ps: PalabraDecl[] = [];
  const errores: DslError[] = [];
  let i = desde;
  while (i < s.length) {
    const c = s[i] ?? '';
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (c === '"' || c === '«') {
      const cierre = c === '"' ? '"' : '»';
      const fin = s.indexOf(cierre, i + 1);
      if (fin < 0) {
        errores.push(err(linea, i + 1, 'Falta cerrar las comillas del rótulo'));
        return { ps, errores };
      }
      ps.push({ t: 'rotulo', v: s.slice(i + 1, fin).trim(), col: i + 1 });
      i = fin + 1;
      continue;
    }
    const m = /^[^\s"«]+/.exec(s.slice(i));
    const v = m?.[0] ?? c;
    ps.push({ t: 'palabra', v, col: i + 1 });
    i += v.length;
  }
  return { ps, errores };
}
