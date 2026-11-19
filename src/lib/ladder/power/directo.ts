/**
 * Plantilla «directo»: -Q1 → -K1 → -F2 → -M1.
 * El motor marcha si llegan las tres fases a U1-V1-W1 (polos de -K1 cerrados); con dos fases queda
 * «dos-fases» (p. ej. pérdida de L3 o un polo de -K1 que no cierra).
 */
import type { ResultadoPotencia, EntradaPotencia } from './comun.ts';
import {
  ESTRELLA_INTERNA, analizarRed, designacion as d, dosFases, enMarcha, fasesPresentes, parado, polosDe, todosLosPolos,
} from './comun.ts';

const POLOS = polosDe('linea', ['U1', 'V1', 'W1']);

export function directo(e: EntradaPotencia): ResultadoPotencia {
  const r = analizarRed(e, POLOS, ESTRELLA_INTERNA);
  const m = d(e.tags.motor, 'M1');
  if (r.fasesConectadas === 3) return enMarcha(e, 'marcha', 'marcha', 1, `Motor ${m} en marcha`, r.fasesMotor);
  if (r.fasesConectadas === 2) return dosFases(e, 1, r.fasesMotor);
  const sinTension = todosLosPolos(e, 'linea') && fasesPresentes(e.fases) < 2;
  return parado(e, sinTension ? `Motor ${m} sin tensión` : undefined, r.fasesMotor);
}
