/**
 * Catálogo de /recursos/simbologia/: qué se muestra, en qué orden y con qué ejemplo.
 * Incluye variantes de los contactos con cada accionamiento (pulsador, seta, selector…).
 * Puro: lo usan la página Astro, las pruebas y los scripts de vista previa.
 */
import type { RenderOpts, SymbolDef } from './types.ts';
import { SIMBOLOS, getSymbol } from './symbols/index.ts';
import { svgDeSimbolo } from './svg.ts';
import { bornesConmutado } from './partes.ts';

export type Categoria = SymbolDef['categoria'];

export interface CategoriaInfo {
  id: Categoria;
  titulo: string;
  intro: string;
}

/** Orden y textos de las secciones de la página. */
export const CATEGORIAS: readonly CategoriaInfo[] = [
  {
    id: 'contactos',
    titulo: 'Contactos',
    intro: 'Se dibujan siempre en reposo: sin tensión en las bobinas y sin accionar. El último dígito del borne dice la función: 1-2 NC, 3-4 NA, 5-6 NC temporizado o especial, 7-8 NA temporizado o especial.',
  },
  {
    id: 'mando',
    titulo: 'Elementos de mando',
    intro: 'Un contacto con su accionamiento: la línea discontinua es el enlace mecánico entre la pieza que acciona (botón, palanca, flotador…) y la cuchilla.',
  },
  {
    id: 'bobinas',
    titulo: 'Bobinas',
    intro: 'La bobina (A1-A2) y sus contactos llevan la misma designación, aunque estén dibujados en vías distintas del esquema.',
  },
  {
    id: 'proteccion',
    titulo: 'Protección',
    intro: 'Aparatos que abren el circuito ante cortocircuitos, sobrecargas, fallas de red o sobretensiones.',
  },
  {
    id: 'senalizacion',
    titulo: 'Señalización',
    intro: 'Pilotos y alarmas. Según IEC 60204-1 en este curso: -H1 verde = marcha y -H2 ámbar = falla. El color siempre se escribe junto al símbolo.',
  },
  {
    id: 'potencia',
    titulo: 'Maniobra de potencia',
    intro: 'Aparatos del circuito de potencia, dibujados con sus tres polos L1, L2 y L3 y el enlace mecánico que los mueve juntos.',
  },
  { id: 'maquinas', titulo: 'Máquinas', intro: 'Motores: la letra M y el número de fases con «~» (corriente alterna).' },
  { id: 'medida', titulo: 'Instrumentos de medida', intro: 'Círculo con la letra de la magnitud que mide el instrumento.' },
  {
    id: 'varios',
    titulo: 'Conexiones y componentes',
    intro: 'Puesta a tierra, bornes de regleta y los componentes básicos que verás en los circuitos del módulo de fundamentos.',
  },
];

export interface EntradaCatalogo {
  /** Clave única en la página (anclas, ids de <title>). */
  clave: string;
  /** Id del símbolo en SIMBOLOS. */
  simbolo: string;
  categoria: Categoria;
  nombre: string;
  descripcion: string;
  /** Opciones de dibujo del ejemplo (sin x/y). */
  opts: Partial<RenderOpts>;
  /** Texto corto con la designación y los bornes del ejemplo: «-S2 · 13-14». */
  ejemplo: string;
}

type Variante = Omit<EntradaCatalogo, 'ejemplo' | 'nombre' | 'descripcion' | 'categoria'> &
  Partial<Pick<EntradaCatalogo, 'nombre' | 'descripcion' | 'categoria'>>;

/** Variantes y ejemplos, en el orden de la página. Los símbolos que no estén aquí se añaden al final de su categoría. */
const VARIANTES: readonly Variante[] = [
  // Contactos
  { clave: 'contacto-na', simbolo: 'contacto-na', opts: { tag: 'K1', terms: ['13', '14'] } },
  { clave: 'contacto-nc', simbolo: 'contacto-nc', opts: { tag: 'K1', terms: ['21', '22'] } },
  { clave: 'contacto-conmutado', simbolo: 'contacto-conmutado', opts: { tag: 'K1', terms: ['14', '11'] } },
  {
    clave: 'contacto-nc-termico',
    simbolo: 'contacto-nc',
    nombre: 'Contacto NC del relé térmico',
    descripcion: 'Contacto 95-96 del relé térmico: se abre cuando el relé dispara por sobrecarga y corta la bobina del contactor.',
    opts: { tag: 'F2', terms: ['95', '96'], actuador: 'termico' },
  },
  {
    clave: 'contacto-na-termico',
    simbolo: 'contacto-na',
    nombre: 'Contacto NA del relé térmico',
    descripcion: 'Contacto 97-98 del relé térmico: se cierra al disparar y enciende la lámpara de falla.',
    opts: { tag: 'F2', terms: ['97', '98'], actuador: 'termico' },
  },
  {
    clave: 'contacto-na-retardo-on',
    simbolo: 'contacto-na',
    nombre: 'Contacto NA temporizado a la conexión',
    descripcion: 'Se cierra un tiempo después de energizar la bobina del temporizador y se abre al instante al quitarle la tensión.',
    opts: { tag: 'K2', terms: ['15', '18'], actuador: 'temporizado-on' },
  },
  {
    clave: 'contacto-nc-retardo-on',
    simbolo: 'contacto-nc',
    nombre: 'Contacto NC temporizado a la conexión',
    descripcion: 'Se abre un tiempo después de energizar la bobina del temporizador y se cierra al instante al quitarle la tensión.',
    opts: { tag: 'K2', terms: ['15', '16'], actuador: 'temporizado-on' },
  },
  {
    clave: 'contacto-na-retardo-off',
    simbolo: 'contacto-na',
    nombre: 'Contacto NA temporizado a la desconexión',
    descripcion: 'Se cierra al instante al energizar la bobina y se abre un tiempo después de quitarle la tensión.',
    opts: { tag: 'K3', terms: ['15', '18'], actuador: 'temporizado-off' },
  },
  // Mando
  {
    clave: 'pulsador-na',
    simbolo: 'contacto-na',
    categoria: 'mando',
    nombre: 'Pulsador NA (marcha)',
    descripcion: 'Cierra mientras lo mantienes pulsado y vuelve solo a reposo al soltarlo; es el botón típico de marcha.',
    opts: { tag: 'S2', terms: ['13', '14'], actuador: 'pulsar', rotulo: 'Marcha' },
  },
  {
    clave: 'pulsador-nc',
    simbolo: 'contacto-nc',
    categoria: 'mando',
    nombre: 'Pulsador NC (paro)',
    descripcion: 'Abre mientras lo mantienes pulsado; se usa para el paro porque un cable cortado también detiene la máquina.',
    opts: { tag: 'S1', terms: ['11', '12'], actuador: 'pulsar', rotulo: 'Paro' },
  },
  {
    clave: 'seta-emergencia',
    simbolo: 'contacto-nc',
    categoria: 'mando',
    nombre: 'Pulsador de seta (paro de emergencia)',
    descripcion: 'Cabeza de seta roja sobre fondo amarillo; queda enclavado al pulsarlo y hay que desenclavarlo a mano para volver a arrancar.',
    opts: { tag: 'S0', terms: ['11', '12'], actuador: 'seta', rotulo: 'Emergencia' },
  },
  {
    clave: 'selector',
    simbolo: 'contacto-na',
    categoria: 'mando',
    nombre: 'Selector (mando giratorio)',
    descripcion: 'Mantiene la posición elegida al girarlo, por ejemplo manual / automático.',
    opts: { tag: 'S3', terms: ['13', '14'], actuador: 'girar', rotulo: 'Auto' },
  },
  {
    clave: 'final-de-carrera',
    simbolo: 'contacto-nc',
    categoria: 'mando',
    nombre: 'Final de carrera',
    descripcion: 'Interruptor de posición que acciona una pieza de la máquina al llegar a un punto, por ejemplo el tope de un portón.',
    opts: { tag: 'S4', terms: ['11', '12'], actuador: 'mecanico' },
  },
  {
    clave: 'presostato',
    simbolo: 'contacto-nc',
    categoria: 'mando',
    nombre: 'Presostato',
    descripcion: 'Contacto accionado por presión; en un sistema hidroneumático abre al alcanzar la presión de corte y detiene la bomba.',
    opts: { tag: 'B1', terms: ['11', '12'], actuador: 'presion' },
  },
  {
    clave: 'flotador',
    simbolo: 'contacto-na',
    categoria: 'mando',
    nombre: 'Interruptor de flotador',
    descripcion: 'Contacto que mueve un flotador según el nivel del líquido en un tanque.',
    opts: { tag: 'B2', terms: ['13', '14'], actuador: 'flotador' },
  },
  { clave: 'sensor-3h', simbolo: 'sensor-3h', opts: { tag: 'B3', rotulo: 'PNP' } },
  // Bobinas
  { clave: 'bobina', simbolo: 'bobina', opts: { tag: 'K1' } },
  { clave: 'bobina-retardo-on', simbolo: 'bobina-retardo-on', opts: { tag: 'K2' } },
  { clave: 'bobina-retardo-off', simbolo: 'bobina-retardo-off', opts: { tag: 'K3' } },
  // Protección
  { clave: 'fusible', simbolo: 'fusible', opts: { tag: 'F3' } },
  { clave: 'interruptor-automatico', simbolo: 'interruptor-automatico', opts: { tag: 'F1', terms: ['1', '2'] } },
  { clave: 'guardamotor-3p', simbolo: 'guardamotor-3p', opts: { tag: 'Q1' } },
  { clave: 'rele-termico-3p', simbolo: 'rele-termico-3p', opts: { tag: 'F2' } },
  { clave: 'rele-supervision', simbolo: 'rele-supervision', opts: { tag: 'F4' } },
  { clave: 'dps', simbolo: 'dps', opts: { tag: 'F5' } },
  // Señalización
  {
    clave: 'lampara-verde',
    simbolo: 'lampara',
    nombre: 'Lámpara verde (marcha)',
    descripcion: 'Piloto verde que indica que la máquina está en marcha (IEC 60204-1).',
    opts: { tag: 'H1', rotulo: 'verde Marcha' },
  },
  {
    clave: 'lampara-ambar',
    simbolo: 'lampara',
    nombre: 'Lámpara ámbar (falla)',
    descripcion: 'Piloto ámbar que avisa de una condición anormal, por ejemplo el disparo del relé térmico.',
    opts: { tag: 'H2', rotulo: 'ámbar Falla' },
  },
  { clave: 'bocina', simbolo: 'bocina', opts: { tag: 'H3', rotulo: 'Alarma' } },
  // Potencia
  { clave: 'seccionador-3p', simbolo: 'seccionador-3p', opts: { tag: 'Q0' } },
  { clave: 'interruptor-3p', simbolo: 'interruptor-3p', opts: { tag: 'Q2' } },
  { clave: 'contactor-3p', simbolo: 'contactor-3p', opts: { tag: 'K1' } },
  { clave: 'transformador', simbolo: 'transformador', opts: { tag: 'T1', rotulo: '480/120 V' } },
  // Máquinas
  { clave: 'motor-3f', simbolo: 'motor-3f', opts: { tag: 'M1' } },
  { clave: 'motor-1f', simbolo: 'motor-1f', opts: { tag: 'M2' } },
  // Medida
  { clave: 'amperimetro', simbolo: 'amperimetro', opts: { tag: 'P1' } },
  { clave: 'voltimetro', simbolo: 'voltimetro', opts: { tag: 'P2' } },
  // Varios
  { clave: 'tierra', simbolo: 'tierra', opts: {} },
  { clave: 'borne', simbolo: 'borne', opts: { tag: 'X1', terms: ['3', '3'] } },
  { clave: 'resistencia', simbolo: 'resistencia', opts: { tag: 'R1' } },
  { clave: 'capacitor', simbolo: 'capacitor', opts: { tag: 'C1' } },
  { clave: 'inductancia', simbolo: 'inductancia', opts: {} },
];

function textoEjemplo(def: SymbolDef, o: Partial<RenderOpts>): string {
  const partes: string[] = [];
  if (o.tag) partes.push(`-${o.tag}`);
  if (def.id === 'borne' && o.tag && o.terms) return `-${o.tag}:${o.terms[0]}`;
  if (def.id === 'contacto-conmutado' || def.id === 'rele-supervision') {
    const b = bornesConmutado(o.terms);
    partes.push(`${b.com}-${b.nc} / ${b.com}-${b.na}`);
  } else if (o.terms) partes.push(`${o.terms[0]}-${o.terms[1]}`);
  else if (def.id === 'bobina' || def.id.startsWith('bobina-')) partes.push('A1-A2');
  else if (def.id === 'lampara') partes.push('X1-X2');
  else if (/-3p$/.test(def.id)) partes.push('1-2 · 3-4 · 5-6');
  else if (def.id === 'motor-3f') partes.push('U1 · V1 · W1');
  else if (def.id === 'sensor-3h') partes.push('BN · BK · BU');
  return partes.join(' · ');
}

function completar(v: Variante): EntradaCatalogo {
  const def = getSymbol(v.simbolo);
  return {
    clave: v.clave,
    simbolo: def.id,
    categoria: v.categoria ?? def.categoria,
    nombre: v.nombre ?? def.nombre,
    descripcion: v.descripcion ?? def.descripcion,
    opts: v.opts,
    ejemplo: textoEjemplo(def, v.opts),
  };
}

/** Todas las entradas de la página, incluidos los símbolos sin variante declarada. */
export const CATALOGO: readonly EntradaCatalogo[] = (() => {
  const lista = VARIANTES.map(completar);
  const presentes = new Set(lista.map((e) => e.simbolo));
  for (const def of Object.values(SIMBOLOS)) {
    if (!presentes.has(def.id)) lista.push(completar({ clave: def.id, simbolo: def.id, opts: {} }));
  }
  return lista;
})();

/** Secciones de la página con sus entradas, en el orden de CATEGORIAS. */
export function seccionesCatalogo(): Array<CategoriaInfo & { entradas: EntradaCatalogo[] }> {
  return CATEGORIAS.map((c) => ({ ...c, entradas: CATALOGO.filter((e) => e.categoria === c.id) })).filter((s) => s.entradas.length > 0);
}

/** SVG de una entrada del catálogo, con <title> accesible. */
export function svgEntrada(e: EntradaCatalogo, escala = 1.5): string {
  const def = getSymbol(e.simbolo);
  const titulo = `Símbolo: ${e.nombre}${e.ejemplo ? ` (${e.ejemplo})` : ''}`;
  return svgDeSimbolo(def, e.opts, { titulo, id: `sim-${e.clave}-t`, escala, margen: 4 });
}

/** Códigos de letra clásicos (DIN/IEC 61346) usados en los esquemas del curso. */
export const CODIGOS_LETRA: ReadonlyArray<{ codigo: string; aparato: string; ejemplo: string }> = [
  { codigo: '-F', aparato: 'Protección: fusibles, relé térmico, interruptor automático de mando, DPS', ejemplo: '-F2 (relé térmico)' },
  { codigo: '-H', aparato: 'Señalización: lámparas piloto, bocinas', ejemplo: '-H1 (marcha), -H2 (falla)' },
  { codigo: '-K', aparato: 'Contactores, relés y temporizadores', ejemplo: '-K1 (contactor)' },
  { codigo: '-M', aparato: 'Motores', ejemplo: '-M1' },
  { codigo: '-Q', aparato: 'Maniobra de potencia: seccionador, interruptor, guardamotor', ejemplo: '-Q1 (guardamotor)' },
  { codigo: '-S', aparato: 'Pulsadores, selectores, finales de carrera', ejemplo: '-S1 (paro), -S2 (marcha)' },
  { codigo: '-T', aparato: 'Transformadores', ejemplo: '-T1 (transformador de mando)' },
  { codigo: '-X', aparato: 'Bornes y regletas', ejemplo: '-X1:3 (borne 3 de la regleta X1)' },
  { codigo: '-B', aparato: 'Sensores y transductores: presostatos, flotadores, sensores de proximidad', ejemplo: '-B1 (presostato)' },
  { codigo: '-P', aparato: 'Instrumentos de medida', ejemplo: '-P1 (amperímetro)' },
];

/** Ejemplos de estado para la leyenda de la página (clases que pone el simulador). */
export const ESTADOS: ReadonlyArray<{ clave: string; titulo: string; simbolo: string; opts: Partial<RenderOpts>; clase: string; texto: string }> = [
  { clave: 'reposo', titulo: 'En reposo', simbolo: 'contacto-na', opts: { tag: 'S2', terms: ['13', '14'], actuador: 'pulsar' }, clase: '', texto: 'Contacto NA abierto, sin tensión.' },
  { clave: 'accionado', titulo: 'Accionado', simbolo: 'contacto-na', opts: { tag: 'S2', terms: ['13', '14'], actuador: 'pulsar' }, clase: 'is-actuated is-current', texto: 'Pulsado: la cuchilla cierra y circula corriente (trazo grueso).' },
  { clave: 'bobina-on', titulo: 'Bobina energizada', simbolo: 'bobina', opts: { tag: 'K1' }, clase: 'is-on is-current', texto: 'La bobina recibe tensión: se rellena.' },
  { clave: 'lampara-on', titulo: 'Lámpara encendida', simbolo: 'lampara', opts: { tag: 'H1', rotulo: 'verde Marcha' }, clase: 'is-on is-current', texto: 'Encendida: relleno de su color y rayos alrededor.' },
  { clave: 'falla', titulo: 'En falla', simbolo: 'fusible', opts: { tag: 'F3' }, clase: 'has-fault', texto: 'Elemento en falla: trazo discontinuo y color de falla.' },
];

/** SVG de un ejemplo de estado: aplica la clase de estado al grupo del símbolo. */
export function svgEstado(e: (typeof ESTADOS)[number], escala = 1.5): string {
  const def = getSymbol(e.simbolo);
  const svg = svgDeSimbolo(def, e.opts, { titulo: `${def.nombre}: ${e.titulo.toLowerCase()}`, id: `estado-${e.clave}-t`, escala, margen: 4 });
  if (!e.clase) return svg;
  return svg.replace('class="iec-sym ', `class="${e.clase} iec-sym `);
}
