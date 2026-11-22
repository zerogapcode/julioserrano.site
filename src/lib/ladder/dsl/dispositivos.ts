/**
 * Metadatos de los tipos de dispositivo del DSL de esquemas: nombres en español, qué cargas
 * pueden ser, qué bornes de contacto admiten y con qué símbolo IEC 60617 se dibujan.
 * Puro (sin DOM ni Astro): lo usan el parser, el compilador, la disposición y la descripción.
 */
import type { Actuador } from '../../iec/types.ts';
import type { DeviceKind } from '../types.ts';

export const TIPOS: readonly DeviceKind[] = [
  'fusible', 'interruptor', 'guardamotor', 'rele-termico', 'pulsador', 'pulsador-emergencia',
  'selector', 'contactor', 'rele', 'temporizador-on', 'temporizador-off', 'lampara', 'bocina',
  'rele-supervision', 'rele-nivel', 'final-de-carrera', 'presostato', 'flotador', 'sensor',
  'motor', 'transformador',
];

export type TipoCarga = 'coil' | 'timer-coil' | 'lamp' | 'horn';

/** Familias de bornes de contacto (cifras de función IEC 60947-5-1). */
type Familia = 'nc' | 'na' | 'conmutado' | 'especial-nc' | 'especial-na' | 'especial-conmutado';

export interface InfoTipo {
  /** «contactor», «relé térmico»… (para «del contactor -K1»). */
  nombre: string;
  /** «un contactor», «una lámpara». */
  conArticulo: string;
  /** «del contactor», «de la lámpara». */
  del: string;
  /** Tipo de carga si puede ir al final de una vía. */
  carga?: TipoCarga;
  /** Símbolo de la carga en src/lib/iec. */
  simboloCarga?: string;
  /** Familias de bornes de contacto admitidas (vacío: no tiene contactos de mando). */
  familias: readonly Familia[];
  /** Accionamiento dibujado en sus contactos normales. */
  actuador?: Actuador;
  /** Con retención por defecto (seta, selector, flotador…). */
  retencion?: boolean;
  /** Dispositivo de entrada manual o de proceso (su rótulo se escribe junto a cada contacto). */
  entrada?: boolean;
  /** Bornes válidos, para los mensajes de error. */
  ayudaBornes: string;
}

const SIMPLE: readonly Familia[] = ['nc', 'na'];
const AYUDA_SIMPLE = 'NC 11-12 o 21-22; NA 13-14 o 23-24';

export const INFO: Readonly<Record<DeviceKind, InfoTipo>> = {
  fusible: { nombre: 'fusible', conArticulo: 'un fusible', del: 'del fusible', familias: [], ayudaBornes: 'sin bornes: escribe solo la designación (F5)' },
  interruptor: {
    nombre: 'interruptor automático', conArticulo: 'un interruptor automático', del: 'del interruptor automático', familias: SIMPLE,
    ayudaBornes: 'sin bornes (Q2) para el propio interruptor; auxiliares NA 13-14 y NC 21-22',
  },
  guardamotor: {
    nombre: 'guardamotor', conArticulo: 'un guardamotor', del: 'del guardamotor', familias: [...SIMPLE, 'especial-nc', 'especial-na'],
    ayudaBornes: 'auxiliares NA 13-14 y NC 21-22; señal de disparo 95-96 (NC) y 97-98 (NA)',
  },
  'rele-termico': {
    nombre: 'relé térmico', conArticulo: 'un relé térmico', del: 'del relé térmico', familias: ['especial-nc', 'especial-na'], actuador: 'termico',
    ayudaBornes: '95-96 (NC) y 97-98 (NA)',
  },
  pulsador: { nombre: 'pulsador', conArticulo: 'un pulsador', del: 'del pulsador', familias: SIMPLE, actuador: 'pulsar', entrada: true, ayudaBornes: AYUDA_SIMPLE },
  'pulsador-emergencia': {
    nombre: 'pulsador de emergencia', conArticulo: 'un pulsador de emergencia', del: 'del pulsador de emergencia', familias: SIMPLE, actuador: 'seta',
    retencion: true, entrada: true, ayudaBornes: 'NC 11-12 o 21-22; NA 13-14 para señalización',
  },
  selector: { nombre: 'selector', conArticulo: 'un selector', del: 'del selector', familias: SIMPLE, actuador: 'girar', retencion: true, entrada: true, ayudaBornes: AYUDA_SIMPLE },
  contactor: {
    nombre: 'contactor', conArticulo: 'un contactor', del: 'del contactor', carga: 'coil', simboloCarga: 'bobina', familias: SIMPLE,
    ayudaBornes: 'NA 13-14, 23-24, 33-34, 43-44; NC 11-12, 21-22, 31-32, 41-42',
  },
  rele: {
    nombre: 'relé', conArticulo: 'un relé', del: 'del relé', carga: 'coil', simboloCarga: 'bobina', familias: [...SIMPLE, 'conmutado'],
    ayudaBornes: 'NC 11-12, NA 13-14, conmutado 11-12 / 11-14',
  },
  'temporizador-on': {
    nombre: 'temporizador a la conexión', conArticulo: 'un temporizador a la conexión', del: 'del temporizador a la conexión', carga: 'timer-coil',
    simboloCarga: 'bobina-retardo-on', familias: [...SIMPLE, 'conmutado', 'especial-nc', 'especial-na', 'especial-conmutado'],
    ayudaBornes: 'temporizados 15-16 (NC) y 15-18 (NA); instantáneos 11-12 (NC) y 13-14 (NA)',
  },
  'temporizador-off': {
    nombre: 'temporizador a la desconexión', conArticulo: 'un temporizador a la desconexión', del: 'del temporizador a la desconexión', carga: 'timer-coil',
    simboloCarga: 'bobina-retardo-off', familias: [...SIMPLE, 'conmutado', 'especial-nc', 'especial-na', 'especial-conmutado'],
    ayudaBornes: 'temporizados 15-16 (NC) y 15-18 (NA); instantáneos 11-12 (NC) y 13-14 (NA)',
  },
  lampara: { nombre: 'lámpara', conArticulo: 'una lámpara', del: 'de la lámpara', carga: 'lamp', simboloCarga: 'lampara', familias: [], ayudaBornes: 'X1-X2 (solo como carga)' },
  bocina: { nombre: 'bocina', conArticulo: 'una bocina', del: 'de la bocina', carga: 'horn', simboloCarga: 'bocina', familias: [], ayudaBornes: 'X1-X2 (solo como carga)' },
  'rele-supervision': {
    // Seguridad positiva: su relé de salida está energizado con la red sana. Dibujado en reposo
    // (sin red), 11-14 aparece abierto; con la red sana se cierra y deja pasar el mando.
    nombre: 'relé de supervisión de red', conArticulo: 'un relé de supervisión de red', del: 'del relé de supervisión de red', familias: ['nc', 'conmutado'],
    ayudaBornes: '11-14 (NA: cerrado con la red sana; va en serie con el mando) y 11-12 (NC: se cierra con falla de red o sin alimentación)',
  },
  'rele-nivel': {
    nombre: 'relé de nivel', conArticulo: 'un relé de nivel', del: 'del relé de nivel', carga: 'coil', simboloCarga: 'bobina', familias: [...SIMPLE, 'conmutado'],
    retencion: true, entrada: true, ayudaBornes: 'NC 11-12, NA 13-14, conmutado 11-12 / 11-14',
  },
  'final-de-carrera': {
    nombre: 'final de carrera', conArticulo: 'un final de carrera', del: 'del final de carrera', familias: SIMPLE, actuador: 'mecanico', entrada: true, ayudaBornes: AYUDA_SIMPLE,
  },
  presostato: { nombre: 'presostato', conArticulo: 'un presostato', del: 'del presostato', familias: SIMPLE, actuador: 'presion', retencion: true, entrada: true, ayudaBornes: AYUDA_SIMPLE },
  flotador: { nombre: 'flotador', conArticulo: 'un flotador', del: 'del flotador', familias: SIMPLE, actuador: 'flotador', retencion: true, entrada: true, ayudaBornes: AYUDA_SIMPLE },
  sensor: { nombre: 'sensor', conArticulo: 'un sensor', del: 'del sensor', familias: SIMPLE, entrada: true, ayudaBornes: AYUDA_SIMPLE },
  motor: { nombre: 'motor', conArticulo: 'un motor', del: 'del motor', familias: [], ayudaBornes: 'va en «potencia:», no en una vía' },
  transformador: { nombre: 'transformador', conArticulo: 'un transformador', del: 'del transformador', familias: [], ayudaBornes: 'va en «alimentacion:», no en una vía' },
};

/** Bornes de la carga según su tipo. */
export function bornesCarga(t: TipoCarga): [string, string] {
  return t === 'lamp' || t === 'horn' ? ['X1', 'X2'] : ['A1', 'A2'];
}

/** Dispositivos que se ponen en serie dentro de una vía sin bornes (conductor 'fuse' o 'breaker'). */
export function esConductorSerie(k: DeviceKind): boolean {
  return k === 'fusible' || k === 'interruptor';
}

/** Dispositivos cuyos contactos mueve una bobina de la propia vía de mando. */
export function tieneBobina(k: DeviceKind): boolean {
  return k === 'contactor' || k === 'rele' || k === 'temporizador-on' || k === 'temporizador-off' || k === 'rele-nivel';
}

export type AnalisisBornes = { nc: boolean; timed?: 'on' | 'off' } | { error: string };

const FAMILIA_DE: Readonly<Record<string, Familia>> = {
  '12': 'nc',
  '34': 'na',
  '14': 'conmutado',
  '56': 'especial-nc',
  '78': 'especial-na',
  '58': 'especial-conmutado',
};

/**
 * Valida un par de bornes de contacto para un tipo de dispositivo y deduce NA/NC (por la última
 * cifra del segundo borne: 2/6 = NC, 4/8 = NA) y si es temporizado (cifras de función 5-8 en un
 * temporizador). Devuelve `{ error }` con un mensaje en español si no corresponde.
 */
export function analizarBornes(kind: DeviceKind, tag: string, a: string, b: string): AnalisisBornes {
  const info = INFO[kind];
  const des = `-${tag}`;
  if (info.familias.length === 0) {
    if (info.carga) return { error: `${des} es ${info.conArticulo}: no tiene contactos; va sola al final de la vía, como carga` };
    if (kind === 'fusible') return { error: `${des} es un fusible: escríbelo sin bornes (${tag})` };
    return { error: `${des} es ${info.conArticulo}: ${info.ayudaBornes}` };
  }
  const ma = /^(\d)(\d)$/.exec(a);
  const mb = /^(\d)(\d)$/.exec(b);
  const ayuda = `usa ${info.ayudaBornes}`;
  if (!ma || !mb) {
    if (/^[1-6]$/.test(a) && /^[1-6]$/.test(b) && (kind === 'contactor' || kind === 'guardamotor' || kind === 'interruptor')) {
      if (kind === 'interruptor' && a === '1' && b === '2') return { nc: false };
      return {
        error: `1-2, 3-4 y 5-6 son contactos principales de ${des} (circuito de potencia): en el mando usa contactos auxiliares (${info.ayudaBornes})`,
      };
    }
    return { error: `Los bornes ${a}-${b} no corresponden a ${info.conArticulo} (${des}): ${ayuda}` };
  }
  const [, sa = '', fa = ''] = ma;
  const [, sb = '', fb = ''] = mb;
  if (Number(a) > Number(b) && sa === sb) return { error: `Escribe los bornes en orden: ${b}-${a}` };
  const fam = sa === sb ? FAMILIA_DE[`${fa}${fb}`] : undefined;
  const especial = fam === 'especial-nc' || fam === 'especial-na' || fam === 'especial-conmutado';
  // Relé térmico y señal del guardamotor: solo la serie 9 (95-96, 97-98).
  if ((kind === 'rele-termico' || kind === 'guardamotor') && especial && sa !== '9') {
    return { error: `Los bornes ${a}-${b} no corresponden a ${info.conArticulo} (${des}): ${ayuda}` };
  }
  if (kind !== 'rele-termico' && kind !== 'guardamotor' && sa === '9' && especial) {
    return { error: `Los bornes ${a}-${b} son de un relé térmico (95-96 / 97-98); ${des} es ${info.conArticulo}: ${ayuda}` };
  }
  if (!fam || !info.familias.includes(fam)) {
    if (kind === 'contactor' && especial) {
      return { error: `Los bornes ${a}-${b} son de un contacto temporizado o especial: declara un temporizador (p. ej. «K4 = temporizador-on») o usa en ${des} ${info.ayudaBornes}` };
    }
    return { error: `Los bornes ${a}-${b} no corresponden a ${info.conArticulo} (${des}): ${ayuda}` };
  }
  const nc = fb === '2' || fb === '6';
  if ((kind === 'temporizador-on' || kind === 'temporizador-off') && especial) return { nc, timed: kind === 'temporizador-on' ? 'on' : 'off' };
  return { nc };
}

/** Propone un contacto libre de la misma función (p. ej. 23-24 si 13-14 ya se usó). */
export function contactoLibre(nc: boolean, usados: ReadonlySet<string>): string | undefined {
  for (let s = 1; s <= 9; s++) {
    const par = nc ? `${s}1-${s}2` : `${s}3-${s}4`;
    if (!usados.has(par)) return par;
  }
  return undefined;
}

export type ColorLampara = 'verde' | 'ambar' | 'rojo' | 'blanco' | 'azul';

/** Colores aceptados (sin tildes, en minúsculas) → color del contrato. */
export const COLORES: Readonly<Record<string, ColorLampara>> = {
  verde: 'verde',
  ambar: 'ambar',
  amarillo: 'ambar',
  rojo: 'rojo',
  blanco: 'blanco',
  azul: 'azul',
};

/** Nombre visible del color. */
export const NOMBRE_COLOR: Readonly<Record<ColorLampara, string>> = { verde: 'verde', ambar: 'ámbar', rojo: 'roja', blanco: 'blanca', azul: 'azul' };

/** Quita tildes y pasa a minúsculas («Relé-Térmico» → «rele-termico»). */
export function normalizar(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Distancia de edición (para sugerir «¿quisiste decir…?»). */
export function distancia(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min((prev[j] ?? 0) + 1, (cur[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + c);
    }
    prev = cur;
  }
  return prev[n] ?? 0;
}

/** El candidato más parecido si está a distancia ≤ 3. */
export function sugerir(x: string, candidatos: readonly string[]): string | undefined {
  let mejor: string | undefined;
  let d = Infinity;
  for (const c of candidatos) {
    const k = c.startsWith(x) || x.startsWith(c) ? Math.min(distancia(x, c), 1) : distancia(x, c);
    if (k < d) {
      d = k;
      mejor = c;
    }
  }
  return d <= 3 ? mejor : undefined;
}
