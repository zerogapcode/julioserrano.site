/**
 * Piezas compartidas de los símbolos IEC 60617: cuchillas, accionamientos, cualificadores de
 * contacto y la celda de contacto de mando (NA / NC / conmutado).
 *
 * Geometría tomada del dibujo DIN de index.html (líneas 214–338):
 *  - hueco del contacto 30 px; cuchilla NA inclinada −11 px (punta 3 px por debajo del borne
 *    superior); cuchilla NC +12 px que cruza el gancho de 9 px (punta 3 px por encima);
 *  - enlace mecánico discontinuo «3 3» a 1,5 de trazo a media altura del hueco;
 *  - pulsador «]» (5 × 14) a 28–33 px del eje; térmico en escalón 26–38 px del eje.
 *
 * Celda de contacto de mando: 60 × 50 px (12 × 10 de rejilla), eje en x = 45, hueco y = 10…40.
 */
import type { Element } from 'hast';
import type { Properties } from 'hastscript';
import type { Actuador, RenderOpts } from './types.ts';
import {
  DX_TAG, ENLACE, borneTxt, circulo, designacion, enlace, grupo, idContacto, linea, polilinea, poligono, r, raiz, rect, rotuloTxt,
  ruta, simboloTxt, TAM, type Hijo,
} from './svg.ts';

/** Celda estándar de los símbolos de mando de dos bornes. */
export const CELDA = { AX: 45, W: 12, H: 10, GT: 10, GB: 40, M: 25 } as const;

/** Desplazamientos de la cuchilla (relativos al eje y al hueco). */
const NA = { dx: -11, dy: 3 } as const; // punta: (ax − 11, gt + 3)
const NC = { dx: 12, dy: -3, gancho: 9 } as const; // punta: (ax + 12, gt − 3); gancho hasta ax + 9

/**
 * Ángulo de giro de la cuchilla al accionarse (sentido horario: el accionamiento empuja desde la izquierda).
 * La del conmutado (`cc`) gira al revés: deja el borne NC (derecha) y va al NA (izquierda).
 */
export const GIRO = { na: 22, nc: 15, cc: -40 } as const;

/** x de la cuchilla a la altura y (cuchilla recta desde el pivote (ax, gb) hasta su punta). */
export function xCuchilla(nc: boolean, ax: number, gt: number, gb: number, y: number): number {
  const tipX = ax + (nc ? NC.dx : NA.dx);
  const tipY = gt + (nc ? NC.dy : NA.dy);
  return ax + ((tipX - ax) * (gb - y)) / (gb - tipY);
}

/** Desplazamiento horizontal del punto de enganche a la altura y cuando la cuchilla gira. */
export function dxAccionado(nc: boolean, ax: number, gt: number, gb: number, y: number): number {
  const tipX = ax + (nc ? NC.dx : NA.dx);
  const tipY = gt + (nc ? NC.dy : NA.dy);
  const a0 = Math.atan2(tipX - ax, gb - tipY);
  const a1 = a0 + ((nc ? GIRO.nc : GIRO.na) * Math.PI) / 180;
  const h = gb - y;
  return r(h * Math.tan(a1) - h * Math.tan(a0));
}

/**
 * Cuchilla (clase .blade) con --blade-rot y --blade-origin para animar el accionamiento.
 * El pivote es el borne inferior (ax, gb). `giro` permite invertir el sentido (conmutado).
 */
export function cuchilla(nc: boolean, ax: number, gt: number, gb: number, giro?: number, extraClase = 'iec-b'): Element {
  const tipX = ax + (nc ? NC.dx : NA.dx);
  const tipY = gt + (nc ? NC.dy : NA.dy);
  const rot = giro ?? (nc ? GIRO.nc : GIRO.na);
  // transform-box: fill-box → el pivote es la esquina inferior derecha (NA) o izquierda (NC) de la caja de la línea.
  const origen = tipX < ax ? '100% 100%' : '0% 100%';
  return linea(ax, gb, tipX, tipY, ['iec-w', extraClase, 'blade'], { strokeLinecap: 'square', style: `--blade-rot:${rot}deg;--blade-origin:${origen}` });
}

/** Borne fijo superior: NA = conductor que termina en gt; NC = conductor con gancho hacia la derecha. */
export function fijoSuperior(nc: boolean, ax: number, gt: number, y0 = 0): Element {
  if (nc) return polilinea([[ax, y0], [ax, gt], [ax + NC.gancho, gt]], 'iec-w iec-a');
  return linea(ax, y0, ax, gt, 'iec-w iec-a');
}

export type Cualificador = 'contactor' | 'interruptor' | 'seccionador' | 'ninguno';

/** Cualificador de función en el contacto fijo (IEC 60617): semicírculo, aspa o barra. */
export function cualificador(tipo: Cualificador, x: number, y: number): Element | null {
  switch (tipo) {
    case 'contactor': // semicírculo de 4 px hacia la derecha, con el diámetro sobre el conductor
      return ruta(`M${r(x)} ${r(y - 8)}A4 4 0 0 1 ${r(x)} ${r(y)}`, 'iec-w iec-a iec-q');
    case 'interruptor': // aspa (función de interruptor automático)
      return grupo({ className: ['iec-q'] }, [
        linea(x - 4, y - 4, x + 4, y + 4, 'iec-w iec-a'),
        linea(x + 4, y - 4, x - 4, y + 4, 'iec-w iec-a'),
      ]);
    case 'seccionador': // barra perpendicular (función de seccionador)
      return linea(x - 5, y, x + 5, y, 'iec-w iec-a iec-q');
    default:
      return null;
  }
}

/** Forma del accionamiento cuyo punto de unión con el enlace está en (xa, m). */
function formaAccionamiento(tipo: Actuador, ax: number, m: number): { forma: Element[]; xa: number } {
  switch (tipo) {
    case 'pulsar': // «]» como en index.html: M87 133H92V147H87 (eje 120)
      return { xa: ax - 28, forma: [ruta(`M${ax - 33} ${m - 7}H${ax - 28}V${m + 7}H${ax - 33}`, 'iec-ink')] };
    case 'seta': // pulsador de seta (emergencia): cabeza semicircular
      return { xa: ax - 28, forma: [ruta(`M${ax - 28} ${m - 8}A8 8 0 0 0 ${ax - 28} ${m + 8}Z`, 'iec-ink')] };
    case 'girar': // mando giratorio (selector): «Z»
      return { xa: ax - 33, forma: [ruta(`M${ax - 28} ${m - 7}H${ax - 33}V${m + 7}H${ax - 38}`, 'iec-ink')] };
    case 'termico': // efecto térmico: escalón, como en index.html: M94 85V79H88V91H82V85 (eje 120)
      return { xa: ax - 26, forma: [ruta(`M${ax - 26} ${m}V${m - 6}H${ax - 32}V${m + 6}H${ax - 38}V${m}`, 'iec-ink')] };
    case 'mecanico': // accionamiento mecánico por posición (final de carrera): cuña
      return { xa: ax - 28, forma: [poligono([[ax - 28, m - 6], [ax - 37, m], [ax - 28, m + 6]], 'iec-ink')] };
    case 'flotador': // flotador sobre el nivel del líquido
      return {
        xa: ax - 29,
        forma: [circulo(ax - 35, m - 2, 6, 'iec-ink'), linea(ax - 44, m + 7, ax - 26, m + 7, 'iec-ink')],
      };
    case 'presion': // presión: recuadro con «P»
      return {
        xa: ax - 28,
        forma: [rect(ax - 42, m - 7, 14, 14, 'iec-ink'), simboloTxt(ax - 35, m + 4, 'P', TAM.borne)],
      };
    default:
      return { xa: ax, forma: [] };
  }
}

/**
 * Accionamiento completo (enlace + forma) dentro de <g class="iec-act"> que se desplaza
 * --act-dx al accionarse. Devuelve null para «ninguno».
 */
export function accionamiento(tipo: Actuador | undefined, nc: boolean, ax: number, gt: number, gb: number): Element | null {
  if (!tipo || tipo === 'ninguno') return null;
  const m = (gt + gb) / 2;
  const dx = dxAccionado(nc, ax, gt, gb, m);
  const props: Properties = { className: ['iec-act', `iec-act-${tipo}`], style: `--act-dx:${dx}px` };
  if (tipo === 'temporizado-on' || tipo === 'temporizado-off') {
    // Doble línea hasta un arco («paracaídas»): el retardo actúa al moverse del arco hacia su centro.
    // Al trabajo (on): «(»; al reposo (off): «)». Ápice en ax − 26.
    const xA = ax - 26;
    const y1 = m - 2;
    const y2 = m + 2;
    const arco =
      tipo === 'temporizado-on'
        ? ruta(`M${ax - 22} ${m - 7}A8 8 0 0 0 ${ax - 22} ${m + 7}`, 'iec-ink')
        : ruta(`M${ax - 30} ${m - 7}A8 8 0 0 1 ${ax - 30} ${m + 7}`, 'iec-ink');
    return grupo(props, [
      linea(xCuchilla(nc, ax, gt, gb, y1), y1, xA, y1, 'iec-ink'),
      linea(xCuchilla(nc, ax, gt, gb, y2), y2, xA, y2, 'iec-ink'),
      arco,
    ]);
  }
  const { forma, xa } = formaAccionamiento(tipo, ax, m);
  return grupo(props, [enlace(xCuchilla(nc, ax, gt, gb, m), xa, m), ...forma]);
}

/** Rótulos a la derecha del eje: designación «-K1» y, debajo, el rótulo opcional. */
export function rotulos(o: RenderOpts, x: number, yTag: number): Hijo[] {
  const out: Hijo[] = [];
  if (o.tag) out.push(designacion(x, yTag, o.tag));
  if (o.rotulo) out.push(rotuloTxt(x, yTag + 13, o.rotulo));
  return out;
}

/** Números de borne a la izquierda del conductor, junto a los extremos superior e inferior. */
export function bornes(o: RenderOpts, xSup: number, ySup: number, xInf: number, yInf: number, por?: [string, string]): Hijo[] {
  const t = o.terms ?? por;
  if (!t) return [];
  return [borneTxt(xSup, ySup, t[0]), borneTxt(xInf, yInf, t[1])];
}

/** Contacto de mando NA o NC en la celda estándar, con accionamiento opcional. */
export function contactoMando(id: string, nc: boolean, o: RenderOpts): Element {
  const { AX: ax, GT: gt, GB: gb, H } = CELDA;
  const h = H * 5;
  const el = idContacto(o);
  const attrs: Properties = { className: ['iec-sym', `iec-${id}`, nc ? 'iec-nc' : 'iec-na'] };
  if (el) attrs['dataEl'] = el;
  if (o.actuador && o.actuador !== 'ninguno') attrs['dataActuador'] = o.actuador;
  return raiz(id, o, attrs, [
    fijoSuperior(nc, ax, gt),
    cuchilla(nc, ax, gt, gb),
    linea(ax, gb, ax, h, 'iec-w iec-b'),
    accionamiento(o.actuador, nc, ax, gt, gb),
    ...bornes(o, ax - 4, 9, ax - 4, 49),
    ...rotulos(o, ax + DX_TAG, (gt + gb) / 2 + 4),
  ]);
}

/** Bornes de un contacto conmutado: común, NC y NA. */
export interface BornesConmutado {
  com: string;
  nc: string;
  na: string;
}

/**
 * Bornes de un contacto conmutado deducidos de dos de ellos, EN CUALQUIER ORDEN.
 * Según el contrato (types.ts) `terms` es [superior, inferior] = [NA, común], p. ej. ['14', '11'] o
 * ['18', '15']; también se aceptan [común, NA], [común, NC] o [NC, NA].
 * La última cifra da la función (IEC 60947-5-1): común x1 → x2 NC / x4 NA; común x5 → x6 NC / x8 NA
 * (temporizado o especial). Ejemplos: 11 → 12/14, 21 → 22/24, 15 → 16/18, 95 → 96/98.
 * Sin `terms` devuelve 11/12/14. Lanza un error claro si los bornes no forman un conmutado
 * (p. ej. 97-98, que es un NA independiente, o cifras de familias distintas).
 */
export function bornesConmutado(terms?: readonly [string, string]): BornesConmutado {
  if (!terms) return { com: '11', nc: '12', na: '14' };
  const familia = (d: string): 1 | 5 | 0 => ('124'.includes(d) ? 1 : '568'.includes(d) ? 5 : 0);
  const partes = terms.map((t) => {
    const m = /^(.*?)(\d)$/.exec(t.trim());
    return m ? { pre: m[1]!, fam: familia(m[2]!) } : null;
  });
  const [a, b] = partes;
  if (!a || !b || a.fam === 0 || a.fam !== b.fam || a.pre !== b.pre) {
    throw new Error(
      `Contacto conmutado: los bornes «${terms[0]}» y «${terms[1]}» no forman un conmutado IEC ` +
        '(común x1 con x2 NC / x4 NA, o común x5 con x6 NC / x8 NA; p. ej. 11-12/11-14, 15-16/15-18, 95-96/95-98).',
    );
  }
  return a.fam === 1 ? { com: `${a.pre}1`, nc: `${a.pre}2`, na: `${a.pre}4` } : { com: `${a.pre}5`, nc: `${a.pre}6`, na: `${a.pre}8` };
}

/** Bornes que trae un elId de contacto («K2:15-18» → ['15', '18']); undefined si no los trae. */
export function bornesDeElId(elId: string | undefined): [string, string] | undefined {
  const m = elId ? /:([^:-]+)-([^:-]+)$/.exec(elId) : null;
  return m ? [m[1]!, m[2]!] : undefined;
}

/**
 * Designación del aparato para los data-el de cada lado de un conmutado: `tag` sin guion o, si
 * falta, la parte de `elId` antes de «:» («K2:15-18» → «K2»).
 */
export function aparatoConmutado(o: RenderOpts): string | undefined {
  if (o.tag) return o.tag.replace(/^-/, '');
  const dev = o.elId?.split(':')[0]?.replace(/^-/, '');
  return dev || undefined;
}

/** x de la cuchilla del conmutado a la altura y: en reposo (sobre 12) o accionada (girada GIRO.cc hacia 14). */
export function xConmutado(ax: number, gt: number, gb: number, y: number, accionado = false): number {
  const a0 = Math.atan2(NC.dx, gb - (gt + NC.dy));
  const a = accionado ? a0 + (GIRO.cc * Math.PI) / 180 : a0;
  return r(ax + (gb - y) * Math.tan(a));
}

/**
 * Enlace mecánico horizontal desde x0 (el bloque que acciona, a la izquierda) hasta la cuchilla
 * del conmutado a la altura y. Clase `iec-link-cc` y `--link-sx`: iec.css lo acorta con scaleX
 * (origen en x0) cuando la cuchilla gira hacia 14, para que siga terminando sobre ella.
 * Va dentro del grupo `.iec-cc-com` (parámetro `extraCom` de conmutado()).
 */
export function enlaceConmutado(x0: number, ax: number, gt: number, gb: number, y: number): Element {
  const xRep = xConmutado(ax, gt, gb, y);
  const xAcc = xConmutado(ax, gt, gb, y, true);
  const sx = r((xAcc - x0) / (xRep - x0));
  return linea(x0, y, xRep, y, 'iec-ink iec-link iec-link-cc', {
    strokeDasharray: ENLACE.dash,
    strokeWidth: ENLACE.ancho,
    style: `--link-sx:${sx}`,
  });
}

/**
 * Contacto conmutado (común abajo; NC arriba a la derecha con gancho; NA arriba a la izquierda).
 * La cuchilla reposa en el NC y gira GIRO.cc (−40°) hacia el NA al accionarse.
 * Devuelve las piezas en coordenadas locales con el pivote en (ax, gb), en tres grupos:
 *  - `.iec-cc-nc` (data-el «K1:11-12»): borne fijo NC con su gancho;
 *  - `.iec-cc-na` (data-el «K1:11-14»): borne fijo NA;
 *  - `.iec-cc-com` (sin data-el, SIEMPRE después de los otros dos): cuchilla, tramo común y `extraCom`.
 * iec.css propaga a `.iec-cc-com` (con el selector de hermanos «~») el estado de cualquiera de los
 * dos lados: .is-live / .is-current / .has-fault colorean la cuchilla y el común, y .is-actuated la gira.
 * `dev` = designación sin guion; sin ella los lados no llevan data-el.
 */
export function conmutado(
  ax: number,
  gt: number,
  gb: number,
  h: number,
  dev: string | undefined,
  b: BornesConmutado,
  extraCom: ReadonlyArray<Hijo | null | undefined> = [],
): Hijo[] {
  const xNC = ax + 15;
  const xNA = ax - 10;
  const lado = (clase: string, borne: string): Properties =>
    dev ? { className: [clase], dataEl: `${dev}:${b.com}-${borne}` } : { className: [clase] };
  return [
    grupo(lado('iec-cc-nc', b.nc), [polilinea([[xNC, 0], [xNC, gt], [ax + 6, gt]], 'iec-w iec-a')]),
    grupo(lado('iec-cc-na', b.na), [linea(xNA, 0, xNA, gt, 'iec-w iec-a')]),
    grupo({ className: ['iec-cc-com'] }, [...extraCom, cuchilla(true, ax, gt, gb, GIRO.cc), linea(ax, gb, ax, h, 'iec-w iec-b')]),
    borneTxt(xNA - 4, 9, b.na),
    borneTxt(xNC + 4, 9, b.nc, 'start'),
    borneTxt(ax - 4, h - 1, b.com),
  ];
}

/**
 * Disparadores de un interruptor automático / guardamotor, en línea sobre el enlace mecánico:
 * enlace desde la cuchilla (xCu) hasta xIni, relé térmico (escalón de 12 px), tramo
 * discontinuo y disparador magnético «I>» (recuadro 20 × 14). Ocupa xIni − 38 … xIni.
 */
export function disparadores(xCu: number, xIni: number, m: number): Hijo[] {
  return [
    enlace(xCu, xIni, m),
    ruta(`M${xIni} ${m}V${m - 6}H${xIni - 6}V${m + 6}H${xIni - 12}V${m}`, 'iec-ink'),
    enlace(xIni - 12, xIni - 18, m),
    rect(xIni - 38, m - 7, 20, 14, 'iec-ink'),
    simboloTxt(xIni - 28, m + 4, 'I>', TAM.borne),
  ];
}

export type MandoTripolar = 'disparadores' | 'manual' | 'girar' | 'ninguno';

export interface CfgTripolar {
  /** x del primer polo (L1). Los otros dos van a +PASO_POLOS y +2·PASO_POLOS. */
  x0: number;
  paso: number;
  cual: Cualificador;
  mando: MandoTripolar;
  /** Números de borne por polo: [[1,2],[3,4],[5,6]]. */
  bornes: ReadonlyArray<readonly [string, string]>;
  /** Separación del número de borne superior respecto del eje (más si hay cualificador ancho). */
  dxBorneSup: number;
}

/**
 * Aparato tripolar de maniobra (contactor, seccionador, interruptor, guardamotor) en la celda
 * de 50 px de alto (hueco 10…40). Cada polo es un <g data-el="K1:1-2"> con su cuchilla.
 */
export function polosTripolar(o: RenderOpts, cfg: CfgTripolar): Hijo[] {
  const { GT: gt, GB: gb, M: m } = CELDA;
  const h = CELDA.H * 5;
  const tag = o.tag?.replace(/^-/, '');
  const out: Hijo[] = [];
  const xs = [0, 1, 2].map((k) => cfg.x0 + k * cfg.paso);
  xs.forEach((x, k) => {
    const [ta, tb] = cfg.bornes[k] ?? ['', ''];
    const attrs: Properties = { className: ['iec-polo'] };
    if (tag) attrs['dataEl'] = `${tag}:${ta}-${tb}`;
    out.push(
      grupo(attrs, [
        linea(x, 0, x, gt, 'iec-w iec-a'),
        cualificador(cfg.cual, x, gt),
        cuchilla(false, x, gt, gb),
        linea(x, gb, x, h, 'iec-w iec-b'),
      ]),
      borneTxt(x - cfg.dxBorneSup, 9, ta),
      borneTxt(x - 4, 49, tb),
    );
  });
  const xUlt = xCuchilla(false, xs[2]!, gt, gb, m);
  const dx = dxAccionado(false, xs[0]!, gt, gb, m);
  const act: Properties = { className: ['iec-act', `iec-act-${cfg.mando}`], style: `--act-dx:${dx}px` };
  switch (cfg.mando) {
    case 'disparadores':
      out.push(grupo(act, disparadores(xUlt, cfg.x0 - 22, m)));
      break;
    case 'manual': // accionamiento manual general: trazo perpendicular al final del enlace
      out.push(grupo(act, [enlace(xUlt, cfg.x0 - 28, m), linea(cfg.x0 - 28, m - 7, cfg.x0 - 28, m + 7, 'iec-ink')]));
      break;
    case 'girar':
      out.push(grupo(act, [enlace(xUlt, cfg.x0 - 33, m), ruta(`M${cfg.x0 - 28} ${m - 7}H${cfg.x0 - 33}V${m + 7}H${cfg.x0 - 38}`, 'iec-ink')]));
      break;
    default: // solo el enlace entre polos (contactor: lo mueve su bobina)
      out.push(grupo(act, [enlace(xCuchilla(false, xs[0]!, gt, gb, m), xUlt, m)]));
  }
  return out;
}
