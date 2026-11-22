/**
 * SIM-08 «ladder-plc»: modelo didáctico de un PLC compacto que manda un arranque directo con retención.
 *
 * Aparatos y direcciones IEC 61131-3 (como en la especificación del simulador):
 *   %IX0.0 ← -S1 «Paro»   (cableado NC 11-12; se puede cablear NA 13-14 para ver el caso inseguro)
 *   %IX0.1 ← -S2 «Marcha» (NA 13-14)
 *   %IX0.2 ← -F2 95-96    (NC del relé térmico)
 *   %QX0.0 → bobina de -K1 · %QX0.1 → -H1 verde «Marcha» · %QX0.2 → -H2 ámbar «Falla»
 * Entradas a 24 V CC (fuente de sensores del PLC, L+ / M); salidas a relé que conmutan 120 V CA (L1–N).
 *
 * Programa (lenguaje ladder):
 *   Renglón 1: %IX0.2 | |  %IX0.0 | | (o |/|)  ( %IX0.1 | |  ∥  %QX0.0 | | )  → ( %QX0.0 )
 *   Renglón 2: %QX0.0 | |                                                   → ( %QX0.1 )
 *   Renglón 3: %IX0.2 |/|                                                   → ( %QX0.2 )
 *
 * Ciclo de barrido: lectura de entradas → renglones 1, 2 y 3 → escritura de salidas. Ejecución continua
 * (ciclo de 10 ms), lenta (0,8 s por fase) o paso a paso. Los tiempos son de un modelo didáctico.
 *
 * Estado MUTABLE: las funciones modifican el estado que reciben (el navegador guarda uno solo; las
 * pruebas crean uno por caso). Puro y sin APIs del navegador: se importa desde Node y desde el cliente.
 */

/* ------------------------------------------------------------------ constantes */

/** Duración de un ciclo de barrido en ejecución continua (ms). */
export const T_CICLO_MS = 10;
/** Duración de cada fase en ejecución lenta (ms). */
export const T_FASE_LENTA_MS = 800;
/** Tiempo de sobrecarga con el motor en marcha hasta que dispara -F2 (ms). Igual que SIM-01. */
export const T_DISPARO_MS = 4000;
/** Enfriamiento de -F2 desde el disparo hasta poder rearmarlo (ms). Igual que SIM-01. */
export const T_ENFRIAMIENTO_MS = 5000;
/** Pulsación breve (clic sin puntero, «pulsar y soltar»), ms de tiempo simulado. */
export const PULSO_MS = 300;
/** Eventos que se guardan como máximo (se descartan los más viejos). */
export const MAX_EVENTOS = 400;

const EPS = 1e-6;

/* ------------------------------------------------------------------ tipos */

export type Ejecucion = 'continua' | 'lenta' | 'paso';
export type Contacto = 'na' | 'nc';
export type TipoFalla = 'cable-abierto' | 'contacto-soldado';
export type Pulsador = 'S1' | 'S2';

export const ENTRADAS = ['%IX0.0', '%IX0.1', '%IX0.2'] as const;
export const SALIDAS = ['%QX0.0', '%QX0.1', '%QX0.2'] as const;
export type Entrada = (typeof ENTRADAS)[number];
export type Salida = (typeof SALIDAS)[number];
export type Direccion = Entrada | Salida;

export const FASES = ['lectura', 'renglon-1', 'renglon-2', 'renglon-3', 'escritura'] as const;
export type Fase = (typeof FASES)[number];

export const NOMBRE_FASE: Readonly<Record<Fase, string>> = {
  lectura: 'Lectura de entradas',
  'renglon-1': 'Renglón 1',
  'renglon-2': 'Renglón 2',
  'renglon-3': 'Renglón 3',
  escritura: 'Escritura de salidas',
};

/** Aparato de campo conectado a cada dirección. */
export const APARATO: Readonly<Record<Direccion, string>> = {
  '%IX0.0': '-S1 «Paro»',
  '%IX0.1': '-S2 «Marcha»',
  '%IX0.2': '-F2 (95-96)',
  '%QX0.0': 'bobina de -K1',
  '%QX0.1': '-H1 verde «Marcha»',
  '%QX0.2': '-H2 ámbar «Falla»',
};

/** Resultado de la última ejecución de un renglón (para dibujar el flujo de corriente lógico). */
export interface Renglon {
  ejecutado: boolean;
  /** Bit leído por cada contacto, en el orden del dibujo. */
  leidos: boolean[];
  /** ¿Cada contacto deja pasar el flujo? (NA: bit = 1; NC: bit = 0). */
  conducen: boolean[];
  /** Nodos del renglón de izquierda a derecha (el primero es la barra izquierda). */
  nodos: boolean[];
  /** Valor escrito en la bobina. */
  bobina: boolean;
}

export type TipoEvento = 'info' | 'fase' | 'energiza' | 'desenergiza' | 'dispara' | 'aviso' | 'falla';

export interface Evento {
  t: number;
  tipo: TipoEvento;
  texto: string;
}

export interface EstadoPlc {
  /** Tiempo simulado (ms). */
  t: number;
  ejecucion: Ejecucion;
  /** Selector RUN/STOP del PLC. */
  run: boolean;
  /** Hay red (PLC, fuente de 24 V y mando de 120 V). */
  red: boolean;
  pulsados: Set<Pulsador>;
  /** Pulsadores que una lectura de entradas vio pulsados (para avisar de una pulsación que el PLC no vio). */
  vistos: Set<Pulsador>;
  /** Sobrecarga mecánica del motor. */
  sobrecarga: boolean;
  /** Contacto de -S1 cableado a %IX0.0: NC 11-12 (correcto) o NA 13-14. */
  cableadoS1: Contacto;
  /** Instrucción de %IX0.0 en el renglón 1: contacto NA | | o NC |/|. */
  instruccionS1: Contacto;
  /** Fallas activas: objetivo ('%IX0.0', '%QX0.0'…) → tipo. */
  fallas: Map<string, TipoFalla>;
  /** Imagen de proceso de entradas (%IX0.0…%IX0.2) y de salidas (%QX0.0…%QX0.2). */
  imgE: boolean[];
  imgS: boolean[];
  /** Señal de cada salida tras la última escritura (bobina del relé de salida). */
  rele: boolean[];
  /** Contacto del relé de salida pegado (soldado). */
  soldado: boolean[];
  /** Índice en FASES de la PRÓXIMA fase que se ejecuta. */
  fase: number;
  /** Ciclos completos desde el arranque. */
  ciclos: number;
  /** Tiempo acumulado hacia la próxima fase (continua o lenta). */
  acum: number;
  renglones: Renglon[];
  f2: { calor: number; disparado: boolean; rearmable: boolean };
  eventos: Evento[];
  /** Último estado de las cargas (para registrar los cambios). */
  previo: { k1: boolean; h1: boolean; h2: boolean };
}

/* ------------------------------------------------------------------ utilidades */

/** «00:02,1»: minutos, segundos y décimas con coma. */
export function tiempoTexto(ms: number): string {
  const d = Math.round(Math.max(0, Number.isFinite(ms) ? ms : 0) / 100);
  const min = Math.floor(d / 600);
  const seg = (d % 600) / 10;
  return `${String(min).padStart(2, '0')}:${seg.toFixed(1).padStart(4, '0').replace('.', ',')}`;
}

/** 1,5 s → «1,5»; coma decimal. */
export function segundos(ms: number): string {
  const s = Math.round(ms / 100) / 10;
  return Number.isInteger(s) ? String(s) : s.toFixed(1).replace('.', ',');
}

const bit = (b: boolean): string => (b ? '1' : '0');

/** Renglón sin ejecutar: `n` contactos; nodos = n + 1 en el renglón 1 (A, B, C, D) y 2 en los demás. */
function renglonVacio(n: number): Renglon {
  const nodos = n === 4 ? 4 : 2;
  return { ejecutado: false, leidos: new Array<boolean>(n).fill(false), conducen: new Array<boolean>(n).fill(false), nodos: new Array<boolean>(nodos).fill(false), bobina: false };
}

function renglonesVacios(): Renglon[] {
  return [renglonVacio(4), renglonVacio(1), renglonVacio(1)];
}

function evento(s: EstadoPlc, tipo: TipoEvento, texto: string): void {
  s.eventos.push({ t: s.t, tipo, texto });
  if (s.eventos.length > MAX_EVENTOS) s.eventos.splice(0, s.eventos.length - MAX_EVENTOS);
}

/* ------------------------------------------------------------------ magnitudes derivadas */

/** ¿Está cerrado el contacto de campo de cada entrada (sin contar cables rotos)? */
export function contactoCampo(s: EstadoPlc): boolean[] {
  const s1 = s.pulsados.has('S1');
  return [s.cableadoS1 === 'nc' ? !s1 : s1, s.pulsados.has('S2'), !s.f2.disparado];
}

/** ¿Llegan 24 V a cada borne de entrada? (lo que muestra el LED de la entrada). */
export function bornesEntrada(s: EstadoPlc): boolean[] {
  const c = contactoCampo(s);
  return ENTRADAS.map((e, i) => s.red && (c[i] ?? false) && s.fallas.get(e) !== 'cable-abierto');
}

/** ¿Está cerrado (mecánicamente) el contacto del relé de salida i? */
export function contactoSalida(s: EstadoPlc, i: number): boolean {
  return (s.rele[i] ?? false) || (s.soldado[i] ?? false);
}

/** ¿Hay 120 V en el borne de salida i? */
export function borneSalida(s: EstadoPlc, i: number): boolean {
  return s.red && contactoSalida(s, i);
}

/** ¿Está energizada la carga de la salida i (bobina de -K1, -H1, -H2)? */
export function cargaEnergizada(s: EstadoPlc, i: number): boolean {
  const q = SALIDAS[i];
  return borneSalida(s, i) && q !== undefined && s.fallas.get(q) !== 'cable-abierto';
}

/** LED de la salida i: sigue la señal que escribe el PLC, no el contacto del relé. */
export function ledSalida(s: EstadoPlc, i: number): boolean {
  return s.red && s.run && (s.rele[i] ?? false);
}

export function k1(s: EstadoPlc): boolean {
  return cargaEnergizada(s, 0);
}

export function motorEnMarcha(s: EstadoPlc): boolean {
  return k1(s);
}

/** ¿El PLC está ejecutando el programa? */
export function ejecutando(s: EstadoPlc): boolean {
  return s.red && s.run;
}

export function faseActual(s: EstadoPlc): Fase {
  return FASES[s.fase] ?? 'lectura';
}

/** ¿Se puede rearmar -F2? Devuelve null si sí, o el motivo en español. */
export function motivoNoRearme(s: EstadoPlc): string | null {
  if (!s.f2.disparado) return '-F2 no está disparado.';
  if (s.f2.calor > EPS) return `-F2 aún está caliente: espera ${segundos(s.f2.calor * T_ENFRIAMIENTO_MS)} s para rearmarlo.`;
  return null;
}

/* ------------------------------------------------------------------ creación */

export interface OpcionesPlc {
  ejecucion?: Ejecucion;
}

export function crearPlc(op: OpcionesPlc = {}): EstadoPlc {
  const s: EstadoPlc = {
    t: 0,
    ejecucion: op.ejecucion ?? 'continua',
    run: true,
    red: true,
    pulsados: new Set(),
    vistos: new Set(),
    sobrecarga: false,
    cableadoS1: 'nc',
    instruccionS1: 'na',
    fallas: new Map(),
    imgE: [false, false, false],
    imgS: [false, false, false],
    rele: [false, false, false],
    soldado: [false, false, false],
    fase: 0,
    ciclos: 0,
    acum: 0,
    renglones: renglonesVacios(),
    f2: { calor: 0, disparado: false, rearmable: false },
    eventos: [],
    previo: { k1: false, h1: false, h2: false },
  };
  // Un ciclo inicial sin registro: la imagen y los renglones quedan coherentes con el reposo.
  for (let i = 0; i < FASES.length; i++) ejecutarFase(s, false);
  s.ciclos = 0;
  s.eventos = [];
  return s;
}

/* ------------------------------------------------------------------ ciclo de barrido */

function registrarCambios(s: EstadoPlc): void {
  const ahora = { k1: cargaEnergizada(s, 0), h1: cargaEnergizada(s, 1), h2: cargaEnergizada(s, 2) };
  const p = s.previo;
  if (ahora.k1 !== p.k1) {
    if (ahora.k1) evento(s, 'energiza', '-K1 energizado (A1-A2: 120 V): -M1 en marcha');
    else evento(s, 'desenergiza', '-K1 desenergizado: -M1 se detiene');
  }
  if (ahora.h1 !== p.h1) evento(s, ahora.h1 ? 'energiza' : 'desenergiza', `-H1 (verde, marcha) ${ahora.h1 ? 'encendida' : 'apagada'}`);
  if (ahora.h2 !== p.h2) evento(s, ahora.h2 ? 'energiza' : 'desenergiza', `-H2 (ámbar, falla) ${ahora.h2 ? 'encendida' : 'apagada'}`);
  s.previo = ahora;
}

/** Ejecuta la próxima fase del ciclo y avanza el cursor. `detalle`: registra la fase en los eventos. */
export function ejecutarFase(s: EstadoPlc, detalle = s.ejecucion !== 'continua'): void {
  if (!ejecutando(s)) return;
  const f = faseActual(s);
  const n = s.ciclos + 1;
  const e = s.imgE;
  const q = s.imgS;
  switch (f) {
    case 'lectura': {
      s.imgE = bornesEntrada(s);
      for (const p of s.pulsados) s.vistos.add(p);
      if (detalle) evento(s, 'fase', `Ciclo ${n} · ${NOMBRE_FASE[f]}: ${ENTRADAS.map((d, i) => `${d} = ${bit(s.imgE[i] ?? false)}`).join(', ')}`);
      break;
    }
    case 'renglon-1': {
      const v = [e[2] ?? false, e[0] ?? false, e[1] ?? false, q[0] ?? false];
      const c = [v[0] ?? false, s.instruccionS1 === 'na' ? (v[1] ?? false) : !(v[1] ?? false), v[2] ?? false, v[3] ?? false];
      const B = c[0] ?? false;
      const C = B && (c[1] ?? false);
      const D = C && ((c[2] ?? false) || (c[3] ?? false));
      q[0] = D;
      s.renglones[0] = { ejecutado: true, leidos: v, conducen: c, nodos: [true, B, C, D], bobina: D };
      if (detalle) evento(s, 'fase', `Ciclo ${n} · Renglón 1: %QX0.0 = ${bit(D)}`);
      break;
    }
    case 'renglon-2': {
      const v = q[0] ?? false;
      q[1] = v;
      s.renglones[1] = { ejecutado: true, leidos: [v], conducen: [v], nodos: [true, v], bobina: v };
      if (detalle) evento(s, 'fase', `Ciclo ${n} · Renglón 2: %QX0.1 = ${bit(v)}`);
      break;
    }
    case 'renglon-3': {
      const v = e[2] ?? false;
      q[2] = !v;
      s.renglones[2] = { ejecutado: true, leidos: [v], conducen: [!v], nodos: [true, !v], bobina: !v };
      if (detalle) evento(s, 'fase', `Ciclo ${n} · Renglón 3: %QX0.2 = ${bit(!v)}`);
      break;
    }
    case 'escritura': {
      s.rele = [...q];
      SALIDAS.forEach((d, i) => {
        if (s.rele[i] && s.fallas.get(d) === 'contacto-soldado' && !s.soldado[i]) {
          s.soldado[i] = true;
          evento(s, 'falla', `El contacto del relé de la salida ${d} queda pegado`);
        }
      });
      if (detalle) evento(s, 'fase', `Ciclo ${n} · ${NOMBRE_FASE[f]}: ${SALIDAS.map((d, i) => `${d} = ${bit(q[i] ?? false)}`).join(', ')}`);
      break;
    }
  }
  s.fase = (s.fase + 1) % FASES.length;
  if (s.fase === 0) s.ciclos++;
  registrarCambios(s);
}

/** Período de las fases según la ejecución (Infinity si el PLC no avanza solo). */
function periodoFase(s: EstadoPlc): number {
  if (!ejecutando(s)) return Infinity;
  if (s.ejecucion === 'continua') return T_CICLO_MS / FASES.length;
  if (s.ejecucion === 'lenta') return T_FASE_LENTA_MS;
  return Infinity;
}

/** Tasa de calentamiento de -F2 (fracción por ms; negativa = enfría). */
function tasaTermica(s: EstadoPlc): number {
  const marcha = motorEnMarcha(s);
  if (marcha && s.sobrecarga) return s.f2.disparado ? 0 : 1 / T_DISPARO_MS;
  return -1 / T_ENFRIAMIENTO_MS;
}

/** ms hasta el próximo cambio térmico (disparo o fin del enfriamiento), o Infinity. */
function hastaEventoTermico(s: EstadoPlc): number {
  const r = tasaTermica(s);
  if (r > 0) return (1 - s.f2.calor) / r;
  if (r < 0 && s.f2.disparado && !s.f2.rearmable) return s.f2.calor / -r;
  return Infinity;
}

function integrarTermico(s: EstadoPlc, h: number): void {
  if (h <= 0) return;
  const r = tasaTermica(s);
  s.f2.calor = Math.min(1, Math.max(0, s.f2.calor + r * h));
}

function eventoTermico(s: EstadoPlc): void {
  if (!s.f2.disparado && s.f2.calor >= 1 - EPS) {
    s.f2.calor = 1;
    s.f2.disparado = true;
    s.f2.rearmable = false;
    evento(s, 'dispara', '-F2 dispara por sobrecarga: su 95-96 abre y el borne %IX0.2 queda sin tensión');
    registrarCambios(s);
  } else if (s.f2.disparado && !s.f2.rearmable && s.f2.calor <= EPS) {
    s.f2.calor = 0;
    s.f2.rearmable = true;
    evento(s, 'info', '-F2 ya está frío: se puede rearmar');
  }
}

/** Avanza el tiempo simulado `ms`: fases del ciclo (continua o lenta) y calentamiento de -F2. */
export function avanzar(s: EstadoPlc, ms: number): void {
  let resto = Math.max(0, ms);
  let vueltas = 0;
  while (resto > EPS || vueltas === 0) {
    vueltas++;
    const per = periodoFase(s);
    const hastaFase = per === Infinity ? Infinity : Math.max(0, per - s.acum);
    const hastaTerm = hastaEventoTermico(s);
    const h = Math.min(resto, hastaFase, hastaTerm);
    integrarTermico(s, h);
    s.t += h;
    resto -= h;
    if (per !== Infinity) s.acum += h;
    if (hastaTerm <= h + EPS) eventoTermico(s);
    if (per !== Infinity && s.acum >= per - EPS) {
      s.acum = 0;
      ejecutarFase(s);
    }
    if (vueltas > 1e6) break; // salvaguarda: nunca debería ocurrir
  }
}

/** En ejecución continua, deja correr dos ciclos (20 ms) para que el PLC responda a un cambio. */
export function asentar(s: EstadoPlc): void {
  if (s.ejecucion === 'continua' && ejecutando(s)) avanzar(s, 2 * T_CICLO_MS);
}

/* ------------------------------------------------------------------ acciones */

export function pulsar(s: EstadoPlc, p: Pulsador): void {
  if (s.pulsados.has(p)) return;
  s.pulsados.add(p);
  s.vistos.delete(p);
  evento(s, 'info', `-${p} pulsado`);
}

export function soltar(s: EstadoPlc, p: Pulsador): void {
  if (!s.pulsados.has(p)) return;
  s.pulsados.delete(p);
  const visto = s.vistos.has(p) || s.ejecucion === 'continua';
  s.vistos.delete(p);
  evento(s, 'info', `-${p} soltado`);
  if (!visto && ejecutando(s)) evento(s, 'aviso', `-${p} se soltó antes de la lectura de entradas: el PLC no vio la pulsación`);
}

const NOMBRE_EJECUCION: Readonly<Record<Ejecucion, string>> = {
  continua: 'Ejecución continua (ciclo de 10 ms)',
  lenta: 'Ejecución lenta (0,8 s por fase)',
  paso: 'Ejecución paso a paso',
};

export function ponerEjecucion(s: EstadoPlc, e: Ejecucion): void {
  if (s.ejecucion === e) return;
  // Al salir de la ejecución continua se termina el ciclo en curso (dura 10 ms): la ejecución lenta
  // o paso a paso empieza siempre por la lectura de entradas.
  if (s.ejecucion === 'continua' && ejecutando(s)) while (s.fase !== 0) ejecutarFase(s, false);
  s.ejecucion = e;
  s.acum = 0;
  evento(s, 'info', NOMBRE_EJECUCION[e]);
}

export function ponerRun(s: EstadoPlc, on: boolean): void {
  if (s.run === on) return;
  s.run = on;
  s.fase = 0;
  s.acum = 0;
  if (!on) {
    s.imgS = [false, false, false];
    s.rele = [false, false, false];
    s.renglones = renglonesVacios();
    evento(s, 'info', 'PLC en STOP: no ejecuta el programa y pone todas las salidas en 0');
  } else {
    s.imgS = [false, false, false];
    evento(s, 'info', 'PLC en RUN: empieza el ciclo de barrido con las salidas en 0');
  }
  registrarCambios(s);
}

export function ponerRed(s: EstadoPlc, on: boolean): void {
  if (s.red === on) return;
  s.red = on;
  s.fase = 0;
  s.acum = 0;
  s.imgE = [false, false, false];
  s.imgS = [false, false, false];
  s.rele = [false, false, false];
  s.renglones = renglonesVacios();
  s.vistos.clear();
  evento(s, 'info', on ? 'Retorno de la red: el PLC arranca con la imagen de proceso en 0' : 'Corte de red: el PLC, la fuente de 24 V y el mando de 120 V quedan sin tensión');
  registrarCambios(s);
}

export function ponerSobrecarga(s: EstadoPlc, on: boolean): void {
  if (s.sobrecarga === on) return;
  s.sobrecarga = on;
  evento(s, 'info', on ? 'Sobrecarga mecánica aplicada al motor' : 'Sobrecarga mecánica retirada');
}

/** Rearma -F2. Devuelve el motivo si no se puede, o null. */
export function rearmarF2(s: EstadoPlc): string | null {
  const m = motivoNoRearme(s);
  if (m) return m;
  s.f2 = { calor: 0, disparado: false, rearmable: false };
  evento(s, 'info', '-F2 rearmado: su 95-96 vuelve a cerrar');
  registrarCambios(s);
  return null;
}

/**
 * Cablea -S1 con su NC 11-12 o su NA 13-14. Con `adaptar` (por defecto), el programa se ajusta para que
 * la máquina siga funcionando: NC → instrucción | | ; NA → instrucción |/|.
 */
export function cablearS1(s: EstadoPlc, c: Contacto, adaptar = true): void {
  if (s.cableadoS1 !== c) {
    s.cableadoS1 = c;
    evento(s, 'info', c === 'na' ? '-S1 cableado con su contacto NA 13-14' : '-S1 cableado con su contacto NC 11-12');
  }
  if (adaptar) ponerInstruccion(s, c === 'na' ? 'nc' : 'na');
}

export function ponerInstruccion(s: EstadoPlc, c: Contacto): void {
  if (s.instruccionS1 === c) return;
  s.instruccionS1 = c;
  evento(s, 'info', c === 'nc' ? 'Programa modificado: %IX0.0 ahora es un contacto NC |/| en el renglón 1' : 'Programa modificado: %IX0.0 ahora es un contacto NA | | en el renglón 1');
}

/* ------------------------------------------------------------------ fallas */

/** Objetivos y tipos de falla que entiende el modelo. */
export const FALLAS_VALIDAS: Readonly<Record<string, readonly TipoFalla[]>> = {
  '%IX0.0': ['cable-abierto'],
  '%IX0.1': ['cable-abierto'],
  '%IX0.2': ['cable-abierto'],
  '%QX0.0': ['cable-abierto', 'contacto-soldado'],
  '%QX0.1': ['cable-abierto', 'contacto-soldado'],
  '%QX0.2': ['cable-abierto', 'contacto-soldado'],
};

const ENTRE: Readonly<Record<Direccion, string>> = {
  '%IX0.0': '-S1 y la entrada %IX0.0',
  '%IX0.1': '-S2 y la entrada %IX0.1',
  '%IX0.2': '-F2 (96) y la entrada %IX0.2',
  '%QX0.0': 'la salida %QX0.0 y la bobina de -K1',
  '%QX0.1': 'la salida %QX0.1 y -H1',
  '%QX0.2': 'la salida %QX0.2 y -H2',
};

/** Nombre de una falla: «Cable roto entre -S1 y la entrada %IX0.0». */
export function describirFalla(objetivo: string, tipo: string): string {
  const d = objetivo as Direccion;
  if (tipo === 'cable-abierto' && d in ENTRE) return `Cable roto entre ${ENTRE[d]}`;
  if (tipo === 'contacto-soldado' && (SALIDAS as readonly string[]).includes(objetivo)) return `Relé de la salida ${objetivo} pegado (contacto soldado)`;
  return `${tipo} en ${objetivo}`;
}

/** null si la falla es válida; si no, el motivo. */
export function validarFalla(objetivo: string, tipo: string): string | null {
  const tipos = FALLAS_VALIDAS[objetivo];
  if (!tipos) return `El objetivo «${objetivo}» no existe en este simulador (usa %IX0.0…%IX0.2 o %QX0.0…%QX0.2).`;
  if (!(tipos as readonly string[]).includes(tipo)) return `La falla «${tipo}» no se puede aplicar a ${objetivo} (válidas: ${tipos.join(', ')}).`;
  return null;
}

export function ponerFalla(s: EstadoPlc, objetivo: string, tipo: TipoFalla): string | null {
  const err = validarFalla(objetivo, tipo);
  if (err) return err;
  s.fallas.set(objetivo, tipo);
  const i = (SALIDAS as readonly string[]).indexOf(objetivo);
  if (tipo === 'contacto-soldado' && i >= 0 && s.rele[i]) s.soldado[i] = true;
  const d = describirFalla(objetivo, tipo);
  evento(s, 'falla', `Falla: ${d.charAt(0).toLowerCase()}${d.slice(1)}`);
  registrarCambios(s);
  return null;
}

/** Quita la falla de un objetivo (o todas, con null). Un relé pegado se cambia por uno nuevo. */
export function quitarFalla(s: EstadoPlc, objetivo: string | null): string | null {
  if (objetivo !== null && !s.fallas.has(objetivo)) return `No hay ninguna falla activa en «${objetivo}».`;
  const lista = objetivo === null ? [...s.fallas.keys()] : [objetivo];
  for (const o of lista) {
    s.fallas.delete(o);
    const i = (SALIDAS as readonly string[]).indexOf(o);
    if (i >= 0) s.soldado[i] = false;
  }
  if (lista.length) evento(s, 'info', objetivo === null ? 'Fallas reparadas' : `Falla reparada en ${objetivo}`);
  registrarCambios(s);
  return null;
}

/* ------------------------------------------------------------------ paso a paso */

/** Ejecuta una fase (solo en ejecución paso a paso). Devuelve el motivo si no se puede. */
export function pasoManual(s: EstadoPlc): string | null {
  if (!ejecutando(s)) return s.red ? 'El PLC está en STOP: no ejecuta el programa.' : 'El PLC no tiene tensión.';
  if (s.ejecucion !== 'paso') return 'Elige la ejecución «paso a paso» para avanzar fase por fase.';
  ejecutarFase(s, true);
  return null;
}

/** Ejecuta las fases que faltan hasta terminar el ciclo (un ciclo entero si está al principio). */
export function completarCiclo(s: EstadoPlc): string | null {
  const err = pasoManual(s);
  if (err) return err;
  while (s.fase !== 0) ejecutarFase(s, true);
  return null;
}
