/**
 * Rutas expertas del banco de diagnóstico (SIM-05): por cada falla del catálogo
 * (src/content/simuladores/diagnostico.mdx), las mediciones que haría un técnico con experiencia,
 * en qué situación y qué le dice cada lectura. La lectura que se muestra la calcula el motor; el
 * campo `espera` lo comprueban las pruebas (rutas.test.ts) para que el texto no se desvíe del modelo.
 *
 * Método común: 1) ¿llega tensión a la carga? 2) sigue la tensión hasta donde se pierde.
 * Solo con -Q1 abierto, candado y ausencia de tensión verificada se usa el óhmetro.
 */
import type { Condicion, PasoRuta } from './tipos.ts';

const REPOSO: Condicion = {};
const CON_S2: Condicion = { pulsados: ['S2'] };
const MARCHA: Condicion = { energizados: ['K1'] };
const MARCHA_S1: Condicion = { pulsados: ['S1'], energizados: ['K1'] };
const BLOQUEO: Condicion = { bloqueo: true };
const BLOQUEO_K1: Condicion = { bloqueo: true, manual: ['K1'] };
const LIBRE: Condicion = { libre: true };

const SIN_TENSION_EN_BOBINA: PasoRuta = {
  en: CON_S2,
  roja: 'K1:A1',
  negra: 'N',
  espera: '0 V',
  porque: 'Con Marcha pulsada no llega tensión a la bobina: el corte está antes de ella, en la vía.',
};

export const RUTAS: Readonly<Record<string, readonly PasoRuta[]>> = {
  D01: [
    { en: REPOSO, roja: 'F3:1', negra: 'N', espera: '120 V', porque: 'Llega tensión al fusible: la red y -Q1 están bien.' },
    { en: REPOSO, roja: 'F3:2', negra: 'N', espera: '0 V', porque: 'Después del fusible no hay tensión: -F3 está abierto.' },
  ],
  D02: [
    SIN_TENSION_EN_BOBINA,
    { en: REPOSO, roja: 'F2:95', negra: 'N', espera: '120 V', porque: 'Al relé térmico llega tensión.' },
    { en: REPOSO, roja: 'F2:96', negra: 'N', espera: '0 V', porque: 'No sale por 96, y -H2 apagada dice que -F2 no disparó: el corte está en ese contacto o en su borne.' },
  ],
  D03: [
    SIN_TENSION_EN_BOBINA,
    { en: REPOSO, roja: 'S1:11', negra: 'N', espera: '120 V', porque: 'La tensión llega al pulsador de paro.' },
    { en: REPOSO, roja: 'S1:12', negra: 'N', espera: '0 V', porque: 'No sale por 12 aunque nadie lo pulsa: el contacto NC de -S1 está abierto.' },
  ],
  D04: [
    SIN_TENSION_EN_BOBINA,
    { en: CON_S2, roja: 'S2:13', negra: 'N', espera: '120 V', porque: 'Con -S2 pulsado, la tensión llega a la entrada de la marcha.' },
    { en: CON_S2, roja: 'S2:14', negra: 'N', espera: '0 V', porque: 'Y no pasa a 14 aunque está pulsado: el NA de -S2 no cierra.' },
  ],
  D05: [
    { en: CON_S2, roja: 'K1:A1', negra: 'N', espera: '120 V', porque: 'Mientras pulsas, la bobina recibe tensión y -K1 cierra: la bobina, el paro y la marcha están bien.' },
    {
      en: BLOQUEO_K1,
      modo: 'ohmios',
      roja: 'K1:13',
      negra: 'K1:14',
      espera: '380,3 Ω',
      porque:
        'Con -K1 accionado a mano, su 13-14 debería marcar 0,1 Ω. Marca cientos de ohmios: el contacto no cierra y el óhmetro lee el camino en paralelo por -H1 y la bobina.',
    },
  ],
  D06: [
    { en: CON_S2, roja: 'K1:A1', negra: 'N', espera: '120 V', porque: 'Con Marcha pulsada, la tensión llega a la bobina.' },
    { en: CON_S2, roja: 'K1:A1', negra: 'K1:A2', espera: '120 V', porque: 'Hay 120 V entre A1 y A2 y el contactor no se mueve: la bobina no deja pasar corriente.' },
    { en: BLOQUEO, modo: 'ohmios', roja: 'K1:A1', negra: 'K1:A2', espera: 'OL', porque: 'Sin tensión, una bobina sana marca unos 80 Ω en este modelo. OL: la bobina está abierta.' },
  ],
  D07: [
    { en: CON_S2, roja: 'K1:A1', negra: 'N', espera: '120 V', porque: 'Con Marcha pulsada, la tensión llega a A1.' },
    { en: CON_S2, roja: 'K1:A2', negra: 'N', espera: '120 V', porque: 'A2 debería estar a 0 V, unida al neutro. Con 120 V, el retorno de la bobina está abierto: no es la bobina, es el neutro.' },
  ],
  D08: [
    { en: MARCHA, roja: 'H1:X1', negra: 'H1:X2', espera: '120 V', porque: 'La lámpara tiene 120 V entre sus bornes y no enciende: está fundida.' },
  ],
  D09: [
    { en: REPOSO, roja: 'K1:A1', negra: 'N', espera: '0 V', porque: 'La bobina de -K1 no tiene tensión: el mando ya la soltó.' },
    { en: LIBRE, roja: 'pot:U1', negra: 'pot:V1', espera: '208 V', porque: 'Pero el motor sí la tiene: los contactos principales siguen cerrados sin bobina. Están soldados.' },
  ],
  D10: [
    { en: LIBRE, roja: 'pot:L1:Q1', negra: 'pot:L2:Q1', espera: '208 V', porque: 'A la salida de -Q1, entre L1 y L2 la tensión es normal.' },
    { en: LIBRE, roja: 'pot:L2:Q1', negra: 'pot:L3:Q1', espera: '0 V', porque: 'Entre L2 y L3 no hay tensión: falta L3.' },
    { en: LIBRE, roja: 'pot:L3', negra: 'pot:L1', espera: '0 V', porque: 'Antes de -Q1 tampoco: la fase se pierde aguas arriba, no en -Q1.' },
  ],
  D11: [
    { en: MARCHA_S1, roja: 'S1:12', negra: 'N', loz: true, espera: '0 V', porque: 'Con Paro pulsado, su contacto sí abre: con LoZ, después de -S1 no hay tensión (sin LoZ, ese tramo flotante da tensión fantasma).' },
    { en: MARCHA_S1, roja: 'K1:13', negra: 'N', espera: '120 V', porque: 'Pero la retención sigue recibiendo tensión: está conectada antes del paro. Es un error de cableado.' },
  ],
  D12: [
    { en: MARCHA, roja: 'H1:X1', negra: 'H1:X2', espera: '0 V', porque: 'La lámpara no recibe tensión: no es la lámpara.' },
    { en: MARCHA, roja: 'K1:44', negra: 'N', espera: '120 V', porque: 'El 43-44 de -K1 cierra y entrega tensión: el corte está en el conductor 5, entre -K1:44 y -H1:X1.' },
  ],
  D13: [
    { en: { energizados: ['K1'] }, roja: 'K1:A1', negra: 'N', espera: '120 V', porque: 'Nadie pulsa Marcha y la bobina tiene tensión: algo puentea a -S2, y -S2 no se ve hundido.' },
    { en: BLOQUEO, modo: 'ohmios', roja: 'K1:13', negra: 'K1:14', espera: '0,1 Ω', porque: 'Con -K1 en reposo, su NA 13-14 debería marcar OL. Marca 0,1 Ω: está soldado.' },
  ],
  D14: [
    { en: MARCHA_S1, roja: 'S1:11', negra: 'N', espera: '120 V', porque: 'Con Paro pulsado, la tensión llega a -S1.' },
    { en: MARCHA_S1, roja: 'S1:12', negra: 'N', espera: '120 V', porque: 'Y sigue saliendo por 12: el contacto NC no abre aunque el botón se hunde. El bloque de contactos está trabado.' },
  ],
  D15: [
    { en: REPOSO, roja: 'F2:95', negra: 'N', espera: '120 V', porque: 'Al relé térmico llega tensión.' },
    { en: REPOSO, roja: 'F2:96', negra: 'N', espera: '0 V', porque: 'El 95-96 está abierto y -H2 encendida lo confirma: el térmico disparó.' },
  ],
  D16: [
    SIN_TENSION_EN_BOBINA,
    { en: REPOSO, roja: 'S1:12', negra: 'N', espera: '120 V', porque: 'La tensión pasa el paro y llega al conductor 3.' },
    { en: REPOSO, roja: 'S2:13', negra: 'N', loz: true, espera: '0 V', porque: 'Al otro extremo del conductor 3 no llega. Con LoZ marca 0 V: los 48 V que da sin LoZ son tensión fantasma. El conductor 3 está cortado.' },
  ],
};
