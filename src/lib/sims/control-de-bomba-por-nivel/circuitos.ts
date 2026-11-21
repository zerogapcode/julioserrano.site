/**
 * SIM-06 «Control de bomba por nivel»: circuitos de mando en el DSL ```esquema```
 * (docs/escritura/esquemas-dsl.md). Los dibuja y compila el componente en el build
 * (src/components/sim/personalizados/control-de-bomba-por-nivel/Simulador.astro) y los usan las pruebas.
 *
 * Las dos instalaciones solo cambian el aparato -B2 de la vía 2:
 *  - «tanque»: flotador -B2 del tanque elevado (11-12 abre con el tanque lleno);
 *  - «hidroneumatico»: presostato -B2 del tanque hidroneumático (11-12 abre con la presión alta).
 *
 * -K5 (relé de nivel por electrodos) se alimenta por el 11-14 de -F4 (conductor 1), igual que en M5-L07 y P14:
 * si -F4 abre (falta de fase, tensión fuera de banda o retardo de reconexión), -K5 pierde su memoria de
 * histéresis. -H4 va por el NC 21-22 de -K5, tomado del mismo conductor 1.
 */

export type Instalacion = 'tanque' | 'hidroneumatico';
export const INSTALACIONES: readonly Instalacion[] = ['tanque', 'hidroneumatico'];

const comun = (b2: string, titulo: string) => `titulo: ${titulo}
alimentacion: 120 V CA, F3
F3 = fusible
F4 = rele-supervision "Supervisión de red"
F2 = rele-termico
S5 = selector "Automático"
K5 = rele-nivel "Cisterna con agua"
${b2}
K1 = contactor "Bomba"
H1 = lampara verde "Bomba en marcha"
H2 = lampara ambar "Falla"
H3 = lampara ambar "Falla de red"
H4 = lampara ambar "Cisterna sin agua"
retardo: F4 5s
via: F4[11-14] {1} K5
via: {1} F2[95-96] {2} S5[13-14] {3} K5[13-14] {4} B2[11-12] {5} K1
via: {1} K5[21-22] H4
via: K1[43-44] H1
via: F2[97-98] H2
via: F4[11-12] H3
potencia: directo Q1 K1 F2 M1
`;

/** DSL de cada instalación. */
export const CIRCUITOS: Readonly<Record<Instalacion, string>> = {
  tanque: comun('B2 = flotador "Tanque lleno"', 'Bomba de tanque elevado con relé de nivel y supervisión de fases'),
  hidroneumatico: comun('B2 = presostato "Presión alta"', 'Bomba de hidroneumático con relé de nivel y supervisión de fases'),
};

export const NOMBRE_INSTALACION: Readonly<Record<Instalacion, string>> = {
  tanque: 'Tanque elevado con flotador -B2',
  hidroneumatico: 'Hidroneumático con presostato -B2',
};
