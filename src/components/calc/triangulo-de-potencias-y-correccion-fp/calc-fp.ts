/**
 * <calc-triangulo-fp> — interfaz de la calculadora C03 (marcado en ./Calculadora.astro).
 * Lee el formulario (coma o punto decimal), llama a calcularFP() y pinta cifras clave, tabla
 * antes/después, avisos, el triángulo de potencias (mismo generador que <TrianguloPotencias>)
 * y los pasos «Cómo se calculó». Sin APIs del navegador en el nivel superior.
 */
import {
  calcularFP,
  cifras,
  fijo,
  fmtAngulo,
  fmtCorriente,
  fmtFP,
  fmtPorcentaje,
  leerCampo,
  leerFP,
  nombreCampo,
  type Campo,
  type Conexion,
  type EntradaFP,
  type EstadoPotencia,
  type FalloFP,
  type Modo,
  type ResultadoFP,
  type Sistema,
} from '../../../lib/calc/triangulo-de-potencias-y-correccion-fp.ts';
import { svgTrianguloPotencias, type UnidadPotencia } from '../../../lib/graficos/triangulo-potencias.ts';

const ETIQUETA = 'calc-triangulo-fp';
const CAMPOS: readonly Campo[] = ['P', 'V', 'I', 'fp1', 'fp2', 'f', 'bancoQ', 'bancoV'];
const NO_NUMERO = 'Escribe solo el número; puedes usar coma o punto decimal.';

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function listaY(items: string[]): string {
  return items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}

function cifra(titulo: string, valor: string, detalle: string, principal = false): string {
  return (
    `<dl class="c03-cifra${principal ? ' principal' : ''}"><dt>${titulo}</dt><dd>` +
    `<span class="valor">${valor}</span>${detalle ? `<span class="detalle">${detalle}</span>` : ''}</dd></dl>`
  );
}

/** Unidad del gráfico según el tamaño de P (kW): W, kW o MW. */
function escalaGrafico(P: number): { unidad: UnidadPotencia; k: number } {
  if (P < 1) return { unidad: 'W', k: 1000 };
  if (P >= 10000) return { unidad: 'MW', k: 0.001 };
  return { unidad: 'kW', k: 1 };
}

function filasTabla(columnas: Array<{ titulo: string; e: EstadoPotencia }>, conCorriente: boolean): string {
  const fila = (nombre: string, f: (e: EstadoPotencia) => string): string =>
    `<tr><th scope="row">${nombre}</th>${columnas.map((c) => `<td>${f(c.e)}</td>`).join('')}</tr>`;
  const caracter = (e: EstadoPotencia): string => (e.caracter === 'capacitivo' ? ' (cap.)' : '');
  return (
    '<table><caption>Antes y después</caption><thead><tr><th scope="col">Magnitud</th>' +
    columnas.map((c) => `<th scope="col">${c.titulo}</th>`).join('') +
    '</tr></thead><tbody>' +
    fila('<i>P</i> (kW)', (e) => cifras(e.P, 4, false)) +
    fila('<i>Q</i> (kVAR)', (e) => cifras(e.Q, 4, false)) +
    fila('<i>S</i> (kVA)', (e) => cifras(e.S, 4, false)) +
    fila('FP', (e) => fmtFP(e.fp) + caracter(e)) +
    fila('<i>φ</i>', (e) => fmtAngulo(e.phi)) +
    (conCorriente ? fila('<i>I</i> (A)', (e) => (e.I !== undefined ? fijo(e.I, 1) : '—')) : '') +
    '</tbody></table>'
  );
}

export function definirCalculadoraFP(): void {
  if (typeof customElements === 'undefined' || customElements.get(ETIQUETA)) return;

  class CalcTrianguloFP extends HTMLElement {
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
        const t = ev.target;
        if (t instanceof HTMLInputElement && t.type === 'text') {
          window.clearTimeout(this.#temporizador);
          this.#temporizador = window.setTimeout(() => this.#calcular(false), 300);
        }
      });
      form.addEventListener('change', (ev) => {
        const t = ev.target;
        if (t instanceof HTMLInputElement && t.type === 'radio') {
          this.#visibilidad();
          window.clearTimeout(this.#temporizador);
          this.#calcular(false);
        }
      });
      this.querySelector('[data-accion="limpiar"]')?.addEventListener('click', () => this.#rellenar({ f: '60' }));
      this.querySelector('[data-accion="ejemplo"]')?.addEventListener('click', () => {
        let ej: Record<string, string> = {};
        try {
          ej = JSON.parse(this.dataset['ejemplo'] ?? '{}') as Record<string, string>;
        } catch {
          /* sin ejemplo */
        }
        this.#marcar('sistema', 'trifasico');
        this.#marcar('modo', 'potencia');
        this.#marcar('conexion', 'triangulo');
        this.#rellenar(ej);
      });
      this.#visibilidad();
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

    #rellenar(valores: Record<string, string>): void {
      for (const c of CAMPOS) {
        const i = this.#input(c);
        if (i) i.value = valores[c] ?? '';
      }
      this.#visibilidad();
      window.clearTimeout(this.#temporizador);
      this.#calcular(false);
      this.#input(this.#radio('modo') === 'medicion' ? 'V' : 'P')?.focus();
    }

    #visibilidad(): void {
      const sistema = this.#radio('sistema');
      const modo = this.#radio('modo');
      this.querySelectorAll<HTMLElement>('[data-solo]').forEach((el) => (el.hidden = el.dataset['solo'] !== sistema));
      this.querySelectorAll<HTMLElement>('[data-modo]').forEach((el) => (el.hidden = el.dataset['modo'] !== modo));
    }

    #calcular(forzar: boolean): void {
      const sistema = (this.#radio('sistema') || 'trifasico') as Sistema;
      const modo = (this.#radio('modo') || 'potencia') as Modo;
      const conexion = (this.#radio('conexion') || 'triangulo') as Conexion;
      const usados = CAMPOS.filter((c) => !(modo === 'potencia' && c === 'I') && !(modo === 'medicion' && c === 'P'));
      const nums: Partial<Record<Campo, number>> = {};
      const noNumero: Campo[] = [];
      for (const c of usados) {
        const txt = this.#input(c)?.value ?? '';
        const v = c === 'fp1' || c === 'fp2' ? leerFP(txt) : leerCampo(txt);
        if (v === null) noNumero.push(c);
        else if (v !== undefined) nums[c] = v;
      }
      const entrada: EntradaFP = { sistema, modo, ...nums };
      if (sistema === 'trifasico') entrada.conexion = conexion;
      const r = calcularFP(entrada);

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
        const m = usados.includes(c) ? mensajes[c] : undefined;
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

    #fallo(r: FalloFP | null, noNumero: Campo[], forzar: boolean): void {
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

    #pintar(r: ResultadoFP): void {
      const res = this.querySelector<HTMLElement>('[data-res]');
      if (!res) return;
      res.hidden = false;
      const { antes, correccion: c, banco } = r;
      const tri = r.sistema === 'trifasico';
      const hayV = r.V !== undefined;

      // Cifras clave
      const cif: string[] = [];
      if (c) {
        cif.push(
          cifra(
            'Banco de capacitores <i>Q</i><sub>c</sub>',
            `${cifras(c.Qc, 3)} kVAR`,
            tri && c.QcFase !== undefined ? `${cifras(c.QcFase, 3)} kVAR por fase` : 'un capacitor',
            true,
          ),
        );
        if (c.capacitor) {
          const k = c.capacitor;
          const tipo = k.conexion === 'monofasico' ? 'Capacitancia' : `Capacitancia por fase (${k.conexion === 'triangulo' ? 'Δ' : 'Y'})`;
          cif.push(
            cifra(
              tipo,
              `${cifras(k.C, 4, false)} µF`,
              `cada capacitor a ${cifras(k.Vc)} V; el banco toma ${fmtCorriente(k.Ilinea)} de línea`,
            ),
          );
        }
        if (antes.I !== undefined && c.despues.I !== undefined) {
          cif.push(
            cifra(
              'Corriente de línea',
              `${fmtCorriente(antes.I)} → ${fmtCorriente(c.despues.I)}`,
              `baja ${fmtPorcentaje(c.reduccionI)}; pérdidas I²R de la línea: −${fmtPorcentaje(c.reduccionPerdidas)}`,
            ),
          );
        }
        cif.push(
          cifra(
            'Potencia aparente',
            `${cifras(antes.S, 3)} → ${cifras(c.despues.S, 3)} kVA`,
            `${cifras(c.kvaLiberados, 3)} kVA de capacidad liberada`,
          ),
        );
      } else {
        cif.push(cifra('Potencia aparente <i>S</i>', `${cifras(antes.S, 3)} kVA`, `<i>P</i> = ${cifras(antes.P, 3)} kW`, true));
        cif.push(cifra('Potencia reactiva <i>Q</i>', `${cifras(antes.Q, 3)} kVAR`, `<i>φ</i> = ${fmtAngulo(antes.phi)}`));
        if (antes.I !== undefined) cif.push(cifra('Corriente de línea', fmtCorriente(antes.I), `FP ${fmtFP(antes.fp)}`));
      }
      const cajaCifras = this.querySelector<HTMLElement>('[data-cifras]');
      if (cajaCifras) cajaCifras.innerHTML = cif.join('');

      // Avisos
      const av = this.querySelector<HTMLElement>('[data-avisos]');
      if (av) {
        av.innerHTML = r.avisos.map((a) => `<li>${esc(a)}</li>`).join('');
        av.hidden = r.avisos.length === 0;
      }

      // Tabla antes / después
      const cols: Array<{ titulo: string; e: EstadoPotencia }> = [{ titulo: 'Actual', e: antes }];
      if (c) cols.push({ titulo: 'Corregido', e: c.despues });
      if (banco) cols.push({ titulo: `Banco ${cifras(banco.Qn, 3)} kVAR`, e: banco.despues });
      const tabla = this.querySelector<HTMLElement>('[data-tabla]');
      if (tabla) tabla.innerHTML = filasTabla(cols, hayV);

      // Triángulo
      const fig = this.querySelector<HTMLElement>('[data-fig]');
      if (fig) {
        const { unidad, k } = escalaGrafico(antes.P);
        try {
          fig.innerHTML = svgTrianguloPotencias(
            c && antes.Q > 0 ? { P: antes.P * k, Q: antes.Q * k, unidad, corregido: c.despues.Q * k } : { P: antes.P * k, Q: antes.Q * k, unidad },
            'c03-triangulo',
          );
        } catch {
          fig.textContent = 'No se pudo dibujar el triángulo con estos datos.';
        }
      }

      // Pasos
      const ol = this.querySelector<HTMLElement>('[data-pasos]');
      if (ol) {
        ol.innerHTML = r.pasos
          .map((p) => `<li><span class="tit">${esc(p.titulo)}</span><span class="f">${p.html}</span>${p.nota ? `<span class="n">${p.nota}</span>` : ''}</li>`)
          .join('');
      }

      // Resumen (aria-live)
      let texto: string;
      if (c) {
        texto = `Banco de ${cifras(c.Qc, 3)} kVAR: el FP pasa de ${fmtFP(antes.fp)} a ${fmtFP(c.despues.fp)}`;
        texto += antes.I !== undefined && c.despues.I !== undefined
          ? ` y la corriente baja de ${fmtCorriente(antes.I)} a ${fmtCorriente(c.despues.I)}.`
          : '.';
        if (c.capacitor) texto += ` ${c.capacitor.conexion === 'monofasico' ? 'Capacitor' : 'Capacitancia por fase'}: ${cifras(c.capacitor.C, 4, false)} µF.`;
      } else {
        texto = `Triángulo actual: S = ${cifras(antes.S, 3)} kVA y Q = ${cifras(antes.Q, 3)} kVAR con FP ${fmtFP(antes.fp)}.`;
      }
      if (banco) texto += ` Con el banco de ${cifras(banco.Qn, 3)} kVAR el FP queda en ${fmtFP(banco.despues.fp)}${banco.despues.caracter === 'capacitivo' ? ' capacitivo' : ''}.`;
      this.#decir(texto, 'ok');
    }
  }

  customElements.define(ETIQUETA, CalcTrianguloFP);
}
