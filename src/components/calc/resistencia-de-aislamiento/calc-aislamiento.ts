/**
 * <calc-resistencia-aislamiento> — interfaz de la calculadora C10 (marcado en ./Calculadora.astro).
 * Lee los datos compactos de la tabla IEEE 43 (data-datos, preparados en el build), el formulario (coma o punto
 * decimal; unidad MΩ/GΩ por lectura) y llama a calcularC10(). Pinta cifras clave, avisos y «Cómo se calculó».
 * Sin APIs del navegador en el nivel superior.
 */
import {
  OBLIGATORIOS,
  T_REF,
  calcularC10,
  fmt3,
  fmtK,
  fmtMin,
  fmtR,
  fmtRango,
  fmtVs,
  leerResistencia,
  leerTemperatura,
  leerTension,
  nombreCampo,
  resumenC10,
  type Campo,
  type DatosC10,
  type EntradaC10,
  type ResultadoC10,
  type TipoDevanado,
  type Unidad,
} from '../../../lib/calc/resistencia-de-aislamiento.ts';

const ETIQUETA = 'calc-resistencia-aislamiento';
const CAMPOS: readonly Campo[] = ['tension', 'tipo', 'clase', 'prueba', 'temperatura', 'ir1', 'ir10'];
const TEXTOS = ['tension', 'prueba', 'temperatura', 'ir1', 'ir10'] as const;
type CampoTexto = (typeof TEXTOS)[number];
const NO_NUMERO: Readonly<Record<CampoTexto, string>> = {
  tension: 'Escribe la tensión en voltios (460) o en kV con su unidad (4,16 kV).',
  prueba: 'Escribe la tensión en voltios (500) o en kV con su unidad (2,5 kV).',
  temperatura: 'Escribe solo el número en °C; puedes usar coma o punto decimal.',
  ir1: 'Escribe solo el número (coma o punto) y elige MΩ o GΩ en la lista.',
  ir10: 'Escribe solo el número (coma o punto) y elige MΩ o GΩ en la lista.',
};
const FALTA = 'Falta este dato.';

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

type Sello = 'ok' | 'falla' | 'na';
const TEXTO_SELLO: Readonly<Record<Sello, string>> = { ok: 'Cumple', falla: 'No cumple', na: 'No se evalúa' };

function cifra(titulo: string, valor: string, detalle: string, sello?: Sello, principal = false): string {
  return (
    `<dl class="c10-cifra${principal ? ' principal' : ''}"><dt>${titulo}</dt><dd>` +
    `<span class="valor">${valor}</span>` +
    (sello ? `<span class="sello" data-sello="${sello}">${TEXTO_SELLO[sello]}</span>` : '') +
    (detalle ? `<span class="detalle">${detalle}</span>` : '') +
    '</dd></dl>'
  );
}

function cifras(r: ResultadoC10, d: DatosC10): string {
  const out: string[] = [];
  out.push(
    cifra(
      `IR corregida a ${T_REF} °C`,
      fmtR(r.r40, r.minimo),
      `mínimo ${fmtMin(r.minimo)} MΩ · IR<sub>1</sub> = ${fmt3(r.ir1)} MΩ a ${fmt3(r.temperatura)} °C × ${fmtK(r.kT)}`,
      r.cumpleIR ? 'ok' : 'falla',
      true,
    ),
  );
  const ip = r.ip;
  if (!ip) out.push(cifra('Índice de polarización', '—', 'escribe la lectura a 10 minutos'));
  else if (!ip.aplica)
    out.push(
      cifra(
        'Índice de polarización',
        fmtVs(ip.valor, ip.minimo),
        `con más de ${fmtMin(d.limiteIP ?? 0)} MΩ corregidos no se usa como criterio`,
        'na',
      ),
    );
  else
    out.push(
      cifra(
        'Índice de polarización',
        fmtVs(ip.valor, ip.minimo),
        `mínimo ${fmtMin(ip.minimo)} para la ${esc(ip.fila.condicion.replace(/^Clase térmica\s*/i, 'clase '))}`,
        ip.cumple ? 'ok' : 'falla',
      ),
    );
  const fp = r.filaPrueba;
  const aplicada =
    r.prueba === undefined
      ? 'no escribiste la tensión aplicada'
      : `aplicaste ${fmt3(r.prueba)} V${r.estadoPrueba === 'alta' ? ': más de lo recomendado' : r.estadoPrueba === 'baja' ? ': menos de lo recomendado' : ''}`;
  out.push(cifra('Tensión de prueba recomendada', `${fmtRango(fp)} V c.c.`, `para ${fmt3(r.tension)} V nominales · ${aplicada}`));
  return out.join('');
}

export function definirCalculadoraAislamiento(): void {
  if (typeof customElements === 'undefined' || customElements.get(ETIQUETA)) return;

  class CalcResistenciaAislamiento extends HTMLElement {
    #form: HTMLFormElement | null = null;
    #resumen: HTMLOutputElement | null = null;
    #datos: DatosC10 | null = null;
    #temporizador = 0;

    connectedCallback(): void {
      if (this.dataset['listo'] === '1') return;
      const form = this.querySelector('form');
      const resumen = this.querySelector('output');
      if (!form || !resumen) return;
      this.#form = form;
      this.#resumen = resumen;
      try {
        this.#datos = JSON.parse(this.dataset['datos'] ?? '') as DatosC10;
      } catch {
        this.#decir('No se pudo cargar la tabla de la calculadora. Recarga la página.', 'error');
        return;
      }
      this.dataset['listo'] = '1';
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
        if (ev.target instanceof HTMLInputElement) return;
        if (ev.target instanceof HTMLSelectElement && ev.target.name === 'tipo') this.#condicion();
        window.clearTimeout(this.#temporizador);
        this.#calcular(false);
      });
      this.querySelector('[data-accion="limpiar"]')?.addEventListener('click', () => {
        for (const c of TEXTOS) this.#poner(c, '');
        this.#poner('ir1u', 'MΩ');
        this.#poner('ir10u', 'MΩ');
        this.#calcular(false);
        this.#control('tension')?.focus();
      });
      this.querySelector('[data-accion="ejemplo"]')?.addEventListener('click', () => {
        let ej: Record<string, string> = {};
        try {
          ej = JSON.parse(this.dataset['ejemplo'] ?? '{}') as Record<string, string>;
        } catch {
          /* sin ejemplo */
        }
        for (const [n, v] of Object.entries(ej)) this.#poner(n, v);
        this.#condicion();
        this.#calcular(false);
        this.#control('tension')?.focus();
      });
      this.#condicion();
      this.#calcular(false);
    }

    #control(nombre: string): HTMLInputElement | HTMLSelectElement | null {
      return this.#form?.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${nombre}"]`) ?? null;
    }

    #valor(nombre: string): string {
      return this.#control(nombre)?.value ?? '';
    }

    #poner(nombre: string, valor: string): void {
      const c = this.#control(nombre);
      if (c) c.value = valor;
    }

    /** Muestra la condición completa de la fila de la tabla que corresponde al tipo de devanado elegido. */
    #condicion(): void {
      const p = this.querySelector<HTMLElement>('[data-condicion]');
      const fila = this.#datos?.minimos[this.#valor('tipo') as TipoDevanado];
      if (p && fila) p.textContent = `Fila de la tabla: «${fila.condicion}»`;
    }

    #leer(c: CampoTexto): number | undefined | null {
      const txt = this.#valor(c);
      if (c === 'tension' || c === 'prueba') return leerTension(txt);
      if (c === 'temperatura') return leerTemperatura(txt);
      return leerResistencia(txt, (this.#valor(`${c}u`) || 'MΩ') as Unidad);
    }

    #calcular(forzar: boolean): void {
      const d = this.#datos;
      if (!d) return;
      const nums: Partial<Record<CampoTexto, number>> = {};
      const noNumero: CampoTexto[] = [];
      for (const c of TEXTOS) {
        const v = this.#leer(c);
        if (v === null) noNumero.push(c);
        else if (v !== undefined) nums[c] = v;
      }
      const entrada: EntradaC10 = {
        tipo: (this.#valor('tipo') || 'aleatorio-bt') as TipoDevanado,
        clase: this.#valor('clase') || 'F',
        ...nums,
      };
      const r = calcularC10(entrada, d);

      const mensajes: Partial<Record<Campo, string>> = {};
      for (const c of noNumero) mensajes[c] = NO_NUMERO[c];
      if (!r.ok) {
        for (const [c, m] of Object.entries(r.errores) as Array<[Campo, string]>) if (!mensajes[c]) mensajes[c] = m;
        if (forzar) for (const c of r.faltan) if (!mensajes[c] && !noNumero.includes(c as CampoTexto)) mensajes[c] = FALTA;
      }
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
        const malos = CAMPOS.filter((c) => mensajes[c] && mensajes[c] !== FALTA);
        if (malos.length) {
          this.#decir(`Revisa ${malos.map(nombreCampo).join(', ')}: hay un valor que no se puede usar.`, 'error');
          if (forzar && malos[0]) this.#control(malos[0])?.focus();
        } else {
          const faltan = r.ok ? [] : r.faltan;
          const lista = (faltan.length ? faltan : OBLIGATORIOS).map(nombreCampo);
          const texto = lista.length > 1 ? `${lista.slice(0, -1).join(', ')} y ${lista[lista.length - 1]}` : (lista[0] ?? '');
          this.#decir(`Para calcular, escribe ${texto}.`, forzar ? 'error' : 'incompleto');
          if (forzar && faltan[0]) this.#control(faltan[0])?.focus();
        }
        return;
      }
      this.#pintar(r, d);
    }

    #decir(texto: string, estado: 'ok' | 'falla' | 'incompleto' | 'error'): void {
      const s = this.#resumen;
      if (!s) return;
      s.dataset['estado'] = estado;
      s.textContent = texto;
    }

    #pintar(r: ResultadoC10, d: DatosC10): void {
      const res = this.querySelector<HTMLElement>('[data-res]');
      if (!res) return;
      res.hidden = false;
      const caja = this.querySelector<HTMLElement>('[data-cifras]');
      if (caja) caja.innerHTML = cifras(r, d);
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
      this.#decir(resumenC10(r), r.veredicto === 'cumple' ? 'ok' : 'falla');
    }
  }

  customElements.define(ETIQUETA, CalcResistenciaAislamiento);
}
