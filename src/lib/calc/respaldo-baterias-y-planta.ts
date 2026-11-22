/**
 * C11 «Respaldo con baterías y planta» — lógica pura (Node y navegador, sin dependencias externas).
 *
 * A partir de una lista de cargas (cantidad, W, FP, horas de uso y si es motor) calcula:
 *   Energía del corte          E   = Σ n · P · h                                   (Wh)
 *   Banco de baterías          C   = E / (V_banco · DoD · η)                        (Ah)
 *   Baterías (opcional)        serie = V_banco / V_bat;  paralelo = ⌈C / Ah_bat⌉
 *   Corriente de la batería    I   = P_total / (V_banco · η)                        (A, a plena carga)
 *   Potencia en marcha         S   = Σ n · P / FP                                   (VA; todas a la vez)
 *   Arranque de un motor       S_LR = kVA/HP (letra de código, Tabla 430.7(B)) · HP  (máximo del rango)
 *                              sin letra: S_LR = k · P / FP  (k por defecto 6)
 *   Demanda al arrancar        S_a = S − S_motor + S_LR   (el motor mayor arranca con todo lo demás encendido)
 *   Inversor                   ≥ máx(1,25 · S;  S_a / sobrecarga)
 *   Planta (grupo electrógeno) ≥ máx(1,25 · S;  S_LR · X'd · (1 − d) / d)
 *   Caída transitoria          ΔV = X'd · S_LR / (S_planta + X'd · S_LR)
 *
 * El 1,25 (cargar el equipo a no más de 80 %), la sobrecarga del inversor (2 veces), la reactancia X'd (0,20)
 * y la caída admisible (30 %) son valores típicos que dependen del fabricante: la página los marca con
 * <Revision tipo="fabricante">. La letra de código sale de src/data/tablas/cen-430-7-b.json, que el componente
 * (o la prueba) importa y pasa por `prepararDatos()`: este módulo no importa JSON.
 *
 * Unidades de la API: potencias en W y VA (kVA solo para mostrar), energía en Wh, tensiones en V,
 * DoD, η y caída admisible en % (50 = 50 %), X'd en por unidad (0,20), sobrecarga en veces la nominal.
 */
import { formatearNumero, leerNumero } from '../markdown/numeros.ts';

/* ------------------------------------------------------------------ tabla usada */

/** Tabla de src/data/tablas que usa la calculadora (riesgo medio: no va en el frontmatter `tablas`). */
export const TABLA_C11 = 'cen-430-7-b';

/** Subconjunto del esquema de tabla (src/lib/content/schemas.ts → tablaSchema) que hace falta aquí. */
export interface TablaFuente {
  id: string;
  seccion?: string | undefined;
  columnas: readonly { id: string; titulo?: string | undefined; unidad?: string | undefined }[];
  filas: readonly Readonly<Record<string, string | number | null>>[];
  verificado: boolean;
}

export interface LetraCodigo {
  letra: string;
  /** kVA por HP con rotor bloqueado, mínimo del rango. */
  min: number;
  /** Máximo del rango; null en la última letra («en adelante»). */
  max: number | null;
}

/** Datos compactos que viajan al navegador. */
export interface DatosC11 {
  seccion: string;
  verificado: boolean;
  letras: LetraCodigo[];
}

export function prepararDatos(t: TablaFuente): DatosC11 {
  if (!t || t.id !== TABLA_C11) throw new Error(`Se esperaba la tabla ${TABLA_C11}`);
  const num = (v: string | number | null | undefined): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const letras = t.filas.map((f) => {
    const letra = String(f['letra'] ?? '').trim();
    const min = num(f['kva_hp_min']);
    if (!letra || min === null) throw new Error(`${TABLA_C11}: fila sin «letra» o «kva_hp_min»`);
    return { letra, min, max: num(f['kva_hp_max']) };
  });
  if (!letras.length) throw new Error(`${TABLA_C11}: sin filas`);
  return { seccion: t.seccion ?? 'Tabla 430.7(B)', verificado: t.verificado === true, letras };
}

/** kVA por HP que se usa para dimensionar: el máximo del rango (o el mínimo de la última letra, sin máximo). */
export function kvaPorHp(datos: DatosC11, letra: string): { valor: number; sinMaximo: boolean } | null {
  const f = datos.letras.find((l) => l.letra === letra.trim().toUpperCase());
  if (!f) return null;
  return f.max === null ? { valor: f.min, sinMaximo: true } : { valor: f.max, sinMaximo: false };
}

/* ------------------------------------------------------------------ constantes (práctica y fabricante) */

/** Cargar el inversor y la planta a no más de 80 % en marcha continua: 1 / 0,8 = 1,25. */
export const MARGEN_CONTINUO = 1.25;
/** Sobrecarga típica de un inversor durante unos segundos (veces su potencia nominal), según el fabricante. */
export const SOBRECARGA_DEFECTO = 2;
/** Reactancia transitoria típica del alternador (por unidad), según el fabricante. */
export const XD_DEFECTO = 0.2;
/** Caída de tensión transitoria admisible al arrancar el motor (%). */
export const CAIDA_DEFECTO = 30;
/** Rendimiento típico del inversor (%). */
export const ETA_DEFECTO = 90;
/** Corriente de arranque / corriente en marcha cuando no se conoce la letra de código. */
export const MULTIPLICADOR_DEFECTO = 6;
/** FP supuesto si se deja vacío. */
export const FP_GENERAL = 1;
export const FP_MOTOR = 0.8;
/** 1 HP = 745,7 W. */
export const W_POR_HP = 745.7;

const NBSP = ' ';

/* ------------------------------------------------------------------ tipos */

export type CampoGlobal = 'autonomia' | 'tension' | 'dod' | 'eta' | 'bateriaV' | 'bateriaAh' | 'sobrecarga' | 'xd' | 'caida';
export type CampoCarga = 'cantidad' | 'potencia' | 'fp' | 'horas' | 'hp' | 'letra' | 'multiplicador';
/** Clave de un campo: global («dod») o de una carga («carga.2.potencia», índice desde 0). */
export type ClaveCampo = CampoGlobal | `carga.${number}.${CampoCarga}` | 'cargas';

export interface CargaEntrada {
  nombre?: string | undefined;
  /** Unidades iguales (defecto 1). */
  cantidad?: number | undefined;
  /** Potencia eléctrica de cada unidad (W). Obligatoria. */
  potencia?: number | undefined;
  /** Factor de potencia (defecto 1; en motores 0,8). */
  fp?: number | undefined;
  /** Horas de uso durante el corte (defecto: toda la autonomía). */
  horas?: number | undefined;
  motor?: boolean | undefined;
  /** Potencia de placa del motor (HP). Obligatoria si es motor. */
  hp?: number | undefined;
  /** Letra de código de la placa (A…V). Vacía: se usa `multiplicador`. */
  letra?: string | undefined;
  /** Corriente de arranque / en marcha, si no hay letra (defecto 6). */
  multiplicador?: number | undefined;
}

export interface EntradaC11 {
  cargas: CargaEntrada[];
  /** Horas que debe durar el respaldo (h). Obligatoria. */
  autonomia?: number | undefined;
  /** Tensión del banco de baterías (V). Obligatoria. */
  tension?: number | undefined;
  /** Profundidad de descarga admitida (%). Obligatoria. */
  dod?: number | undefined;
  /** Rendimiento del inversor (%; defecto 90). */
  eta?: number | undefined;
  /** Tensión de cada batería (V), para contarlas. */
  bateriaV?: number | undefined;
  /** Capacidad de cada batería (Ah), para contarlas. */
  bateriaAh?: number | undefined;
  /** Sobrecarga admisible del inversor durante el arranque (veces; defecto 2). */
  sobrecarga?: number | undefined;
  /** Reactancia transitoria del alternador X'd (por unidad; defecto 0,20). */
  xd?: number | undefined;
  /** Caída de tensión transitoria admisible al arrancar (%; defecto 30). */
  caida?: number | undefined;
}

export interface MotorCalculado {
  hp: number;
  metodo: 'letra' | 'multiplicador';
  letra?: string | undefined;
  /** kVA/HP usado (método «letra»). */
  kvaHp?: number | undefined;
  /** La letra no tiene máximo (se usó el mínimo del rango). */
  sinMaximo?: boolean | undefined;
  /** Multiplicador usado (método «multiplicador»). */
  multiplicador?: number | undefined;
  /** Potencia aparente de UNA unidad en marcha (VA). */
  sMarchaUnidad: number;
  /** Potencia aparente de UNA unidad con rotor bloqueado (VA). */
  sArranque: number;
}

export interface CargaCalculada {
  indice: number;
  nombre: string;
  cantidad: number;
  potencia: number;
  fp: number;
  fpSupuesto: boolean;
  horas: number;
  horasSupuestas: boolean;
  /** n · P · h (Wh). */
  energia: number;
  /** n · P (W). */
  pTotal: number;
  /** n · P / FP (VA). */
  sTotal: number;
  motor?: MotorCalculado | undefined;
}

export interface PasoCalculo {
  titulo: string;
  /** HTML corto y seguro (solo <i>, <sub>, <strong>, <br>): lo genera esta biblioteca; los nombres van escapados. */
  html: string;
  /** HTML corto y seguro, como `html`. */
  nota?: string | undefined;
  /** El paso usa un valor de la Tabla 430.7(B). */
  tabla?: boolean | undefined;
}

export interface ResultadoC11 {
  ok: true;
  cargas: CargaCalculada[];
  autonomia: number;
  tension: number;
  /** Fracciones (0,5 = 50 %). */
  dod: number;
  eta: number;
  etaSupuesto: boolean;
  /** Energía del corte (Wh). */
  energia: number;
  /** Capacidad mínima del banco (Ah). */
  capacidad: number;
  baterias?: { serie: number; paralelo: number; total: number; ah: number; v: number } | undefined;
  /** Corriente de la batería con todas las cargas en marcha (A). */
  corrienteBateria: number;
  /** Potencia activa en marcha (W). */
  potencia: number;
  /** Potencia aparente en marcha (VA). */
  sMarcha: number;
  /** Motor con mayor potencia de arranque (una unidad). */
  motorMayor?: { indice: number; nombre: string; motor: MotorCalculado } | undefined;
  /** Demanda en el arranque del motor mayor (VA); sin motores, = sMarcha. */
  sArranque: number;
  inversor: { continuo: number; porArranque?: number | undefined; sobrecarga: number; recomendado: number; manda: 'continuo' | 'arranque' };
  planta: {
    /** Todo en VA. */
    continuo: number;
    porArranque?: number | undefined;
    recomendada: number;
    manda: 'continuo' | 'arranque';
    xd: number;
    /** Caída admisible (fracción). */
    caida: number;
    /** Caída estimada con la planta recomendada (fracción). */
    caidaEstimada?: number | undefined;
  };
  /** Algún resultado depende de la Tabla 430.7(B). */
  usaTabla: boolean;
  pasos: PasoCalculo[];
  avisos: string[];
}

export interface FalloC11 {
  ok: false;
  errores: Partial<Record<ClaveCampo, string>>;
  faltan: ClaveCampo[];
}

/* ------------------------------------------------------------------ fórmulas */

/** Energía de una carga: n · P · h (Wh). */
export const energiaCarga = (n: number, P: number, h: number): number => n * P * h;

/** Capacidad del banco: C = E / (V · DoD · η), con DoD y η en fracción (Ah). */
export function capacidadBanco(E: number, V: number, dod: number, eta: number): number {
  if (!(V > 0 && dod > 0 && eta > 0)) throw new RangeError('V, DoD y η deben ser mayores que cero');
  return E / (V * dod * eta);
}

/** Baterías en serie y ramas en paralelo para formar el banco. null si V_banco no es múltiplo de V_bat. */
export function contarBaterias(Vbanco: number, C: number, Vbat: number, Ahbat: number): { serie: number; paralelo: number; total: number } | null {
  const s = Vbanco / Vbat;
  const serie = Math.round(s);
  if (serie < 1 || Math.abs(s - serie) > 1e-6) return null;
  const paralelo = Math.max(1, Math.ceil(C / Ahbat - 1e-9));
  return { serie, paralelo, total: serie * paralelo };
}

/** Potencia de arranque (rotor bloqueado) de un motor con letra de código: kVA/HP · HP (VA). */
export const arranquePorLetra = (kvaHp: number, hp: number): number => kvaHp * hp * 1000;

/** Planta mínima para que la caída transitoria no pase de d: S_LR · X'd · (1 − d) / d (VA). */
export function plantaPorCaida(sLR: number, xd: number, d: number): number {
  if (!(d > 0 && d < 1)) throw new RangeError('La caída admisible debe estar entre 0 y 1');
  return (sLR * xd * (1 - d)) / d;
}

/** Caída transitoria estimada: X'd · S_LR / (S_planta + X'd · S_LR) (fracción). */
export const caidaTransitoria = (sLR: number, xd: number, sPlanta: number): number => (xd * sLR) / (sPlanta + xd * sLR);

/* ------------------------------------------------------------------ lectura y formato */

/** Lee un campo del formulario: undefined si está vacío, null si no es un número. */
export function leerCampo(texto: string): number | null | undefined {
  if (texto.trim() === '') return undefined;
  return leerNumero(texto);
}

/** Número con coma decimal y d decimales fijos. */
export const fijo = (x: number, d: number): string => formatearNumero(x, { decimales: d });

/** Hasta n cifras significativas, sin ceros sobrantes («194,4», «8,99», «2100»). */
export function cifras(x: number, n = 4): string {
  if (x === 0 || !Number.isFinite(x)) return formatearNumero(x);
  const d = Math.max(0, n - 1 - Math.floor(Math.log10(Math.abs(x))));
  return formatearNumero(Number(x.toFixed(d)));
}

const u = (texto: string, unidad: string): string => `${texto}${NBSP}${unidad}`;
/** Energía: «2100 Wh». */
export const fmtWh = (x: number): string => u(x >= 100 ? fijo(x, 0) : cifras(x, 3), 'Wh');
/** Capacidad a 0,1 Ah. */
export const fmtAh = (x: number): string => u(fijo(x, 1), 'Ah');
/** Corriente a 0,1 A. */
export const fmtA = (x: number): string => u(fijo(x, 1), 'A');
/** Potencia activa: «1350 W». */
export const fmtW = (x: number): string => u(x >= 100 ? fijo(x, 0) : cifras(x, 3), 'W');
/** Potencia aparente: «1660 VA». */
export const fmtVA = (x: number): string => u(x >= 100 ? fijo(x, 0) : cifras(x, 3), 'VA');
/** Potencia aparente en kVA con 2 decimales: «4,20 kVA». */
export const fmtKVA = (va: number): string => u(fijo(va / 1000, 2), 'kVA');
/** Porcentaje a 0,1 %. */
export const fmtPct = (f: number): string => u(fijo(f * 100, 1), '%');

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const NOMBRES_GLOBALES: Readonly<Record<CampoGlobal, string>> = {
  autonomia: 'la autonomía',
  tension: 'la tensión del banco',
  dod: 'la profundidad de descarga',
  eta: 'el rendimiento del inversor',
  bateriaV: 'la tensión de cada batería',
  bateriaAh: 'la capacidad de cada batería',
  sobrecarga: 'la sobrecarga del inversor',
  xd: 'la reactancia X\'d',
  caida: 'la caída de tensión admisible',
};
const NOMBRES_CARGA: Readonly<Record<CampoCarga, string>> = {
  cantidad: 'la cantidad',
  potencia: 'la potencia',
  fp: 'el FP',
  horas: 'las horas de uso',
  hp: 'los HP del motor',
  letra: 'la letra de código',
  multiplicador: 'el multiplicador de arranque',
};

/** Nombre del campo para mensajes («la potencia de la carga 2»). */
export function nombreCampo(c: ClaveCampo): string {
  if (c === 'cargas') return 'al menos una carga con su potencia';
  const m = /^carga\.(\d+)\.(\w+)$/.exec(c);
  if (m) return `${NOMBRES_CARGA[m[2] as CampoCarga]} de la carga ${Number(m[1]) + 1}`;
  return NOMBRES_GLOBALES[c as CampoGlobal];
}

/** ¿La fila está vacía? (se ignora). */
export function cargaVacia(c: CargaEntrada): boolean {
  return (
    !c.nombre?.trim() &&
    c.cantidad === undefined &&
    c.potencia === undefined &&
    c.fp === undefined &&
    c.horas === undefined &&
    c.hp === undefined &&
    !c.letra?.trim() &&
    c.multiplicador === undefined
  );
}

/* ------------------------------------------------------------------ cálculo completo */

export function calcularC11(e: EntradaC11, datos: DatosC11): ResultadoC11 | FalloC11 {
  const errores: Partial<Record<ClaveCampo, string>> = {};
  const faltan: ClaveCampo[] = [];
  const fuera = (v: number | undefined, min: number, max: number, incluyeMin = false): boolean =>
    v !== undefined && !(Number.isFinite(v) && (incluyeMin ? v >= min : v > min) && v <= max);

  // --- datos globales
  if (e.autonomia === undefined) faltan.push('autonomia');
  else if (fuera(e.autonomia, 0, 720)) errores.autonomia = 'La autonomía debe ser mayor que 0 h (hasta 720 h).';
  if (e.tension === undefined) faltan.push('tension');
  else if (fuera(e.tension, 0, 1500)) errores.tension = 'La tensión del banco debe ser mayor que 0 V.';
  if (e.dod === undefined) faltan.push('dod');
  else if (fuera(e.dod, 5, 100, true)) errores.dod = 'Escribe la profundidad de descarga en %, de 5 a 100 (por ejemplo, 50).';
  if (fuera(e.eta, 30, 100)) errores.eta = 'Escribe el rendimiento en %, de 30 a 100 (por ejemplo, 90).';
  if (fuera(e.bateriaV, 0, 1500)) errores.bateriaV = 'La tensión de cada batería debe ser mayor que 0 V.';
  else if (e.bateriaV !== undefined && e.tension !== undefined && !errores.tension && e.bateriaV > e.tension)
    errores.bateriaV = 'Cada batería no puede tener más tensión que el banco.';
  if (fuera(e.bateriaAh, 0, 100000)) errores.bateriaAh = 'La capacidad de cada batería debe ser mayor que 0 Ah.';
  if (fuera(e.sobrecarga, 1, 10, true)) errores.sobrecarga = 'Escribe cuántas veces su potencia nominal da el inversor al arrancar (de 1 a 10; por ejemplo, 2).';
  if (fuera(e.xd, 0.03, 1, true)) errores.xd = 'Escribe X\'d en por unidad, de 0,03 a 1 (por ejemplo, 0,20; no 20).';
  if (fuera(e.caida, 5, 60, true)) errores.caida = 'Escribe la caída admisible en %, de 5 a 60 (por ejemplo, 30).';

  // Contar baterías: V_banco múltiplo de V_bat
  if (
    e.bateriaV !== undefined && e.tension !== undefined && !errores.bateriaV && !errores.tension &&
    contarBaterias(e.tension, 1, e.bateriaV, 1) === null
  )
    errores.bateriaV = `La tensión del banco (${cifras(e.tension)}${NBSP}V) debe ser un múltiplo de la de cada batería.`;

  // --- cargas
  const autonomiaOk = e.autonomia !== undefined && !errores.autonomia ? e.autonomia : undefined;
  const filas = e.cargas.map((c, i) => ({ c, i })).filter(({ c }) => !cargaVacia(c));
  if (!filas.length) faltan.push('cargas');
  for (const { c, i } of filas) {
    const k = (campo: CampoCarga): ClaveCampo => `carga.${i}.${campo}`;
    if (c.cantidad !== undefined && !(Number.isInteger(c.cantidad) && c.cantidad >= 1 && c.cantidad <= 10000))
      errores[k('cantidad')] = 'La cantidad debe ser un número entero, 1 o más.';
    if (c.potencia === undefined) faltan.push(k('potencia'));
    else if (fuera(c.potencia, 0, 10_000_000)) errores[k('potencia')] = 'La potencia debe ser mayor que 0 W.';
    if (fuera(c.fp, 0, 1)) errores[k('fp')] = 'El FP va de 0 a 1 (por ejemplo, 0,8).';
    if (fuera(c.horas, 0, 720, true)) errores[k('horas')] = 'Las horas no pueden ser negativas.';
    else if (c.horas !== undefined && autonomiaOk !== undefined && c.horas > autonomiaOk + 1e-9)
      errores[k('horas')] = `No puede funcionar más horas que la autonomía (${cifras(autonomiaOk)}${NBSP}h).`;
    if (c.motor) {
      if (c.hp === undefined) faltan.push(k('hp'));
      else if (fuera(c.hp, 0, 10000)) errores[k('hp')] = 'Los HP deben ser mayores que 0 (1/4 HP = 0,25).';
      const letra = c.letra?.trim();
      if (letra && !kvaPorHp(datos, letra)) errores[k('letra')] = `La ${datos.seccion} no tiene la letra «${letra.toUpperCase()}».`;
      if (!letra && fuera(c.multiplicador, 1, 20, true)) errores[k('multiplicador')] = 'El multiplicador va de 1 a 20 (suele estar entre 5 y 8).';
    }
  }

  if (faltan.length || Object.keys(errores).length) return { ok: false, errores, faltan };

  // A partir de aquí, los obligatorios existen y son válidos.
  const autonomia = e.autonomia as number;
  const V = e.tension as number;
  const dod = (e.dod as number) / 100;
  const etaSupuesto = e.eta === undefined;
  const eta = (e.eta ?? ETA_DEFECTO) / 100;
  const sobrecarga = e.sobrecarga ?? SOBRECARGA_DEFECTO;
  const xd = e.xd ?? XD_DEFECTO;
  const caida = (e.caida ?? CAIDA_DEFECTO) / 100;
  const avisos: string[] = [];
  const pasos: PasoCalculo[] = [];

  const cargas: CargaCalculada[] = filas.map(({ c, i }) => {
    const cantidad = c.cantidad ?? 1;
    const potencia = c.potencia as number;
    const fpSupuesto = c.fp === undefined;
    const fp = c.fp ?? (c.motor ? FP_MOTOR : FP_GENERAL);
    const horasSupuestas = c.horas === undefined;
    const horas = c.horas ?? autonomia;
    const nombre = c.nombre?.trim() || `Carga ${i + 1}`;
    const sMarchaUnidad = potencia / fp;
    let motor: MotorCalculado | undefined;
    if (c.motor) {
      const hp = c.hp as number;
      const letra = c.letra?.trim().toUpperCase();
      const kh = letra ? kvaPorHp(datos, letra) : null;
      if (kh && letra) {
        motor = { hp, metodo: 'letra', letra, kvaHp: kh.valor, sinMaximo: kh.sinMaximo, sMarchaUnidad, sArranque: arranquePorLetra(kh.valor, hp) };
        if (kh.sinMaximo)
          avisos.push(`«${nombre}»: la letra ${letra} no tiene límite superior en la tabla; se usó su mínimo (${cifras(kh.valor)} kVA/HP) y el arranque real puede ser mayor.`);
      } else {
        const m = c.multiplicador ?? MULTIPLICADOR_DEFECTO;
        motor = { hp, metodo: 'multiplicador', multiplicador: m, sMarchaUnidad, sArranque: m * sMarchaUnidad };
        avisos.push(`«${nombre}»: sin letra de código, el arranque se estimó con ${cifras(m, 3)} veces su potencia en marcha. Busca la letra en la placa (casilla «CODE» o «KVA CODE»).`);
      }
      if (potencia <= hp * W_POR_HP * 1.02)
        avisos.push(`«${nombre}»: la potencia eléctrica (${fmtW(potencia)}) no supera la mecánica de placa (${cifras(hp, 3)} HP = ${fmtW(hp * W_POR_HP)}). Escribe la que el motor toma de la red: V · I · FP (· √3 si es trifásico).`);
      if (motor.sArranque <= sMarchaUnidad)
        avisos.push(`«${nombre}»: el arranque calculado no supera la potencia en marcha. Revisa los HP, la letra o la potencia.`);
    }
    return {
      indice: i,
      nombre,
      cantidad,
      potencia,
      fp,
      fpSupuesto,
      horas,
      horasSupuestas,
      energia: energiaCarga(cantidad, potencia, horas),
      pTotal: cantidad * potencia,
      sTotal: cantidad * sMarchaUnidad,
      motor,
    };
  });

  const nom = (c: CargaCalculada): string => esc(c.nombre);

  // 1. Energía
  const energia = cargas.reduce((a, c) => a + c.energia, 0);
  const lineasE = cargas.map(
    (c) => `${nom(c)}: ${c.cantidad} · ${u(cifras(c.potencia), 'W')} · ${u(cifras(c.horas), 'h')} = ${fmtWh(c.energia)}`,
  );
  pasos.push({
    titulo: 'Energía que deben dar las baterías',
    html: `${lineasE.join('<br>')}<br><i>E</i> = Σ <i>n</i> · <i>P</i> · <i>h</i> = <strong>${fmtWh(energia)}</strong> (${u(fijo(energia / 1000, 2), 'kWh')})`,
    nota: cargas.some((c) => c.horasSupuestas)
      ? `Las cargas sin horas de uso funcionan toda la autonomía (${u(cifras(autonomia), 'h')}). Una nevera no trabaja todo el tiempo: su compresor arranca y para.`
      : 'Cada carga cuenta solo las horas que funciona durante el corte.',
  });
  if (energia === 0) avisos.push('La energía es cero: revisa las horas de uso.');

  // 2. Banco
  const capacidad = capacidadBanco(energia, V, dod, eta);
  pasos.push({
    titulo: 'Capacidad del banco de baterías',
    html: `<i>C</i> = <i>E</i> / (<i>V</i> · DoD · η) = ${fmtWh(energia)} / (${u(cifras(V), 'V')} · ${fijo(dod, 2)} · ${fijo(eta, 2)}) = <strong>${fmtAh(capacidad)}</strong>`,
    nota: `Solo se aprovecha la fracción DoD de la carga de la batería, y el inversor pierde (1 − η) de la energía${etaSupuesto ? ` (η supuesto: ${fijo(ETA_DEFECTO, 0)}${NBSP}%)` : ''}. Capacidad a la tasa de descarga que indique el fabricante.`,
  });
  if (dod > 0.8) avisos.push('Una descarga de más de 80 % solo la admiten algunas baterías de litio. Con plomo-ácido, la vida útil cae mucho: revisa la hoja del fabricante.');

  // 3. Baterías
  let baterias: ResultadoC11['baterias'];
  if (e.bateriaV !== undefined && e.bateriaAh !== undefined) {
    const b = contarBaterias(V, capacidad, e.bateriaV, e.bateriaAh);
    if (b) {
      baterias = { ...b, ah: b.paralelo * e.bateriaAh, v: e.bateriaV };
      pasos.push({
        titulo: 'Número de baterías',
        html:
          `En serie: ${u(cifras(V), 'V')} / ${u(cifras(e.bateriaV), 'V')} = ${b.serie}; ` +
          `en paralelo: ${fmtAh(capacidad)} / ${u(cifras(e.bateriaAh), 'Ah')} → ${b.paralelo}; ` +
          `total: ${b.serie} · ${b.paralelo} = <strong>${b.total} baterías</strong> (${u(cifras(baterias.ah), 'Ah')} a ${u(cifras(V), 'V')})`,
        nota: 'Las ramas en paralelo se redondean siempre hacia arriba. Usa baterías iguales, del mismo lote y la misma edad.',
      });
    }
  }

  // 4. Corriente de la batería
  const potencia = cargas.reduce((a, c) => a + c.pTotal, 0);
  const corrienteBateria = potencia / (V * eta);
  pasos.push({
    titulo: 'Corriente de la batería con todo encendido',
    html: `<i>I</i> = <i>P</i> / (<i>V</i> · η) = ${fmtW(potencia)} / (${u(cifras(V), 'V')} · ${fijo(eta, 2)}) = <strong>${fmtA(corrienteBateria)}</strong>`,
    nota: 'Con esta corriente se eligen los cables y el fusible del lado de las baterías, según el fabricante del inversor.',
  });

  // 5. Potencia en marcha
  const sMarcha = cargas.reduce((a, c) => a + c.sTotal, 0);
  pasos.push({
    titulo: 'Potencia aparente en marcha (todo a la vez)',
    html: `${cargas.map((c) => `${nom(c)}: ${c.cantidad} · ${u(cifras(c.potencia), 'W')} / ${fijo(c.fp, 2)} = ${fmtVA(c.sTotal)}`).join('<br>')}<br><i>S</i> = Σ <i>n</i> · <i>P</i> / FP = <strong>${fmtVA(sMarcha)}</strong>`,
    nota: cargas.some((c) => c.fpSupuesto)
      ? `Con el FP vacío se supuso ${fijo(FP_GENERAL, 1)} (${fijo(FP_MOTOR, 1)} en motores). El inversor y la planta se eligen por VA, no por W.`
      : 'El inversor y la planta se eligen por VA, no por W.',
  });

  // 6. Arranque de motores
  const motores = cargas.filter((c): c is CargaCalculada & { motor: MotorCalculado } => c.motor !== undefined);
  let motorMayor: ResultadoC11['motorMayor'];
  let sArranque = sMarcha;
  for (const c of motores) if (!motorMayor || c.motor.sArranque > motorMayor.motor.sArranque) motorMayor = { indice: c.indice, nombre: c.nombre, motor: c.motor };
  const usaTabla = motorMayor?.motor.metodo === 'letra';
  if (motorMayor) {
    const m = motorMayor.motor;
    sArranque = sMarcha - m.sMarchaUnidad + m.sArranque;
    const lineasM = motores.map((c) =>
      c.motor.metodo === 'letra'
        ? `${esc(c.nombre)}: letra ${c.motor.letra}, ${cifras(c.motor.kvaHp ?? 0)} kVA/HP · ${u(cifras(c.motor.hp, 3), 'HP')} = ${fmtKVA(c.motor.sArranque)}`
        : `${esc(c.nombre)}: ${cifras(c.motor.multiplicador ?? 0, 3)} · ${fmtVA(c.motor.sMarchaUnidad)} = ${fmtKVA(c.motor.sArranque)}`,
    );
    pasos.push({
      titulo: 'Arranque del motor mayor',
      html:
        `${lineasM.join('<br>')}<br>` +
        `<i>S</i><sub>a</sub> = <i>S</i> − <i>S</i><sub>motor</sub> + <i>S</i><sub>LR</sub> = ${fmtVA(sMarcha)} − ${fmtVA(m.sMarchaUnidad)} + ${fmtVA(m.sArranque)} = <strong>${fmtVA(sArranque)}</strong>`,
      nota:
        `Con letra de código se toma el máximo de su rango en la ${esc(datos.seccion)}. ` +
        `Arranca «${esc(motorMayor.nombre)}» con todo lo demás encendido; si hay varios motores, arrancan uno por uno.`,
      tabla: motores.some((c) => c.motor.metodo === 'letra'),
    });
  }

  // 7. Inversor
  const invContinuo = MARGEN_CONTINUO * sMarcha;
  const invArranque = motorMayor ? sArranque / sobrecarga : undefined;
  const invRec = Math.max(invContinuo, invArranque ?? 0);
  const invManda = invArranque !== undefined && invArranque > invContinuo ? 'arranque' : 'continuo';
  pasos.push({
    titulo: 'Inversor',
    html:
      `Continuo: 1,25 · ${fmtVA(sMarcha)} = ${fmtVA(invContinuo)}` +
      (invArranque !== undefined ? `<br>Arranque: <i>S</i><sub>a</sub> / ${cifras(sobrecarga, 3)} = ${fmtVA(sArranque)} / ${cifras(sobrecarga, 3)} = ${fmtVA(invArranque)}` : '') +
      `<br>Inversor ≥ <strong>${fmtVA(invRec)}</strong> (${fmtKVA(invRec)})`,
    nota: `El 1,25 deja el inversor a no más de 80${NBSP}% en marcha. ${invArranque !== undefined ? `Durante el arranque se aprovecha su sobrecarga de ${cifras(sobrecarga, 3)} veces, que según el fabricante dura solo unos segundos.` : 'Sin motores no hace falta revisar el arranque.'}`,
    tabla: invManda === 'arranque' && usaTabla,
  });

  // 8. Planta
  const plCont = MARGEN_CONTINUO * sMarcha;
  const plArr = motorMayor ? plantaPorCaida(motorMayor.motor.sArranque, xd, caida) : undefined;
  const plRec = Math.max(plCont, plArr ?? 0);
  const plManda = plArr !== undefined && plArr > plCont ? 'arranque' : 'continuo';
  const caidaEstimada = motorMayor ? caidaTransitoria(motorMayor.motor.sArranque, xd, plRec) : undefined;
  pasos.push({
    titulo: 'Planta (grupo electrógeno)',
    html:
      `Continuo: 1,25 · ${fmtVA(sMarcha)} = ${fmtKVA(plCont)}` +
      (plArr !== undefined && motorMayor
        ? `<br>Arranque: <i>S</i><sub>LR</sub> · <i>X'</i><sub>d</sub> · (1 − <i>d</i>) / <i>d</i> = ${fmtKVA(motorMayor.motor.sArranque)} · ${fijo(xd, 2)} · ${fijo(1 - caida, 2)} / ${fijo(caida, 2)} = ${fmtKVA(plArr)}`
        : '') +
      `<br>Planta ≥ <strong>${fmtKVA(plRec)}</strong>; elige la de tamaño comercial inmediato superior`,
    nota: plArr !== undefined
      ? `Al arrancar, el motor pide de golpe su potencia de rotor bloqueado y la tensión de la planta cae. Con <i>X'</i><sub>d</sub> = ${fijo(xd, 2)} y una caída admisible de ${fmtPct(caida)}, sale el segundo valor.`
      : `Sin motores, basta con cargarla a no más de 80${NBSP}%.`,
    tabla: usaTabla,
  });

  // 9. Caída transitoria
  if (motorMayor && caidaEstimada !== undefined) {
    pasos.push({
      titulo: 'Caída de tensión al arrancar',
      html: `Δ<i>V</i> = <i>X'</i><sub>d</sub> · <i>S</i><sub>LR</sub> / (<i>S</i><sub>planta</sub> + <i>X'</i><sub>d</sub> · <i>S</i><sub>LR</sub>) = ${fijo(xd, 2)} · ${fmtKVA(motorMayor.motor.sArranque)} / (${fmtKVA(plRec)} + ${fijo(xd, 2)} · ${fmtKVA(motorMayor.motor.sArranque)}) = <strong>${fmtPct(caidaEstimada)}</strong>`,
      nota: 'Estimación de la caída inicial con la planta recomendada. El regulador de tensión y el motor de la planta la recuperan en unos ciclos o segundos, según el fabricante.',
      tabla: usaTabla,
    });
  }

  if (e.eta !== undefined && eta < 0.7) avisos.push('Un rendimiento menor de 70 % es poco usual en un inversor; revisa la hoja del fabricante.');
  if (corrienteBateria > 200) avisos.push(`La batería entregaría ${fmtA(corrienteBateria)}: con tanta corriente conviene un banco de mayor tensión (24 o 48 V).`);

  return {
    ok: true,
    cargas,
    autonomia,
    tension: V,
    dod,
    eta,
    etaSupuesto,
    energia,
    capacidad,
    baterias,
    corrienteBateria,
    potencia,
    sMarcha,
    motorMayor,
    sArranque,
    inversor: { continuo: invContinuo, porArranque: invArranque, sobrecarga, recomendado: invRec, manda: invManda },
    planta: { continuo: plCont, porArranque: plArr, recomendada: plRec, manda: plManda, xd, caida, caidaEstimada },
    usaTabla,
    pasos,
    avisos,
  };
}

/** Frase corta para la zona aria-live. */
export function resumenC11(r: ResultadoC11): string {
  const bat = r.baterias ? ` (${r.baterias.total} baterías de ${u(cifras(r.baterias.v), 'V')})` : '';
  return (
    `Energía: ${fmtWh(r.energia)}. Banco de ${fmtAh(r.capacidad)} a ${u(cifras(r.tension), 'V')}${bat}. ` +
    `Inversor de al menos ${fmtVA(r.inversor.recomendado)}. Planta de al menos ${fmtKVA(r.planta.recomendada)}.`
  );
}
