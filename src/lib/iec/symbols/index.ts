/**
 * Registro EXPLÍCITO de símbolos IEC 60617 (sin import.meta.glob: debe correr en Node).
 * Para añadir un símbolo: crear symbols/<id>.ts (export default SymbolDef) y registrarlo aquí.
 */
import type { Pt, SymbolDef } from '../types.ts';
import amperimetro from './amperimetro.ts';
import bobina from './bobina.ts';
import bobinaRetardoOff from './bobina-retardo-off.ts';
import bobinaRetardoOn from './bobina-retardo-on.ts';
import bocina from './bocina.ts';
import borne from './borne.ts';
import capacitor from './capacitor.ts';
import contactoConmutado from './contacto-conmutado.ts';
import contactoNa from './contacto-na.ts';
import contactoNc from './contacto-nc.ts';
import contactor3p, { polos as polosContactor } from './contactor-3p.ts';
import dps from './dps.ts';
import fusible from './fusible.ts';
import guardamotor3p, { polos as polosGuardamotor } from './guardamotor-3p.ts';
import inductancia from './inductancia.ts';
import interruptor3p, { polos as polosInterruptor } from './interruptor-3p.ts';
import interruptorAutomatico from './interruptor-automatico.ts';
import lampara from './lampara.ts';
import motor1f from './motor-1f.ts';
import motor3f, { polos as polosMotor } from './motor-3f.ts';
import releSupervision from './rele-supervision.ts';
import releTermico3p, { polos as polosTermico } from './rele-termico-3p.ts';
import resistencia from './resistencia.ts';
import seccionador3p, { polos as polosSeccionador } from './seccionador-3p.ts';
import sensor3h from './sensor-3h.ts';
import tierra from './tierra.ts';
import transformador from './transformador.ts';
import voltimetro from './voltimetro.ts';

const LISTA: readonly SymbolDef[] = [
  contactoNa,
  contactoNc,
  contactoConmutado,
  bobina,
  bobinaRetardoOn,
  bobinaRetardoOff,
  lampara,
  bocina,
  fusible,
  interruptorAutomatico,
  guardamotor3p,
  releTermico3p,
  releSupervision,
  dps,
  seccionador3p,
  interruptor3p,
  contactor3p,
  transformador,
  motor3f,
  motor1f,
  sensor3h,
  amperimetro,
  voltimetro,
  tierra,
  borne,
  resistencia,
  capacitor,
  inductancia,
];

/** Todos los símbolos por id. */
export const SIMBOLOS: Record<string, SymbolDef> = Object.fromEntries(LISTA.map((d) => [d.id, d]));

/** Nombres alternativos aceptados por getSymbol (no aparecen en SIMBOLOS). */
export const ALIAS: Readonly<Record<string, string>> = { pararrayos: 'dps' };

/** Devuelve el símbolo o lanza un error claro con la lista de ids válidos. */
export function getSymbol(id: string): SymbolDef {
  const real = ALIAS[id] ?? id;
  const d = SIMBOLOS[real];
  if (!d) {
    throw new Error(`Símbolo IEC desconocido: «${id}». Ids válidos: ${Object.keys(SIMBOLOS).sort().join(', ')}.`);
  }
  return d;
}

/** ¿Existe el símbolo (o su alias)? */
export function hasSymbol(id: string): boolean {
  return (ALIAS[id] ?? id) in SIMBOLOS;
}

export interface AnclajePolo {
  top: Pt;
  bottom: Pt;
}

/** Anclajes por polo de los símbolos tripolares (L1, L2, L3), relativos al origen del símbolo. */
export const POLOS: Readonly<Record<string, readonly AnclajePolo[]>> = {
  'contactor-3p': polosContactor,
  'guardamotor-3p': polosGuardamotor,
  'interruptor-3p': polosInterruptor,
  'seccionador-3p': polosSeccionador,
  'rele-termico-3p': polosTermico,
  'motor-3f': polosMotor,
};

/** Anclajes de cada polo; para símbolos de un polo devuelve [anchors.top/bottom]. */
export function anclajesPolos(id: string): readonly AnclajePolo[] {
  const d = getSymbol(id);
  return POLOS[d.id] ?? [{ top: d.anchors.top, bottom: d.anchors.bottom }];
}
