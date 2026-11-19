/**
 * Plantilla «inversion»: -K1 conecta L1→U1, L2→V1, L3→W1 (adelante); -K2 intercambia L1 y L3
 * (L1→W1, L2→V1, L3→U1: atrás). Se analiza polo por polo: -K1 y -K2 cerrados a la vez unen L1
 * con L3 (cortocircuito entre fases, -Q1 dispara); un polo que no cierra deja el motor en dos fases.
 */
import type { ResultadoPotencia, EntradaPotencia } from './comun.ts';
import {
  ESTRELLA_INTERNA, algunPolo, analizarRed, cortocircuito, designacion as d, dosFases, enMarcha, fasesPresentes, parado, polosDe,
  todosLosPolos,
} from './comun.ts';

const POLOS = [...polosDe('adelante', ['U1', 'V1', 'W1']), ...polosDe('atras', ['W1', 'V1', 'U1'])];

export function inversion(e: EntradaPotencia): ResultadoPotencia {
  const k1 = d(e.tags.adelante, 'K1');
  const k2 = d(e.tags.atras, 'K2');
  const m = d(e.tags.motor, 'M1');
  const r = analizarRed(e, POLOS, ESTRELLA_INTERNA);
  if (r.corto) return cortocircuito(e, `Cortocircuito ${r.corto.join('–')}: ${k1} y ${k2} cerrados a la vez`);
  if (r.fasesConectadas === 3) {
    return r.secuencia === -1
      ? enMarcha(e, 'atras', 'atras', -1, `Motor ${m} en marcha atrás`, r.fasesMotor)
      : enMarcha(e, 'adelante', 'adelante', 1, `Motor ${m} en marcha adelante`, r.fasesMotor);
  }
  if (r.fasesConectadas === 2) {
    const sentido: 1 | -1 = algunPolo(e, 'adelante') || !algunPolo(e, 'atras') ? 1 : -1;
    return dosFases(e, sentido, r.fasesMotor);
  }
  const cerrado = todosLosPolos(e, 'adelante') || todosLosPolos(e, 'atras');
  return parado(e, cerrado && fasesPresentes(e.fases) < 2 ? `Motor ${m} sin tensión` : undefined, r.fasesMotor);
}
