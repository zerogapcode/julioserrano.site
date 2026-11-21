/**
 * SIM-05 «diagnostico»: tipos del banco de diagnóstico (falla oculta + multímetro virtual).
 * Puro: sin APIs del navegador. Lo usan el componente (build), el custom element y las pruebas.
 */
import type { FaultKind, Netlist } from '../../ladder/types.ts';

export type Nivel = 'basico' | 'intermedio' | 'avanzado';
export type ModoMedida = 'voltios' | 'ohmios';

/** Falla del catálogo (frontmatter `fallas` del simulador). */
export interface FallaBanco {
  id: string;
  nivel: Nivel;
  tipo: FaultKind;
  objetivo: string;
  sintoma: string;
  explicacion: string;
  medicionClave?: string;
  /** Índice en `ConfigBanco.cableados` del circuito realmente cableado (errores de diseño, p. ej. D11). */
  cableado?: number;
}

/**
 * Situación del tablero en la que se hace una medición de la ruta experta.
 *  - por defecto: -Q1 cerrado, sin bloqueo y SIN ningún pulsador pulsado;
 *  - `pulsados`: exactamente esos pulsadores mantenidos;
 *  - `energizados`: esas bobinas tienen que estar energizadas (p. ej. el motor en marcha);
 *  - `bloqueo`: -Q1 abierto, candado y ausencia de tensión verificada; `manual`: contactores
 *    accionados a mano bajo bloqueo (prueba de sus contactos con el óhmetro);
 *  - `libre`: cualquier situación con -Q1 cerrado (mediciones de potencia).
 */
export interface Condicion {
  pulsados?: readonly string[];
  energizados?: readonly string[];
  bloqueo?: boolean;
  manual?: readonly string[];
  libre?: boolean;
}

/** Un paso de la ruta de un técnico con experiencia. */
export interface PasoRuta {
  en: Condicion;
  roja: string;
  negra: string;
  /** Defecto: voltios. */
  modo?: ModoMedida;
  /** El paso pide el voltímetro en LoZ (tensión fantasma). */
  loz?: boolean;
  /** Lectura esperada tal como sale en la pantalla («120 V», «0 V», «OL», «0,1 Ω», «208 V»). Las pruebas la comprueban. */
  espera: string;
  /** Qué te dice esa lectura. */
  porque: string;
}

/** Punto de prueba del multímetro. */
export interface PuntoBanco {
  id: string;
  etiqueta: string;
  ambito: 'mando' | 'potencia';
}

/** Opción del formulario de diagnóstico (varias opciones pueden apuntar al mismo objetivo: bobina y contactos principales de -K1). */
export interface OpcionDx {
  valor: string;
  objetivo: string;
  etiqueta: string;
  grupo: string;
  tipos: FaultKind[];
}

/** Datos del banco que viajan del build al navegador (JSON). */
export interface ConfigBanco {
  /** Slug del simulador (progreso). */
  id: string;
  principal: Netlist;
  cableados: Netlist[];
  fallas: FallaBanco[];
  rutas: Record<string, PasoRuta[]>;
  puntos: PuntoBanco[];
  opciones: OpcionDx[];
}

/** Lo que estaba pasando en el tablero cuando se midió. */
export interface Instantanea {
  pulsados: string[];
  energizados: string[];
  q1: boolean;
  bloqueo: boolean;
  manual: string[];
}

export interface Medida {
  /** Número de medición (desde 1). */
  n: number;
  /** Tiempo de simulación (ms). */
  t: number;
  roja: string;
  negra: string;
  modo: ModoMedida;
  loz: boolean;
  /** Texto de la pantalla: «120 V», «48 V», «OL», «80,0 Ω». */
  lectura: string;
  volts: number | null;
  ohmios: number | null;
  /** Aviso didáctico (lectura intermedia, punta flotante…). */
  aviso?: string;
  en: Instantanea;
  /** Igual que una medición anterior (mismos puntos, misma función y misma situación). */
  repetida: boolean;
}

export interface Descuento {
  motivo: string;
  puntos: number;
}

export interface Resultado {
  ok: boolean;
  mensaje: string;
}

export type Veredicto =
  | { tipo: 'correcto'; equivalente: boolean; informe: Informe }
  | { tipo: 'elemento'; mensaje: string }
  | { tipo: 'incorrecto'; mensaje: string }
  | { tipo: 'incompleto'; mensaje: string }
  | { tipo: 'cerrado'; mensaje: string };

export interface PasoInforme {
  paso: PasoRuta;
  /** Texto de la situación («con -S2 pulsado»). */
  situacion: string;
  /** Lectura del paso en este caso, calculada con el motor. */
  lectura: string;
  /** Número de tu medición que coincide con este paso (o null si no la hiciste). */
  tuya: number | null;
}

export interface Informe {
  falla: FallaBanco;
  acierto: boolean;
  equivalente: boolean;
  mediciones: number;
  expertas: number;
  ruta: PasoInforme[];
  repetidas: number;
  puntos: number;
  descuentos: Descuento[];
}
