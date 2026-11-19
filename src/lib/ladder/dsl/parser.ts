/**
 * Parser del DSL de esquemas (docs/escritura/esquemas-dsl.md) → Programa (src/lib/ladder/types.ts).
 *
 *   K1 = contactor                      declaración (tipo, color de lámpara, "rótulo", retencion)
 *   alimentacion: 120 V CA, F3          texto + fusible y/o transformador del mando
 *   via: F2[95-96] S1[11-12] ( S2[13-14] | K1[13-14] ) {4} K1
 *   potencia: directo Q1 K1 F2 M1       plantilla del circuito de potencia
 *   enclavamiento: K1 K2                enclavamiento mecánico
 *   retardo: K4 6s                      retardo del temporizador (o reconexión del relé de supervisión)
 *   # comentario
 *
 * Nunca lanza: devuelve `errores` (y `avisos`) con línea y columna en base 1.
 */
import type { DeviceDecl, DeviceKind, PathItem, Programa, Via } from '../types.ts';
import { ROLES_PLANTILLA, type Plantilla } from '../power/comun.ts';
import {
  analizarBornes, bornesCarga, COLORES, contactoLibre, esConductorSerie, INFO, normalizar, sugerir, tieneBobina, TIPOS,
} from './dispositivos.ts';
import { err, ordenar, type DslError } from './errores.ts';
import { lineas, normalizarTag, palabrasDeclaracion, RE_TAG, tokensVia, type Linea, type Tok } from './lexer.ts';

export interface ResultadoParse {
  /** Presente solo si no hay errores. */
  programa?: Programa;
  errores: DslError[];
  avisos: DslError[];
}

/** Posición de origen de cada parte del esquema (para mensajes de compilación y disposición). */
export interface Origen {
  declaraciones: Record<string, { linea: number; columna: number }>;
  vias: { linea: number; columna: number }[];
  potencia?: { linea: number; columna: number };
  enclavamientos: { linea: number; columna: number }[];
}

export interface ResultadoParseDetallado extends ResultadoParse {
  origen: Origen;
}

const DIRECTIVA = /^(via|vía|alimentacion|alimentación|potencia|enclavamiento|retardo|titulo|título)\s*:/i;
const DECLARACION = /^(-?[A-Za-z][A-Za-z0-9]*)\s*=/;

const PLANTILLAS: readonly Plantilla[] = ['directo', 'inversion', 'estrella-triangulo'];
const NOMBRE_PLANTILLA: Readonly<Record<Plantilla, string>> = {
  directo: 'arranque directo',
  inversion: 'inversión de giro',
  'estrella-triangulo': 'arranque estrella-triángulo',
};

type Nodo =
  | { k: 'contacto'; tok: Extract<Tok, { t: 'contacto' }> }
  | { k: 'tag'; tok: Extract<Tok, { t: 'tag' }> }
  | { k: 'hilo'; tok: Extract<Tok, { t: 'hilo' }> }
  | { k: 'par'; ramas: Nodo[][]; col: number };

/** Posición de un nodo sintáctico (columna del primer token). */
function colDe(n: Nodo): number {
  return n.k === 'par' ? n.col : n.tok.col;
}

/** Duración «6s», «6 s», «1,5 s», «500ms», «2 min» → ms (o null). */
export function parsearDuracion(s: string): number | null {
  const m = /^(\d+(?:[.,]\d+)?)\s*(ms|s|seg|min)?$/i.exec(s.trim());
  if (!m) return null;
  const v = Number((m[1] ?? '').replace(',', '.'));
  const u = (m[2] ?? 's').toLowerCase();
  const ms = u === 'ms' ? v : u === 'min' ? v * 60000 : v * 1000;
  return Number.isFinite(ms) ? Math.round(ms) : null;
}

export function parseEsquema(src: string): ResultadoParse {
  const r = parseEsquemaDetallado(src);
  return { ...(r.programa ? { programa: r.programa } : {}), errores: r.errores, avisos: r.avisos };
}

export function parseEsquemaDetallado(src: string): ResultadoParseDetallado {
  const errores: DslError[] = [];
  const avisos: DslError[] = [];
  const ls = lineas(src);
  const devices: Record<string, DeviceDecl> = {};
  const origen: Origen = { declaraciones: {}, vias: [], enclavamientos: [] };
  const usados = new Set<string>();
  /** Designaciones cuya declaración falló (no se repite «no está declarado»). */
  const fallidas = new Set<string>();
  let titulo: string | undefined;

  // ---------------------------------------------------------------- 1.ª pasada: declaraciones
  const directivas: Linea[] = [];
  for (const l of ls) {
    const cuerpo = l.texto.slice(l.col - 1);
    if (DIRECTIVA.test(cuerpo)) {
      directivas.push(l);
      continue;
    }
    const md = DECLARACION.exec(cuerpo);
    const malTag = md ? null : /^(\S+?)\s*=/.exec(cuerpo);
    if (malTag) {
      errores.push(err(l.n, l.col, `«${malTag[1]}» no es una designación válida: usa letras y un número, p. ej. K1, S2 o H1`));
      continue;
    }
    if (!md) {
      errores.push(
        err(l.n, l.col, 'No entiendo esta línea: se esperaba una declaración («K1 = contactor») o una directiva (via:, alimentacion:, potencia:, enclavamiento:, retardo:)'),
      );
      continue;
    }
    declarar(l, md[1] ?? '', l.col - 1 + md[0].length);
  }

  function declarar(l: Linea, crudo: string, desde: number): void {
    const tag = normalizarTag(crudo);
    if (!RE_TAG.test(tag)) {
      errores.push(err(l.n, l.col, `«${crudo}» no es una designación válida: usa letras y un número, p. ej. K1, S2 o H1`));
      return;
    }
    const previo = origen.declaraciones[tag];
    if (previo) {
      errores.push(err(l.n, l.col, `-${tag} ya está declarado en la línea ${previo.linea}`));
      return;
    }
    const { ps, errores: ep } = palabrasDeclaracion(l.texto, desde, l.n);
    errores.push(...ep);
    const [primera, ...resto] = ps;
    if (!primera || primera.t !== 'palabra') {
      fallidas.add(tag);
      errores.push(err(l.n, l.col, `Falta el tipo de -${tag}: p. ej. «${tag} = contactor». Tipos: ${TIPOS.join(', ')}`));
      return;
    }
    const kind = normalizar(primera.v) as DeviceKind;
    if (!(TIPOS as readonly string[]).includes(kind)) {
      fallidas.add(tag);
      const s = sugerir(kind, TIPOS);
      errores.push(
        err(l.n, primera.col, `Tipo de dispositivo desconocido: «${primera.v}».${s ? ` ¿Quisiste decir «${s}»?` : ` Tipos válidos: ${TIPOS.join(', ')}`}`),
      );
      return;
    }
    const d: DeviceDecl = { tag, kind };
    if (INFO[kind].retencion) d.latching = true;
    let rotulo = false;
    for (const p of resto) {
      if (p.t === 'rotulo') {
        if (rotulo) errores.push(err(l.n, p.col, `-${tag} tiene dos rótulos: usa uno solo`));
        else if (!p.v) errores.push(err(l.n, p.col, `Rótulo vacío en -${tag}`));
        else d.label = p.v;
        rotulo = true;
        continue;
      }
      const w = normalizar(p.v);
      const color = COLORES[w];
      if (color) {
        if (kind !== 'lampara') errores.push(err(l.n, p.col, `El color solo se usa en lámparas (-${tag} es ${INFO[kind].conArticulo})`));
        else if (d.color) errores.push(err(l.n, p.col, `-${tag} tiene dos colores: usa uno solo`));
        else d.color = color;
        continue;
      }
      if (w === 'retencion' || w === 'con-retencion') {
        d.latching = true;
        continue;
      }
      if (w === 'momentaneo' || w === 'sin-retencion') {
        delete d.latching;
        continue;
      }
      if (parsearDuracion(p.v) !== null) {
        errores.push(err(l.n, p.col, `Escribe el tiempo en una línea aparte: «retardo: ${tag} ${p.v}»`));
        continue;
      }
      errores.push(
        err(
          l.n,
          p.col,
          `No entiendo «${p.v}» en la declaración de -${tag}: después del tipo puede ir un color (solo lámparas: verde, ámbar, rojo, blanco, azul), un rótulo entre comillas y «retencion»`,
        ),
      );
    }
    if (kind === 'lampara' && !d.color) avisos.push(err(l.n, l.col, `La lámpara -${tag} no tiene color: añade verde, ámbar, rojo, blanco o azul`));
    if (kind === 'lampara' && d.color && d.color !== 'ambar' && d.label && /falla/i.test(d.label)) {
      avisos.push(err(l.n, l.col, `-${tag} señaliza una falla: según IEC 60204-1 la lámpara de falla es ámbar`));
    }
    devices[tag] = d;
    origen.declaraciones[tag] = { linea: l.n, columna: l.col };
  }

  // ---------------------------------------------------------------- 2.ª pasada: directivas
  let alimentacion: Programa['alimentacion'];
  let lineaAlim = 0;
  let potencia: Programa['potencia'];
  const enclavamientos: [string, string][] = [];
  const retardos = new Map<string, number>();
  const vias: Via[] = [];
  /** Conductores {n} ya usados: etiqueta → posición. */
  const hilos = new Map<string, { via: number; linea: number }>();
  /** Contactos físicos ya usados: elId → posición. */
  const contactos = new Map<string, { via: number; linea: number }>();
  /** Bornes de contacto ya usados: «K6:14» → contacto al que pertenecen (un borne, un contacto). */
  const bornes = new Map<string, { par: string; a: string; via: number; linea: number }>();
  /** Vías con algún error: se omiten las validaciones globales que darían errores en cascada. */
  let viasConError = 0;
  /** Cargas ya usadas: designación → posición. */
  const cargas = new Map<string, { via: number; linea: number }>();
  /** Inicio de cada vía: borne común de conmutados por dispositivo (para el aviso de comunes). */
  const comunes = new Map<string, { nodo: string; via: number; linea: number; col: number; par: string }>();

  const declarado = (tag: string, linea: number, col: number): DeviceDecl | undefined => {
    const d = devices[tag];
    if (!d) {
      if (!fallidas.has(tag)) {
        errores.push(err(linea, col, `-${tag} no está declarado: añade una línea como «${tag} = ${sugerirTipo(tag)}»`));
      }
      return undefined;
    }
    usados.add(tag);
    return d;
  };

  for (const l of directivas) {
    const cuerpo = l.texto.slice(l.col - 1);
    const m = DIRECTIVA.exec(cuerpo);
    const clave = normalizar(m?.[1] ?? '');
    const desde = l.col - 1 + (m?.[0].length ?? 0);
    const resto = l.texto.slice(desde);
    const colResto = desde + 1 + (resto.length - resto.trimStart().length);
    switch (clave) {
      case 'titulo':
        titulo = resto.trim().replace(/^["«](.*)["»]$/, '$1');
        break;
      case 'alimentacion':
        parsearAlimentacion(l, resto, colResto);
        break;
      case 'potencia':
        parsearPotencia(l, resto, colResto);
        break;
      case 'enclavamiento':
        parsearEnclavamiento(l, resto, colResto);
        break;
      case 'retardo':
        parsearRetardo(l, resto, colResto);
        break;
      default:
        parsearVia(l, desde);
    }
  }

  function parsearAlimentacion(l: Linea, resto: string, col: number): void {
    if (alimentacion) {
      errores.push(err(l.n, l.col, `«alimentacion:» ya se indicó en la línea ${lineaAlim}`));
      return;
    }
    lineaAlim = l.n;
    const textos: string[] = [];
    const a: NonNullable<Programa['alimentacion']> = { texto: '' };
    const base = col - (resto.length - resto.trimStart().length);
    let off = 0;
    for (const parte of resto.split(',')) {
      const c = base + off + (parte.length - parte.trimStart().length);
      off += parte.length + 1;
      const p = parte.trim();
      if (!p) continue;
      const tag = normalizarTag(p);
      if (!RE_TAG.test(tag) || !/^-?[A-Za-z]+\d+$/.test(p)) {
        textos.push(p);
        continue;
      }
      const d = declarado(tag, l.n, c);
      if (!d) continue;
      if (d.kind === 'fusible') {
        if (a.fusible) errores.push(err(l.n, c, `En «alimentacion:» va un solo fusible (-${a.fusible} y -${tag})`));
        else a.fusible = tag;
      } else if (d.kind === 'transformador') {
        if (a.transformador) errores.push(err(l.n, c, `En «alimentacion:» va un solo transformador (-${a.transformador} y -${tag})`));
        else a.transformador = tag;
      } else {
        errores.push(err(l.n, c, `En «alimentacion:» solo van el fusible y el transformador del mando; -${tag} es ${INFO[d.kind].conArticulo}`));
      }
    }
    a.texto = textos.join(', ');
    alimentacion = a;
  }

  function parsearPotencia(l: Linea, resto: string, col: number): void {
    if (potencia) {
      errores.push(err(l.n, l.col, `«potencia:» ya se indicó en la línea ${origen.potencia?.linea ?? '?'}`));
      return;
    }
    const partes = [...resto.matchAll(/\S+/g)].map((x) => ({ v: x[0], col: col + (x.index ?? 0) - (resto.length - resto.trimStart().length) }));
    const [p0, ...tags] = partes;
    if (!p0) {
      errores.push(err(l.n, l.col, '«potencia:» necesita una plantilla y sus aparatos, p. ej. «potencia: directo Q1 K1 F2 M1»'));
      return;
    }
    const nombre = normalizar(p0.v).replace(/[–—]/g, '-') as Plantilla;
    if (!PLANTILLAS.includes(nombre)) {
      const s = sugerir(nombre, PLANTILLAS);
      errores.push(err(l.n, p0.col, `Plantilla de potencia desconocida: «${p0.v}».${s ? ` ¿Quisiste decir «${s}»?` : ''} Usa directo, inversion o estrella-triangulo`));
      return;
    }
    origen.potencia = { linea: l.n, columna: l.col };
    const roles: Record<string, string> = {};
    const contactores: { tag: string; col: number }[] = [];
    const vistos = new Set<string>();
    let ok = true;
    for (const t of tags) {
      const tag = normalizarTag(t.v);
      if (!RE_TAG.test(tag)) {
        errores.push(err(l.n, t.col, `«${t.v}» no es una designación válida: usa letras y un número, p. ej. Q1, K1 o M1`));
        ok = false;
        continue;
      }
      if (vistos.has(tag)) {
        errores.push(err(l.n, t.col, `-${tag} está repetido en «potencia:»`));
        ok = false;
        continue;
      }
      vistos.add(tag);
      const d = devices[tag];
      if (d) usados.add(tag);
      const kind = d?.kind;
      if (kind === 'interruptor' || kind === 'guardamotor' || (!d && /^Q/.test(tag))) {
        if (roles['interruptor']) {
          errores.push(err(l.n, t.col, `«potencia:» lleva un solo interruptor (-${roles['interruptor']} y -${tag})`));
          ok = false;
        } else roles['interruptor'] = tag;
      } else if (kind === 'rele-termico') {
        if (roles['termico']) {
          errores.push(err(l.n, t.col, `«potencia:» lleva un solo relé térmico (-${roles['termico']} y -${tag})`));
          ok = false;
        } else roles['termico'] = tag;
      } else if (kind === 'motor' || (!d && /^M/.test(tag))) {
        if (roles['motor']) {
          errores.push(err(l.n, t.col, `«potencia:» lleva un solo motor (-${roles['motor']} y -${tag})`));
          ok = false;
        } else roles['motor'] = tag;
      } else if (kind === 'contactor') {
        contactores.push({ tag, col: t.col });
      } else if (!d) {
        errores.push(err(l.n, t.col, `-${tag} no está declarado: en «potencia:» los contactores y el relé térmico deben estar declarados (p. ej. «${tag} = ${sugerirTipo(tag)}»)`));
        ok = false;
      } else {
        errores.push(err(l.n, t.col, `-${tag} no puede ir en el circuito de potencia: es ${INFO[d.kind].conArticulo}`));
        ok = false;
      }
    }
    const papeles = ROLES_PLANTILLA[nombre].filter((r) => r !== 'interruptor' && r !== 'termico' && r !== 'motor');
    const ej = `p. ej. «potencia: ${ejemploPotencia(nombre)}»`;
    if (ok && contactores.length !== papeles.length) {
      const nombres = papeles.map((r) => NOMBRE_ROL[r] ?? r).join(', ');
      errores.push(err(l.n, p0.col, `La plantilla «${nombre}» necesita ${papeles.length === 1 ? 'un contactor' : `${papeles.length} contactores`} (${nombres}) y hay ${contactores.length}: ${ej}`));
      ok = false;
    }
    if (ok && !roles['interruptor']) {
      errores.push(err(l.n, p0.col, `Falta el interruptor de potencia (p. ej. Q1): ${ej}`));
      ok = false;
    }
    if (ok && !roles['motor']) {
      errores.push(err(l.n, p0.col, `Falta el motor (p. ej. M1): ${ej}`));
      ok = false;
    }
    const q = roles['interruptor'];
    if (ok && !roles['termico'] && !(q && devices[q]?.kind === 'guardamotor')) {
      errores.push(err(l.n, p0.col, `Falta el relé térmico (p. ej. F2) o un guardamotor como interruptor: ${ej}`));
      ok = false;
    }
    if (!ok) return;
    papeles.forEach((r, i) => {
      const c = contactores[i];
      if (c) roles[r] = c.tag;
    });
    potencia = { plantilla: nombre, map: roles };
  }

  function parsearEnclavamiento(l: Linea, resto: string, col: number): void {
    const off = resto.length - resto.trimStart().length;
    const partes = [...resto.matchAll(/\S+/g)].map((x) => ({ v: x[0], col: col + (x.index ?? 0) - off }));
    if (partes.length !== 2) {
      errores.push(err(l.n, l.col, '«enclavamiento:» une dos contactores: escribe, p. ej., «enclavamiento: K1 K2»'));
      return;
    }
    const [a, b] = partes.map((p) => ({ tag: normalizarTag(p.v), col: p.col }));
    if (!a || !b) return;
    let ok = true;
    for (const x of [a, b]) {
      const d = declarado(x.tag, l.n, x.col);
      if (!d) ok = false;
      else if (d.kind !== 'contactor' && d.kind !== 'rele') {
        errores.push(err(l.n, x.col, `-${x.tag} es ${INFO[d.kind].conArticulo}: el enclavamiento mecánico une dos contactores`));
        ok = false;
      }
    }
    if (ok && a.tag === b.tag) {
      errores.push(err(l.n, b.col, `Un contactor no se enclava consigo mismo (-${a.tag})`));
      ok = false;
    }
    if (ok && enclavamientos.some(([x, y]) => (x === a.tag && y === b.tag) || (x === b.tag && y === a.tag))) {
      avisos.push(err(l.n, l.col, `El enclavamiento entre -${a.tag} y -${b.tag} ya está indicado`));
      ok = false;
    }
    if (!ok) return;
    enclavamientos.push([a.tag, b.tag]);
    origen.enclavamientos.push({ linea: l.n, columna: l.col });
  }

  function parsearRetardo(l: Linea, resto: string, col: number): void {
    const m = /^\s*(-?[A-Za-z][A-Za-z0-9]*)\s+(.+?)\s*$/.exec(resto);
    if (!m) {
      errores.push(err(l.n, l.col, '«retardo:» lleva el temporizador y el tiempo, p. ej. «retardo: K4 6s»'));
      return;
    }
    const tag = normalizarTag(m[1] ?? '');
    const colTag = col;
    const tiempo = m[2] ?? '';
    const colT = col + resto.trimStart().indexOf(tiempo);
    const d = declarado(tag, l.n, colTag);
    if (!d) return;
    if (d.kind !== 'temporizador-on' && d.kind !== 'temporizador-off' && d.kind !== 'rele-supervision') {
      errores.push(err(l.n, colTag, `-${tag} es ${INFO[d.kind].conArticulo}: «retardo:» solo se usa con temporizador-on, temporizador-off o rele-supervision`));
      return;
    }
    const ms = parsearDuracion(tiempo);
    if (ms === null) {
      errores.push(err(l.n, colT, `Tiempo no válido «${tiempo}»: usa segundos o milisegundos, p. ej. 6s, 1,5 s o 500ms`));
      return;
    }
    if (ms < 100 || ms > 3600000) {
      errores.push(err(l.n, colT, 'El retardo debe estar entre 0,1 s y 3600 s'));
      return;
    }
    const previo = retardos.get(tag);
    if (previo !== undefined) {
      errores.push(err(l.n, l.col, `El retardo de -${tag} ya se indicó en la línea ${previo}`));
      return;
    }
    retardos.set(tag, l.n);
    d.presetMs = ms;
  }

  /* ------------------------------------------------------------------------------------ vías */

  function parsearVia(l: Linea, desde: number): void {
    const antes = errores.length;
    parsearViaInterna(l, desde);
    if (errores.length > antes) {
      viasConError++;
      registrarParcial(l, desde, vias.length);
    }
  }

  /**
   * Una vía con errores se descarta (o queda incompleta): se registran sus aparatos como usados y
   * sus conductores {n} como existentes, para no encadenar errores falsos en las vías siguientes
   * («{3} no aparece en ninguna vía anterior», «-S1 está declarado pero no se usa»).
   */
  function registrarParcial(l: Linea, desde: number, nVia: number): void {
    for (const t of tokensVia(l.texto, desde, l.n).toks) {
      if ((t.t === 'tag' || t.t === 'contacto') && devices[t.tag]) usados.add(t.tag);
      if (t.t === 'hilo' && !hilos.has(t.label)) hilos.set(t.label, { via: nVia, linea: l.n });
    }
  }

  function parsearViaInterna(l: Linea, desde: number): void {
    const nVia = vias.length + 1;
    const { toks, errores: el } = tokensVia(l.texto, desde, l.n);
    errores.push(...el);
    if (el.length) {
      origen.vias.push({ linea: l.n, columna: l.col });
      vias.push({ n: nVia, body: { t: 'series', items: [] }, load: null });
      return;
    }
    if (!toks.length) {
      errores.push(err(l.n, l.col, 'La vía está vacía: escribe los contactos y, al final, la carga (p. ej. «via: S1[11-12] K1»)'));
      return;
    }
    // Sintaxis: serie := elem* ; elem := contacto | tag | hilo | ( serie ( | serie )+ )
    let i = 0;
    let malo = false;
    const serie = (): Nodo[] => {
      const items: Nodo[] = [];
      while (i < toks.length) {
        const t = toks[i];
        if (!t || t.t === ')' || t.t === '|') break;
        i++;
        if (t.t === '(') {
          const ramas: Nodo[][] = [serie()];
          while (toks[i]?.t === '|') {
            i++;
            ramas.push(serie());
          }
          if (toks[i]?.t !== ')') {
            errores.push(err(l.n, t.col, `Falta cerrar el paréntesis abierto en la columna ${t.col}`));
            malo = true;
            return items;
          }
          i++;
          if (ramas.length === 1) {
            errores.push(err(l.n, t.col, 'Un paréntesis sin «|» no es un paralelo: escribe «( a | b )» o quita los paréntesis'));
            malo = true;
          } else if (ramas.some((r) => r.length === 0)) {
            errores.push(err(l.n, t.col, 'Rama vacía en el paralelo: cada rama necesita al menos un contacto o un conductor'));
            malo = true;
          }
          items.push({ k: 'par', ramas, col: t.col });
        } else if (t.t === 'contacto') items.push({ k: 'contacto', tok: t });
        else if (t.t === 'tag') items.push({ k: 'tag', tok: t });
        else if (t.t === 'hilo') items.push({ k: 'hilo', tok: t });
      }
      return items;
    };
    const items = serie();
    if (i < toks.length) {
      const t = toks[i];
      if (t?.t === ')') errores.push(err(l.n, t.col, 'Sobra un «)»: no hay paréntesis abierto'));
      else if (t) errores.push(err(l.n, t.col, '«|» solo va dentro de un paréntesis: «( a | b )»'));
      malo = true;
    }
    origen.vias.push({ linea: l.n, columna: l.col });
    if (malo) {
      vias.push({ n: nVia, body: { t: 'series', items: [] }, load: null });
      return;
    }

    // Inicio en un conductor existente: «via: {4} K4[15-16] K2».
    let cuerpo = items;
    let inicio = 'barra';
    const p0 = items[0];
    if (p0?.k === 'hilo') {
      const h = hilos.get(p0.tok.label);
      if (!h) {
        errores.push(
          err(l.n, p0.tok.col, `La vía empieza en el conductor {${p0.tok.label}}, pero {${p0.tok.label}} no aparece en ninguna vía anterior`),
        );
        vias.push({ n: nVia, body: { t: 'series', items: [] }, load: null });
        return;
      }
      inicio = `{${p0.tok.label}}`;
    }

    // La carga: el primer dispositivo «de carga» suelto debe ser el último elemento.
    let load: Via['load'] = null;
    const esCargaTok = (n: Nodo): boolean => {
      if (n.k !== 'tag' && n.k !== 'contacto') return false;
      const d = devices[n.tok.tag];
      if (!d || !INFO[d.kind].carga) return false;
      if (n.k === 'tag') return true;
      // Bornes de carga en cualquier orden (K1[A2-A1] es una carga con los bornes invertidos).
      const bc = (b: string) => /^[AX]\d$/.test(b);
      return (bc(n.tok.a) && bc(n.tok.b)) || /^(A1|X1)$/.test(n.tok.a) || /^(A2|X2)$/.test(n.tok.b) || INFO[d.kind].familias.length === 0;
    };
    const iCarga = cuerpo.findIndex(esCargaTok);
    const ultimo = cuerpo[cuerpo.length - 1];
    if (iCarga >= 0 && iCarga < cuerpo.length - 1) {
      const c = cuerpo[iCarga] as Extract<Nodo, { k: 'tag' | 'contacto' }>;
      const sig = cuerpo[iCarga + 1] as Nodo;
      const dc = devices[c.tok.tag];
      if (c.k === 'contacto' && dc && INFO[dc.kind].familias.length === 0 && !/^X\d$/.test(c.tok.a)) {
        errores.push(err(l.n, c.tok.col, `-${c.tok.tag} es ${INFO[dc.kind].conArticulo}: no tiene contactos; va sola al final de la vía, como carga`));
      } else {
        errores.push(err(l.n, colDe(sig), `Nada puede ir después de la carga -${c.tok.tag}: mueve lo que sigue antes de la carga o llévalo a otra vía`));
      }
      vias.push({ n: nVia, body: { t: 'series', items: [] }, load: null });
      return;
    }
    if (iCarga === cuerpo.length - 1 && ultimo && (ultimo.k === 'tag' || ultimo.k === 'contacto')) {
      const tag = ultimo.tok.tag;
      const d = declarado(tag, l.n, ultimo.tok.col) as DeviceDecl;
      const tc = INFO[d.kind].carga ?? 'coil';
      const bc = bornesCarga(tc);
      if (ultimo.k === 'contacto' && (ultimo.tok.a !== bc[0] || ultimo.tok.b !== bc[1])) {
        const que = tc === 'lamp' ? 'La lámpara' : tc === 'horn' ? 'La bocina' : 'La bobina';
        errores.push(err(l.n, ultimo.tok.col, `${que} de -${tag} se conecta por ${bc[0]}-${bc[1]}, no por ${ultimo.tok.a}-${ultimo.tok.b}`));
      }
      const previa = cargas.get(tag);
      if (previa) {
        const que = tc === 'lamp' ? 'La lámpara' : tc === 'horn' ? 'La bocina' : 'La bobina de';
        errores.push(
          err(
            l.n,
            ultimo.tok.col,
            `${que} -${tag} ya es la carga de la vía ${previa.via} (línea ${previa.linea}): cada carga se dibuja una sola vez; usa un contacto de -${tag} si lo necesitas en otra vía`,
          ),
        );
      } else cargas.set(tag, { via: nVia, linea: l.n });
      load = { dev: tag, terms: bc };
      cuerpo = cuerpo.slice(0, -1);
    } else if (ultimo) {
      // Sin carga al final. Si el último es un dispositivo sin bornes, ya avisará convertir().
      const du = ultimo.k === 'tag' || ultimo.k === 'contacto' ? devices[ultimo.tok.tag] : undefined;
      const noDeclarado = (ultimo.k === 'tag' || ultimo.k === 'contacto') && !du;
      const sinBornes = ultimo.k === 'tag' && du !== undefined && !esConductorSerie(du.kind);
      if (!sinBornes && !noDeclarado) {
        errores.push(err(l.n, colDe(ultimo), 'La vía no termina en una carga: después del último contacto escribe la bobina o la lámpara (p. ej. «K1» o «H1»)'));
      }
    }
    if (inicio !== 'barra') cuerpo = cuerpo.slice(1);

    const convertir = (ns: readonly Nodo[], dentroParalelo: boolean): PathItem[] => {
      const out: PathItem[] = [];
      for (const n of ns) {
        if (n.k === 'par') {
          out.push({ t: 'parallel', branches: n.ramas.map((r) => ({ t: 'series', items: convertir(r, true) })) });
          continue;
        }
        if (n.k === 'hilo') {
          const lab = n.tok.label;
          const previo = hilos.get(lab);
          if (previo) {
            errores.push(
              err(l.n, n.tok.col, `El conductor {${lab}} ya aparece en la vía ${previo.via} (línea ${previo.linea}): para arrancar una vía en ese punto, empieza la vía con {${lab}}`),
            );
          } else hilos.set(lab, { via: nVia, linea: l.n });
          out.push({ t: 'wire', label: lab });
          continue;
        }
        const tag = n.tok.tag;
        const d = declarado(tag, l.n, n.tok.col);
        if (!d) continue;
        const info = INFO[d.kind];
        if (alimentacion?.fusible === tag || alimentacion?.transformador === tag) {
          errores.push(err(l.n, n.tok.col, `-${tag} ya está en «alimentacion:»: no lo repitas en una vía`));
          continue;
        }
        if (d.kind === 'motor') {
          errores.push(err(l.n, n.tok.col, `-${tag} es un motor: va en el circuito de potencia («potencia: …»), no en una vía de mando`));
          continue;
        }
        if (d.kind === 'transformador') {
          errores.push(err(l.n, n.tok.col, `-${tag} es un transformador: va en «alimentacion: …», no en una vía`));
          continue;
        }
        if (info.carga && (n.k === 'tag' || info.familias.length === 0 || /^(A|X)\d$/.test(n.tok.a))) {
          errores.push(
            err(
              l.n,
              n.tok.col,
              dentroParalelo
                ? `La carga -${tag} no puede ir dentro de un paralelo: cada vía tiene una sola carga, al final`
                : `-${tag} es ${info.conArticulo}: ${info.familias.length ? `su bobina solo puede ir al final de la vía; para usar un contacto escribe, p. ej., ${tag}[13-14]` : 'no tiene contactos; va sola al final de la vía, como carga'}`,
            ),
          );
          continue;
        }
        if (esConductorSerie(d.kind) && (n.k === 'tag' || (n.tok.a === '1' && n.tok.b === '2'))) {
          if (contactos.has(tag)) {
            const p = contactos.get(tag);
            errores.push(err(l.n, n.tok.col, `-${tag} ya está en la vía ${p?.via} (línea ${p?.linea}): un aparato se dibuja una sola vez`));
            continue;
          }
          contactos.set(tag, { via: nVia, linea: l.n });
          out.push({ t: 'contact', dev: tag, terms: ['1', '2'], nc: false, line: l.n, col: n.tok.col });
          continue;
        }
        if (n.k === 'tag') {
          const ej = info.familias.includes('especial-nc') && !info.familias.includes('nc') ? `${tag}[95-96]` : `${tag}[11-12] (NC) o ${tag}[13-14] (NA)`;
          errores.push(err(l.n, n.tok.col, `Faltan los bornes de -${tag}: escribe, p. ej., ${ej}`));
          continue;
        }
        const r = analizarBornes(d.kind, tag, n.tok.a, n.tok.b);
        if ('error' in r) {
          errores.push(err(l.n, n.tok.col, r.error));
          continue;
        }
        const par = `${n.tok.a}-${n.tok.b}`;
        const elId = `${tag}:${par}`;
        const previo = contactos.get(elId);
        if (previo) {
          const ocupados = new Set([...contactos.keys()].filter((k) => k.startsWith(`${tag}:`)).map((k) => k.slice(tag.length + 1)));
          const libre = d.kind === 'rele-termico' || r.timed ? undefined : contactoLibre(r.nc, ocupados);
          errores.push(
            err(
              l.n,
              n.tok.col,
              `El contacto ${par} de -${tag} ya se usó en la vía ${previo.via} (línea ${previo.linea}): cada contacto físico aparece una sola vez${libre ? `; usa otro contacto libre, p. ej. ${libre}` : ''}`,
            ),
          );
          continue;
        }
        // Un borne pertenece a un solo contacto, salvo el común de un conmutado (x1 con x2/x4,
        // x5 con x6/x8), que es el primer borne de los dos contactos.
        const choque = [n.tok.a, n.tok.b]
          .map((bn) => ({ bn, prev: bornes.get(`${tag}:${bn}`) }))
          .find(({ bn, prev }) => prev && !(bn === n.tok.a && bn === prev.a && /[15]$/.test(bn)));
        if (choque?.prev) {
          errores.push(
            err(l.n, n.tok.col, `El borne ${choque.bn} de -${tag} ya es del contacto ${choque.prev.par} (vía ${choque.prev.via}): un borne pertenece a un solo contacto`),
          );
          continue;
        }
        for (const bn of [n.tok.a, n.tok.b]) if (!bornes.has(`${tag}:${bn}`)) bornes.set(`${tag}:${bn}`, { par, a: n.tok.a, via: nVia, linea: l.n });
        contactos.set(elId, { via: nVia, linea: l.n });
        // Borne común de conmutados (x1 con x2/x4, x5 con x6/x8): mismo punto de partida.
        const fa = n.tok.a.slice(-1);
        if ((fa === '1' || fa === '5') && !dentroParalelo && out.length === 0) {
          const clave = `${tag}:${n.tok.a}`;
          const previa = comunes.get(clave);
          if (previa && previa.nodo !== inicio) {
            avisos.push(
              err(
                l.n,
                n.tok.col,
                `Los contactos ${previa.par} y ${par} de -${tag} comparten el borne común ${n.tok.a}, pero arrancan en puntos distintos (vías ${previa.via} y ${nVia})`,
              ),
            );
          } else if (!previa) comunes.set(clave, { nodo: inicio, via: nVia, linea: l.n, col: n.tok.col, par });
        }
        const item: PathItem = { t: 'contact', dev: tag, terms: [n.tok.a, n.tok.b], nc: r.nc, line: l.n, col: n.tok.col };
        if (r.timed) item.timed = r.timed;
        out.push(item);
      }
      return out;
    };
    const inicioItems: PathItem[] = inicio !== 'barra' ? [{ t: 'wire', label: inicio.slice(1, -1) }] : [];
    const body = convertir(cuerpo, false);
    avisoSupervision(body, load);
    vias.push({ n: nVia, body: { t: 'series', items: [...inicioItems, ...body] }, load });
  }

  /**
   * El relé de supervisión de red es de seguridad positiva: su NC (x1-x2) se cierra con falla de
   * red. En serie con una bobina, la máquina no arrancaría con la red sana y sí con una fase perdida.
   */
  function avisoSupervision(items: readonly PathItem[], load: Via['load']): void {
    const dc = load ? devices[load.dev] : undefined;
    const tc = dc ? INFO[dc.kind].carga : undefined;
    if (!load || (tc !== 'coil' && tc !== 'timer-coil')) return;
    const ir = (xs: readonly PathItem[]): void => {
      for (const it of xs) {
        if (it.t === 'series' || it.t === 'parallel') ir(it.t === 'series' ? it.items : it.branches);
        else if (it.t === 'contact' && it.nc && devices[it.dev]?.kind === 'rele-supervision') {
          const na = `${it.terms[0]}-${it.terms[0].slice(0, -1)}4`;
          avisos.push(
            err(
              it.line,
              it.col,
              `El contacto ${it.terms[0]}-${it.terms[1]} de -${it.dev} se cierra con falla de red (el relé de supervisión está energizado con la red sana): para que -${load.dev} funcione solo con la red sana usa ${it.dev}[${na}] en serie con el mando`,
            ),
          );
        }
      }
    };
    ir(items);
  }

  // ---------------------------------------------------------------- validaciones globales
  // Con alguna vía errónea (descartada o incompleta) se omiten las validaciones que dependen de
  // todas las vías: darían errores en cascada que confunden (p. ej. «su bobina no aparece»).
  if (!vias.length && !errores.length) {
    errores.push(err(ls[0]?.n ?? 1, 1, 'El esquema no tiene ninguna vía: añade al menos una línea «via: …» (p. ej. «via: S1[11-12] K1»)'));
  }
  if (potencia && viasConError === 0) {
    const pos = origen.potencia ?? { linea: 1, columna: 1 };
    for (const [rol, tag] of Object.entries(potencia.map)) {
      if (rol === 'interruptor' || rol === 'termico' || rol === 'motor') continue;
      if (!cargas.has(tag)) errores.push(err(pos.linea, pos.columna, `-${tag} está en el circuito de potencia, pero su bobina no aparece en ninguna vía`));
    }
  }
  if (viasConError === 0) enclavamientos.forEach(([a, b], k) => {
    const pos = origen.enclavamientos[k] ?? { linea: 1, columna: 1 };
    for (const t of [a, b]) if (!cargas.has(t)) errores.push(err(pos.linea, pos.columna, `-${t} no tiene bobina en ninguna vía: el enclavamiento mecánico une dos bobinas`));
  });
  for (const [tag, d] of Object.entries(devices)) {
    const pos = origen.declaraciones[tag] ?? { linea: 1, columna: 1 };
    if ((d.kind === 'temporizador-on' || d.kind === 'temporizador-off') && d.presetMs === undefined) {
      avisos.push(err(pos.linea, pos.columna, `El temporizador -${tag} no tiene «retardo:»; se usarán 5 s (p. ej. «retardo: ${tag} 6s»)`));
    }
    if (viasConError > 0) continue;
    if (!usados.has(tag)) avisos.push(err(pos.linea, pos.columna, `-${tag} está declarado pero no se usa`));
    else if (tieneBobina(d.kind) && !cargas.has(tag) && [...contactos.keys()].some((k) => k.startsWith(`${tag}:`))) {
      avisos.push(err(pos.linea, pos.columna, `-${tag} tiene contactos en el esquema, pero su bobina no está en ninguna vía`));
    }
  }

  const res: ResultadoParseDetallado = { errores: ordenar(errores), avisos: ordenar(avisos), origen };
  if (!errores.length) {
    const programa: Programa = { devices, vias, enclavamientos };
    if (titulo) programa.titulo = titulo;
    if (alimentacion) programa.alimentacion = alimentacion;
    if (potencia) programa.potencia = potencia;
    res.programa = programa;
  }
  return res;
}

const NOMBRE_ROL: Readonly<Record<string, string>> = {
  linea: 'línea',
  adelante: 'adelante',
  atras: 'atrás',
  estrella: 'estrella',
  triangulo: 'triángulo',
};

function ejemploPotencia(p: Plantilla): string {
  if (p === 'directo') return 'directo Q1 K1 F2 M1';
  if (p === 'inversion') return 'inversion Q1 K1 K2 F2 M1';
  return 'estrella-triangulo Q1 K1 K2 K3 F2 M1';
}

/** Tipo probable según la letra IEC de la designación (para los mensajes). */
function sugerirTipo(tag: string): string {
  const l = tag[0] ?? '';
  return { K: 'contactor', S: 'pulsador', H: 'lampara', F: 'fusible', Q: 'interruptor', M: 'motor', T: 'transformador', B: 'sensor' }[l] ?? 'contactor';
}

export { NOMBRE_PLANTILLA };
