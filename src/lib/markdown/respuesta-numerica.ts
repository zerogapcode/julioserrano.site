/**
 * <respuesta-numerica> — comprobación de una respuesta numérica en el navegador
 * (pasos ocultos de <EjemploGuiado> y <Ejercicio>).
 *
 * Marcado que espera (lo generan Paso.astro y Ejercicio.astro):
 *   <respuesta-numerica data-valor="6.25" data-abs="0.05" | data-rel="0.02" data-unidad="A" data-decimales="2">
 *     <label>… <input inputmode="decimal"></label> <button type="button">Comprobar</button>
 *     <output aria-live="polite"></output>
 *   </respuesta-numerica>
 * Acepta coma o punto decimal. Si acierta, abre el <details data-rn-revelar> del
 * contenedor [data-rn-raiz] más cercano.
 *
 * Sin APIs del navegador en el nivel superior: llama a `definirRespuestaNumerica()` desde un <script>.
 */
import { dentroDeTolerancia, formatearNumero, leerNumero, type Tolerancia } from './numeros.ts';

export const ETIQUETA_RESPUESTA = 'respuesta-numerica';

export function definirRespuestaNumerica(): void {
  if (typeof customElements === 'undefined' || customElements.get(ETIQUETA_RESPUESTA)) return;

  /** Vacía y vuelve a escribir para que los lectores de pantalla repitan el mensaje aunque sea igual. */
  const decir = (salida: HTMLOutputElement, texto: string): void => {
    salida.textContent = '';
    window.setTimeout(() => {
      salida.textContent = texto;
    }, 60);
  };

  class RespuestaNumerica extends HTMLElement {
    #fallos = 0;

    connectedCallback(): void {
      if (this.dataset['listo'] === '1') return;
      this.dataset['listo'] = '1';
      const input = this.querySelector('input');
      const boton = this.querySelector('button');
      const salida = this.querySelector('output');
      if (!input || !boton || !salida) return;
      boton.addEventListener('click', () => this.#comprobar(input, salida));
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.#comprobar(input, salida);
        }
      });
      input.addEventListener('input', () => {
        if (this.dataset['estado'] === 'invalido') {
          delete this.dataset['estado'];
          input.removeAttribute('aria-invalid');
        }
      });
    }

    #comprobar(input: HTMLInputElement, salida: HTMLOutputElement): void {
      const esperado = Number(this.dataset['valor']);
      const unidad = this.dataset['unidad'] ? `\u00A0${this.dataset['unidad']}` : '';
      const tol: Tolerancia =
        this.dataset['abs'] !== undefined ? { abs: Number(this.dataset['abs']) } : { rel: Number(this.dataset['rel'] ?? 0.02) };
      const decimales = this.dataset['decimales'] !== undefined ? Number(this.dataset['decimales']) : undefined;
      const v = leerNumero(input.value);
      if (v === null) {
        this.dataset['estado'] = 'invalido';
        input.setAttribute('aria-invalid', 'true');
        decir(salida, 'Escribe solo el número (puedes usar coma o punto decimal).');
        return;
      }
      input.removeAttribute('aria-invalid');
      if (dentroDeTolerancia(v, esperado, tol)) {
        this.dataset['estado'] = 'correcto';
        const fmt = decimales !== undefined ? formatearNumero(esperado, { decimales }) : formatearNumero(esperado);
        decir(salida, `Correcto: ${fmt}${unidad}.`);
        const raiz = this.closest('[data-rn-raiz]');
        raiz?.querySelector('details[data-rn-revelar]')?.setAttribute('open', '');
      } else {
        this.#fallos += 1;
        this.dataset['estado'] = 'incorrecto';
        decir(
          salida,
          this.#fallos >= 2
            ? 'Todavía no coincide. Revisa la fórmula y las unidades, o abre la respuesta para comparar.'
            : 'No coincide. Revisa el cálculo y las unidades, y vuelve a intentarlo.',
        );
      }
    }
  }

  customElements.define(ETIQUETA_RESPUESTA, RespuestaNumerica);
}
