/**
 * <calc-llenado-tuberia> — interfaz de la calculadora C12 (marcado en ./Calculadora.astro).
 * Lee el formulario (coma o punto decimal), llama a calcularLlenado() con los datos de tablas que el
 * componente dejó en data-tablas (compactados en el build desde src/data/tablas) y pinta las cifras
 * clave, los avisos, la tabla de tamaños y los pasos «Cómo se calculó».
 * Los grupos de conductores son filas ya dibujadas en el servidor (hasta data-max); «Agregar» muestra la
 * siguiente y «Quitar» sube los valores de las filas de abajo y oculta la última.
 * Sin APIs del navegador en el nivel superior.
 */
import {
  calcularLlenado,
  CORTO_CANALIZACION,
  deTabla,
  fmtArea,
  fmtPct,
  fmtTamano,
  leerCampo,
  nombreCampo,
  TEXTO_CRITERIO,
  type Campo,
  type Canalizacion,
  type DatosLlenado,
  type FalloLlenado,
  type FilaTamano,
  type GrupoEntrada,
  type ResultadoLlenado,
} from '../../../lib/calc/llenado-de-tuberia.ts';

const ETIQUETA = 'calc-llenado-tuberia';
const NO_NUMERO = 'Escribe solo el número entero de conductores.';

interface ValoresGrupo {
  cantidad: string;
  tipo: string;
  calibre: string;
}
interface Ejemplo {
  canalizacion: Canalizacion;
  grupos: ValoresGrupo[];
  tamano: string;
}

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function listaY(items: string[]): string {
  return items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}

function cifra(titulo: string, valor: string, detalle: string, principal = false): string {
  return (
    `<dl class="c12-cifra${principal ? ' principal' : ''}"><dt>${titulo}</dt><dd>` +
    `<span class="valor">${valor}</span>${detalle ? `<span class="detalle">${detalle}</span>` : ''}</dd></dl>`
  );
}

/** Tabla con el tamaño mínimo y sus vecinos (o los últimos si ninguno cumple), más el comprobado. */
function tablaTamanos(r: ResultadoLlenado): string {
  const marca = r.minimo ?? r.comprobado;
  let i = marca ? r.filas.indexOf(marca) : r.filas.length - 1;
  if (i < 0) i = r.filas.length - 1;
  const desde = Math.max(0, Math.min(i - 2, r.filas.length - 5));
  const filas = r.filas.slice(desde, desde + 5);
  if (r.comprobado && !filas.includes(r.comprobado)) filas.push(r.comprobado);
  filas.sort((a, b) => r.filas.indexOf(a) - r.filas.indexOf(b));
  const cuerpo = filas
    .map((f: FilaTamano) => {
      const clase = f === r.minimo ? ' class="minimo"' : '';
      const nota = f === r.minimo ? ' <span class="et">mínimo</span>' : f === r.comprobado ? ' <span class="et">comprobado</span>' : '';
      const cumple = f.cumple ? (f.porNota7 ? 'Sí (Nota 7)' : 'Sí') : 'No';
      return (
        `<tr${clase}><th scope="row"><span class="tam">${esc(f.tamano.comercial)}</span> (${f.tamano.metrico})${nota}</th>` +
        `<td>${deTabla(f.tamano.area)}</td><td>${fmtArea(f.permitida).replace(' mm²', '')}</td>` +
        `<td>${fmtPct(f.llenado, r.pct).replace(' %', '')}</td><td class="txt">${cumple}</td></tr>`
      );
    })
    .join('');
  return (
    `<table><caption>Tamaños de ${esc(CORTO_CANALIZACION[r.canalizacion])} (Tabla 4)</caption><thead><tr>` +
    '<th scope="col">Tamaño (desig.)</th><th scope="col">Área (mm²)</th><th scope="col">Permitida (mm²)</th>' +
    '<th scope="col">Llenado (%)</th><th scope="col">Cumple</th>' +
    `</tr></thead><tbody>${cuerpo}</tbody></table>`
  );
}

export function definirCalculadoraLlenado(): void {
  if (typeof customElements === 'undefined' || customElements.get(ETIQUETA)) return;

  class CalcLlenadoTuberia extends HTMLElement {
    #form: HTMLFormElement | null = null;
    #resumen: HTMLOutputElement | null = null;
    #datos: DatosLlenado | null = null;
    #temporizador = 0;

    connectedCallback(): void {
      if (this.dataset['listo'] === '1') return;
      const form = this.querySelector('form');
      const resumen = this.querySelector('output');
      if (!form || !resumen) return;
      try {
        this.#datos = JSON.parse(this.dataset['tablas'] ?? 'null') as DatosLlenado | null;
      } catch {
        this.#datos = null;
      }
      if (!this.#datos) {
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
        if (ev.target instanceof HTMLInputElement && ev.target.type === 'text') {
          window.clearTimeout(this.#temporizador);
          this.#temporizador = window.setTimeout(() => this.#calcular(false), 300);
        }
      });
      form.addEventListener('change', (ev) => {
        const t = ev.target;
        if (t instanceof HTMLSelectElement || (t instanceof HTMLInputElement && t.type === 'radio')) {
          window.clearTimeout(this.#temporizador);
          this.#calcular(false);
        }
      });
      form.addEventListener('click', (ev) => {
        const b = ev.target instanceof Element ? ev.target.closest('button[data-quitar]') : null;
        if (b instanceof HTMLButtonElement) this.#quitar(Number(b.dataset['quitar']));
      });
      this.querySelector('[data-accion="agregar"]')?.addEventListener('click', () => this.#agregar());
      this.querySelector('[data-accion="limpiar"]')?.addEventListener('click', () => this.#limpiar());
      this.querySelector('[data-accion="ejemplo"]')?.addEventListener('click', () => {
        try {
          this.#rellenar(JSON.parse(this.dataset['ejemplo'] ?? 'null') as Ejemplo);
        } catch {
          /* sin ejemplo */
        }
      });
      this.#botones();
      this.#calcular(false);
    }

    /* ---------- filas de grupos */

    #filas(): HTMLFieldSetElement[] {
      return Array.from(this.querySelectorAll<HTMLFieldSetElement>('fieldset[data-grupo]'));
    }

    #visibles(): HTMLFieldSetElement[] {
      return this.#filas().filter((f) => !f.hidden);
    }

    #campo<T extends HTMLElement>(fila: HTMLFieldSetElement, nombre: string): T | null {
      return fila.querySelector<T>(`[data-campo="${nombre}"]`);
    }

    #leerFila(fila: HTMLFieldSetElement): ValoresGrupo {
      return {
        cantidad: this.#campo<HTMLInputElement>(fila, 'cantidad')?.value ?? '',
        tipo: this.#campo<HTMLSelectElement>(fila, 'tipo')?.value ?? '',
        calibre: this.#campo<HTMLSelectElement>(fila, 'calibre')?.value ?? '',
      };
    }

    #escribirFila(fila: HTMLFieldSetElement, v: ValoresGrupo): void {
      const c = this.#campo<HTMLInputElement>(fila, 'cantidad');
      const t = this.#campo<HTMLSelectElement>(fila, 'tipo');
      const k = this.#campo<HTMLSelectElement>(fila, 'calibre');
      if (c) c.value = v.cantidad;
      if (t && v.tipo) t.value = v.tipo;
      if (k && v.calibre) k.value = v.calibre;
    }

    #mostrar(fila: HTMLFieldSetElement, visible: boolean): void {
      fila.hidden = !visible;
      fila.disabled = !visible;
    }

    #botones(): void {
      const vis = this.#visibles().length;
      const agregar = this.querySelector<HTMLButtonElement>('[data-accion="agregar"]');
      if (agregar) agregar.disabled = vis >= this.#filas().length;
      this.#filas().forEach((f) => {
        const q = f.querySelector<HTMLButtonElement>('button[data-quitar]');
        if (q) q.disabled = vis <= 1;
      });
    }

    #agregar(): void {
      const siguiente = this.#filas().find((f) => f.hidden);
      if (!siguiente) return;
      const previa = this.#visibles().at(-1);
      this.#escribirFila(siguiente, { cantidad: '', tipo: previa ? this.#leerFila(previa).tipo : '', calibre: '' });
      this.#mostrar(siguiente, true);
      this.#botones();
      this.#campo<HTMLInputElement>(siguiente, 'cantidad')?.focus();
      this.#calcular(false);
    }

    #quitar(i: number): void {
      const vis = this.#visibles();
      if (vis.length <= 1 || i < 0 || i >= vis.length) return;
      for (let j = i; j < vis.length - 1; j++) this.#escribirFila(vis[j]!, this.#leerFila(vis[j + 1]!));
      const ultima = vis[vis.length - 1]!;
      this.#escribirFila(ultima, { cantidad: '', tipo: '', calibre: '' });
      this.#mostrar(ultima, false);
      this.#botones();
      const foco = vis[Math.min(i, vis.length - 2)];
      if (foco) this.#campo<HTMLInputElement>(foco, 'cantidad')?.focus();
      this.#calcular(false);
    }

    #rellenar(ej: Ejemplo): void {
      const filas = this.#filas();
      filas.forEach((f, i) => {
        const v = ej.grupos[i];
        this.#mostrar(f, i === 0 || v !== undefined);
        this.#escribirFila(f, v ?? { cantidad: '', tipo: '', calibre: '' });
      });
      const r = this.#form?.querySelector<HTMLInputElement>(`input[name="canalizacion"][value="${ej.canalizacion}"]`);
      if (r) r.checked = true;
      const t = this.#form?.querySelector<HTMLSelectElement>('select[name="tamano"]');
      if (t) t.value = ej.tamano;
      this.#botones();
      window.clearTimeout(this.#temporizador);
      this.#calcular(false);
      const primera = filas[0];
      if (primera) this.#campo<HTMLInputElement>(primera, 'cantidad')?.focus();
    }

    #limpiar(): void {
      const filas = this.#filas();
      filas.forEach((f, i) => {
        const c = this.#campo<HTMLInputElement>(f, 'cantidad');
        if (c) c.value = '';
        this.#mostrar(f, i === 0);
      });
      const t = this.#form?.querySelector<HTMLSelectElement>('select[name="tamano"]');
      if (t) t.value = '';
      this.#botones();
      window.clearTimeout(this.#temporizador);
      this.#calcular(false);
      const primera = filas[0];
      if (primera) this.#campo<HTMLInputElement>(primera, 'cantidad')?.focus();
    }

    /* ---------- cálculo */

    #calcular(forzar: boolean): void {
      const datos = this.#datos;
      if (!datos) return;
      const vis = this.#visibles();
      const grupos: GrupoEntrada[] = [];
      const noNumero: Campo[] = [];
      vis.forEach((f, i) => {
        const v = this.#leerFila(f);
        const n = leerCampo(v.cantidad);
        if (n === null) noNumero.push(`cantidad-${i}`);
        grupos.push({ cantidad: n ?? undefined, tipo: v.tipo, calibre: v.calibre });
      });
      const canalizacion = (this.#form?.querySelector<HTMLInputElement>('input[name="canalizacion"]:checked')?.value ?? 'emt') as Canalizacion;
      const tamano = this.#form?.querySelector<HTMLSelectElement>('select[name="tamano"]')?.value || undefined;
      const r = calcularLlenado({ canalizacion, grupos, tamano }, datos);

      // Mensajes por campo: las claves del cálculo usan el índice de la fila visible.
      const mensajes: Record<Campo, string> = {};
      for (const c of noNumero) mensajes[c] = NO_NUMERO;
      if (!r.ok) {
        for (const [c, m] of Object.entries(r.errores)) if (!mensajes[c]) mensajes[c] = m;
        for (const c of r.faltan) if (forzar && !mensajes[c] && c !== 'grupos') mensajes[c] = `Falta ${nombreCampo(c)}.`;
      }
      this.#filas().forEach((f) => {
        const i = vis.indexOf(f);
        for (const nombre of ['cantidad', 'calibre']) {
          const m = i >= 0 ? mensajes[`${nombre}-${i}`] : undefined;
          const p = this.#campo<HTMLElement>(f, `${nombre}-error`);
          if (p) p.textContent = m ?? '';
          const el = this.#campo<HTMLElement>(f, nombre);
          if (el) {
            if (m) el.setAttribute('aria-invalid', 'true');
            else el.removeAttribute('aria-invalid');
          }
        }
      });
      const pt = this.querySelector<HTMLElement>('[data-error="tamano"]');
      const mt = mensajes['tamano'];
      if (pt) pt.textContent = mt ?? '';
      const st = this.#form?.querySelector<HTMLSelectElement>('select[name="tamano"]');
      if (st) {
        if (mt) st.setAttribute('aria-invalid', 'true');
        else st.removeAttribute('aria-invalid');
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

    #fallo(r: FalloLlenado | null, noNumero: Campo[], forzar: boolean): void {
      const res = this.querySelector<HTMLElement>('[data-res]');
      if (res) res.hidden = true;
      const malos = noNumero.length + (r ? Object.keys(r.errores).length : 0);
      if (malos > 0) {
        this.#decir('Revisa los campos marcados: hay un valor que no se puede usar.', 'error');
      } else if (r && r.faltan.length) {
        const lista = listaY(r.faltan.map(nombreCampo));
        this.#decir(`${forzar ? 'Faltan datos' : 'Para calcular, escribe'}: ${lista}.`, forzar ? 'error' : 'incompleto');
      }
      if (forzar) this.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    }

    #pintar(r: ResultadoLlenado): void {
      const res = this.querySelector<HTMLElement>('[data-res]');
      if (!res) return;
      res.hidden = false;
      const { minimo: min, comprobado: comp } = r;
      const corto = CORTO_CANALIZACION[r.canalizacion];
      const lim = `${deTabla(r.pct)} %`;
      const conductores = `${r.N} conductor${r.N === 1 ? '' : 'es'}`;

      const cif: string[] = [];
      if (min) {
        cif.push(
          cifra('Tamaño mínimo', `${esc(min.tamano.comercial)} pulg`, `${esc(corto)} · designación métrica ${min.tamano.metrico}`, true),
        );
        cif.push(
          cifra('Llenado', fmtPct(min.llenado, r.pct), `de ${deTabla(min.tamano.area)} mm² de área interna; límite ${lim}${min.porNota7 ? ' (cumple por la Nota 7)' : ''}`),
        );
      } else {
        cif.push(cifra('Tamaño mínimo', 'Ninguno', `Ningún tamaño de ${esc(corto)} de la Tabla 4 alcanza.`, true));
      }
      cif.push(cifra('Área de los conductores', fmtArea(r.area), `${conductores}, aislamiento incluido`));
      cif.push(cifra('Límite (Tabla 1)', lim, `${TEXTO_CRITERIO[r.criterio]}`));
      if (comp && comp !== min) {
        cif.push(
          cifra(
            `Comprobado: ${esc(comp.tamano.comercial)} pulg`,
            fmtPct(comp.llenado, r.pct),
            comp.cumple ? `cumple${comp.porNota7 ? ' por la Nota 7' : ''}` : `no cumple: permitido ${fmtArea(comp.permitida)}`,
          ),
        );
      }
      const cajaCifras = this.querySelector<HTMLElement>('[data-cifras]');
      if (cajaCifras) cajaCifras.innerHTML = cif.join('');

      const av = this.querySelector<HTMLElement>('[data-avisos]');
      if (av) {
        av.innerHTML = r.avisos.map((a) => `<li>${esc(a)}</li>`).join('');
        av.hidden = r.avisos.length === 0;
      }

      const tabla = this.querySelector<HTMLElement>('[data-tabla]');
      if (tabla) tabla.innerHTML = tablaTamanos(r);

      const ol = this.querySelector<HTMLElement>('[data-pasos]');
      if (ol) {
        ol.innerHTML = r.pasos
          .map((p) => `<li><span class="tit">${esc(p.titulo)}</span><span class="f">${p.html}</span>${p.nota ? `<span class="n">${esc(p.nota)}</span>` : ''}</li>`)
          .join('');
      }

      let texto: string;
      if (min) {
        texto =
          `Tamaño mínimo: ${corto} de ${min.tamano.comercial} pulg (designación ${min.tamano.metrico}). ` +
          `${r.N === 1 ? 'El conductor ocupa' : `Los ${conductores} ocupan`} ${fmtArea(r.area)}, el ${fmtPct(min.llenado, r.pct)} del área interna (límite ${lim}).`;
      } else {
        texto = r.avisos[0] ?? 'Ningún tamaño de la tabla cumple.';
      }
      if (comp && comp !== min) texto += ` Con ${fmtTamano(comp.tamano)}: ${fmtPct(comp.llenado, r.pct)}, ${comp.cumple ? 'cumple' : 'no cumple'}.`;
      this.#decir(texto, min ? 'ok' : 'error');
    }
  }

  customElements.define(ETIQUETA, CalcLlenadoTuberia);
}
