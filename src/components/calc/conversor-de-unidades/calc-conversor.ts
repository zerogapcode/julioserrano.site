/**
 * <calc-conversor-unidades>: interfaz de la calculadora C04 (marcado en ./Calculadora.astro).
 * Lee el panel del modo elegido (coma o punto decimal), llama a convertir() y pinta las cifras
 * clave, los avisos, los pasos «Cómo se calculó» y las filas resaltadas de la tabla de referencia.
 * Los datos de las tablas llegan reducidos en data-datos (los prepara Calculadora.astro).
 * El modo inicial se puede elegir con el ancla: #velocidad, #calibre, #reto-tuberia…
 * Sin APIs del navegador en el nivel superior.
 */
import {
  convertir,
  EJEMPLOS,
  LIMPIO,
  MODOS,
  type DatosConversor,
  type Errores,
  type Modo,
  type ResultadoFallo,
  type ResultadoOk,
} from '../../../lib/calc/conversor-de-unidades.ts';

const ETIQUETA = 'calc-conversor-unidades';
const INSIGNIA = '<span class="c04-rev">En revisión técnica</span>';

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Escapa y pinta «n_s», «f_r», «log_92» con subíndice. */
const marcar = (s: string): string => esc(s).replace(/([A-Za-zπ])_([a-z0-9]+)/g, '$1<sub>$2</sub>');
const esModo = (v: string): v is Modo => (MODOS as readonly string[]).includes(v);

type Control = HTMLInputElement | HTMLSelectElement;

export function definirConversor(): void {
  if (typeof customElements === 'undefined' || customElements.get(ETIQUETA)) return;

  class CalcConversor extends HTMLElement {
    #form: HTMLFormElement | null = null;
    #resumen: HTMLOutputElement | null = null;
    #datos: DatosConversor | null = null;
    #temporizador = 0;

    connectedCallback(): void {
      if (this.dataset['listo'] === '1') return;
      const form = this.querySelector('form');
      const resumen = this.querySelector('output');
      if (!form || !resumen) return;
      try {
        this.#datos = JSON.parse(this.dataset['datos'] ?? '') as DatosConversor;
      } catch {
        resumen.textContent = 'No se pudieron cargar las tablas de la calculadora.';
        return;
      }
      this.dataset['listo'] = '1';
      this.#form = form;
      this.#resumen = resumen;

      form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        window.clearTimeout(this.#temporizador);
        this.#calcular(true);
      });
      form.addEventListener('input', (ev) => {
        const t = ev.target;
        if (t instanceof HTMLInputElement && t.type === 'text') {
          window.clearTimeout(this.#temporizador);
          this.#temporizador = window.setTimeout(() => this.#calcular(false), 300);
        }
      });
      form.addEventListener('change', (ev) => {
        const t = ev.target;
        if (t instanceof HTMLSelectElement || (t instanceof HTMLInputElement && t.type === 'radio')) {
          this.#visibilidad();
          window.clearTimeout(this.#temporizador);
          this.#calcular(false);
        }
      });
      this.querySelector('[data-accion="ejemplo"]')?.addEventListener('click', () => this.#rellenar(EJEMPLOS[this.#modo()], false));
      this.querySelector('[data-accion="limpiar"]')?.addEventListener('click', () => this.#rellenar(LIMPIO[this.#modo()], true));

      window.addEventListener('hashchange', () => {
        if (this.#desdeAncla()) {
          this.#visibilidad();
          this.#calcular(false);
        }
      });
      this.#desdeAncla();
      this.#visibilidad();
      this.#calcular(false);
    }

    /** Elige el modo del ancla (#velocidad o #reto-velocidad). Devuelve true si cambió. */
    #desdeAncla(): boolean {
      let ancla = '';
      try {
        ancla = decodeURIComponent(window.location.hash.slice(1)).replace(/^reto-/, '');
      } catch {
        return false;
      }
      if (!esModo(ancla) || ancla === this.#modo()) return false;
      this.#marcar('modo', ancla);
      return true;
    }

    #modo(): Modo {
      const v = this.#form?.querySelector<HTMLInputElement>('input[name="modo"]:checked')?.value ?? '';
      return esModo(v) ? v : 'potencia';
    }

    #panel(): HTMLElement | null {
      return this.querySelector<HTMLElement>(`[data-panel="${this.#modo()}"]`);
    }

    #controles(raiz: ParentNode): Control[] {
      return Array.from(raiz.querySelectorAll<Control>('input[name], select[name]'));
    }

    #marcar(nombre: string, valor: string): void {
      const r = this.#form?.querySelector<HTMLInputElement>(`input[name="${nombre}"][value="${valor}"]`);
      if (r) r.checked = true;
    }

    #valor(nombre: string): string {
      const el = this.#form?.querySelector<Control>(`select[name="${nombre}"], input[name="${nombre}"]:not([type="radio"]), input[name="${nombre}"][type="radio"]:checked`);
      return el?.value ?? '';
    }

    #campos(panel: HTMLElement): Record<string, string> {
      const c: Record<string, string> = {};
      for (const el of this.#controles(panel)) {
        if (el instanceof HTMLInputElement && el.type === 'radio') {
          if (el.checked) c[el.name] = el.value;
        } else {
          c[el.name] = el.value;
        }
      }
      return c;
    }

    #rellenar(valores: Readonly<Record<string, string>>, vaciar: boolean): void {
      const panel = this.#panel();
      if (!panel) return;
      for (const el of this.#controles(panel)) {
        const v = valores[el.name];
        if (el instanceof HTMLInputElement && el.type === 'radio') {
          if (v !== undefined) el.checked = el.value === v;
        } else if (v !== undefined) {
          el.value = v;
        } else if (vaciar && el instanceof HTMLInputElement) {
          el.value = '';
        }
      }
      this.#visibilidad();
      window.clearTimeout(this.#temporizador);
      this.#calcular(false);
      const primero = Array.from(panel.querySelectorAll<HTMLInputElement>('input[type="text"]')).find((i) => !i.closest('[hidden]'));
      primero?.focus();
    }

    #visibilidad(): void {
      const modo = this.#modo();
      this.querySelectorAll<HTMLElement>('[data-panel]').forEach((p) => (p.hidden = p.dataset['panel'] !== modo));
      const sentido = this.#valor('cal-sentido') || 'awg';
      this.querySelectorAll<HTMLElement>('[data-sentido]').forEach((el) => (el.hidden = el.dataset['sentido'] !== sentido));
      const tubo = this.#valor('tub-tipo') || 'emt';
      this.querySelectorAll<HTMLElement>('[data-tubo]').forEach((el) => (el.hidden = el.dataset['tubo'] !== tubo));
      this.querySelectorAll<HTMLElement>('[data-ref]').forEach((el) => (el.hidden = el.dataset['ref'] !== modo));
    }

    #calcular(forzar: boolean): void {
      const panel = this.#panel();
      if (!panel || !this.#datos) return;
      const r = convertir(this.#modo(), this.#campos(panel), this.#datos);
      const errores: Errores = r.estado === 'ok' ? {} : r.errores;
      const faltan = r.estado === 'ok' || !forzar ? [] : r.faltan;
      panel.querySelectorAll<HTMLElement>('[data-error]').forEach((p) => {
        const nombre = p.dataset['error'] ?? '';
        const m = errores[nombre] ?? (faltan[0] === nombre && r.estado !== 'ok' ? r.resumen : '');
        p.textContent = m;
        const control = panel.querySelector<Control>(`[name="${nombre}"]`);
        if (m || faltan.includes(nombre)) control?.setAttribute('aria-invalid', 'true');
        else control?.removeAttribute('aria-invalid');
      });
      this.querySelector(`[data-ref="${this.#modo()}"]`)?.querySelectorAll<HTMLTableRowElement>('tr[data-fila]').forEach((tr) => {
        tr.classList.toggle('sel', r.estado === 'ok' && r.resaltar.includes(tr.dataset['fila'] ?? ''));
      });
      if (r.estado === 'ok') this.#pintar(r);
      else this.#fallo(r);
    }

    #decir(texto: string, estado: 'ok' | 'incompleto' | 'error'): void {
      const s = this.#resumen;
      if (!s) return;
      s.dataset['estado'] = estado;
      s.textContent = texto;
    }

    #fallo(r: ResultadoFallo): void {
      const primero = Object.values(r.errores).find((m) => m);
      this.#decir(primero ? `${r.resumen} ${primero}` : r.resumen, r.estado);
      const res = this.querySelector<HTMLElement>('[data-res]');
      if (res) res.hidden = true;
    }

    #pintar(r: ResultadoOk): void {
      this.#decir(r.resumen, 'ok');
      const res = this.querySelector<HTMLElement>('[data-res]');
      const cifras = this.querySelector<HTMLElement>('[data-cifras]');
      const avisos = this.querySelector<HTMLElement>('[data-avisos]');
      const pasos = this.querySelector<HTMLElement>('[data-pasos]');
      const nota = this.querySelector<HTMLElement>('[data-nota-rev]');
      if (cifras) {
        cifras.innerHTML = r.cifras
          .map(
            (c) =>
              `<dl class="c04-cifra${c.principal ? ' principal' : ''}"><dt>${esc(c.titulo)}` +
              `${c.simbolo ? ` <span class="sim">${marcar(c.simbolo)}</span>` : ''}</dt><dd>` +
              `<span class="valor">${esc(c.valor)}</span>${c.revision ? INSIGNIA : ''}` +
              `${c.detalle ? `<span class="detalle">${marcar(c.detalle)}</span>` : ''}</dd></dl>`,
          )
          .join('');
      }
      if (avisos) {
        avisos.innerHTML = r.avisos.map((a) => `<li>${esc(a)}</li>`).join('');
        avisos.hidden = r.avisos.length === 0;
      }
      if (pasos) {
        pasos.innerHTML = r.pasos
          .map(
            (p) =>
              `<li><span class="tit">${esc(p.titulo)}${p.revision ? INSIGNIA : ''}</span>` +
              p.lineas.map((l) => `<span class="f">${marcar(l)}</span>`).join('') +
              `${p.nota ? `<span class="n">${marcar(p.nota)}</span>` : ''}</li>`,
          )
          .join('');
      }
      if (nota) nota.hidden = !(r.cifras.some((c) => c.revision) || r.pasos.some((p) => p.revision));
      if (res) res.hidden = false;
    }
  }

  customElements.define(ETIQUETA, CalcConversor);
}
