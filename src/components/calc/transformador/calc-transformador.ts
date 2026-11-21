/**
 * <calc-transformador> — interfaz de la calculadora C08 (marcado en ./Calculadora.astro).
 * Lee el formulario (coma o punto decimal; tensiones también en kV o como «208Y/120»), llama a
 * calcularTransformador() y pinta cifras clave, devanados (trifásico), avisos, la protección de la
 * Tabla 450.3(B) (solo si el build la publicó en data-datos) y «Cómo se calculó».
 * Sin APIs del navegador en el nivel superior.
 */
import {
  NOMBRE_CONEXION,
  calcularTransformador,
  cifras,
  fmtI,
  fmtNormalizado,
  fmtPct,
  fmtPotencia,
  fmtRelacion,
  fmtV,
  leerCampo,
  leerTension,
  nombreCampo,
  resumenTransformador,
  textoRegla,
  type Campo,
  type Conexion,
  type DatosProteccion,
  type EntradaTransformador,
  type FalloTransformador,
  type Limite,
  type ResultadoTransformador,
  type Sistema,
} from '../../../lib/calc/transformador.ts';

const ETIQUETA = 'calc-transformador';
const CAMPOS: readonly Campo[] = ['S', 'V1', 'V2', 'Z'];
const NO_NUMERO: Readonly<Record<Campo, string>> = {
  S: 'Escribe solo el número de kVA; puedes usar coma o punto decimal.',
  V1: 'Escribe la tensión en voltios (13800) o en kV («13,8 kV»).',
  V2: 'Escribe la tensión en voltios (240) o como «208Y/120».',
  Z: 'Escribe solo el número; por ejemplo, 2,5 para 2,5 %.',
};

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function listaY(items: string[]): string {
  return items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}

function cifra(titulo: string, valor: string, detalle: string, principal = false): string {
  return (
    `<dl class="c08-cifra${principal ? ' principal' : ''}"><dt>${titulo}</dt><dd>` +
    `<span class="valor">${valor}</span>${detalle ? `<span class="detalle">${detalle}</span>` : ''}</dd></dl>`
  );
}

function tablaDevanados(r: ResultadoTransformador): string {
  const d = r.devanados;
  if (!d) return '';
  const nombre = (t: 'triangulo' | 'estrella'): string => (t === 'triangulo' ? 'Δ (triángulo)' : 'Y (estrella)');
  const fila = (t: string, a: string, b: string): string => `<tr><th scope="row">${t}</th><td>${a}</td><td>${b}</td></tr>`;
  return (
    `<table><caption>Por devanado · ${esc(NOMBRE_CONEXION[d.conexion])}</caption>` +
    '<thead><tr><th scope="col">Magnitud</th><th scope="col">Primario</th><th scope="col">Secundario</th></tr></thead><tbody>' +
    fila('Conexión', nombre(d.primario.tipo), nombre(d.secundario.tipo)) +
    fila('Tensión de línea (V)', fmtV(r.V1), fmtV(r.V2)) +
    fila('Tensión por devanado (V)', fmtV(d.primario.V), fmtV(d.secundario.V)) +
    fila('Corriente de línea (A)', fmtI(r.I1), fmtI(r.I2)) +
    fila('Corriente por devanado (A)', fmtI(d.primario.I), fmtI(d.secundario.I)) +
    '</tbody></table>'
  );
}

function celdaLimite(l: Limite): string {
  let s = `${fmtPct(l.regla.pct)} de ${fmtI(l.I)} A = <strong>${fmtI(l.maximo)} A</strong>`;
  if (l.normalizado !== undefined && l.normalizado > l.maximo + 1e-9) s += `<br />normalizado: <strong>${fmtNormalizado(l.normalizado)} A</strong>`;
  return `${s}<span class="c08-cond">${esc(textoRegla(l.regla))}</span>`;
}

function htmlProteccion(r: ResultadoTransformador): string {
  const p = r.proteccion;
  if (p.estado === 'fuera-de-alcance') {
    return (
      `<p class="c08-fuera">La Tabla 450.3(B) es solo para transformadores de ${cifras(p.limiteV)} V o menos en los dos devanados. ` +
      'Con más tensión rige la Tabla 450.3(A) del CEN, que esta calculadora no incluye.</p>'
    );
  }
  if (p.estado !== 'calculada') return '';
  const { soloPrimario: sp, primarioSecundario: ps } = p.proteccion;
  return (
    '<section class="c08-tabla" tabindex="0" aria-label="Protección máxima por método">' +
    '<table><caption>Máximo del dispositivo de protección</caption>' +
    '<thead><tr><th scope="col">Método</th><th scope="col">Primario</th><th scope="col">Secundario</th></tr></thead><tbody>' +
    `<tr><th scope="row">Solo en el primario</th><td>${celdaLimite(sp)}</td><td>No lo exige la tabla</td></tr>` +
    `<tr><th scope="row">Primario y secundario</th><td>${celdaLimite(ps.primario)}</td><td>${celdaLimite(ps.secundario)}</td></tr>` +
    '</tbody></table></section>' +
    '<p class="c08-ayuda">Son máximos del fusible o del interruptor automático. Solo en las columnas de 9 A o más la Nota 1 permite subir ' +
    'al valor normalizado inmediato superior' +
    (p.conNormalizados ? '.' : '; esos valores se mostrarán cuando se verifique la lista de 240.6(A).') +
    ' Los conductores del secundario tienen sus propias reglas (CEN, 240.21).</p>'
  );
}

export function definirCalculadoraTransformador(): void {
  if (typeof customElements === 'undefined' || customElements.get(ETIQUETA)) return;

  class CalcTransformador extends HTMLElement {
    #form: HTMLFormElement | null = null;
    #resumen: HTMLOutputElement | null = null;
    #proteccion: DatosProteccion | null = null;
    #ejemplos: Record<string, Record<string, string>> = {};
    #temporizador = 0;

    connectedCallback(): void {
      if (this.dataset['listo'] === '1') return;
      const form = this.querySelector('form');
      const resumen = this.querySelector('output');
      if (!form || !resumen) return;
      this.dataset['listo'] = '1';
      this.#form = form;
      this.#resumen = resumen;
      try {
        const d = JSON.parse(this.dataset['datos'] ?? '{}') as { proteccion?: DatosProteccion | null };
        this.#proteccion = d.proteccion ?? null;
        this.#ejemplos = JSON.parse(this.dataset['ejemplos'] ?? '{}') as Record<string, Record<string, string>>;
      } catch {
        /* sin datos: solo relación, corrientes y cortocircuito */
      }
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
        if ((t instanceof HTMLInputElement && t.type === 'radio') || t instanceof HTMLSelectElement) {
          this.#visibilidad();
          window.clearTimeout(this.#temporizador);
          this.#calcular(false);
        }
      });
      this.querySelectorAll<HTMLButtonElement>('[data-ejemplo]').forEach((b) =>
        b.addEventListener('click', () => this.#rellenar(this.#ejemplos[b.dataset['ejemplo'] ?? ''] ?? {})),
      );
      this.querySelector('[data-accion="limpiar"]')?.addEventListener('click', () => this.#rellenar({}));
      this.#visibilidad();
      this.#calcular(false);
    }

    #input(c: Campo): HTMLInputElement | null {
      return this.#form?.querySelector<HTMLInputElement>(`input[name="${c}"]`) ?? null;
    }

    #sistema(): Sistema {
      const v = this.#form?.querySelector<HTMLInputElement>('input[name="sistema"]:checked')?.value;
      return v === 'trifasico' ? 'trifasico' : 'monofasico';
    }

    #conexion(): Conexion {
      const v = this.#form?.querySelector<HTMLSelectElement>('select[name="conexion"]')?.value;
      return v === 'yy' || v === 'dd' || v === 'yd' ? v : 'dy';
    }

    #rellenar(valores: Record<string, string>): void {
      const f = this.#form;
      if (!f) return;
      if (valores['sistema']) {
        const r = f.querySelector<HTMLInputElement>(`input[name="sistema"][value="${valores['sistema']}"]`);
        if (r) r.checked = true;
      }
      if (valores['conexion']) {
        const s = f.querySelector<HTMLSelectElement>('select[name="conexion"]');
        if (s) s.value = valores['conexion'];
      }
      for (const c of CAMPOS) {
        const i = this.#input(c);
        if (i) i.value = valores[c] ?? '';
      }
      this.#visibilidad();
      window.clearTimeout(this.#temporizador);
      this.#calcular(false);
      this.#input('S')?.focus();
    }

    #visibilidad(): void {
      const sistema = this.#sistema();
      this.querySelectorAll<HTMLElement>('[data-solo]').forEach((el) => (el.hidden = el.dataset['solo'] !== sistema));
    }

    #calcular(forzar: boolean): void {
      const nums: Partial<Record<Campo, number>> = {};
      const noNumero: Campo[] = [];
      for (const c of CAMPOS) {
        const txt = this.#input(c)?.value ?? '';
        const v = c === 'V1' || c === 'V2' ? leerTension(txt) : leerCampo(txt);
        if (v === null) noNumero.push(c);
        else if (v !== undefined) nums[c] = v;
      }
      const entrada: EntradaTransformador = { sistema: this.#sistema(), conexion: this.#conexion(), ...nums };
      const r = calcularTransformador(entrada, this.#proteccion);

      const mensajes: Partial<Record<Campo, string>> = {};
      for (const c of noNumero) mensajes[c] = NO_NUMERO[c];
      if (!r.ok) {
        for (const [c, m] of Object.entries(r.errores) as Array<[Campo, string]>) if (!mensajes[c]) mensajes[c] = m;
        for (const c of r.faltan) if (forzar && !mensajes[c] && !noNumero.includes(c)) mensajes[c] = `Falta ${nombreCampo(c)}.`;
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

    #ocultar(oculto: boolean): void {
      this.querySelectorAll<HTMLElement>('[data-res]').forEach((el) => (el.hidden = oculto));
      if (oculto) this.querySelectorAll<HTMLElement>('[data-avisos], [data-devanados]').forEach((el) => (el.hidden = true));
    }

    #fallo(r: FalloTransformador | null, noNumero: Campo[], forzar: boolean): void {
      this.#ocultar(true);
      const prot = this.querySelector<HTMLElement>('[data-prot]');
      if (prot) prot.innerHTML = '<p class="c08-ayuda">Escribe la potencia y las dos tensiones para ver los máximos.</p>';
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

    #pintar(r: ResultadoTransformador): void {
      this.#ocultar(false);
      const tri = r.sistema === 'trifasico';
      const tipo = r.tipo === 'reductor' ? 'reductor' : r.tipo === 'elevador' ? 'elevador' : 'de aislamiento';

      const cif: string[] = [];
      cif.push(
        cifra(
          'Relación <i>a</i> = <i>V</i><sub>1</sub>/<i>V</i><sub>2</sub>',
          fmtRelacion(r.a),
          `${tipo}: ${fmtV(r.V1)} V / ${fmtV(r.V2)} V` + (r.devanados ? `; espiras N<sub>1</sub>/N<sub>2</sub> = ${fmtRelacion(r.devanados.espiras)}` : ''),
          true,
        ),
      );
      cif.push(cifra('Corriente del primario <i>I</i><sub>1</sub>', `${fmtI(r.I1)} A`, `a ${fmtV(r.V1)} V${tri ? ', de línea' : ''}`));
      cif.push(cifra('Corriente del secundario <i>I</i><sub>2</sub>', `${fmtI(r.I2)} A`, `a ${fmtV(r.V2)} V${tri ? ', de línea' : ''}`));
      cif.push(
        r.cortocircuito
          ? cifra(
              'Cortocircuito en el secundario',
              `${fmtI(r.cortocircuito.I2)} A`,
              `máximo, con %Z = ${cifras(r.Z ?? 0, 3)} % · ${cifras(r.cortocircuito.I2 / 1000, 3)} kA · ${fmtPotencia(r.cortocircuito.S)}`,
            )
          : cifra('Cortocircuito en el secundario', '—', 'Escribe la impedancia %Z de la placa para estimarlo.'),
      );
      const caja = this.querySelector<HTMLElement>('[data-cifras]');
      if (caja) caja.innerHTML = cif.join('');

      const av = this.querySelector<HTMLElement>('[data-avisos]');
      if (av) {
        av.innerHTML = r.avisos.map((a) => `<li>${esc(a)}</li>`).join('');
        av.hidden = r.avisos.length === 0;
      }

      const dev = this.querySelector<HTMLElement>('[data-devanados]');
      if (dev) {
        dev.innerHTML = tablaDevanados(r);
        dev.hidden = !r.devanados;
      }

      const prot = this.querySelector<HTMLElement>('[data-prot]');
      if (prot) prot.innerHTML = htmlProteccion(r);

      const ol = this.querySelector<HTMLElement>('[data-pasos]');
      if (ol) {
        ol.innerHTML = r.pasos
          .map((p) => `<li><span class="tit">${esc(p.titulo)}</span><span class="f">${p.html}</span>${p.nota ? `<span class="n">${p.nota}</span>` : ''}</li>`)
          .join('');
      }

      this.#decir(resumenTransformador(r), 'ok');
    }
  }

  customElements.define(ETIQUETA, CalcTransformador);
}
