/**
 * <calc-estrella-triangulo> — interfaz de la calculadora C07 (marcado en ./Calculadora.astro).
 * Lee el formulario (coma o punto decimal), llama a calcularET() y pinta las cifras clave, la
 * aptitud del motor, las barras de corriente de arranque y los pasos «Cómo se calculó».
 * Sin APIs del navegador en el nivel superior.
 */
import {
  calcularET,
  cifras,
  fmtA,
  leerCampo,
  nombreCampo,
  type Campo,
  type EntradaET,
  type FalloET,
  type DerivacionK3,
  type PosicionF2,
  type Puntas,
  type ResultadoET,
  type UnidadPotencia,
} from '../../../lib/calc/estrella-triangulo.ts';

const ETIQUETA = 'calc-estrella-triangulo';
const CAMPOS: readonly Campo[] = ['In', 'V', 'P', 'k', 'par', 'Udelta'];
const NO_NUMERO = 'Escribe solo el número; puedes usar coma o punto decimal.';
const NBSP = ' ';
const In = '<i>I</i><sub>n</sub>';

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function listaY(items: string[]): string {
  return items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}

function cifra(titulo: string, valor: string, detalle: string, principal = false): string {
  return (
    `<dl class="c07-cifra${principal ? ' principal' : ''}"><dt>${titulo}</dt><dd>` +
    `<span class="valor">${valor}</span><span class="detalle">${detalle}</span></dd></dl>`
  );
}

/** Corrientes de arranque: son estimaciones (k es aproximado), con 3 cifras significativas («168 A»). */
const aprox = (x: number): string => `${cifras(x, 3)}${NBSP}A`;

function barra(nombre: string, valor: number, maximo: number, detalle: string, clase: string): string {
  const pct = Math.max(1, Math.min(100, (valor / maximo) * 100));
  return (
    `<li class="${clase}"><span class="nom">${nombre}</span>` +
    `<span class="pista"><span class="barra" style="width:${pct.toFixed(1)}%"></span></span>` +
    `<span class="val">${aprox(valor)} <span class="mult">(${detalle})</span></span></li>`
  );
}

const TEXTO_APTITUD = { apto: 'Apto', 'no-apto': 'No apto', 'sin-datos': 'Sin comprobar' } as const;

export function definirCalculadoraET(): void {
  if (typeof customElements === 'undefined' || customElements.get(ETIQUETA)) return;

  class CalcEstrellaTriangulo extends HTMLElement {
    #form: HTMLFormElement | null = null;
    #resumen: HTMLOutputElement | null = null;
    #temporizador = 0;

    connectedCallback(): void {
      if (this.dataset['listo'] === '1') return;
      const form = this.querySelector('form');
      const resumen = this.querySelector('output');
      if (!form || !resumen) return;
      this.dataset['listo'] = '1';
      this.#form = form;
      this.#resumen = resumen;
      form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        window.clearTimeout(this.#temporizador);
        this.#calcular(true);
      });
      form.addEventListener('input', (ev) => {
        if (ev.target instanceof HTMLInputElement && ev.target.type === 'text') {
          window.clearTimeout(this.#temporizador);
          this.#temporizador = window.setTimeout(() => this.#calcular(false), 300);
        }
      });
      form.addEventListener('change', (ev) => {
        const t = ev.target;
        if ((t instanceof HTMLInputElement && t.type === 'radio') || t instanceof HTMLSelectElement) {
          window.clearTimeout(this.#temporizador);
          this.#calcular(false);
        }
      });
      this.querySelector('[data-accion="limpiar"]')?.addEventListener('click', () => this.#rellenar({}));
      this.querySelector('[data-accion="ejemplo"]')?.addEventListener('click', () => {
        let ej: Record<string, string> = {};
        try {
          ej = JSON.parse(this.dataset['ejemplo'] ?? '{}') as Record<string, string>;
        } catch {
          /* sin ejemplo */
        }
        this.#rellenar(ej);
      });
      this.#calcular(false);
    }

    #input(c: Campo): HTMLInputElement | null {
      return this.#form?.querySelector<HTMLInputElement>(`input[name="${c}"]`) ?? null;
    }

    #radio(nombre: string): string {
      return this.#form?.querySelector<HTMLInputElement>(`input[name="${nombre}"]:checked`)?.value ?? '';
    }

    #marcar(nombre: string, valor: string): void {
      const r = this.#form?.querySelector<HTMLInputElement>(`input[name="${nombre}"][value="${valor}"]`);
      if (r) r.checked = true;
    }

    #rellenar(v: Record<string, string>): void {
      for (const c of CAMPOS) {
        const i = this.#input(c);
        if (i) i.value = v[c] ?? '';
      }
      this.#marcar('puntas', v['puntas'] ?? '6');
      this.#marcar('posicionF2', v['posicionF2'] ?? 'devanado');
      this.#marcar('derivacionK3', v['derivacionK3'] ?? 'salida-k1');
      const sel = this.#form?.querySelector<HTMLSelectElement>('select[name="unidadP"]');
      if (sel) sel.value = v['unidadP'] ?? 'HP';
      window.clearTimeout(this.#temporizador);
      this.#calcular(false);
      this.#input('In')?.focus();
    }

    #calcular(forzar: boolean): void {
      const nums: Partial<Record<Campo, number>> = {};
      const noNumero: Campo[] = [];
      for (const c of CAMPOS) {
        const v = leerCampo(this.#input(c)?.value ?? '');
        if (v === null) noNumero.push(c);
        else if (v !== undefined) nums[c] = v;
      }
      const unidad = this.#form?.querySelector<HTMLSelectElement>('select[name="unidadP"]')?.value;
      const entrada: EntradaET = {
        ...nums,
        unidadP: (unidad === 'kW' ? 'kW' : 'HP') satisfies UnidadPotencia,
        puntas: Number(this.#radio('puntas') || 6) as Puntas,
        posicionF2: (this.#radio('posicionF2') === 'linea' ? 'linea' : 'devanado') satisfies PosicionF2,
        derivacionK3: (this.#radio('derivacionK3') === 'antes-k1' ? 'antes-k1' : 'salida-k1') satisfies DerivacionK3,
      };
      const r = calcularET(entrada);

      const mensajes: Partial<Record<Campo, string>> = {};
      for (const c of noNumero) mensajes[c] = NO_NUMERO;
      if (!r.ok) {
        for (const [c, m] of Object.entries(r.errores) as Array<[Campo, string]>) mensajes[c] ??= m;
        for (const c of r.faltan) if (forzar && !noNumero.includes(c)) mensajes[c] ??= `Falta ${nombreCampo(c)}.`;
      }
      for (const c of CAMPOS) {
        const i = this.#input(c);
        const p = this.querySelector<HTMLElement>(`[data-error="${c}"]`);
        const m = mensajes[c];
        if (p) p.textContent = m ?? '';
        if (i) {
          if (m) i.setAttribute('aria-invalid', 'true');
          else i.removeAttribute('aria-invalid');
        }
      }

      if (noNumero.length || !r.ok) {
        this.#fallo(r.ok ? null : r, noNumero, forzar);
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

    #fallo(r: FalloET | null, noNumero: Campo[], forzar: boolean): void {
      const res = this.querySelector<HTMLElement>('[data-res]');
      if (res) res.hidden = true;
      const malos = noNumero.length + (r ? Object.keys(r.errores).length : 0);
      if (malos > 0) {
        this.#decir('Revisa los campos marcados: hay un valor que no se puede usar.', 'error');
      } else if (r && r.faltan.length) {
        const lista = listaY(r.faltan.map(nombreCampo));
        this.#decir(`${forzar ? 'Falta' : 'Para calcular, escribe'} ${lista}.`, forzar ? 'error' : 'incompleto');
      }
      if (forzar) {
        const primero = CAMPOS.find((c) => this.#input(c)?.getAttribute('aria-invalid') === 'true');
        if (primero) this.#input(primero)?.focus();
      }
    }

    #pintar(r: ResultadoET): void {
      const res = this.querySelector<HTMLElement>('[data-res]');
      if (!res) return;
      res.hidden = false;
      const { contactores: c, arranque: a } = r;
      const enDevanado = r.posicionF2 === 'devanado';

      // Cifras clave
      const cif = [
        cifra(
          'Ajuste del relé -F2',
          fmtA(r.F2),
          enDevanado ? `0,58 · ${In}, en las fases del devanado` : `= ${In}, en la línea`,
          true,
        ),
        cifra(
          '-K1 (línea)',
          `≥${NBSP}${fmtA(c.K1)}`,
          r.derivacionK3 === 'salida-k1' ? `AC-3; = ${In}: -K3 se deriva a su salida` : `AC-3; 0,58 · ${In}: -K3 se deriva antes de -K1`,
        ),
        cifra('-K3 (triángulo)', `≥${NBSP}${fmtA(c.K3)}`, `AC-3; 0,58 · ${In}`),
        cifra('-K2 (estrella)', `≥${NBSP}${fmtA(c.K2)}`, `AC-3; 0,33 · ${In}`),
        cifra('Arranque en estrella', aprox(a.estrella), `${cifras(a.multiplosEstrella, 3)} · ${In}; en directo, ${aprox(a.directo)}`),
      ];
      if (r.par) cif.push(cifra('Par de arranque en estrella', `${cifras(r.par.estrella, 3)} · <i>T</i><sub>n</sub>`, `en directo, ${cifras(r.par.directo, 3)} · <i>T</i><sub>n</sub>`));
      const cajaCifras = this.querySelector<HTMLElement>('[data-cifras]');
      if (cajaCifras) cajaCifras.innerHTML = cif.join('');

      // Avisos
      const av = this.querySelector<HTMLElement>('[data-avisos]');
      if (av) {
        av.innerHTML = r.avisos.map((t) => `<li>${esc(t)}</li>`).join('');
        av.hidden = r.avisos.length === 0;
      }

      // Aptitud del motor
      const apt = this.querySelector<HTMLElement>('[data-aptitud]');
      if (apt) {
        apt.dataset['estado'] = r.aptitud.estado;
        apt.innerHTML =
          `<p class="chip">Motor: <strong>${TEXTO_APTITUD[r.aptitud.estado]}</strong></p>` +
          r.aptitud.motivos.map((m) => `<p>${esc(m)}</p>`).join('');
      }

      // Barras de corriente
      const barras = this.querySelector<HTMLElement>('[data-barras]');
      if (barras) {
        barras.innerHTML =
          barra('Arranque directo', a.directo, a.directo, `${cifras(r.k, 3)} · ${In}`, 'directo') +
          barra('Arranque en estrella', a.estrella, a.directo, `${cifras(a.multiplosEstrella, 3)} · ${In}`, 'estrella') +
          barra('Marcha (corriente de placa)', r.In, a.directo, `1 · ${In}`, 'marcha');
      }

      // Pasos
      const ol = this.querySelector<HTMLElement>('[data-pasos]');
      if (ol) {
        ol.innerHTML = r.pasos
          .map((p) => `<li><span class="tit">${esc(p.titulo)}</span><span class="f">${p.html}</span>${p.nota ? `<span class="n">${p.nota}</span>` : ''}</li>`)
          .join('');
      }

      // Resumen (aria-live)
      let texto =
        `Ajusta -F2 a ${fmtA(r.F2)}. Contactores en AC-3: -K1 de al menos ${fmtA(c.K1)}; -K3 de al menos ${fmtA(c.K3)}; -K2 de al menos ${fmtA(c.K2)}. ` +
        `En estrella arranca con unos ${aprox(a.estrella)} en vez de ${aprox(a.directo)}.`;
      if (r.aptitud.estado === 'apto') texto += ' El motor es apto.';
      else if (r.aptitud.estado === 'no-apto') texto += ' Atención: este motor no sirve para estrella–triángulo en esta red.';
      this.#decir(texto, 'ok');
    }
  }

  customElements.define(ETIQUETA, CalcEstrellaTriangulo);
}
