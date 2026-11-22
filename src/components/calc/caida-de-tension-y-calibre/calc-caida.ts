/**
 * <calc-caida-tension> — interfaz de la calculadora C06 (marcado en ./Calculadora.astro).
 * Lee el formulario (coma o punto decimal), llama a calcularCaida() con los datos de tablas que el
 * componente dejó en data-tablas (compactados en el build desde src/data/tablas) y pinta las cifras
 * clave, los avisos, la tabla de calibres cercanos y los pasos «Cómo se calculó».
 * Sin APIs del navegador en el nivel superior.
 */
import {
  calcularCaida,
  cifras,
  deTabla,
  fmtCorriente,
  fmtLongitud,
  fmtPct,
  fmtTension,
  leerCampo,
  leerFP,
  nombreCampo,
  NOMBRE_MATERIAL,
  type Campo,
  type Columna,
  type DatosCaida,
  type EntradaCaida,
  type FalloCaida,
  type FilaCalibre,
  type Material,
  type Metodo,
  type ModoCarga,
  type ResultadoCaida,
  type Sistema,
  type Tubo,
  type UnidadLongitud,
} from '../../../lib/calc/caida-de-tension-y-calibre.ts';

const ETIQUETA = 'calc-caida-tension';
const TEXTOS: readonly Campo[] = ['V', 'I', 'P', 'fp', 'L', 'ambiente', 'portadores'];
const CAMPOS: readonly Campo[] = [...TEXTOS, 'calibre'];
const NO_NUMERO = 'Escribe solo el número; puedes usar coma o punto decimal.';
/** Valores al limpiar el formulario. */
const LIMPIO: Record<string, string> = { fp: '0,85', ambiente: '30', portadores: '3' };

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function listaY(items: string[]): string {
  return items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}

function cifra(titulo: string, valor: string, detalle: string, principal = false): string {
  return (
    `<dl class="c06-cifra${principal ? ' principal' : ''}"><dt>${titulo}</dt><dd>` +
    `<span class="valor">${valor}</span>${detalle ? `<span class="detalle">${detalle}</span>` : ''}</dd></dl>`
  );
}

function estadoFila(f: FilaCalibre): string {
  if (f.cumpleAmp && f.cumpleCaida) return 'Sí';
  if (!f.cumpleAmp && !f.cumpleCaida) return 'No: ampacidad y caída';
  return f.cumpleAmp ? 'No: caída' : 'No: ampacidad';
}

/** Tabla con el calibre resultado y sus vecinos (o los últimos si ninguno cumple). */
function tablaCalibres(r: ResultadoCaida): string {
  const marca = r.recomendado ?? r.comprobado;
  let i = marca ? r.filas.indexOf(marca) : r.filas.length - 1;
  if (i < 0) i = r.filas.length - 1;
  const desde = Math.max(0, i - 2);
  const filas = r.filas.slice(desde, Math.min(r.filas.length, desde + 5));
  if (r.porAmpacidad && !filas.includes(r.porAmpacidad)) filas.unshift(r.porAmpacidad);
  if (r.comprobado && !filas.includes(r.comprobado)) filas.push(r.comprobado);
  filas.sort((a, b) => r.filas.indexOf(a) - r.filas.indexOf(b));
  const cuerpo = filas
    .map((f) => {
      const clase = f === r.recomendado ? ' class="minimo"' : '';
      const nota = f === r.recomendado ? ' <span class="et">mínimo</span>' : f === r.comprobado ? ' <span class="et">comprobado</span>' : '';
      return (
        `<tr${clase}><th scope="row">${esc(f.nombre)}${nota}</th>` +
        `<td>${cifras(f.ampUtil, 4)}</td><td>${cifras(f.Z, 4)}</td><td>${fmtTension(f.dV).replace(' V', '')}</td>` +
        `<td>${fmtPct(f.pct, r.limite).replace(' %', '')}</td><td class="txt">${estadoFila(f)}</td></tr>`
      );
    })
    .join('');
  return (
    `<table><caption>Calibres cercanos (${NOMBRE_MATERIAL[r.material]})</caption><thead><tr>` +
    '<th scope="col">Calibre</th><th scope="col">Ampacidad útil (A)</th><th scope="col">Z (Ω/km)</th>' +
    '<th scope="col">ΔV (V)</th><th scope="col">ΔV (%)</th><th scope="col">Cumple</th>' +
    `</tr></thead><tbody>${cuerpo}</tbody></table>`
  );
}

export function definirCalculadoraCaida(): void {
  if (typeof customElements === 'undefined' || customElements.get(ETIQUETA)) return;

  class CalcCaidaTension extends HTMLElement {
    #form: HTMLFormElement | null = null;
    #resumen: HTMLOutputElement | null = null;
    #datos: DatosCaida | null = null;
    #temporizador = 0;

    connectedCallback(): void {
      if (this.dataset['listo'] === '1') return;
      const form = this.querySelector('form');
      const resumen = this.querySelector('output');
      if (!form || !resumen) return;
      try {
        this.#datos = JSON.parse(this.dataset['tablas'] ?? 'null') as DatosCaida | null;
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
        const t = ev.target;
        if (t instanceof HTMLInputElement && t.type === 'text') {
          window.clearTimeout(this.#temporizador);
          this.#temporizador = window.setTimeout(() => this.#calcular(false), 300);
        }
      });
      form.addEventListener('change', (ev) => {
        const t = ev.target;
        if (t instanceof HTMLSelectElement || (t instanceof HTMLInputElement && (t.type === 'radio' || t.type === 'checkbox'))) {
          this.#visibilidad();
          window.clearTimeout(this.#temporizador);
          this.#calcular(false);
        }
      });
      this.querySelector('[data-accion="limpiar"]')?.addEventListener('click', () => this.#rellenar(LIMPIO, false));
      this.querySelector('[data-accion="ejemplo"]')?.addEventListener('click', () => {
        let ej: Record<string, string> = {};
        try {
          ej = JSON.parse(this.dataset['ejemplo'] ?? '{}') as Record<string, string>;
        } catch {
          /* sin ejemplo */
        }
        this.#rellenar(ej, true);
      });
      this.#visibilidad();
      this.#calcular(false);
    }

    #input(c: Campo): HTMLInputElement | HTMLSelectElement | null {
      return this.#form?.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${c}"]`) ?? null;
    }

    #radio(nombre: string): string {
      return this.#form?.querySelector<HTMLInputElement>(`input[name="${nombre}"]:checked`)?.value ?? '';
    }

    #marcar(nombre: string, valor: string): void {
      const r = this.#form?.querySelector<HTMLInputElement>(`input[name="${nombre}"][value="${valor}"]`);
      if (r) r.checked = true;
    }

    /** Escribe los campos de texto; con `opciones`, también radios, unidad, casilla y calibre (ejemplo). */
    #rellenar(valores: Record<string, string>, opciones: boolean): void {
      for (const c of TEXTOS) {
        const i = this.#input(c);
        if (i) i.value = valores[c] ?? LIMPIO[c] ?? '';
      }
      if (opciones) {
        for (const r of ['sistema', 'modo', 'material', 'tubo', 'limite', 'columna', 'metodo']) {
          const v = valores[r];
          if (v) this.#marcar(r, v);
        }
        const u = this.#form?.querySelector<HTMLSelectElement>('select[name="unidad"]');
        if (u) u.value = valores['unidad'] ?? 'm';
        const cont = this.#form?.querySelector<HTMLInputElement>('input[name="continua"]');
        if (cont) cont.checked = valores['continua'] === '1';
        const cal = this.#input('calibre');
        if (cal) cal.value = valores['calibre'] ?? '';
      }
      this.#visibilidad();
      window.clearTimeout(this.#temporizador);
      this.#calcular(false);
      this.#input('V')?.focus();
    }

    #visibilidad(): void {
      const sistema = this.#radio('sistema');
      const modo = this.#radio('modo');
      this.querySelectorAll<HTMLElement>('[data-solo]').forEach((el) => (el.hidden = !(el.dataset['solo'] ?? '').split(' ').includes(sistema)));
      this.querySelectorAll<HTMLElement>('[data-modo]').forEach((el) => (el.hidden = el.dataset['modo'] !== modo));
    }

    #calcular(forzar: boolean): void {
      const datos = this.#datos;
      if (!datos) return;
      const sistema = (this.#radio('sistema') || 'tri') as Sistema;
      const modo = (this.#radio('modo') || 'potencia') as ModoCarga;
      const metodo = (this.#radio('metodo') || 'tabla9') as Metodo;
      const usados = TEXTOS.filter((c) => !(modo === 'potencia' && c === 'I') && !(modo === 'corriente' && c === 'P'));
      const nums: Partial<Record<Campo, number>> = {};
      const noNumero: Campo[] = [];
      for (const c of usados) {
        const txt = this.#input(c)?.value ?? '';
        const v = c === 'fp' ? leerFP(txt) : leerCampo(txt);
        if (v === null) noNumero.push(c);
        else if (v !== undefined) nums[c] = v;
      }
      const entrada: EntradaCaida = {
        sistema,
        modo,
        metodo,
        V: nums.V,
        I: nums.I,
        P: nums.P,
        fp: nums.fp,
        L: nums.L,
        unidad: (this.#form?.querySelector<HTMLSelectElement>('select[name="unidad"]')?.value === 'ft' ? 'ft' : 'm') as UnidadLongitud,
        material: (this.#radio('material') || 'cu') as Material,
        tubo: (this.#radio('tubo') || 'pvc') as Tubo,
        limite: Number(this.#radio('limite') || '3'),
        columna: Number(this.#radio('columna') || '60') as Columna,
        ambiente: nums.ambiente,
        portadores: nums.portadores,
        continua: this.#form?.querySelector<HTMLInputElement>('input[name="continua"]')?.checked === true,
        calibre: this.#input('calibre')?.value || undefined,
      };
      const r = calcularCaida(entrada, datos);

      // Mensajes por campo
      const mensajes: Partial<Record<Campo, string>> = {};
      for (const c of noNumero) mensajes[c] = NO_NUMERO;
      if (!r.ok) {
        for (const [c, m] of Object.entries(r.errores) as Array<[Campo, string]>) if (!mensajes[c]) mensajes[c] = m;
        for (const c of r.faltan) if (forzar && !mensajes[c] && !noNumero.includes(c)) mensajes[c] = `Falta ${nombreCampo(c)}.`;
      }
      for (const c of CAMPOS) {
        const i = this.#input(c);
        const p = this.querySelector<HTMLElement>(`[data-error="${c}"]`);
        const m = usados.includes(c) || c === 'calibre' ? mensajes[c] : undefined;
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

    #fallo(r: FalloCaida | null, noNumero: Campo[], forzar: boolean): void {
      const res = this.querySelector<HTMLElement>('[data-res]');
      if (res) res.hidden = true;
      const malos = noNumero.length + (r ? Object.keys(r.errores).length : 0);
      if (malos > 0) {
        this.#decir('Revisa los campos marcados: hay un valor que no se puede usar.', 'error');
      } else if (r && r.faltan.length) {
        const lista = listaY(r.faltan.map(nombreCampo));
        this.#decir(`${forzar ? 'Faltan datos' : 'Para calcular, escribe'}: ${lista}.`, forzar ? 'error' : 'incompleto');
      }
      if (forzar) {
        const primero = CAMPOS.find((c) => this.#input(c)?.getAttribute('aria-invalid') === 'true');
        if (primero) this.#input(primero)?.focus();
      }
    }

    #pintar(r: ResultadoCaida): void {
      const res = this.querySelector<HTMLElement>('[data-res]');
      if (!res) return;
      res.hidden = false;
      const { recomendado: rec, porAmpacidad: amp, comprobado: comp } = r;
      const lim = `${cifras(r.limite, 3)} %`;

      // Cifras clave
      const cif: string[] = [];
      if (rec) {
        cif.push(
          cifra(
            'Calibre mínimo',
            esc(rec.nombre),
            `${rec.mm2 !== null ? `${deTabla(rec.mm2)} mm² · ` : ''}${NOMBRE_MATERIAL[r.material]}, cumple ampacidad y caída`,
            true,
          ),
        );
        cif.push(
          cifra(
            'Caída de tensión',
            `${fmtPct(rec.pct, r.limite)}`,
            `${fmtTension(rec.dV)}; llegan ${fmtTension(rec.Vcarga)} a la carga`,
          ),
        );
      } else {
        cif.push(cifra('Calibre mínimo', 'Ninguno', 'Ningún calibre de la tabla cumple las dos condiciones.', true));
      }
      cif.push(
        cifra(
          'Por ampacidad',
          amp ? esc(amp.nombre) : '—',
          amp ? `${cifras(amp.ampUtil, 4)} A ≥ ${fmtCorriente(r.Iamp)}; caída ${fmtPct(amp.pct, r.limite)}` : 'Ninguno alcanza la corriente.',
        ),
      );
      cif.push(
        cifra(
          'Corriente',
          fmtCorriente(r.I),
          r.Iamp !== r.I ? `ampacidad con 125 %: ${fmtCorriente(r.Iamp)}` : `${r.sistema === 'tri' ? 'por fase, ' : ''}la que lleva cada conductor`,
        ),
      );
      if (rec) {
        cif.push(cifra(`Longitud máxima con ${esc(rec.nombre)}`, fmtLongitud(rec.Lmax, r.unidad), `en un sentido, para no pasar del ${lim}`));
      }
      if (comp && comp !== rec) {
        cif.push(
          cifra(
            `Comprobado: ${esc(comp.nombre)}`,
            fmtPct(comp.pct, r.limite),
            `${fmtTension(comp.dV)}; ampacidad útil ${cifras(comp.ampUtil, 4)} A · ${estadoFila(comp) === 'Sí' ? 'cumple' : estadoFila(comp).toLowerCase()}`,
          ),
        );
      }
      const cajaCifras = this.querySelector<HTMLElement>('[data-cifras]');
      if (cajaCifras) cajaCifras.innerHTML = cif.join('');

      // Avisos
      const av = this.querySelector<HTMLElement>('[data-avisos]');
      if (av) {
        av.innerHTML = r.avisos.map((a) => `<li>${esc(a)}</li>`).join('');
        av.hidden = r.avisos.length === 0;
      }

      // Tabla de calibres
      const tabla = this.querySelector<HTMLElement>('[data-tabla]');
      if (tabla) tabla.innerHTML = r.filas.length ? tablaCalibres(r) : '';

      // Pasos
      const ol = this.querySelector<HTMLElement>('[data-pasos]');
      if (ol) {
        ol.innerHTML = r.pasos
          .map((p) => `<li><span class="tit">${esc(p.titulo)}</span><span class="f">${p.html}</span>${p.nota ? `<span class="n">${p.nota}</span>` : ''}</li>`)
          .join('');
      }

      // Resumen (aria-live)
      let texto: string;
      if (rec) {
        texto = `Calibre mínimo: ${rec.nombre} de ${NOMBRE_MATERIAL[r.material]}. Caída de ${fmtTension(rec.dV)} (${fmtPct(rec.pct, r.limite)}); llegan ${fmtTension(rec.Vcarga)} a la carga.`;
        if (amp && amp !== rec) texto += ` Por ampacidad bastaba ${amp.nombre}, pero deja ${fmtPct(amp.pct, r.limite)}: manda la caída.`;
      } else {
        texto = r.avisos[0] ?? 'Ningún calibre de la tabla cumple.';
      }
      if (comp && comp !== rec) texto += ` Con ${comp.nombre}: ${fmtPct(comp.pct, r.limite)}.`;
      this.#decir(texto, rec ? 'ok' : 'error');
    }
  }

  customElements.define(ETIQUETA, CalcCaidaTension);
}
