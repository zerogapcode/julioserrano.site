/**
 * Render: Plano (layout.ts) → hast <svg class="iec iec-esquema" role="img"> con <title>, <desc>,
 * capas (cables, símbolos, puntos, textos, puntos de prueba) y, si se pide, un ESTADO estático
 * (contactos accionados, cargas encendidas, conductores con tensión) con las clases de iec.css.
 *
 * Contrato DOM (para el simulador y el multímetro):
 *  - cada tramo de conductor: data-node="<nodo>" (.is-live / .is-current / .has-fault);
 *  - cada contacto, fusible o interruptor: <g data-el="K1:13-14" data-a="<nodo sup.>" data-b="<nodo inf.>">
 *    (.is-actuated, .is-live-a, .is-live-b, .is-live, .is-current, .has-fault);
 *  - cada conductor numerado: <g class="iec-hilo" data-el="{3}" data-a data-b> con dos medios tramos data-node;
 *  - cada carga: <g data-load="K1" data-a data-b> (.is-on);
 *  - puntos de prueba: <circle class="iec-tp" data-tp="K1:14" data-node="<nodo>"> (invisibles por defecto).
 *  - potencia: polos data-el «K1:1-2», «Q1:3-4»; aparato data-el «Q1», «F2»; motor data-load «M1»;
 *    conductores data-node «pot:L1», «pot:L1:Q1», «pot:T1», «pot:U1», «pot:U2», «pot:estrella».
 */
import type { Element, ElementContent } from 'hast';
import { s } from 'hastscript';
import { aHtml, r } from '../iec/svg.ts';
import type { Capa, Plano } from './layout.ts';
import type { Netlist, NodeId, Programa } from './types.ts';

export interface EstadoEsquema {
  /** Pulsadores (o cualquier aparato) accionados: 'S2'. También ids de contacto: 'K4:15-18'. */
  pulsados?: readonly string[];
  /**
   * Bobinas o cargas energizadas: 'K1', 'H1'. Quedan accionados sus contactos instantáneos y los
   * temporizados de un temporizador a la desconexión (conmutan al energizar; el retardo es al soltar).
   * Los temporizados de un temporizador a la conexión solo si se indican en `pulsados` ('K4:15-18').
   */
  energizados?: readonly string[];
  /**
   * Térmicos disparados, relés de supervisión con falla de red, fusibles fundidos, interruptores
   * abiertos: 'F2', 'F4', 'F3', 'Q1'. Los relés de supervisión y los interruptores se dibujan
   * accionados (red sana, cerrado) mientras NO estén aquí.
   */
  disparados?: readonly string[];
  /** Puntos que se marcan con tensión además de los calculados: nodo, '{3}' o punto de prueba 'K1:14'. */
  vivos?: readonly string[];
}

export interface EstadoCalculado {
  vivos: Set<NodeId>;
  corriente: Set<NodeId>;
  accionados: Set<string>;
  conducen: Set<string>;
  encendidas: Set<string>;
  fallas: Set<string>;
  avisos: string[];
  /** Clases extra por data-el / data-load (circuito de potencia: polos y motor). */
  clases?: Map<string, string[]>;
}

/** Aparatos cuyos contactos se accionan al dispararse (térmico, señal 9x del guardamotor). */
const DISPARABLES = new Set(['rele-termico', 'guardamotor']);
/**
 * Aparatos accionados mientras NO estén en `disparados`: el interruptor (cerrado) y el relé de
 * supervisión de red, que es de seguridad positiva (su relé de salida está energizado con la red
 * sana: 11-14 cerrado, 11-12 abierto; con falla de red o sin alimentación cae).
 */
const ACCIONADOS_EN_SERVICIO = new Set(['interruptor', 'rele-supervision']);
const CON_BOBINA = new Set(['contactor', 'rele', 'temporizador-on', 'temporizador-off', 'rele-nivel']);

/** Calcula qué conduce y qué tiene tensión en un estado estático declarado por el redactor. */
export function calcularEstado(n: Netlist, e: EstadoEsquema, puntos: readonly { id: string; node: NodeId }[] = []): EstadoCalculado {
  const pulsados = new Set(e.pulsados ?? []);
  const energizados = new Set(e.energizados ?? []);
  const disparados = new Set(e.disparados ?? []);
  const explicitos = new Set([...pulsados, ...energizados, ...disparados].filter((x) => x.includes(':')));
  const avisos: string[] = [];
  const conocidos = new Set([...Object.keys(n.devices), ...n.conductors.map((c) => c.id)]);
  for (const x of [...pulsados, ...energizados, ...disparados]) if (!conocidos.has(x)) avisos.push(`Estado: «${x}» no está en el esquema`);

  const accionados = new Set<string>();
  const conducen = new Set<string>();
  const fallas = new Set<string>();
  for (const c of n.conductors) {
    if (c.kind === 'wire') {
      conducen.add(c.id);
      continue;
    }
    const dev = c.dev ?? c.id;
    if (c.kind === 'fuse') {
      if (disparados.has(dev)) fallas.add(c.id);
      else conducen.add(c.id);
      continue;
    }
    if (c.kind === 'breaker') {
      // Interruptor en serie en la vía: cerrado (accionado) salvo que esté abierto o disparado.
      // Un interruptor abierto no es una avería: sin has-fault.
      if (!disparados.has(dev)) {
        accionados.add(c.id);
        conducen.add(c.id);
      }
      continue;
    }
    const kind = n.devices[dev]?.kind;
    let act = explicitos.has(c.id) || pulsados.has(dev);
    // Instantáneos de cualquier bobina energizada; temporizados solo si son a la desconexión.
    if (!act && energizados.has(dev) && kind && CON_BOBINA.has(kind) && (!c.timed || c.timed === 'off')) act = true;
    if (!act && disparados.has(dev) && kind && DISPARABLES.has(kind)) {
      act = kind !== 'guardamotor' || c.id.split(':')[1]?.startsWith('9') === true;
    }
    if ((kind && ACCIONADOS_EN_SERVICIO.has(kind)) || (kind === 'guardamotor' && !c.id.split(':')[1]?.startsWith('9'))) act = !disparados.has(dev);
    if (act) accionados.add(c.id);
    if (c.nc ? !act : act) conducen.add(c.id);
  }

  // Tensión: unión desde L1 por los conductores que conducen.
  const ady = new Map<NodeId, NodeId[]>();
  const unir = (a: NodeId, b: NodeId) => {
    ady.set(a, [...(ady.get(a) ?? []), b]);
    ady.set(b, [...(ady.get(b) ?? []), a]);
  };
  for (const c of n.conductors) if (conducen.has(c.id)) unir(c.a, c.b);
  const alcanza = (desde: NodeId): Set<NodeId> => {
    const vistos = new Set<NodeId>([desde]);
    const pila = [desde];
    while (pila.length) {
      const x = pila.pop() as NodeId;
      for (const y of ady.get(x) ?? []) {
        if (!vistos.has(y)) {
          vistos.add(y);
          pila.push(y);
        }
      }
    }
    return vistos;
  };
  const vivos = alcanza(n.rails.live);
  const neutros = alcanza(n.rails.neutral);
  const encendidas = new Set<string>();
  for (const l of n.loads) {
    const tension = vivos.has(l.a) && neutros.has(l.b) && !vivos.has(l.b);
    const declarada = energizados.has(l.id) || energizados.has(l.dev);
    if (declarada || ((l.kind === 'lamp' || l.kind === 'horn') && tension)) encendidas.add(l.id);
    if (declarada && !tension) avisos.push(`Estado: -${l.dev} figura como energizado, pero con ese estado su vía no tiene tensión`);
    if (!declarada && tension && (l.kind === 'coil' || l.kind === 'timer-coil')) avisos.push(`Estado: la bobina -${l.dev} tiene tensión con ese estado; añádela a «energizados»`);
  }
  // Corriente: tramos vivos que están en un camino L1 → carga encendida → N (se podan los ramales muertos).
  const aristas: [NodeId, NodeId][] = n.conductors.filter((c) => conducen.has(c.id)).map((c) => [c.a, c.b]);
  for (const l of n.loads) if (encendidas.has(l.id)) aristas.push([l.a, l.b]);
  const grado = new Map<NodeId, number>();
  for (const [a, b] of aristas) {
    if (a === b) continue;
    grado.set(a, (grado.get(a) ?? 0) + 1);
    grado.set(b, (grado.get(b) ?? 0) + 1);
  }
  const fuera = new Set<NodeId>();
  let cambio = true;
  while (cambio) {
    cambio = false;
    for (const [x, g] of grado) {
      if (fuera.has(x) || x === n.rails.live || x === n.rails.neutral || g > 1) continue;
      fuera.add(x);
      cambio = true;
      for (const [a, b] of aristas) {
        if (a === x && !fuera.has(b)) grado.set(b, (grado.get(b) ?? 0) - 1);
        if (b === x && !fuera.has(a)) grado.set(a, (grado.get(a) ?? 0) - 1);
      }
    }
  }
  const hayCorriente = [...encendidas].length > 0;
  const corriente = new Set<NodeId>(hayCorriente ? [...vivos].filter((x) => !fuera.has(x) && grado.has(x)) : []);
  for (const v of e.vivos ?? []) {
    const nodo = n.nodes.find((x) => x.id === v)?.id ?? n.nodes.find((x) => `{${x.label}}` === v)?.id ?? puntos.find((p) => p.id === v)?.node;
    if (nodo) vivos.add(nodo);
    else avisos.push(`Estado: «${v}» no es un punto del esquema`);
  }
  return { vivos, corriente, accionados, conducen, encendidas, fallas, avisos };
}

function agregar(el: Element, ...cls: string[]): void {
  const cur = el.properties['className'] as unknown;
  const lista = Array.isArray(cur) ? cur.map(String) : typeof cur === 'string' ? cur.split(/\s+/) : [];
  for (const c of cls) if (!lista.includes(c)) lista.push(c);
  el.properties['className'] = lista;
}

function recorrer(el: Element, f: (e: Element) => void): void {
  f(el);
  for (const c of el.children) if (c.type === 'element') recorrer(c, f);
}

/** Aplica las clases de estado (iec.css) a un árbol hast ya clonado. */
export function aplicarEstado(raiz: Element, est: EstadoCalculado): void {
  recorrer(raiz, (el) => {
    const p = el.properties;
    const nodo = p['dataNode'];
    if (typeof nodo === 'string' && !p['dataTp']) {
      if (est.corriente.has(nodo)) agregar(el, 'is-current');
      else if (est.vivos.has(nodo)) agregar(el, 'is-live');
    }
    const id = p['dataEl'];
    const extra = est.clases?.get(String(id ?? p['dataLoad'] ?? ''));
    if (extra) agregar(el, ...extra);
    if (typeof id === 'string' && !el.properties['className']?.toString().includes('iec-hilo')) {
      const a = String(p['dataA'] ?? '');
      const b = String(p['dataB'] ?? '');
      if (est.accionados.has(id)) agregar(el, 'is-actuated');
      if (est.fallas.has(id)) agregar(el, 'has-fault');
      const va = est.vivos.has(a);
      const vb = est.vivos.has(b);
      if (va && vb && est.conducen.has(id)) agregar(el, est.corriente.has(a) && est.corriente.has(b) ? 'is-current' : 'is-live');
      else {
        if (va) agregar(el, 'is-live-a');
        if (vb) agregar(el, 'is-live-b');
      }
    }
    const carga = p['dataLoad'];
    if (typeof carga === 'string') {
      const a = String(p['dataA'] ?? '');
      if (est.encendidas.has(carga)) agregar(el, 'is-on', ...(est.corriente.has(a) ? ['is-current'] : []));
      else if (est.vivos.has(a)) agregar(el, 'is-live-a');
    }
  });
}

/** Estado del circuito de potencia según el estado del mando (modelo simple por plantilla). */
export function estadoPotencia(p: Programa, e: EstadoEsquema): EstadoCalculado {
  const clases = new Map<string, string[]>();
  const res: EstadoCalculado = {
    vivos: new Set(), corriente: new Set(), accionados: new Set(), conducen: new Set(), encendidas: new Set(), fallas: new Set(), avisos: [], clases,
  };
  const pot = p.potencia;
  if (!pot) return res;
  const m = pot.map;
  const en = new Set(e.energizados ?? []);
  const disp = new Set(e.disparados ?? []);
  const FA = ['L1', 'L2', 'L3'];
  const POLOS = ['1-2', '3-4', '5-6'];
  const q = m['interruptor'] ?? 'Q1';
  for (const f of FA) res.vivos.add(`pot:${f}`);
  const polos = (tag: string | undefined, ...cls: string[]) => {
    if (!tag) return;
    for (const b of POLOS) clases.set(`${tag}:${b}`, [...(clases.get(`${tag}:${b}`) ?? []), ...cls]);
  };
  if (disp.has(q)) {
    polos(q, 'is-live-a');
    return res;
  }
  for (const b of POLOS) res.accionados.add(`${q}:${b}`);
  for (const f of FA) res.vivos.add(`pot:${f}:${q}`);
  const cerrado = (rol: string): boolean => {
    const t = m[rol];
    const on = t !== undefined && en.has(t);
    if (t && on) for (const b of POLOS) res.accionados.add(`${t}:${b}`);
    return on;
  };
  const T = ['pot:T1', 'pot:T2', 'pot:T3'];
  const U = ['pot:U1', 'pot:V1', 'pot:W1'];
  const U2 = ['pot:U2', 'pot:V2', 'pot:W2'];
  const marcar = (nodos: readonly string[], corriente: boolean) => nodos.forEach((x) => (corriente ? res.corriente : res.vivos).add(x));
  const contactores = ['linea', 'adelante', 'atras', 'estrella', 'triangulo'].filter((r) => m[r] !== undefined);
  const estados = new Map(contactores.map((r) => [r, cerrado(r)]));
  let marcha = false;
  let salida = false;
  if (pot.plantilla === 'directo') {
    marcha = estados.get('linea') === true;
  } else if (pot.plantilla === 'inversion') {
    const a = estados.get('adelante') === true;
    const b = estados.get('atras') === true;
    marcha = a !== b;
    salida = a || b;
  } else {
    const l = estados.get('linea') === true;
    const y = estados.get('estrella') === true;
    const d = estados.get('triangulo') === true;
    salida = l;
    marcha = l && y !== d;
    if (marcha) marcar(d ? U2 : [...U2, 'pot:estrella'], true);
  }
  salida ||= marcha;
  polos(q, marcha ? 'is-current' : 'is-live');
  for (const r of contactores) {
    const t = m[r];
    if (estados.get(r)) polos(t, marcha ? 'is-current' : 'is-live');
    else polos(t, 'is-live-a');
  }
  if (salida) {
    marcar([...T, ...U], marcha);
    polos(m['termico'], marcha ? 'is-current' : 'is-live');
  }
  if (marcha) {
    marcar([...FA.map((f) => `pot:${f}`), ...FA.map((f) => `pot:${f}:${q}`)], true);
    const mot = m['motor'] ?? 'M1';
    res.encendidas.add(mot);
    clases.set(mot, ['is-current']);
  }
  return res;
}

/* ------------------------------------------------------------------------ svg */

export interface OpcionesSvg {
  /** Prefijo único de ids en la página (title/desc). */
  id: string;
  titulo: string;
  descripcion: string;
  clase?: string;
  estado?: EstadoCalculado;
}

const ORDEN_CAPAS: readonly Capa[] = ['cable', 'simbolo', 'punto', 'texto', 'tp'];

/** Plano → <svg> hast. */
export function svgDePlano(pl: Plano, op: OpcionesSvg): Element {
  const m = 8;
  const c = pl.caja;
  const x = Math.floor(c.minX - m);
  const y = Math.floor(c.minY - m);
  const w = Math.ceil(c.maxX + m) - x;
  const h = Math.ceil(c.maxY + m) - y;
  const capas = ORDEN_CAPAS.map((capa) => {
    const hijos: ElementContent[] = pl.piezas.filter((p) => p.capa === capa).map((p) => structuredClone(p.el));
    const props: Record<string, string | number | string[]> = { className: [`iec-capa-${capa}`] };
    if (capa === 'cable') Object.assign(props, { fill: 'none', stroke: 'currentColor', strokeWidth: 2 });
    if (capa === 'punto') Object.assign(props, { fill: 'currentColor' });
    if (capa === 'tp') Object.assign(props, { 'aria-hidden': 'true' });
    return s('g', props, hijos);
  });
  const svg = s(
    'svg',
    {
      className: ['iec', 'iec-esquema', ...(op.clase ? [op.clase] : [])],
      viewBox: `${x} ${y} ${w} ${h}`,
      width: w,
      height: h,
      role: 'img',
      'aria-labelledby': `${op.id}-titulo`,
      'aria-describedby': `${op.id}-desc`,
      fontFamily: 'JetBrains Mono, monospace',
      dataEsquema: op.id,
      style: `--esq-ancho:${r(w)}px`,
    },
    [s('title', { id: `${op.id}-titulo` }, op.titulo), s('desc', { id: `${op.id}-desc` }, op.descripcion), ...capas],
  );
  if (op.estado) aplicarEstado(svg, op.estado);
  return svg;
}

export function svgTexto(pl: Plano, op: OpcionesSvg): string {
  return aHtml(svgDePlano(pl, op));
}
