/**
 * Banco de diagnóstico (SIM-05): una sesión con una falla oculta. Puro y determinista (el tiempo
 * lo avanza quien lo usa con `avanzar`), así el custom element solo pinta y las pruebas lo
 * manejan sin navegador.
 *
 *   const b = new Banco(cfg); b.nueva({ semilla: '4821', nivel: 'basico' });
 *   b.interruptor(true); b.pulsar('S2'); b.medir('K1:A1', 'N', 'voltios', false); b.soltar('S2');
 *   b.diagnosticar('F3', 'fusible-fundido') → { tipo: 'correcto', informe }
 *
 * Reglas: el tablero arranca con -Q1 abierto; el óhmetro solo con -Q1 abierto, candado y ausencia
 * de tensión verificada (si no, −15); diagnóstico con el elemento correcto y otro modo −10, otro
 * elemento −20; cada pista −10; al acertar, −2 por medición más allá de la ruta experta + 2
 * (máximo −20). Un diagnóstico que no se distingue de la falla real midiendo (misma firma) cuenta
 * como correcto.
 */
import type { FaultKind, Faults, Inputs, Netlist } from '../../ladder/types.ts';
import { entradasIniciales, initialState, nextEventIn, PULSO_MS, puedeRearmar, rearmar, settle, step, view } from '../../ladder/engine.ts';
import type { EstadoSim, VistaSim } from '../../ladder/engine.ts';
import { describirFalla, elegirFalla, validarFalla } from '../../ladder/faults.ts';
import { AVISO_OHMETRO_CON_TENSION } from '../../ladder/probe.ts';
import { firma, planFirma } from './firma.ts';
import type { PlanFirma } from './firma.ts';
import { estadoManual, leer } from './medicion.ts';
import type { Tablero } from './medicion.ts';
import { clavePar, interruptorDe, nombreCorto } from './puntos.ts';
import { cumple, textoCondicion } from './situacion.ts';
import type { Condicion, ConfigBanco, Descuento, FallaBanco, Informe, Instantanea, Medida, ModoMedida, Nivel, PasoRuta, Resultado, Veredicto } from './tipos.ts';

export const PUNTOS_INICIALES = 100;
export const COSTO = Object.freeze({ ohmetro: 15, elemento: 10, incorrecto: 20, pista: 10, porMedicion: 2, maxMediciones: 20 });
/** Mediciones de margen sobre la ruta experta antes de descontar. */
export const HOLGURA = 2;

export const AVISO_FANTASMA =
  'Lectura intermedia: ni 0 V ni 120 V. Con un voltímetro de alta impedancia puede ser tensión fantasma en un conductor suelto; repítela con LoZ.';

interface Entradas {
  pressed: Set<string>;
  latched: Set<string>;
  breakersOn: Set<string>;
  supplyOn: boolean;
  lostPhases: Set<'L1' | 'L2' | 'L3'>;
  overloadCondition: boolean;
}

export interface ResultadoMedida {
  medida: Medida | null;
  aviso: string;
}

const EN_MARCHA = new Set(['marcha', 'adelante', 'atras', 'estrella', 'triangulo', 'dos-fases']);

function dispositivo(objetivo: string): string {
  return objetivo.startsWith('{') ? objetivo : (objetivo.split(':')[0] ?? objetivo);
}

export class Banco {
  readonly cfg: ConfigBanco;
  private readonly plan: PlanFirma;
  falla!: FallaBanco;
  semilla = '';
  nivel: Nivel | '' = '';
  /** Netlist que se simula: la principal o, en un error de cableado, la realmente cableada. */
  n!: Netlist;
  faults: Faults = {};
  s!: EstadoSim;
  inp!: Entradas;
  candado = false;
  verificado = false;
  readonly manual = new Set<string>();
  medidas: Medida[] = [];
  descuentos: Descuento[] = [];
  intentos = 0;
  resuelto = false;
  revelada = false;
  private pulsos = new Map<string, number>();
  private firmaReal: string | null = null;
  private final: Informe | null = null;

  constructor(cfg: ConfigBanco) {
    this.cfg = cfg;
    this.plan = planFirma(cfg.principal);
  }

  /* ---------------------------------------------------------------- sesión */

  /** Elige la falla (por id o con la semilla y el nivel) y deja el tablero como lo encuentra el técnico: -Q1 abierto. */
  nueva(op: { semilla: string; nivel?: Nivel | ''; fallaId?: string | null }): FallaBanco | null {
    const id = op.fallaId?.toLowerCase();
    const f =
      (id ? this.cfg.fallas.find((x) => x.id.toLowerCase() === id) : undefined) ??
      elegirFalla(this.cfg.fallas, op.semilla, op.nivel || undefined) ??
      elegirFalla(this.cfg.fallas, op.semilla);
    if (!f) return null;
    this.falla = f;
    this.semilla = op.semilla;
    this.nivel = op.nivel ?? '';
    const cableado = f.cableado !== undefined ? this.cfg.cableados[f.cableado] : undefined;
    this.n = cableado ?? this.cfg.principal;
    this.faults = cableado ? {} : Object.freeze({ [f.objetivo]: f.tipo });
    this.medidas = [];
    this.descuentos = [];
    this.intentos = 0;
    this.resuelto = false;
    this.revelada = false;
    this.firmaReal = null;
    this.final = null;
    this.reiniciarTablero();
    return f;
  }

  /** Vuelve el tablero al estado inicial (-Q1 abierto, nada pulsado, sin candado). No toca mediciones ni puntos. */
  reiniciarTablero(): void {
    this.inp = this.entradas(false);
    this.candado = false;
    this.verificado = false;
    this.manual.clear();
    this.pulsos.clear();
    this.s = settle(this.n, initialState(this.n), this.inp as Inputs, this.faults);
  }

  private entradas(q1: boolean, pulsados: readonly string[] = []): Entradas {
    const b = entradasIniciales(this.n);
    const q = this.q;
    return {
      pressed: new Set(pulsados),
      latched: new Set(),
      breakersOn: new Set([...b.breakersOn].filter((x) => q1 || x !== q)),
      supplyOn: true,
      lostPhases: new Set(),
      overloadCondition: false,
    };
  }

  get q(): string {
    return interruptorDe(this.n ?? this.cfg.principal) ?? 'Q1';
  }

  get ruta(): readonly PasoRuta[] {
    return this.cfg.rutas[this.falla.id] ?? [];
  }

  /** En nivel avanzado, un conductor flotante da tensión fantasma con el voltímetro de alta impedancia. */
  get fantasma(): boolean {
    return this.falla.nivel === 'avanzado';
  }

  get puntos(): number {
    if (this.revelada) return 0;
    return Math.max(0, PUNTOS_INICIALES - this.descuentos.reduce((a, d) => a + d.puntos, 0));
  }

  get q1Cerrado(): boolean {
    return this.inp.breakersOn.has(this.q);
  }

  /* ---------------------------------------------------------------- estado */

  tablero(): Tablero {
    return { n: this.n, s: this.s, inputs: this.inp as Inputs, faults: this.faults, manual: [...this.manual] };
  }

  vista(): VistaSim {
    return view(this.n, estadoManual(this.s, [...this.manual]), this.inp as Inputs, this.faults);
  }

  instantanea(): Instantanea {
    return {
      pulsados: [...this.inp.pressed].sort(),
      energizados: Object.entries(this.s.coils).filter(([, on]) => on).map(([k]) => k).sort(),
      q1: this.q1Cerrado,
      bloqueo: this.candado && this.verificado,
      manual: [...this.manual].sort(),
    };
  }

  /** Pulsadores que se ven hundidos: los pulsados y los trabados por la falla (eso se ve en el tablero). */
  hundidos(): Set<string> {
    const r = new Set(this.inp.pressed);
    for (const [obj, k] of Object.entries(this.faults)) if (k === 'pulsador-trabado' && !obj.includes(':')) r.add(obj);
    return r;
  }

  /** ¿Hay algo que evolucione con el tiempo (pulsos, temporizadores, motor acelerando, térmico)? */
  ocupado(): boolean {
    if (this.pulsos.size) return true;
    if (nextEventIn(this.n, this.s, this.inp as Inputs, this.faults) !== null) return true;
    const pot = view(this.n, this.s, this.inp as Inputs, this.faults).potencia;
    if (pot && Math.abs(pot.velocidad - pot.velObjetivo * (EN_MARCHA.has(pot.etapa) ? 1 : 0)) > 0.002) return true;
    return Object.values(this.s.overloads).some((o) => o.heat > 0.001 && !o.tripped);
  }

  /* ---------------------------------------------------------------- operación */

  private asentar(): void {
    this.s = settle(this.n, this.s, this.inp as Inputs, this.faults);
  }

  pulsar(dev: string): boolean {
    if (this.inp.pressed.has(dev)) return false;
    this.inp.pressed.add(dev);
    this.asentar();
    return true;
  }

  soltar(dev: string): boolean {
    if (!this.inp.pressed.has(dev)) return false;
    this.inp.pressed.delete(dev);
    this.pulsos.delete(dev);
    this.asentar();
    return true;
  }

  /** Pulsación breve (300 ms de tiempo simulado): la suelta `avanzar`. */
  pulso(dev: string): void {
    if (this.pulsar(dev)) this.pulsos.set(dev, this.s.t + PULSO_MS);
  }

  /** Avanza el tiempo de simulación (ms), soltando a tiempo los pulsos breves. */
  avanzar(ms: number): void {
    let resto = Math.max(0, ms);
    for (let vueltas = 0; resto > 1e-6 && vueltas < 100; vueltas++) {
      let lim = Infinity;
      for (const t of this.pulsos.values()) lim = Math.min(lim, t);
      const h = lim - this.s.t < resto ? Math.max(0, lim - this.s.t) : resto;
      this.s = step(this.n, this.s, this.inp as Inputs, this.faults, h);
      resto -= h;
      for (const [dev, fin] of [...this.pulsos]) if (this.s.t >= fin - 1e-6) this.soltar(dev);
    }
  }

  interruptor(cerrar: boolean): Resultado {
    const q = this.q;
    if (cerrar && this.candado) return { ok: false, mensaje: `-${q} tiene candado y etiqueta: retíralos antes de cerrarlo.` };
    if (cerrar === this.q1Cerrado) return { ok: true, mensaje: '' };
    if (cerrar) {
      this.inp.breakersOn.add(q);
      this.verificado = false;
    } else this.inp.breakersOn.delete(q);
    this.asentar();
    return { ok: true, mensaje: cerrar ? `-${q} cerrado (palanca en I): el tablero tiene tensión` : `-${q} abierto (palanca en 0)` };
  }

  rearmar(dev: string): Resultado {
    if (this.faults[dev] === 'termico-disparado') {
      return { ok: false, mensaje: `-${dev} vuelve a disparar en cuanto lo rearmas: la causa sigue ahí. Antes de insistir, mide y busca por qué disparó.` };
    }
    const r = puedeRearmar(this.n, this.s, dev, this.faults);
    if (!r.ok) return { ok: false, mensaje: r.motivo };
    this.s = rearmar(this.n, this.s, dev, this.faults);
    this.asentar();
    return { ok: true, mensaje: `-${dev} rearmado` };
  }

  colocarCandado(): Resultado {
    const q = this.q;
    if (this.q1Cerrado) return { ok: false, mensaje: `Primero abre -${q}: la palanca tiene que estar en 0 para colocar el candado.` };
    if (this.candado) return { ok: true, mensaje: '' };
    this.candado = true;
    return { ok: true, mensaje: `Candado y etiqueta colocados en -${q}` };
  }

  verificarAusencia(): Resultado {
    if (!this.candado) return { ok: false, mensaje: 'Coloca primero el candado y la etiqueta en -' + this.q + '.' };
    const t = this.tablero();
    const q = this.q;
    const lect = [
      leer(t, 'L1', 'N', { modo: 'voltios' }),
      leer(t, `pot:L1:${q}`, `pot:L2:${q}`, { modo: 'voltios' }),
      leer(t, `pot:L2:${q}`, `pot:L3:${q}`, { modo: 'voltios' }),
      leer(t, `pot:L3:${q}`, `pot:L1:${q}`, { modo: 'voltios' }),
    ];
    this.verificado = lect.every((l) => (l.volts ?? 0) === 0);
    if (!this.verificado) return { ok: false, mensaje: `¡Hay tensión! (${lect.map((l) => l.lectura).join(', ')}). No sigas: revisa qué no quedó abierto.` };
    return {
      ok: true,
      mensaje: `Ausencia de tensión verificada: L1–N = 0 V y 0 V entre las fases a la salida de -${q}. Probaste el instrumento en una fuente conocida antes y después (vivo–muerto–vivo).`,
    };
  }

  retirarCandado(): Resultado {
    if (!this.candado) return { ok: true, mensaje: '' };
    this.candado = false;
    this.verificado = false;
    this.manual.clear();
    return { ok: true, mensaje: `Candado y etiqueta retirados de -${this.q}` };
  }

  /** Acciona a mano el portacontactos de un contactor (solo bajo bloqueo) para probar sus contactos con el óhmetro. */
  accionarManual(dev: string, on: boolean): Resultado {
    if (on && !(this.candado && this.verificado)) {
      return { ok: false, mensaje: 'Solo bajo bloqueo: abre -' + this.q + ', coloca el candado y verifica la ausencia de tensión.' };
    }
    if (on) this.manual.add(dev);
    else this.manual.delete(dev);
    return { ok: true, mensaje: on ? `-${dev} accionado a mano (sin tensión, con herramienta aislada)` : `-${dev} vuelve a reposo` };
  }

  /* ---------------------------------------------------------------- multímetro */

  medir(roja: string, negra: string, modo: ModoMedida, loz: boolean): ResultadoMedida {
    if (!roja || !negra || roja === negra) return { medida: null, aviso: 'Pon las dos puntas en puntos distintos.' };
    if (modo === 'ohmios' && !(this.candado && this.verificado)) {
      const conTension = view(this.n, this.s, this.inp as Inputs, this.faults).fuente;
      if (!this.resuelto) this.descuentos.push({ motivo: conTension ? 'Óhmetro con el circuito energizado' : 'Óhmetro sin bloqueo ni verificación', puntos: COSTO.ohmetro });
      const aviso = conTension
        ? AVISO_OHMETRO_CON_TENSION
        : `Antes de medir resistencia, coloca el candado en -${this.q} y verifica la ausencia de tensión: la red puede volver en cualquier momento.`;
      return { medida: null, aviso: `${aviso} (−${COSTO.ohmetro} puntos)` };
    }
    const l = leer(this.tablero(), roja, negra, { modo, fantasma: this.fantasma, loz });
    if (l.error) return { medida: null, aviso: l.error };
    const en = this.instantanea();
    const conLoz = modo === 'voltios' && loz;
    const clave = this.claveMedida(roja, negra, modo, conLoz, en);
    const repetida = this.medidas.some((m) => this.claveMedida(m.roja, m.negra, m.modo, m.loz, m.en) === clave);
    const aviso = l.fantasma ? AVISO_FANTASMA : '';
    const medida: Medida = {
      n: this.medidas.length + 1,
      t: this.s.t,
      roja,
      negra,
      modo,
      loz: conLoz,
      lectura: l.lectura,
      volts: l.volts,
      ohmios: l.ohmios,
      en,
      repetida,
      ...(aviso ? { aviso } : {}),
    };
    this.medidas.push(medida);
    return { medida, aviso };
  }

  private claveMedida(roja: string, negra: string, modo: ModoMedida, loz: boolean, en: Instantanea): string {
    return `${modo}|${loz}|${clavePar(this.n, roja, negra)}|${JSON.stringify(en)}`;
  }

  /* ---------------------------------------------------------------- ruta experta */

  /** Para cada paso de la ruta, el número de tu medición que lo cumple (mismos puntos, función y situación) o null. */
  emparejar(): (number | null)[] {
    const usadas = new Set<number>();
    return this.ruta.map((p) => {
      const clave = clavePar(this.n, p.roja, p.negra);
      const m = this.medidas.find(
        (x) => !usadas.has(x.n) && x.modo === (p.modo ?? 'voltios') && (!p.loz || x.loz) && clavePar(this.n, x.roja, x.negra) === clave && cumple(p.en, x.en),
      );
      if (!m) return null;
      usadas.add(m.n);
      return m.n;
    });
  }

  /** Lleva un tablero nuevo (con la misma falla) a la situación de un paso y lee lo que marcaría el multímetro. */
  lecturaPaso(p: PasoRuta): { lectura: string; en: Instantanea } {
    return lecturaEn(this.cfg, this.falla, p);
  }

  /** Tablero de referencia: el mismo circuito sin ninguna falla (para comparar lecturas con uno sano). */
  quitarFalla(): void {
    this.n = this.cfg.principal;
    this.faults = {};
    this.firmaReal = null;
    this.reiniciarTablero();
  }

  /** Siguiente paso de la ruta que todavía no hiciste (−10 puntos). null si el caso está cerrado. */
  pista(): string | null {
    if (this.resuelto) return null;
    const i = this.emparejar().findIndex((x) => x === null);
    const p = this.ruta[i];
    if (!p) return 'Ya hiciste las mediciones de la ruta experta: compara las lecturas con lo que debería marcar un circuito sano y decide.';
    this.descuentos.push({ motivo: 'Pista', puntos: COSTO.pista });
    const que = p.modo === 'ohmios' ? 'resistencia' : `tensión${p.loz ? ' (con LoZ)' : ''}`;
    return `Mide ${que} entre ${nombreCorto(p.roja)} y ${nombreCorto(p.negra)}, ${textoCondicion(p.en)}.`;
  }

  /* ---------------------------------------------------------------- diagnóstico */

  /** ¿La falla propuesta se comporta igual que la real en todo lo que se puede ver y medir? */
  equivalente(objetivo: string, tipo: FaultKind): boolean {
    if (validarFalla(this.cfg.principal, objetivo, tipo)) return false;
    this.firmaReal ??= firma(this.n, this.faults, this.plan);
    return firma(this.cfg.principal, { [objetivo]: tipo }, this.plan) === this.firmaReal;
  }

  /** `valor` = opción del formulario (ConfigBanco.opciones). */
  diagnosticar(valor: string, tipo: FaultKind | ''): Veredicto {
    if (this.resuelto) return { tipo: 'cerrado', mensaje: 'Este caso ya está cerrado: pide otra avería.' };
    const op = this.cfg.opciones.find((o) => o.valor === valor);
    if (!op || !tipo) return { tipo: 'incompleto', mensaje: 'Elige el elemento y el modo de falla.' };
    this.intentos++;
    const f = this.falla;
    if (op.objetivo === f.objetivo && tipo === f.tipo) return { tipo: 'correcto', equivalente: false, informe: this.cerrar(true, false) };
    if (this.equivalente(op.objetivo, tipo)) return { tipo: 'correcto', equivalente: true, informe: this.cerrar(true, true) };
    const propuesta = describirFalla(op.objetivo, tipo);
    if (dispositivo(op.objetivo) === dispositivo(f.objetivo)) {
      this.descuentos.push({ motivo: 'Diagnóstico con el aparato correcto, pero otra falla', puntos: COSTO.elemento });
      return { tipo: 'elemento', mensaje: `Vas bien: el aparato es el correcto, pero «${propuesta}» no explica todas tus lecturas. Revisa la parte o el modo de falla (−${COSTO.elemento} puntos).` };
    }
    this.descuentos.push({ motivo: 'Diagnóstico incorrecto', puntos: COSTO.incorrecto });
    return { tipo: 'incorrecto', mensaje: `No es «${propuesta}»: con esa falla, el tablero no se comportaría así. Mide antes de cambiar piezas (−${COSTO.incorrecto} puntos).` };
  }

  /** Te rindes: muestra la solución (puntuación 0). */
  revelar(): Informe {
    if (this.final) return this.final;
    this.revelada = true;
    return this.cerrar(false, false);
  }

  get informe(): Informe | null {
    return this.final;
  }

  private cerrar(acierto: boolean, equivalente: boolean): Informe {
    this.resuelto = true;
    const expertas = this.ruta.length;
    const extra = Math.max(0, this.medidas.length - (expertas + HOLGURA));
    if (acierto && extra > 0) {
      this.descuentos.push({ motivo: `${extra} medicion${extra === 1 ? '' : 'es'} de más sobre la ruta experta`, puntos: Math.min(COSTO.maxMediciones, extra * COSTO.porMedicion) });
    }
    const pares = this.emparejar();
    this.final = {
      falla: this.falla,
      acierto,
      equivalente,
      mediciones: this.medidas.length,
      expertas,
      ruta: this.ruta.map((p, i) => ({ paso: p, situacion: textoCondicion(p.en), lectura: this.lecturaPaso(p).lectura, tuya: pares[i] ?? null })),
      repetidas: this.medidas.filter((m) => m.repetida).length,
      puntos: this.puntos,
      descuentos: [...this.descuentos],
    };
    return this.final;
  }
}

/** Lectura de un paso de ruta en un tablero nuevo con esa falla (o sano, con `null`). */
export function lecturaEn(cfg: ConfigBanco, falla: FallaBanco | null, p: PasoRuta): { lectura: string; en: Instantanea } {
  const b = new Banco(cfg);
  const ref = falla ?? cfg.fallas[0];
  if (!ref || !b.nueva({ semilla: '0', fallaId: ref.id })) return { lectura: '—', en: { pulsados: [], energizados: [], q1: false, bloqueo: false, manual: [] } };
  if (!falla) b.quitarFalla();
  alcanzar(b, p.en);
  const l = leer(b.tablero(), p.roja, p.negra, { modo: p.modo ?? 'voltios', fantasma: b.fantasma, loz: p.loz === true });
  return { lectura: l.error ? '—' : l.lectura, en: b.instantanea() };
}

/** Botón de marcha del circuito: el pulsador con rótulo «Marcha» (o el primero que no sea de paro). */
function botonMarcha(n: Netlist): string | undefined {
  const ps = Object.entries(n.devices).filter(([, d]) => d.kind === 'pulsador');
  return (ps.find(([, d]) => /marcha|arranque/i.test(d.label ?? '')) ?? ps.find(([, d]) => !/paro/i.test(d.label ?? '')))?.[0];
}

/** Lleva el banco a la situación de una condición de la ruta (para calcular la lectura del paso). */
export function alcanzar(b: Banco, c: Condicion): void {
  if (c.bloqueo) {
    b.interruptor(false);
    b.colocarCandado();
    b.verificarAusencia();
    for (const m of c.manual ?? []) b.accionarManual(m, true);
    return;
  }
  b.interruptor(true);
  b.avanzar(500);
  const faltan = (c.energizados ?? []).some((e) => b.s.coils[e] !== true);
  const marcha = botonMarcha(b.n);
  if (faltan && marcha) {
    b.pulso(marcha);
    b.avanzar(800);
  }
  for (const p of c.pulsados ?? []) b.pulsar(p);
}
