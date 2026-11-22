/**
 * Situaciones del tablero: si una medición se hizo en la situación que pide un paso de la ruta
 * experta, y cómo se dicen en español.
 */
import type { Condicion, Instantanea } from './tipos.ts';

/* ------------------------------------------------------------------ situaciones */

function igual(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && [...a].sort().every((x, i) => x === [...b].sort()[i]);
}

/** ¿La situación del tablero al medir cumple la condición del paso? */
export function cumple(c: Condicion, i: Instantanea): boolean {
  if (c.bloqueo) return i.bloqueo && igual(c.manual ?? [], i.manual);
  if (i.bloqueo || !i.q1) return false;
  if (c.libre) return true;
  if (!igual(c.pulsados ?? [], i.pulsados)) return false;
  return (c.energizados ?? []).every((e) => i.energizados.includes(e));
}

const lista = (xs: readonly string[]) => xs.map((x) => `-${x}`).join(' y ');

/** «con -S2 pulsado», «en reposo», «bajo bloqueo, con -K1 accionado a mano»… */
export function textoCondicion(c: Condicion): string {
  if (c.bloqueo) return c.manual?.length ? `bajo bloqueo, con ${lista(c.manual)} accionado a mano` : 'bajo bloqueo (-Q1 abierto, candado y ausencia de tensión verificada)';
  if (c.libre) return 'con -Q1 cerrado';
  const p = c.pulsados ?? [];
  const e = c.energizados ?? [];
  if (e.length && p.length) return `con ${lista(e)} energizado y ${lista(p)} pulsado`;
  if (e.length) return `con ${lista(e)} energizado, sin pulsar nada`;
  if (p.length) return `con ${lista(p)} pulsado`;
  return 'en reposo, con -Q1 cerrado y sin pulsar nada';
}

/** Texto de la situación real al medir («con -S2 pulsado y -K1 energizado»). */
export function textoInstantanea(i: Instantanea): string {
  if (i.bloqueo) return i.manual.length ? `bajo bloqueo, ${lista(i.manual)} a mano` : 'bajo bloqueo';
  if (!i.q1) return '-Q1 abierto';
  const partes: string[] = [];
  if (i.pulsados.length) partes.push(`${lista(i.pulsados)} pulsado`);
  if (i.energizados.length) partes.push(`${lista(i.energizados)} energizado`);
  return partes.length ? partes.join(', ') : 'reposo';
}
