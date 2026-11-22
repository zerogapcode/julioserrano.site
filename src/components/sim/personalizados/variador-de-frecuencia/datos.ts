/**
 * Datos compartidos entre el build (Simulador.astro) y el navegador (variador-element.ts) del SIM-09.
 * Puro: sin DOM ni astro:*.
 */
import type { TipoFallaOculta } from '../../../../lib/sims/variador-de-frecuencia/modelo.ts';
import type { PasoEscenario } from '../../../../lib/sims/variador-de-frecuencia/escenarios.ts';

export type ModoVariador = 'libre' | 'guiado' | 'diagnostico';
export type NivelFalla = 'basico' | 'intermedio' | 'avanzado';

export interface EscenarioCliente {
  id: string;
  titulo: string;
  pasos: PasoEscenario[];
}

export interface FallaCliente {
  id: string;
  nivel: NivelFalla;
  tipo: TipoFallaOculta;
  objetivo: string;
  sintoma: string;
  explicacion: string;
  medicionClave?: string;
}

export interface ConfigVariador {
  id: string;
  codigo: string;
  titulo: string;
  compacto: boolean;
  modos: ModoVariador[];
  escenarios: EscenarioCliente[];
  fallas: FallaCliente[];
  estadoInicial: string[];
}

const ETIQUETAS: Readonly<Record<string, string>> = {
  'AI1|cable-abierto': 'Conductor del cursor de -R1 a AI1 suelto',
  'S1:13-14|contacto-abierto': 'Contacto 13-14 de -S1 (DI1) que no cierra',
  'S2:13-14|contacto-abierto': 'Contacto 13-14 de -S2 (DI2) que no cierra',
  'S1:13-14|contacto-soldado': 'Contacto 13-14 de -S1 (DI1) pegado',
  'S2:13-14|contacto-soldado': 'Contacto 13-14 de -S2 (DI2) pegado',
  'L1|perdida-de-fase': 'Falta la fase L1 en la entrada de -T1',
  'L2|perdida-de-fase': 'Falta la fase L2 en la entrada de -T1',
  'L3|perdida-de-fase': 'Falta la fase L3 en la entrada de -T1',
  'K2|error-de-cableado': '-K2 cierra después de dar marcha (secuencia mal cableada)',
  'K2|bobina-abierta': 'Bobina de -K2 abierta: el contactor de salida no cierra',
  'K2|contacto-soldado': 'Contactos de -K2 soldados',
  'P02|termico-disparado': 'P02 (corriente nominal del motor) mal programado',
  'H1|lampara-fundida': 'Lámpara -H1 fundida',
  'H2|lampara-fundida': 'Lámpara -H2 fundida',
};

/** Texto de una causa para la lista del diagnóstico. */
export function etiquetaFalla(objetivo: string, tipo: TipoFallaOculta): string {
  return ETIQUETAS[`${objetivo.replace(/^-/, '')}|${tipo}`] ?? `${objetivo}: ${tipo.replace(/-/g, ' ')}`;
}

/** Causas falsas que se mezclan con las del catálogo. */
export const DISTRACTORES: readonly string[] = [
  'Rampa de aceleración P05 demasiado corta',
  'Devanado del motor en cortocircuito',
  'IGBT del inversor dañado',
  'Referencia programada por teclado (P10 = 0) en vez de AI1',
];
