/**
 * Script cliente del progreso (uno por página; lo importan todos los componentes de progreso y
 * ProgresoScript.astro). Presupuesto: ≤ 3 KB gz con el store.
 *
 * - Marca `data-done` (completada) y `data-visitada` en todo elemento [data-leccion-id].
 * - Registra la visita de [data-leccion-actual] (data-leccion-id, data-titulo, data-url opcional).
 * - Escucha en window: `progreso:quiz`, `progreso:diagnostico`, `storage` (otras pestañas), `pageshow` (bfcache).
 * - Emite en window: `progreso:cambio` { motivo, progreso } tras cada cambio.
 * - Actualiza [data-progreso-barra], [data-progreso-continuar] y <marcar-completada>.
 */
import { emitir, progreso } from './cliente.ts';
import { fechaCorta, textoLecciones } from './texto.ts';
import type { ResultadoDiagnostico, ResultadoQuiz } from '../../lib/progress/store.ts';

const $$ = (s: string, raiz: ParentNode = document) => raiz.querySelectorAll<HTMLElement>(s);

function pintar(): void {
  for (const el of $$('[data-leccion-id]')) {
    const e = progreso.entrada(el.dataset['leccionId']!);
    el.toggleAttribute('data-done', !!e?.completada);
    el.toggleAttribute('data-visitada', !!e);
  }
  for (const b of $$('[data-progreso-marcar]')) {
    const si = b.hasAttribute('data-done');
    b.setAttribute('aria-pressed', `${si}`);
    for (const t of $$('[data-texto]', b)) t.textContent = si ? 'Completada' : 'Marcar como completada';
  }
  for (const el of $$('[data-progreso-barra]')) {
    const ids = (el.dataset['ids'] ?? '').split(' ').filter(Boolean);
    const c = progreso.contarCompletadas(ids);
    const p = el.querySelector('progress');
    if (p) p.value = c;
    for (const t of $$('[data-progreso-texto]', el)) t.textContent = textoLecciones(c, ids.length);
  }
  const u = progreso.leer().ultima;
  for (const el of $$('[data-progreso-continuar]')) {
    el.toggleAttribute('data-continuar', !!u);
    for (const t of $$('[data-def]', el)) {
      const alt = t.dataset['alt'];
      const v = u && alt ? alt.replace('{titulo}', () => u.titulo).replace('{fecha}', () => fechaCorta(u.at)) : t.dataset['def']!;
      if (t instanceof HTMLAnchorElement) t.href = u ? u.url : v;
      else t.textContent = v;
    }
  }
  document.documentElement.toggleAttribute('data-progreso-memoria', !progreso.persistente);
}

// Protección: si el script llegara a evaluarse dos veces en la misma página (p. ej. copiado en línea),
// la segunda copia no registra escuchas ni visitas (evita intentos y diagnósticos contados dos veces).
if (!customElements.get('marcar-completada')) {
  customElements.define('marcar-completada', class extends HTMLElement {
    connectedCallback() {
      const b = this.querySelector('button');
      if (b) b.onclick = () => {
        if (progreso.marcarCompletada(b.dataset['leccionId']!, b.getAttribute('aria-pressed') !== 'true')) emitir('completada');
      };
    }
  });

  addEventListener('progreso:cambio', pintar);
  addEventListener('progreso:quiz', (e) => {
    if (progreso.registrarQuiz((e as CustomEvent<ResultadoQuiz>).detail)) emitir('quiz');
  });
  addEventListener('progreso:diagnostico', (e) => {
    const d = (e as CustomEvent<ResultadoDiagnostico | undefined>).detail;
    if (d && progreso.registrarDiagnostico(d.simulador, d.acierto)) emitir('diagnostico');
  });
  addEventListener('storage', (e) => {
    if (progreso.sincronizar(e)) emitir('sincronizar');
  });
  addEventListener('pageshow', (e) => {
    if (e.persisted && progreso.recargar()) emitir('sincronizar');
  });

  pintar();
  const actual = document.querySelector<HTMLElement>('[data-leccion-actual]');
  if (actual) {
    const { leccionId: id, url, titulo } = actual.dataset;
    if (id && progreso.registrarVisita({ id, url: url || location.pathname, titulo: titulo || document.title })) emitir('visita');
  }
}
