/**
 * Datos fijos del sitio: identidad, navegación y textos legales.
 * TypeScript puro (sin astro:*), importable desde layouts, páginas y scripts.
 */

export const SITIO = {
  nombre: 'Julio Serrano',
  subtitulo: 'Electricidad industrial',
  dominio: 'julioserrano.site',
  url: 'https://julioserrano.site',
  lema: 'Electricidad industrial, de la teoría al tablero',
  descripcion:
    'Cursos gratuitos y abiertos de electricidad industrial para Venezuela: fundamentos, medición, instalaciones, máquinas, control de motores y seguridad, con simuladores y calculadoras.',
  autor: 'Julio Serrano',
  idioma: 'es-VE',
  locale: 'es_VE',
  /** Marcador: el dueño debe reemplazarlo por su correo real. */
  correo: '[CORREO DE CONTACTO]',
  anio: 2026,
  derechos: '© 2026 Julio Serrano. Todos los derechos reservados.',
  avisoEducativo: 'Material educativo; no sustituye al CEN ni la supervisión de un profesional calificado.',
  avisoFicha: 'Material educativo: verifica siempre con el CEN vigente.',
  avisoCalculadora: 'Herramienta educativa; no reemplaza el diseño profesional ni la consulta del CEN.',
  /** Imagen Open Graph por defecto (1200 × 630), en public/. */
  ogImagen: '/og/predeterminada.png',
  ogImagenAlt: 'Julio Serrano — Electricidad industrial, de la teoría al tablero. Cursos gratuitos.',
  colorTema: '#0F1216',
} as const;

export interface EnlaceNav {
  etiqueta: string;
  href: string;
  /** Prefijos de ruta que marcan este enlace como sección actual. */
  secciones: readonly string[];
  destacado?: boolean;
}

export const NAV_PRINCIPAL: readonly EnlaceNav[] = [
  { etiqueta: 'Cursos', href: '/cursos/', secciones: ['/cursos/', '/practicas/'] },
  { etiqueta: 'Simuladores', href: '/simuladores/', secciones: ['/simuladores/'] },
  { etiqueta: 'Calculadoras', href: '/calculadoras/', secciones: ['/calculadoras/'] },
  { etiqueta: 'Recursos', href: '/recursos/', secciones: ['/recursos/'] },
  { etiqueta: 'Empieza aquí', href: '/empieza-aqui/', secciones: ['/empieza-aqui/'], destacado: true },
];

export interface GrupoPie {
  titulo: string;
  enlaces: readonly { etiqueta: string; href: string }[];
}

export const NAV_PIE: readonly GrupoPie[] = [
  {
    titulo: 'Aprende',
    enlaces: [
      { etiqueta: 'Empieza aquí', href: '/empieza-aqui/' },
      { etiqueta: 'Cursos', href: '/cursos/' },
      { etiqueta: 'Prácticas de taller', href: '/practicas/' },
      { etiqueta: 'Mi progreso', href: '/progreso/' },
    ],
  },
  {
    titulo: 'Herramientas',
    enlaces: [
      { etiqueta: 'Simuladores', href: '/simuladores/' },
      { etiqueta: 'Calculadoras', href: '/calculadoras/' },
      { etiqueta: 'Buscar', href: '/buscar/' },
    ],
  },
  {
    titulo: 'Recursos',
    enlaces: [
      { etiqueta: 'Glosario', href: '/recursos/glosario/' },
      { etiqueta: 'Fichas imprimibles', href: '/recursos/fichas/' },
      { etiqueta: 'Casos integradores', href: '/recursos/casos/' },
      { etiqueta: 'Enlaces útiles', href: '/recursos/enlaces/' },
    ],
  },
  {
    titulo: 'El sitio',
    enlaces: [
      { etiqueta: 'Acerca de', href: '/acerca/' },
      { etiqueta: 'Aviso legal', href: '/aviso-legal/' },
    ],
  },
];

/** Páginas sueltas de la colección `paginas` (siempre se genera su URL). */
export const PAGINAS_FIJAS = ['empieza-aqui', 'acerca', 'aviso-legal'] as const;

/** URL absoluta con barra final a partir de una ruta del sitio. */
export function urlAbsoluta(ruta: string): string {
  const u = new URL(ruta, SITIO.url);
  if (!u.pathname.endsWith('/') && !/\.[a-z0-9]+$/i.test(u.pathname)) u.pathname += '/';
  return u.href;
}
