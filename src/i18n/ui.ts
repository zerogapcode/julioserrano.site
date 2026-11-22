/**
 * Textos de la interfaz (español de Venezuela, trato de «tú»).
 * Un solo lugar para las cadenas que no vienen del contenido.
 */

export const ui = {
  'sitio.saltar': 'Saltar al contenido',
  'sitio.navPrincipal': 'Navegación principal',
  'sitio.navPie': 'Mapa del sitio',
  'sitio.navMenu': 'Secciones del sitio',
  'sitio.menu': 'Menú',
  'sitio.abrirMenu': 'Abrir menú',
  'sitio.cerrarMenu': 'Cerrar menú',
  'sitio.inicio': 'Inicio',
  'sitio.migas': 'Ruta de navegación',
  'sitio.contacto': 'Contacto',
  'sitio.modoRevision': 'MODO REVISIÓN: se muestra contenido retenido',
  'sitio.modoRevisionDetalle': 'Las páginas marcadas «Retenida» no se publican hasta que el dueño apruebe sus marcas.',
  'sitio.irRevision': 'Ver marcas de revisión',

  'buscar.titulo': 'Buscar',
  'buscar.etiqueta': 'Buscar en el sitio',
  'buscar.marcador': 'Buscar lecciones, términos, fichas…',
  'buscar.boton': 'Buscar',
  'buscar.sinJs':
    'La búsqueda necesita JavaScript. Mientras tanto, usa el índice de cursos o el glosario de la A a la Z.',
  'buscar.ayuda': 'Escribe al menos dos letras. Puedes filtrar por tipo de contenido y por módulo.',

  'estado.proximamente': 'Próximamente',
  'estado.enRevision': 'En revisión técnica',
  'estado.aprobado': 'Revisado',
  'estado.pasajesRevision': 'Contiene pasajes en revisión técnica',
  'estado.pasajesRevisionDetalle':
    'Algunos datos de esta página esperan la revisión técnica de Julio Serrano. Están señalados en el texto.',
  'estado.retenida': 'Retenida',
  'estado.retenidaDetalle': 'Esta página no se publica: tiene marcas de revisión de seguridad, médicas o legales sin aprobar.',
  'estado.borrador': 'Borrador',

  'curso.modulo': 'Módulo',
  'curso.leccion': 'Lección',
  'curso.lecciones': 'Lecciones',
  'curso.practica': 'Práctica',
  'curso.practicas': 'Prácticas de taller',
  'curso.ejercicios': 'Ejercicios',
  'curso.fichas': 'Fichas',
  'curso.simuladores': 'Simuladores',
  'curso.calculadoras': 'Calculadoras',
  'curso.objetivos': 'Al terminar podrás',
  'curso.terminosClave': 'Términos clave',
  'curso.verGlosario': 'Ver en el glosario',
  'curso.relacionados': 'Para practicar',
  'curso.anterior': 'Anterior',
  'curso.siguiente': 'Siguiente',
  'curso.paginacion': 'Lección anterior y siguiente',
  'curso.navCurso': 'Contenido del curso',
  'curso.enEstaPagina': 'En esta página',
  'curso.empezar': 'Empezar el módulo',
  'curso.verModulo': 'Ver el módulo',
  'curso.duracion': 'Duración',
  'curso.lectura': 'lectura',
  'curso.nivel': 'Nivel',
  'curso.horas': 'Horas estimadas',
  'curso.prerrequisitos': 'Antes de empezar',
  'curso.seguridadCritica': 'Seguridad crítica',
  'curso.retos': 'Retos',
  'curso.leccionesRelacionadas': 'Lecciones relacionadas',
  'curso.sinContenido': 'Estamos preparando este contenido. Vuelve pronto.',

  'herramienta.simulador': 'Simulador',
  'herramienta.calculadora': 'Calculadora',
  'herramienta.abrir': 'Abrir',
  'herramienta.noDisponible': 'La herramienta interactiva estará disponible muy pronto.',

  'ficha.imprimir': 'Imprimir / Guardar PDF',
  'ficha.descargarPdf': 'Descargar PDF',
  'ficha.ayudaImpresion':
    'Imprime en papel Carta, escala 100 % («Tamaño real»). El contenido cabe también en A4 sin recortes.',
  'ficha.version': 'Versión',
  'ficha.pagina': 'Ficha',

  'glosario.filtrar': 'Filtrar por categoría',
  'glosario.todas': 'Todas',
  'glosario.buscar': 'Buscar en el glosario',
  'glosario.letras': 'Índice alfabético',
  'glosario.sinResultados': 'Ningún término coincide con tu búsqueda.',
  'glosario.ingles': 'En inglés',
  'glosario.sinonimos': 'Sinónimos',
  'glosario.regionalismos': 'Cómo se dice en el taller',
  'glosario.relacionados': 'Términos relacionados',
  'glosario.usadoEn': 'Lo usamos en',
  'glosario.fuente': 'Fuente',
  'glosario.simbolo': 'Símbolo',
  'glosario.unidad': 'Unidad',
  'glosario.formula': 'Fórmula',
  'glosario.volver': 'Volver al glosario',
} as const;

export type ClaveUI = keyof typeof ui;

/** Devuelve el texto de interfaz; `{n}` y similares se reemplazan con `vars`. */
export function t(clave: ClaveUI, vars: Record<string, string | number> = {}): string {
  return ui[clave].replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? `{${k}}`));
}

export const NIVELES: Record<string, string> = {
  basico: 'Básico',
  intermedio: 'Intermedio',
  avanzado: 'Avanzado',
};

export const MODOS_PRACTICA: Record<string, string> = {
  taller: 'Taller',
  'taller-supervisado': 'Taller con instructor',
  simulador: 'En simulador',
};

export const CATEGORIAS_GLOSARIO_UI: Record<string, string> = {
  fundamentos: 'Fundamentos',
  medicion: 'Medición',
  instalaciones: 'Instalaciones',
  maquinas: 'Máquinas',
  control: 'Control',
  seguridad: 'Seguridad',
  normativa: 'Normativa',
  siglas: 'Siglas',
};

export const CATEGORIAS_CALCULADORA_UI: Record<string, string> = {
  basicos: 'Cálculos básicos',
  potencia: 'Potencia y factor de potencia',
  conductores: 'Conductores y canalizaciones',
  motores: 'Motores',
  transformadores: 'Transformadores',
  conversiones: 'Conversiones',
  mantenimiento: 'Mantenimiento',
  respaldo: 'Respaldo y generación',
};

export const TIPOS_REVISION_UI: Record<string, string> = {
  normativa: 'Normativa',
  tabla: 'Tabla',
  seguridad: 'Seguridad',
  medico: 'Médico',
  legal: 'Legal',
  'dato-local': 'Dato local',
  fabricante: 'Fabricante',
};

export const SEVERIDADES_UI: Record<string, string> = { alta: 'Alta', media: 'Media', baja: 'Baja' };

export const TIPOS_ENLACE_UI: Record<string, string> = {
  norma: 'Norma',
  organismo: 'Organismo',
  fabricante: 'Fabricante',
  curso: 'Curso',
  video: 'Video',
  herramienta: 'Herramienta',
  libro: 'Libro',
  articulo: 'Artículo',
};

export const COSTOS_ENLACE_UI: Record<string, string> = {
  gratis: 'Gratis',
  'gratis-con-registro': 'Gratis con registro',
  freemium: 'Gratis con opciones de pago',
  pago: 'De pago',
};

export const IDIOMAS_UI: Record<string, string> = { es: 'Español', en: 'Inglés', pt: 'Portugués' };

/** Número con coma decimal («4,5»). */
export function numero(n: number, decimales?: number): string {
  const s = decimales === undefined ? String(n) : n.toFixed(decimales);
  return s.replace('.', ',');
}

/** «45 min», «1 h 30 min». */
export function minutos(n: number): string {
  if (n < 60) return `${n} min`;
  const h = Math.floor(n / 60);
  const m = n % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** «4,5 h». */
export const horas = (n: number): string => `${numero(n)} h`;

/** Fecha en formato dd-mm-aaaa (guía de estilo). */
export function fecha(d: Date | string | undefined): string {
  if (!d) return '';
  const x = typeof d === 'string' ? new Date(d) : d;
  if (Number.isNaN(x.getTime())) return '';
  const dd = String(x.getUTCDate()).padStart(2, '0');
  const mm = String(x.getUTCMonth() + 1).padStart(2, '0');
  return `${dd}-${mm}-${x.getUTCFullYear()}`;
}

/** Fecha ISO aaaa-mm-dd para atributos datetime y JSON-LD. */
export function fechaIso(d: Date | string | undefined): string | undefined {
  if (!d) return undefined;
  const x = typeof d === 'string' ? new Date(d) : d;
  return Number.isNaN(x.getTime()) ? undefined : x.toISOString().slice(0, 10);
}

/** «MÓDULO 05» → número con dos cifras. */
export const dosCifras = (n: number): string => String(n).padStart(2, '0');

/** Duración ISO 8601 para JSON-LD («PT30M», «PT4H30M»). */
export function duracionIso(minutosTotales: number): string {
  const h = Math.floor(minutosTotales / 60);
  const m = Math.round(minutosTotales % 60);
  return `PT${h ? `${h}H` : ''}${m || !h ? `${m}M` : ''}`;
}

/** Plural sencillo: plural(3, 'lección', 'lecciones') → «3 lecciones». */
export const plural = (n: number, uno: string, varios: string): string => `${n} ${n === 1 ? uno : varios}`;
