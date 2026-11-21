/**
 * Teclado y pantalla del variador -T1 (SIM-09). Puro: opera sobre EstadoVfd.
 *
 * Teclas: MENÚ, ▲, ▼, OK, I (marcha), O (paro / rearme), ⇄ (sentido).
 *  - Monitor: ▲/▼ recorren las variables (▲ avanza, ▼ retrocede) (frecuencia, referencia, corriente, bus de CC…). En «Referencia»,
 *    con P10 = 0, OK entra a ajustarla (▲/▼ de 1 Hz en 1 Hz; OK o MENÚ salen).
 *  - MENÚ: lista de parámetros P01…P11 (▲/▼). OK edita (el valor parpadea), ▲/▼ cambian, OK guarda y
 *    MENÚ cancela. Los datos del motor y las fuentes de mando no se cambian con el motor en marcha.
 *  - I arranca y ⇄ invierte solo con P09 = 0 (teclado). O para siempre (con P09 = 1 exige abrir y
 *    cerrar el selector para volver a arrancar) y, si hay falla, la rearma.
 */
import type { EstadoVfd, IdParametro } from './modelo.ts';
import {
  DEF_PARAMETRO, FALLAS_VARIADOR, LISTO_V, PARAMETROS, ajustarParametro, clamp, entradaAnalogica, entradaDigital, estadoVariador,
  num, porcentajeTermico, rearmar, redondear, referencia, registrar, resolver, rpmEstimada, textoParametro,
} from './modelo.ts';

export type Tecla = 'menu' | 'arriba' | 'abajo' | 'ok' | 'marcha' | 'paro' | 'sentido';
export const TECLAS: readonly Tecla[] = ['menu', 'arriba', 'abajo', 'ok', 'marcha', 'paro', 'sentido'];
export const NOMBRE_TECLA: Readonly<Record<Tecla, string>> = {
  menu: 'MENÚ',
  arriba: '▲',
  abajo: '▼',
  ok: 'OK',
  marcha: 'I (marcha)',
  paro: 'O (paro / rearme)',
  sentido: '⇄ (sentido de giro)',
};

export interface Monitor {
  id: 'f' | 'ref' | 'I' | 'bus' | 'vout' | 'rpm' | 'termico' | 'ai1' | 'di';
  nombre: string;
  unidad: string;
  valor: (s: EstadoVfd) => string;
}

export const MONITORES: readonly Monitor[] = [
  { id: 'f', nombre: 'Frecuencia de salida', unidad: 'Hz', valor: (s) => num(Math.abs(s.f), 1) },
  { id: 'ref', nombre: 'Referencia', unidad: 'Hz', valor: (s) => num(referencia(s), 1) },
  { id: 'I', nombre: 'Corriente del motor', unidad: 'A', valor: (s) => num(s.i, 1) },
  { id: 'bus', nombre: 'Tensión del bus de CC', unidad: 'V', valor: (s) => num(s.bus, 0) },
  { id: 'vout', nombre: 'Tensión de salida', unidad: 'V', valor: (s) => num(s.vout, 0) },
  { id: 'rpm', nombre: 'Velocidad estimada', unidad: 'r/min', valor: (s) => num(rpmEstimada(s), 0) },
  { id: 'termico', nombre: 'Térmico del motor (I²t)', unidad: '%', valor: (s) => num(Math.min(100, porcentajeTermico(s)), 0) },
  { id: 'ai1', nombre: 'Entrada AI1', unidad: 'V', valor: (s) => num(entradaAnalogica(s), 1) },
  { id: 'di', nombre: 'Entradas DI1 DI2 DI3', unidad: '', valor: (s) => [1, 2, 3].map((n) => (entradaDigital(s, n as 1 | 2 | 3) ? '1' : '0')).join(' ') },
];

const MENSAJE_MS = 2500;

function mensaje(s: EstadoVfd, texto: string): string {
  s.tec.mensaje = texto;
  s.tec.mensajeHasta = s.t + MENSAJE_MS;
  return texto;
}

function paramActual(s: EstadoVfd) {
  return PARAMETROS[clamp(s.tec.param, 0, PARAMETROS.length - 1)] ?? PARAMETROS[0]!;
}

function monitorActual(s: EstadoVfd): Monitor {
  return MONITORES[clamp(s.tec.monitor, 0, MONITORES.length - 1)] ?? MONITORES[0]!;
}

/** Siguiente valor de un parámetro con ▲ (+1) o ▼ (−1). */
export function siguienteValor(id: IdParametro, v: number, sentido: 1 | -1): number {
  const d = DEF_PARAMETRO[id];
  // El paso se elige con el valor de partida en el sentido del cambio (0,5 s bajo 10 s, 1 s desde 10 s).
  const paso = sentido > 0 ? d.paso(v) : d.paso(v - 1e-9);
  return clamp(redondear(v + sentido * paso, d.decimales), d.min, d.max);
}

/**
 * Pulsa una tecla. Devuelve el texto que conviene anunciar (lector de pantalla): el contenido de la
 * pantalla después de la tecla o el mensaje de rechazo.
 */
export function pulsarTecla(s: EstadoVfd, tecla: Tecla): string {
  s.hechos.add(`tecla:${tecla}`);
  if (!s.control) return 'La pantalla está apagada: el variador no tiene alimentación.';
  const tec = s.tec;
  tec.mensajeHasta = 0;
  switch (tecla) {
    case 'menu':
      if (tec.modo === 'edicion') {
        tec.modo = 'menu';
        mensaje(s, 'Sin cambios');
      } else if (tec.modo === 'menu') tec.modo = 'monitor';
      else {
        if (tec.modo === 'ref') salirReferencia(s);
        tec.modo = 'menu';
      }
      break;
    case 'arriba':
    case 'abajo': {
      const d = tecla === 'arriba' ? 1 : -1;
      // ▲ avanza en la lista (P05 → P06) y ▼ retrocede; las listas dan la vuelta.
      if (tec.modo === 'monitor') tec.monitor = (tec.monitor + MONITORES.length + d) % MONITORES.length;
      else if (tec.modo === 'menu') tec.param = (tec.param + PARAMETROS.length + d) % PARAMETROS.length;
      else if (tec.modo === 'edicion') tec.valor = siguienteValor(paramActual(s).id, tec.valor, d);
      else if (tec.modo === 'ref') {
        s.refTeclado = clamp(Math.round(s.refTeclado) + d, s.p.P07, s.p.P08);
        resolver(s);
      }
      break;
    }
    case 'ok':
      if (tec.modo === 'monitor') {
        if (monitorActual(s).id !== 'ref') return mensaje(s, '▲ ▼ cambian la variable; MENÚ abre los parámetros');
        if (s.p.P10 === 1) return mensaje(s, 'Referencia por AI1 (P10 = 1): usa el potenciómetro -R1');
        tec.modo = 'ref';
      } else if (tec.modo === 'ref') salirReferencia(s);
      else if (tec.modo === 'menu') {
        const p = paramActual(s);
        if (p.bloqueadoEnMarcha && s.inversor) return mensaje(s, `${p.id} no se cambia en marcha: detén el motor`);
        tec.valor = s.p[p.id];
        tec.modo = 'edicion';
      } else {
        const p = paramActual(s);
        const err = ajustarParametro(s, p.id, tec.valor);
        if (err) return mensaje(s, err);
        tec.modo = 'menu';
        mensaje(s, 'Guardado');
      }
      break;
    case 'marcha':
      if (s.p.P09 === 1) return mensaje(s, 'Mando por bornes (P09 = 1): usa -S1 o -S2');
      if (s.falla) return mensaje(s, `Falla ${s.falla}: rearma primero con O`);
      if (!s.precargado || s.bus < LISTO_V) return mensaje(s, 'No está listo: el bus de CC está bajo');
      if (s.inversor && s.marchaTeclado) return mensaje(s, 'Ya está en marcha');
      s.marchaTeclado = true;
      s.hechos.add('marcha');
      resolver(s);
      break;
    case 'paro':
      if (s.falla) {
        const err = rearmar(s, 'tecla O del teclado');
        return err ? mensaje(s, err) : mensaje(s, 'Falla rearmada');
      }
      s.hechos.add('paro');
      if (s.p.P09 === 0) {
        if (s.marchaTeclado) registrar(s, 'paro', `Paro desde el teclado (${s.p.P11 === 1 ? 'parada libre' : `rampa de ${num(s.p.P06, 1)} s`}).`);
        s.marchaTeclado = false;
      } else if (s.inversor || entradaDigital(s, 1) || entradaDigital(s, 2)) {
        s.requiereFlanco = true;
        registrar(s, 'paro', 'Paro desde el teclado con mando por bornes: para volver a arrancar abre y vuelve a cerrar el selector.');
      }
      resolver(s);
      break;
    case 'sentido':
      if (s.p.P09 === 1) return mensaje(s, 'Mando por bornes: el sentido lo dan DI1 y DI2');
      s.sentidoTeclado = s.sentidoTeclado > 0 ? -1 : 1;
      s.hechos.add('sentido');
      registrar(s, 'info', `Sentido pedido: ${s.sentidoTeclado > 0 ? 'adelante' : 'atrás'}.${s.inversor ? ' El variador baja a 0 Hz con la rampa de desaceleración y sube en sentido contrario.' : ''}`);
      resolver(s);
      break;
  }
  return describirPantalla(s);
}

function salirReferencia(s: EstadoVfd): void {
  s.tec.modo = 'monitor';
  registrar(s, 'parametro', `Referencia del teclado: ${num(s.refTeclado, 0)} Hz.`);
}

export interface Pantalla {
  encendida: boolean;
  /** Línea superior (nombre de la variable, «P05», «FALLA OC»). */
  titulo: string;
  /** Valor grande. */
  valor: string;
  unidad: string;
  /** Línea inferior (nombre del parámetro, ayuda o texto de la falla). */
  detalle: string;
  /** Valor en edición: parpadea (si el usuario no pidió movimiento reducido). */
  editando: boolean;
  falla: boolean;
}

/** Contenido de la pantalla. */
export function pantalla(s: EstadoVfd): Pantalla {
  const base: Pantalla = { encendida: s.control, titulo: '', valor: '', unidad: '', detalle: '', editando: false, falla: false };
  if (!s.control) return base;
  const tec = s.tec;
  const msg = tec.mensajeHasta > s.t ? tec.mensaje : '';
  if (tec.modo === 'menu' || tec.modo === 'edicion') {
    const p = paramActual(s);
    const v = tec.modo === 'edicion' ? tec.valor : s.p[p.id];
    return {
      ...base,
      titulo: `${p.id} · ${p.corto}`,
      valor: p.opciones ? String(v) : num(v, p.decimales),
      unidad: p.opciones ? (p.opciones[v] ?? '') : p.unidad,
      detalle: msg || (tec.modo === 'edicion' ? '▲ ▼ ajusta · OK guarda · MENÚ cancela' : p.nombre),
      editando: tec.modo === 'edicion',
    };
  }
  if (s.falla && tec.modo === 'monitor') {
    return { ...base, titulo: `FALLA ${s.falla}`, valor: s.falla, unidad: '', detalle: msg || `${FALLAS_VARIADOR[s.falla]} · O rearma`, falla: true };
  }
  const m = monitorActual(s);
  const est = estadoVariador(s);
  const estado = s.alarma
    ? s.alarma
    : est === 'listo'
      ? 'Listo'
      : est === 'cargando'
        ? 'Cargando el bus…'
        : est === 'subtension'
          ? 'Subtensión'
          : `${s.f < 0 || (s.f === 0 && s.sentidoTeclado < 0 && s.p.P09 === 0) ? 'Atrás' : 'Adelante'} · ${est === 'marcha' ? 'en marcha' : est}`;
  return {
    ...base,
    titulo: tec.modo === 'ref' ? 'Referencia (teclado)' : m.nombre,
    valor: tec.modo === 'ref' ? num(s.refTeclado, 0) : m.valor(s),
    unidad: m.unidad,
    detalle: msg || (tec.modo === 'ref' ? '▲ ▼ cambia · OK sale' : estado),
    editando: tec.modo === 'ref',
  };
}

/** Texto de la pantalla para lectores de pantalla. */
export function describirPantalla(s: EstadoVfd): string {
  const p = pantalla(s);
  if (!p.encendida) return 'Pantalla apagada.';
  const valor = `${p.valor}${p.unidad ? ` ${p.unidad}` : ''}`;
  if (s.tec.modo === 'menu' || s.tec.modo === 'edicion') {
    const d = paramActual(s);
    const v = s.tec.modo === 'edicion' ? s.tec.valor : s.p[d.id];
    return `${d.id}, ${d.nombre}: ${textoParametro(d.id, v)}.${s.tec.modo === 'edicion' ? ' Editando: ▲ ▼ ajustan, OK guarda, MENÚ cancela.' : ''}${p.detalle && p.detalle !== d.nombre && s.tec.modo === 'menu' ? ` ${p.detalle}.` : ''}`;
  }
  return `${p.titulo}: ${valor}. ${p.detalle}.`;
}
