/**
 * <panel-progreso>: página /progreso/ — puntajes por lección, totales, exportar, importar y reiniciar.
 * Solo se carga donde se usa PanelProgreso.astro (no cuenta para el presupuesto de progreso-ui).
 */
import './progreso-ui.ts';
import { emitir, progreso } from './cliente.ts';
import { fechaCorta, porcentaje } from './texto.ts';
import { MAX_IMPORTAR, importar, validarImportacion } from '../../lib/progress/store.ts';
import type { ModoImportar } from '../../lib/progress/store.ts';
import { plural, resumenImportacion } from '../../lib/progress/resumen.ts';

class PanelProgreso extends HTMLElement {
  #json = '';

  #q<T extends HTMLElement = HTMLElement>(s: string): T {
    return this.querySelector<T>(s)!;
  }

  #avisar(msg: string, error = false): void {
    const el = this.#q('[data-p-estado]');
    el.toggleAttribute('data-error', error);
    // Vaciar y volver a escribir para que el lector de pantalla anuncie mensajes repetidos.
    el.textContent = '';
    setTimeout(() => (el.textContent = (error ? 'Error: ' : '') + msg), 50);
  }

  #pintar = (): void => {
    let quices = 0;
    for (const el of this.querySelectorAll<HTMLElement>('[data-p-quiz]')) {
      const q = progreso.entrada(el.dataset['pQuiz']!)?.quiz;
      if (q) quices++;
      el.textContent = q
        ? `Autoevaluación: mejor ${porcentaje(q.mejor)} · ${plural(q.intentos, 'intento', 'intentos')} · ${fechaCorta(q.ultima)}`
        : 'Autoevaluación: sin intentos';
    }
    const sims = progreso.leer().simuladores ?? {};
    let d = 0;
    let a = 0;
    for (const s of Object.values(sims)) {
      d += s.diagnosticos;
      a += s.aciertos;
    }
    for (const el of this.querySelectorAll<HTMLElement>('[data-p-sim]')) {
      const s = sims[el.dataset['pSim']!];
      el.textContent = s ? `${plural(s.diagnosticos, 'diagnóstico', 'diagnósticos')} · ${plural(s.aciertos, 'acertado', 'acertados')}` : 'Sin diagnósticos';
    }
    this.#q('[data-p-quices]').textContent = String(quices);
    this.#q('[data-p-diag]').textContent = d ? `${d} (${plural(a, 'acertado', 'acertados')})` : 'Ninguno todavía';
    this.#q('[data-p-memoria]').hidden = progreso.persistente;
  };

  connectedCallback(): void {
    const archivo = this.#q<HTMLInputElement>('[data-p-archivo]');
    const btnImportar = this.#q<HTMLButtonElement>('[data-p-importar]');
    const btnReiniciar = this.#q<HTMLButtonElement>('[data-p-reiniciar]');
    const dlgImportar = this.#q<HTMLDialogElement>('[data-p-dlg-importar]');
    const dlgReiniciar = this.#q<HTMLDialogElement>('[data-p-dlg-reiniciar]');

    this.#q('[data-p-exportar]').onclick = () => {
      const url = URL.createObjectURL(new Blob([progreso.exportar()], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `progreso-julioserrano-${fechaCorta(new Date().toISOString())}.json`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.#avisar('Archivo descargado. Guárdalo para importarlo en otro navegador o equipo.');
    };

    btnImportar.onclick = () => archivo.click();
    archivo.onchange = async () => {
      const f = archivo.files?.[0];
      archivo.value = '';
      if (!f) return;
      if (f.size > MAX_IMPORTAR) return this.#avisar('El archivo es demasiado grande para ser un progreso (máximo 1 MB).', true);
      let texto = '';
      try {
        texto = await f.text();
      } catch {
        return this.#avisar('No se pudo leer el archivo.', true);
      }
      const r = validarImportacion(texto);
      if (!r.ok) return this.#avisar(r.error, true);
      this.#json = texto;
      this.#q('[data-p-dlg-resumen]').textContent = resumenImportacion(r.datos);
      dlgImportar.returnValue = '';
      dlgImportar.showModal();
    };
    dlgImportar.onclose = () => {
      const modo = dlgImportar.returnValue as ModoImportar | '';
      if (modo && this.#json) {
        const r = importar(progreso, this.#json, modo);
        if (r.ok) {
          emitir('importar');
          this.#avisar(
            `Progreso importado (${modo === 'combinar' ? 'combinado con el de este navegador' : 'reemplazó al de este navegador'}).` +
              (r.descartados ? ` Se ignoraron ${plural(r.descartados, 'dato no válido', 'datos no válidos')}.` : ''),
          );
        } else this.#avisar(r.error, true);
      }
      this.#json = '';
      btnImportar.focus();
    };

    btnReiniciar.onclick = () => {
      dlgReiniciar.returnValue = '';
      dlgReiniciar.showModal();
    };
    dlgReiniciar.onclose = () => {
      if (dlgReiniciar.returnValue === 'reiniciar') {
        progreso.reiniciar();
        emitir('reiniciar');
        this.#avisar('Listo: se borró el progreso guardado en este navegador.');
      }
      btnReiniciar.focus();
    };

    addEventListener('progreso:cambio', this.#pintar);
    this.#pintar();
  }

  disconnectedCallback(): void {
    removeEventListener('progreso:cambio', this.#pintar);
  }
}

customElements.define('panel-progreso', PanelProgreso);
