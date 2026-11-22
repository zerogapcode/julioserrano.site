/**
 * C12 «Llenado de tubería» — lógica pura (Node y navegador).
 *
 *   Área de los conductores:  A_c = Σ nᵢ · aᵢ        (aᵢ: área con aislamiento, CEN, Capítulo 9, Tabla 5)
 *   Porcentaje permitido:     Tabla 1 del Capítulo 9 según el número total N de conductores
 *                             (1 conductor, 2 conductores, más de 2)
 *   Área permitida del tubo:  N > 2 → columna «Más de 2 conductores 40 %» de la Tabla 4;
 *                             N = 1 o 2 → área total (Tabla 4) · porcentaje de la Tabla 1 / 100
 *   Llenado:                  % = A_c / A_tubo · 100
 *   Tamaño mínimo:            el tamaño comercial más pequeño con A_c ≤ área permitida.
 *   Conductores iguales (N > 2): Nota general (7) a las Tablas: N_max = A_40 / a, y si la parte decimal
 *                             es 0,8 o más se usa el entero siguiente; cumple si N ≤ N_max.
 *   Atascamiento (Nota No. 2 de la Tabla 1): con 3 conductores iguales, D_int / d entre 2,8 y 3,2 → aviso.
 *
 * Aquí NO hay valores de tablas: compactarTablas() los toma de los JSON de src/data/tablas (el componente
 * los importa en el build y pasa al navegador solo lo que usa). Los dos umbrales de las notas (0,8 y 2,8–3,2)
 * se leen del texto de las notas de cen-cap9-tabla-1; si no se encuentran, esa parte se omite.
 * Unidades: áreas en mm², diámetros en mm.
 *
 * Pruebas de aceptación (ver llenado-de-tuberia.test.ts):
 *  - Ejemplo de la página: 4 × 1/0 AWG + 1 × 6 AWG THHN/THWN-2 en EMT → A_c = 511,51 mm²; 1 1/4 no
 *    (52,8 %); mínimo 1 1/2 (designación 41) con 38,9 %.
 *  - 5 × 12 AWG + 3 × 10 AWG THHN en EMT → 83,735 mm²; 1/2 llena 42,7 % (no); mínimo 3/4 con 24,4 %.
 *  - 4 × 4 AWG + 1 × 8 AWG THHN en EMT → 236,25 mm²; 1 llena 42,5 % (no); mínimo 1 1/4 con 24,4 %.
 *  - 16 × 12 AWG THHN en EMT → 3/4 (137 / 8,581 = 15,97 → 16 por la Nota 7) con 40,04 %.
 *  - 2 × 4/0 AWG THW en PVC cédula 40 → 31 %: mínimo 2 (2124 · 0,31 = 658,4 mm² ≥ 479,8 mm²).
 */
import { formatearNumero, leerNumero } from '../markdown/numeros.ts';

/* ------------------------------------------------------------------ tipos */

/** Canalizaciones con sección propia en la Tabla 4 transcrita. */
export type Canalizacion = 'emt' | 'pvc40' | 'rmc';
export const CANALIZACIONES: readonly Canalizacion[] = ['emt', 'pvc40', 'rmc'];

/** Regla de la Tabla 1 que aplica según el número total de conductores. */
export type Criterio = 'uno' | 'dos' | 'masDeDos';

/** Claves de campo: `cantidad-0`, `calibre-0` … (una por grupo) y `tamano`. */
export type Campo = string;

export interface GrupoEntrada {
  /** Número de conductores iguales del grupo (entero ≥ 1). */
  cantidad?: number | undefined;
  /** Tipo de aislamiento, como en la Tabla 5: «THHN/THWN-2», «THW». */
  tipo: string;
  /** Calibre, como en la Tabla 5: «12», «1/0», «250». */
  calibre: string;
}

export interface EntradaLlenado {
  canalizacion: Canalizacion;
  grupos: GrupoEntrada[];
  /** Tamaño comercial que se quiere comprobar («1», «1 1/4»), además del mínimo. */
  tamano?: string | undefined;
}

/** Un conductor de la Tabla 5. */
export interface ConductorTabla {
  tipo: string;
  /** Como en la Tabla 5: «14», «1/0», «250». */
  calibre: string;
  /** Con unidad: «14 AWG», «250 kcmil». */
  nombre: string;
  /** Diámetro aproximado con aislamiento (mm). */
  diametro: number;
  /** Área aproximada con aislamiento (mm²). */
  area: number;
}

/** Un tamaño comercial de la Tabla 4. */
export interface TamanoTubo {
  /** «1/2», «1 1/4». */
  comercial: string;
  /** Designación métrica: 16, 21, 27… */
  metrico: number;
  /** Diámetro interno nominal (mm). */
  diametro: number;
  /** Área total, 100 % (mm²). */
  area: number;
  /** Área para más de 2 conductores, 40 % (mm²). */
  area40: number;
}

export interface DatosLlenado {
  /** Tabla 1: porcentaje del área total según el número de conductores. */
  porcentajes: Record<Criterio, number>;
  /** Nota general (7): parte decimal desde la que se redondea al entero siguiente; null si no se leyó. */
  nota7: number | null;
  /** Nota No. 2 de la Tabla 1: relación D/d con riesgo de atascamiento con 3 conductores; null si no se leyó. */
  atascamiento: { min: number; max: number } | null;
  /** Tipos de aislamiento en el orden de la Tabla 5. */
  tipos: string[];
  conductores: ConductorTabla[];
  canalizaciones: Record<Canalizacion, TamanoTubo[]>;
  /** id de tabla → sección del CEN y si el dueño ya la verificó. */
  tablas: Record<string, { seccion: string; verificado: boolean }>;
}

export interface LineaConductor {
  cantidad: number;
  conductor: ConductorTabla;
  /** cantidad · área (mm²). */
  subtotal: number;
}

export interface FilaTamano {
  tamano: TamanoTubo;
  /** Área que pueden ocupar los conductores según la Tabla 1 (mm²). */
  permitida: number;
  /** Llenado real: A_c / área total · 100 (%). */
  llenado: number;
  /** A_c ≤ área permitida. */
  cumpleArea: boolean;
  /** Con conductores iguales (N > 2): máximo de conductores con la Nota 7. */
  maxIguales?: number | undefined;
  /** Resultado final: cumpleArea, o N ≤ maxIguales con conductores iguales. */
  cumple: boolean;
  /** Cumple solo gracias al redondeo de la Nota 7. */
  porNota7: boolean;
  /** Relación diámetro interno / diámetro del conductor (solo con 3 conductores iguales). */
  relacionD?: number | undefined;
  /** La relación cae en la franja de atascamiento de la Nota No. 2. */
  atasco: boolean;
}

export interface PasoCalculo {
  titulo: string;
  /** HTML corto y seguro (solo <sub>, <sup>, <i>, <strong>, <br>): lo genera esta biblioteca, nunca la persona. */
  html: string;
  nota?: string | undefined;
}

export interface ResultadoLlenado {
  ok: true;
  canalizacion: Canalizacion;
  lineas: LineaConductor[];
  /** Número total de conductores. */
  N: number;
  /** Suma de las áreas de los conductores (mm²). */
  area: number;
  criterio: Criterio;
  /** Porcentaje de la Tabla 1 que aplica. */
  pct: number;
  /** Todos los conductores tienen la misma área (mismo calibre y aislamiento, o áreas iguales). */
  iguales: boolean;
  /** Todos los tamaños de la Tabla 4 para la canalización, de menor a mayor. */
  filas: FilaTamano[];
  /** Tamaño más pequeño que cumple. */
  minimo?: FilaTamano | undefined;
  /** Tamaño más pequeño con A_c ≤ área permitida, sin el redondeo de la Nota 7. */
  minimoEstricto?: FilaTamano | undefined;
  /** Tamaño que pidió comprobar la persona. */
  comprobado?: FilaTamano | undefined;
  pasos: PasoCalculo[];
  avisos: string[];
}

export interface FalloLlenado {
  ok: false;
  /** Campos con un valor que no se puede usar (mensaje para la persona). */
  errores: Record<Campo, string>;
  /** Campos obligatorios vacíos. */
  faltan: Campo[];
}

/* ------------------------------------------------------------------ tablas */

/** Ids de las tablas de src/data/tablas que usa la calculadora (van en `tablas` del frontmatter). */
export const TABLAS = {
  porcentajes: 'cen-cap9-tabla-1',
  emt: 'cen-cap9-tabla-4-emt',
  pvc40: 'cen-cap9-tabla-4-pvc40',
  rmc: 'cen-cap9-tabla-4-rmc',
  conductores: 'cen-cap9-tabla-5',
} as const;

type Celda = string | number | boolean | null;

/** Subconjunto del JSON de una tabla de src/data/tablas. */
export interface TablaCruda {
  id: string;
  seccion?: string | undefined;
  verificado: boolean;
  filas: ReadonlyArray<Readonly<Record<string, Celda>>>;
  notas?: ReadonlyArray<string> | undefined;
}

export type TablasCrudas = Record<keyof typeof TABLAS, TablaCruda>;

function num(v: Celda | undefined): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function exigir(t: TablaCruda | undefined, id: string): TablaCruda {
  if (!t || t.id !== id) throw new Error(`C12: se esperaba la tabla «${id}» y llegó «${t?.id ?? 'nada'}».`);
  if (!Array.isArray(t.filas) || t.filas.length === 0) throw new Error(`C12: la tabla «${id}» no tiene filas.`);
  return t;
}

/** «0,8» → 0.8. */
function decimalDeNota(s: string): number {
  return Number(s.replace(',', '.'));
}

/** Calibre con unidad: hasta 4/0 es AWG; desde 250, kcmil (Tabla 5). */
export function nombreCalibre(calibre: string): string {
  return /^\d+$/.test(calibre) && Number(calibre) >= 250 ? `${calibre} kcmil` : `${calibre} AWG`;
}

/** Lee de las notas de la Tabla 1 el umbral de la Nota general (7) («resultado decimal de 0,8 o mayor»). */
export function leerNota7(notas: ReadonlyArray<string> | undefined): number | null {
  for (const n of notas ?? []) {
    if (!/\(7\)/.test(n)) continue;
    const m = /decimal\s+de\s+(\d+(?:,\d+)?)\s+o\s+mayor/i.exec(n);
    if (m) {
      const v = decimalDeNota(m[1]!);
      return v > 0 && v < 1 ? v : null;
    }
  }
  return null;
}

/** Lee de la Nota No. 2 de la Tabla 1 la franja de atascamiento («entre 2,8 a 3,2»). */
export function leerAtascamiento(notas: ReadonlyArray<string> | undefined): { min: number; max: number } | null {
  for (const n of notas ?? []) {
    if (!/atascamiento/i.test(n)) continue;
    const m = /entre\s+(\d+(?:,\d+)?)\s+(?:a|y)\s+(\d+(?:,\d+)?)/i.exec(n);
    if (m) {
      const min = decimalDeNota(m[1]!);
      const max = decimalDeNota(m[2]!);
      return min > 0 && max > min ? { min, max } : null;
    }
  }
  return null;
}

/**
 * Reúne en una estructura compacta lo que la calculadora necesita de las cinco tablas.
 * Lanza Error si falta una tabla, una fila o una columna: así el build se detiene en lugar de calcular con huecos.
 */
export function compactarTablas(crudas: TablasCrudas): DatosLlenado {
  const t1 = exigir(crudas.porcentajes, TABLAS.porcentajes);
  const t5 = exigir(crudas.conductores, TABLAS.conductores);
  const t4: Record<Canalizacion, TablaCruda> = {
    emt: exigir(crudas.emt, TABLAS.emt),
    pvc40: exigir(crudas.pvc40, TABLAS.pvc40),
    rmc: exigir(crudas.rmc, TABLAS.rmc),
  };

  // Tabla 1: «1», «2», «más de 2».
  const pct: Partial<Record<Criterio, number>> = {};
  for (const f of t1.filas) {
    const n = String(f['conductores'] ?? '').trim().toLowerCase();
    const v = num(f['porcentaje']);
    if (v === null) continue;
    if (n === '1') pct.uno = v;
    else if (n === '2') pct.dos = v;
    else if (/m[aá]s\s+de\s+2/.test(n)) pct.masDeDos = v;
  }
  if (pct.uno === undefined || pct.dos === undefined || pct.masDeDos === undefined) {
    throw new Error(`C12: la tabla «${TABLAS.porcentajes}» no trae las filas «1», «2» y «más de 2».`);
  }

  // Tabla 5
  const conductores: ConductorTabla[] = [];
  const tipos: string[] = [];
  for (const f of t5.filas) {
    const tipo = String(f['tipo'] ?? '').trim();
    const calibre = String(f['calibre'] ?? '').trim();
    const diametro = num(f['diametro_mm']);
    const area = num(f['area_mm2']);
    if (!tipo || !calibre || diametro === null || area === null || area <= 0) {
      throw new Error(`C12: fila incompleta en «${TABLAS.conductores}» (${tipo || '?'} ${calibre || '?'}).`);
    }
    if (!tipos.includes(tipo)) tipos.push(tipo);
    conductores.push({ tipo, calibre, nombre: nombreCalibre(calibre), diametro, area });
  }

  // Tabla 4
  const canalizaciones = {} as Record<Canalizacion, TamanoTubo[]>;
  for (const c of CANALIZACIONES) {
    const lista: TamanoTubo[] = [];
    for (const f of t4[c].filas) {
      const comercial = String(f['tamano_comercial'] ?? '').trim();
      const metrico = num(f['designador_metrico']);
      const diametro = num(f['diametro_interno_mm']);
      const area = num(f['area_total_mm2']);
      const area40 = num(f['area_40_mm2']);
      if (!comercial || metrico === null || diametro === null || area === null || area40 === null) {
        throw new Error(`C12: fila incompleta en «${t4[c].id}» (${comercial || '?'}).`);
      }
      lista.push({ comercial, metrico, diametro, area, area40 });
    }
    lista.sort((a, b) => a.area - b.area);
    canalizaciones[c] = lista;
  }

  const tablas: DatosLlenado['tablas'] = {};
  for (const t of [t1, t4.emt, t4.pvc40, t4.rmc, t5]) tablas[t.id] = { seccion: t.seccion ?? '', verificado: t.verificado === true };
  return {
    porcentajes: { uno: pct.uno, dos: pct.dos, masDeDos: pct.masDeDos },
    nota7: leerNota7(t1.notas),
    atascamiento: leerAtascamiento(t1.notas),
    tipos,
    conductores,
    canalizaciones,
    tablas,
  };
}

/* ------------------------------------------------------------------ fórmulas */

const EPS = 1e-9;

/** Regla de la Tabla 1 según el número total de conductores. */
export function criterioPorNumero(N: number): Criterio {
  return N <= 1 ? 'uno' : N === 2 ? 'dos' : 'masDeDos';
}

/** Área que pueden ocupar los conductores en un tamaño (mm²): columna de 40 % o área total · %. */
export function areaPermitida(t: TamanoTubo, criterio: Criterio, d: DatosLlenado): number {
  return criterio === 'masDeDos' ? t.area40 : (t.area * d.porcentajes[criterio]) / 100;
}

/** Porcentaje de llenado (%): área de los conductores / área total del tubo · 100. */
export function porcentajeLlenado(areaConductores: number, t: TamanoTubo): number {
  return (areaConductores / t.area) * 100;
}

/**
 * Número máximo de conductores de área `a` que caben en el tamaño `t`.
 * Más de 2: x = A_40 / a, con la Nota 7 (parte decimal ≥ umbral → entero siguiente). Si no llegan a 3,
 * se prueba con 2 (31 %) y con 1 (53 %) sin redondeo.
 */
export function maximoIguales(t: TamanoTubo, a: number, d: DatosLlenado): { n: number; x: number; redondeo: boolean } {
  const x = t.area40 / a;
  const entero = Math.floor(x + EPS);
  const redondeo = d.nota7 !== null && x - entero >= d.nota7 - EPS;
  const n40 = redondeo ? entero + 1 : entero;
  if (n40 >= 3) return { n: n40, x, redondeo: redondeo && entero >= 2 };
  if (2 * a <= areaPermitida(t, 'dos', d) + EPS) return { n: 2, x, redondeo: false };
  if (a <= areaPermitida(t, 'uno', d) + EPS) return { n: 1, x, redondeo: false };
  return { n: 0, x, redondeo: false };
}

/** Busca un conductor de la Tabla 5. */
export function buscarConductor(d: DatosLlenado, tipo: string, calibre: string): ConductorTabla | undefined {
  return d.conductores.find((c) => c.tipo === tipo && c.calibre === calibre);
}

/** Calibres de un tipo de aislamiento, en el orden de la Tabla 5. */
export function calibresDeTipo(d: DatosLlenado, tipo: string): ConductorTabla[] {
  return d.conductores.filter((c) => c.tipo === tipo);
}

/* ------------------------------------------------------------------ lectura y formato */

/**
 * Lee un número escrito por la persona (coma o punto decimal, unidad al final).
 * Devuelve undefined si el texto está vacío y null si no es un número.
 */
export function leerCampo(texto: string): number | null | undefined {
  if (texto.trim() === '') return undefined;
  return leerNumero(texto);
}

const MENOS = '−';

/** Número con `d` decimales fijos y coma decimal: fijo(38.927, 1) → «38,9». */
export function fijo(x: number, d: number): string {
  return formatearNumero(x, { decimales: d }).replace(/^-/, MENOS);
}

/** Número con `n` cifras significativas, sin ceros sobrantes: cifras(511.51, 5) → «511,51». */
export function cifras(x: number, n = 4): string {
  if (x === 0 || !Number.isFinite(x)) return fijo(x, 0);
  const d = Math.min(6, Math.max(0, n - 1 - Math.floor(Math.log10(Math.abs(x)))));
  const s = fijo(x, d);
  return s.includes(',') ? s.replace(/0+$/, '').replace(/,$/, '') : s;
}

/** Valor tal como está en la tabla, con coma decimal: 119.7 → «119,7». */
export function deTabla(x: number): string {
  return formatearNumero(x);
}

/** Área en mm²: valor de tabla o suma con hasta 5 cifras significativas. */
export function fmtArea(x: number): string {
  return `${cifras(x, 5)} mm²`;
}

/**
 * Porcentaje con 1 decimal; con 2 si al redondear quedaría igual al límite sin serlo
 * (40,04 % con límite 40 % → «40,04 %», para que no parezca que cumple exacto).
 */
export function fmtPct(p: number, limite?: number): string {
  let s = fijo(p, 1);
  if (limite !== undefined && s === fijo(limite, 1) && Math.abs(p - limite) > 1e-6) s = fijo(p, 2);
  return `${s} %`;
}

/** «1 1/4 pulg (35)». */
export function fmtTamano(t: TamanoTubo): string {
  return `${t.comercial} pulg (${t.metrico})`;
}

export const NOMBRE_CANALIZACION: Record<Canalizacion, string> = {
  emt: 'tubería eléctrica metálica (EMT)',
  pvc40: 'tubo de PVC cédula 40',
  rmc: 'tubo metálico rígido (RMC)',
};
export const CORTO_CANALIZACION: Record<Canalizacion, string> = { emt: 'EMT', pvc40: 'PVC cédula 40', rmc: 'RMC' };
export const TEXTO_CRITERIO: Record<Criterio, string> = { uno: '1 conductor', dos: '2 conductores', masDeDos: 'más de 2 conductores' };

/** «1/0 AWG THHN/THWN-2». */
export function nombreConductor(c: ConductorTabla): string {
  return `${c.nombre} ${c.tipo}`;
}

/** Nombre del campo para mensajes («la cantidad del grupo 2»). */
export function nombreCampo(c: Campo): string {
  if (c === 'tamano') return 'el tamaño a comprobar';
  if (c === 'grupos') return 'al menos un grupo de conductores';
  const m = /^(cantidad|calibre)-(\d+)$/.exec(c);
  if (m) return `${m[1] === 'cantidad' ? 'la cantidad' : 'el calibre'} del grupo ${Number(m[2]) + 1}`;
  return c;
}

/* ------------------------------------------------------------------ cálculo completo */

/** Máximo de conductores que admite la calculadora (suma de todos los grupos). */
export const MAX_CONDUCTORES = 200;

function validar(e: EntradaLlenado, d: DatosLlenado): FalloLlenado | null {
  const errores: Record<Campo, string> = {};
  const faltan: Campo[] = [];
  if (!CANALIZACIONES.includes(e.canalizacion)) errores['canalizacion'] = 'Elige EMT, PVC cédula 40 o RMC.';
  if (e.grupos.length === 0) faltan.push('grupos');
  let total = 0;
  e.grupos.forEach((g, i) => {
    const kc = `cantidad-${i}`;
    if (g.cantidad === undefined || Number.isNaN(g.cantidad)) faltan.push(kc);
    else if (!(Number.isInteger(g.cantidad) && g.cantidad >= 1)) errores[kc] = 'Escribe un número entero de conductores (1, 2, 3…).';
    else total += g.cantidad;
    if (!buscarConductor(d, g.tipo, g.calibre)) errores[`calibre-${i}`] = 'Ese calibre no está en la Tabla 5 para ese aislamiento.';
  });
  if (total > MAX_CONDUCTORES) {
    const i = e.grupos.findIndex((g) => g.cantidad !== undefined && g.cantidad > 0);
    errores[`cantidad-${Math.max(0, i)}`] = `La calculadora admite hasta ${MAX_CONDUCTORES} conductores en total.`;
  }
  if (e.tamano && CANALIZACIONES.includes(e.canalizacion) && !d.canalizaciones[e.canalizacion].some((t) => t.comercial === e.tamano)) {
    errores['tamano'] = 'Ese tamaño no está en la Tabla 4 para esta canalización.';
  }
  return Object.keys(errores).length || faltan.length ? { ok: false, errores, faltan } : null;
}

const sub = (s: string): string => `<sub>${s}</sub>`;
const it = (s: string): string => `<i>${s}</i>`;
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Suma las áreas, aplica la Tabla 1, recorre los tamaños de la Tabla 4 y halla el mínimo que cumple.
 * Si se indica `tamano`, también lo comprueba. No lanza.
 */
export function calcularLlenado(e: EntradaLlenado, d: DatosLlenado): ResultadoLlenado | FalloLlenado {
  const fallo = validar(e, d);
  if (fallo) return fallo;
  const canal = e.canalizacion;

  // Agrupa los grupos repetidos (mismo tipo y calibre) en una sola línea.
  const lineas: LineaConductor[] = [];
  for (const g of e.grupos) {
    const c = buscarConductor(d, g.tipo, g.calibre) as ConductorTabla;
    const n = g.cantidad as number;
    const previa = lineas.find((l) => l.conductor === c);
    if (previa) {
      previa.cantidad += n;
      previa.subtotal = previa.cantidad * c.area;
    } else lineas.push({ cantidad: n, conductor: c, subtotal: n * c.area });
  }
  const N = lineas.reduce((s, l) => s + l.cantidad, 0);
  const area = lineas.reduce((s, l) => s + l.subtotal, 0);
  const criterio = criterioPorNumero(N);
  const pct = d.porcentajes[criterio];
  const aUnica = lineas[0]!.conductor.area;
  const iguales = lineas.every((l) => l.conductor.area === aUnica);
  const usaNota7 = iguales && criterio === 'masDeDos';
  const dUnico = lineas[0]!.conductor.diametro;
  const revisaAtasco = iguales && N === 3 && d.atascamiento !== null && lineas.every((l) => l.conductor.diametro === dUnico);

  const filas: FilaTamano[] = d.canalizaciones[canal].map((t) => {
    const permitida = areaPermitida(t, criterio, d);
    const cumpleArea = area <= permitida + EPS;
    const maxIg = usaNota7 ? maximoIguales(t, aUnica, d).n : undefined;
    const cumple = maxIg !== undefined ? N <= maxIg : cumpleArea;
    const relacionD = revisaAtasco ? t.diametro / dUnico : undefined;
    const atasco =
      relacionD !== undefined && d.atascamiento !== null && relacionD >= d.atascamiento.min - EPS && relacionD <= d.atascamiento.max + EPS;
    return {
      tamano: t,
      permitida,
      llenado: porcentajeLlenado(area, t),
      cumpleArea,
      maxIguales: maxIg,
      cumple,
      porNota7: cumple && !cumpleArea,
      relacionD,
      atasco,
    };
  });
  const minimo = filas.find((f) => f.cumple);
  const minimoEstricto = filas.find((f) => f.cumpleArea);
  const comprobado = e.tamano ? filas.find((f) => f.tamano.comercial === e.tamano) : undefined;

  /* ---------- pasos */
  const pasos: PasoCalculo[] = [];
  const corto = CORTO_CANALIZACION[canal];
  const Ac = `${it('A')}${sub('c')}`;

  pasos.push({
    titulo: 'Área de cada conductor, con aislamiento (Capítulo 9, Tabla 5)',
    html: lineas
      .map((l) => `${l.cantidad} × ${esc(nombreConductor(l.conductor))}: ${l.cantidad} · ${deTabla(l.conductor.area)} mm² = ${fmtArea(l.subtotal)}`)
      .join('<br>'),
    nota: 'Cuenta todos los conductores del tubo: fases, neutro y puesta a tierra (Nota 3 a las Tablas).',
  });
  pasos.push({
    titulo: 'Suma de áreas',
    html:
      lineas.length > 1
        ? `${Ac} = ${lineas.map((l) => cifras(l.subtotal, 5)).join(' + ')} = <strong>${fmtArea(area)}</strong>`
        : `${Ac} = <strong>${fmtArea(area)}</strong>`,
  });
  pasos.push({
    titulo: 'Porcentaje permitido (Capítulo 9, Tabla 1)',
    html:
      `${it('N')} = ${N} conductor${N === 1 ? '' : 'es'}: ${TEXTO_CRITERIO[criterio]} → <strong>${deTabla(pct)} %</strong> del área interna` +
      (criterio === 'masDeDos' ? ' (columna «40 %» de la Tabla 4)' : ` (${it('A')}${sub('tubo')} · ${deTabla(pct / 100)})`),
  });

  // Tamaños comparados: el anterior al mínimo y el mínimo (o el último si ninguno cumple).
  const iMin = minimo ? filas.indexOf(minimo) : filas.length - 1;
  const comparar = filas.slice(Math.max(0, iMin - 1), iMin + 1);
  pasos.push({
    titulo: `Tamaño mínimo de ${corto} (Capítulo 9, Tabla 4)`,
    html: comparar
      .map((f) => {
        const lado = f.cumpleArea ? '≥' : '<';
        const base = `${fmtTamano(f.tamano)}: permitido ${fmtArea(f.permitida)} ${lado} ${fmtArea(area)}`;
        if (f.porNota7) return `${base}, pero con la Nota 7 caben ${f.maxIguales ?? 0} ≥ ${N} ✓`;
        return `${base} ${f.cumple ? '✓' : '✗'}`;
      })
      .join('<br>'),
    nota: minimo ? undefined : `Ningún tamaño hasta ${fmtTamano(filas[filas.length - 1]!.tamano)} cumple.`,
  });
  if (minimo) {
    pasos.push({
      titulo: 'Porcentaje de llenado',
      html: `${fmtArea(area)} / ${deTabla(minimo.tamano.area)} mm² · 100 = <strong>${fmtPct(minimo.llenado, pct)}</strong> del área de ${fmtTamano(minimo.tamano)}`,
    });
  }
  if (usaNota7 && minimo && minimo.maxIguales !== undefined) {
    const m = maximoIguales(minimo.tamano, aUnica, d);
    pasos.push({
      titulo: 'Conductores iguales (Nota 7 a las Tablas)',
      html:
        `${it('N')}${sub('máx')} = ${deTabla(minimo.tamano.area40)} / ${deTabla(aUnica)} = ${cifras(m.x, 4)}` +
        (m.redondeo ? ` → decimal ≥ ${deTabla(d.nota7 ?? 0)}: <strong>${m.n}</strong>` : ` → <strong>${m.n}</strong>`) +
        ` conductores en ${fmtTamano(minimo.tamano)}; tienes ${N}.`,
      nota: `Con todos los conductores iguales, si la división da un decimal de ${deTabla(d.nota7 ?? 0)} o más se usa el entero siguiente.`,
    });
  }
  if (comprobado && comprobado !== minimo) {
    pasos.push({
      titulo: `Tamaño comprobado: ${fmtTamano(comprobado.tamano)}`,
      html:
        `${fmtArea(area)} / ${deTabla(comprobado.tamano.area)} mm² · 100 = ${fmtPct(comprobado.llenado, pct)}; ` +
        `permitido ${fmtArea(comprobado.permitida)} → <strong>${comprobado.cumple ? 'cumple' : 'no cumple'}</strong>` +
        (comprobado.porNota7 ? ` (por la Nota 7: caben ${comprobado.maxIguales ?? 0})` : ''),
    });
  }

  /* ---------- avisos */
  const avisos: string[] = [];
  const ultimo = filas[filas.length - 1]!;
  if (!minimo) {
    avisos.push(
      `Ningún tamaño de ${corto} hasta ${fmtTamano(ultimo.tamano)} cumple: reparte los conductores en dos canalizaciones o consulta los tamaños mayores en la Tabla 4.`,
    );
  }
  if (minimo?.porNota7 && minimoEstricto !== minimo) {
    avisos.push(
      `${fmtTamano(minimo.tamano)} cumple por la Nota 7 (conductores iguales), aunque llena el ${fmtPct(minimo.llenado, pct)}. ` +
        `Sin ese redondeo necesitarías ${minimoEstricto ? fmtTamano(minimoEstricto.tamano) : 'un tamaño mayor'}.`,
    );
  }
  if (d.atascamiento) {
    const rango = `${deTabla(d.atascamiento.min)} y ${deTabla(d.atascamiento.max)}`;
    for (const f of new Set([minimo, comprobado])) {
      if (!f || !f.atasco || f.relacionD === undefined) continue;
      avisos.push(
        `Con 3 conductores iguales en ${fmtTamano(f.tamano)}, diámetro interno / diámetro del conductor = ${cifras(f.relacionD, 3)}, ` +
          `entre ${rango}: pueden atascarse al halarlos (Nota No. 2 de la Tabla 1). Considera el tamaño siguiente.`,
      );
    }
  }
  if (comprobado && !comprobado.cumple) {
    avisos.push(`${fmtTamano(comprobado.tamano)} no cumple: llena el ${fmtPct(comprobado.llenado, pct)} y el límite es ${deTabla(pct)} %.`);
  }

  return {
    ok: true,
    canalizacion: canal,
    lineas,
    N,
    area,
    criterio,
    pct,
    iguales,
    filas,
    minimo,
    minimoEstricto,
    comprobado,
    pasos,
    avisos,
  };
}
