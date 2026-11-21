/**
 * <calc-motor-protecciones> — interfaz de la calculadora C05 (marcado en ./Calculadora.astro).
 * Lee los datos compactos de las tablas (data-datos, preparados en el build), el formulario (coma o punto
 * decimal) y llama a calcularC05(). Pinta cifras clave, avisos y «Cómo se calculó».
 * Sin APIs del navegador en el nivel superior.
 */
import {
  NOMBRE_DISPOSITIVO,
  NOMBRE_TABLA_FLC,
  calcularC05,
  etiquetaHP,
  etiquetaTension,
  fmtCota,
  fmtExacto,
  fmtI,
  fmtKW,
  leerCampo,
  nombreCampo,
  resumenC05,
  type Campo,
  type DatosC05,
  type Dispositivo,
  type EntradaC05,
  type Fases,
  type Material,
  type ResultadoC05,
  type Terminales,
  type TipoMotor,
} from '../../../lib/calc/corriente-de-motor-y-protecciones.ts';

const ETIQUETA = 'calc-motor-protecciones';
const CAMPOS: readonly Campo[] = ['hp', 'tension', 'fla', 'fs', 'elevacion', 'letra'];
const TEXTOS = ['fla', 'fs', 'elevacion'] as const;
type CampoTexto = (typeof TEXTOS)[number];
const NO_NUMERO = 'Escribe solo el número; puedes usar coma o punto decimal.';
/** Valores por defecto al cambiar de fases si la selección anterior no existe en la otra tabla. */
const DEFECTO: Readonly<Record<Fases, { hp: string; tension: string }>> = {
  trifasico: { hp: '10', tension: '460' },
  monofasico: { hp: '1', tension: '230' },
};

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function cifra(titulo: string, valor: string, detalle: string, principal = false): string {
  return (
    `<dl class="c05-cifra${principal ? ' principal' : ''}"><dt>${titulo}</dt><dd>` +
    `<span class="valor">${valor}</span>${detalle ? `<span class="detalle">${detalle}</span>` : ''}</dd></dl>`
  );
}

function cifras(r: ResultadoC05): string {
  const out: string[] = [];
  out.push(
    cifra('Corriente de tabla', `${fmtI(r.flc)} A`, `${NOMBRE_TABLA_FLC[r.fases]} · ${esc(r.hp)} HP (${fmtKW(r.kW)} kW) a ${r.tension} V`, true),
  );
  const c = r.conductor;
  out.push(
    c.calibre && c.ampacidad !== undefined
      ? cifra('Conductores', esc(c.calibre), `${c.material} ${c.temperatura} °C: ${fmtI(c.ampacidad)} A ≥ ${fmtCota(c.Imin, 'min')} A`)
      : cifra('Conductores', '—', `hacen falta ${fmtCota(c.Imin, 'min')} A: fuera de la Tabla 310.16`),
  );
  out.push(
    r.sobrecarga && r.fla !== undefined
      ? cifra('Sobrecarga (relé)', `≤ ${fmtCota(r.sobrecarga.max, 'max')} A`, `${fmtExacto(r.sobrecarga.factor * 100)} % de ${fmtI(r.fla)} A de placa`)
      : cifra('Sobrecarga (relé)', '—', 'escribe la corriente de placa'),
  );
  const cc = r.cortocircuito;
  if (cc.esAjuste) out.push(cifra('Cortocircuito', `≤ ${fmtCota(cc.calculado, 'max')} A`, `ajuste del disparo instantáneo (${fmtExacto(cc.porcentaje)} %)`));
  else
    out.push(
      cifra(
        'Cortocircuito',
        cc.normalizado !== undefined ? `≤ ${fmtI(cc.normalizado)} A` : '—',
        `${NOMBRE_DISPOSITIVO[cc.dispositivo]}; ${fmtExacto(cc.porcentaje)} % = ${fmtExacto(cc.calculado)} A`,
      ),
    );
  out.push(cifra('Desconectador', `≥ ${fmtCota(r.desconectador, 'min')} A`, `y de ${esc(r.hp)} HP o más`));
  if (r.tierra)
    out.push(
      cifra(
        'Puesta a tierra de equipos',
        esc(r.tierra.calibre),
        r.tierra.limitado
          ? `la Tabla 250.122 da ${esc(r.tierra.calibreTabla)}; basta el calibre del circuito`
          : `Tabla 250.122, fila de hasta ${fmtI(r.tierra.fila)} A`,
      ),
    );
  const rb = r.rotorBloqueado;
  if (rb)
    out.push(
      cifra(
        'Rotor bloqueado',
        rb.Imax === null ? `≥ ${fmtI(rb.Imin)} A` : `${fmtI(rb.Imin)} a ${fmtI(rb.Imax)} A`,
        `letra ${esc(rb.letra)}; estimación del pico de arranque directo`,
      ),
    );
  return out.join('');
}

export function definirCalculadoraMotor(): void {
  if (typeof customElements === 'undefined' || customElements.get(ETIQUETA)) return;

  class CalcMotorProtecciones extends HTMLElement {
    #form: HTMLFormElement | null = null;
    #resumen: HTMLOutputElement | null = null;
    #datos: DatosC05 | null = null;
    #temporizador = 0;

    connectedCallback(): void {
      if (this.dataset['listo'] === '1') return;
      const form = this.querySelector('form');
      const resumen = this.querySelector('output');
      if (!form || !resumen) return;
      this.#form = form;
      this.#resumen = resumen;
      try {
        this.#datos = JSON.parse(this.dataset['datos'] ?? '') as DatosC05;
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
        if (t instanceof HTMLInputElement && t.name === 'fases') this.#opciones();
        window.clearTimeout(this.#temporizador);
        this.#calcular(false);
      });
      this.querySelector('[data-accion="limpiar"]')?.addEventListener('click', () => {
        for (const c of TEXTOS) this.#poner(c, '');
        this.#poner('letra', '');
        this.#calcular(false);
        this.#control('fla')?.focus();
      });
      this.querySelector('[data-accion="ejemplo"]')?.addEventListener('click', () => {
        let ej: Record<string, string> = {};
        try {
          ej = JSON.parse(this.dataset['ejemplo'] ?? '{}') as Record<string, string>;
        } catch {
          /* sin ejemplo */
        }
        for (const n of ['fases', 'material', 'terminales']) if (ej[n]) this.#marcar(n, ej[n]);
        this.#opciones(ej['hp'], ej['tension']);
        for (const n of ['fla', 'fs', 'elevacion', 'letra', 'dispositivo', 'tipoMotor']) this.#poner(n, ej[n] ?? '');
        this.#calcular(false);
        this.#control('hp')?.focus();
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

    #radio(nombre: string): string {
      return this.#form?.querySelector<HTMLInputElement>(`input[name="${nombre}"]:checked`)?.value ?? '';
    }

    #marcar(nombre: string, valor: string): void {
      const r = this.#form?.querySelector<HTMLInputElement>(`input[name="${nombre}"][value="${valor}"]`);
      if (r) r.checked = true;
    }

    /** Rehace las listas de potencia y tensión según las fases, conservando la selección si existe. */
    #opciones(hpPedido?: string, tensionPedida?: string): void {
      const d = this.#datos;
      if (!d) return;
      const fases = (this.#radio('fases') || 'trifasico') as Fases;
      const tabla = d.flc[fases];
      const hpSel = this.#control('hp');
      const vSel = this.#control('tension');
      if (hpSel instanceof HTMLSelectElement) {
        const quiero = hpPedido ?? hpSel.value;
        const hps = tabla.filas.map((f) => f.hp);
        const elegido = hps.includes(quiero) ? quiero : DEFECTO[fases].hp;
        hpSel.replaceChildren(...hps.map((hp) => new Option(etiquetaHP(hp), hp, false, hp === elegido)));
      }
      if (vSel instanceof HTMLSelectElement) {
        const quiero = tensionPedida ?? vSel.value;
        const vs = tabla.tensiones.map(String);
        const elegido = vs.includes(quiero) ? quiero : DEFECTO[fases].tension;
        vSel.replaceChildren(...tabla.tensiones.map((v) => new Option(etiquetaTension(v), String(v), false, String(v) === elegido)));
      }
      this.querySelectorAll<HTMLElement>('[data-solo]').forEach((el) => (el.hidden = el.dataset['solo'] !== fases));
    }

    #calcular(forzar: boolean): void {
      const d = this.#datos;
      if (!d) return;
      const fases = (this.#radio('fases') || 'trifasico') as Fases;
      const nums: Partial<Record<CampoTexto, number>> = {};
      const noNumero: CampoTexto[] = [];
      for (const c of TEXTOS) {
        const v = leerCampo(this.#valor(c));
        if (v === null) noNumero.push(c);
        else if (v !== undefined) nums[c] = v;
      }
      const entrada: EntradaC05 = {
        fases,
        hp: this.#valor('hp'),
        tension: Number(this.#valor('tension')),
        dispositivo: (this.#valor('dispositivo') || 'fusible-elemento-dual') as Dispositivo,
        tipoMotor: (this.#valor('tipoMotor') || 'jaula') as TipoMotor,
        material: (this.#radio('material') || 'cobre') as Material,
        terminales: (this.#radio('terminales') || 'sin-marca') as Terminales,
        letra: this.#valor('letra') || undefined,
        ...nums,
      };
      const r = calcularC05(entrada, d);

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
        this.#decir(`Revisa ${malos.map(nombreCampo).join(', ')}: hay un valor que no se puede usar.`, 'error');
        if (forzar && malos[0]) this.#control(malos[0])?.focus();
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

    #pintar(r: ResultadoC05): void {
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
      this.#decir(resumenC05(r), r.sobrecarga ? 'ok' : 'incompleto');
    }
  }

  customElements.define(ETIQUETA, CalcMotorProtecciones);
}
