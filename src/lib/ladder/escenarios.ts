/**
 * Escenarios de simulador: acciones en español + comprobaciones («espera») por paso.
 *
 * Acciones (sin distinguir mayúsculas ni tildes en el verbo; el guion de la designación es opcional):
 *   «pulsar S2» / «mantener S1»  presiona y MANTIENE hasta «soltar S2»
 *   «soltar S2»                  suelta
 *   «pulsar y soltar S2»         pulsación breve de 300 ms (también «tocar S2»)
 *   «esperar 5s», «esperar 0,5 s», «esperar 500 ms» (coma decimal; sin separador de miles)
 *   «rearmar F2» (térmico frío, -Q1 disparado) · «reponer F3» (fusible)
 *   «abrir Q1» · «cerrar Q1» · «corte» · «retorno» · «perder L3» · «restaurar L3»
 *   «sobrecarga» · «fin-sobrecarga» · «falla <id>» (del catálogo) o «falla K1:13-14 contacto-soldado»
 *   «reparar <id|objetivo>» · «sin fallas» · «selector S5 on|off» · «enclavar S0» · «desenclavar S0»
 *   «observar» (solo comprueba)
 *
 * Cada acción se comprueba contra el tipo del dispositivo: pulsar/soltar solo pulsadores y
 * sensores; abrir/cerrar solo interruptores y guardamotores; enclavar solo selectores, setas,
 * sensores o dispositivos con retención; rearmar/reponer solo térmicos, interruptores y fusibles.
 *
 * Claves de «espera»: ver `observar`.
 */
import type { DeviceKind, FaultKind, Faults, Inputs, MotorEstado, Netlist, SimEvent } from './types.ts';
import {
  PULSO_MS, contexto, entradasIniciales, extra, initialState, puedeRearmar, rearmar, settle, step, tipoDispositivo, view,
} from './engine.ts';
import type { EstadoSim, OpcionesSim } from './engine.ts';
import { SIN_FALLAS, TIPOS_FALLA, conFalla, describirFalla, sinFalla, validarFalla } from './faults.ts';
import { probe, resolverPunto } from './probe.ts';
import type { Fase } from './power/comun.ts';

export type Valor = boolean | string | number;

export interface PasoEscenario {
  accion: string;
  espera?: Readonly<Record<string, Valor>> | undefined;
  texto?: string | undefined;
}

export interface FallaCatalogo {
  id: string;
  tipo: FaultKind;
  objetivo: string;
}

export type Accion =
  | { tipo: 'pulsar'; dev: string }
  | { tipo: 'soltar'; dev: string }
  | { tipo: 'pulso'; dev: string }
  | { tipo: 'esperar'; ms: number }
  | { tipo: 'rearmar'; dev: string }
  | { tipo: 'abrir'; dev: string }
  | { tipo: 'cerrar'; dev: string }
  | { tipo: 'red'; on: boolean }
  | { tipo: 'fase'; fase: Fase; perdida: boolean }
  | { tipo: 'sobrecarga'; on: boolean }
  | { tipo: 'falla'; id: string; tipoFalla?: FaultKind }
  | { tipo: 'reparar'; id: string | null }
  | { tipo: 'enclavar'; dev: string; on: boolean }
  | { tipo: 'observar' };

const AYUDA = 'Usa, por ejemplo, «pulsar S2», «soltar S2», «esperar 5s», «rearmar F2» o «perder L3».';

function plano(x: string): string {
  return x.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

function tag(x: string): string {
  return x.replace(/^-/, '').toUpperCase();
}

/** Interpreta el texto de una acción. */
export function parsearAccion(texto: string): Accion | { error: string } {
  const pal = texto.trim().split(/\s+/).filter(Boolean);
  const low = pal.map(plano);
  const f = low.join(' ');
  const ultimo = pal[pal.length - 1] ?? '';
  if (f === '' || f === 'observar' || f === 'comprobar') return { tipo: 'observar' };
  if (/^(pulsar y soltar|presionar y soltar|tocar|pulso) \S+$/.test(f)) return { tipo: 'pulso', dev: tag(ultimo) };
  if (/^(pulsar|presionar|oprimir|mantener|mantener pulsado) \S+$/.test(f)) return { tipo: 'pulsar', dev: tag(ultimo) };
  if (/^soltar \S+$/.test(f)) return { tipo: 'soltar', dev: tag(ultimo) };
  const esp = /^esperar ([\d.,]+) ?(ms|s|seg|segundos?)?$/.exec(f);
  if (esp && esp[1]) {
    // «1.000» (punto de miles) o «1.000.000» serían ambiguos: la guía pide coma decimal y sin separador de miles.
    if (!/^\d+(?:[.,]\d+)?$/.test(esp[1]) || /^\d{1,3}\.\d{3}$/.test(esp[1])) {
      return { error: `Tiempo no válido en «${texto}»: usa coma decimal y no separes los miles (p. ej. «esperar 1500 ms» o «esperar 1,5 s»).` };
    }
    const v = Number(esp[1].replace(',', '.'));
    if (!Number.isFinite(v) || v < 0) return { error: `Tiempo no válido en «${texto}».` };
    return { tipo: 'esperar', ms: esp[2] === 'ms' ? v : v * 1000 };
  }
  const fase = /^(perder|perdida de|perdida de fase|restaurar|recuperar|reponer|restablecer) (l[123])$/.exec(f);
  if (fase && fase[1] && fase[2]) {
    return { tipo: 'fase', fase: fase[2].toUpperCase() as Fase, perdida: fase[1].startsWith('perd') };
  }
  if (/^(rearmar|reponer|resetear|restablecer) \S+$/.test(f)) return { tipo: 'rearmar', dev: tag(ultimo) };
  if (/^abrir \S+$/.test(f)) return { tipo: 'abrir', dev: tag(ultimo) };
  if (/^cerrar \S+$/.test(f)) return { tipo: 'cerrar', dev: tag(ultimo) };
  if (/^(corte|corte de red|corte de energia|apagon|falla de red)$/.test(f)) return { tipo: 'red', on: false };
  if (/^(retorno|retorno de red|retorno de la red|vuelve la red|retorno de energia)$/.test(f)) return { tipo: 'red', on: true };
  if (/^(sobrecarga|sobrecarga on|aplicar sobrecarga)$/.test(f)) return { tipo: 'sobrecarga', on: true };
  if (/^(fin-sobrecarga|fin sobrecarga|quitar sobrecarga|sobrecarga off)$/.test(f)) return { tipo: 'sobrecarga', on: false };
  if (/^(sin fallas|reparar todo|quitar fallas)$/.test(f)) return { tipo: 'reparar', id: null };
  const rep = /^(reparar|quitar falla) (\S+)$/.exec(f);
  if (rep) return { tipo: 'reparar', id: pal[pal.length - 1] ?? '' };
  if (low[0] === 'falla' && (pal.length === 2 || pal.length === 3)) {
    const id = pal[1] ?? '';
    if (pal.length === 3) {
      const k = (low[2] ?? '') as FaultKind;
      if (!TIPOS_FALLA.includes(k)) return { error: `Tipo de falla desconocido: «${pal[2]}».` };
      return { tipo: 'falla', id, tipoFalla: k };
    }
    return { tipo: 'falla', id };
  }
  const sel = /^selector (\S+) (on|off|1|0|i|encendido|apagado|marcha|paro|cerrado|abierto)$/.exec(f);
  if (sel && pal[1]) return { tipo: 'enclavar', dev: tag(pal[1]), on: ['on', '1', 'i', 'encendido', 'marcha', 'cerrado'].includes(sel[2] ?? '') };
  if (/^enclavar \S+$/.test(f)) return { tipo: 'enclavar', dev: tag(ultimo), on: true };
  if (/^(desenclavar|liberar) \S+$/.test(f)) return { tipo: 'enclavar', dev: tag(ultimo), on: false };
  return { error: `Acción no reconocida: «${texto}». ${AYUDA}` };
}

/* ------------------------------------------------------------------ sesión */

export interface Sesion {
  n: Netlist;
  s: EstadoSim;
  inputs: Inputs;
  faults: Faults;
  op: OpcionesSim;
}

export interface EntradasDePartida {
  supplyOn?: boolean;
  breakersOn?: readonly string[];
  latched?: readonly string[];
  pressed?: readonly string[];
}

/** Sesión asentada: red presente, interruptores cerrados (salvo que `inicial` diga otra cosa). */
export function crearSesion(n: Netlist, faults: Faults = SIN_FALLAS, op: OpcionesSim = {}, inicial: EntradasDePartida = {}): Sesion {
  const base = entradasIniciales(n);
  const inputs: Inputs = {
    ...base,
    supplyOn: inicial.supplyOn ?? true,
    breakersOn: new Set(inicial.breakersOn ?? base.breakersOn),
    latched: new Set(inicial.latched ?? []),
    pressed: new Set(inicial.pressed ?? []),
  };
  return { n, s: settle(n, initialState(n), inputs, faults, op), inputs, faults, op };
}

function existe(n: Netlist, dev: string): boolean {
  return (
    dev in n.devices ||
    Object.values(n.power?.map ?? {}).includes(dev) ||
    n.conductors.some((c) => c.dev === dev || c.id === dev) ||
    n.loads.some((l) => l.dev === dev || l.id === dev) ||
    contexto(n).interruptores.has(dev)
  );
}

function con<T>(s: ReadonlySet<T>, x: T, on: boolean): Set<T> {
  const r = new Set(s);
  if (on) r.add(x);
  else r.delete(x);
  return r;
}

const PULSABLES = new Set<DeviceKind>(['pulsador', 'pulsador-emergencia', 'final-de-carrera', 'presostato', 'flotador', 'sensor', 'rele-nivel']);
const ENCLAVABLES = new Set<DeviceKind>(['selector', 'pulsador-emergencia', 'final-de-carrera', 'presostato', 'flotador', 'sensor', 'rele-nivel']);
const NOMBRE_TIPO: Readonly<Record<DeviceKind, string>> = {
  fusible: 'un fusible',
  interruptor: 'un interruptor',
  guardamotor: 'un guardamotor',
  'rele-termico': 'un relé térmico',
  pulsador: 'un pulsador',
  'pulsador-emergencia': 'una seta de emergencia',
  selector: 'un selector',
  contactor: 'un contactor',
  rele: 'un relé',
  'temporizador-on': 'un temporizador',
  'temporizador-off': 'un temporizador',
  lampara: 'una lámpara',
  bocina: 'una bocina',
  'rele-supervision': 'un relé de supervisión',
  'rele-nivel': 'un relé de nivel',
  'final-de-carrera': 'un final de carrera',
  presostato: 'un presostato',
  flotador: 'un flotador',
  sensor: 'un sensor',
  motor: 'un motor',
  transformador: 'un transformador',
};

/** ¿La acción tiene sentido para ese dispositivo? Devuelve un mensaje en español o null. */
export function comprobarAccion(n: Netlist, a: Accion): string | null {
  if (!('dev' in a)) return null;
  const dev = a.dev;
  if (a.tipo === 'rearmar' && dev === 'RED') return null;
  if (!existe(n, dev)) return `El dispositivo -${dev} no existe en el esquema.`;
  const ctx = contexto(n);
  const k = tipoDispositivo(n, dev);
  const es = k ? NOMBRE_TIPO[k] : 'un elemento sin tipo declarado';
  const interruptor = k === 'interruptor' || k === 'guardamotor' || ctx.interruptores.has(dev);
  switch (a.tipo) {
    case 'pulsar':
    case 'soltar':
    case 'pulso': {
      if (k === undefined || PULSABLES.has(k)) return null;
      if (k === 'selector') return `-${dev} es un selector: usa «selector ${dev} on» o «selector ${dev} off».`;
      if (interruptor) return `-${dev} es ${es}: usa «abrir ${dev}» o «cerrar ${dev}».`;
      return `-${dev} es ${es}: «pulsar» y «soltar» solo se aplican a pulsadores y sensores.`;
    }
    case 'enclavar': {
      if (k === undefined || ENCLAVABLES.has(k) || n.devices[dev]?.latching === true) return null;
      if (k === 'pulsador') return `-${dev} es un pulsador sin retención: usa «pulsar ${dev}» y «soltar ${dev}».`;
      return `-${dev} es ${es}: «enclavar» solo se aplica a selectores, setas de emergencia, sensores o dispositivos con retención.`;
    }
    case 'abrir':
    case 'cerrar':
      return interruptor ? null : `-${dev} es ${es}: «abrir» y «cerrar» solo se aplican a interruptores y guardamotores (p. ej. -Q1).`;
    case 'rearmar': {
      const rearmable =
        interruptor || k === 'rele-termico' || k === 'fusible' || ctx.termicos.includes(dev) || ctx.roles.proteccion === dev || ctx.fusiblesFuente.includes(dev);
      return rearmable ? null : `-${dev} es ${es}: «rearmar» y «reponer» solo se aplican a relés térmicos, guardamotores, interruptores y fusibles.`;
    }
  }
}

/** Aplica una acción y devuelve la sesión nueva (asentada) o un error. */
export function aplicarAccion(
  ses: Sesion,
  a: Accion,
  catalogo: readonly FallaCatalogo[] = [],
): { sesion: Sesion; error?: string } {
  const { n, op } = ses;
  const asentar = (inputs: Inputs, faults: Faults = ses.faults, s: EstadoSim = ses.s): Sesion => ({
    ...ses,
    inputs,
    faults,
    s: settle(n, s, inputs, faults, op),
  });
  const invalida = comprobarAccion(n, a);
  if (invalida) return { sesion: ses, error: invalida };
  switch (a.tipo) {
    case 'observar':
      return { sesion: ses };
    case 'pulsar':
    case 'soltar':
      return { sesion: asentar({ ...ses.inputs, pressed: con(ses.inputs.pressed, a.dev, a.tipo === 'pulsar') }) };
    case 'pulso': {
      const pulsado = asentar({ ...ses.inputs, pressed: con(ses.inputs.pressed, a.dev, true) });
      const s1 = step(n, pulsado.s, pulsado.inputs, pulsado.faults, PULSO_MS, op);
      return { sesion: asentar({ ...pulsado.inputs, pressed: con(pulsado.inputs.pressed, a.dev, false) }, pulsado.faults, s1) };
    }
    case 'esperar':
      return { sesion: { ...ses, s: step(n, ses.s, ses.inputs, ses.faults, a.ms, op) } };
    case 'rearmar': {
      const dev = a.dev === 'RED' ? 'red' : a.dev;
      return { sesion: asentar(ses.inputs, ses.faults, rearmar(n, ses.s, dev, ses.faults)) };
    }
    case 'abrir':
    case 'cerrar':
      return { sesion: asentar({ ...ses.inputs, breakersOn: con(ses.inputs.breakersOn, a.dev, a.tipo === 'cerrar') }) };
    case 'red':
      return { sesion: asentar({ ...ses.inputs, supplyOn: a.on }) };
    case 'fase':
      return { sesion: asentar({ ...ses.inputs, lostPhases: con(ses.inputs.lostPhases, a.fase, a.perdida) }) };
    case 'sobrecarga':
      return { sesion: asentar({ ...ses.inputs, overloadCondition: a.on }) };
    case 'enclavar':
      return { sesion: asentar({ ...ses.inputs, latched: con(ses.inputs.latched, a.dev, a.on) }) };
    case 'falla': {
      const c = catalogo.find((x) => x.id.toLowerCase() === a.id.toLowerCase());
      const objetivo = c?.objetivo ?? a.id;
      const tipo = a.tipoFalla ?? c?.tipo;
      if (!tipo) return { sesion: ses, error: `La falla «${a.id}» no está en el catálogo del simulador.` };
      const err = validarFalla(n, objetivo, tipo);
      if (err) return { sesion: ses, error: err };
      return { sesion: asentar(ses.inputs, conFalla(ses.faults, objetivo, tipo)) };
    }
    case 'reparar': {
      if (a.id === null) return { sesion: asentar(ses.inputs, SIN_FALLAS) };
      const id = a.id;
      const c = catalogo.find((x) => x.id.toLowerCase() === id.toLowerCase());
      const objetivo = c?.objetivo ?? id;
      if (!(objetivo in ses.faults)) return { sesion: ses, error: `No hay ninguna falla activa en «${id}».` };
      return { sesion: asentar(ses.inputs, sinFalla(ses.faults, objetivo)) };
    }
  }
}

/* ------------------------------------------------------------------ observación */

export interface Observacion {
  valor: Valor | null;
  /** Texto del estado observado: «energizado», «encendida», «120 V»… */
  texto: string;
  /** Comparador para un valor esperado. */
  coincide: (esperado: Valor) => boolean;
  /** Cómo se dice el esperado: «energizado», «marcha»… */
  describe: (esperado: Valor) => string;
  error?: string;
}

const EN_MARCHA: readonly MotorEstado[] = ['marcha', 'adelante', 'atras', 'estrella', 'triangulo'];

function norm(x: Valor): string {
  return plano(String(x)).replace(/[\s_]+/g, '-');
}

function estados(si: string, no: string, valor: boolean, extras: Record<string, (x: string) => boolean> = {}): Omit<Observacion, 'error'> {
  const sinonimo = (x: string, base: string) => x === base || x === base.replace(/o$/, 'a') || x === base.replace(/a$/, 'o');
  return {
    valor,
    texto: valor ? si : no,
    coincide: (e) => {
      if (typeof e === 'boolean') return e === valor;
      const x = norm(e);
      if (sinonimo(x, si)) return valor;
      if (sinonimo(x, no)) return !valor;
      const f = extras[x];
      return f ? f(x) : false;
    },
    describe: (e) => (typeof e === 'boolean' ? (e ? si : no) : String(e)),
  };
}

/**
 * Observa una clave del estado:
 *  - 'motor' → parado | marcha | adelante | atras | estrella | triangulo | dos-fases | cortocircuito
 *    («marcha» acepta cualquier giro energizado; «detenido» = parado); 'etapa' → incluye «conmutacion»;
 *  - 'corto' / 'cortocircuito' → booleano; 'evento' → texto o tipo de un evento del paso;
 *  - 'velocidad' (fracción o %; ±0,05) · 'corriente' (× In; ±10 %);
 *  - designación: contactor/relé/temporizador → energizado (bool) | 'bloqueado' | 'contando' | 'cumplido';
 *    lámpara/bocina → encendida; pulsador/selector → pulsado/enclavado; relé térmico → disparado
 *    (bool) | 'normal' | 'rearmable'; interruptor → cerrado (bool) | 'abierto' | 'disparado';
 *    fusible → fundido (bool) | 'sano'; relé de supervisión → 'red-sana' | 'falla' | 'reconectando'
 *    (bool = falla); motor (-M1) = 'motor';
 *  - contacto 'K1:13-14' → cerrado (conduce);
 *  - punto de prueba '{3}', 'K1:A1', 'V:<nodo>' → voltios respecto de N (±1 V).
 */
export function observar(ses: Sesion, clave: string, eventos: readonly SimEvent[] = []): Observacion {
  const { n, s, inputs, faults, op } = ses;
  const v = view(n, s, inputs, faults, op);
  const k = clave.trim();
  const kl = plano(k);
  const desconocida = (msg: string): Observacion => ({ valor: null, texto: '—', coincide: () => false, describe: String, error: msg });

  if (kl === 'motor' || tag(k) === contexto(n).roles.motor) {
    return {
      valor: v.motor,
      texto: v.motor,
      coincide: (e) => {
        const x = norm(e);
        if (x === 'detenido' || x === 'parado') return v.motor === 'parado';
        if (x === 'marcha') return EN_MARCHA.includes(v.motor);
        return x === v.motor;
      },
      describe: String,
    };
  }
  if (kl === 'etapa') {
    const et = v.potencia?.etapa ?? 'parado';
    return { valor: et, texto: et, coincide: (e) => norm(e) === et || (norm(e) === 'detenido' && et === 'parado'), describe: String };
  }
  if (kl === 'corto' || kl === 'cortocircuito') return estados('sí', 'no', v.short);
  if (kl === 'evento' || kl === 'eventos') {
    const textos = eventos.map((e) => `${e.tipo} ${e.texto}`).join(' | ');
    return {
      valor: textos,
      texto: textos || '(ningún evento)',
      coincide: (e) => eventos.some((x) => x.tipo === e || plano(x.texto).includes(plano(String(e)))),
      describe: (e) => `un evento «${String(e)}»`,
    };
  }
  if (kl === 'velocidad' || kl === 'corriente') {
    const val = kl === 'velocidad' ? (v.potencia?.velocidad ?? 0) : (v.potencia?.corriente ?? 0);
    return {
      valor: val,
      texto: kl === 'velocidad' ? `${Math.round(val * 100)} %` : `${val.toFixed(2).replace('.', ',')} × In`,
      coincide: (e) => {
        if (typeof e !== 'number') return false;
        if (kl === 'velocidad') return Math.abs((e > 1.5 ? e / 100 : e) - val) <= 0.05;
        return Math.abs(e - val) <= Math.max(0.1, Math.abs(e) * 0.1);
      },
      describe: (e) => String(e),
    };
  }
  // Contacto (elId).
  const cond = n.conductors.find((c) => c.id === k);
  if (cond && cond.kind === 'contact') return estados('cerrado', 'abierto', v.conducen.has(cond.id));
  // Punto de prueba → voltios.
  const punto = k.startsWith('V:') ? k.slice(2) : k;
  if (k.startsWith('V:') || k.startsWith('{') || /^[A-Za-z]\w*:[A-Za-z]?\d+$/.test(k)) {
    const nodo = resolverPunto(n, punto);
    if (nodo === null) return desconocida(`El punto de prueba «${punto}» no existe en el esquema.`);
    // Se pasa el punto (no el nodo): un borne de carga suelto ('K1:A2') se mide en el propio borne.
    const m = probe(n, s, inputs, faults, punto, n.rails.neutral, op);
    return {
      valor: m.volts,
      texto: m.lectura,
      coincide: (e) => typeof e === 'number' && Math.abs(e - m.volts) <= 1,
      describe: (e) => `${String(e)} V`,
    };
  }
  // Dispositivo.
  const dev = tag(k);
  if (!existe(n, dev)) return desconocida(`Clave desconocida en «espera»: «${clave}».`);
  const tipo = tipoDispositivo(n, dev);
  switch (tipo) {
    case 'contactor':
    case 'rele':
    case 'temporizador-on':
    case 'temporizador-off':
    case 'rele-nivel': {
      const on = s.coils[dev] === true;
      const tm = s.timers[dev];
      const bloq = v.bloqueadas.has(dev);
      const o = estados('energizado', 'desenergizado', on, {
        bloqueado: () => bloq,
        contando: () => on && tm !== undefined && tm.since !== null && !tm.done,
        cumplido: () => tm?.done === true,
      });
      return { ...o, texto: bloq ? 'bloqueado' : o.texto };
    }
    case 'lampara':
      return estados('encendida', 'apagada', v.energized.has(dev) || n.loads.some((l) => l.dev === dev && v.energized.has(l.id)));
    case 'bocina':
      return estados('suena', 'callada', n.loads.some((l) => l.dev === dev && v.energized.has(l.id)));
    case 'rele-termico': {
      const disp = v.disparados.has(dev);
      const r = puedeRearmar(n, s, dev, faults);
      const o = estados('disparado', 'normal', disp, { rearmable: () => disp && r.ok, caliente: () => disp && !r.ok });
      return o;
    }
    case 'interruptor':
    case 'guardamotor': {
      const cerrado = inputs.breakersOn.has(dev) && !v.disparados.has(dev);
      return estados('cerrado', 'abierto', cerrado, { disparado: () => v.disparados.has(dev) });
    }
    case 'fusible':
      return estados('fundido', 'sano', v.fundidos.has(dev), { bien: () => !v.fundidos.has(dev) });
    case 'rele-supervision': {
      const sana = v.redSana[dev] ?? true;
      const tm = s.timers[dev];
      const reconectando = !sana && tm?.since !== null && tm?.since !== undefined;
      const o = estados('falla', 'red-sana', !sana, { sana: () => sana, reconectando: () => reconectando });
      return { ...o, texto: reconectando ? 'reconectando' : o.texto };
    }
    case 'motor':
      return observar(ses, 'motor', eventos);
    default: {
      const pulsado = inputs.pressed.has(dev) || inputs.latched.has(dev) || faults[dev] === 'pulsador-trabado';
      return estados('pulsado', 'suelto', pulsado, {
        enclavado: () => inputs.latched.has(dev),
        accionado: () => pulsado,
        'en-reposo': () => !pulsado,
      });
    }
  }
}

/* ------------------------------------------------------------------ ejecución */

export interface Comprobacion {
  clave: string;
  esperado: Valor;
  obtenido: Valor | null;
  ok: boolean;
  mensaje: string;
}

export interface ResultadoPaso {
  /** Número de paso (desde 1). */
  n: number;
  accion: string;
  texto?: string;
  /** Tiempo de simulación tras el paso (ms). */
  t: number;
  ok: boolean;
  error?: string;
  comprobaciones: Comprobacion[];
  eventos: SimEvent[];
  motor: MotorEstado;
}

export interface ResultadoEscenario {
  ok: boolean;
  pasos: ResultadoPaso[];
  /** Errores de acciones previas o de interpretación (también aparecen en el paso). */
  errores: string[];
  /** Todos los eventos del escenario, en orden. */
  eventos: SimEvent[];
  sesion: Sesion;
}

export interface OpcionesEscenario extends OpcionesSim {
  /** Catálogo de fallas del simulador para «falla <id>». */
  fallas?: readonly FallaCatalogo[];
  /** Acciones previas sin comprobación (p. ej. `estadoInicial`). */
  previas?: readonly string[];
  /** Entradas de partida (defecto: red presente, interruptores cerrados, nada pulsado). */
  inicial?: EntradasDePartida;
}

function nombre(clave: string): string {
  if (/^[A-Za-z]\w*$/.test(clave) && !['motor', 'etapa', 'corto', 'cortocircuito', 'evento', 'eventos', 'velocidad', 'corriente'].includes(plano(clave))) {
    return `-${tag(clave)}`;
  }
  return clave;
}

function comprobar(ses: Sesion, clave: string, esperado: Valor, eventos: readonly SimEvent[]): Comprobacion {
  const o = observar(ses, clave, eventos);
  if (o.error) return { clave, esperado, obtenido: null, ok: false, mensaje: o.error };
  const ok = o.coincide(esperado);
  const quien = nombre(clave);
  const mensaje = ok
    ? `${quien}: ${o.describe(esperado)}, como se esperaba.`
    : clave === 'evento' || clave === 'eventos'
      ? `Se esperaba ${o.describe(esperado)} en este paso, pero no ocurrió (eventos: ${o.texto}).`
      : `${quien}: se esperaba «${o.describe(esperado)}», pero está «${o.texto}».`;
  return { clave, esperado, obtenido: o.valor, ok, mensaje };
}

/** Ejecuta los pasos de un escenario y devuelve, por paso, el resultado de sus comprobaciones. */
export function ejecutarEscenario(
  netlist: Netlist,
  pasos: readonly PasoEscenario[],
  faults: Faults = SIN_FALLAS,
  opciones: OpcionesEscenario = {},
): ResultadoEscenario {
  const { fallas = [], previas = [], inicial = {}, ...op } = opciones;
  let ses = crearSesion(netlist, faults, op, inicial);
  const errores: string[] = [];
  for (const p of previas) {
    const a = parsearAccion(p);
    if ('error' in a) {
      errores.push(`Estado inicial: ${a.error}`);
      continue;
    }
    const r = aplicarAccion(ses, a, fallas);
    if (r.error) errores.push(`Estado inicial («${p}»): ${r.error}`);
    ses = r.sesion;
  }
  const todos: SimEvent[] = [...ses.s.events];
  const resultados: ResultadoPaso[] = [];
  pasos.forEach((paso, i) => {
    const antes = ses.s.events.length;
    const marca = ses.s.events[antes - 1];
    const a = parsearAccion(paso.accion);
    let error: string | undefined;
    if ('error' in a) error = a.error;
    else {
      const r = aplicarAccion(ses, a, fallas);
      ses = r.sesion;
      if (r.error) error = r.error;
    }
    const evs = ses.s.events;
    const desde = marca ? evs.lastIndexOf(marca) + 1 : evs.length >= antes ? antes : 0;
    const eventos = evs.slice(Math.max(0, desde));
    todos.push(...eventos);
    const comprobaciones = Object.entries(paso.espera ?? {}).map(([k, e]) => comprobar(ses, k, e, eventos));
    if (error) errores.push(`Paso ${i + 1} («${paso.accion}»): ${error}`);
    resultados.push({
      n: i + 1,
      accion: paso.accion,
      ...(paso.texto !== undefined ? { texto: paso.texto } : {}),
      t: ses.s.t,
      ok: !error && comprobaciones.every((c) => c.ok),
      ...(error ? { error } : {}),
      comprobaciones,
      eventos,
      motor: extra(ses.s).motor,
    });
  });
  return { ok: errores.length === 0 && resultados.every((r) => r.ok), pasos: resultados, errores, eventos: todos, sesion: ses };
}

/** Validación estática (para el build): acciones, dispositivos, fallas y claves de «espera». */
export function validarEscenario(netlist: Netlist, pasos: readonly PasoEscenario[], opciones: OpcionesEscenario = {}): string[] {
  const errores: string[] = [];
  const ses = crearSesion(netlist, SIN_FALLAS, opciones, opciones.inicial ?? {});
  const fallas = opciones.fallas ?? [];
  pasos.forEach((p, i) => {
    const a = parsearAccion(p.accion);
    const pre = `Paso ${i + 1} («${p.accion}»)`;
    if ('error' in a) {
      errores.push(`${pre}: ${a.error}`);
      return;
    }
    const invalida = comprobarAccion(netlist, a);
    if (invalida) errores.push(`${pre}: ${invalida.charAt(0).toLowerCase()}${invalida.slice(1)}`);
    if (a.tipo === 'falla') {
      const c = fallas.find((x) => x.id.toLowerCase() === a.id.toLowerCase());
      const tipo = a.tipoFalla ?? c?.tipo;
      if (!tipo) errores.push(`${pre}: la falla «${a.id}» no está en el catálogo del simulador.`);
      else {
        const e = validarFalla(netlist, c?.objetivo ?? a.id, tipo);
        if (e) errores.push(`${pre}: ${e}`);
      }
    }
    for (const k of Object.keys(p.espera ?? {})) {
      const o = observar(ses, k);
      if (o.error) errores.push(`${pre}: ${o.error}`);
    }
  });
  for (const f of fallas) {
    const e = validarFalla(netlist, f.objetivo, f.tipo);
    if (e) errores.push(`Falla ${f.id} (${describirFalla(f.objetivo, f.tipo)}): ${e}`);
  }
  return errores;
}
