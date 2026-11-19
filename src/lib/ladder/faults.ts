/**
 * Fallas como superposición: nunca mutan la netlist. Un objeto `Faults` asocia un objetivo
 * con un tipo de falla. Objetivos admitidos:
 *  - contacto  'K1:13-14'  → contacto-abierto | contacto-soldado | error-de-cableado (NA↔NC) |
 *                             cable-abierto (borne flojo) | pulsador-trabado (queda en reposo; solo
 *                             en contactos de pulsadores, setas, selectores y sensores);
 *  - borne     'F2:96'     → cable-abierto: abre el elemento que tiene ese borne; en una carga
 *                             ('K1:A2') el borne queda unido a la bobina pero separado del conductor;
 *  - carga     'K1' / 'H1' → bobina-abierta | lampara-fundida;
 *  - contactor 'K1'        → contacto-soldado / contacto-abierto: contactos PRINCIPALES de potencia
 *                             (solo contactores del circuito de potencia; los auxiliares siguen a la
 *                             bobina: modelo didáctico); error-de-cableado: solo el de triángulo;
 *  - polo      'K1:1-2'    → contacto-abierto: ese polo no cierra (1-2 = L1, 3-4 = L2, 5-6 = L3);
 *                             contacto-soldado: el polo soldado retiene el portacontactos y los
 *                             tres polos quedan cerrados (por eso existen los contactos espejo);
 *  - pulsador  'S2'        → pulsador-trabado: queda pulsado;
 *  - térmico   'F2'        → termico-disparado (mientras la falla esté activa);
 *  - fusible   'F3'        → fusible-fundido;  conductor '{3}' → cable-abierto;
 *  - fase      'L1'…'L3'   → perdida-de-fase.
 */
import type { DeviceKind, FaultKind, Faults, Inputs, Netlist } from './types.ts';
import { resolverRoles } from './power/comun.ts';
import type { Fase, Rol } from './power/comun.ts';

export const TIPOS_FALLA: readonly FaultKind[] = [
  'contacto-abierto', 'contacto-soldado', 'bobina-abierta', 'cable-abierto', 'fusible-fundido',
  'lampara-fundida', 'termico-disparado', 'pulsador-trabado', 'perdida-de-fase', 'error-de-cableado',
];

export const NOMBRE_FALLA: Readonly<Record<FaultKind, string>> = {
  'contacto-abierto': 'contacto que no cierra',
  'contacto-soldado': 'contacto soldado',
  'bobina-abierta': 'bobina abierta',
  'cable-abierto': 'cable suelto o cortado',
  'fusible-fundido': 'fusible fundido',
  'lampara-fundida': 'lámpara fundida',
  'termico-disparado': 'relé térmico disparado',
  'pulsador-trabado': 'pulsador trabado',
  'perdida-de-fase': 'pérdida de fase',
  'error-de-cableado': 'error de cableado',
};

export const SIN_FALLAS: Faults = Object.freeze({});

/** Devuelve un Faults nuevo con la falla añadida (o reemplazada). */
export function conFalla(f: Faults, objetivo: string, tipo: FaultKind): Faults {
  return Object.freeze({ ...f, [objetivo]: tipo });
}

/** Devuelve un Faults nuevo sin la falla de ese objetivo. */
export function sinFalla(f: Faults, objetivo: string): Faults {
  const r: Record<string, FaultKind> = { ...f };
  delete r[objetivo];
  return Object.freeze(r);
}

export function combinarFallas(...fs: Faults[]): Faults {
  return Object.freeze(Object.assign({}, ...fs) as Record<string, FaultKind>);
}

export function fallaEn(f: Faults, objetivo: string | undefined): FaultKind | undefined {
  return objetivo === undefined ? undefined : f[objetivo];
}

/* ------------------------------------------------------------------ bornes */

/** Bornes [superior, inferior] de un elemento: del elId 'K1:13-14' o por convención. */
export function bornesConductor(c: { id: string; kind: string }): readonly [string, string] | null {
  const m = /^[^:]+:([^-]+)-(.+)$/.exec(c.id);
  if (m && m[1] && m[2]) return [m[1], m[2]];
  if (c.kind === 'fuse' || c.kind === 'breaker') return ['1', '2'];
  return null;
}

export function bornesCarga(kind: 'coil' | 'timer-coil' | 'lamp' | 'horn'): readonly [string, string] {
  return kind === 'lamp' || kind === 'horn' ? ['X1', 'X2'] : ['A1', 'A2'];
}

/** ¿Hay un «cable-abierto» en algún borne `DEV:T` de este elemento? */
function borneSuelto(f: Faults, dev: string | undefined, bornes: readonly [string, string] | null): boolean {
  if (!dev || !bornes) return false;
  return f[`${dev}:${bornes[0]}`] === 'cable-abierto' || f[`${dev}:${bornes[1]}`] === 'cable-abierto';
}

/* ------------------------------------------------------------------ consultas del motor */

/**
 * Efecto de las fallas sobre un conductor: `true` = conduce siempre, `false` = nunca,
 * `'invertir'` = NA↔NC, `'reposo'` = contacto en reposo pase lo que pase, `null` = normal.
 */
export function efectoConductor(
  f: Faults,
  c: { id: string; kind: string; dev?: string },
): boolean | 'invertir' | 'reposo' | null {
  const k = f[c.id];
  if (borneSuelto(f, c.dev ?? (c.kind === 'fuse' || c.kind === 'breaker' ? c.id : undefined), bornesConductor(c))) return false;
  switch (c.kind) {
    case 'wire':
      return k === 'cable-abierto' ? false : null;
    case 'fuse':
      return k === 'fusible-fundido' || k === 'cable-abierto' || (c.dev !== undefined && f[c.dev] === 'fusible-fundido') ? false : null;
    case 'breaker':
      return k === 'cable-abierto' ? false : null;
    default:
      if (k === 'contacto-abierto' || k === 'cable-abierto') return false;
      if (k === 'contacto-soldado') return true;
      if (k === 'error-de-cableado') return 'invertir';
      if (k === 'pulsador-trabado') return 'reposo';
      return null;
  }
}

/** Bornes sueltos de una carga: [primer borne (A1/X1), segundo borne (A2/X2)]. */
export function bornesSueltosCarga(
  f: Faults,
  l: { id: string; dev: string; kind: 'coil' | 'timer-coil' | 'lamp' | 'horn' },
): readonly [boolean, boolean] {
  const b = bornesCarga(l.kind);
  const suelto = (t: string) => f[`${l.dev}:${t}`] === 'cable-abierto' || f[`${l.id}:${t}`] === 'cable-abierto';
  return [suelto(b[0]), suelto(b[1])];
}

/** ¿La carga está abierta (bobina cortada, lámpara fundida, borne suelto)? */
export function cargaAbierta(
  f: Faults,
  l: { id: string; dev: string; kind: 'coil' | 'timer-coil' | 'lamp' | 'horn' },
): boolean {
  const k = f[l.id] ?? f[l.dev];
  if (k === 'bobina-abierta' || k === 'lampara-fundida' || k === 'cable-abierto') return true;
  return borneSuelto(f, l.dev, bornesCarga(l.kind));
}

/** Pulsador trabado en posición pulsada (falla sobre el dispositivo). */
export function pulsadorTrabado(f: Faults, dev: string): boolean {
  return f[dev] === 'pulsador-trabado';
}

export function termicoForzado(f: Faults, dev: string): boolean {
  return f[dev] === 'termico-disparado';
}

/** Polos principales de un contactor: 1-2 → L1, 3-4 → L2, 5-6 → L3. */
export const POLOS_PRINCIPALES: Readonly<Record<Fase, string>> = Object.freeze({ L1: '1-2', L2: '3-4', L3: '5-6' });
const RE_POLO = /^([135])(?:\/L[123])?-([246])(?:\/T[123])?$/;
const FALLAS_POLO = new Set<FaultKind>(['contacto-soldado', 'contacto-abierto']);

/** 'K1:3-4' (o 'K1:3/L2-4/T2') → { dev: 'K1', fase: 'L2' }; null si no es un polo principal. */
export function poloDeObjetivo(objetivo: string): { dev: string; fase: Fase } | null {
  const i = objetivo.indexOf(':');
  if (i <= 0) return null;
  const m = RE_POLO.exec(objetivo.slice(i + 1));
  if (!m || Number(m[2]) !== Number(m[1]) + 1) return null;
  const fase = (['L1', 'L2', 'L3'] as const)[(Number(m[1]) - 1) / 2];
  return fase ? { dev: objetivo.slice(0, i), fase } : null;
}

/** Falla de un polo principal: la del polo ('K1:1-2') o, si no la hay, la del contactor entero ('K1'). */
export function fallaPolo(f: Faults, dev: string, fase: Fase): FaultKind | undefined {
  for (const [obj, tipo] of Object.entries(f)) {
    if (!FALLAS_POLO.has(tipo)) continue;
    const p = poloDeObjetivo(obj);
    if (p && p.dev === dev && p.fase === fase) return tipo;
  }
  const k = f[dev];
  return k !== undefined && FALLAS_POLO.has(k) ? k : undefined;
}

/**
 * ¿Hay algún polo principal soldado (o el contactor entero)? Un polo soldado retiene el
 * portacontactos: los tres polos quedan cerrados aunque la bobina caiga (contactos espejo,
 * IEC 60947-4-1, anexo F).
 */
export function contactorRetenido(f: Faults, dev: string): boolean {
  if (f[dev] === 'contacto-soldado') return true;
  return Object.entries(f).some(([obj, tipo]) => tipo === 'contacto-soldado' && poloDeObjetivo(obj)?.dev === dev);
}

/**
 * Falla de los contactos principales del contactor entero: la de 'K1' (soldado, abierto o error
 * de cableado) o 'contacto-soldado' si algún polo está soldado (retiene el portacontactos).
 * Un polo abierto ('K1:1-2') no es una falla del contactor entero: ver `fallaPolo`.
 */
export function fallaPrincipal(f: Faults, dev: string): FaultKind | undefined {
  const k = f[dev];
  if (k === 'contacto-soldado' || k === 'contacto-abierto' || k === 'error-de-cableado') return k;
  return contactorRetenido(f, dev) ? 'contacto-soldado' : undefined;
}

/** Fases perdidas: entrada del usuario + fallas «perdida-de-fase». */
export function fasesPerdidas(inputs: Inputs, f: Faults): ReadonlySet<Fase> {
  const r = new Set<Fase>(inputs.lostPhases);
  for (const p of ['L1', 'L2', 'L3'] as const) if (f[p] === 'perdida-de-fase') r.add(p);
  return r;
}

/* ------------------------------------------------------------------ validación y catálogo */

export interface ObjetivoFalla {
  objetivo: string;
  etiqueta: string;
  tipos: readonly FaultKind[];
}

const MANUALES = new Set<DeviceKind>(['pulsador', 'pulsador-emergencia', 'selector', 'final-de-carrera', 'presostato', 'flotador', 'sensor']);
const CONTACTORES_POTENCIA: readonly Rol[] = ['linea', 'adelante', 'atras', 'estrella', 'triangulo'];

/** Pulsador, seta, selector o sensor (declarado, o sin declarar con designación -S). */
function esManual(n: Netlist, dev: string): boolean {
  const k = n.devices[dev]?.kind;
  return k ? MANUALES.has(k) : /^S/i.test(dev);
}

/** Contactores del circuito de potencia: designación → rol. */
function contactoresPotencia(n: Netlist): Map<string, Rol> {
  const roles = resolverRoles(n.power, n.devices);
  const r = new Map<string, Rol>();
  for (const rol of CONTACTORES_POTENCIA) {
    const tag = roles[rol];
    if (tag && !r.has(tag)) r.set(tag, rol);
  }
  return r;
}

/** Lista los objetivos de falla posibles de una netlist con los tipos que admiten (solo fallas con efecto). */
export function objetivosDeFalla(n: Netlist): ObjetivoFalla[] {
  const r: ObjetivoFalla[] = [];
  const vistos = new Set<string>();
  const add = (o: ObjetivoFalla) => {
    if (vistos.has(o.objetivo)) return;
    vistos.add(o.objetivo);
    r.push(o);
  };
  const roles = resolverRoles(n.power, n.devices);
  const potencia = contactoresPotencia(n);
  const principales = (dev: string): FaultKind[] => {
    const rol = potencia.get(dev);
    if (!rol) return [];
    return rol === 'triangulo' ? ['contacto-soldado', 'contacto-abierto', 'error-de-cableado'] : ['contacto-soldado', 'contacto-abierto'];
  };
  for (const c of n.conductors) {
    const b = bornesConductor(c);
    if (c.kind === 'contact') {
      const dev = c.dev ?? c.id.split(':')[0] ?? c.id;
      add({
        objetivo: c.id,
        etiqueta: `-${dev} (${b ? `${b[0]}-${b[1]}` : c.id})`,
        tipos: ['contacto-abierto', 'contacto-soldado', 'cable-abierto', 'error-de-cableado', ...(esManual(n, dev) ? (['pulsador-trabado'] as const) : [])],
      });
    } else if (c.kind === 'fuse') {
      add({ objetivo: c.id, etiqueta: `-${c.id}`, tipos: ['fusible-fundido'] });
    } else if (c.kind === 'wire') {
      add({ objetivo: c.id, etiqueta: `conductor ${c.id}`, tipos: ['cable-abierto'] });
    }
  }
  for (const l of n.loads) {
    const luz = l.kind === 'lamp' || l.kind === 'horn';
    add({
      objetivo: l.id,
      etiqueta: luz ? `-${l.dev}` : `bobina de -${l.dev}`,
      tipos: luz ? ['lampara-fundida'] : ['bobina-abierta', ...principales(l.dev)],
    });
  }
  for (const [tag, d] of Object.entries(n.devices)) {
    if (d.kind === 'pulsador' || d.kind === 'pulsador-emergencia' || d.kind === 'selector') add({ objetivo: tag, etiqueta: `-${tag}`, tipos: ['pulsador-trabado'] });
    if (d.kind === 'rele-termico' || d.kind === 'guardamotor') add({ objetivo: tag, etiqueta: `-${tag}`, tipos: ['termico-disparado'] });
    if (d.kind === 'fusible') add({ objetivo: tag, etiqueta: `-${tag}`, tipos: ['fusible-fundido'] });
  }
  if (roles.termico) add({ objetivo: roles.termico, etiqueta: `-${roles.termico}`, tipos: ['termico-disparado'] });
  if (roles.proteccion) add({ objetivo: roles.proteccion, etiqueta: `-${roles.proteccion}`, tipos: ['fusible-fundido'] });
  for (const tag of potencia.keys()) {
    add({ objetivo: tag, etiqueta: `contactos principales de -${tag}`, tipos: principales(tag) });
    for (const f of ['L1', 'L2', 'L3'] as const) {
      const polo = POLOS_PRINCIPALES[f];
      add({ objetivo: `${tag}:${polo}`, etiqueta: `-${tag} (polo principal ${polo})`, tipos: ['contacto-abierto', 'contacto-soldado'] });
    }
  }
  for (const p of ['L1', 'L2', 'L3']) add({ objetivo: p, etiqueta: `fase ${p}`, tipos: ['perdida-de-fase'] });
  return r;
}

const PISTA: Readonly<Record<FaultKind, string>> = {
  'contacto-abierto': 'En una designación solo se aplica a los contactores del circuito de potencia; para un contacto auxiliar usa su id (p. ej. «K1:13-14»).',
  'contacto-soldado': 'En una designación solo se aplica a los contactores del circuito de potencia; para un contacto auxiliar usa su id (p. ej. «K1:13-14»).',
  'error-de-cableado': 'En una designación solo se aplica al contactor de triángulo; para un contacto usa su id (p. ej. «S1:11-12»).',
  'pulsador-trabado': 'Solo se aplica a pulsadores, setas, selectores y sensores, o a sus contactos.',
  'bobina-abierta': 'Solo se aplica a bobinas.',
  'lampara-fundida': 'Solo se aplica a lámparas y bocinas.',
  'termico-disparado': 'Solo se aplica a relés térmicos y guardamotores.',
  'fusible-fundido': 'Solo se aplica a fusibles.',
  'perdida-de-fase': 'Solo se aplica a L1, L2 o L3.',
  'cable-abierto': 'Se aplica a conductores numerados, contactos y bornes (p. ej. «F2:96» o «K1:A2»).',
};

/** Valida una falla contra la netlist. Devuelve un mensaje en español o `null` si es válida. */
export function validarFalla(n: Netlist, objetivo: string, tipo: FaultKind): string | null {
  if (!TIPOS_FALLA.includes(tipo)) return `Tipo de falla desconocido: «${tipo}».`;
  const m = /^([^:]+):([^-]+)$/.exec(objetivo);
  if (m && m[1] && m[2]) {
    const dev = m[1];
    const t = m[2];
    const hay =
      n.conductors.some((c) => (c.dev ?? c.id) === dev && (bornesConductor(c)?.includes(t) ?? false)) ||
      n.loads.some((l) => l.dev === dev && bornesCarga(l.kind).includes(t));
    if (!hay) return `No existe el borne ${t} de -${dev} en el esquema.`;
    return tipo === 'cable-abierto' ? null : `La falla «${tipo}» no se aplica a un borne (-${dev}, borne ${t}): usa «cable-abierto».`;
  }
  const o = objetivosDeFalla(n).find((x) => x.objetivo === objetivo);
  if (!o) {
    const polo = poloDeObjetivo(objetivo);
    if (polo) return `El objetivo «${objetivo}» no existe: -${polo.dev} no es un contactor del circuito de potencia.`;
    return `El objetivo «${objetivo}» no existe en el esquema.`;
  }
  if (!o.tipos.includes(tipo)) {
    const pista = tipo === 'contacto-abierto' || tipo === 'contacto-soldado' || tipo === 'error-de-cableado' ? (objetivo.includes(':') ? '' : PISTA[tipo]) : PISTA[tipo];
    return `La falla «${tipo}» no se aplica a ${o.etiqueta}.${pista ? ` ${pista}` : ''}`;
  }
  return null;
}

/** Descripción en español: «-K1 (13-14): contacto soldado». */
export function describirFalla(objetivo: string, tipo: FaultKind): string {
  const m = /^([^:]+):(.+)$/.exec(objetivo);
  const quien = /^L[123]$/.test(objetivo)
    ? `fase ${objetivo}`
    : objetivo.startsWith('{')
      ? `conductor ${objetivo}`
      : m && m[1] && m[2]
        ? `-${m[1]} (${m[2]})`
        : `-${objetivo}`;
  return `${quien}: ${NOMBRE_FALLA[tipo]}`;
}

/* ------------------------------------------------------------------ azar con semilla */

/** Generador pseudoaleatorio determinista (mulberry32) para el modo diagnóstico (`?semilla=`). */
export function prng(semilla: number | string): () => number {
  let h = typeof semilla === 'number' ? semilla >>> 0 : 2166136261;
  if (typeof semilla === 'string') {
    for (let i = 0; i < semilla.length; i++) h = Math.imul(h ^ semilla.charCodeAt(i), 16777619) >>> 0;
  }
  let a = h || 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Elige una falla del catálogo de forma reproducible (filtrando por nivel si se indica). */
export function elegirFalla<T extends { nivel?: string }>(catalogo: readonly T[], semilla: number | string, nivel?: string): T | null {
  const lista = nivel ? catalogo.filter((x) => x.nivel === nivel) : [...catalogo];
  if (lista.length === 0) return null;
  const i = Math.floor(prng(semilla)() * lista.length);
  return lista[Math.min(i, lista.length - 1)] ?? null;
}
