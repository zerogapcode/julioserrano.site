/**
 * <CajaBornes>: caja de 6 bornes de un motor trifásico (IEC 60034-8) con sus puentes.
 * Disposición normalizada: fila superior U1 V1 W1; fila inferior W2 U2 V2 (desplazada para que
 * los puentes del triángulo sean verticales).
 * - Estrella: un puente une W2–U2–V2; la red entra por U1, V1, W1.
 * - Triángulo: tres puentes verticales U1–W2, V1–U2, W1–V2.
 * NEMA (motor de 6 terminales): T1=U1, T2=V1, T3=W1, T4=U2, T5=V2, T6=W2.
 */
import { listaEs } from './formato.ts';
import { type Punto, c, el, linea, puntosAttr, svgRaiz, texto } from './svg.ts';

export type Borne = 'U1' | 'V1' | 'W1' | 'U2' | 'V2' | 'W2';
export type Conexion = 'estrella' | 'triangulo';
export type TipoCaja = 'iec' | 'nema';

export interface CajaBornesOpciones {
  conexion: Conexion;
  tipo?: TipoCaja;
  /** Dibuja L1, L2, L3 llegando a la fila superior (defecto true). */
  alimentacion?: boolean;
  /** Dibuja el esquema equivalente (estrella o triángulo) a la derecha (defecto true). */
  esquema?: boolean;
  titulo?: string;
  descripcion?: string;
}

export const FILA_SUPERIOR: readonly Borne[] = ['U1', 'V1', 'W1'];
export const FILA_INFERIOR: readonly Borne[] = ['W2', 'U2', 'V2'];
export const NEMA: Readonly<Record<Borne, string>> = { U1: 'T1', V1: 'T2', W1: 'T3', U2: 'T4', V2: 'T5', W2: 'T6' };
/** Devanados: principio y final de cada fase. */
export const DEVANADOS: ReadonlyArray<readonly [Borne, Borne]> = [['U1', 'U2'], ['V1', 'V2'], ['W1', 'W2']];
export const LINEAS: Readonly<Record<'U1' | 'V1' | 'W1', string>> = { U1: 'L1', V1: 'L2', W1: 'L3' };

export const CAJA = { ancho: 480, alto: 300, xs: [76, 156, 236] as const, ySup: 112, yInf: 192, r: 12 } as const;

function error(msg: string): never {
  throw new Error(`<CajaBornes>: ${msg}`);
}

/** Puentes (grupos de bornes unidos por una misma pletina). */
export function puentes(conexion: Conexion): Borne[][] {
  if (conexion === 'estrella') return [['W2', 'U2', 'V2']];
  if (conexion === 'triangulo') return [['U1', 'W2'], ['V1', 'U2'], ['W1', 'V2']];
  return error(`«conexion» debe ser "estrella" o "triangulo" (recibido ${String(conexion)}).`);
}

/** Nodos eléctricos resultantes (bornes unidos por puentes), ordenados. */
export function nodos(conexion: Conexion): Borne[][] {
  const todos: Borne[] = [...FILA_SUPERIOR, ...FILA_INFERIOR];
  const padre = new Map<Borne, Borne>(todos.map((b) => [b, b]));
  const raiz = (b: Borne): Borne => {
    let r = b;
    while (padre.get(r) !== r) r = padre.get(r)!;
    return r;
  };
  for (const grupo of puentes(conexion)) {
    for (const b of grupo.slice(1)) padre.set(raiz(b), raiz(grupo[0]!));
  }
  const grupos = new Map<Borne, Borne[]>();
  for (const b of todos) {
    const r = raiz(b);
    grupos.set(r, [...(grupos.get(r) ?? []), b]);
  }
  return [...grupos.values()].map((g) => g.sort()).sort((a, b) => a[0]!.localeCompare(b[0]!));
}

/** Posición SVG de cada borne. */
export function posicionBorne(b: Borne): Punto {
  const i = FILA_SUPERIOR.indexOf(b);
  if (i >= 0) return [CAJA.xs[i]!, CAJA.ySup];
  const j = FILA_INFERIOR.indexOf(b);
  return [CAJA.xs[j]!, CAJA.yInf];
}

export function nombreBorne(b: Borne, tipo: TipoCaja): string {
  return tipo === 'nema' ? NEMA[b] : b;
}

function nombres(grupo: readonly Borne[], tipo: TipoCaja, sep = '–'): string {
  return grupo.map((b) => nombreBorne(b, tipo)).join(sep);
}

export function textosCaja(o: CajaBornesOpciones): { titulo: string; descripcion: string } {
  const tipo = o.tipo ?? 'iec';
  const nom = (b: Borne) => nombreBorne(b, tipo);
  const sup = listaEs(FILA_SUPERIOR.map(nom));
  const inf = listaEs(FILA_INFERIOR.map(nom));
  const red = `La red L1, L2 y L3 llega a ${sup}.`;
  const equivalencia = tipo === 'nema'
    ? ' Equivalencia NEMA–IEC: T1=U1, T2=V1, T3=W1, T4=U2, T5=V2, T6=W2.'
    : '';
  if (o.conexion === 'estrella') {
    return {
      titulo: `Caja de bornes conectada en estrella (${tipo.toUpperCase()})`,
      descripcion:
        `Caja de 6 bornes de un motor trifásico: fila superior ${sup}; fila inferior ${inf}. ` +
        `Conexión en estrella: un puente horizontal une ${listaEs((['W2', 'U2', 'V2'] as const).map(nom))} (los finales de los tres devanados forman el punto neutro). ` +
        `${o.alimentacion === false ? '' : red}${equivalencia}`,
    };
  }
  return {
    titulo: `Caja de bornes conectada en triángulo (${tipo.toUpperCase()})`,
    descripcion:
      `Caja de 6 bornes de un motor trifásico: fila superior ${sup}; fila inferior ${inf}. ` +
      `Conexión en triángulo: tres puentes verticales unen ${nom('U1')} con ${nom('W2')}, ${nom('V1')} con ${nom('U2')} y ${nom('W1')} con ${nom('V2')}, ` +
      `de modo que el final de cada devanado se une con el principio del siguiente. ` +
      `${o.alimentacion === false ? '' : red}${equivalencia}`,
  };
}

/** Rectángulo girado (símbolo de devanado) centrado en `m`, alineado con a→b. */
function devanado(a: Punto, b: Punto, largo = 30, ancho = 11): string {
  const mx = (a[0] + b[0]) / 2;
  const my = (a[1] + b[1]) / 2;
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const ux = (b[0] - a[0]) / L;
  const uy = (b[1] - a[1]) / L;
  const hx = (ux * largo) / 2;
  const hy = (uy * largo) / 2;
  const px = (-uy * ancho) / 2;
  const py = (ux * ancho) / 2;
  const pts: Punto[] = [
    [mx - hx + px, my - hy + py], [mx + hx + px, my + hy + py], [mx + hx - px, my + hy - py], [mx - hx - px, my - hy - py],
  ];
  return el('polygon', { points: puntosAttr(pts), fill: c('line-2'), stroke: c('fg-2'), 'stroke-width': 2 });
}

function esquemaEquivalente(conexion: Conexion, tipo: TipoCaja): string {
  const p: string[] = [];
  const nom = (b: Borne) => nombreBorne(b, tipo);
  const cx = 390;
  p.push(texto(cx, 40, conexion === 'estrella' ? 'Equivalente: Y' : 'Equivalente: Δ', { 'text-anchor': 'middle', fill: c('muted'), 'font-size': 12 }));
  const trazo = { stroke: c('fg-2'), 'stroke-width': 2 };
  if (conexion === 'estrella') {
    const centro: Punto = [cx, 150];
    const R = 70;
    const ramas: Array<{ b: 'U1' | 'V1' | 'W1'; ang: number }> = [
      { b: 'U1', ang: 90 }, { b: 'V1', ang: -30 }, { b: 'W1', ang: 210 },
    ];
    for (const r of ramas) {
      const a = (r.ang * Math.PI) / 180;
      const ext: Punto = [centro[0] + R * Math.cos(a), centro[1] - R * Math.sin(a)];
      p.push(linea(centro, ext, trazo));
      p.push(devanado(centro, ext));
      p.push(el('circle', { cx: ext[0], cy: ext[1], r: 3.5, fill: c('fg') }));
      const y = r.ang === 90 ? ext[1] - 10 : ext[1] + 22;
      p.push(texto(ext[0], y, `${LINEAS[r.b]}: ${nom(r.b)}`, { 'text-anchor': 'middle', fill: c('fg'), 'font-size': 12 }));
    }
    p.push(el('circle', { cx: centro[0], cy: centro[1], r: 4, fill: c('accent') }));
    p.push(texto(centro[0] + 12, centro[1] - 8, nombres(['W2', 'U2', 'V2'], tipo), { fill: c('accent'), 'font-size': 12 }));
  } else {
    const top: Punto = [cx, 82];
    const der: Punto = [cx + 62, 190];
    const izq: Punto = [cx - 62, 190];
    // U: top→der (U1→U2), V: der→izq (V1→V2), W: izq→top (W1→W2). En NEMA se rotula cada devanado
    // con sus terminales (T1–T4, T2–T5, T3–T6) para no mezclar nomenclaturas.
    const lados: Array<[Punto, Punto, Borne, Borne, string]> = [[top, der, 'U1', 'U2', 'U'], [der, izq, 'V1', 'V2', 'V'], [izq, top, 'W1', 'W2', 'W']];
    for (const [a, b, ini, fin, letra] of lados) {
      p.push(linea(a, b, trazo));
      p.push(devanado(a, b));
      const mx = (a[0] + b[0]) / 2;
      const my = (a[1] + b[1]) / 2;
      const L = Math.hypot(mx - cx, my - 154) || 1;
      const nx = (mx - cx) / L;
      const ny = (my - 154) / L;
      const ancla = nx > 0.35 ? 'start' : nx < -0.35 ? 'end' : 'middle';
      const dy = ny > 0.35 ? 10 : ny < -0.35 ? 0 : 4.5;
      const rot = tipo === 'nema' ? `${nom(ini)}–${nom(fin)}` : letra;
      p.push(texto(mx + nx * 13, my + ny * 13 + dy, rot, { 'text-anchor': ancla, fill: c('muted'), 'font-size': 12, 'data-devanado': letra }));
    }
    for (const v of [top, der, izq]) p.push(el('circle', { cx: v[0], cy: v[1], r: 3.5, fill: c('accent') }));
    p.push(texto(top[0], top[1] - 12, `L1: ${nom('U1')}·${nom('W2')}`, { 'text-anchor': 'middle', fill: c('fg'), 'font-size': 12 }));
    p.push(texto(der[0] + 18, der[1] + 40, `L2: ${nom('V1')}·${nom('U2')}`, { 'text-anchor': 'end', fill: c('fg'), 'font-size': 12 }));
    p.push(texto(izq[0] - 18, izq[1] + 40, `L3: ${nom('W1')}·${nom('V2')}`, { 'text-anchor': 'start', fill: c('fg'), 'font-size': 12 }));
  }
  return p.join('');
}

export function svgCajaBornes(o: CajaBornesOpciones, id: string): string {
  const tipo = o.tipo ?? 'iec';
  if (tipo !== 'iec' && tipo !== 'nema') error(`«tipo» debe ser "iec" o "nema" (recibido ${String(tipo)}).`);
  const grupos = puentes(o.conexion);
  const conEsquema = o.esquema ?? true;
  const conRed = o.alimentacion ?? true;
  const alto = tipo === 'nema' ? 316 : CAJA.alto;
  const partes: string[] = [];
  const [x1, x2, x3] = CAJA.xs;

  // Placa de bornes
  partes.push(el('rect', { x: x1 - 44, y: CAJA.ySup - 40, width: x3 - x1 + 88, height: CAJA.yInf - CAJA.ySup + 80, stroke: c('muted'), 'stroke-width': 2 }));

  // Alimentación
  if (conRed) {
    FILA_SUPERIOR.forEach((b, i) => {
      const [x, y] = posicionBorne(b);
      partes.push(linea([x, 26], [x, y - CAJA.r], { stroke: c('fg-2'), 'stroke-width': 2 }));
      partes.push(texto(x, 18, ['L1', 'L2', 'L3'][i]!, { 'text-anchor': 'middle', fill: c('fg'), 'font-size': 13, 'font-weight': 500 }));
    });
  }

  // Puentes (debajo de los bornes)
  for (const g of grupos) {
    const pts = g.map(posicionBorne);
    const xsP = pts.map((p) => p[0]);
    const ysP = pts.map((p) => p[1]);
    partes.push(
      linea([Math.min(...xsP), Math.min(...ysP)], [Math.max(...xsP), Math.max(...ysP)], {
        stroke: c('accent'), 'stroke-width': 12, 'stroke-linecap': 'round', 'data-puente': g.join('-'),
      }),
    );
  }

  // Bornes y rótulos
  for (const b of [...FILA_SUPERIOR, ...FILA_INFERIOR]) {
    const [x, y] = posicionBorne(b);
    partes.push(el('circle', { cx: x, cy: y, r: CAJA.r, fill: c('line-2'), stroke: c('fg'), 'stroke-width': 2, 'data-borne': b }));
    partes.push(el('circle', { cx: x, cy: y, r: 4, fill: c('fg-2') }));
    const sup = y === CAJA.ySup;
    partes.push(texto(x + 16, sup ? y - 14 : y + 28, nombreBorne(b, tipo), { fill: c('fg'), 'font-size': 13, 'font-weight': 500 }));
  }

  // Leyenda bajo la placa
  const nombreCon = o.conexion === 'estrella' ? 'ESTRELLA (Y)' : 'TRIÁNGULO (Δ)';
  partes.push(texto(x2, CAJA.yInf + 66, nombreCon, { 'text-anchor': 'middle', fill: c('accent'), 'font-size': 13, 'font-weight': 500 }));
  const txtPuentes = o.conexion === 'estrella'
    ? `Puente: ${nombres(grupos[0]!, tipo)}`
    : `Puentes: ${grupos.map((g) => nombres(g, tipo)).join(' · ')}`;
  partes.push(texto(x2, CAJA.yInf + 86, txtPuentes, { 'text-anchor': 'middle', fill: c('fg-2'), 'font-size': 12 }));

  let contenido = partes.join('');
  if (conEsquema) {
    contenido += linea([300, 24], [300, CAJA.yInf + 60], { stroke: c('line-2'), 'stroke-width': 1 });
    contenido += esquemaEquivalente(o.conexion, tipo);
  } else {
    contenido = el('g', { transform: `translate(${CAJA.ancho / 2 - x2} 0)` }, contenido);
  }

  if (tipo === 'nema') {
    contenido += texto(CAJA.ancho / 2, alto - 6, 'NEMA = IEC: T1=U1 T2=V1 T3=W1 T4=U2 T5=V2 T6=W2', { 'text-anchor': 'middle', fill: c('muted'), 'font-size': 12 });
  }
  const t = textosCaja(o);
  return svgRaiz(
    {
      ancho: CAJA.ancho,
      alto,
      id,
      titulo: o.titulo ?? t.titulo,
      descripcion: o.descripcion ?? t.descripcion,
      clase: 'grafico-svg grafico-caja-bornes',
    },
    contenido,
  );
}
