/**
 * <calc-respaldo> — interfaz de la calculadora C11 (marcado en ./Calculadora.astro).
 * Lee la lista de cargas y los datos del banco (coma o punto decimal), llama a calcularC11() y pinta
 * las cifras clave, los avisos y los pasos «Cómo se calculó». Los datos de la Tabla 430.7(B) llegan
 * compactos en data-datos. Sin APIs del navegador en el nivel superior.
 */
import {
  calcularC11,
  cifras,
  fmtA,
  fmtAh,
  fmtKVA,
  fmtPct,
  fmtVA,
  fmtW,
  fmtWh,
  fijo,
  leerCampo,
  nombreCampo,
  resumenC11,
  type CampoGlobal,
  type CargaEntrada,
  type ClaveCampo,
  type DatosC11,
  type EntradaC11,
  type FalloC11,
  type ResultadoC11,
} from '../../../lib/calc/respaldo-baterias-y-planta.ts';
import { CAMPOS_NUM_FILA, INSIGNIA, filaCargaHtml, type ValoresFila } from './filas.ts';

const ETIQUETA = 'calc-respaldo';
const GLOBALES: readonly CampoGlobal[] = ['autonomia', 'tension', 'dod', 'eta', 'bateriaV', 'bateriaAh', 'sobrecarga', 'xd', 'caida'];
const NO_NUMERO = 'Escribe solo el número; puedes usar coma o punto decimal.';
const NBSP = ' ';

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** «Falta» o «Faltan», según lo que falte («los HP del motor» va en plural). */
function falta(items: string[]): string {
  return items.length > 1 || /^(los|las) /.test(items[0] ?? '') ? 'Faltan' : 'Falta';
}

function listaY(items: string[]): string {
  return items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}

function cifra(titulo: string, valor: string, detalle: string, opciones: { principal?: boolean; tabla?: boolean } = {}): string {
  return (
    `<dl class="c11-cifra${opciones.principal ? ' principal' : ''}"><dt>${titulo}${opciones.tabla ? ` ${INSIGNIA}` : ''}</dt><dd>` +
    `<span class="valor">${valor}</span><span class="detalle">${detalle}</span></dd></dl>`
  );
}

interface Ejemplo extends Partial<Record<CampoGlobal, string>> {
  cargas?: ValoresFila[];
}

export function definirCalculadoraC11(): void {
  if (typeof customElements === 'undefined' || customElements.get(ETIQUETA)) return;

  class CalcRespaldo extends HTMLElement {
    #form: HTMLFormElement | null = null;
    #lista: HTMLElement | null = null;
    #resumen: HTMLOutputElement | null = null;
    #datos: DatosC11 = { seccion: 'Tabla 430.7(B)', verificado: false, letras: [] };
    #temporizador = 0;
    #siguiente = 0;

    connectedCallback(): void {
      if (this.dataset['listo'] === '1') return;
      const form = this.querySelector('form');
      const lista = this.querySelector<HTMLElement>('[data-lista]');
      const resumen = this.querySelector('output');
      if (!form || !lista || !resumen) return;
      try {
        this.#datos = JSON.parse(this.dataset['datos'] ?? '') as DatosC11;
      } catch {
        resumen.textContent = 'No se pudieron leer los datos de la tabla.';
        return;
      }
      this.dataset['listo'] = '1';
      this.#form = form;
      this.#lista = lista;
      this.#resumen = resumen;
      this.#siguiente = lista.querySelectorAll('[data-fila]').length;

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
        if (!(t instanceof HTMLInputElement && t.type === 'checkbox') && !(t instanceof HTMLSelectElement)) return;
        const fila = t.closest<HTMLElement>('[data-fila]');
        if (fila) this.#ajustarFila(fila);
        window.clearTimeout(this.#temporizador);
        this.#calcular(false);
      });
      form.addEventListener('click', (ev) => {
        const b = ev.target instanceof Element ? ev.target.closest<HTMLButtonElement>('button[data-accion]') : null;
        if (!b) return;
        const accion = b.dataset['accion'];
        if (accion === 'quitar') this.#quitar(b.closest<HTMLElement>('[data-fila]'));
        else if (accion === 'agregar') this.#agregar({}, true);
        else if (accion === 'limpiar') this.#rellenar({ cargas: [{}] });
        else if (accion === 'ejemplo') {
          let ej: Ejemplo = {};
          try {
            ej = JSON.parse(this.dataset['ejemplo'] ?? '{}') as Ejemplo;
          } catch {
            /* sin ejemplo */
          }
          this.#rellenar(ej);
        }
      });
      this.#calcular(false);
    }

    /* ---------------------------------------------------------------- filas */

    #filas(): HTMLElement[] {
      return Array.from(this.#lista?.querySelectorAll<HTMLElement>('[data-fila]') ?? []);
    }

    #agregar(v: ValoresFila, enfocar: boolean): void {
      const lista = this.#lista;
      if (!lista) return;
      const pos = this.#filas().length + 1;
      lista.insertAdjacentHTML('beforeend', filaCargaHtml(this.#siguiente++, pos, v, this.#datos.letras, !this.#datos.verificado));
      if (enfocar) {
        this.#filas().at(-1)?.querySelector<HTMLInputElement>('[data-campo="nombre"]')?.focus();
        this.#calcular(false);
      }
    }

    #quitar(fila: HTMLElement | null): void {
      if (!fila) return;
      const filas = this.#filas();
      const i = filas.indexOf(fila);
      if (filas.length <= 1) {
        this.#rellenar({ cargas: [{}] });
        return;
      }
      fila.remove();
      this.#renumerar();
      const resto = this.#filas();
      const destino = resto[Math.min(i, resto.length - 1)];
      (destino?.querySelector<HTMLElement>('[data-accion="quitar"]') ?? this.querySelector<HTMLElement>('[data-accion="agregar"]'))?.focus();
      window.clearTimeout(this.#temporizador);
      this.#calcular(false);
    }

    #renumerar(): void {
      this.#filas().forEach((f, i) => {
        const p = f.querySelector('[data-pos]');
        if (p) p.textContent = String(i + 1);
        f.querySelector('[data-accion="quitar"]')?.setAttribute('aria-label', `Quitar la carga ${i + 1}`);
      });
    }

    #ajustarFila(fila: HTMLElement): void {
      const motor = fila.querySelector<HTMLInputElement>('[data-campo="motor"]')?.checked === true;
      const bloque = fila.querySelector<HTMLElement>('[data-motor]');
      if (bloque) bloque.hidden = !motor;
      const letra = fila.querySelector<HTMLSelectElement>('[data-campo="letra"]')?.value ?? '';
      const mult = fila.querySelector<HTMLElement>('[data-mult]');
      if (mult) mult.hidden = letra !== '';
    }

    #rellenar(v: Ejemplo): void {
      for (const c of GLOBALES) {
        const i = this.#global(c);
        if (i) i.value = v[c] ?? '';
      }
      if (this.#lista) this.#lista.innerHTML = '';
      this.#siguiente = 0;
      const cargas = v.cargas?.length ? v.cargas : [{}];
      for (const c of cargas) this.#agregar(c, false);
      window.clearTimeout(this.#temporizador);
      this.#calcular(false);
      this.#filas()[0]?.querySelector<HTMLInputElement>('[data-campo="nombre"]')?.focus();
    }

    /* ---------------------------------------------------------------- lectura */

    #global(c: CampoGlobal): HTMLInputElement | null {
      return this.#form?.querySelector<HTMLInputElement>(`input[name="${c}"]`) ?? null;
    }

    /** Elemento de entrada y párrafo de error de una clave. */
    #destino(clave: ClaveCampo): { entrada: HTMLElement | null; error: HTMLElement | null } {
      const m = /^carga\.(\d+)\.(\w+)$/.exec(clave);
      if (m) {
        const fila = this.#filas()[Number(m[1])];
        return {
          entrada: fila?.querySelector<HTMLElement>(`[data-campo="${m[2]}"]`) ?? null,
          error: fila?.querySelector<HTMLElement>(`[data-error="${m[2]}"]`) ?? null,
        };
      }
      return { entrada: this.#global(clave as CampoGlobal), error: this.querySelector<HTMLElement>(`[data-error-g="${clave}"]`) };
    }

    #calcular(forzar: boolean): void {
      const noNumero: ClaveCampo[] = [];
      const entrada: EntradaC11 = { cargas: [] };
      for (const c of GLOBALES) {
        const v = leerCampo(this.#global(c)?.value ?? '');
        if (v === null) noNumero.push(c);
        else if (v !== undefined) entrada[c] = v;
      }
      this.#filas().forEach((f, i) => {
        const val = (campo: string): string => f.querySelector<HTMLInputElement | HTMLSelectElement>(`[data-campo="${campo}"]`)?.value ?? '';
        const carga: CargaEntrada = {
          nombre: val('nombre'),
          motor: f.querySelector<HTMLInputElement>('[data-campo="motor"]')?.checked === true,
          letra: val('letra'),
        };
        for (const c of CAMPOS_NUM_FILA) {
          if ((c === 'hp' || c === 'multiplicador') && !carga.motor) continue;
          if (c === 'multiplicador' && carga.letra) continue;
          const v = leerCampo(val(c));
          if (v === null) noNumero.push(`carga.${i}.${c}`);
          else if (v !== undefined) carga[c] = v;
        }
        if (!carga.motor) carga.letra = undefined;
        entrada.cargas.push(carga);
      });
      const r = calcularC11(entrada, this.#datos);

      const mensajes = new Map<ClaveCampo, string>();
      for (const c of noNumero) mensajes.set(c, NO_NUMERO);
      if (!r.ok) {
        for (const [c, m] of Object.entries(r.errores) as Array<[ClaveCampo, string]>) if (!mensajes.has(c)) mensajes.set(c, m);
        if (forzar) for (const c of r.faltan) if (c !== 'cargas' && !mensajes.has(c)) mensajes.set(c, `${falta([nombreCampo(c)])} ${nombreCampo(c)}.`);
      }
      // Limpiar y marcar
      this.querySelectorAll<HTMLElement>('[data-error], [data-error-g]').forEach((p) => (p.textContent = ''));
      this.querySelectorAll<HTMLElement>('[aria-invalid]').forEach((i) => i.removeAttribute('aria-invalid'));
      let primero: HTMLElement | null = null;
      for (const [clave, m] of mensajes) {
        const { entrada: el, error } = this.#destino(clave);
        if (error) error.textContent = m;
        if (el) {
          el.setAttribute('aria-invalid', 'true');
          primero ??= el;
        }
      }

      if (noNumero.length || !r.ok) {
        this.#fallo(r.ok ? null : r, noNumero.length, forzar);
        if (forzar) primero?.focus();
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

    #fallo(r: FalloC11 | null, noNumero: number, forzar: boolean): void {
      const res = this.querySelector<HTMLElement>('[data-res]');
      if (res) res.hidden = true;
      const malos = noNumero + (r ? Object.keys(r.errores).length : 0);
      if (malos > 0) this.#decir('Revisa los campos marcados: hay un valor que no se puede usar.', 'error');
      else if (r && r.faltan.length) {
        const nombres = r.faltan.map(nombreCampo);
        this.#decir(`${forzar ? falta(nombres) : 'Para calcular, escribe'} ${listaY(nombres)}.`, forzar ? 'error' : 'incompleto');
      }
    }

    #pintar(r: ResultadoC11): void {
      const res = this.querySelector<HTMLElement>('[data-res]');
      if (!res) return;
      res.hidden = false;
      const rev = !this.#datos.verificado;
      const tabla = rev && r.usaTabla;
      const m = r.motorMayor;

      const cif = [
        cifra('Energía del corte', fmtWh(r.energia), `${fijo(r.energia / 1000, 2)}${NBSP}kWh en ${cifras(r.autonomia)}${NBSP}h`),
        cifra(
          'Banco de baterías',
          `${fmtAh(r.capacidad)}`,
          r.baterias
            ? `a ${cifras(r.tension)}${NBSP}V: ${r.baterias.total} baterías de ${cifras(r.baterias.v)}${NBSP}V (${r.baterias.serie} en serie × ${r.baterias.paralelo} en paralelo = ${cifras(r.baterias.ah)}${NBSP}Ah)`
            : `a ${cifras(r.tension)}${NBSP}V, con DoD ${fijo(r.dod * 100, 0)}${NBSP}% y η ${fijo(r.eta * 100, 0)}${NBSP}%`,
          { principal: true },
        ),
        cifra('Corriente de la batería', fmtA(r.corrienteBateria), 'con todas las cargas encendidas'),
        cifra('Potencia en marcha', fmtVA(r.sMarcha), `${fmtW(r.potencia)}; todas las cargas a la vez`),
      ];
      if (m)
        cif.push(
          cifra(
            'Arranque del motor mayor',
            fmtKVA(m.motor.sArranque),
            m.motor.metodo === 'letra'
              ? `${esc(m.nombre)}: letra ${m.motor.letra}, ${cifras(m.motor.kvaHp ?? 0)}${NBSP}kVA/HP · ${cifras(m.motor.hp, 3)}${NBSP}HP`
              : `${esc(m.nombre)}: ${cifras(m.motor.multiplicador ?? 0, 3)} veces su potencia en marcha (sin letra)`,
            { tabla },
          ),
        );
      cif.push(
        cifra(
          'Inversor',
          `≥${NBSP}${fmtVA(r.inversor.recomendado)}`,
          r.inversor.manda === 'arranque'
            ? `lo decide el arranque: ${fmtVA(r.sArranque)} con sobrecarga de ${cifras(r.inversor.sobrecarga, 3)} veces`
            : 'lo decide la marcha continua (1,25 · S)',
          { principal: true, tabla: tabla && r.inversor.manda === 'arranque' },
        ),
        cifra(
          'Planta (grupo electrógeno)',
          `≥${NBSP}${fmtKVA(r.planta.recomendada)}`,
          r.planta.manda === 'arranque'
            ? `lo decide el arranque, con caída de ${fmtPct(r.planta.caida)} y X'd = ${fijo(r.planta.xd, 2)}`
            : 'lo decide la marcha continua (1,25 · S); elige el tamaño comercial siguiente',
          { principal: true, tabla: tabla && r.planta.manda === 'arranque' },
        ),
      );
      if (r.planta.caidaEstimada !== undefined)
        cif.push(cifra('Caída al arrancar', fmtPct(r.planta.caidaEstimada), 'estimada, con la planta recomendada', { tabla }));
      const caja = this.querySelector<HTMLElement>('[data-cifras]');
      if (caja) caja.innerHTML = cif.join('');

      const notaRev = this.querySelector<HTMLElement>('[data-nota-rev]');
      if (notaRev) notaRev.hidden = !tabla;

      const av = this.querySelector<HTMLElement>('[data-avisos]');
      if (av) {
        av.innerHTML = r.avisos.map((t) => `<li>${esc(t)}</li>`).join('');
        av.hidden = r.avisos.length === 0;
      }

      const ol = this.querySelector<HTMLElement>('[data-pasos]');
      if (ol)
        ol.innerHTML = r.pasos
          .map(
            (p) =>
              `<li><span class="tit">${esc(p.titulo)}${p.tabla && rev ? ` ${INSIGNIA}` : ''}</span><span class="f">${p.html}</span>${p.nota ? `<span class="n">${p.nota}</span>` : ''}</li>`,
          )
          .join('');

      this.#decir(resumenC11(r), 'ok');
    }
  }

  customElements.define(ETIQUETA, CalcRespaldo);
}
