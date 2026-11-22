/**
 * <calc-ahorro-motor> — interfaz de la calculadora C13 (marcado en ./Calculadora.astro).
 * Lee el formulario (coma o punto decimal), llama a evaluarFormulario() y pinta cifras clave, avisos,
 * la comparación de los dos motores, los pasos «Cómo se calculó» y el resumen aria-live. Todo lo que
 * depende de la tabla IE sin verificar lleva la insignia «En revisión técnica».
 * Sin APIs del navegador en el nivel superior.
 */
import {
  EJEMPLO,
  SIMBOLO_MONEDA,
  evaluarFormulario,
  nombreCampo,
  type Campo,
  type DatosIE,
  type FalloAhorro,
  type FormularioAhorro,
  type FuenteEficiencia,
  type Moneda,
  type ResultadoAhorro,
  type UnidadPotencia,
} from '../../../lib/calc/ahorro-por-eficiencia-de-motor.ts';

const ETIQUETA = 'calc-ahorro-motor';
const CAMPOS: readonly Campo[] = ['P', 'carga', 'fuente1', 'eta1', 'fuente2', 'eta2', 'horas', 'tarifa', 'inversion'];
const INSIGNIA = '<span class="c13-rev">En revisión técnica</span>';

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const rev = (si: boolean | undefined): string => (si ? INSIGNIA : '');

function listaY(items: string[]): string {
  return items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}

export function definirCalculadoraAhorro(): void {
  if (typeof customElements === 'undefined' || customElements.get(ETIQUETA)) return;

  class CalcAhorroMotor extends HTMLElement {
    #form: HTMLFormElement | null = null;
    #resumen: HTMLOutputElement | null = null;
    #datos: DatosIE | null = null;
    #temporizador = 0;

    connectedCallback(): void {
      if (this.dataset['listo'] === '1') return;
      const form = this.querySelector('form');
      const resumen = this.querySelector('output');
      if (!form || !resumen) return;
      this.dataset['listo'] = '1';
      this.#form = form;
      this.#resumen = resumen;
      try {
        this.#datos = JSON.parse(this.dataset['datos'] ?? 'null') as DatosIE | null;
      } catch {
        this.#datos = null;
      }
      form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        window.clearTimeout(this.#temporizador);
        this.#calcular(true);
      });
      form.addEventListener('input', (ev) => {
        if (ev.target instanceof HTMLInputElement) {
          window.clearTimeout(this.#temporizador);
          this.#temporizador = window.setTimeout(() => this.#calcular(false), 300);
        }
      });
      form.addEventListener('change', (ev) => {
        if (ev.target instanceof HTMLSelectElement) {
          this.#visibilidad();
          window.clearTimeout(this.#temporizador);
          this.#calcular(false);
        }
      });
      this.querySelector('[data-accion="ejemplo"]')?.addEventListener('click', () => this.#rellenar(EJEMPLO));
      this.querySelector('[data-accion="limpiar"]')?.addEventListener('click', () =>
        this.#rellenar({ P: '', unidad: 'kW', carga: '', fuente1: 'placa', eta1: '', fuente2: 'placa', eta2: '', horas: '', tarifa: '', inversion: '', moneda: this.#leer().moneda }),
      );
      this.#visibilidad();
      this.#calcular(false);
    }

    #control(nombre: string): HTMLInputElement | HTMLSelectElement | null {
      return this.#form?.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${nombre}"]`) ?? null;
    }

    #valor(nombre: string): string {
      return this.#control(nombre)?.value ?? '';
    }

    #leer(): FormularioAhorro {
      return {
        P: this.#valor('P'),
        unidad: (this.#valor('unidad') || 'kW') as UnidadPotencia,
        carga: this.#valor('carga'),
        fuente1: (this.#valor('fuente1') || 'placa') as FuenteEficiencia,
        eta1: this.#valor('eta1'),
        fuente2: (this.#valor('fuente2') || 'placa') as FuenteEficiencia,
        eta2: this.#valor('eta2'),
        horas: this.#valor('horas'),
        tarifa: this.#valor('tarifa'),
        inversion: this.#valor('inversion'),
        moneda: (this.#valor('moneda') || 'USD') as Moneda,
      };
    }

    #rellenar(f: Readonly<FormularioAhorro>): void {
      for (const [nombre, valor] of Object.entries(f)) {
        const c = this.#control(nombre);
        if (c) c.value = valor;
      }
      this.#visibilidad();
      window.clearTimeout(this.#temporizador);
      this.#calcular(false);
      (this.#control('P') as HTMLInputElement | null)?.focus();
    }

    #visibilidad(): void {
      const f = this.#leer();
      for (const n of [1, 2] as const) {
        const tabla = (n === 1 ? f.fuente1 : f.fuente2) !== 'placa';
        const eta = this.querySelector<HTMLElement>(`[data-eta="${n}"]`);
        const ayuda = this.querySelector<HTMLElement>(`[data-ayuda-tabla="${n}"]`);
        if (eta) eta.hidden = tabla;
        if (ayuda) ayuda.hidden = !tabla;
      }
      const m = this.querySelector<HTMLElement>('[data-moneda]');
      if (m) m.textContent = SIMBOLO_MONEDA[f.moneda] ?? 'USD';
    }

    #calcular(forzar: boolean): void {
      const f = this.#leer();
      const r = evaluarFormulario(f, this.#datos);
      const mensajes: Partial<Record<Campo, string>> = r.ok ? {} : { ...r.errores };
      if (!r.ok && forzar) for (const c of r.faltan) mensajes[c] ??= `Falta ${nombreCampo(c)}.`;
      for (const c of CAMPOS) {
        const oculto = (c === 'eta1' && f.fuente1 !== 'placa') || (c === 'eta2' && f.fuente2 !== 'placa');
        const m = oculto ? undefined : mensajes[c];
        const p = this.querySelector<HTMLElement>(`[data-error="${c}"]`);
        if (p) p.textContent = m ?? '';
        const control = this.#control(c);
        if (control) {
          if (m) control.setAttribute('aria-invalid', 'true');
          else control.removeAttribute('aria-invalid');
        }
      }
      this.#resaltarTabla(r.ok ? r : null);
      if (!r.ok) {
        this.#fallo(r, forzar);
        return;
      }
      this.#pintar(r);
    }

    #decir(texto: string, estado: 'ok' | 'incompleto' | 'error'): void {
      const s = this.#resumen;
      if (!s) return;
      s.dataset['estado'] = estado;
      s.textContent = texto;
    }

    #fallo(r: FalloAhorro, forzar: boolean): void {
      const res = this.querySelector<HTMLElement>('[data-res]');
      if (res) res.hidden = true;
      if (Object.keys(r.errores).length) {
        this.#decir('Revisa los campos marcados: hay un valor que no se puede usar.', 'error');
      } else {
        const lista = listaY(r.faltan.map(nombreCampo));
        this.#decir(`${forzar ? 'Faltan datos' : 'Para calcular, escribe'}: ${lista}.`, forzar ? 'error' : 'incompleto');
      }
      if (forzar) {
        const primero = CAMPOS.map((c) => this.#control(c)).find((c) => c?.getAttribute('aria-invalid') === 'true');
        primero?.focus();
      }
    }

    #resaltarTabla(r: ResultadoAhorro | null): void {
      const usadas = new Set<string>();
      for (const m of r ? [r.actual, r.nuevo] : []) if (m.consulta) usadas.add(String(m.consulta.fila.kw));
      this.querySelectorAll<HTMLTableRowElement>('tr[data-kw]').forEach((tr) => tr.classList.toggle('c13-usada', usadas.has(tr.dataset['kw'] ?? '')));
    }

    #pintar(r: ResultadoAhorro): void {
      const res = this.querySelector<HTMLElement>('[data-res]');
      if (!res) return;
      res.hidden = false;

      const cifras = this.querySelector<HTMLElement>('[data-cifras]');
      if (cifras) {
        cifras.innerHTML = r.cifras
          .map(
            (c) =>
              `<dl class="c13-cifra${c.principal ? ' principal' : ''}"><dt>${c.titulo}</dt><dd>` +
              `<span class="valor">${esc(c.valor)}</span>${rev(c.revision)}` +
              `${c.detalle ? `<span class="detalle">${esc(c.detalle)}</span>` : ''}</dd></dl>`,
          )
          .join('');
      }

      const av = this.querySelector<HTMLElement>('[data-avisos]');
      if (av) {
        av.innerHTML = r.avisos.map((a) => `<li>${esc(a)}</li>`).join('');
        av.hidden = r.avisos.length === 0;
      }

      const tabla = this.querySelector<HTMLElement>('[data-comparacion]');
      if (tabla) {
        const celda = (c: { texto: string; revision?: boolean | undefined }): string => `<td>${esc(c.texto)}${rev(c.revision)}</td>`;
        tabla.innerHTML =
          `<table><caption>Motor actual y motor nuevo${rev(r.revision)}</caption><thead><tr>` +
          '<th scope="col">Magnitud</th><th scope="col">Actual</th><th scope="col">Nuevo</th><th scope="col">Diferencia</th>' +
          '</tr></thead><tbody>' +
          r.comparacion
            .map((f) => `<tr><th scope="row">${f.magnitud}</th>${celda(f.actual)}${celda(f.nuevo)}${celda(f.diferencia)}</tr>`)
            .join('') +
          '</tbody></table>';
      }

      const nota = this.querySelector<HTMLElement>('[data-nota-rev]');
      if (nota) nota.hidden = !r.revision;

      const ol = this.querySelector<HTMLElement>('[data-pasos]');
      if (ol) {
        ol.innerHTML = r.pasos
          .map(
            (p) =>
              `<li><span class="tit">${esc(p.titulo)}${rev(p.revision)}</span><span class="f">${p.html}</span>` +
              `${p.nota ? `<span class="n">${p.nota}</span>` : ''}</li>`,
          )
          .join('');
      }

      this.#decir(r.resumen, 'ok');
    }
  }

  customElements.define(ETIQUETA, CalcAhorroMotor);
}
