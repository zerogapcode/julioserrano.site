/**
 * <calc-ampacidad> — interfaz de la calculadora C09 (marcado en ./Calculadora.astro).
 * Lee los datos compactos de las tablas (data-datos, preparados en el build), el formulario (coma o punto
 * decimal) y llama a calcularC09(). Pinta cifras clave, avisos y «Cómo se calculó».
 * Sin APIs del navegador en el nivel superior.
 */
import {
  calcularC09,
  calibresDe,
  etiquetaCalibre,
  fmtAmp,
  fmtExacto,
  fmtFactor,
  fmtMin,
  fmtMm2,
  fmtTabla,
  leerCampo,
  nombreCampo,
  resumenC09,
  type Campo,
  type DatosC09,
  type EntradaC09,
  type Material,
  type Modo,
  type ResultadoC09,
  type Temperatura,
  type Terminales,
} from '../../../lib/calc/ampacidad-de-conductores.ts';

const ETIQUETA = 'calc-ampacidad';
const CAMPOS: readonly Campo[] = ['calibre', 'corriente', 'ambiente', 'portadores'];
const TEXTOS = ['corriente', 'ambiente', 'portadores'] as const;
type CampoTexto = (typeof TEXTOS)[number];
const NO_NUMERO = 'Escribe solo el número; puedes usar coma o punto decimal.';
const idxT = (t: Temperatura): 0 | 1 | 2 => (t === 60 ? 0 : t === 75 ? 1 : 2);

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function cifra(titulo: string, valor: string, detalle: string, principal = false): string {
  return (
    `<dl class="c09-cifra${principal ? ' principal' : ''}"><dt>${titulo}</dt><dd>` +
    `<span class="valor">${valor}</span>${detalle ? `<span class="detalle">${detalle}</span>` : ''}</dd></dl>`
  );
}

/** Qué límite manda en la corriente máxima del circuito. */
function manda(r: ResultadoC09): string {
  const ev = r.evaluacion;
  if (!ev) return '';
  if (ev.maxProteccion !== undefined && ev.maxProteccion < ev.A) return 'manda 240.4(D)';
  if (ev.limitaTerminales) return `mandan los terminales (${ev.tLimite} °C)`;
  return 'manda la ampacidad corregida';
}

function cifras(r: ResultadoC09): string {
  const ev = r.evaluacion;
  const f = r.factores;
  const out: string[] = [];
  if (r.modo === 'calibre') {
    out.push(
      ev
        ? cifra('Calibre', esc(ev.calibre), ev.mm2 === null ? `de ${r.material}, ${r.aislamiento} °C` : `${fmtMm2(ev.mm2)} mm² · ${r.material}, ${r.aislamiento} °C`, true)
        : cifra('Calibre', '—', 'ninguno de la Tabla 310.16 alcanza', true),
    );
    out.push(cifra('Corriente requerida', `${fmtMin(r.Ireq ?? 0)} A`, r.continua ? `125 % de ${fmtExacto(r.I ?? 0)} A (carga continua)` : 'la de la carga'));
  }
  if (ev) {
    const factores = [f.Ft !== 1 ? `F<sub>t</sub> ${fmtTabla(f.Ft)}` : '', f.Fa !== 1 ? `F<sub>a</sub> ${fmtFactor(f.Fa)}` : ''].filter(Boolean).join(' · ');
    out.push(cifra('Ampacidad corregida', `${fmtAmp(ev.Ac)} A`, `${fmtTabla(ev.At)} A a ${r.aislamiento} °C${factores ? ` · ${factores}` : ', sin factores'}`));
    out.push(cifra('Límite de los terminales', `${fmtTabla(ev.Aterm)} A`, `columna de ${ev.tLimite} °C; ${ev.limitaTerminales ? 'recorta' : 'no recorta'}`));
    out.push(
      ev.maxProteccion !== undefined
        ? cifra('Protección máxima', `${fmtTabla(ev.maxProteccion)} A`, '240.4(D), conductores pequeños')
        : cifra('Protección máxima', '—', 'sin límite de 240.4(D); ver 240.4(B)'),
    );
    out.push(cifra('Corriente máxima del circuito', `${fmtAmp(ev.Imax)} A`, manda(r), r.modo === 'ampacidad'));
  }
  return out.join('');
}

export function definirCalculadoraAmpacidad(): void {
  if (typeof customElements === 'undefined' || customElements.get(ETIQUETA)) return;

  class CalcAmpacidad extends HTMLElement {
    #form: HTMLFormElement | null = null;
    #resumen: HTMLOutputElement | null = null;
    #datos: DatosC09 | null = null;
    #temporizador = 0;

    connectedCallback(): void {
      if (this.dataset['listo'] === '1') return;
      const form = this.querySelector('form');
      const resumen = this.querySelector('output');
      if (!form || !resumen) return;
      this.#form = form;
      this.#resumen = resumen;
      try {
        this.#datos = JSON.parse(this.dataset['datos'] ?? '') as DatosC09;
      } catch {
        this.#decir('No se pudieron cargar las tablas de la calculadora. Recarga la página.', 'error');
        return;
      }
      this.dataset['listo'] = '1';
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
        if (t instanceof HTMLInputElement && t.type === 'text') return;
        if (t instanceof HTMLInputElement && (t.name === 'material' || t.name === 'modo' || t.name === 'aislamiento')) this.#opciones();
        window.clearTimeout(this.#temporizador);
        this.#calcular(false);
      });
      this.querySelector('[data-accion="limpiar"]')?.addEventListener('click', () => {
        for (const c of TEXTOS) this.#poner(c, '');
        this.#casilla('continua', false);
        this.#calcular(false);
        this.#control(this.#radio('modo') === 'calibre' ? 'corriente' : 'ambiente')?.focus();
      });
      this.querySelector('[data-accion="ejemplo"]')?.addEventListener('click', () => {
        let ej: Record<string, string> = {};
        try {
          ej = JSON.parse(this.dataset['ejemplo'] ?? '{}') as Record<string, string>;
        } catch {
          /* sin ejemplo */
        }
        for (const n of ['modo', 'material', 'aislamiento', 'terminales']) if (ej[n]) this.#marcar(n, ej[n]);
        this.#opciones(ej['calibre']);
        for (const c of TEXTOS) this.#poner(c, ej[c] ?? '');
        this.#casilla('continua', ej['continua'] === '1');
        this.#calcular(false);
        this.#control('calibre')?.focus();
      });
      this.#opciones();
      this.#calcular(false);
    }

    #control(nombre: string): HTMLInputElement | HTMLSelectElement | null {
      return this.#form?.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${nombre}"]:not([type="radio"])`) ?? null;
    }

    #valor(nombre: string): string {
      return this.#control(nombre)?.value ?? '';
    }

    #poner(nombre: string, valor: string): void {
      const c = this.#control(nombre);
      if (c) c.value = valor;
    }

    #casilla(nombre: string, marcada?: boolean): boolean {
      const c = this.#control(nombre);
      if (!(c instanceof HTMLInputElement)) return false;
      if (marcada !== undefined) c.checked = marcada;
      return c.checked;
    }

    #radio(nombre: string): string {
      return this.#form?.querySelector<HTMLInputElement>(`input[name="${nombre}"]:checked`)?.value ?? '';
    }

    #marcar(nombre: string, valor: string): void {
      const r = this.#form?.querySelector<HTMLInputElement>(`input[name="${nombre}"][value="${valor}"]`);
      if (r) r.checked = true;
    }

    /** Rehace la lista de calibres (según el material), los tipos de aislamiento y los campos de cada modo. */
    #opciones(calibrePedido?: string): void {
      const d = this.#datos;
      if (!d) return;
      const material = (this.#radio('material') || 'cobre') as Material;
      const modo = (this.#radio('modo') || 'ampacidad') as Modo;
      const t = Number(this.#radio('aislamiento') || '90') as Temperatura;
      const sel = this.#control('calibre');
      if (sel instanceof HTMLSelectElement) {
        const quiero = calibrePedido ?? sel.value;
        const lista = calibresDe(d, material);
        const hay = lista.some((c) => c.calibre === quiero);
        const elegido = hay ? quiero : (lista[0]?.calibre ?? '');
        sel.replaceChildren(...lista.map((c) => new Option(etiquetaCalibre(c), c.calibre, false, c.calibre === elegido)));
      }
      const tipos = this.querySelector<HTMLElement>('[data-tipos]');
      if (tipos) {
        const l = d.tipos[material][idxT(t)];
        tipos.textContent = l.length ? `Tipos de ${t} °C en la Tabla 310.16 (${material}): ${l.join(', ')}.` : '';
      }
      this.querySelectorAll<HTMLElement>('[data-modo]').forEach((el) => (el.hidden = el.dataset['modo'] !== modo));
    }

    #calcular(forzar: boolean): void {
      const d = this.#datos;
      if (!d) return;
      const modo = (this.#radio('modo') || 'ampacidad') as Modo;
      const nums: Partial<Record<CampoTexto, number>> = {};
      const noNumero: CampoTexto[] = [];
      for (const c of TEXTOS) {
        if (c === 'corriente' && modo !== 'calibre') continue;
        const v = leerCampo(this.#valor(c));
        if (v === null) noNumero.push(c);
        else if (v !== undefined) nums[c] = v;
      }
      const entrada: EntradaC09 = {
        modo,
        material: (this.#radio('material') || 'cobre') as Material,
        aislamiento: Number(this.#radio('aislamiento') || '90') as Temperatura,
        terminales: (this.#radio('terminales') || 'sin-marca') as Terminales,
        calibre: this.#valor('calibre') || undefined,
        continua: this.#casilla('continua'),
        ...nums,
      };
      const r = calcularC09(entrada, d);

      const mensajes: Partial<Record<Campo, string>> = {};
      for (const c of noNumero) mensajes[c] = NO_NUMERO;
      if (!r.ok) for (const [c, m] of Object.entries(r.errores) as Array<[Campo, string]>) if (!mensajes[c]) mensajes[c] = m;
      for (const c of CAMPOS) {
        const p = this.querySelector<HTMLElement>(`[data-error="${c}"]`);
        const ctl = this.#control(c);
        const m = mensajes[c];
        if (p) p.textContent = m ?? '';
        if (ctl) {
          if (m) ctl.setAttribute('aria-invalid', 'true');
          else ctl.removeAttribute('aria-invalid');
        }
      }

      if (noNumero.length || !r.ok) {
        const res = this.querySelector<HTMLElement>('[data-res]');
        if (res) res.hidden = true;
        const malos = CAMPOS.filter((c) => mensajes[c]);
        if (malos.length) {
          this.#decir(`Revisa ${malos.map(nombreCampo).join(', ')}: hay un valor que no se puede usar.`, 'error');
          if (forzar && malos[0]) this.#control(malos[0])?.focus();
        } else {
          const faltan = r.ok ? [] : r.faltan;
          this.#decir(
            faltan.includes('corriente') ? 'Escribe la corriente de la carga para elegir el calibre.' : `Falta ${faltan.map(nombreCampo).join(', ')}.`,
            'incompleto',
          );
          if (forzar && faltan[0]) this.#control(faltan[0])?.focus();
        }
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

    #pintar(r: ResultadoC09): void {
      const res = this.querySelector<HTMLElement>('[data-res]');
      if (!res) return;
      res.hidden = false;
      const caja = this.querySelector<HTMLElement>('[data-cifras]');
      if (caja) caja.innerHTML = cifras(r);
      const av = this.querySelector<HTMLElement>('[data-avisos]');
      if (av) {
        av.innerHTML = r.avisos.map((a) => `<li>${esc(a)}</li>`).join('');
        av.hidden = r.avisos.length === 0;
      }
      const ol = this.querySelector<HTMLElement>('[data-pasos]');
      if (ol)
        ol.innerHTML = r.pasos
          .map((p) => `<li><span class="tit">${esc(p.titulo)}</span><span class="f">${p.html}</span>${p.nota ? `<span class="n">${esc(p.nota)}</span>` : ''}</li>`)
          .join('');
      this.#decir(resumenC09(r), r.evaluacion ? 'ok' : 'error');
    }
  }

  customElements.define(ETIQUETA, CalcAmpacidad);
}
