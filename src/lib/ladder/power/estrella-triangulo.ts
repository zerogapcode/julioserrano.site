/**
 * Plantilla «estrella-triangulo» (orden: `Q1 K1 K2 K3 F2 M1` = línea, estrella, triángulo), según
 * el circuito canónico de SIM-04: -K1 lleva L1-L2-L3 a U1-V1-W1; -K2 une U2-V2-W2 (estrella);
 * -K3 cierra el triángulo derivado de la salida de -K1, ANTES de -F2 (U1–W2, V1–U2, W1–V2), como en
 * SIM-04, M5-L06 y P13: -F2 lleva solo la corriente de un devanado (ajuste In/√3). Aquí -F2 es
 * transparente (no se modela como nodo), así que el análisis eléctrico no depende de ese punto. Se analiza polo por polo:
 *  - línea + estrella  → ESTRELLA (≈ 1/3 de corriente y de par);
 *  - solo línea        → CONMUTACIÓN (devanados abiertos: el eje sigue por inercia);
 *  - línea + triángulo → TRIÁNGULO (con un polo de -K3 abierto: triángulo abierto, desequilibrio);
 *  - línea + estrella + triángulo → cortocircuito entre fases: -Q1 dispara
 *    (sin -K1, -K2 y -K3 solo unen bornes sin tensión);
 *  - un polo de -K1 o de -K2 que no cierra → dos fases;
 *  - triángulo con error de cableado → el motor frena y -Q1 dispara.
 */
import type { Borne, ResultadoPotencia, EntradaPotencia } from './comun.ts';
import {
  CALOR_ESTRELLA_PESADA,
  CALOR_SOBRECARGA,
  T90_ESTRELLA_MS,
  TAU_PARADA_MS,
  VEL_ESTRELLA,
  algunPolo,
  analizarRed,
  corrienteEstrella,
  cortocircuito,
  designacion as d,
  desequilibrado,
  dosFases,
  enMarcha,
  fasesPresentes,
  parado,
  polosDe,
  tauPara,
  todosLosPolos,
} from './comun.ts';

const POLOS = [
  ...polosDe('linea', ['U1', 'V1', 'W1']),
  ...polosDe('estrella', ['Y', 'Y', 'Y'], ['U2', 'V2', 'W2']),
  ...polosDe('triangulo', ['W2', 'U2', 'V2'], ['U1', 'V1', 'W1']),
];
const DEVANADOS: readonly (readonly [Borne, Borne])[] = [
  ['U1', 'U2'],
  ['V1', 'V2'],
  ['W1', 'W2'],
];

export function estrellaTriangulo(e: EntradaPotencia): ResultadoPotencia {
  const n = fasesPresentes(e.fases);
  const m = d(e.tags.motor, 'M1');
  const r = analizarRed(e, POLOS, DEVANADOS);
  if (r.corto) {
    return cortocircuito(
      e,
      `Cortocircuito entre fases: ${d(e.tags.estrella, 'K2')} (estrella) y ${d(e.tags.triangulo, 'K3')} (triángulo) cerrados a la vez`,
    );
  }
  if (algunPolo(e, 'linea') && algunPolo(e, 'triangulo') && e.errorCableado.triangulo && n >= 2) {
    return cortocircuito(e, `Conexión del triángulo errada: el motor ${m} frena y -Q1 dispara`);
  }
  if (r.fasesConectadas === 3) {
    if (r.triangulo === 3) return enMarcha(e, 'triangulo', 'triangulo', 1, `Motor ${m} en marcha en triángulo`, r.fasesMotor);
    if (r.estrella === 3) {
      const vObj = VEL_ESTRELLA[e.carga] - (e.sobrecarga ? 0.05 : 0);
      const calor = e.sobrecarga ? CALOR_SOBRECARGA : e.carga === 'pesada' ? CALOR_ESTRELLA_PESADA : 0;
      return {
        motor: 'estrella',
        etapa: 'estrella',
        sentido: 1,
        corto: null,
        velObjetivo: vObj,
        tauMs: tauPara(T90_ESTRELLA_MS[e.carga], vObj),
        corrienteRel: corrienteEstrella(e.vel, e.carga, e.sobrecarga),
        calentamiento: calor,
        causaCalor: e.sobrecarga ? 'sobrecarga' : calor > 0 ? 'estrella-prolongada' : null,
        fasesMotor: r.fasesMotor,
        texto: `Motor ${m} arrancando en estrella`,
      };
    }
    return desequilibrado(
      e,
      'triangulo',
      'triangulo',
      1,
      `Motor ${m} en triángulo abierto (un devanado sin corriente): corriente desequilibrada; el relé térmico debe disparar`,
      r.fasesMotor,
    );
  }
  if (r.fasesConectadas === 2) return dosFases(e, 1, r.fasesMotor);
  const linea = todosLosPolos(e, 'linea');
  if (linea && n >= 2) {
    // Solo el contactor de línea: los devanados quedan abiertos en un extremo.
    return {
      ...parado(e, `Conmutación estrella → triángulo: ${m} gira por inercia sin corriente`, r.fasesMotor),
      etapa: 'conmutacion',
      tauMs: TAU_PARADA_MS[e.carga],
    };
  }
  return parado(e, linea && n < 2 ? `Motor ${m} sin tensión` : undefined, r.fasesMotor);
}
