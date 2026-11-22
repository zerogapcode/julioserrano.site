/**
 * <sim-variador>: simulador del variador de frecuencia SIM-09 (lo carga en diferido Simulador.astro).
 *
 * El HTML (pantalla, teclado, medidas, esquemas IEC 60617, controles) viene del build; este módulo conecta
 * el modelo puro de src/lib/sims/variador-de-frecuencia con el DOM: alterna clases (iec.css) y textos.
 * El tiempo avanza con requestAnimationFrame mientras algo cambia (rampas, bus de CC, térmicos, huecos).
 *
 * Modos: libre · guiado (escenarios del frontmatter, paso a paso) · diagnóstico (falla oculta con semilla
 * ?semilla=, sin colorear tensiones en los esquemas; evento `progreso:diagnostico` {simulador, acierto}).
 * Accesible por teclado: todo son botones, selectores y un deslizador nativos; la pantalla del variador se
 * anuncia en una región aria-live al pulsar sus teclas y la línea de estado cambia solo con el estado.
 */
import type { EstadoVfd, NivelRed, TipoCarga } from '../../../../lib/sims/variador-de-frecuencia/modelo.ts';
import {
  BUS_SEGURO_V, NIVELES_RED, PARAMETROS, UMBRAL_OC_A, ajustarEntrada, avanzar, busCargado, entradaAnalogica,
  entradaDigital, estadoVariador, girando, hueco, instalarFalla, lamparas, num, parametrosDeFabrica, porcentajeTermico,
  referencia, resolver, rpmEje, tensionesEntrada, textoParametro, tiempoTexto, DISPARO_TERMICO, REARME_TERMICO, FALLAS_VARIADOR,
} from '../../../../lib/sims/variador-de-frecuencia/modelo.ts';
import type { Tecla } from '../../../../lib/sims/variador-de-frecuencia/teclado.ts';
import { pantalla, pulsarTecla } from '../../../../lib/sims/variador-de-frecuencia/teclado.ts';
import {
  PULSO_MS, accionAutomatica, accionHecha, aplicarAccion, aplicarPlanta, comparar, estadoEscenario, parsearAccion, textoAccion,
} from '../../../../lib/sims/variador-de-frecuencia/escenarios.ts';
import type { FallaCatalogo } from '../../../../lib/sims/variador-de-frecuencia/escenarios.ts';
import { etiquetaFalla } from './datos.ts';
import type { ConfigVariador, EscenarioCliente, FallaCliente, ModoVariador, NivelFalla } from './datos.ts';

const $ = <T extends Element = HTMLElement>(r: ParentNode, sel: string): T | null => r.querySelector<T>(sel);
const $$ = <T extends Element = HTMLElement>(r: ParentNode, sel: string): T[] => Array.from(r.querySelectorAll<T>(sel));
const MAX_LOG = 300;
const NIVEL: Readonly<Record<NivelFalla, string>> = { basico: 'básico', intermedio: 'intermedio', avanzado: 'avanzado' };

function alternar(el: Element, cls: string, on: boolean): void {
  if (el.classList.contains(cls) !== on) el.classList.toggle(cls, on);
}

function texto(el: Element | null, t: string): void {
  if (el && el.textContent !== t) el.textContent = t;
}

function attr(el: Element | null, nombre: string, v: string): void {
  if (el && el.getAttribute(nombre) !== v) el.setAttribute(nombre, v);
}

/** Índice determinista a partir de una semilla (FNV-1a). */
function indiceSemilla(semilla: string, n: number): number {
  let h = 2166136261;
  for (const c of semilla) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return n > 0 ? h % n : 0;
}

interface Guia {
  esc: EscenarioCliente;
  i: number;
  t0: number;
  fin: boolean;
  aviso: string;
}

interface Diagnostico {
  falla: FallaCliente;
  semilla: string;
  intentos: number;
  puntos: number;
  resuelto: boolean;
}

class SimVariador extends HTMLElement {
  private cfg!: ConfigVariador;
  private s!: EstadoVfd;
  private catalogo: FallaCatalogo[] = [];
  private modo: ModoVariador = 'libre';
  private lenta = false;
  private reducido = false;
  private raf = 0;
  private tPrev = 0;
  private quietos = 0;
  private firmaFisica = '';
  private angulo = 0;
  private evVistos = 0;
  private firmaEstado = '';
  private s3Hasta = 0;
  private repetir = 0;
  private repetirIntervalo = 0;
  private ignorarClick = false;
  private guia: Guia | null = null;
  private diag: Diagnostico | null = null;
  private iniciado = false;

  connectedCallback(): void {
    if (this.iniciado) return;
    const datos = $(this, 'script[data-vf-datos]');
    if (!datos?.textContent) return;
    try {
      this.cfg = JSON.parse(datos.textContent) as ConfigVariador;
    } catch {
      return;
    }
    this.iniciado = true;
    this.catalogo = this.cfg.fallas.map((f) => ({ id: f.id, tipo: f.tipo, objetivo: f.objetivo }));
    this.reducido = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.reiniciarEstado();
    for (const t of ['click', 'change', 'input', 'pointerdown', 'pointerup', 'pointercancel', 'pointerleave', 'submit']) this.addEventListener(t, (e) => this.despachar(e));
    this.dataset['listo'] = '';
    const cola = (this as unknown as { __cola?: Event[] }).__cola;
    if (cola?.length) for (const e of cola.splice(0)) this.despachar(e);
    if (new URL(location.href).searchParams.has('semilla') && this.cfg.modos.includes('diagnostico')) this.cambiarModo('diagnostico');
    this.pintar();
    this.arrancar();
  }

  disconnectedCallback(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.pararRepeticion();
  }

  /* ---------------------------------------------------------------- estado */

  private reiniciarEstado(): void {
    this.s = estadoEscenario({ previas: this.cfg.estadoInicial, fallas: this.catalogo }).s;
    this.s3Hasta = 0;
    this.evVistos = 0;
    this.firmaEstado = '';
    const log = $(this, '[data-vf-log]');
    if (log) log.replaceChildren();
  }

  /* ---------------------------------------------------------------- eventos */

  private despachar(e: Event): void {
    const t = e.target;
    if (!(t instanceof Element)) return;
    const tecla = t.closest<HTMLElement>('[data-tecla]');
    const ctl = t.closest<HTMLElement>('[data-ctl]');
    const diag = t.closest<HTMLElement>('[data-diag]');
    switch (e.type) {
      case 'pointerdown': {
        const k = tecla?.dataset['tecla'];
        if ((k === 'arriba' || k === 'abajo') && (e as PointerEvent).button === 0) {
          this.ignorarClick = true;
          this.tecla(k);
          this.pararRepeticion();
          this.repetir = window.setTimeout(() => {
            this.repetirIntervalo = window.setInterval(() => this.tecla(k), 110);
          }, 450);
        }
        return;
      }
      case 'pointerup':
      case 'pointercancel':
      case 'pointerleave':
        this.pararRepeticion();
        return;
      case 'click':
        if (tecla) {
          const k = tecla.dataset['tecla'] as Tecla;
          if (this.ignorarClick && (k === 'arriba' || k === 'abajo')) {
            this.ignorarClick = false;
            return;
          }
          this.tecla(k);
        } else if (ctl && !(ctl instanceof HTMLInputElement) && !(ctl instanceof HTMLSelectElement)) this.clicControl(ctl);
        else if (diag && diag instanceof HTMLButtonElement) this.clicDiag(diag);
        return;
      case 'input':
        if (ctl?.dataset['ctl'] === 'pot' && ctl instanceof HTMLInputElement) this.potenciometro(Number(ctl.value));
        return;
      case 'change':
        this.cambio(t);
        return;
      case 'submit':
        e.preventDefault();
        this.diagnosticar();
        return;
    }
  }

  private pararRepeticion(): void {
    clearTimeout(this.repetir);
    clearInterval(this.repetirIntervalo);
    this.repetir = 0;
    this.repetirIntervalo = 0;
  }

  private tecla(k: Tecla): void {
    this.anunciar(pulsarTecla(this.s, k));
    this.despuesDeAccion();
  }

  private potenciometro(v: number): void {
    const x = Math.round(Math.min(10, Math.max(0, v)) * 10) / 10;
    if (x === this.s.e.ai1) return;
    ajustarEntrada(this.s, 'ai1', x);
    this.despuesDeAccion();
  }

  private cambio(t: Element): void {
    const ctl = t.closest<HTMLElement>('[data-ctl]');
    const nombre = ctl?.dataset['ctl'] ?? '';
    if (nombre === 'modo' && t instanceof HTMLInputElement && t.checked) this.cambiarModo(t.value as ModoVariador);
    else if (nombre === 'lenta' && t instanceof HTMLInputElement) {
      this.lenta = t.checked;
      this.registrar(t.checked ? 'Cámara lenta activada (el tiempo pasa 10 veces más despacio)' : 'Cámara lenta desactivada');
    } else if (nombre === 'red' && t instanceof HTMLSelectElement) {
      ajustarEntrada(this.s, 'red', t.value as NivelRed);
      this.despuesDeAccion();
    } else if (nombre === 'carga' && t instanceof HTMLSelectElement) {
      ajustarEntrada(this.s, 'carga', t.value as TipoCarga);
      this.despuesDeAccion();
    } else if (nombre === 'escenario' && t instanceof HTMLSelectElement) this.iniciarGuia(Number(t.value) || 0);
    else if (nombre === 'pot' && t instanceof HTMLInputElement) this.potenciometro(Number(t.value));
    else if (t.closest('[data-diag="nivel"]')) this.nuevaFalla(false);
  }

  private clicControl(ctl: HTMLElement): void {
    const s = this.s;
    switch (ctl.dataset['ctl']) {
      case 's1':
        ajustarEntrada(s, 's1', !s.e.s1);
        break;
      case 's2':
        ajustarEntrada(s, 's2', !s.e.s2);
        break;
      case 's3':
        ajustarEntrada(s, 's3', true);
        s.hechos.add('pulso:S3');
        this.s3Hasta = s.t + PULSO_MS;
        break;
      case 'q1':
        ajustarEntrada(s, 'q1', !s.e.q1);
        break;
      case 'k2':
        ajustarEntrada(s, 'k2', !s.e.k2);
        break;
      case 'frenado':
        ajustarEntrada(s, 'frenado', !s.e.frenado);
        break;
      case 'sobrecarga':
        ajustarEntrada(s, 'sobrecarga', !s.e.sobrecarga);
        break;
      case 'fase':
        if (this.modo !== 'diagnostico') ajustarEntrada(s, 'faseFalta', s.e.faseFalta ? null : 'L3');
        break;
      case 'hueco':
        hueco(s);
        break;
      case 'reiniciar':
        if (this.modo === 'guiado' && this.guia) this.iniciarGuia(this.cfg.escenarios.indexOf(this.guia.esc));
        else if (this.modo === 'diagnostico' && this.diag) this.prepararDiagnostico(this.diag.falla, this.diag.semilla);
        else {
          this.reiniciarEstado();
          this.registrar('Simulador reiniciado: parámetros de fábrica, red normal, motor parado.');
        }
        break;
      case 'reiniciar-guia':
        if (this.guia) this.iniciarGuia(this.cfg.escenarios.indexOf(this.guia.esc));
        break;
      case 'limpiar-log': {
        const log = $(this, '[data-vf-log]');
        if (log) log.replaceChildren();
        return;
      }
      default:
        return;
    }
    this.despuesDeAccion();
  }

  private despuesDeAccion(): void {
    this.revisarGuia();
    this.pintar();
    this.arrancar();
  }

  private anunciar(t: string): void {
    const el = $(this, '[data-vf-anuncio]');
    if (!el) return;
    el.textContent = '';
    window.setTimeout(() => (el.textContent = t), 30);
  }

  private registrar(t: string): void {
    this.s.eventos.push({ t: this.s.t, tipo: 'info', texto: t });
    this.s.nEv++;
    this.pintar();
  }

  /* ---------------------------------------------------------------- bucle */

  private arrancar(): void {
    this.quietos = 0;
    if (this.raf) return;
    this.tPrev = performance.now();
    this.raf = requestAnimationFrame((t) => this.tick(t));
  }

  private tick(ahora: number): void {
    const dt = Math.min(100, Math.max(0, ahora - this.tPrev));
    this.tPrev = ahora;
    const s = this.s;
    avanzar(s, dt * (this.lenta ? 0.1 : 1));
    if (this.s3Hasta && s.t >= this.s3Hasta) {
      ajustarEntrada(s, 's3', false);
      this.s3Hasta = 0;
    }
    if (!this.reducido && girando(s)) this.angulo = (this.angulo + s.w * 720 * (dt / 1000) * (this.lenta ? 0.1 : 1)) % 360;
    this.revisarGuia();
    this.pintar();
    const firma = [s.f, s.w, s.bus, s.i, s.termico, s.devanado].map((x) => x.toFixed(3)).join('|');
    const pendiente = s.hueco > 0 || this.s3Hasta > 0 || s.tec.mensajeHasta > s.t || this.esperaGuia();
    this.quietos = firma === this.firmaFisica && !pendiente ? this.quietos + 1 : 0;
    this.firmaFisica = firma;
    this.raf = this.quietos > 20 ? 0 : requestAnimationFrame((t) => this.tick(t));
  }

  private esperaGuia(): boolean {
    const g = this.guia;
    if (!g || g.fin || this.modo !== 'guiado') return false;
    const p = g.esc.pasos[g.i];
    return !!p && /^esperar/i.test(p.accion.trim());
  }

  /* ---------------------------------------------------------------- pintado */

  private pintar(): void {
    const s = this.s;
    texto($(this, '[data-vf-reloj]'), `t = ${tiempoTexto(s.t)}`);
    this.pintarPantalla();
    this.pintarMedidas();
    this.pintarMotor();
    this.pintarEsquemas();
    this.pintarControles();
    this.pintarParametros();
    this.pintarEstado();
    this.pintarLog();
  }

  private pintarPantalla(): void {
    const s = this.s;
    const p = pantalla(s);
    const caja = $(this, '[data-vf-pantalla]');
    if (!caja) return;
    attr(caja, 'data-encendida', String(p.encendida));
    attr(caja, 'data-editando', String(p.editando));
    attr(caja, 'data-falla', String(p.falla));
    texto($(caja, '[data-p="titulo"]'), p.titulo);
    texto($(caja, '[data-p="valor"]'), p.valor);
    texto($(caja, '[data-p="unidad"]'), p.unidad);
    texto($(caja, '[data-p="detalle"]'), p.detalle);
    const atras = s.inversor ? s.f < 0 || (s.f === 0 && this.sentidoPedido() < 0) : this.sentidoPedido() < 0;
    const leds: Record<string, boolean> = {
      run: s.control && s.inversor,
      adelante: s.control && !atras,
      atras: s.control && atras,
      bornes: s.control && s.p.P09 === 1,
      falla: s.control && s.falla !== null,
    };
    for (const [k, on] of Object.entries(leds)) attr($(caja, `[data-led="${k}"]`), 'data-on', String(on));
    const cargado = busCargado(s);
    const ch = $(this, '[data-vf-charge]');
    attr(ch, 'data-on', String(cargado));
    texto($(this, '[data-vf-charge-txt]'), cargado ? `CARGA: bus de CC con ${num(s.bus, 0)} V, tensión peligrosa` : `Bus de CC descargado (menos de ${BUS_SEGURO_V} V)`);
  }

  private sentidoPedido(): number {
    const s = this.s;
    if (s.p.P09 === 0) return s.sentidoTeclado;
    return entradaDigital(s, 2) && !entradaDigital(s, 1) ? -1 : 1;
  }

  private medida(id: string, valor: string, fraccion: number, nivel: string): void {
    const m = $(this, `[data-medida="${id}"]`);
    if (!m) return;
    texto($(m, '[data-val]'), valor);
    const b = $(m, '[data-barra]');
    const v = Math.min(1, Math.max(0, fraccion)).toFixed(3);
    if (b && b.style.getPropertyValue('--v') !== v) b.style.setProperty('--v', v);
    attr(m, 'data-nivel', nivel);
  }

  private pintarMedidas(): void {
    const s = this.s;
    const term = porcentajeTermico(s);
    this.medida('f', `${num(Math.abs(s.f), 1)} Hz${s.f < 0 ? ' (atrás)' : ''}`, Math.abs(s.f) / Math.max(60, s.p.P08), 'normal');
    this.medida('i', `${num(s.i, 1)} A`, s.i / 32, s.i > UMBRAL_OC_A ? 'disparado' : s.i > s.p.P02 ? 'calentando' : 'normal');
    this.medida('bus', `${num(s.bus, 0)} V${s.chopper ? ' · chopper' : ''}`, s.bus / 900, s.falla === 'OV' || s.falla === 'UV' ? 'disparado' : s.bus > 760 || (s.control && s.bus < 480) ? 'calentando' : 'normal');
    this.medida('termico', `${num(Math.min(100, term), 0)} %`, term / 100, term >= 100 ? 'disparado' : term > 70 ? 'calentando' : 'normal');
  }

  private pintarMotor(): void {
    const s = this.s;
    const m = $(this, '[data-vf-motor]');
    if (!m) return;
    const gira = girando(s);
    attr(m, 'data-giro', gira ? (s.w > 0 ? 'horario' : 'antihorario') : 'parado');
    const aspas = $<SVGGElement>(m, '[data-aspas]');
    if (aspas) attr(aspas, 'transform', `rotate(${this.reducido ? 0 : this.angulo.toFixed(1)})`);
    const conectado = s.inversor && s.k2;
    const estado = !gira
      ? conectado && s.i > 0 ? '-M1 quieto, con corriente' : '-M1 detenido'
      : conectado
        ? `-M1 ${s.w > 0 ? 'adelante' : 'atrás'}`
        : '-M1 gira por inercia';
    texto($(m, '[data-motor-estado]'), estado);
    texto($(m, '[data-motor-rpm]'), `${num(rpmEje(s), 0)} r/min`);
    texto($(m, '[data-motor-dev]'), `devanado ${s.devanado >= DISPARO_TERMICO ? 'RECALENTADO' : s.devanado >= REARME_TERMICO ? 'caliente' : 'normal'}`);
  }

  private pintarEsquemas(): void {
    const s = this.s;
    const pot = $(this, '.vf-potencia');
    const man = $(this, '.vf-mando');
    if (!pot || !man) return;
    // En diagnóstico no se colorean las tensiones: hay que deducirlas de las medidas.
    const ver = this.modo !== 'diagnostico';
    const nivel = NIVELES_RED[s.e.red] > 0;
    const faseUsuario = s.e.faseFalta && !s.fallas.some((f) => f.tipo === 'perdida-de-fase') ? s.e.faseFalta : null;
    const vivoFase = (f: string) => ver && nivel && s.e.faseFalta !== f;
    for (const f of ['L1', 'L2', 'L3']) {
      for (const el of $$(pot, `[data-vf="red-${f}"]`)) {
        alternar(el, 'is-live', vivoFase(f));
        alternar(el, 'has-fault', faseUsuario === f);
      }
      for (const el of $$(pot, `[data-vf="entrada-${f}"]`)) alternar(el, 'is-live', vivoFase(f) && s.e.q1);
    }
    $$(pot, '[data-el^="Q1:"]').forEach((el, k) => {
      const f = ['L1', 'L2', 'L3'][k] ?? 'L1';
      alternar(el, 'is-actuated', s.e.q1);
      alternar(el, 'is-live', vivoFase(f) && s.e.q1);
      alternar(el, 'is-live-a', vivoFase(f) && !s.e.q1);
    });
    const entrada = ver && nivel && s.e.q1;
    for (const el of $$(pot, '[data-vf="rect-entrada"]')) alternar(el, 'is-live', entrada);
    const cargado = ver && busCargado(s);
    for (const el of $$(pot, '[data-vf="dc"]')) alternar(el, 'is-live', cargado);
    const salida = ver && s.inversor;
    const corriente = ver && s.inversor && s.k2 && s.i > 0.05;
    for (const el of $$(pot, '[data-vf="salida"]')) {
      alternar(el, 'is-live', salida);
      alternar(el, 'is-current', corriente);
    }
    for (const el of $$(pot, '[data-el^="K2:"]')) {
      alternar(el, 'is-actuated', s.k2);
      alternar(el, 'is-live', salida && s.k2);
      alternar(el, 'is-live-a', salida && !s.k2);
      alternar(el, 'is-current', corriente);
    }
    for (const el of $$(pot, '[data-vf="motor"]')) {
      alternar(el, 'is-live', salida && s.k2);
      alternar(el, 'is-current', corriente);
    }
    const motor = $(pot, '[data-load="M1"]');
    if (motor) alternar(motor, 'is-on', girando(s));
    const fr = $(pot, '[data-vf="frenado"]');
    if (fr) {
      attr(fr, 'data-instalada', String(s.e.frenado));
      const r2 = $(fr, '[data-load]') ?? fr;
      alternar(r2, 'is-live', cargado && s.e.frenado);
      alternar(r2, 'is-current', ver && s.chopper);
    }
    const pm = s.par * s.w;
    attr(pot, 'data-flujo', ver && s.inversor && s.k2 && Math.abs(pm) > 0.02 ? (pm > 0 ? 'motor' : 'regen') : 'no');
    texto($(pot, '[data-vf-txt="bus"]'), `${num(s.bus, 0)} V`);
    const [a, b, c] = tensionesEntrada(s);
    texto($(pot, '[data-vf-txt="vll"]'), `L1-L2 ${num(a, 0)} V · L2-L3 ${num(b, 0)} V · L3-L1 ${num(c, 0)} V`);

    // Mando: 24 V y 10 V del propio variador; lámparas a 120 V externos.
    for (const el of $$(man, '[data-vf="mando-24v"], [data-vf="pot"], [data-vf="pot-gnd"]')) alternar(el, 'is-live', ver && s.control);
    (['S1', 'S2', 'S3'] as const).forEach((d, k) => {
      const fisico = d === 'S1' ? s.e.s1 : d === 'S2' ? s.e.s2 : s.e.s3;
      const c = $(man, `[data-el="${d}:13-14"]`);
      if (c) {
        alternar(c, 'is-actuated', fisico);
        alternar(c, 'is-live', ver && s.control && fisico);
        alternar(c, 'is-live-a', ver && s.control && !fisico);
      }
      for (const el of $$(man, `[data-vf="di${k + 1}"]`)) alternar(el, 'is-live', ver && entradaDigital(s, (k + 1) as 1 | 2 | 3));
    });
    const ai = entradaAnalogica(s);
    for (const el of $$(man, '[data-vf="ai1"]')) alternar(el, 'is-live', ver && s.control && s.e.ai1 > 0.05);
    texto($(man, '[data-vf-txt="ai1"]'), `${num(ai, 1)} V`);
    const l = lamparas(s);
    for (const el of $$(man, '[data-vf="ro-l1"], [data-vf="ro-n"]')) alternar(el, 'is-live', ver);
    const ro: [string, string, boolean, boolean][] = [
      ['RO1', 'H2', s.control && s.falla !== null, l.H2],
      ['RO2', 'H1', s.control && s.inversor, l.H1],
    ];
    for (const [r, h, cerrado, on] of ro) {
      const c = $(man, `[data-el="T1:${r}"]`);
      if (c) {
        alternar(c, 'is-actuated', cerrado);
        alternar(c, 'is-live', ver && cerrado);
        alternar(c, 'is-live-a', ver && !cerrado);
      }
      for (const el of $$(man, `[data-vf="ro-${h.toLowerCase()}"]`)) alternar(el, 'is-live', ver && cerrado);
      const lamp = $(man, `[data-load="${h}"]`);
      if (lamp) alternar(lamp, 'is-on', on);
    }
  }

  private pintarControles(): void {
    const s = this.s;
    const sw = (ctl: string, on: boolean, si = 'I', no = '0') => {
      const b = $(this, `[data-ctl="${ctl}"]`);
      if (!b) return;
      attr(b, 'aria-pressed', String(on));
      texto($(b, '[data-pos]'), on ? si : no);
    };
    sw('s1', s.e.s1);
    sw('s2', s.e.s2);
    sw('q1', s.e.q1);
    sw('k2', s.e.k2);
    sw('frenado', s.e.frenado, 'SÍ', 'NO');
    const fase = $(this, '[data-ctl="fase"]');
    if (fase) {
      attr(fase, 'aria-pressed', String(this.modo !== 'diagnostico' && s.e.faseFalta === 'L3'));
      fase.hidden = this.modo === 'diagnostico';
    }
    attr($(this, '[data-ctl="sobrecarga"]'), 'aria-pressed', String(s.e.sobrecarga));
    const red = $<HTMLSelectElement>(this, 'select[data-ctl="red"]');
    if (red && red.value !== s.e.red) red.value = s.e.red;
    const carga = $<HTMLSelectElement>(this, 'select[data-ctl="carga"]');
    if (carga && carga.value !== s.e.carga) carga.value = s.e.carga;
    const pot = $<HTMLInputElement>(this, 'input[data-ctl="pot"]');
    const v = num(s.e.ai1, 1);
    if (pot) {
      if (Number(pot.value) !== s.e.ai1) pot.value = String(s.e.ai1);
      attr(pot, 'aria-valuetext', `${v} V`);
    }
    texto($(this, '[data-vf-pot-val]'), `${v} V`);
  }

  private pintarParametros(): void {
    const fabrica = parametrosDeFabrica();
    for (const p of PARAMETROS) {
      const td = $(this, `[data-param="${p.id}"] [data-val]`);
      if (td) texto(td, `${textoParametro(p.id, this.s.p[p.id])}${Math.abs(this.s.p[p.id] - fabrica[p.id]) > 1e-9 ? ' *' : ''}`);
    }
  }

  /** Línea de estado (aria-live): solo cambia con el estado, no con cada décima de valor. */
  private pintarEstado(): void {
    const s = this.s;
    const est = estadoVariador(s);
    const firma = `${est}|${s.falla}|${s.alarma}|${s.k2}|${girando(s)}|${s.e.q1}|${s.chopper}|${busCargado(s)}`;
    if (firma === this.firmaEstado) return;
    this.firmaEstado = firma;
    const f = num(Math.abs(s.f), 1);
    const sentido = s.f < 0 ? 'atrás' : 'adelante';
    let t: string;
    let clase: 'parado' | 'marcha' | 'aviso' | 'falla' = 'parado';
    switch (est) {
      case 'apagado':
        t = busCargado(s) ? `Variador apagado, pero el bus de CC todavía tiene ${num(s.bus, 0)} V: no toques los bornes.` : 'Variador sin alimentación; bus de CC descargado.';
        clase = busCargado(s) ? 'aviso' : 'parado';
        break;
      case 'cargando':
        t = 'Cargando el bus de CC (precarga).';
        break;
      case 'subtension':
        t = `Subtensión: bus de CC en ${num(s.bus, 0)} V, el variador no está listo.`;
        clase = 'aviso';
        break;
      case 'listo':
        t = `Variador listo${girando(s) ? '; el motor todavía gira por inercia' : ', motor -M1 detenido'}. Bus de CC en ${num(s.bus, 0)} V.`;
        break;
      case 'falla':
        t = `Falla ${s.falla} (${FALLAS_VARIADOR[s.falla ?? 'OC']}): ${s.causa} Pulsa O o -S3 para rearmar cuando se pueda.`;
        clase = 'falla';
        break;
      case 'acelerando':
        t = `Acelerando ${sentido} hacia ${num(referencia(s), 1)} Hz (rampa P05 = ${num(s.p.P05, 1)} s).`;
        clase = 'marcha';
        break;
      case 'desacelerando':
        t = `Desacelerando (rampa P06 = ${num(s.p.P06, 1)} s)${s.chopper ? ': el chopper quema la energía en -R2' : ''}.`;
        clase = 'marcha';
        break;
      default:
        t = `En marcha ${sentido} a ${f} Hz, ${num(s.i, 1)} A. Bus de CC en ${num(s.bus, 0)} V.${!s.k2 ? ' ¡-K2 abierto: el motor no está conectado!' : ''}`;
        clase = 'marcha';
    }
    if (s.alarma && est !== 'falla') {
      t = `${s.alarma}. ${t}`;
      if (clase === 'parado') clase = 'aviso';
    }
    texto($(this, '[data-vf-estado-texto]'), t);
    this.dataset['estado'] = clase;
  }

  private pintarLog(): void {
    const s = this.s;
    const log = $(this, '[data-vf-log]');
    if (!log) {
      this.evVistos = s.nEv;
      return;
    }
    const nuevos = Math.min(s.nEv - this.evVistos, s.eventos.length);
    if (nuevos <= 0) return;
    for (const e of s.eventos.slice(-nuevos)) {
      const li = document.createElement('li');
      li.dataset['tipo'] = e.tipo === 'falla' ? 'dispara' : e.tipo;
      const tt = document.createElement('span');
      tt.className = 'sim-log-t';
      tt.textContent = tiempoTexto(e.t);
      li.append(tt, ` — ${e.texto}`);
      log.append(li);
    }
    this.evVistos = s.nEv;
    while (log.childElementCount > MAX_LOG) log.firstElementChild?.remove();
    const caja = log.parentElement;
    if (caja) caja.scrollTop = caja.scrollHeight;
  }

  /* ---------------------------------------------------------------- modos */

  private cambiarModo(m: ModoVariador): void {
    if (!this.cfg.modos.includes(m)) m = 'libre';
    this.modo = m;
    this.dataset['modo'] = m;
    for (const r of $$<HTMLInputElement>(this, 'input[data-ctl="modo"]')) r.checked = r.value === m;
    for (const p of $$(this, '[data-panel-modo]')) p.hidden = p.dataset['panelModo'] !== m;
    this.guia = null;
    this.diag = null;
    if (m === 'guiado') this.iniciarGuia(Number($<HTMLSelectElement>(this, 'select[data-ctl="escenario"]')?.value ?? 0) || 0);
    else if (m === 'diagnostico') this.nuevaFalla(true);
    else {
      this.reiniciarEstado();
      this.registrar('Modo libre: parámetros de fábrica, red normal, motor parado.');
    }
    this.despuesDeAccion();
  }

  /* ---------------------------------------------------------------- modo guiado */

  private iniciarGuia(i: number): void {
    const esc = this.cfg.escenarios[i] ?? this.cfg.escenarios[0];
    const lista = $(this, '[data-guia-pasos]');
    if (!esc || !lista) return;
    this.reiniciarEstado();
    this.guia = { esc, i: 0, t0: this.s.t, fin: false, aviso: '' };
    lista.replaceChildren(
      ...esc.pasos.map((p, k) => {
        const li = document.createElement('li');
        li.dataset['paso'] = String(k);
        const marca = document.createElement('span');
        marca.className = 'sim-paso-marca';
        marca.setAttribute('aria-hidden', 'true');
        const t = document.createElement('span');
        t.textContent = p.texto ? `${textoAccion(p.accion)} ${p.texto}` : textoAccion(p.accion);
        const estado = document.createElement('span');
        estado.className = 'visually-hidden';
        estado.dataset['pasoEstado'] = '';
        li.append(marca, t, estado);
        return li;
      }),
    );
    this.registrar(`Escenario: ${esc.titulo}`);
    this.empezarPaso();
  }

  private empezarPaso(): void {
    const g = this.guia;
    if (!g) return;
    const s = this.s;
    g.t0 = s.t;
    g.aviso = '';
    s.hechos.clear();
    const p = g.esc.pasos[g.i];
    if (p) {
      const a = parsearAccion(p.accion);
      if (!('error' in a) && accionAutomatica(a)) {
        const err = aplicarAccion(s, a, { fallas: this.catalogo });
        if (err) g.aviso = err;
      }
    }
    this.pintarGuia();
  }

  private revisarGuia(): void {
    const g = this.guia;
    if (!g || g.fin || this.modo !== 'guiado') return;
    for (let vueltas = 0; vueltas < 30; vueltas++) {
      const p = g.esc.pasos[g.i];
      if (!p) return;
      const a = parsearAccion(p.accion);
      if ('error' in a) {
        g.aviso = a.error;
        this.pintarGuia();
        return;
      }
      if (!accionHecha(this.s, a, g.t0)) return;
      const fallos: string[] = [];
      for (const [k, v] of Object.entries(p.espera ?? {})) {
        const c = comparar(this.s, k, v);
        if (!c.ok) fallos.push(`${k}: se esperaba «${c.esp}» y está «${c.obs}»`);
      }
      if (fallos.length) {
        const aviso = a.tipo === 'esperar' || (this.s.t - g.t0 > 1500) ? `Aún no: ${fallos.join('; ')}.` : '';
        if (aviso !== g.aviso) {
          g.aviso = aviso;
          this.pintarGuia();
        }
        return;
      }
      g.i++;
      if (g.i >= g.esc.pasos.length) {
        g.fin = true;
        this.pintarGuia();
        this.registrar(`Escenario «${g.esc.titulo}» completado.`);
        return;
      }
      this.empezarPaso();
    }
  }

  private pintarGuia(): void {
    const g = this.guia;
    if (!g) return;
    for (const li of $$(this, '[data-guia-pasos] li')) {
      const k = Number(li.dataset['paso']);
      const estado = k < g.i || g.fin ? 'hecho' : k === g.i ? 'actual' : 'pendiente';
      li.dataset['estado'] = estado;
      if (estado === 'actual') li.setAttribute('aria-current', 'step');
      else li.removeAttribute('aria-current');
      texto($(li, '[data-paso-estado]'), estado === 'hecho' ? ' (hecho)' : estado === 'actual' ? ' (paso actual)' : '');
    }
    const p = g.esc.pasos[g.i];
    const msg = g.fin
      ? `¡Escenario completado! ${g.esc.titulo}.`
      : `Paso ${g.i + 1} de ${g.esc.pasos.length}: ${p ? (p.texto ? `${textoAccion(p.accion)} ${p.texto}` : textoAccion(p.accion)) : ''}${g.aviso ? ` ${g.aviso}` : ''}`;
    texto($(this, '[data-guia-msg]'), msg);
  }

  /* ---------------------------------------------------------------- modo diagnóstico */

  private nuevaFalla(primera: boolean): void {
    const nivel = ($<HTMLSelectElement>(this, 'select[data-diag="nivel"]')?.value ?? '') as NivelFalla | '';
    const deUrl = primera ? new URL(location.href).searchParams.get('semilla') : null;
    const semilla = deUrl && /^[\w-]{1,40}$/.test(deUrl) ? deUrl : String(Math.floor(Math.random() * 1e6));
    const lista = this.cfg.fallas.filter((f) => !nivel || f.nivel === nivel);
    const opciones = lista.length ? lista : this.cfg.fallas;
    const falla = opciones[indiceSemilla(semilla, opciones.length)];
    if (falla) this.prepararDiagnostico(falla, semilla);
  }

  private prepararDiagnostico(falla: FallaCliente, semilla: string): void {
    this.reiniciarEstado();
    const s = this.s;
    aplicarPlanta(s);
    instalarFalla(s, { tipo: falla.tipo, objetivo: falla.objetivo });
    // Resuelve los cambios que provoca la falla (p. ej. -K2 abierto) antes de limpiar el registro: no se delata.
    resolver(s);
    s.eventos = [];
    s.nEv = 0;
    this.diag = { falla, semilla, intentos: 0, puntos: 100, resuelto: false };
    texto($(this, '[data-diag="sintoma"]'), falla.sintoma);
    texto($(this, '[data-diag="nivel-actual"]'), NIVEL[falla.nivel]);
    texto($(this, '[data-diag="semilla"]'), semilla);
    const enlace = $<HTMLAnchorElement>(this, 'a[data-diag="enlace"]');
    if (enlace) {
      const u = new URL(location.href);
      u.searchParams.set('semilla', semilla);
      enlace.href = `${u.pathname}${u.search}`;
    }
    const sel = $<HTMLSelectElement>(this, 'select[data-diag="causa"]');
    if (sel) sel.value = '';
    texto($(this, '[data-diag="resultado"]'), '');
    const rev = $(this, '[data-diag="revelar"]');
    if (rev) rev.hidden = true;
    this.registrar('Modo diagnóstico: el variador tiene una avería oculta. Opera el equipo y observa los monitores.');
    this.pintarDiag();
  }

  private clicDiag(b: HTMLElement): void {
    const accion = b.dataset['diag'];
    if (accion === 'nueva') this.nuevaFalla(false);
    else if (accion === 'revelar') this.cerrarDiagnostico(false);
    this.despuesDeAccion();
  }

  private diagnosticar(): void {
    const dg = this.diag;
    if (!dg || dg.resuelto) return;
    const causa = $<HTMLSelectElement>(this, 'select[data-diag="causa"]')?.value ?? '';
    const res = $(this, '[data-diag="resultado"]');
    if (!causa) {
      texto(res, 'Elige una causa de la lista.');
      return;
    }
    dg.intentos++;
    if (causa === dg.falla.id) {
      this.cerrarDiagnostico(true);
      return;
    }
    dg.puntos = Math.max(0, dg.puntos - 20);
    const elegido = $<HTMLSelectElement>(this, 'select[data-diag="causa"]')?.selectedOptions[0]?.textContent ?? causa;
    texto(res, `No es «${elegido}». Vuelve a mirar los monitores del teclado (AI1, DI, corriente, bus) y los esquemas antes de cambiar piezas (−20 puntos).`);
    if (dg.intentos >= 3) {
      const rev = $(this, '[data-diag="revelar"]');
      if (rev) rev.hidden = false;
    }
    this.registrar(`Diagnóstico incorrecto: ${elegido}.`);
    this.pintarDiag();
  }

  private cerrarDiagnostico(acierto: boolean): void {
    const dg = this.diag;
    if (!dg || dg.resuelto) return;
    dg.resuelto = true;
    if (!acierto) dg.puntos = 0;
    const f = dg.falla;
    const res = $(this, '[data-diag="resultado"]');
    if (res) {
      res.replaceChildren();
      const p1 = document.createElement('p');
      const fuerte = document.createElement('strong');
      fuerte.textContent = acierto ? '¡Correcto! ' : 'Solución: ';
      p1.append(fuerte, `${etiquetaFalla(f.objetivo, f.tipo)} (${f.id}). ${f.explicacion}`);
      res.append(p1);
      if (f.medicionClave) {
        const p2 = document.createElement('p');
        p2.textContent = `Lo que lo delata: ${f.medicionClave}. Puntuación: ${dg.puntos}/100.`;
        res.append(p2);
      }
    }
    const rev = $(this, '[data-diag="revelar"]');
    if (rev) rev.hidden = true;
    this.registrar(acierto ? `Diagnóstico correcto: ${etiquetaFalla(f.objetivo, f.tipo)}.` : `Avería revelada: ${etiquetaFalla(f.objetivo, f.tipo)}.`);
    this.pintarDiag();
    window.dispatchEvent(new CustomEvent('progreso:diagnostico', { detail: { simulador: this.cfg.id, acierto } }));
  }

  private pintarDiag(): void {
    const dg = this.diag;
    texto($(this, '[data-diag="intentos"]'), String(dg?.intentos ?? 0));
    texto($(this, '[data-diag="puntos"]'), String(dg?.puntos ?? 100));
  }
}

if (!customElements.get('sim-variador')) customElements.define('sim-variador', SimVariador);
