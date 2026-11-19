/**
 * Evaluador aritmético SEGURO para `verificar` (ejemplos resueltos, quizzes, ejercicios).
 * Sin eval/Function. Gramática:
 *   expr   := term (('+'|'-') term)*
 *   term   := unary (('*'|'/') unary)*
 *   unary  := ('+'|'-') unary | power
 *   power  := call ('^' unary)?           (asociativo a la derecha; -2^2 = -4)
 *   call   := IDENT '(' args? ')' | IDENT | NUMBER | '(' expr ')'
 * Números con punto decimal (y notación 1e3). Constantes: pi, e.
 * Funciones: sqrt abs sin cos tan asin acos atan atan2 ln log10 exp min max round deg rad pow.
 */

const FUNCS: Record<string, (...a: number[]) => number> = {
  sqrt: Math.sqrt,
  abs: Math.abs,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  atan2: Math.atan2,
  ln: Math.log,
  log10: Math.log10,
  exp: Math.exp,
  min: Math.min,
  max: Math.max,
  pow: Math.pow,
  round: (x: number, d = 0) => {
    const f = 10 ** d;
    return Math.round(x * f) / f;
  },
  deg: (x: number) => (x * 180) / Math.PI,
  rad: (x: number) => (x * Math.PI) / 180,
};
const CONSTS: Record<string, number> = { pi: Math.PI, e: Math.E };

type Tok = { t: 'num'; v: number } | { t: 'id'; v: string } | { t: 'op'; v: string };

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i]!;
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(c)) {
      const m = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(src.slice(i));
      if (!m) throw new Error(`Número inválido en la posición ${i}`);
      out.push({ t: 'num', v: Number(m[0]) });
      i += m[0].length;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i))!;
      out.push({ t: 'id', v: m[0] });
      i += m[0].length;
      continue;
    }
    if ('+-*/^(),'.includes(c)) {
      out.push({ t: 'op', v: c });
      i++;
      continue;
    }
    throw new Error(`Carácter no permitido «${c}» en la posición ${i}. Usa punto decimal, no coma.`);
  }
  return out;
}

export function evaluar(src: string): number {
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p];
  const eat = (v?: string): Tok => {
    const t = toks[p];
    if (!t) throw new Error('Expresión incompleta');
    if (v !== undefined && !(t.t === 'op' && t.v === v)) throw new Error(`Se esperaba «${v}»`);
    p++;
    return t;
  };
  const isOp = (v: string) => {
    const t = peek();
    return t?.t === 'op' && t.v === v;
  };

  function expr(): number {
    let x = term();
    while (isOp('+') || isOp('-')) {
      const op = eat().v;
      const y = term();
      x = op === '+' ? x + y : x - y;
    }
    return x;
  }
  function term(): number {
    let x = unary();
    while (isOp('*') || isOp('/')) {
      const op = eat().v;
      const y = unary();
      x = op === '*' ? x * y : x / y;
    }
    return x;
  }
  // -2^2 = -4 (convención matemática): el signo unario liga menos que '^'.
  function unary(): number {
    if (isOp('-')) {
      eat();
      return -unary();
    }
    if (isOp('+')) {
      eat();
      return unary();
    }
    return power();
  }
  function power(): number {
    const b = call();
    if (isOp('^')) {
      eat('^');
      return b ** unary();
    }
    return b;
  }
  function call(): number {
    const t = eat();
    if (t.t === 'num') return t.v;
    if (t.t === 'op' && t.v === '(') {
      const x = expr();
      eat(')');
      return x;
    }
    if (t.t === 'id') {
      if (isOp('(')) {
        const f = FUNCS[t.v];
        if (!f) throw new Error(`Función desconocida «${t.v}»`);
        eat('(');
        const args: number[] = [];
        if (!isOp(')')) {
          args.push(expr());
          while (isOp(',')) {
            eat(',');
            args.push(expr());
          }
        }
        eat(')');
        return f(...args);
      }
      const c = CONSTS[t.v];
      if (c === undefined) throw new Error(`Identificador desconocido «${t.v}»`);
      return c;
    }
    throw new Error(`Símbolo inesperado «${t.v}»`);
  }

  const r = expr();
  if (p !== toks.length) throw new Error('Sobran símbolos al final de la expresión');
  if (!Number.isFinite(r)) throw new Error('El resultado no es un número finito');
  return r;
}

export interface Verificacion {
  expr: string;
  esperado: number;
  /** Tolerancia relativa (defecto 0,005 = 0,5 %). */
  tol?: number;
  /** Tolerancia absoluta (opcional; si se da, se usa en vez de la relativa). */
  abs?: number;
}

export function comprobar(v: Verificacion): { ok: boolean; obtenido: number; mensaje: string } {
  const obtenido = evaluar(v.expr);
  const ok =
    v.abs !== undefined
      ? Math.abs(obtenido - v.esperado) <= v.abs
      : Math.abs(obtenido - v.esperado) <= Math.abs(v.esperado) * (v.tol ?? 0.005) + 1e-12;
  return {
    ok,
    obtenido,
    mensaje: ok
      ? 'ok'
      : `verificar: «${v.expr}» = ${obtenido} pero el texto dice ${v.esperado} (tolerancia ${v.abs !== undefined ? `±${v.abs}` : `${(v.tol ?? 0.005) * 100} %`})`,
  };
}
