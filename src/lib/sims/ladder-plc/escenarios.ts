/**
 * Escenarios de SIM-08 «ladder-plc»: acciones en español + comprobaciones («espera») por paso.
 * Mismo formato que src/lib/ladder/escenarios.ts (frontmatter `escenarios[].pasos[]`), con las acciones
 * propias del PLC. Lo usan las pruebas (escenarios del .mdx) y el modo guiado del navegador.
 *
 * Acciones (sin distinguir mayúsculas ni tildes; el guion de la designación es opcional):
 *   «pulsar S2» (mantiene) · «soltar S2» · «pulsar y soltar S2» (300 ms)
 *   «esperar 2s», «esperar 1,5 s», «esperar 500 ms»
 *   «rearmar F2» · «sobrecarga» · «fin-sobrecarga» · «corte» · «retorno»
 *   «plc run» · «plc stop»
 *   «ejecución continua» · «ejecución lenta» · «ejecución paso a paso»
 *   «paso» (una fase; solo paso a paso) · «ciclo» (termina el ciclo en curso; solo paso a paso)
 *   «cablear S1 NA» · «cablear S1 NC» (el programa se adapta para que la máquina funcione)
 *   «instrucción %IX0.0 NA» · «instrucción %IX0.0 NC» (cambia solo el programa)
 *   «falla F01» (del catálogo) o «falla %IX0.0 cable-abierto» · «reparar F01» · «sin fallas»
 *   «observar» (solo comprueba)
 *
 * Claves de «espera»: ver `observar`.
 */
import {
  ENTRADAS, FASES, NOMBRE_FASE, PULSO_MS, SALIDAS, asentar, avanzar, bornesEntrada, borneSalida, cablearS1, cargaEnergizada,
  completarCiclo, crearPlc, describirFalla, ejecutando, faseActual, ledSalida, motivoNoRearme, motorEnMarcha, pasoManual,
  ponerEjecucion, ponerFalla, ponerInstruccion, ponerRed, ponerRun, ponerSobrecarga, pulsar, quitarFalla, rearmarF2, soltar,
  validarFalla,
} from './motor.ts';
import type { Contacto, Ejecucion, EstadoPlc, Evento, Pulsador, TipoFalla } from './motor.ts';

export type Valor = boolean | string | number;

export interface PasoEscenario {
  accion: string;
  espera?: Readonly<Record<string, Valor>>;
  texto?: string;
}

export interface FallaCatalogo {
  id: string;
  tipo: string;
  objetivo: string;
}

export type Accion =
  | { tipo: 'pulsar' | 'soltar' | 'pulso'; dev: Pulsador }
  | { tipo: 'esperar'; ms: number }
  | { tipo: 'rearmar' }
  | { tipo: 'red'; on: boolean }
  | { tipo: 'sobrecarga'; on: boolean }
  | { tipo: 'run'; on: boolean }
  | { tipo: 'ejecucion'; e: Ejecucion }
  | { tipo: 'paso' }
  | { tipo: 'ciclo' }
  | { tipo: 'cablear'; c: Contacto }
  | { tipo: 'instruccion'; c: Contacto }
  | { tipo: 'falla'; id: string; tipoFalla?: TipoFalla }
  | { tipo: 'reparar'; id: string | null }
  | { tipo: 'observar' };

const AYUDA = 'Usa, por ejemplo, «pulsar S2», «soltar S2», «esperar 2s», «paso», «cablear S1 NA» o «falla F01».';

export function plano(x: string): string {
  return x.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
}

function pulsador(x: string): Pulsador | null {
  const t = x.replace(/^-/, '').toUpperCase();
  return t === 'S1' || t === 'S2' ? t : null;
}

/** Interpreta el texto de una acción. */
export function parsearAccion(texto: string): Accion | { error: string } {
  const pal = texto.trim().split(/\s+/).filter(Boolean);
  const f = plano(pal.join(' '));
  const ultimo = pal[pal.length - 1] ?? '';
  const dev = (tipo: 'pulsar' | 'soltar' | 'pulso'): Accion | { error: string } => {
    const p = pulsador(ultimo);
    return p ? { tipo, dev: p } : { error: `En este simulador solo se pulsan -S1 (Paro) y -S2 (Marcha): «${ultimo}» no es un pulsador.` };
  };
  if (f === '' || f === 'observar' || f === 'comprobar') return { tipo: 'observar' };
  if (/^(pulsar y soltar|presionar y soltar|tocar|pulso) \S+$/.test(f)) return dev('pulso');
  if (/^(pulsar|presionar|oprimir|mantener) \S+$/.test(f)) return dev('pulsar');
  if (/^soltar \S+$/.test(f)) return dev('soltar');
  const esp = /^esperar ([\d.,]+) ?(ms|s|seg|segundos?)?$/.exec(f);
  if (esp && esp[1]) {
    if (!/^\d+(?:[.,]\d+)?$/.test(esp[1]) || /^\d{1,3}\.\d{3}$/.test(esp[1])) {
      return { error: `Tiempo no válido en «${texto}»: usa coma decimal y no separes los miles (p. ej. «esperar 1,5 s»).` };
    }
    const v = Number(esp[1].replace(',', '.'));
    return { tipo: 'esperar', ms: esp[2] === 'ms' ? v : v * 1000 };
  }
  if (/^(rearmar|reponer|resetear) -?f2$/.test(f)) return { tipo: 'rearmar' };
  if (/^(corte|corte de red|corte de energia|apagon)$/.test(f)) return { tipo: 'red', on: false };
  if (/^(retorno|retorno de red|retorno de la red|vuelve la red)$/.test(f)) return { tipo: 'red', on: true };
  if (/^(sobrecarga|aplicar sobrecarga)$/.test(f)) return { tipo: 'sobrecarga', on: true };
  if (/^(fin-sobrecarga|fin sobrecarga|quitar sobrecarga)$/.test(f)) return { tipo: 'sobrecarga', on: false };
  const run = /^(?:plc )?(run|stop)$/.exec(f);
  if (run) return { tipo: 'run', on: run[1] === 'run' };
  const ej = /^ejecucion (continua|lenta|paso a paso|paso)$/.exec(f);
  if (ej) return { tipo: 'ejecucion', e: ej[1] === 'continua' ? 'continua' : ej[1] === 'lenta' ? 'lenta' : 'paso' };
  if (/^(paso|siguiente paso|una fase)$/.test(f)) return { tipo: 'paso' };
  if (/^(ciclo|completar ciclo|completar el ciclo|terminar ciclo|terminar el ciclo)$/.test(f)) return { tipo: 'ciclo' };
  const cab = /^cablear -?s1 (?:como )?(na|nc)$/.exec(f);
  if (cab) return { tipo: 'cablear', c: cab[1] === 'na' ? 'na' : 'nc' };
  const ins = /^(?:instruccion|programar) %ix0\.0 (?:como )?(na|nc)$/.exec(f);
  if (ins) return { tipo: 'instruccion', c: ins[1] === 'na' ? 'na' : 'nc' };
  if (/^(sin fallas|reparar todo|quitar fallas)$/.test(f)) return { tipo: 'reparar', id: null };
  const rep = /^(?:reparar|quitar falla) (\S+)$/.exec(f);
  if (rep) return { tipo: 'reparar', id: ultimo };
  if (pal.length >= 2 && pal.length <= 3 && plano(pal[0] ?? '') === 'falla') {
    const id = pal[1] ?? '';
    if (pal.length === 3) {
      const k = plano(pal[2] ?? '');
      if (k !== 'cable-abierto' && k !== 'contacto-soldado') return { error: `Tipo de falla desconocido para este simulador: «${pal[2]}».` };
      return { tipo: 'falla', id, tipoFalla: k };
    }
    return { tipo: 'falla', id };
  }
  return { error: `Acción no reconocida: «${texto}». ${AYUDA}` };
}

/** Falla del catálogo (por id) o falla directa «objetivo tipo». */
function resolverFalla(a: { id: string; tipoFalla?: TipoFalla }, catalogo: readonly FallaCatalogo[]): { objetivo: string; tipo: string } | { error: string } {
  const c = catalogo.find((x) => x.id.toLowerCase() === a.id.toLowerCase());
  const objetivo = c?.objetivo ?? a.id;
  const tipo = a.tipoFalla ?? c?.tipo;
  if (!tipo) return { error: `La falla «${a.id}» no está en el catálogo del simulador.` };
  const err = validarFalla(objetivo, tipo);
  return err ? { error: err } : { objetivo, tipo };
}

/**
 * Aplica una acción al estado (lo modifica). Devuelve el error o null. En ejecución continua, después de
 * cada acción el PLC corre dos ciclos (20 ms) para responder, como haría en la realidad.
 */
export function aplicarAccion(s: EstadoPlc, a: Accion, catalogo: readonly FallaCatalogo[] = []): string | null {
  let error: string | null = null;
  switch (a.tipo) {
    case 'observar':
      return null;
    case 'pulsar':
      pulsar(s, a.dev);
      break;
    case 'soltar':
      soltar(s, a.dev);
      break;
    case 'pulso':
      pulsar(s, a.dev);
      avanzar(s, PULSO_MS);
      soltar(s, a.dev);
      break;
    case 'esperar':
      avanzar(s, a.ms);
      return null;
    case 'rearmar':
      error = rearmarF2(s);
      break;
    case 'red':
      ponerRed(s, a.on);
      break;
    case 'sobrecarga':
      ponerSobrecarga(s, a.on);
      break;
    case 'run':
      ponerRun(s, a.on);
      break;
    case 'ejecucion':
      ponerEjecucion(s, a.e);
      break;
    case 'paso':
      return pasoManual(s);
    case 'ciclo':
      return completarCiclo(s);
    case 'cablear':
      cablearS1(s, a.c, true);
      break;
    case 'instruccion':
      ponerInstruccion(s, a.c);
      break;
    case 'falla': {
      const r = resolverFalla(a, catalogo);
      if ('error' in r) return r.error;
      error = ponerFalla(s, r.objetivo, r.tipo as TipoFalla);
      break;
    }
    case 'reparar': {
      if (a.id === null) error = quitarFalla(s, null);
      else {
        const c = catalogo.find((x) => x.id.toLowerCase() === (a.id ?? '').toLowerCase());
        error = quitarFalla(s, c?.objetivo ?? a.id);
      }
      break;
    }
  }
  asentar(s);
  return error;
}

/* ------------------------------------------------------------------ observación */

export interface Observacion {
  valor: Valor | null;
  texto: string;
  coincide: (esperado: Valor) => boolean;
  describe: (esperado: Valor) => string;
  error?: string;
}

function norm(x: Valor): string {
  return plano(String(x)).replace(/[\s_]+/g, '-');
}

function estados(si: string, no: string, valor: boolean, extras: Record<string, () => boolean> = {}): Observacion {
  return {
    valor,
    texto: valor ? si : no,
    coincide: (e) => {
      if (typeof e === 'boolean') return e === valor;
      if (typeof e === 'number') return (e === 1) === valor && (e === 0 || e === 1);
      const x = norm(e);
      if (x === norm(si)) return valor;
      if (x === norm(no)) return !valor;
      const f = extras[x];
      return f ? f() : false;
    },
    describe: (e) => (typeof e === 'boolean' ? (e ? si : no) : typeof e === 'number' ? String(e) : String(e)),
  };
}

const CLAVES = 'K1, H1, H2, motor, F2, S1, S2, %IX0.0…%QX0.2, «LED %IX0.0», «borne %QX0.0», fase, ciclos, plc, ejecucion, instruccion, cableado';

/**
 * Observa una clave del estado:
 *  - 'K1' → energizado (bool) · 'H1', 'H2' → encendida (bool) · 'motor' / 'M1' → 'marcha' | 'parado';
 *  - 'F2' → disparado (bool) | 'normal' | 'disparado' | 'rearmable' | 'caliente';
 *  - 'S1', 'S2' → pulsado (bool);
 *  - '%IX0.0'…'%QX0.2' → bit de la imagen de proceso (bool, o 1 / 0);
 *  - 'LED %IX0.0'…'LED %QX0.2' → LED del PLC (entrada: hay 24 V en el borne; salida: señal escrita);
 *  - 'borne %QX0.0'… → hay 120 V en el borne de salida (contacto del relé cerrado);
 *  - 'fase' → próxima fase: 'lectura' | 'renglon-1' | 'renglon-2' | 'renglon-3' | 'escritura';
 *  - 'ciclos' → ciclos completos (número) · 'plc' → 'run' | 'stop' | 'sin-tension';
 *  - 'ejecucion' → 'continua' | 'lenta' | 'paso' · 'instruccion' / 'cableado' → 'na' | 'nc' (de %IX0.0 / -S1).
 */
export function observar(s: EstadoPlc, clave: string): Observacion {
  const k = clave.trim();
  const kl = plano(k);
  const desconocida = (msg: string): Observacion => ({ valor: null, texto: '—', coincide: () => false, describe: String, error: msg });
  const dir = (x: string) => x.toUpperCase().replace(/^%/, '%');

  if (kl === 'k1') return estados('energizado', 'desenergizado', cargaEnergizada(s, 0));
  if (kl === 'h1') return estados('encendida', 'apagada', cargaEnergizada(s, 1));
  if (kl === 'h2') return estados('encendida', 'apagada', cargaEnergizada(s, 2));
  if (kl === 'motor' || kl === 'm1') {
    const v = motorEnMarcha(s) ? 'marcha' : 'parado';
    return { valor: v, texto: v, coincide: (e) => (typeof e === 'boolean' ? e === (v === 'marcha') : norm(e) === v || (norm(e) === 'detenido' && v === 'parado')), describe: String };
  }
  if (kl === 'f2') {
    const disp = s.f2.disparado;
    const rearmable = disp && motivoNoRearme(s) === null;
    const o = estados('disparado', 'normal', disp, { rearmable: () => rearmable, caliente: () => disp && !rearmable });
    return { ...o, texto: disp ? (rearmable ? 'rearmable' : 'disparado (caliente)') : 'normal' };
  }
  if (kl === 's1' || kl === 's2') return estados('pulsado', 'suelto', s.pulsados.has(kl === 's1' ? 'S1' : 'S2'));
  const led = /^led (%[iq]x0\.[0-2])$/.exec(kl);
  if (led && led[1]) {
    const d = dir(led[1]);
    const ie = (ENTRADAS as readonly string[]).indexOf(d);
    const is = (SALIDAS as readonly string[]).indexOf(d);
    if (ie >= 0) return estados('encendido', 'apagado', bornesEntrada(s)[ie] ?? false);
    if (is >= 0) return estados('encendido', 'apagado', ledSalida(s, is));
  }
  const borne = /^borne (%[iq]x0\.[0-2])$/.exec(kl);
  if (borne && borne[1]) {
    const d = dir(borne[1]);
    const ie = (ENTRADAS as readonly string[]).indexOf(d);
    const is = (SALIDAS as readonly string[]).indexOf(d);
    if (ie >= 0) return estados('con-tension', 'sin-tension', bornesEntrada(s)[ie] ?? false);
    if (is >= 0) return estados('con-tension', 'sin-tension', borneSalida(s, is));
  }
  if (/^%[iq]x0\.[0-2]$/.test(kl)) {
    const d = dir(kl);
    const ie = (ENTRADAS as readonly string[]).indexOf(d);
    const is = (SALIDAS as readonly string[]).indexOf(d);
    if (ie >= 0) return estados('1', '0', s.imgE[ie] ?? false);
    if (is >= 0) return estados('1', '0', s.imgS[is] ?? false);
  }
  if (kl === 'fase') {
    const f = faseActual(s);
    return {
      valor: f,
      texto: `${f} (${NOMBRE_FASE[f]})`,
      coincide: (e) => norm(e).replace(/^renglon-?/, 'renglon-') === f,
      describe: String,
    };
  }
  if (kl === 'ciclos') return { valor: s.ciclos, texto: String(s.ciclos), coincide: (e) => typeof e === 'number' && e === s.ciclos, describe: String };
  if (kl === 'plc') {
    const v = !s.red ? 'sin-tension' : s.run ? 'run' : 'stop';
    return { valor: v, texto: v, coincide: (e) => norm(e) === v, describe: String };
  }
  if (kl === 'ejecucion') return { valor: s.ejecucion, texto: s.ejecucion, coincide: (e) => norm(e).replace(/^paso-a-paso$/, 'paso') === s.ejecucion, describe: String };
  if (kl === 'instruccion') return { valor: s.instruccionS1, texto: s.instruccionS1, coincide: (e) => norm(e) === s.instruccionS1, describe: String };
  if (kl === 'cableado') return { valor: s.cableadoS1, texto: s.cableadoS1, coincide: (e) => norm(e) === s.cableadoS1, describe: String };
  return desconocida(`Clave desconocida en «espera»: «${clave}». Claves válidas: ${CLAVES}.`);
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
  n: number;
  accion: string;
  texto?: string;
  t: number;
  ok: boolean;
  error?: string;
  comprobaciones: Comprobacion[];
  eventos: Evento[];
}

export interface ResultadoEscenario {
  ok: boolean;
  pasos: ResultadoPaso[];
  errores: string[];
  estado: EstadoPlc;
}

export interface OpcionesEscenario {
  fallas?: readonly FallaCatalogo[];
}

function nombreClave(clave: string): string {
  return /^[A-Za-z]\d$/.test(clave.trim()) ? `-${clave.trim().toUpperCase()}` : clave;
}

export function comprobar(s: EstadoPlc, clave: string, esperado: Valor): Comprobacion {
  const o = observar(s, clave);
  if (o.error) return { clave, esperado, obtenido: null, ok: false, mensaje: o.error };
  const ok = o.coincide(esperado);
  const quien = nombreClave(clave);
  const mensaje = ok ? `${quien}: ${o.describe(esperado)}, como se esperaba.` : `${quien}: se esperaba «${o.describe(esperado)}», pero está «${o.texto}».`;
  return { clave, esperado, obtenido: o.valor, ok, mensaje };
}

/** Ejecuta un escenario desde el reposo (PLC en RUN, ejecución continua, -S1 cableado NC). */
export function ejecutarEscenario(pasos: readonly PasoEscenario[], opciones: OpcionesEscenario = {}): ResultadoEscenario {
  const catalogo = opciones.fallas ?? [];
  const s = crearPlc();
  const errores: string[] = [];
  const resultados: ResultadoPaso[] = [];
  pasos.forEach((paso, i) => {
    const desde = s.eventos.length;
    const a = parsearAccion(paso.accion);
    let error: string | undefined;
    if ('error' in a) error = a.error;
    else {
      const e = aplicarAccion(s, a, catalogo);
      if (e) error = e;
    }
    const comprobaciones = Object.entries(paso.espera ?? {}).map(([k, v]) => comprobar(s, k, v));
    if (error) errores.push(`Paso ${i + 1} («${paso.accion}»): ${error}`);
    resultados.push({
      n: i + 1,
      accion: paso.accion,
      ...(paso.texto !== undefined ? { texto: paso.texto } : {}),
      t: s.t,
      ok: !error && comprobaciones.every((c) => c.ok),
      ...(error ? { error } : {}),
      comprobaciones,
      eventos: s.eventos.slice(Math.min(desde, s.eventos.length)),
    });
  });
  return { ok: errores.length === 0 && resultados.every((r) => r.ok), pasos: resultados, errores, estado: s };
}

/** Validación estática: acciones, fallas del catálogo y claves de «espera». */
export function validarEscenario(pasos: readonly PasoEscenario[], opciones: OpcionesEscenario = {}): string[] {
  const errores: string[] = [];
  const catalogo = opciones.fallas ?? [];
  const s = crearPlc();
  pasos.forEach((p, i) => {
    const pre = `Paso ${i + 1} («${p.accion}»)`;
    const a = parsearAccion(p.accion);
    if ('error' in a) errores.push(`${pre}: ${a.error}`);
    else if (a.tipo === 'falla') {
      const r = resolverFalla(a, catalogo);
      if ('error' in r) errores.push(`${pre}: ${r.error}`);
    }
    for (const k of Object.keys(p.espera ?? {})) {
      const o = observar(s, k);
      if (o.error) errores.push(`${pre}: ${o.error}`);
    }
  });
  for (const f of catalogo) {
    const e = validarFalla(f.objetivo, f.tipo);
    if (e) errores.push(`Falla ${f.id} (${describirFalla(f.objetivo, f.tipo)}): ${e}`);
  }
  return errores;
}

/* ------------------------------------------------------------------ modo guiado */

/** Texto de una acción para la lista de pasos del modo guiado. */
export function textoAccion(accion: string): string {
  const a = parsearAccion(accion);
  if ('error' in a) return accion;
  switch (a.tipo) {
    case 'pulso':
      return `Pulsa y suelta -${a.dev}.`;
    case 'pulsar':
      return `Pulsa y mantén -${a.dev}.`;
    case 'soltar':
      return `Suelta -${a.dev}.`;
    case 'esperar':
      return `Espera ${String(Math.round(a.ms / 100) / 10).replace('.', ',')} s.`;
    case 'rearmar':
      return 'Rearma -F2.';
    case 'red':
      return a.on ? 'Haz que vuelva la red.' : 'Provoca un corte de red.';
    case 'sobrecarga':
      return a.on ? 'Aplica la sobrecarga mecánica.' : 'Quita la sobrecarga.';
    case 'run':
      return a.on ? 'Pasa el PLC a RUN.' : 'Pasa el PLC a STOP.';
    case 'ejecucion':
      return a.e === 'continua' ? 'Elige la ejecución continua.' : a.e === 'lenta' ? 'Elige la ejecución lenta.' : 'Elige la ejecución paso a paso.';
    case 'paso':
      return 'Pulsa «Siguiente fase».';
    case 'ciclo':
      return 'Pulsa «Terminar el ciclo».';
    case 'cablear':
      return a.c === 'na' ? 'Cablea -S1 con su contacto NA 13-14.' : 'Cablea -S1 con su contacto NC 11-12.';
    case 'instruccion':
      return a.c === 'nc' ? 'Cambia la instrucción de %IX0.0 a contacto NC |/|.' : 'Cambia la instrucción de %IX0.0 a contacto NA | |.';
    case 'falla':
      return 'El simulador introduce una falla.';
    case 'reparar':
      return 'El simulador repara la falla.';
    case 'observar':
      return 'Observa el PLC y el motor.';
  }
}

/** Acciones que el modo guiado aplica solo, sin esperar al usuario. */
export function esAutomatica(a: Accion): boolean {
  return a.tipo === 'falla' || a.tipo === 'reparar' || a.tipo === 'observar';
}

/**
 * ¿El usuario ya hizo la acción del paso? `hechos`: lo que ocurrió desde que empezó el paso
 * ('pulso:S2', 'rearmar', 'paso', 'fin-ciclo'…); `t0`: tiempo al empezar el paso.
 */
export function accionHecha(s: EstadoPlc, a: Accion, hechos: ReadonlySet<string>, t0: number): boolean {
  switch (a.tipo) {
    case 'pulsar':
      return s.pulsados.has(a.dev);
    case 'soltar':
      return !s.pulsados.has(a.dev);
    case 'pulso':
      return hechos.has(`pulso:${a.dev}`);
    case 'esperar':
      return s.t - t0 >= a.ms - 0.5;
    case 'rearmar':
      return hechos.has('rearmar');
    case 'red':
      return s.red === a.on;
    case 'sobrecarga':
      return s.sobrecarga === a.on;
    case 'run':
      return s.run === a.on;
    case 'ejecucion':
      return s.ejecucion === a.e;
    case 'paso':
      return hechos.has('paso');
    case 'ciclo':
      return hechos.has('fin-ciclo');
    case 'cablear':
      return s.cableadoS1 === a.c;
    case 'instruccion':
      return s.instruccionS1 === a.c;
    default:
      return true;
  }
}

/** Para mostrar: fase de una lista. */
export const LISTA_FASES = FASES.map((f) => ({ id: f, nombre: NOMBRE_FASE[f] }));

/** ¿El PLC avanza solo? (para el bucle del navegador). */
export function avanzaSolo(s: EstadoPlc): boolean {
  return ejecutando(s) && s.ejecucion !== 'paso';
}
