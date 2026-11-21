/**
 * Escenarios de SIM-06: acciones en español + comprobaciones («espera») por paso. Los usan las pruebas
 * (todos los escenarios del frontmatter deben pasar) y el modo guiado del simulador.
 *
 * Acciones (sin distinguir mayúsculas ni tildes; el guion de la designación es opcional):
 *   «selector S5 on|off»            · «abrir Q1» · «cerrar Q1» · «rearmar F2»
 *   «corte» · «retorno» · «retorno inestable» · «perder L3» · «restaurar L3»
 *   «tension normal|baja|muy-baja|alta»
 *   «agua continua|intermitente|cortada» · «consumo nulo|bajo|medio|alto» · «diferencial amplio|estrecho»
 *   «retardo F4 10s» · «puentear K5|F4» · «quitar puente K5|F4»
 *   «instalacion tanque|hidroneumatico» (reinicia) · «nivel cisterna 30» · «nivel tanque 85» · «presion 30»
 *   «esperar 5s», «esperar 5,5 s», «esperar 500 ms», «esperar 2 min» · «falla <id>» · «reparar» · «observar»
 *
 * Claves de «espera» (ver `Foto` en modelo.ts): K1, K5, B2, S5, H1…H4, motor, F2, F3, F4, Q1, red, tension,
 * cisterna, tanque, presion, aguaCalle, seco, dano, rebose, vacio, arranques, arranquesMinuto, iBomba,
 * iTablero, pico. Las numéricas admiten comparación en la clave: «cisterna<: 25», «pico>=: 12».
 */
import type { FaultKind, Netlist } from '../../ladder/types.ts';
import type { Instalacion } from './circuitos.ts';
import { NOMBRE_INSTALACION } from './circuitos.ts';
import type { AguaCalle, Consumo, Diferencial, Fase, Foto, Partida, Recipiente, Tension } from './modelo.ts';
import { NOMBRE_AGUA, NOMBRE_TENSION, SimBomba, coma } from './modelo.ts';

export type Valor = boolean | string | number;

export type Accion =
  | { tipo: 'selector'; on: boolean }
  | { tipo: 'q1'; on: boolean }
  | { tipo: 'rearmar' }
  | { tipo: 'corte' }
  | { tipo: 'retorno'; inestable: boolean }
  | { tipo: 'fase'; fase: Fase; perdida: boolean }
  | { tipo: 'tension'; valor: Tension }
  | { tipo: 'agua'; valor: AguaCalle }
  | { tipo: 'consumo'; valor: Consumo }
  | { tipo: 'diferencial'; valor: Diferencial }
  | { tipo: 'retardo'; ms: number }
  | { tipo: 'puente'; dev: 'K5' | 'F4'; on: boolean }
  | { tipo: 'instalacion'; valor: Instalacion }
  | { tipo: 'nivel'; recipiente: Recipiente; valor: number }
  | { tipo: 'esperar'; ms: number }
  | { tipo: 'falla'; id: string }
  | { tipo: 'reparar' }
  | { tipo: 'observar' };

export interface FallaCatalogo {
  id: string;
  objetivo: string;
  tipo: FaultKind;
}

export interface PasoEscenario {
  accion: string;
  espera?: Readonly<Record<string, Valor>> | undefined;
  texto?: string | undefined;
}

/** Acciones que hace el propio simulador en el modo guiado (el usuario no tiene que hacer nada). */
export const AUTOMATICAS = new Set<Accion['tipo']>(['instalacion', 'nivel', 'falla', 'reparar', 'observar', 'esperar']);

const sinTildes = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

const num = (s: string) => Number(s.replace(',', '.'));

/** «5s», «5,5 s», «500 ms», «2 min» → ms (null si no es un tiempo válido). */
export function parsearTiempo(s: string): number | null {
  const m = /^(\d+(?:[.,]\d+)?)\s*(ms|s|seg|min)$/.exec(sinTildes(s));
  if (!m || !m[1]) return null;
  const v = num(m[1]);
  const ms = m[2] === 'ms' ? v : m[2] === 'min' ? v * 60000 : v * 1000;
  return Number.isFinite(ms) ? Math.round(ms) : null;
}

/** Interpreta una acción. Devuelve { error } si no se entiende. */
export function parsearAccion(texto: string): Accion | { error: string } {
  const a = sinTildes(texto).replace(/(^|\s)-(?=[a-z]\d)/g, '$1');
  let m: RegExpExecArray | null;
  if ((m = /^selector s5 (on|off|automatico|a|0)$/.exec(a))) return { tipo: 'selector', on: m[1] !== 'off' && m[1] !== '0' };
  if ((m = /^(abrir|cerrar) q1$/.exec(a))) return { tipo: 'q1', on: m[1] === 'cerrar' };
  if (/^rearmar f2$/.test(a)) return { tipo: 'rearmar' };
  if (/^(corte|corte de red|corte de energia|apagon)$/.test(a)) return { tipo: 'corte' };
  if ((m = /^retorno( inestable)?$/.exec(a))) return { tipo: 'retorno', inestable: !!m[1] };
  if ((m = /^(perder|restaurar) (l[123])$/.exec(a))) return { tipo: 'fase', fase: (m[2] ?? 'l1').toUpperCase() as Fase, perdida: m[1] === 'perder' };
  if ((m = /^tension (normal|baja|muy-baja|muy baja|alta)$/.exec(a))) return { tipo: 'tension', valor: (m[1] ?? 'normal').replace(' ', '-') as Tension };
  if ((m = /^agua (continua|intermitente|cortada)$/.exec(a))) return { tipo: 'agua', valor: m[1] as AguaCalle };
  if ((m = /^consumo (nulo|bajo|medio|alto)$/.exec(a))) return { tipo: 'consumo', valor: m[1] as Consumo };
  if ((m = /^diferencial (amplio|estrecho)$/.exec(a))) return { tipo: 'diferencial', valor: m[1] as Diferencial };
  if ((m = /^retardo f4 (.+)$/.exec(a))) {
    const ms = parsearTiempo(m[1] ?? '');
    return ms === null || ms < 100 ? { error: `retardo no válido: «${m[1]}»` } : { tipo: 'retardo', ms };
  }
  if ((m = /^puentear (k5|f4)$/.exec(a))) return { tipo: 'puente', dev: (m[1] ?? 'k5').toUpperCase() as 'K5' | 'F4', on: true };
  if ((m = /^quitar (?:el )?puente (?:de |en )?(k5|f4)$/.exec(a))) return { tipo: 'puente', dev: (m[1] ?? 'k5').toUpperCase() as 'K5' | 'F4', on: false };
  if ((m = /^instalacion (tanque|hidroneumatico)$/.exec(a))) return { tipo: 'instalacion', valor: m[1] as Instalacion };
  if ((m = /^nivel (cisterna|tanque) (\d+(?:[.,]\d+)?)\s*%?$/.exec(a))) return { tipo: 'nivel', recipiente: m[1] as Recipiente, valor: num(m[2] ?? '0') };
  if ((m = /^presion (\d+(?:[.,]\d+)?)\s*(?:psi)?$/.exec(a))) return { tipo: 'nivel', recipiente: 'presion', valor: num(m[1] ?? '0') };
  if ((m = /^esperar (.+)$/.exec(a))) {
    const ms = parsearTiempo(m[1] ?? '');
    return ms === null ? { error: `tiempo no válido: «${m[1]}»` } : { tipo: 'esperar', ms };
  }
  if ((m = /^falla (\S+)$/.exec(a))) return { tipo: 'falla', id: (m[1] ?? '').toUpperCase() };
  if (/^(reparar|sin fallas)$/.test(a)) return { tipo: 'reparar' };
  if (/^observar$/.test(a)) return { tipo: 'observar' };
  return { error: `acción desconocida: «${texto}»` };
}

/** Aplica una acción. Devuelve un mensaje si no se pudo. */
export function aplicarAccion(sim: SimBomba, a: Accion, catalogo: readonly FallaCatalogo[] = []): string | undefined {
  switch (a.tipo) {
    case 'selector':
      sim.selector(a.on);
      return;
    case 'q1':
      sim.interruptor(a.on);
      return;
    case 'rearmar':
      return sim.rearmarF2();
    case 'corte':
      sim.corte();
      return;
    case 'retorno':
      sim.retorno(a.inestable);
      return;
    case 'fase':
      sim.fase(a.fase, a.perdida);
      return;
    case 'tension':
      sim.tension(a.valor);
      return;
    case 'agua':
      sim.agua(a.valor);
      return;
    case 'consumo':
      sim.consumo(a.valor);
      return;
    case 'diferencial':
      sim.diferencial(a.valor);
      return;
    case 'retardo':
      sim.retardoF4(a.ms);
      return;
    case 'puente':
      sim.puente(a.dev, a.on);
      return;
    case 'instalacion':
      sim.instalacion(a.valor);
      return;
    case 'nivel':
      sim.nivel(a.recipiente, a.valor);
      return;
    case 'esperar':
      sim.avanzar(a.ms);
      return;
    case 'falla': {
      const f = catalogo.find((x) => x.id.toUpperCase() === a.id);
      if (!f) return `la falla «${a.id}» no está en el catálogo`;
      sim.falla(f.objetivo, f.tipo);
      return;
    }
    case 'reparar':
      sim.reparar();
      return;
    case 'observar':
      return;
  }
}

/** Instrucción para el modo guiado. */
export function textoAccion(a: Accion): string {
  switch (a.tipo) {
    case 'selector':
      return a.on ? 'Gira -S5 a Automático.' : 'Gira -S5 a 0.';
    case 'q1':
      return a.on ? 'Cierra -Q1.' : 'Abre -Q1.';
    case 'rearmar':
      return 'Rearma -F2.';
    case 'corte':
      return 'Provoca un corte de red.';
    case 'retorno':
      return a.inestable ? 'Marca «Retorno inestable» y haz que vuelva la red.' : 'Haz que vuelva la red (sin «Retorno inestable»).';
    case 'fase':
      return a.perdida ? `Provoca la pérdida de ${a.fase}.` : `Restablece ${a.fase}.`;
    case 'tension':
      return `Pon la tensión de la red en «${NOMBRE_TENSION[a.valor]}».`;
    case 'agua':
      return `Elige «Agua de la calle: ${NOMBRE_AGUA[a.valor]}».`;
    case 'consumo':
      return `Pon el consumo del edificio en «${a.valor}».`;
    case 'diferencial':
      return `Pon el diferencial de -B2 en «${a.valor}».`;
    case 'retardo':
      return `Ajusta el retardo de reconexión de -F4 a ${coma(a.ms / 1000, a.ms % 1000 ? 1 : 0)} s.`;
    case 'puente':
      return a.on ? `Activa el puente en -${a.dev}.` : `Quita el puente de -${a.dev}.`;
    case 'instalacion':
      return `El simulador pasa a «${NOMBRE_INSTALACION[a.valor]}».`;
    case 'nivel':
      return a.recipiente === 'presion' ? `El simulador pone el hidroneumático a ${coma(a.valor, 0)} psi.` : `El simulador pone ${a.recipiente === 'cisterna' ? 'la cisterna' : 'el tanque'} al ${coma(a.valor, 0)} %.`;
    case 'esperar':
      return `Espera ${coma(a.ms / 1000, a.ms % 1000 ? 1 : 0)} s (puedes usar la velocidad rápida).`;
    case 'falla':
      return 'El simulador introduce una avería.';
    case 'reparar':
      return 'El simulador repara la avería.';
    case 'observar':
      return 'Observa el circuito.';
  }
}

/** Dos acciones son la misma (para reconocer lo que hizo el usuario en el modo guiado). */
export function mismaAccion(a: Accion, b: Accion): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/* ------------------------------------------------------------------ comprobaciones */

export const CLAVES: readonly (keyof Foto)[] = [
  'S5', 'K1', 'K5', 'K5alimentado', 'B2', 'H1', 'H2', 'H3', 'H4', 'motor', 'F2', 'F3', 'F4', 'Q1', 'red', 'tension',
  'cisterna', 'tanque', 'presion', 'aguaCalle', 'seco', 'segundosSeco', 'dano', 'rebose', 'vacio', 'arranques', 'arranquesMinuto',
  'iBomba', 'iTablero', 'pico', 'instalacion',
];

const fmt = (v: unknown) => (typeof v === 'number' ? coma(v, Number.isInteger(v) ? 0 : 1) : String(v));

/** Comprueba la foto contra «espera». Devuelve los mensajes de lo que no se cumple. */
export function comprobar(f: Foto, espera: Readonly<Record<string, Valor>> = {}): string[] {
  const errores: string[] = [];
  for (const [claveCruda, esperado] of Object.entries(espera)) {
    const m = /^(.+?)\s*(<=|>=|<|>)$/.exec(claveCruda.trim());
    const clave = ((m ? m[1] : claveCruda) ?? '').trim() as keyof Foto;
    if (!CLAVES.includes(clave)) {
      errores.push(`clave desconocida «${claveCruda}»`);
      continue;
    }
    const real = f[clave];
    if (m) {
      const op = m[2];
      const x = Number(real);
      const y = typeof esperado === 'number' ? esperado : num(String(esperado));
      const ok = op === '<' ? x < y : op === '>' ? x > y : op === '<=' ? x <= y : x >= y;
      if (!ok) errores.push(`«${clave}» debía ser ${op} ${fmt(y)} y es ${fmt(x)}`);
      continue;
    }
    let ok: boolean;
    if (typeof real === 'number') {
      const y = typeof esperado === 'number' ? esperado : num(String(esperado));
      ok = Math.abs(real - y) <= (Number.isInteger(y) && Number.isInteger(real) ? 0 : 0.05);
    } else if (typeof real === 'boolean') ok = real === (esperado === true || esperado === 'true' || esperado === 'si' || esperado === 'sí');
    else ok = sinTildes(String(real)) === sinTildes(String(esperado));
    if (!ok) errores.push(`«${clave}»: se esperaba ${fmt(esperado)} y es ${fmt(real)}`);
  }
  return errores;
}

/* ------------------------------------------------------------------ ejecución */

export interface ResultadoPaso {
  n: number;
  accion: string;
  ok: boolean;
  errores: string[];
}

export interface ResultadoEscenario {
  ok: boolean;
  pasos: ResultadoPaso[];
  sim: SimBomba;
}

/** Ejecuta un escenario completo desde el reposo (o desde `partida`). */
export function ejecutarEscenario(
  netlists: Readonly<Record<Instalacion, Netlist>>,
  pasos: readonly PasoEscenario[],
  catalogo: readonly FallaCatalogo[] = [],
  partida: Partial<Partida> = {},
): ResultadoEscenario {
  const sim = new SimBomba(netlists, partida);
  const res: ResultadoPaso[] = [];
  pasos.forEach((p, i) => {
    const a = parsearAccion(p.accion);
    const errores: string[] = [];
    if ('error' in a) errores.push(a.error);
    else {
      const e = aplicarAccion(sim, a, catalogo);
      if (e) errores.push(e);
      errores.push(...comprobar(sim.foto(), p.espera ?? {}));
    }
    res.push({ n: i + 1, accion: p.accion, ok: errores.length === 0, errores });
  });
  return { ok: res.every((r) => r.ok), pasos: res, sim };
}
