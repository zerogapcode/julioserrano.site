/**
 * <calc-desbalance-tension>: interfaz de la calculadora C14 (marcado en ./Calculadora.astro).
 * Lee el formulario (coma o punto decimal), llama a calcularDesbalance() y pinta el dictamen, las
 * cifras clave, las barras de desviación, el punto de trabajo sobre la curva de NEMA MG 1 y los
 * pasos «Cómo se calculó». La curva llega reducida en data-curva (la prepara Calculadora.astro).
 * Sin APIs del navegador en el nivel superior.
 */
import {
  CAMPOS,
  GRAFICA,
  calcularDesbalance,
  escalaGrafica,
  fmtFactor,
  fmtPct,
  leerCampo,
  nombreCampo,
  xGrafica,
  yGrafica,
  type Campo,
  type CurvaReduccion,
  type Entrada,
  type Fallo,
  type Resultado,
} from '../../../lib/calc/desbalance-de-tension.ts';

const ETIQUETA = 'calc-desbalance-tension';
const NO_NUMERO = 'Escribe solo el número; puedes usar coma o punto decimal.';
const INSIGNIA = '<span class="c14-rev">En revisión técnica</span>';

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const rev = (r: boolean | undefined): string => (r ? INSIGNIA : '');

function listaY(items: string[]): string {
  return items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}

function leerCurva(texto: string | undefined): CurvaReduccion | null {
  try {
    const c = JSON.parse(texto ?? '') as CurvaReduccion;
    return Array.isArray(c.puntos) && c.puntos.length >= 2 ? c : null;
  } catch {
    return null;
  }
}

export function definirCalculadoraDesbalance(): void {
  if (typeof customElements === 'undefined' || customElements.get(ETIQUETA)) return;

  class CalcDesbalance extends HTMLElement {
    #form: HTMLFormElement | null = null;
    #resumen: HTMLOutputElement | null = null;
    #curva: CurvaReduccion | null = null;
    #temporizador = 0;

    connectedCallback(): void {
      if (this.dataset['listo'] === '1') return;
      const form = this.querySelector('form');
      const resumen = this.querySelector('output');
      if (!form || !resumen) return;
      this.dataset['listo'] = '1';
      this.#form = form;
      this.#resumen = resumen;
      this.#curva = leerCurva(this.dataset['curva']);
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
        if (ev.target instanceof HTMLSelectElement) this.#calcular(false);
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

    #sel(): HTMLSelectElement | null {
      return this.#form?.querySelector<HTMLSelectElement>('select[name="unidadP"]') ?? null;
    }

    #rellenar(v: Record<string, string>): void {
      for (const c of CAMPOS) {
        const i = this.#input(c);
        if (i) i.value = v[c] ?? '';
      }
      const sel = this.#sel();
      if (sel) sel.value = v['unidadP'] ?? 'HP';
      window.clearTimeout(this.#temporizador);
      this.#calcular(false);
      this.#input('V1')?.focus();
    }

    #decir(texto: string, estado: 'ok' | 'incompleto' | 'error'): void {
      const s = this.#resumen;
      if (!s) return;
      s.dataset['estado'] = estado;
      s.textContent = texto;
    }

    #calcular(forzar: boolean): void {
      const curva = this.#curva;
      if (!curva) {
        this.#decir('No se pudo cargar la curva de reducción. Recarga la página.', 'error');
        return;
      }
      const entrada: Entrada = { unidadP: this.#sel()?.value === 'kW' ? 'kW' : 'HP' };
      const noNumero: Campo[] = [];
      for (const c of CAMPOS) {
        const v = leerCampo(this.#input(c)?.value ?? '');
        if (v === null) noNumero.push(c);
        else if (v !== undefined) entrada[c] = v;
      }
      const r = calcularDesbalance(entrada, curva);

      const mensajes: Partial<Record<Campo, string>> = {};
      for (const c of noNumero) mensajes[c] = NO_NUMERO;
      if (!r.ok) for (const [c, m] of Object.entries(r.errores) as Array<[Campo, string]>) mensajes[c] ??= m;
      if (forzar) for (const c of r.faltan) if (!noNumero.includes(c)) mensajes[c] ??= `Falta ${nombreCampo(c)}.`;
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

      if (noNumero.length || !r.ok) this.#fallo(r.ok ? null : r, noNumero.length, forzar);
      else this.#pintar(r, curva);
    }

    #fallo(r: Fallo | null, noNumero: number, forzar: boolean): void {
      const res = this.querySelector<HTMLElement>('[data-res]');
      if (res) res.hidden = true;
      if (noNumero + (r ? Object.keys(r.errores).length : 0) > 0) {
        this.#decir('Revisa los campos marcados: hay un valor que no se puede usar.', 'error');
      } else if (r?.vacio) {
        this.#decir('Para calcular, escribe las tres tensiones entre fases (o las tres corrientes de línea).', forzar ? 'error' : 'incompleto');
      } else if (r) {
        const lista = listaY(r.faltan.map(nombreCampo));
        this.#decir(`${forzar ? 'Falta' : 'Para calcular, escribe'} ${lista}.`, forzar ? 'error' : 'incompleto');
      }
      if (forzar) {
        const primero = CAMPOS.find((c) => this.#input(c)?.getAttribute('aria-invalid') === 'true');
        if (primero) this.#input(primero)?.focus();
      }
    }

    #html(sel: string, html: string): HTMLElement | null {
      const el = this.querySelector<HTMLElement>(sel);
      if (el) el.innerHTML = html;
      return el;
    }

    #pintar(r: Resultado, curva: CurvaReduccion): void {
      const res = this.querySelector<HTMLElement>('[data-res]');
      if (!res) return;
      res.hidden = false;

      const d = r.dictamen;
      const dic = this.#html('[data-dictamen]', `<p class="chip">Dictamen: <strong>${esc(d.titulo)}</strong>${rev(d.revision)}</p><p>${esc(d.texto)}</p>`);
      if (dic) dic.dataset['estado'] = d.estado;

      this.#html(
        '[data-cifras]',
        r.cifras
          .map(
            (c) =>
              `<dl${c.principal ? ' class="principal"' : ''}><dt>${esc(c.titulo)}</dt><dd>` +
              `<span class="valor">${esc(c.valor)}</span>${rev(c.revision)}<span class="detalle">${esc(c.detalle)}</span></dd></dl>`,
          )
          .join(''),
      );

      const av = this.#html('[data-avisos]', r.avisos.map((t) => `<li>${esc(t)}</li>`).join(''));
      if (av) av.hidden = r.avisos.length === 0;

      this.#html(
        '[data-barras]',
        r.barras
          .map(
            (g) =>
              `<div><p>${esc(g.titulo)}</p><ul>` +
              g.filas
                .map((f) => {
                  const ancho = (Math.abs(f.relativa) * 50).toFixed(1);
                  const lado = f.relativa < 0 ? `right:50%;width:${ancho}%` : `left:50%;width:${ancho}%`;
                  return (
                    `<li${f.maxima ? ' class="max"' : ''}><span class="nom">${esc(f.etiqueta)}</span>` +
                    `<span class="val">${esc(f.valor)}</span>` +
                    `<span class="pista" aria-hidden="true"><span class="barra" style="${lado}"></span></span>` +
                    `<span class="dev">${esc(f.desviacion)}</span></li>`
                  );
                })
                .join('') +
              '</ul></div>',
          )
          .join(''),
      );

      this.#marcar(r, curva);

      this.#html(
        '[data-pasos]',
        r.pasos
          .map((p) => `<li><span class="tit">${esc(p.titulo)}${rev(p.revision)}</span><span class="f">${p.html}</span>${p.nota ? `<span class="n">${p.nota}</span>` : ''}</li>`)
          .join(''),
      );

      this.#decir(r.resumen, r.dictamen.estado === 'no-operar' ? 'error' : 'ok');
    }

    /** Coloca el punto de trabajo sobre la curva (o la oculta si no hay tensiones). */
    #marcar(r: Resultado, curva: CurvaReduccion): void {
      const fig = this.querySelector<HTMLElement>('[data-fig-curva]');
      const g = this.querySelector<SVGGElement>('[data-marca]');
      if (fig) fig.hidden = !r.tension;
      if (!g || !r.tension) return;
      const red = r.tension.reduccion;
      const e = escalaGrafica(curva);
      const x = xGrafica(red.pct, e);
      const y = red.factor === null ? GRAFICA.yAbajo : yGrafica(red.factor, e);
      const pon = (sel: string, atr: Record<string, number | string>): void => {
        const el = g.querySelector(sel);
        if (el) for (const [k, v] of Object.entries(atr)) el.setAttribute(k, String(v));
      };
      const fuera = red.factor === null;
      pon('[data-guia-v]', { x1: x, x2: x, y1: fuera ? GRAFICA.yArriba : y });
      pon('[data-guia-h]', { x2: x, y1: y, y2: y, display: fuera ? 'none' : 'inline' });
      pon('[data-punto]', { cx: x, cy: y });
      const derecha = x > GRAFICA.x1 - 135;
      pon('[data-marca-txt]', {
        x: derecha ? x - 10 : x + 10,
        // Fuera de la curva el punto queda en el eje: el rótulo va arriba, lejos del final de la curva.
        y: fuera ? GRAFICA.yArriba + 20 : y < GRAFICA.yArriba + 28 ? y + 24 : y - 11,
        'text-anchor': derecha ? 'end' : 'start',
      });
      const txt = g.querySelector('[data-marca-txt]');
      if (txt) txt.textContent = `${fmtPct(red.pct)} · ${fuera ? 'sin factor' : fmtFactor(red.factor ?? 1)}`;
      g.setAttribute('display', 'inline');
    }
  }

  customElements.define(ETIQUETA, CalcDesbalance);
}
