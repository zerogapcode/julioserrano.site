/**
 * Modelo de SIM-06 «Control de bomba por nivel» (puro, determinista, ejecutable en Node y en el navegador).
 *
 * Compone dos capas:
 *  1. el MANDO, que simula el motor genérico de src/lib/ladder (engine.ts) sobre la netlist del esquema
 *     (circuitos.ts): -F3, -F4, -F2, -S5, -K5, -B2, -K1, lámparas y la potencia «directo»;
 *  2. el PROCESO, propio de este simulador: niveles de la cisterna y del tanque elevado (o presión del
 *     hidroneumático), agua de la calle intermitente, consumo del edificio, electrodos del relé de nivel
 *     con histéresis, flotador o presostato con diferencial, marcha en seco, calidad de la tensión
 *     (baja, muy baja, alta), retorno inestable de la red y la corriente del tablero general.
 *
 * El proceso gobierna el mando a través de las entradas del motor genérico: «latched» de -K5 (salida del
 * relé de nivel) y de -B2 (flotador o presostato accionado). La tensión fuera de banda la detecta -F4
 * (se fuerza su temporizador de reconexión), la muy baja impide que -K1 retenga y la baja calienta -F2.
 *
 * El tiempo avanza en pasos fijos de TICK_MS (100 ms): la interfaz y las pruebas dan el mismo resultado.
 * Modelo didáctico: niveles, caudales y tiempos son aproximados.
 */
import type { FaultKind, Faults, Inputs, Netlist, SimEvent } from '../../ladder/types.ts';
import { estadoPotencia, extra, initialState, puedeRearmar, rearmar, settle, step, view } from '../../ladder/engine.ts';
import type { EstadoSim, VistaSim } from '../../ladder/engine.ts';
import type { Instalacion } from './circuitos.ts';

export type Fase = 'L1' | 'L2' | 'L3';
export type AguaCalle = 'continua' | 'intermitente' | 'cortada';
export type Consumo = 'nulo' | 'bajo' | 'medio' | 'alto';
export type Diferencial = 'amplio' | 'estrecho';
export type Tension = 'normal' | 'baja' | 'muy-baja' | 'alta';
export type Recipiente = 'cisterna' | 'tanque' | 'presion';

/* ------------------------------------------------------------------ constantes didácticas */

/** Paso fijo de simulación (ms). */
export const TICK_MS = 100;

/** Cisterna (% de su altura): electrodos del relé de nivel -K5 y boca de succión de la bomba. */
export const ELECTRODO_ALTO = 60;
export const ELECTRODO_BAJO = 20;
export const SUCCION = 10;
/** Tanque elevado (%): el flotador -B2 abre su 11-12 al llegar a FLOTADOR_PARA y lo cierra al bajar a FLOTADOR_ARRANCA. */
export const FLOTADOR_PARA = 90;
export const FLOTADOR_ARRANCA: Readonly<Record<Diferencial, number>> = { amplio: 50, estrecho: 80 };
/** Hidroneumático (psi): el presostato -B2 abre a PRESOSTATO_PARA y cierra a PRESOSTATO_ARRANCA. */
export const PRESOSTATO_PARA = 40;
export const PRESOSTATO_ARRANCA: Readonly<Record<Diferencial, number>> = { amplio: 20, estrecho: 35 };
/** Presión a la que la bomba ya no da caudal (psi). */
export const PRESION_MAX = 70;

/** Caudales (% del recipiente por segundo). */
export const BOMBA_TANQUE = 3;
export const BOMBA_CISTERNA = 1.5;
export const AGUA_CALLE = 1;
export const CONSUMO_TANQUE: Readonly<Record<Consumo, number>> = { nulo: 0, bajo: 0.6, medio: 1.2, alto: 2.4 };
/** Hidroneumático: consumo en fracción del caudal máximo de la bomba; la presión cambia K_PRESION psi/s por unidad de caudal neto. */
export const CONSUMO_HIDRO: Readonly<Record<Consumo, number>> = { nulo: 0, bajo: 0.15, medio: 0.3, alto: 0.6 };
export const K_PRESION = 8;

/** Agua de la calle intermitente: llega AGUA_ON_MS y se va AGUA_OFF_MS, en ciclo. */
export const AGUA_ON_MS = 40000;
export const AGUA_OFF_MS = 80000;

/** Marcha en seco acumulada a partir de la cual el sello mecánico se daña. */
export const T_DANO_SECO_MS = 20000;
/** Con tensión baja (−15 %) y -F4 puenteado, -F2 dispara a los ≈ 25 s (en la realidad suelen ser minutos). */
export const T_DISPARO_TENSION_BAJA_MS = 25000;

/** Tensión de la red en por unidad. */
export const TENSION_PU: Readonly<Record<Tension, number>> = { normal: 1, baja: 0.85, 'muy-baja': 0.65, alta: 1.15 };
/** Banda de -F4: cae si la tensión se aparta más de ±10 % de la nominal. */
export const F4_BANDA = 0.1;
/** Por debajo de esta tensión (pu) la bobina de -K1 no retiene. */
export const RETENCION_K1 = 0.75;
/** Retardos de reconexión de -F4 que ofrece la interfaz (ms). */
export const RETARDOS_F4: readonly number[] = [1000, 5000, 10000, 20000];

/** Retorno inestable: instantes (ms desde el retorno) en que la red vuelve (on) o se va (off). */
export const RETORNO_INESTABLE: readonly { dt: number; on: boolean }[] = [
  { dt: 0, on: true },
  { dt: 2400, on: false },
  { dt: 3600, on: true },
  { dt: 4400, on: false },
  { dt: 5600, on: true },
];

/** Otras cargas del edificio (múltiplos de la In de la bomba): en régimen y al arrancar todas juntas cuando vuelve la red. */
export const OTRAS_BASE = 3;
export const OTRAS_ARRANQUE = 10;
export const OTRAS_T_ARRANQUE_MS = 2500;
export const OTRAS_TAU_MS = 600;

/** Muestras de corriente guardadas (una por paso: 60 s). */
export const MAX_MUESTRAS = 600;
export const MAX_EVENTOS_SIM = 400;

const EN_MARCHA = new Set(['marcha', 'dos-fases']);
const EPS = 1e-6;

/* ------------------------------------------------------------------ tipos */

export interface Ajustes {
  instalacion: Instalacion;
  agua: AguaCalle;
  consumo: Consumo;
  diferencial: Diferencial;
  tension: Tension;
  retardoF4Ms: number;
  /** Al devolver la red, que vuelva «inestable» (va y viene antes de quedarse). */
  retornoInestable: boolean;
  puenteK5: boolean;
  puenteF4: boolean;
}

/** Condiciones de partida (reinicio, averías, escenarios). */
export interface Partida {
  instalacion: Instalacion;
  cisterna: number;
  tanque: number;
  presion: number;
  agua: AguaCalle;
  consumo: Consumo;
  /** -S5 en Automático. */
  s5: boolean;
}

export const PARTIDA: Readonly<Partida> = Object.freeze({
  instalacion: 'tanque',
  cisterna: 80,
  tanque: 40,
  presion: 25,
  agua: 'continua',
  consumo: 'medio',
  s5: false,
});

export interface Proceso {
  cisterna: number;
  tanque: number;
  presion: number;
  /** Salida del relé de nivel (memoria de la histéresis). */
  k5: boolean;
  /** Flotador / presostato accionado (tanque lleno / presión alta). */
  b2: boolean;
  /** La bomba gira sin agua ahora. */
  seco: boolean;
  /** Marcha en seco acumulada (ms). */
  secoMs: number;
  dano: boolean;
  rebose: boolean;
  vacio: boolean;
  arranques: number;
  tArranques: number[];
}

export interface Muestra {
  t: number;
  /** Corriente de la bomba y del tablero general (múltiplos de la In de la bomba). */
  bomba: number;
  total: number;
}

/** Foto del estado para la interfaz y para las comprobaciones de los escenarios. */
export interface Foto {
  t: number;
  instalacion: Instalacion;
  S5: boolean;
  K1: boolean;
  K5: boolean;
  K5alimentado: boolean;
  B2: boolean;
  H1: boolean;
  H2: boolean;
  H3: boolean;
  H4: boolean;
  motor: string;
  vel: number;
  F2: 'normal' | 'calentando' | 'disparado' | 'rearmable';
  calorF2: number;
  F3: 'normal' | 'fundido';
  F4: 'sana' | 'reconexion' | 'falla';
  faltaF4Ms: number;
  Q1: 'cerrado' | 'abierto' | 'disparado';
  red: boolean;
  tension: Tension;
  cisterna: number;
  tanque: number;
  presion: number;
  aguaCalle: boolean;
  seco: boolean;
  segundosSeco: number;
  dano: boolean;
  rebose: boolean;
  vacio: boolean;
  arranques: number;
  /** Arranques en los últimos 60 s. */
  arranquesMinuto: number;
  iBomba: number;
  iTablero: number;
  pico: number;
}

interface Entradas {
  pressed: Set<string>;
  latched: Set<string>;
  breakersOn: Set<string>;
  supplyOn: boolean;
  lostPhases: Set<Fase>;
  overloadCondition: boolean;
}

/* ------------------------------------------------------------------ utilidades */

export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

/** 3.5 → «3,5». */
export function coma(x: number, dec = 1): string {
  return x.toFixed(dec).replace('.', ',');
}

const r1 = (x: number) => Math.round(x * 10) / 10;

export const NOMBRE_TENSION: Readonly<Record<Tension, string>> = {
  normal: 'normal',
  baja: 'baja (−15 %)',
  'muy-baja': 'muy baja (−35 %)',
  alta: 'alta (+15 %)',
};
export const NOMBRE_AGUA: Readonly<Record<AguaCalle, string>> = { continua: 'llega continua', intermitente: 'llega por ratos', cortada: 'no llega' };

/** Faults del catálogo que tocan el proceso (electrodos) y no el mando. */
const RE_ELECTRODO = /^K5:(E[12])$/;
const RE_CONTACTO = /^[A-Z]{1,3}\d{1,3}:\d+-\d+$/;

/** Condiciones de partida que hacen visible cada avería (clave «objetivo|tipo»). */
export const PARTIDA_FALLA: Readonly<Record<string, Partial<Partida>>> = {
  'K5:E1|cable-abierto': { cisterna: 90 },
  'K5:E2|cable-abierto': { cisterna: 62 },
  'B2:11-12|contacto-abierto': { tanque: 30 },
  'B2:11-12|contacto-soldado': { tanque: 80 },
  'K5:13-14|error-de-cableado': { cisterna: 28, agua: 'cortada' },
};

/** Partida del modo averías: tanque elevado, bomba en automático con agua y consumo, más lo que pide cada falla. */
export function partidaAveria(objetivo: string, tipo: FaultKind): Partial<Partida> {
  return { instalacion: 'tanque', s5: true, cisterna: PARTIDA.cisterna, tanque: PARTIDA.tanque, presion: PARTIDA.presion, agua: 'continua', consumo: 'medio', ...PARTIDA_FALLA[`${objetivo}|${tipo}`] };
}

/* ------------------------------------------------------------------ simulador */

export class SimBomba {
  readonly netlists: Readonly<Record<Instalacion, Netlist>>;
  aj: Ajustes;
  s!: EstadoSim;
  p!: Proceso;
  private inp!: Entradas;
  /** Fallas del catálogo aplicadas al mando (averías). */
  private fallasMando: Record<string, FaultKind> = {};
  /** Cables de electrodo cortados (averías). */
  private cortados = new Set<'E1' | 'E2'>();
  private netCache = new Map<string, Netlist>();
  private plan: { t: number; on: boolean }[] = [];
  private tAgua0 = 0;
  private tOtras: number | null = null;
  private etapaPrev = 'parado';
  /** -K5 estuvo sin alimentación mientras -S5 estaba en Automático (su rearranque posterior es automático). */
  private k5SinAlimentacion = false;
  private avisoTension = false;
  /** Eventos (los más recientes al final) y total emitido desde el inicio. */
  eventos: SimEvent[] = [];
  totalEventos = 0;
  muestras: Muestra[] = [];
  pico = 0;

  constructor(netlists: Readonly<Record<Instalacion, Netlist>>, partida: Partial<Partida> = {}) {
    this.netlists = netlists;
    this.aj = {
      instalacion: partida.instalacion ?? PARTIDA.instalacion,
      agua: partida.agua ?? PARTIDA.agua,
      consumo: partida.consumo ?? PARTIDA.consumo,
      diferencial: 'amplio',
      tension: 'normal',
      retardoF4Ms: 5000,
      retornoInestable: false,
      puenteK5: false,
      puenteF4: false,
    };
    this.reiniciar(partida);
  }

  /* ---------------------------------------------------------------- estado y reinicio */

  /** Vuelve al reposo: red sana, -Q1 cerrado, sin fallas ni puentes. Conserva agua, consumo, diferencial y retardo salvo que `partida` diga otra cosa. */
  reiniciar(partida: Partial<Partida> = {}): void {
    if (partida.instalacion) this.aj.instalacion = partida.instalacion;
    if (partida.agua) this.aj.agua = partida.agua;
    if (partida.consumo) this.aj.consumo = partida.consumo;
    this.aj.tension = 'normal';
    this.aj.puenteK5 = false;
    this.aj.puenteF4 = false;
    this.fallasMando = {};
    this.cortados.clear();
    this.plan = [];
    this.tOtras = null;
    this.etapaPrev = 'parado';
    this.k5SinAlimentacion = false;
    this.avisoTension = false;
    this.eventos = [];
    this.totalEventos = 0;
    this.muestras = [];
    this.pico = 0;
    const n = this.n();
    this.s = initialState(n);
    this.tAgua0 = 0;
    this.inp = {
      pressed: new Set(),
      latched: new Set((partida.s5 ?? PARTIDA.s5) ? ['S5'] : []),
      breakersOn: new Set(['Q1']),
      supplyOn: true,
      lostPhases: new Set(),
      overloadCondition: false,
    };
    this.p = {
      cisterna: clamp(partida.cisterna ?? PARTIDA.cisterna, 0, 100),
      tanque: clamp(partida.tanque ?? PARTIDA.tanque, 0, 100),
      presion: clamp(partida.presion ?? PARTIDA.presion, 0, PRESION_MAX),
      k5: false,
      b2: false,
      seco: false,
      secoMs: 0,
      dano: false,
      rebose: false,
      vacio: false,
      arranques: 0,
      tArranques: [],
    };
    this.asentar();
    // El reposo no es un evento: el registro empieza vacío.
    this.eventos = [];
    this.totalEventos = 0;
    this.muestrear();
  }

  /** Netlist de la instalación actual con el retardo de reconexión de -F4 elegido. */
  n(): Netlist {
    const clave = `${this.aj.instalacion}|${this.aj.retardoF4Ms}`;
    let n = this.netCache.get(clave);
    if (!n) {
      const base = this.netlists[this.aj.instalacion];
      const f4 = base.devices['F4'];
      n = f4 ? { ...base, devices: { ...base.devices, F4: { ...f4, presetMs: this.aj.retardoF4Ms } } } : base;
      this.netCache.set(clave, n);
    }
    return n;
  }

  private entradas(): Inputs {
    return this.inp;
  }

  /** Fallas que ve el motor genérico: averías + puentes + bobina de -K1 sin retención por tensión muy baja. */
  fallas(): Faults {
    const f: Record<string, FaultKind> = { ...this.fallasMando };
    if (this.aj.puenteK5) f['K5:13-14'] = 'contacto-soldado';
    if (this.aj.puenteF4) f['F4:11-14'] = 'contacto-soldado';
    if (this.inp.supplyOn && TENSION_PU[this.aj.tension] < RETENCION_K1 && f['K1'] === undefined) f['K1'] = 'bobina-abierta';
    return f;
  }

  /** Red presente con las tres fases aguas abajo de -Q1 (lo que vigila -F4). */
  private redPresente(): boolean {
    if (!this.inp.supplyOn || this.s.blown.has('red') || this.s.blown.has('Q1') || !this.inp.breakersOn.has('Q1')) return false;
    for (const f of ['L1', 'L2', 'L3'] as const) if (this.inp.lostPhases.has(f) || this.fallasMando[f] === 'perdida-de-fase') return false;
    return true;
  }

  private tensionFuera(): boolean {
    return Math.abs(TENSION_PU[this.aj.tension] - 1) > F4_BANDA + EPS;
  }

  /* ---------------------------------------------------------------- eventos */

  private evento(tipo: SimEvent['tipo'], texto: string, dev?: string): void {
    this.eventos.push(dev === undefined ? { t: this.s.t, tipo, texto } : { t: this.s.t, tipo, dev, texto });
    this.totalEventos++;
    if (this.eventos.length > MAX_EVENTOS_SIM) this.eventos.splice(0, this.eventos.length - MAX_EVENTOS_SIM);
  }

  /** Pasa al registro los eventos del motor genérico (adaptados a la bomba) y vacía su lista. */
  private cosechar(): void {
    if (!this.s.events.length) return;
    for (const e of this.s.events) {
      let texto = e.texto;
      if (texto.startsWith('Rearranque automático')) {
        texto = 'Arranque automático de -M1 sin orden del operador (mando de 2 hilos): por eso, antes de tocar la bomba, se abre -Q1 y se bloquea';
      } else if (this.tensionFuera() && /red normal/.test(texto)) {
        texto = `-F4: vuelve la red, pero la tensión sigue ${NOMBRE_TENSION[this.aj.tension]}: no reconecta`;
      }
      this.eventos.push({ ...e, texto });
      this.totalEventos++;
    }
    if (this.eventos.length > MAX_EVENTOS_SIM) this.eventos.splice(0, this.eventos.length - MAX_EVENTOS_SIM);
    this.s.events = [];
  }

  /* ---------------------------------------------------------------- mando */

  /** Tensión fuera de banda con la red presente: -F4 cae y se queda «reiniciando» su retardo mientras dure. */
  private forzarF4(): void {
    if (!this.tensionFuera() || !this.redPresente()) return;
    const tm = this.s.timers['F4'];
    if (!tm) return;
    if (tm.done) this.evento('aviso', `-F4: tensión ${NOMBRE_TENSION[this.aj.tension]}, fuera de la banda de ±10 %: cae, abre 11-14 y cierra 11-12`, 'F4');
    this.s.timers['F4'] = { since: this.s.t, done: false };
  }

  /** Relé de nivel y flotador/presostato a partir del proceso. Devuelve true si cambió alguna entrada. */
  private sensores(): boolean {
    let cambio = false;
    const alimentado = this.s.coils['K5'] === true;
    const e1 = !this.cortados.has('E1') && this.p.cisterna >= ELECTRODO_ALTO - EPS;
    const e2 = !this.cortados.has('E2') && this.p.cisterna >= ELECTRODO_BAJO - EPS;
    const k5 = alimentado && (e1 || (this.p.k5 && e2));
    if (!alimentado && this.inp.latched.has('S5')) this.k5SinAlimentacion = true;
    if (k5 !== this.p.k5) {
      if (k5) this.evento('aviso', '-K5: el agua toca el electrodo alto E1: cierra 13-14 y abre 21-22 (cisterna con agua)', 'K5');
      else if (!alimentado) this.evento('aviso', '-K5 sin alimentación: pierde la memoria y abre 13-14', 'K5');
      else this.evento('aviso', '-K5: el nivel bajó del electrodo E2: abre 13-14 y para la bomba (protección contra marcha en seco)', 'K5');
      this.p.k5 = k5;
      cambio = true;
    }
    let b2: boolean;
    if (this.aj.instalacion === 'tanque') {
      b2 = this.p.tanque >= FLOTADOR_PARA - EPS || (this.p.b2 && this.p.tanque > FLOTADOR_ARRANCA[this.aj.diferencial] + EPS);
    } else {
      b2 = this.p.presion >= PRESOSTATO_PARA - EPS || (this.p.b2 && this.p.presion > PRESOSTATO_ARRANCA[this.aj.diferencial] + EPS);
    }
    if (b2 !== this.p.b2) {
      const tanque = this.aj.instalacion === 'tanque';
      if (b2) this.evento('aviso', tanque ? `-B2: tanque lleno (${FLOTADOR_PARA} %): abre 11-12` : `-B2: presión alta (${PRESOSTATO_PARA} psi): abre 11-12`, 'B2');
      else
        this.evento(
          'aviso',
          tanque
            ? `-B2: el tanque bajó al ${FLOTADOR_ARRANCA[this.aj.diferencial]} %: cierra 11-12`
            : `-B2: la presión bajó a ${PRESOSTATO_ARRANCA[this.aj.diferencial]} psi: cierra 11-12`,
          'B2',
        );
      this.p.b2 = b2;
      cambio = true;
    }
    const l = this.inp.latched;
    const antes = `${l.has('K5')}${l.has('B2')}`;
    if (this.p.k5) l.add('K5');
    else l.delete('K5');
    if (this.p.b2) l.add('B2');
    else l.delete('B2');
    return cambio || antes !== `${l.has('K5')}${l.has('B2')}`;
  }

  /** Asienta mando y sensores hasta que nada cambie (máx. 6 vueltas). */
  asentar(): void {
    for (let i = 0; i < 6; i++) {
      this.forzarF4();
      this.s = settle(this.n(), this.s, this.entradas(), this.fallas());
      this.cosechar();
      if (!this.sensores()) break;
    }
    this.contarArranques();
  }

  private contarArranques(): void {
    const et = extra(this.s).etapa;
    if (EN_MARCHA.has(et) && !EN_MARCHA.has(this.etapaPrev)) {
      this.p.arranques++;
      this.p.tArranques.push(this.s.t);
      if (this.p.tArranques.length > 200) this.p.tArranques.shift();
      // -K5 se alimenta por el 11-14 de -F4: cuando vuelve la alimentación, -K5 cierra después del retardo y es
      // él quien arranca la bomba; el motor genérico no lo ve como rearranque, así que se avisa aquí.
      const yaAvisado = this.eventos.some((e) => e.t === this.s.t && /Arranque automático/.test(e.texto));
      if (this.k5SinAlimentacion && !yaAvisado) {
        this.evento('aviso', 'Arranque automático de -M1 sin orden del operador (mando de 2 hilos): por eso, antes de tocar la bomba, se abre -Q1 y se bloquea', 'M1');
      }
    }
    this.etapaPrev = et;
    if (EN_MARCHA.has(et) && this.k5SinAlimentacion) this.k5SinAlimentacion = false;
  }

  /* ---------------------------------------------------------------- tiempo */

  /** Avanza `ms` de simulación en pasos de TICK_MS (cortando en los cambios programados de la red). */
  avanzar(ms: number): void {
    let resto = Math.max(0, Number.isFinite(ms) ? ms : 0);
    let guarda = 0;
    while (resto > EPS && guarda++ < 1e6) {
      let h = Math.min(TICK_MS, resto);
      const prox = this.plan[0];
      if (prox && prox.t - this.s.t > EPS && prox.t - this.s.t < h) h = prox.t - this.s.t;
      this.tick(h);
      resto -= h;
    }
  }

  private tick(h: number): void {
    const etapaAntes = extra(this.s).etapa;
    const calorAntes = this.s.overloads['F2']?.heat ?? 0;
    this.forzarF4();
    this.s = step(this.n(), this.s, this.entradas(), this.fallas(), h);
    this.cosechar();
    this.calentarPorTension(h, etapaAntes, calorAntes);
    this.hidraulica(h);
    // Cambios programados de la red (retorno inestable).
    while (this.plan[0] && this.plan[0].t <= this.s.t + EPS) {
      const ev = this.plan.shift()!;
      this.cambiarRed(ev.on, ev.on ? (this.plan.length ? 'La red vuelve… (inestable)' : 'La red vuelve y se queda') : 'La red se va otra vez');
    }
    this.asentar();
    this.muestrear();
  }

  /** Tensión baja con el motor en marcha: el motor toma más corriente y -F2 se calienta despacio. */
  private calentarPorTension(h: number, etapaAntes: string, calorAntes: number): void {
    const o = this.s.overloads['F2'];
    if (!o || o.tripped || etapaAntes !== 'marcha' || extra(this.s).etapa !== 'marcha') return;
    if (this.aj.tension !== 'baja' || !this.inp.supplyOn) return;
    o.heat = Math.min(1, calorAntes + h / T_DISPARO_TENSION_BAJA_MS);
    if (o.heat >= 1 - EPS) {
      o.heat = 1;
      o.tripped = true;
      this.evento('dispara', '-F2 disparado por sobrecorriente: con la tensión baja el motor toma más corriente para mover la misma bomba', 'F2');
      this.asentar();
    }
  }

  private aguaLlega(): boolean {
    if (this.aj.agua === 'continua') return true;
    if (this.aj.agua === 'cortada') return false;
    const fase = (this.s.t - this.tAgua0) % (AGUA_ON_MS + AGUA_OFF_MS);
    return fase < AGUA_ON_MS - EPS;
  }

  /** Milisegundos hasta que cambie el agua de la calle intermitente (null si no es intermitente). */
  cambioAguaEn(): number | null {
    if (this.aj.agua !== 'intermitente') return null;
    const ciclo = AGUA_ON_MS + AGUA_OFF_MS;
    const fase = (this.s.t - this.tAgua0) % ciclo;
    return fase < AGUA_ON_MS ? AGUA_ON_MS - fase : ciclo - fase;
  }

  /** Caudal de la bomba (fracción del máximo) según la velocidad del eje. */
  private caudal(): number {
    const vel = Math.abs(extra(this.s).vel);
    return clamp((vel - 0.6) / 0.36, 0, 1);
  }

  private hidraulica(h: number): void {
    const seg = h / 1000;
    const vel = Math.abs(extra(this.s).vel);
    const gira = vel > 0.5;
    const conAgua = this.p.cisterna > SUCCION + EPS;
    const q = conAgua ? this.caudal() : 0;
    // Marcha en seco.
    const seco = gira && !conAgua;
    if (seco && !this.p.seco) this.evento('aviso', '-M1 gira en seco: la cisterna bajó hasta la succión y la bomba aspira aire; el sello mecánico se calienta', 'M1');
    if (!seco && this.p.seco) this.evento('aviso', 'La bomba ya no gira en seco', 'M1');
    this.p.seco = seco;
    if (seco) {
      this.p.secoMs += h;
      if (!this.p.dano && this.p.secoMs >= T_DANO_SECO_MS - EPS) {
        this.p.dano = true;
        this.evento('dispara', `Daño probable: ${Math.round(T_DANO_SECO_MS / 1000)} s de marcha en seco recalientan el sello mecánico de la bomba (modelo didáctico)`, 'M1');
      }
    }
    const entra = this.aguaLlega() ? AGUA_CALLE : 0;
    if (this.aj.instalacion === 'tanque') {
      const sale = this.p.tanque > EPS ? CONSUMO_TANQUE[this.aj.consumo] : 0;
      this.p.cisterna = clamp(this.p.cisterna + (entra - BOMBA_CISTERNA * q) * seg, 0, 100);
      this.p.tanque = clamp(this.p.tanque + (BOMBA_TANQUE * q - sale) * seg, 0, 100);
      const rebose = this.p.rebose ? this.p.tanque > 98 && q > 0 : this.p.tanque >= 100 - EPS && q > 0;
      if (rebose && !this.p.rebose) this.evento('aviso', 'El tanque elevado rebosa: la bomba sigue trabajando con el tanque lleno y el agua se pierde por el rebose');
      this.p.rebose = rebose;
      const vacio = this.p.vacio ? this.p.tanque < 2 : this.p.tanque <= EPS && CONSUMO_TANQUE[this.aj.consumo] > 0;
      if (vacio && !this.p.vacio) this.evento('aviso', 'El tanque elevado se vació: el edificio se queda sin agua');
      this.p.vacio = vacio;
    } else {
      const qh = q * Math.max(0, 1 - this.p.presion / PRESION_MAX);
      const sale = this.p.presion > EPS ? CONSUMO_HIDRO[this.aj.consumo] : 0;
      this.p.cisterna = clamp(this.p.cisterna + (entra - BOMBA_CISTERNA * qh) * seg, 0, 100);
      this.p.presion = clamp(this.p.presion + K_PRESION * (qh - sale) * seg, 0, PRESION_MAX);
      const tope = this.p.rebose ? this.p.presion > PRESION_MAX - 3 && q > 0 : this.p.presion >= PRESION_MAX - 1 && q > 0;
      if (tope && !this.p.rebose) this.evento('aviso', 'La bomba llegó a su presión máxima: trabaja sin caudal y el agua de la carcasa se calienta');
      this.p.rebose = tope;
      const vacio = this.p.vacio ? this.p.presion < 2 : this.p.presion <= EPS && CONSUMO_HIDRO[this.aj.consumo] > 0;
      if (vacio && !this.p.vacio) this.evento('aviso', 'El hidroneumático se quedó sin presión: el edificio se queda sin agua');
      this.p.vacio = vacio;
    }
    // Avisos de tensión con la bomba en marcha (solo si -F4 no la detuvo, es decir, puenteado).
    const marcha = extra(this.s).etapa === 'marcha';
    if (marcha && this.aj.tension === 'alta' && !this.avisoTension) {
      this.avisoTension = true;
      this.evento('aviso', 'Tensión alta (+15 %) con la bomba en marcha: el motor y las bobinas se calientan más de lo normal y se acorta su vida; -F2 no lo detecta porque la corriente no sube');
    } else if (marcha && this.aj.tension === 'baja' && !this.avisoTension) {
      this.avisoTension = true;
      this.evento('aviso', 'Tensión baja (−15 %) con la bomba en marcha: para mover la misma bomba el motor toma más corriente y -F2 se calienta');
    }
    if (!marcha || this.aj.tension === 'normal') this.avisoTension = false;
  }

  /* ---------------------------------------------------------------- corrientes */

  /** Corriente de las otras cargas del edificio (arrancan todas juntas cuando vuelve la red). */
  private otras(): number {
    if (!this.inp.supplyOn) return 0;
    if (this.tOtras === null) return OTRAS_BASE;
    const tau = this.s.t - this.tOtras;
    if (tau < OTRAS_T_ARRANQUE_MS) return OTRAS_ARRANQUE;
    return OTRAS_BASE + (OTRAS_ARRANQUE - OTRAS_BASE) * Math.exp(-(tau - OTRAS_T_ARRANQUE_MS) / OTRAS_TAU_MS);
  }

  /** Corriente de línea de la bomba (múltiplos de su In). */
  corrienteBomba(): number {
    const pot = estadoPotencia(this.n(), this.s, this.entradas(), this.fallas());
    if (!pot) return 0;
    let i = Math.max(0, pot.corriente);
    if (pot.etapa === 'marcha' && Math.abs(pot.velocidad) > 0.9) {
      if (this.aj.tension === 'baja') i *= 1.18;
      if (this.p.seco) i *= 0.45;
    } else if (pot.etapa === 'marcha') {
      i *= TENSION_PU[this.aj.tension];
    }
    return i;
  }

  private muestrear(): void {
    const bomba = this.corrienteBomba();
    const total = bomba + this.otras();
    if (total > this.pico) this.pico = total;
    this.muestras.push({ t: this.s.t, bomba, total });
    if (this.muestras.length > MAX_MUESTRAS) this.muestras.splice(0, this.muestras.length - MAX_MUESTRAS);
  }

  /* ---------------------------------------------------------------- acciones */

  private cambiarRed(on: boolean, texto?: string): void {
    if (this.inp.supplyOn === on) return;
    this.inp.supplyOn = on;
    if (on) this.tOtras = this.s.t;
    if (texto) this.evento(on ? 'energiza' : 'desenergiza', texto);
  }

  /** Selector -S5: Automático (true) o 0. */
  selector(on: boolean): void {
    if (this.inp.latched.has('S5') === on) return;
    if (on) {
      this.inp.latched.add('S5');
      this.k5SinAlimentacion = false;
    }
    else this.inp.latched.delete('S5');
    this.evento('aviso', on ? '-S5 girado a Automático: el mando queda en manos de -K5 y -B2' : '-S5 girado a 0', 'S5');
    this.asentar();
  }

  /** Interruptor -Q1 (palanca en I = true). */
  interruptor(on: boolean): void {
    if (this.inp.breakersOn.has('Q1') === on) return;
    if (on) this.inp.breakersOn.add('Q1');
    else this.inp.breakersOn.delete('Q1');
    this.evento('aviso', on ? '-Q1 cerrado' : '-Q1 abierto: sin tensión en la potencia ni en el mando', 'Q1');
    this.asentar();
  }

  puedeRearmarF2(): { ok: boolean; faltaMs: number; motivo: string } {
    const o = this.s.overloads['F2'];
    if (!o?.tripped && this.fallasMando['F2'] !== 'termico-disparado') return { ok: false, faltaMs: 0, motivo: '-F2 no está disparado' };
    return puedeRearmar(this.n(), this.s, 'F2', this.fallas());
  }

  /** Rearme manual de -F2. Devuelve el motivo si no se puede. */
  rearmarF2(): string | undefined {
    const r = this.puedeRearmarF2();
    if (!r.ok) return r.motivo;
    this.s = rearmar(this.n(), this.s, 'F2', this.fallas());
    this.cosechar();
    this.asentar();
    return undefined;
  }

  corte(): void {
    this.plan = [];
    this.cambiarRed(false, 'Corte de energía');
    this.asentar();
  }

  /** Vuelve la red: de una vez o «inestable» (va y viene antes de quedarse). */
  retorno(inestable = this.aj.retornoInestable): void {
    this.pico = 0;
    if (inestable) {
      this.plan = RETORNO_INESTABLE.map((x) => ({ t: this.s.t + x.dt, on: x.on }));
      const primero = this.plan.shift()!;
      this.cambiarRed(primero.on, 'La red vuelve… (inestable: va y viene antes de quedarse)');
    } else {
      this.plan = [];
      this.cambiarRed(true, 'Vuelve la energía');
    }
    this.asentar();
  }

  fase(f: Fase, perdida: boolean): void {
    if (this.inp.lostPhases.has(f) === perdida) return;
    if (perdida) this.inp.lostPhases.add(f);
    else this.inp.lostPhases.delete(f);
    this.evento(perdida ? 'desenergiza' : 'energiza', perdida ? `Pérdida de la fase ${f} aguas arriba` : `Vuelve la fase ${f}`);
    this.asentar();
  }

  tension(t: Tension): void {
    if (this.aj.tension === t) return;
    const fueraAntes = this.tensionFuera();
    this.aj.tension = t;
    this.avisoTension = false;
    this.evento('aviso', `Tensión de la red: ${NOMBRE_TENSION[t]}${TENSION_PU[t] < RETENCION_K1 ? ': la bobina de -K1 ya no alcanza a retener el contactor' : ''}`);
    if (fueraAntes && !this.tensionFuera()) {
      const tm = this.s.timers['F4'];
      if (tm && !tm.done && tm.since !== null && this.redPresente()) {
        this.s.timers['F4'] = { since: this.s.t, done: false };
        this.evento('aviso', `-F4: tensión normal; reconexión en ${coma(this.aj.retardoF4Ms / 1000, 0)} s`, 'F4');
      }
    }
    this.asentar();
  }

  agua(a: AguaCalle): void {
    if (this.aj.agua === a) return;
    this.aj.agua = a;
    this.tAgua0 = this.s.t;
    this.evento('aviso', `Agua de la calle: ${NOMBRE_AGUA[a]}${a === 'intermitente' ? ` (${AGUA_ON_MS / 1000} s sí, ${AGUA_OFF_MS / 1000} s no)` : ''}`);
  }

  consumo(c: Consumo): void {
    if (this.aj.consumo === c) return;
    this.aj.consumo = c;
    this.evento('aviso', `Consumo del edificio: ${c}`);
  }

  diferencial(d: Diferencial): void {
    if (this.aj.diferencial === d) return;
    this.aj.diferencial = d;
    const t = this.aj.instalacion === 'tanque';
    this.evento(
      'aviso',
      `Diferencial de -B2: ${d} (para ${t ? `al ${FLOTADOR_PARA} %` : `a ${PRESOSTATO_PARA} psi`}, arranca ${t ? `al ${FLOTADOR_ARRANCA[d]} %` : `a ${PRESOSTATO_ARRANCA[d]} psi`})`,
      'B2',
    );
    this.asentar();
  }

  retardoF4(ms: number): void {
    const v = clamp(Math.round(ms), 100, 3600000);
    if (this.aj.retardoF4Ms === v) return;
    this.aj.retardoF4Ms = v;
    this.evento('aviso', `Retardo de reconexión de -F4: ${coma(v / 1000, v % 1000 ? 1 : 0)} s`, 'F4');
    this.asentar();
  }

  puente(dev: 'K5' | 'F4', on: boolean): void {
    const clave = dev === 'K5' ? 'puenteK5' : 'puenteF4';
    if (this.aj[clave] === on) return;
    this.aj[clave] = on;
    this.evento(
      'aviso',
      on
        ? dev === 'K5'
          ? 'Puente en -K5 (13-14): la bomba ya no se detiene cuando la cisterna se vacía (mala práctica)'
          : 'Puente en -F4 (11-14): el mando ya no se corta por falla de red (mala práctica)'
        : `Se quita el puente de -${dev}`,
      dev,
    );
    this.asentar();
  }

  /** Cambia de instalación (reinicia la simulación). */
  instalacion(i: Instalacion, partida: Partial<Partida> = {}): void {
    this.reiniciar({ ...partida, instalacion: i });
  }

  /** Fija un nivel (escenarios y averías). */
  nivel(r: Recipiente, valor: number): void {
    if (r === 'cisterna') this.p.cisterna = clamp(valor, 0, 100);
    else if (r === 'tanque') this.p.tanque = clamp(valor, 0, 100);
    else this.p.presion = clamp(valor, 0, PRESION_MAX);
    this.asentar();
  }

  /**
   * Aplica una falla del catálogo (objetivo y tipo de simuladorSchema.fallas). `desdeElInicio`: la falla ya
   * estaba cuando se energizó el tablero (modo averías): -K5 arranca sin la memoria de la histéresis.
   */
  falla(objetivo: string, tipo: FaultKind, desdeElInicio = false): void {
    const m = RE_ELECTRODO.exec(objetivo);
    if (m) {
      this.cortados.add(m[1] as 'E1' | 'E2');
      if (desdeElInicio) this.p.k5 = false;
    }
    else if (tipo === 'error-de-cableado' && RE_CONTACTO.test(objetivo)) this.fallasMando[objetivo] = 'contacto-soldado';
    else this.fallasMando[objetivo] = tipo;
    this.asentar();
  }

  reparar(): void {
    this.fallasMando = {};
    this.cortados.clear();
    this.asentar();
  }

  /* ---------------------------------------------------------------- lectura */

  vista(): VistaSim {
    return view(this.n(), this.s, this.entradas(), this.fallas());
  }

  get entradasActuales(): Readonly<Entradas> {
    return this.inp;
  }

  get planRed(): readonly { t: number; on: boolean }[] {
    return this.plan;
  }

  /** ¿Está cortado el cable de ese electrodo (avería)? */
  cortado(e: 'E1' | 'E2'): boolean {
    return this.cortados.has(e);
  }

  foto(vw: VistaSim = this.vista()): Foto {
    const ex = extra(this.s);
    const o = this.s.overloads['F2'];
    const forzado = this.fallasMando['F2'] === 'termico-disparado';
    let f2: Foto['F2'] = 'normal';
    if (o?.tripped || forzado) f2 = !forzado && this.puedeRearmarF2().ok ? 'rearmable' : 'disparado';
    else if ((o?.heat ?? 0) > 0.005) f2 = 'calentando';
    const tm = this.s.timers['F4'];
    let f4: Foto['F4'] = tm?.done ?? true ? 'sana' : tm?.since !== null && tm?.since !== undefined ? 'reconexion' : 'falla';
    if (this.tensionFuera() && this.redPresente()) f4 = 'falla';
    const faltaF4Ms = f4 === 'reconexion' && tm?.since != null ? Math.max(0, tm.since + this.aj.retardoF4Ms - this.s.t) : 0;
    const desde = this.s.t - 60000;
    return {
      t: this.s.t,
      instalacion: this.aj.instalacion,
      S5: this.inp.latched.has('S5'),
      K1: this.s.coils['K1'] === true,
      K5: vw.actuated.has('K5:13-14'),
      K5alimentado: this.s.coils['K5'] === true,
      B2: this.p.b2,
      H1: vw.energized.has('H1'),
      H2: vw.energized.has('H2'),
      H3: vw.energized.has('H3'),
      H4: vw.energized.has('H4'),
      motor: ex.etapa,
      vel: ex.vel,
      F2: f2,
      calorF2: o?.tripped || forzado ? 1 : (o?.heat ?? 0),
      F3: vw.fundidos.has('F3') ? 'fundido' : 'normal',
      F4: f4,
      faltaF4Ms,
      Q1: !this.inp.breakersOn.has('Q1') ? 'abierto' : this.s.blown.has('Q1') ? 'disparado' : 'cerrado',
      red: this.inp.supplyOn,
      tension: this.aj.tension,
      cisterna: r1(this.p.cisterna),
      tanque: r1(this.p.tanque),
      presion: r1(this.p.presion),
      aguaCalle: this.aguaLlega(),
      seco: this.p.seco,
      segundosSeco: r1(this.p.secoMs / 1000),
      dano: this.p.dano,
      rebose: this.p.rebose,
      vacio: this.p.vacio,
      arranques: this.p.arranques,
      arranquesMinuto: this.p.tArranques.filter((t) => t > desde).length,
      iBomba: r1(this.corrienteBomba()),
      iTablero: r1(this.corrienteBomba() + this.otras()),
      pico: r1(this.pico),
    };
  }
}

/** Etiqueta legible de una falla del catálogo (para la lista de diagnóstico). */
export function etiquetaFalla(objetivo: string, tipo: FaultKind): string {
  const e = RE_ELECTRODO.exec(objetivo);
  if (e) return `Cable del electrodo ${e[1]} de -K5 cortado o electrodo sucio`;
  if (tipo === 'error-de-cableado' && RE_CONTACTO.test(objetivo)) return `Puente en el contacto ${objetivo.split(':')[1]} de -${objetivo.split(':')[0]}`;
  const dev = objetivo.split(':')[0] ?? objetivo;
  const bornes = objetivo.includes(':') ? ` ${objetivo.split(':')[1]}` : '';
  switch (tipo) {
    case 'fusible-fundido':
      return `Fusible -${dev} fundido`;
    case 'termico-disparado':
      return `Relé térmico -${dev} disparado por sobrecarga`;
    case 'bobina-abierta':
      return `Bobina de -${dev} abierta`;
    case 'perdida-de-fase':
      return `Falta la fase ${objetivo} aguas arriba`;
    case 'contacto-abierto':
      return `Contacto${bornes} de -${dev} que no cierra`;
    case 'contacto-soldado':
      return `Contacto${bornes} de -${dev} que no abre (trabado o soldado)`;
    case 'cable-abierto':
      return `Cable suelto en -${objetivo}`;
    case 'lampara-fundida':
      return `Lámpara -${dev} fundida`;
    default:
      return `-${objetivo}: ${tipo}`;
  }
}
