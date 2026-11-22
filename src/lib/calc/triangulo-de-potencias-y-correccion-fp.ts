/**
 * C03 «Triángulo de potencias y corrección del factor de potencia» — lógica pura (Node y navegador).
 *
 *   P = √3 · V_L · I · FP (trifásico) | V · I · FP (monofásico)        [kW si V en V e I en A, /1000]
 *   Q = P · tan φ;  S = P / FP;  φ = arccos FP  (carga inductiva, FP en atraso)
 *   Qc = P · (tan φ1 − tan φ2)
 *   I = P / (√3 · V_L · FP) | P / (V · FP)
 *   C por fase: triángulo C = Qc / (3 · 2πf · V_L²); estrella C = Qc / (2πf · V_L²); monofásico C = Qc / (2πf · V²)
 *   Banco comercial a otra tensión: Q_ef = Q_n · (V / V_n)²
 *
 * Unidades de la API: P en kW, Q en kVAR, S en kVA, V en V, I en A, f en Hz, C en µF, φ en grados.
 * Prueba de aceptación (manifiesto C03): 50 kW, FP 0,70 → 0,95 da Qc = 34,6 kVAR.
 * Sin tablas normativas. Los tamaños comerciales de bancos dependen del fabricante: la herramienta
 * solo comprueba el banco que la persona escribe.
 */
import { formatearNumero, leerNumero } from '../markdown/numeros.ts';

export type Sistema = 'monofasico' | 'trifasico';
export type Conexion = 'triangulo' | 'estrella';
/** «potencia»: se conoce P (kW). «medicion»: se conocen V, I y FP. */
export type Modo = 'potencia' | 'medicion';
export type Campo = 'P' | 'V' | 'I' | 'fp1' | 'fp2' | 'f' | 'bancoQ' | 'bancoV';

export interface EntradaFP {
  sistema: Sistema;
  modo: Modo;
  /** Potencia activa (kW). Obligatoria en modo «potencia». */
  P?: number | undefined;
  /** Tensión entre fases V_L (trifásico) o del circuito (monofásico), en V. Obligatoria en «medicion». */
  V?: number | undefined;
  /** Corriente de línea (A). Obligatoria en «medicion». */
  I?: number | undefined;
  /** FP actual (0 < FP ≤ 1, en atraso). */
  fp1?: number | undefined;
  /** FP deseado (opcional: sin él solo se calcula el triángulo actual). */
  fp2?: number | undefined;
  /** Conexión del banco trifásico (defecto: triángulo). */
  conexion?: Conexion | undefined;
  /** Frecuencia en Hz (defecto: 60). */
  f?: number | undefined;
  /** Potencia nominal de un banco comercial que se quiere comprobar (kVAR). */
  bancoQ?: number | undefined;
  /** Tensión nominal de ese banco (V). Defecto: la tensión de la red. */
  bancoV?: number | undefined;
}

export interface EstadoPotencia {
  /** kW */
  P: number;
  /** kVAR (negativa = capacitiva) */
  Q: number;
  /** kVA */
  S: number;
  fp: number;
  /** grados (negativo = capacitivo) */
  phi: number;
  caracter: 'inductivo' | 'capacitivo' | 'resistivo';
  /** Corriente de línea (A), si se conoce la tensión. */
  I?: number | undefined;
}

export interface Capacitor {
  conexion: Conexion | 'monofasico';
  /** Capacitancia de cada capacitor (por fase), en µF. */
  C: number;
  /** Tensión que ve cada capacitor (V). */
  Vc: number;
  /** Potencia de cada capacitor (kVAR). */
  Qcap: number;
  /** Corriente de cada capacitor (A). */
  Icap: number;
  /** Corriente de línea que toma el banco (A). */
  Ilinea: number;
}

export interface Correccion {
  despues: EstadoPotencia;
  /** Potencia reactiva del banco (kVAR, total). */
  Qc: number;
  /** kVAR por fase (trifásico). */
  QcFase?: number | undefined;
  /** Fracción en que baja la corriente de línea (1 − FP1/FP2), con P y V constantes. */
  reduccionI: number;
  /** Fracción en que bajan las pérdidas I²R de la línea (1 − (FP1/FP2)²). */
  reduccionPerdidas: number;
  /** S1 − S2 (kVA) que deja libre la corrección. */
  kvaLiberados: number;
  capacitor?: Capacitor | undefined;
}

export interface BancoComercial {
  Qn: number;
  /** Tensión nominal usada (V); undefined si no se conoce ninguna tensión. */
  Vn?: number | undefined;
  /** kVAR que entrega a la tensión de la red: Qn · (V/Vn)². */
  Qef: number;
  despues: EstadoPotencia;
}

export interface PasoCalculo {
  titulo: string;
  /** HTML corto y seguro (solo <sub>, <sup>, <strong>): lo genera esta biblioteca, nunca la persona. */
  html: string;
  nota?: string | undefined;
}

export interface ResultadoFP {
  ok: true;
  sistema: Sistema;
  modo: Modo;
  f: number;
  V?: number | undefined;
  conexion?: Conexion | undefined;
  antes: EstadoPotencia;
  correccion?: Correccion | undefined;
  banco?: BancoComercial | undefined;
  pasos: PasoCalculo[];
  avisos: string[];
}

export interface FalloFP {
  ok: false;
  /** Campos con un valor fuera de rango (mensaje para la persona). */
  errores: Partial<Record<Campo, string>>;
  /** Campos obligatorios vacíos. */
  faltan: Campo[];
}

export const FRECUENCIA_DEFECTO = 60;
const RAIZ3 = Math.sqrt(3);
const GRADOS = 180 / Math.PI;

/* ------------------------------------------------------------------ fórmulas */

/** tan φ a partir del FP (0 < FP ≤ 1): √(1 − FP²) / FP. */
export function tanDesdeFP(fp: number): number {
  if (!(fp > 0 && fp <= 1)) throw new RangeError(`FP fuera de rango: ${fp}`);
  return Math.sqrt(1 - fp * fp) / fp;
}

/** φ en grados a partir del FP: arccos FP. */
export function anguloDesdeFP(fp: number): number {
  if (!(fp > 0 && fp <= 1)) throw new RangeError(`FP fuera de rango: ${fp}`);
  return Math.acos(fp) * GRADOS;
}

/** Potencia del banco (kVAR) para llevar P (kW) de fp1 a fp2: Qc = P · (tan φ1 − tan φ2). */
export function potenciaBanco(P: number, fp1: number, fp2: number): number {
  return P * (tanDesdeFP(fp1) - tanDesdeFP(fp2));
}

/** Potencia activa (kW) a partir de V (V), I (A) y FP. */
export function potenciaActiva(sistema: Sistema, V: number, I: number, fp: number): number {
  return ((sistema === 'trifasico' ? RAIZ3 : 1) * V * I * fp) / 1000;
}

/** Corriente de línea (A) de una carga de P (kW) con FP a la tensión V (V). */
export function corrienteLinea(sistema: Sistema, P: number, V: number, fp: number): number {
  return (P * 1000) / ((sistema === 'trifasico' ? RAIZ3 : 1) * V * fp);
}

/**
 * Capacitancia por fase (µF) de un banco de Qc (kVAR) a la tensión V (V, entre fases si es trifásico):
 * triángulo C = Qc / (3 · 2πf · V_L²); estrella C = Qc / (2πf · V_L²); monofásico C = Qc / (2πf · V²).
 */
export function capacitanciaPorFase(sistema: Sistema, conexion: Conexion, Qc: number, V: number, f: number): number {
  const w = 2 * Math.PI * f;
  const q = Qc * 1000;
  const faradios = sistema === 'monofasico' ? q / (w * V * V) : conexion === 'triangulo' ? q / (3 * w * V * V) : q / (w * V * V);
  return faradios * 1e6;
}

/** Datos de cada capacitor del banco (tensión, potencia, corriente) y corriente de línea. */
export function datosCapacitor(sistema: Sistema, conexion: Conexion, Qc: number, V: number, f: number): Capacitor {
  const C = capacitanciaPorFase(sistema, conexion, Qc, V, f);
  if (sistema === 'monofasico') {
    const I = (Qc * 1000) / V;
    return { conexion: 'monofasico', C, Vc: V, Qcap: Qc, Icap: I, Ilinea: I };
  }
  const Vc = conexion === 'triangulo' ? V : V / RAIZ3;
  const Qcap = Qc / 3;
  return { conexion, C, Vc, Qcap, Icap: (Qcap * 1000) / Vc, Ilinea: (Qc * 1000) / (RAIZ3 * V) };
}

/** kVAR que entrega un capacitor de Qn (kVAR) y tensión nominal Vn conectado a V: Qn · (V/Vn)². */
export function potenciaEfectiva(Qn: number, Vn: number, V: number): number {
  return Qn * (V / Vn) ** 2;
}

/** Estado del triángulo para P (kW) y Q (kVAR) (Q < 0 = capacitivo). */
export function estadoPotencia(P: number, Q: number, sistema: Sistema, V?: number): EstadoPotencia {
  const S = Math.hypot(P, Q);
  const fp = P / S;
  const e: EstadoPotencia = {
    P,
    Q,
    S,
    fp,
    phi: Math.atan2(Q, P) * GRADOS,
    caracter: Math.abs(Q) < 1e-9 * P ? 'resistivo' : Q > 0 ? 'inductivo' : 'capacitivo',
  };
  if (V !== undefined) e.I = corrienteLinea(sistema, P, V, fp);
  return e;
}

/* ------------------------------------------------------------------ lectura de campos */

/**
 * Lee un número escrito por la persona (coma o punto decimal, unidad al final).
 * Devuelve undefined si el texto está vacío y null si no es un número.
 */
export function leerCampo(texto: string): number | null | undefined {
  if (texto.trim() === '') return undefined;
  return leerNumero(texto);
}

/** Como leerCampo, pero «85 %» se lee como 0,85. */
export function leerFP(texto: string): number | null | undefined {
  const v = leerCampo(texto);
  if (v === undefined || v === null) return v;
  return /%\s*$/.test(texto) ? v / 100 : v;
}

/* ------------------------------------------------------------------ formato */

const MENOS = '−';

function signo(s: string): string {
  return s.replace(/^-/, MENOS);
}

/** Número con `d` decimales fijos y coma decimal: fijo(85.92, 1) → «85,9». */
export function fijo(x: number, d: number): string {
  return signo(formatearNumero(x, { decimales: d }));
}

/**
 * Número con `n` cifras significativas: cifras(34.576) → «34,58». Con `recortar` (defecto) quita los
 * ceros sobrantes (para datos: «50», «0,5»); sin él los deja (para resultados en columna: «51,00»).
 */
export function cifras(x: number, n = 4, recortar = true): string {
  if (x === 0 || !Number.isFinite(x)) return fijo(x, 0);
  const d = Math.min(6, Math.max(0, n - 1 - Math.floor(Math.log10(Math.abs(x)))));
  const s = fijo(x, d);
  return recortar && s.includes(',') ? s.replace(/0+$/, '').replace(/,$/, '') : s;
}

/** FP con 2 o 3 decimales: 0.7 → «0,70»; 0.955 → «0,955»; 0.97734 → «0,977». */
export function fmtFP(fp: number): string {
  const s = fijo(fp, 3);
  return s.endsWith('0') ? s.slice(0, -1) : s;
}

/** Ángulo con 1 decimal y sin espacio: «45,6°». */
export function fmtAngulo(grados: number): string {
  return `${fijo(grados, 1)}°`;
}

/** Porcentaje con 1 decimal: 0.263 → «26,3 %». */
export function fmtPorcentaje(fraccion: number): string {
  return `${fijo(fraccion * 100, 1)} %`;
}

/** tan φ con 4 decimales: «1,0202». */
export function fmtTan(t: number): string {
  return fijo(t, 4);
}

/** Corriente a 0,1 A: «85,9 A». */
export function fmtCorriente(I: number): string {
  return `${fijo(I, 1)} A`;
}

/* ------------------------------------------------------------------ cálculo completo */

const NOMBRE: Record<Campo, string> = {
  P: 'la potencia activa',
  V: 'la tensión',
  I: 'la corriente',
  fp1: 'el FP actual',
  fp2: 'el FP deseado',
  f: 'la frecuencia',
  bancoQ: 'la potencia del banco',
  bancoV: 'la tensión nominal del banco',
};

/** Nombre del campo para mensajes («la potencia activa»). */
export function nombreCampo(c: Campo): string {
  return NOMBRE[c];
}

function validar(e: EntradaFP): FalloFP | null {
  const errores: Partial<Record<Campo, string>> = {};
  const faltan: Campo[] = [];
  const positivo = (c: Campo, v: number | undefined, obligatorio: boolean): void => {
    if (v === undefined || Number.isNaN(v)) {
      if (obligatorio) faltan.push(c);
      return;
    }
    if (!Number.isFinite(v) || v <= 0) errores[c] = `Escribe ${NOMBRE[c]} como un número mayor que 0.`;
  };
  const fp = (c: 'fp1' | 'fp2', v: number | undefined, obligatorio: boolean): void => {
    if (v === undefined || Number.isNaN(v)) {
      if (obligatorio) faltan.push(c);
      return;
    }
    if (!(v > 0 && v <= 1)) errores[c] = 'El FP va de 0 a 1 (por ejemplo, 0,85). Si lo tienes en porcentaje, escribe «85 %».';
  };
  const medicion = e.modo === 'medicion';
  positivo('P', medicion ? undefined : e.P, !medicion);
  positivo('V', e.V, medicion || e.bancoV !== undefined);
  positivo('I', medicion ? e.I : undefined, medicion);
  fp('fp1', e.fp1, true);
  fp('fp2', e.fp2, false);
  if (e.f !== undefined) {
    if (!(e.f > 0 && e.f <= 1000)) errores.f = 'Escribe la frecuencia en Hz (en Venezuela, 60).';
  }
  positivo('bancoQ', e.bancoQ, e.bancoV !== undefined);
  positivo('bancoV', e.bancoV, false);
  return Object.keys(errores).length || faltan.length ? { ok: false, errores, faltan } : null;
}

const sub = (s: string): string => `<sub>${s}</sub>`;

/**
 * Calcula el triángulo actual, la corrección (si hay FP deseado mayor que el actual), la capacitancia
 * por fase (si hay tensión) y el resultado de un banco comercial (si se indica). No lanza.
 */
export function calcularFP(e: EntradaFP): ResultadoFP | FalloFP {
  const fallo = validar(e);
  if (fallo) return fallo;
  const tri = e.sistema === 'trifasico';
  const f = e.f ?? FRECUENCIA_DEFECTO;
  const V = e.V;
  const fp1 = e.fp1 as number;
  const conexion: Conexion = e.conexion ?? 'triangulo';
  const pasos: PasoCalculo[] = [];
  const avisos: string[] = [];
  // Datos tal como se escribieron; resultados con 4 cifras significativas.
  const kW = (x: number): string => (e.modo === 'potencia' ? `${cifras(x, 6)} kW` : `${cifras(x, 4, false)} kW`);
  const kVAR = (x: number): string => `${cifras(x, 4, false)} kVAR`;
  const kVA = (x: number): string => `${cifras(x, 4, false)} kVA`;
  const vNom = tri ? `V${sub('L')}` : 'V';
  const raiz = tri ? '√3 · ' : '';

  // 1. Potencia activa
  let P: number;
  if (e.modo === 'medicion') {
    const I = e.I as number;
    P = potenciaActiva(e.sistema, V as number, I, fp1);
    pasos.push({
      titulo: 'Potencia activa',
      html:
        `P = ${raiz}${vNom} · I · FP${sub('1')} = ${raiz}${cifras(V as number)} V · ${cifras(I)} A · ${fmtFP(fp1)} ` +
        `= <strong>${kW(P)}</strong>`,
      nota: 'Se divide entre 1000 para pasar de W a kW.',
    });
  } else {
    P = e.P as number;
    pasos.push({ titulo: 'Potencia activa', html: `P = <strong>${kW(P)}</strong> (dato)` });
  }

  // 2. Triángulo actual
  const t1 = tanDesdeFP(fp1);
  const phi1 = anguloDesdeFP(fp1);
  const Q1 = P * t1;
  const antes = estadoPotencia(P, Q1, e.sistema, V);
  pasos.push({
    titulo: 'Ángulo actual',
    html: `φ${sub('1')} = arccos FP${sub('1')} = arccos ${fmtFP(fp1)} = ${fmtAngulo(phi1)}; tan φ${sub('1')} = <strong>${fmtTan(t1)}</strong>`,
  });
  pasos.push({
    titulo: 'Potencias reactiva y aparente actuales',
    html:
      `Q${sub('1')} = P · tan φ${sub('1')} = ${kW(P)} · ${fmtTan(t1)} = <strong>${kVAR(Q1)}</strong>; ` +
      `S${sub('1')} = P / FP${sub('1')} = ${kW(P)} / ${fmtFP(fp1)} = <strong>${kVA(antes.S)}</strong>`,
  });
  if (V !== undefined && e.modo === 'potencia' && antes.I !== undefined) {
    pasos.push({
      titulo: 'Corriente actual',
      html:
        `I${sub('1')} = P / (${raiz}${vNom} · FP${sub('1')}) = ${cifras(P * 1000, 5)} W / (${raiz}${cifras(V)} V · ${fmtFP(fp1)}) ` +
        `= <strong>${fmtCorriente(antes.I)}</strong>`,
    });
  }
  if (V === undefined) avisos.push('Escribe la tensión para calcular las corrientes y la capacitancia por fase.');

  const r: ResultadoFP = { ok: true, sistema: e.sistema, modo: e.modo, f, V, antes, pasos, avisos };
  if (tri) r.conexion = conexion;

  // 3. Corrección
  const fp2 = e.fp2;
  if (fp2 !== undefined) {
    if (fp2 <= fp1 + 1e-12) {
      avisos.push(`El FP actual (${fmtFP(fp1)}) ya es igual o mayor que el deseado (${fmtFP(fp2)}): no hace falta banco de capacitores.`);
    } else {
      const t2 = tanDesdeFP(fp2);
      const Qc = P * (t1 - t2);
      const Q2 = Q1 - Qc;
      const despues = estadoPotencia(P, Q2, e.sistema, V);
      const c: Correccion = {
        despues,
        Qc,
        reduccionI: 1 - fp1 / fp2,
        reduccionPerdidas: 1 - (fp1 / fp2) ** 2,
        kvaLiberados: antes.S - despues.S,
      };
      if (tri) c.QcFase = Qc / 3;
      pasos.push({
        titulo: 'Ángulo deseado',
        html: `φ${sub('2')} = arccos ${fmtFP(fp2)} = ${fmtAngulo(anguloDesdeFP(fp2))}; tan φ${sub('2')} = <strong>${fmtTan(t2)}</strong>`,
      });
      pasos.push({
        titulo: 'Potencia del banco',
        html:
          `Q${sub('c')} = P · (tan φ${sub('1')} − tan φ${sub('2')}) = ${kW(P)} · (${fmtTan(t1)} − ${fmtTan(t2)}) ` +
          `= <strong>${kVAR(Qc)}</strong>`,
        nota: 'El banco aporta la reactiva que falta; la potencia activa P no cambia.',
      });
      pasos.push({
        titulo: 'Triángulo corregido',
        html:
          `Q${sub('2')} = Q${sub('1')} − Q${sub('c')} = ${cifras(Q1, 4, false)} − ${cifras(Qc, 4, false)} = <strong>${kVAR(Q2)}</strong>; ` +
          `S${sub('2')} = P / FP${sub('2')} = <strong>${kVA(despues.S)}</strong>`,
      });
      if (V !== undefined && despues.I !== undefined && antes.I !== undefined) {
        pasos.push({
          titulo: 'Corriente corregida',
          html:
            `I${sub('2')} = P / (${raiz}${vNom} · FP${sub('2')}) = ${cifras(P * 1000, 5)} W / (${raiz}${cifras(V)} V · ${fmtFP(fp2)}) ` +
            `= <strong>${fmtCorriente(despues.I)}</strong>`,
          nota: `La corriente baja ${fmtPorcentaje(c.reduccionI)} (I${sub('2')}/I${sub('1')} = FP${sub('1')}/FP${sub('2')}) y las pérdidas I²R de la línea, cerca de ${fmtPorcentaje(c.reduccionPerdidas)}.`,
        });
        const cap = datosCapacitor(e.sistema, conexion, Qc, V, f);
        c.capacitor = cap;
        const ve = `2π · ${cifras(f)} Hz`;
        const qVar = `${cifras(Qc * 1000, 5)} VAR`;
        if (!tri) {
          pasos.push({
            titulo: 'Capacitancia',
            html: `C = Q${sub('c')} / (2πf · V²) = ${qVar} / (${ve} · (${cifras(V)} V)²) = <strong>${cifras(cap.C, 4, false)} µF</strong>`,
          });
        } else if (conexion === 'triangulo') {
          pasos.push({
            titulo: 'Capacitancia por fase (triángulo)',
            html:
              `C = Q${sub('c')} / (3 · 2πf · V${sub('L')}²) = ${qVar} / (3 · ${ve} · (${cifras(V)} V)²) ` +
              `= <strong>${cifras(cap.C, 4, false)} µF</strong>`,
            nota: `Cada capacitor queda entre dos fases: ve V${sub('L')} = ${cifras(V)} V y aporta Q${sub('c')}/3 = ${kVAR(cap.Qcap)}.`,
          });
        } else {
          pasos.push({
            titulo: 'Capacitancia por fase (estrella)',
            html:
              `C = Q${sub('c')} / (2πf · V${sub('L')}²) = ${qVar} / (${ve} · (${cifras(V)} V)²) = <strong>${cifras(cap.C, 4, false)} µF</strong>`,
            nota: `Cada capacitor queda entre fase y neutro del banco: ve V${sub('L')}/√3 = ${cifras(cap.Vc)} V y aporta Q${sub('c')}/3 = ${kVAR(cap.Qcap)}. Necesita el triple de µF que en triángulo.`,
          });
        }
      }
      if (fp2 > 0.98) {
        avisos.push(
          'Con un FP deseado tan cerca de 1, un banco fijo puede dejar la instalación capacitiva cuando baja la carga. Lo usual es apuntar a 0,95–0,98 o usar un banco automático por pasos.',
        );
      }
      r.correccion = c;
    }
  }

  // 4. Banco comercial
  if (e.bancoQ !== undefined) {
    const Vn = e.bancoV ?? V;
    const Qef = Vn !== undefined && V !== undefined ? potenciaEfectiva(e.bancoQ, Vn, V) : e.bancoQ;
    const Q3 = Q1 - Qef;
    const despues = estadoPotencia(P, Q3, e.sistema, V);
    r.banco = { Qn: e.bancoQ, Vn, Qef, despues };
    const ajuste =
      e.bancoV !== undefined && V !== undefined
        ? `Q${sub('ef')} = Q${sub('n')} · (V / V${sub('n')})² = ${cifras(e.bancoQ, 6)} kVAR · (${cifras(V)} V / ${cifras(e.bancoV)} V)² = <strong>${kVAR(Qef)}</strong>; `
        : `Q${sub('ef')} = <strong>${kVAR(Qef)}</strong>; `;
    pasos.push({
      titulo: 'Banco comercial',
      html:
        ajuste +
        `Q${sub('3')} = Q${sub('1')} − Q${sub('ef')} = ${kVAR(Q3)}; FP${sub('3')} = P / √(P² + Q${sub('3')}²) = <strong>${fmtFP(despues.fp)}</strong>` +
        (despues.caracter === 'capacitivo' ? ' (capacitivo)' : ''),
      nota: e.bancoV !== undefined ? 'Un capacitor entrega su potencia nominal solo a su tensión nominal: la potencia varía con el cuadrado de la tensión.' : undefined,
    });
    if (e.bancoV !== undefined && V !== undefined && V > e.bancoV * 1.0001) {
      avisos.push(`La red (${cifras(V)} V) supera la tensión nominal del banco (${cifras(e.bancoV)} V): elige capacitores de tensión nominal igual o mayor que la de la red.`);
    }
    if (despues.caracter === 'capacitivo') {
      avisos.push(`Con ese banco la instalación queda capacitiva (FP ${fmtFP(despues.fp)} en adelanto): es una sobrecorrección.`);
    } else if (fp2 !== undefined && despues.fp < fp2 - 5e-4) {
      avisos.push(`Ese banco no alcanza el FP deseado: el FP queda en ${fmtFP(despues.fp)}.`);
    }
  }
  return r;
}
