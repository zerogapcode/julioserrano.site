/**
 * Escenarios del simulador del variador (SIM-09): acciones en español + comprobaciones («espera») por paso.
 * Los mismos escenarios del frontmatter (src/content/simuladores/variador-de-frecuencia.mdx) se ejecutan en
 * las pruebas (escenarios.test.ts) y guían el modo «guiado» del componente.
 *
 * Acciones (sin distinguir mayúsculas ni tildes; coma o punto decimal):
 *   «marcha» (tecla I) · «paro» (tecla O) · «rearmar» (tecla O con falla) · «invertir» (tecla ⇄)
 *   «tecla menu|arriba|abajo|ok» · «ajustar P05 1,5» · «referencia 45» (Hz del teclado)
 *   «potenciometro 5» (V en AI1) · «cerrar S1» · «abrir S1» · «cerrar S2» · «abrir S2» · «pulsar y soltar S3»
 *   «abrir Q1» · «cerrar Q1» · «abrir K2» · «cerrar K2» · «carga ligera|nominal|pesada|inercia»
 *   «sobrecarga» · «fin-sobrecarga» · «red normal|baja|hundimiento|corte» · «corte» · «retorno» · «hueco»
 *   «perder L3» · «restaurar L3» · «frenado si|no» · «falla <id>» · «sin fallas» · «planta»
 *   «esperar 5 s» · «esperar 500 ms» · «observar»
 *
 * Claves de «espera»: estado, falla, f, ref, I, bus, vout, rpm, termico, devanado, motor, giro, H1, H2, K2,
 * DI1, DI2, DI3, AI1, chopper, control, cargado, alarma, flanco, P01…P11. Los valores numéricos admiten un
 * número (con la tolerancia de la clave) o un texto «<50», «>=600», «29..31» (coma o punto).
 */
import type {
  CodigoFalla, EstadoVfd, Fase, FallaOculta, IdParametro, NivelRed, TipoCarga, TipoFallaOculta,
} from './modelo.ts';
import {
  CARGAS, DEF_PARAMETRO, PLANTA, ajustarEntrada, ajustarParametro, avanzar, busCargado, crearEstado, entradaAnalogica,
  entradaDigital, estadoVariador, girando, hueco, instalarFalla, lamparas, num, porcentajeTermico, quitarFallas,
  referencia, rpmEje, DISPARO_TERMICO, REARME_TERMICO,
} from './modelo.ts';
import type { Tecla } from './teclado.ts';
import { NOMBRE_TECLA, pulsarTecla } from './teclado.ts';

export type Valor = boolean | string | number;

export interface PasoEscenario {
  accion: string;
  espera?: Readonly<Record<string, Valor>> | undefined;
  texto?: string | undefined;
}

export interface FallaCatalogo {
  id: string;
  tipo: TipoFallaOculta;
  objetivo: string;
}

export interface OpcionesEscenario {
  fallas?: readonly FallaCatalogo[];
  /** Acciones que se aplican antes del primer paso (estadoInicial del simulador). */
  previas?: readonly string[];
}

export type Accion =
  | { tipo: 'tecla'; tecla: Tecla }
  | { tipo: 'rearmar' }
  | { tipo: 'ajustar'; id: IdParametro; valor: number }
  | { tipo: 'referencia'; hz: number }
  | { tipo: 'potenciometro'; v: number }
  | { tipo: 'selector'; dev: 's1' | 's2'; on: boolean }
  | { tipo: 'pulso'; dev: 's3' }
  | { tipo: 'q1'; on: boolean }
  | { tipo: 'k2'; on: boolean }
  | { tipo: 'carga'; carga: TipoCarga }
  | { tipo: 'sobrecarga'; on: boolean }
  | { tipo: 'red'; nivel: NivelRed }
  | { tipo: 'hueco' }
  | { tipo: 'fase'; fase: Fase; perdida: boolean }
  | { tipo: 'frenado'; on: boolean }
  | { tipo: 'falla'; id: string }
  | { tipo: 'reparar' }
  | { tipo: 'planta' }
  | { tipo: 'esperar'; ms: number }
  | { tipo: 'observar' };

/** Duración de «pulsar y soltar» (ms). */
export const PULSO_MS = 300;

const AYUDA = 'Usa, por ejemplo, «marcha», «ajustar P05 1,5», «cerrar S1», «potenciometro 5», «esperar 5 s» o «hueco».';

function plano(x: string): string {
  return x.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
}

function numero(x: string | undefined): number | null {
  if (!x || !/^-?\d+(?:[.,]\d+)?$/.test(x)) return null;
  const v = Number(x.replace(',', '.'));
  return Number.isFinite(v) ? v : null;
}

const SI = new Set(['si', 'on', '1', 'con', 'instalada', 'conectada']);
const NO = new Set(['no', 'off', '0', 'sin', 'retirada', 'desconectada']);

/** Interpreta el texto de una acción. */
export function parsearAccion(texto: string): Accion | { error: string } {
  const f = plano(texto);
  let m: RegExpExecArray | null;
  if (f === '' || f === 'observar' || f === 'comprobar') return { tipo: 'observar' };
  if (f === 'marcha' || f === 'tecla i' || f === 'tecla marcha') return { tipo: 'tecla', tecla: 'marcha' };
  if (f === 'paro' || f === 'tecla o' || f === 'tecla paro') return { tipo: 'tecla', tecla: 'paro' };
  if (f === 'rearmar' || f === 'rearme' || f === 'reset') return { tipo: 'rearmar' };
  if (f === 'invertir' || f === 'tecla sentido' || f === 'cambiar sentido') return { tipo: 'tecla', tecla: 'sentido' };
  if ((m = /^tecla (menu|arriba|abajo|ok)$/.exec(f))) return { tipo: 'tecla', tecla: m[1] as Tecla };
  if ((m = /^(?:ajustar|parametro) (p\d\d)(?: a| =)? (-?[\d.,]+)(?: ?[a-z/%]+)?$/.exec(f))) {
    const id = (m[1] ?? '').toUpperCase() as IdParametro;
    if (!(id in DEF_PARAMETRO)) return { error: `Parámetro desconocido: «${m[1]}». Existen P01 a P11.` };
    const v = numero(m[2]);
    if (v === null) return { error: `Valor no válido en «${texto}»: usa coma decimal (p. ej. «ajustar P05 1,5»).` };
    return { tipo: 'ajustar', id, valor: v };
  }
  if ((m = /^referencia (?:a )?([\d.,]+)(?: ?hz)?$/.exec(f))) {
    const v = numero(m[1]);
    return v === null ? { error: `Frecuencia no válida en «${texto}».` } : { tipo: 'referencia', hz: v };
  }
  if ((m = /^(?:potenciometro|ai1|r1) (?:a )?([\d.,]+)(?: ?v)?$/.exec(f))) {
    const v = numero(m[1]);
    if (v === null || v < 0 || v > 10) return { error: `La tensión del potenciómetro va de 0 a 10 V: «${texto}».` };
    return { tipo: 'potenciometro', v };
  }
  if ((m = /^(cerrar|abrir) -?(s1|s2|q1|k2)$/.exec(f))) {
    const on = m[1] === 'cerrar';
    const dev = m[2] ?? '';
    if (dev === 'q1') return { tipo: 'q1', on };
    if (dev === 'k2') return { tipo: 'k2', on };
    return { tipo: 'selector', dev: dev as 's1' | 's2', on };
  }
  if (/^(?:pulsar y soltar|tocar|pulso) -?s3$/.test(f)) return { tipo: 'pulso', dev: 's3' };
  if ((m = /^carga (ligera|nominal|pesada|inercia)$/.exec(f))) return { tipo: 'carga', carga: m[1] as TipoCarga };
  if (/^(sobrecarga|aplicar sobrecarga)$/.test(f)) return { tipo: 'sobrecarga', on: true };
  if (/^(fin-sobrecarga|fin sobrecarga|quitar sobrecarga)$/.test(f)) return { tipo: 'sobrecarga', on: false };
  if ((m = /^red (normal|baja|hundimiento|corte)$/.exec(f))) return { tipo: 'red', nivel: m[1] as NivelRed };
  if (/^(corte|corte de red|corte de energia|apagon)$/.test(f)) return { tipo: 'red', nivel: 'corte' };
  if (/^(retorno|retorno de red|retorno de la red|vuelve la red)$/.test(f)) return { tipo: 'red', nivel: 'normal' };
  if (/^(hueco|hueco de tension)$/.test(f)) return { tipo: 'hueco' };
  if ((m = /^(perder|perdida de|restaurar|restablecer) (l[123])$/.exec(f)))
    return { tipo: 'fase', fase: (m[2] ?? 'l3').toUpperCase() as Fase, perdida: (m[1] ?? '').startsWith('perd') };
  if ((m = /^(?:frenado|resistencia de frenado) (\S+)$/.exec(f))) {
    const v = m[1] ?? '';
    if (SI.has(v)) return { tipo: 'frenado', on: true };
    if (NO.has(v)) return { tipo: 'frenado', on: false };
    return { error: `Usa «frenado si» o «frenado no»: «${texto}».` };
  }
  if ((m = /^falla (\S+)$/.exec(f))) return { tipo: 'falla', id: texto.trim().split(/\s+/)[1] ?? '' };
  if (/^(sin fallas|reparar|reparar todo|quitar fallas)$/.test(f)) return { tipo: 'reparar' };
  if (/^(planta|configuracion de planta|configuracion planta)$/.test(f)) return { tipo: 'planta' };
  if ((m = /^esperar ([\d.,]+) ?(ms|s|seg|segundos?)?$/.exec(f))) {
    if (/^\d{1,3}\.\d{3}$/.test(m[1] ?? '')) return { error: `Tiempo ambiguo en «${texto}»: usa coma decimal y no separes los miles.` };
    const v = numero(m[1]);
    if (v === null || v < 0) return { error: `Tiempo no válido en «${texto}».` };
    return { tipo: 'esperar', ms: m[2] === 'ms' ? v : v * 1000 };
  }
  return { error: `Acción no reconocida: «${texto}». ${AYUDA}` };
}

/** Acciones que aplica el propio simulador en el modo guiado (el alumno no tiene que hacerlas). */
export function accionAutomatica(a: Accion): boolean {
  return a.tipo === 'falla' || a.tipo === 'reparar' || a.tipo === 'planta' || a.tipo === 'observar';
}

/** Aplica una acción. Devuelve un mensaje de error si no se pudo. */
export function aplicarAccion(s: EstadoVfd, a: Accion, opciones: OpcionesEscenario = {}): string | null {
  switch (a.tipo) {
    case 'tecla': {
      const antes = { marcha: s.marchaTeclado, sentido: s.sentidoTeclado };
      const r = pulsarTecla(s, a.tecla);
      if (a.tecla === 'marcha' && !s.hechos.has('marcha')) return `La tecla I no arrancó el variador: ${r}`;
      if (a.tecla === 'sentido' && antes.sentido === s.sentidoTeclado) return `La tecla ⇄ no cambió el sentido: ${r}`;
      return null;
    }
    case 'rearmar': {
      if (!s.falla) return 'No hay falla que rearmar.';
      pulsarTecla(s, 'paro');
      return s.falla ? `No se pudo rearmar: ${s.tec.mensaje}` : null;
    }
    case 'ajustar':
      return ajustarParametro(s, a.id, a.valor, 'escenario');
    case 'referencia': {
      if (a.hz < s.p.P07 || a.hz > s.p.P08) return `La referencia debe estar entre P07 (${num(s.p.P07, 0)} Hz) y P08 (${num(s.p.P08, 0)} Hz).`;
      s.refTeclado = a.hz;
      avanzar(s, 0);
      return null;
    }
    case 'potenciometro':
      ajustarEntrada(s, 'ai1', a.v);
      return null;
    case 'selector':
      ajustarEntrada(s, a.dev, a.on);
      return null;
    case 'pulso':
      ajustarEntrada(s, 's3', true);
      s.hechos.add('pulso:S3');
      avanzar(s, PULSO_MS);
      ajustarEntrada(s, 's3', false);
      return null;
    case 'q1':
      ajustarEntrada(s, 'q1', a.on);
      return null;
    case 'k2':
      ajustarEntrada(s, 'k2', a.on);
      return null;
    case 'carga':
      ajustarEntrada(s, 'carga', a.carga);
      return null;
    case 'sobrecarga':
      ajustarEntrada(s, 'sobrecarga', a.on);
      return null;
    case 'red':
      ajustarEntrada(s, 'red', a.nivel);
      return null;
    case 'hueco':
      hueco(s);
      return null;
    case 'fase':
      if (!a.perdida && s.fallas.some((f) => f.tipo === 'perdida-de-fase')) return 'La fase la quita una falla oculta: usa «sin fallas».';
      ajustarEntrada(s, 'faseFalta', a.perdida ? a.fase : null);
      return null;
    case 'frenado':
      ajustarEntrada(s, 'frenado', a.on);
      return null;
    case 'falla': {
      const f = (opciones.fallas ?? []).find((x) => x.id.toLowerCase() === a.id.toLowerCase());
      if (!f) return `La falla «${a.id}» no está en el catálogo del simulador.`;
      return instalarFalla(s, { tipo: f.tipo, objetivo: f.objetivo });
    }
    case 'reparar':
      quitarFallas(s);
      avanzar(s, 0);
      return null;
    case 'planta':
      aplicarPlanta(s);
      return null;
    case 'esperar':
      avanzar(s, a.ms);
      return null;
    case 'observar':
      avanzar(s, 0);
      return null;
  }
}

/** Configuración de la planta del modo diagnóstico (placa del motor, mando por bornes, referencia por AI1). */
export function aplicarPlanta(s: EstadoVfd): void {
  for (const [id, v] of Object.entries(PLANTA) as [IdParametro, number][]) ajustarParametro(s, id, v, 'configuración de la planta');
  ajustarEntrada(s, 'ai1', 10);
}

/* ------------------------------------------------------------------ observación */

type Tipo = 'numero' | 'bool' | 'texto';

interface Clave {
  tipo: Tipo;
  tol?: number;
  leer: (s: EstadoVfd) => Valor;
}

const sentido = (x: number) => (Math.abs(x) < 1e-6 ? 'parado' : x > 0 ? 'adelante' : 'atras');

const CLAVES: Readonly<Record<string, Clave>> = {
  estado: { tipo: 'texto', leer: (s) => estadoVariador(s) },
  falla: { tipo: 'texto', leer: (s) => s.falla ?? 'ninguna' },
  f: { tipo: 'numero', tol: 0.5, leer: (s) => Math.abs(s.f) },
  sentido: { tipo: 'texto', leer: (s) => sentido(s.f) },
  ref: { tipo: 'numero', tol: 0.5, leer: (s) => referencia(s) },
  I: { tipo: 'numero', tol: 0.5, leer: (s) => s.i },
  bus: { tipo: 'numero', tol: 10, leer: (s) => s.bus },
  vout: { tipo: 'numero', tol: 5, leer: (s) => s.vout },
  rpm: { tipo: 'numero', tol: 10, leer: (s) => rpmEje(s) },
  termico: { tipo: 'numero', tol: 2, leer: (s) => porcentajeTermico(s) },
  devanado: { tipo: 'texto', leer: (s) => (s.devanado >= DISPARO_TERMICO ? 'recalentado' : s.devanado >= REARME_TERMICO ? 'caliente' : 'normal') },
  motor: { tipo: 'texto', leer: (s) => (girando(s) ? 'girando' : 'parado') },
  giro: { tipo: 'texto', leer: (s) => (girando(s) ? sentido(s.w) : 'parado') },
  H1: { tipo: 'bool', leer: (s) => lamparas(s).H1 },
  H2: { tipo: 'bool', leer: (s) => lamparas(s).H2 },
  K2: { tipo: 'bool', leer: (s) => s.k2 },
  DI1: { tipo: 'bool', leer: (s) => entradaDigital(s, 1) },
  DI2: { tipo: 'bool', leer: (s) => entradaDigital(s, 2) },
  DI3: { tipo: 'bool', leer: (s) => entradaDigital(s, 3) },
  AI1: { tipo: 'numero', tol: 0.05, leer: (s) => entradaAnalogica(s) },
  chopper: { tipo: 'bool', leer: (s) => s.chopper },
  control: { tipo: 'bool', leer: (s) => s.control },
  cargado: { tipo: 'bool', leer: (s) => busCargado(s) },
  alarma: { tipo: 'texto', leer: (s) => s.alarma || 'ninguna' },
  flanco: { tipo: 'bool', leer: (s) => s.requiereFlanco },
  ...Object.fromEntries(
    Object.keys(DEF_PARAMETRO).map((id) => [id, { tipo: 'numero', tol: 1e-6, leer: (s: EstadoVfd) => s.p[id as IdParametro] } satisfies Clave]),
  ),
};

export const CLAVES_ESPERA: readonly string[] = Object.keys(CLAVES);

const VALORES_TEXTO: Readonly<Record<string, readonly string[]>> = {
  estado: ['apagado', 'cargando', 'subtension', 'listo', 'acelerando', 'marcha', 'desacelerando', 'falla'],
  falla: ['ninguna', 'OC', 'OV', 'UV', 'OL', 'OPL'] satisfies readonly (CodigoFalla | 'ninguna')[],
  sentido: ['adelante', 'atras', 'parado'],
  giro: ['adelante', 'atras', 'parado'],
  motor: ['parado', 'girando'],
  devanado: ['normal', 'caliente', 'recalentado'],
};

interface Comparacion {
  ok: boolean;
  /** Valor observado como texto. */
  obs: string;
  /** Lo que se esperaba, como texto. */
  esp: string;
  error?: string;
}

/** Compara la observación `clave` con lo esperado. */
export function comparar(s: EstadoVfd, clave: string, esperado: Valor): Comparacion {
  const c = CLAVES[clave];
  if (!c) return { ok: false, obs: '?', esp: String(esperado), error: `Clave de «espera» desconocida: «${clave}». Usa ${CLAVES_ESPERA.slice(0, 12).join(', ')}…` };
  const v = c.leer(s);
  if (c.tipo === 'bool') {
    const e = typeof esperado === 'string' ? (SI.has(plano(esperado)) || plano(esperado) === 'true' ? true : NO.has(plano(esperado)) || plano(esperado) === 'false' ? false : null) : esperado;
    if (typeof e !== 'boolean') return { ok: false, obs: String(v), esp: String(esperado), error: `«${clave}» espera true o false.` };
    return { ok: v === e, obs: v ? 'sí' : 'no', esp: e ? 'sí' : 'no' };
  }
  if (c.tipo === 'numero') {
    const x = v as number;
    const obs = num(x, Math.abs(x) >= 100 ? 0 : 1);
    if (typeof esperado === 'number') return { ok: Math.abs(x - esperado) <= (c.tol ?? 0), obs, esp: `${num(esperado, Number.isInteger(esperado) ? 0 : 1)} ± ${num(c.tol ?? 0, c.tol && c.tol < 1 ? 2 : 0)}` };
    if (typeof esperado !== 'string') return { ok: false, obs, esp: String(esperado), error: `«${clave}» espera un número o un rango («<50», «29..31»).` };
    const t = esperado.replace(/\s+/g, '').replace(/,/g, '.');
    const conComa = (x: string) => x.replace(/(\d)\.(\d)/g, '$1,$2');
    let m: RegExpExecArray | null;
    if ((m = /^(<=|>=|<|>)(-?\d+(?:\.\d+)?)$/.exec(t))) {
      const lim = Number(m[2]);
      const ok = m[1] === '<' ? x < lim : m[1] === '>' ? x > lim : m[1] === '<=' ? x <= lim : x >= lim;
      return { ok, obs, esp: conComa(esperado) };
    }
    if ((m = /^(-?\d+(?:\.\d+)?)\.\.(-?\d+(?:\.\d+)?)$/.exec(t))) return { ok: x >= Number(m[1]) && x <= Number(m[2]), obs, esp: conComa(esperado.replace('..', ' a ')) };
    return { ok: false, obs, esp: esperado, error: `Valor no válido para «${clave}»: «${esperado}» (usa un número, «<50», «>=600» o «29..31»).` };
  }
  const e = plano(String(esperado));
  const permitidos = VALORES_TEXTO[clave];
  if (permitidos && !permitidos.some((p) => plano(p) === e)) return { ok: false, obs: String(v), esp: String(esperado), error: `«${clave}» admite: ${permitidos.join(', ')}.` };
  return { ok: plano(String(v)) === e, obs: String(v), esp: String(esperado) };
}

/* ------------------------------------------------------------------ ejecución */

export interface ResultadoPaso {
  n: number;
  accion: string;
  ok: boolean;
  error?: string;
  comprobaciones: { ok: boolean; mensaje: string }[];
}

export interface ResultadoEscenario {
  ok: boolean;
  pasos: ResultadoPaso[];
  errores: string[];
}

/** Validación estática: acciones, claves de «espera», fallas del catálogo. */
export function validarEscenario(pasos: readonly PasoEscenario[], opciones: OpcionesEscenario = {}): string[] {
  const out: string[] = [];
  const s = crearEstado();
  const ids = new Set((opciones.fallas ?? []).map((f) => f.id.toLowerCase()));
  for (const f of opciones.fallas ?? []) {
    const err = instalarFalla(crearEstado(), { tipo: f.tipo, objetivo: f.objetivo });
    if (err) out.push(`Falla ${f.id} (${f.tipo} en ${f.objetivo}): ${err}`);
  }
  const todos: PasoEscenario[] = [...(opciones.previas ?? []).map((accion) => ({ accion })), ...pasos];
  todos.forEach((p, i) => {
    const a = parsearAccion(p.accion);
    if ('error' in a) out.push(`Paso ${i + 1}: ${a.error}`);
    else if (a.tipo === 'falla' && !ids.has(a.id.toLowerCase())) out.push(`Paso ${i + 1}: la falla «${a.id}» no está en el catálogo.`);
    for (const [k, v] of Object.entries(p.espera ?? {})) {
      const c = comparar(s, k, v);
      if (c.error) out.push(`Paso ${i + 1}: ${c.error}`);
    }
  });
  return out;
}

/** Crea el estado inicial de un escenario (fábrica + acciones previas). */
export function estadoEscenario(opciones: OpcionesEscenario = {}): { s: EstadoVfd; errores: string[] } {
  const s = crearEstado();
  const errores: string[] = [];
  for (const t of opciones.previas ?? []) {
    const a = parsearAccion(t);
    const err = 'error' in a ? a.error : aplicarAccion(s, a, opciones);
    if (err) errores.push(`Estado inicial «${t}»: ${err}`);
  }
  s.eventos = [];
  s.nEv = 0;
  return { s, errores };
}

/** Ejecuta un escenario completo y comprueba cada paso. */
export function ejecutarEscenario(pasos: readonly PasoEscenario[], opciones: OpcionesEscenario = {}): ResultadoEscenario {
  const { s, errores } = estadoEscenario(opciones);
  const res: ResultadoPaso[] = [];
  pasos.forEach((p, i) => {
    const a = parsearAccion(p.accion);
    const r: ResultadoPaso = { n: i + 1, accion: p.accion, ok: true, comprobaciones: [] };
    if ('error' in a) {
      r.ok = false;
      r.error = a.error;
    } else {
      s.hechos.clear();
      const err = aplicarAccion(s, a, opciones);
      if (err) {
        r.ok = false;
        r.error = err;
      }
    }
    for (const [k, v] of Object.entries(p.espera ?? {})) {
      const c = comparar(s, k, v);
      const ok = c.ok && !c.error;
      r.comprobaciones.push({ ok, mensaje: c.error ?? `${k}: se esperaba «${c.esp}» y está «${c.obs}»` });
      if (!ok) r.ok = false;
    }
    res.push(r);
  });
  return { ok: !errores.length && res.every((r) => r.ok), pasos: res, errores };
}

/** Resumen legible de los pasos fallidos. */
export function detallesFallidos(r: ResultadoEscenario): string[] {
  return [
    ...r.errores,
    ...r.pasos.filter((p) => !p.ok).map((p) => `paso ${p.n} («${p.accion}»): ${[p.error, ...p.comprobaciones.filter((c) => !c.ok).map((c) => c.mensaje)].filter(Boolean).join('; ')}`),
  ];
}

/* ------------------------------------------------------------------ modo guiado */

/** ¿El alumno ya hizo la acción del paso? (`t0`: instante en que empezó el paso). */
export function accionHecha(s: EstadoVfd, a: Accion, t0: number): boolean {
  switch (a.tipo) {
    case 'tecla':
      return a.tecla === 'marcha' ? s.hechos.has('marcha') : a.tecla === 'paro' ? s.hechos.has('paro') : a.tecla === 'sentido' ? s.hechos.has('sentido') : s.hechos.has(`tecla:${a.tecla}`);
    case 'rearmar':
      return s.hechos.has('rearme');
    case 'ajustar':
      return Math.abs(s.p[a.id] - a.valor) < 1e-6 && s.tec.modo !== 'edicion';
    case 'referencia':
      return Math.abs(s.refTeclado - a.hz) < 0.01 && s.tec.modo !== 'ref';
    case 'potenciometro':
      return Math.abs(s.e.ai1 - a.v) < 0.051;
    case 'selector':
      return s.e[a.dev] === a.on;
    case 'pulso':
      return s.hechos.has('pulso:S3');
    case 'q1':
      return s.e.q1 === a.on;
    case 'k2':
      return s.e.k2 === a.on;
    case 'carga':
      return s.e.carga === a.carga;
    case 'sobrecarga':
      return s.e.sobrecarga === a.on;
    case 'red':
      return s.e.red === a.nivel;
    case 'hueco':
      return s.hechos.has('hueco');
    case 'fase':
      return (s.e.faseFalta === a.fase) === a.perdida;
    case 'frenado':
      return s.e.frenado === a.on;
    case 'esperar':
      return s.t - t0 >= a.ms - 0.5;
    default:
      return true;
  }
}

/** Texto de una acción para la lista de pasos del modo guiado. */
export function textoAccion(texto: string): string {
  const a = parsearAccion(texto);
  if ('error' in a) return texto;
  switch (a.tipo) {
    case 'tecla':
      return a.tecla === 'marcha'
        ? 'Pulsa I (marcha) en el teclado.'
        : a.tecla === 'paro'
          ? 'Pulsa O (paro) en el teclado.'
          : a.tecla === 'sentido'
            ? 'Pulsa ⇄ para invertir el sentido de giro.'
            : `Pulsa ${NOMBRE_TECLA[a.tecla]} en el teclado.`;
    case 'rearmar':
      return 'Rearma la falla con O en el teclado (o con -S3, DI3).';
    case 'ajustar': {
      const d = DEF_PARAMETRO[a.id];
      const v = d.opciones ? `${a.valor} (${d.opciones[a.valor] ?? '?'})` : `${num(a.valor, d.decimales)}${d.unidad ? ` ${d.unidad}` : ''}`;
      return `Ajusta ${a.id} (${d.nombre.toLowerCase()}) a ${v}: MENÚ, ▲/▼ hasta ${a.id}, OK, ▲/▼ y OK.`;
    }
    case 'referencia':
      return `Pon la referencia del teclado en ${num(a.hz, 0)} Hz: en el monitor «Referencia» pulsa OK, ajusta con ▲/▼ y sal con OK.`;
    case 'potenciometro':
      return `Lleva el potenciómetro -R1 a ${num(a.v, 1)} V (entrada AI1).`;
    case 'selector':
      return `${a.on ? 'Cierra' : 'Abre'} -${a.dev.toUpperCase()} (${a.dev === 's1' ? 'adelante, DI1' : 'atrás, DI2'}).`;
    case 'pulso':
      return 'Pulsa y suelta -S3 (rearme, DI3).';
    case 'q1':
      return a.on ? 'Cierra el interruptor -Q1.' : 'Abre el interruptor -Q1 (desconecta el variador de la red).';
    case 'k2':
      return a.on ? 'Cierra el contactor de salida -K2.' : 'Abre el contactor de salida -K2.';
    case 'carga':
      return `Elige la carga «${CARGAS[a.carga].nombre}».`;
    case 'sobrecarga':
      return a.on ? 'Aplica la sobrecarga mecánica.' : 'Quita la sobrecarga mecánica.';
    case 'red':
      return a.nivel === 'corte' ? 'Provoca un corte de red.' : a.nivel === 'normal' ? 'Devuelve la red a su valor normal.' : `Pon la red en «${a.nivel}».`;
    case 'hueco':
      return 'Provoca un hueco de tensión (0,5 s).';
    case 'fase':
      return a.perdida ? `Provoca la pérdida de ${a.fase} aguas arriba.` : `Restablece ${a.fase}.`;
    case 'frenado':
      return a.on ? 'Conecta la resistencia de frenado -R2.' : 'Retira la resistencia de frenado -R2.';
    case 'falla':
      return 'El simulador introduce una falla.';
    case 'reparar':
      return 'El simulador repara la falla.';
    case 'planta':
      return 'El simulador carga la configuración de la planta.';
    case 'esperar':
      return `Espera ${num(a.ms / 1000, a.ms % 1000 ? 1 : 0)} s.`;
    case 'observar':
      return 'Observa el variador.';
  }
}

/** Instala las fallas del catálogo por id (modo diagnóstico). */
export function fallaDelCatalogo(catalogo: readonly FallaCatalogo[], id: string): FallaOculta | null {
  const f = catalogo.find((x) => x.id === id);
  return f ? { tipo: f.tipo, objetivo: f.objetivo } : null;
}
