/**
 * <sim-diagnostico>: banco de diagnóstico SIM-05 en el navegador.
 *
 * El HTML (esquemas, controles, listas de puntos y de elementos) viene del build; aquí solo se
 * conecta el banco puro (src/lib/sims/diagnostico/banco.ts) con el DOM. El esquema muestra lo que se
 * ve en un tablero real (contactos accionados, lámparas encendidas), nunca dónde hay tensión: eso
 * se sabe midiendo. Al cerrar el caso se puede activar la vista de potencial para repasar.
 *
 * URL: ?semilla=… repite el caso; ?nivel=basico|intermedio|avanzado; ?falla=D07 (instructor).
 * Emite en window `progreso:diagnostico` { simulador, acierto } al cerrar cada caso.
 */
import type { FaultKind, SimEvent } from '../../../../lib/ladder/types.ts';
import { tiempoTexto } from '../../../../lib/ladder/engine.ts';
import type { VistaSim } from '../../../../lib/ladder/engine.ts';
import { contactorRetenido, describirFalla, NOMBRE_FALLA } from '../../../../lib/ladder/faults.ts';
import { Banco } from '../../../../lib/sims/diagnostico/banco.ts';
import { nombreCorto } from '../../../../lib/sims/diagnostico/puntos.ts';
import { textoInstantanea } from '../../../../lib/sims/diagnostico/situacion.ts';
import type { ConfigBanco, Informe, Medida, ModoMedida, Nivel, Resultado } from '../../../../lib/sims/diagnostico/tipos.ts';

const NIVEL: Readonly<Record<Nivel, string>> = { basico: 'básico', intermedio: 'intermedio', avanzado: 'avanzado' };
const EN_MARCHA = new Set(['marcha', 'adelante', 'atras', 'estrella', 'triangulo', 'dos-fases']);
const MAX_LOG = 200;

const $ = <T extends Element = HTMLElement>(r: ParentNode, s: string): T | null => r.querySelector<T>(s);
const $$ = <T extends Element = HTMLElement>(r: ParentNode, s: string): T[] => Array.from(r.querySelectorAll<T>(s));

function alternar(el: Element, cls: string, on: boolean): void {
  if (el.classList.contains(cls) !== on) el.classList.toggle(cls, on);
}

function texto(el: Element | null, t: string): void {
  if (el && el.textContent !== t) el.textContent = t;
}

function nodo<K extends keyof HTMLElementTagNameMap>(tag: K, contenido: (string | Node)[] = [], cls = ''): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  el.append(...contenido);
  return el;
}

class SimDiagnostico extends HTMLElement {
  private cfg!: ConfigBanco;
  private b!: Banco;
  private retener = false;
  private lenta = false;
  private reducido = false;
  private verTension = false;
  private raf = 0;
  private tPrev = 0;
  private angulo = 0;
  private tAngulo = 0;
  private ultimoEvento: SimEvent | undefined;
  private teclas = new Set<string>();
  private punteros = new Map<number, string>();
  private ignorarClick = new Set<string>();
  private forzada: string | null = null;
  /** Mensaje anunciado en la línea de estado (acción rechazada) y hasta cuándo se mantiene. */
  private anuncio: { texto: string; hasta: number } | null = null;
  private visita = { casos: 0, aciertos: 0, suma: 0 };
  private iniciado = false;

  connectedCallback(): void {
    if (this.iniciado) return;
    const datos = $(this, 'script[data-dx-datos]');
    if (!datos?.textContent) return;
    try {
      this.cfg = JSON.parse(datos.textContent) as ConfigBanco;
    } catch {
      return;
    }
    this.iniciado = true;
    this.reducido = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.b = new Banco(this.cfg);
    for (const t of ['pointerdown', 'pointerup', 'pointercancel', 'lostpointercapture', 'keydown', 'keyup', 'click', 'change', 'submit', 'focusout', 'contextmenu']) {
      this.addEventListener(t, (e) => this.despachar(e));
    }
    const url = new URL(location.href);
    const nivel = url.searchParams.get('nivel') ?? '';
    const sel = $<HTMLSelectElement>(this, 'select[data-dx="nivel"]');
    if (sel && nivel in NIVEL) sel.value = nivel;
    const falla = url.searchParams.get('falla');
    this.forzada = falla && /^[A-Za-z]\d{1,3}$/.test(falla) ? falla.toUpperCase() : null;
    this.nueva(url.searchParams.get('semilla'));
    this.dataset['listo'] = '';
  }

  disconnectedCallback(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  /* ---------------------------------------------------------------- eventos */

  private despachar(e: Event): void {
    const t = e.target;
    if (!(t instanceof Element)) return;
    const ctl = t.closest<HTMLElement>('[data-ctl]');
    const dx = t.closest<HTMLElement>('[data-dx]');
    switch (e.type) {
      case 'pointerdown': {
        const pe = e as PointerEvent;
        if (ctl?.dataset['ctl'] === 'pulsador' && pe.button === 0) {
          const dev = ctl.dataset['dev'] ?? '';
          this.ignorarClick.add(dev);
          if (this.retener) return;
          try {
            ctl.setPointerCapture(pe.pointerId);
          } catch {
            /* sin captura */
          }
          this.punteros.set(pe.pointerId, dev);
          this.presionar(dev);
          return;
        }
        const tp = t.closest<Element>('[data-tp], [data-lienzo="potencia"] [data-node]');
        if (tp) this.puntaClic(tp.getAttribute('data-tp') ?? tp.getAttribute('data-node') ?? '');
        return;
      }
      case 'pointerup':
      case 'pointercancel':
      case 'lostpointercapture': {
        const dev = this.punteros.get((e as PointerEvent).pointerId);
        if (dev !== undefined) {
          this.punteros.delete((e as PointerEvent).pointerId);
          this.soltar(dev);
        }
        return;
      }
      case 'contextmenu':
        if (ctl?.dataset['ctl'] === 'pulsador') e.preventDefault();
        return;
      case 'keydown':
      case 'keyup': {
        const ke = e as KeyboardEvent;
        if (ctl?.dataset['ctl'] !== 'pulsador' || (ke.key !== ' ' && ke.key !== 'Enter')) return;
        e.preventDefault();
        const dev = ctl.dataset['dev'] ?? '';
        if (this.retener) {
          if (e.type === 'keyup') this.alternarRetenido(dev);
        } else if (e.type === 'keydown' && !ke.repeat && !this.teclas.has(dev)) {
          this.teclas.add(dev);
          this.presionar(dev);
        } else if (e.type === 'keyup' && this.teclas.delete(dev)) this.soltar(dev);
        return;
      }
      case 'focusout': {
        const dev = ctl?.dataset['ctl'] === 'pulsador' ? (ctl.dataset['dev'] ?? '') : '';
        if (dev && this.teclas.delete(dev)) this.soltar(dev);
        return;
      }
      case 'submit':
        e.preventDefault();
        this.diagnosticar();
        return;
      case 'change':
        this.cambio(t, ctl, dx);
        return;
      case 'click':
        if (ctl) this.clicControl(ctl);
        else if (dx) this.clicDx(dx);
        return;
    }
  }

  private cambio(t: Element, ctl: HTMLElement | null, dx: HTMLElement | null): void {
    const c = ctl?.dataset['ctl'];
    const x = dx?.dataset['dx'];
    if (c === 'retener' && t instanceof HTMLInputElement) {
      this.retener = t.checked;
      if (!t.checked) for (const dev of [...this.b.inp.pressed]) this.soltar(dev);
      this.pintar();
    } else if (c === 'lenta' && t instanceof HTMLInputElement) {
      this.lenta = t.checked;
      this.registrar(t.checked ? 'Cámara lenta: el tiempo pasa 10 veces más despacio' : 'Cámara lenta desactivada');
    } else if (x === 'objetivo') this.llenarTipos();
    else if (x === 'nivel') {
      this.forzada = null;
      this.nueva(null);
    }
    else if (x === 'ver-tension' && t instanceof HTMLInputElement) {
      this.verTension = t.checked;
      this.pintar();
    } else if (x === 'modo-medida' || x === 'roja' || x === 'negra') this.pintarPuntas();
  }

  private clicControl(ctl: HTMLElement): void {
    const dev = ctl.dataset['dev'] ?? '';
    switch (ctl.dataset['ctl']) {
      case 'pulsador':
        if (this.ignorarClick.delete(dev) && !this.retener) return;
        if (this.retener) this.alternarRetenido(dev);
        else {
          if (this.b.inp.pressed.has(dev)) return;
          this.b.pulso(dev);
          this.registrar(`-${dev} pulsado y soltado`);
          this.asentado();
        }
        return;
      case 'interruptor':
        this.resultado(this.b.interruptor(!this.b.q1Cerrado));
        return;
      case 'rearmar':
        this.resultado(this.b.rearmar(dev));
        return;
      case 'reiniciar':
        this.b.reiniciarTablero();
        this.ultimoEvento = this.b.s.events[this.b.s.events.length - 1];
        this.registrar(`Tablero reiniciado: -${this.b.q} abierto, sin candado`);
        this.pintar();
        return;
      case 'limpiar-log':
        $(this, '[data-dx="log"]')?.replaceChildren();
        return;
    }
  }

  private clicDx(el: HTMLElement): void {
    switch (el.dataset['dx']) {
      case 'nueva':
        this.forzada = null;
        this.nueva(null);
        return;
      case 'medir':
        this.medir();
        return;
      case 'candado':
        this.resultado(this.b.colocarCandado());
        return;
      case 'verificar':
        this.resultado(this.b.verificarAusencia());
        return;
      case 'retirar':
        this.resultado(this.b.retirarCandado());
        return;
      case 'manual': {
        const dev = el.dataset['dev'] ?? '';
        this.resultado(this.b.accionarManual(dev, !this.b.manual.has(dev)));
        return;
      }
      case 'pista': {
        const p = this.b.pista();
        if (p) {
          texto($(this, '[data-dx="pista-texto"]'), `Pista: ${p}`);
          this.registrar(`Pista: ${p}`);
        }
        this.pintarPuntos();
        return;
      }
      case 'revelar':
        this.mostrarInforme(this.b.revelar());
        return;
    }
  }

  /** Muestra el mensaje de una operación (en la línea de estado si falló) y repinta. */
  private resultado(r: Resultado): void {
    if (r.mensaje) this.registrar(r.mensaje);
    if (!r.ok && r.mensaje) this.anunciar(r.mensaje);
    this.asentado();
  }

  /* ---------------------------------------------------------------- casos */

  private nueva(semillaUrl: string | null): void {
    const nivel = ($<HTMLSelectElement>(this, 'select[data-dx="nivel"]')?.value ?? '') as Nivel | '';
    const semilla = semillaUrl && /^[\w-]{1,40}$/.test(semillaUrl) ? semillaUrl : String(Math.floor(Math.random() * 1e6));
    const f = this.b.nueva({ semilla, nivel, fallaId: this.forzada });
    if (!f) return;
    const q = new URLSearchParams();
    q.set('semilla', semilla);
    if (nivel) q.set('nivel', nivel);
    if (this.forzada) q.set('falla', this.forzada);
    const url = new URL(location.href);
    url.search = q.toString();
    try {
      history.replaceState(history.state, '', url);
    } catch {
      /* sin history */
    }
    texto($(this, '[data-dx="sintoma"]'), f.sintoma);
    texto($(this, '[data-dx="semilla"]'), semilla);
    texto($(this, '[data-dx="nivel-actual"]'), NIVEL[f.nivel]);
    const enlace = $<HTMLAnchorElement>(this, 'a[data-dx="enlace"]');
    if (enlace) enlace.href = `${location.pathname}?${q.toString()}`;
    for (const k of ['resultado', 'pista-texto', 'aviso']) texto($(this, `[data-dx="${k}"]`), '');
    $(this, '[data-dx="resultado"]')?.replaceChildren();
    $(this, '[data-dx="cuaderno"]')?.replaceChildren();
    texto($(this, '[data-dx="lectura"]'), '—');
    const form = $<HTMLFormElement>(this, 'form[data-dx="form"]');
    form?.reset();
    this.llenarTipos();
    const rev = $(this, '[data-dx="revelar"]');
    if (rev) rev.hidden = true;
    const ver = $(this, '[data-dx="ver-tension-caja"]');
    if (ver) ver.hidden = true;
    const verInput = $<HTMLInputElement>(this, 'input[data-dx="ver-tension"]');
    if (verInput) verInput.checked = false;
    this.verTension = false;
    this.ultimoEvento = this.b.s.events[this.b.s.events.length - 1];
    this.registrar(`Nueva avería (nivel ${NIVEL[f.nivel]}, caso ${semilla}). El operador reporta: ${f.sintoma}`);
    this.pintar();
    this.pintarPuntas();
  }

  /* ---------------------------------------------------------------- pulsadores y tiempo */

  private presionar(dev: string): void {
    if (this.b.pulsar(dev)) {
      this.registrar(`-${dev} pulsado`);
      this.asentado();
    }
  }

  private soltar(dev: string): void {
    if (this.b.soltar(dev)) {
      this.registrar(`-${dev} soltado`);
      this.asentado();
    }
  }

  private alternarRetenido(dev: string): void {
    if (this.b.inp.pressed.has(dev)) this.soltar(dev);
    else this.presionar(dev);
  }

  private asentado(): void {
    this.pintar();
    this.arrancar();
  }

  private arrancar(): void {
    if (this.raf || !this.b.ocupado()) return;
    this.tPrev = performance.now();
    this.raf = requestAnimationFrame((t) => this.tick(t));
  }

  private tick(ahora: number): void {
    this.raf = 0;
    const dt = Math.min(Math.max(0, ahora - this.tPrev), 250) * (this.lenta ? 0.1 : 1);
    this.tPrev = ahora;
    this.b.avanzar(dt);
    this.pintar();
    if (this.b.ocupado()) this.raf = requestAnimationFrame((t) => this.tick(t));
  }

  /* ---------------------------------------------------------------- multímetro */

  private puntaClic(id: string): void {
    const cual = $<HTMLInputElement>(this, 'input[data-dx="clic-punta"]:checked')?.value === 'negra' ? 'negra' : 'roja';
    const sel = $<HTMLSelectElement>(this, `select[data-dx="${cual}"]`);
    if (!sel || ![...sel.options].some((o) => o.value === id)) return;
    sel.value = id;
    this.pintarPuntas();
  }

  private modoMedida(): ModoMedida {
    return $<HTMLInputElement>(this, 'input[data-dx="modo-medida"][value="ohmios"]')?.checked ? 'ohmios' : 'voltios';
  }

  private pintarPuntas(): void {
    const roja = $<HTMLSelectElement>(this, 'select[data-dx="roja"]')?.value ?? '';
    const negra = $<HTMLSelectElement>(this, 'select[data-dx="negra"]')?.value ?? '';
    for (const el of $$<Element>(this, '[data-tp]')) {
      const id = el.getAttribute('data-tp');
      alternar(el, 'sim-tp-roja', id === roja);
      alternar(el, 'sim-tp-negra', id === negra && id !== roja);
    }
    for (const el of $$<Element>(this, '[data-lienzo="potencia"] [data-node]')) {
      const id = el.getAttribute('data-node');
      alternar(el, 'dx-roja', id === roja);
      alternar(el, 'dx-negra', id === negra && id !== roja);
    }
    texto($(this, '[data-dx="unidad"]'), this.modoMedida() === 'ohmios' ? 'Ω' : 'V~');
  }

  private medir(): void {
    const roja = $<HTMLSelectElement>(this, 'select[data-dx="roja"]')?.value ?? '';
    const negra = $<HTMLSelectElement>(this, 'select[data-dx="negra"]')?.value ?? '';
    const loz = $<HTMLInputElement>(this, 'input[data-dx="loz"]')?.checked === true;
    const modo = this.modoMedida();
    const r = this.b.medir(roja, negra, modo, loz);
    texto($(this, '[data-dx="aviso"]'), r.aviso);
    texto($(this, '[data-dx="lectura"]'), r.medida?.lectura ?? '—');
    if (r.medida) {
      this.agregarMedida(r.medida);
      this.registrar(`${modo === 'ohmios' ? 'Óhmetro' : `Voltímetro${r.medida.loz ? ' (LoZ)' : ''}`} entre ${nombreCorto(roja)} y ${nombreCorto(negra)}: ${r.medida.lectura}`);
    } else if (r.aviso) this.registrar(r.aviso);
    this.pintarPuntos();
  }

  private agregarMedida(m: Medida): void {
    const lista = $(this, '[data-dx="cuaderno"]');
    if (!lista) return;
    const fn = m.modo === 'ohmios' ? 'Ω' : m.loz ? 'V~ LoZ' : 'V~';
    const li = nodo('li', [
      nodo('span', [`${m.n}.`], 'dx-n'),
      nodo('span', [`${nombreCorto(m.roja)} → ${nombreCorto(m.negra)}`], 'dx-pts'),
      nodo('strong', [m.lectura], 'dx-lect'),
      nodo('span', [`${fn} · ${textoInstantanea(m.en)}${m.repetida ? ' · repetida' : ''}`], 'dx-sit'),
    ]);
    li.dataset['n'] = String(m.n);
    lista.append(li);
  }

  /* ---------------------------------------------------------------- diagnóstico */

  private llenarTipos(): void {
    const obj = $<HTMLSelectElement>(this, 'select[data-dx="objetivo"]');
    const tipos = $<HTMLSelectElement>(this, 'select[data-dx="tipo"]');
    if (!obj || !tipos) return;
    const o = this.cfg.opciones.find((x) => x.valor === obj.value);
    tipos.replaceChildren(
      new Option(o ? 'Elige el modo de falla…' : 'Elige primero el elemento…', ''),
      ...(o?.tipos ?? []).map((t) => new Option(NOMBRE_FALLA[t], t)),
    );
  }

  private diagnosticar(): void {
    const obj = $<HTMLSelectElement>(this, 'select[data-dx="objetivo"]')?.value ?? '';
    const tipo = ($<HTMLSelectElement>(this, 'select[data-dx="tipo"]')?.value ?? '') as FaultKind | '';
    const v = this.b.diagnosticar(obj, tipo);
    const res = $(this, '[data-dx="resultado"]');
    if (v.tipo === 'correcto') {
      this.mostrarInforme(v.informe);
      return;
    }
    if (res) res.replaceChildren(nodo('p', [v.mensaje]));
    if (v.tipo === 'elemento' || v.tipo === 'incorrecto') {
      const o = this.cfg.opciones.find((x) => x.valor === obj);
      this.registrar(`Diagnóstico descartado: ${o && tipo ? describirFalla(o.objetivo, tipo) : obj}`);
      const rev = $(this, '[data-dx="revelar"]');
      if (rev) rev.hidden = false;
    }
    this.pintarPuntos();
  }

  private mostrarInforme(inf: Informe): void {
    const res = $(this, '[data-dx="resultado"]');
    const f = inf.falla;
    if (res) {
      const cab = inf.acierto ? (inf.equivalente ? 'Correcto: diagnóstico equivalente. ' : '¡Correcto! ') : 'Solución: ';
      const partes: Node[] = [nodo('p', [nodo('strong', [cab]), `${describirFalla(f.objetivo, f.tipo)} (${f.id}). ${f.explicacion}`])];
      if (inf.equivalente) {
        partes.push(nodo('p', ['Lo que elegiste no se distingue de la avería real midiendo: en el tablero lo confirmarías al revisar la pieza o el borne.']));
      }
      if (f.medicionClave) partes.push(nodo('p', [nodo('strong', ['Medición clave: ']), f.medicionClave]));
      if (inf.ruta.length) {
        const filas = inf.ruta.map((p, i) => {
          const que = p.paso.modo === 'ohmios' ? 'Resistencia' : `Tensión${p.paso.loz ? ' (LoZ)' : ''}`;
          return nodo('tr', [
            nodo('td', [String(i + 1)]),
            nodo('td', [nodo('span', [`${que} entre ${nombreCorto(p.paso.roja)} y ${nombreCorto(p.paso.negra)}, ${p.situacion}.`]), nodo('span', [p.paso.porque], 'dx-porque')]),
            nodo('td', [nodo('strong', [p.lectura])]),
            nodo('td', [p.tuya ? `✓ n.º ${p.tuya}` : '—']),
          ]);
        });
        const cap = nodo('caption', ['Ruta de un técnico con experiencia']);
        const cabeza = nodo('thead', [nodo('tr', ['Paso', 'Qué mide', 'Lectura', 'Tú'].map((h) => {
          const th = nodo('th', [h]);
          th.scope = 'col';
          return th;
        }))]);
        const tabla = nodo('table', [cap, cabeza, nodo('tbody', filas)], 'dx-ruta');
        partes.push(nodo('div', [tabla], 'dx-ruta-caja'));
      }
      const hechos = inf.ruta.filter((p) => p.tuya !== null).length;
      partes.push(
        nodo('p', [
          `Hiciste ${inf.mediciones} medicion${inf.mediciones === 1 ? '' : 'es'}${inf.repetidas ? ` (${inf.repetidas} repetida${inf.repetidas === 1 ? '' : 's'})` : ''} y cumpliste ${hechos} de ${inf.expertas} pasos de la ruta, que usa ${inf.expertas} medicion${inf.expertas === 1 ? '' : 'es'}. `,
          nodo('strong', [`Puntuación: ${inf.puntos}/100.`]),
        ]),
      );
      if (inf.descuentos.length && inf.acierto) partes.push(nodo('ul', inf.descuentos.map((d) => nodo('li', [`${d.motivo}: −${d.puntos}`])), 'dx-descuentos'));
      res.replaceChildren(...partes);
    }
    const rev = $(this, '[data-dx="revelar"]');
    if (rev) rev.hidden = true;
    const ver = $(this, '[data-dx="ver-tension-caja"]');
    if (ver) ver.hidden = false;
    this.visita.casos++;
    if (inf.acierto) this.visita.aciertos++;
    this.visita.suma += inf.puntos;
    texto(
      $(this, '[data-dx="sesion"]'),
      `Casos resueltos en esta visita: ${this.visita.aciertos} de ${this.visita.casos} · promedio ${Math.round(this.visita.suma / this.visita.casos)}/100`,
    );
    this.registrar(inf.acierto ? `Diagnóstico correcto: ${describirFalla(f.objetivo, f.tipo)} (${inf.puntos}/100)` : `Solución revelada: ${describirFalla(f.objetivo, f.tipo)}`);
    this.pintarPuntos();
    window.dispatchEvent(new CustomEvent('progreso:diagnostico', { detail: { simulador: this.cfg.id, acierto: inf.acierto } }));
  }

  /* ---------------------------------------------------------------- pintar */

  private pintar(): void {
    const vw = this.b.vista();
    this.volcarEventos();
    this.pintarMando(vw);
    this.pintarPotencia(vw);
    this.pintarEstado(vw);
    this.pintarControles(vw);
    this.pintarLoto();
    this.pintarMotor(vw);
    this.pintarPuntos();
    texto($(this, '[data-dx-reloj]'), `t = ${tiempoTexto(this.b.s.t)}`);
  }

  private pintarMando(vw: VistaSim): void {
    const vivos: ReadonlySet<string> = this.verTension && this.b.resuelto ? vw.liveNodes : new Set();
    const lienzo = $(this, '[data-lienzo="mando"]');
    if (!lienzo) return;
    for (const el of $$<Element>(lienzo, '[data-node]:not([data-tp])')) alternar(el, 'is-live', vivos.has(el.getAttribute('data-node') ?? ''));
    for (const el of $$<Element>(lienzo, '[data-el]')) {
      if (el.classList.contains('iec-hilo')) continue;
      const id = el.getAttribute('data-el') ?? '';
      const a = vivos.has(el.getAttribute('data-a') ?? '');
      const z = vivos.has(el.getAttribute('data-b') ?? '');
      const pasa = a && z && vw.conducen.has(id);
      alternar(el, 'is-actuated', this.accionadoVisible(id, vw));
      alternar(el, 'is-live', pasa);
      alternar(el, 'is-live-a', !pasa && a);
      alternar(el, 'is-live-b', !pasa && z);
    }
    for (const el of $$<Element>(lienzo, '[data-load]')) {
      const id = el.getAttribute('data-load') ?? '';
      const on = vw.energized.has(id);
      alternar(el, 'is-on', on);
      alternar(el, 'is-live-a', !on && vivos.has(el.getAttribute('data-a') ?? ''));
    }
  }

  /**
   * Posición dibujada de un contacto: la que deduce quien mira el tablero (botón hundido, contactor
   * atraído, relé disparado), no la conducción real. Así el dibujo no delata un contacto trabado o
   * abierto por dentro. Los auxiliares de un contactor siguen a la bobina (modelo didáctico).
   */
  private accionadoVisible(id: string, vw: VistaSim): boolean {
    const dev = id.split(':')[0] ?? id;
    const k = this.cfg.principal.devices[dev]?.kind;
    if (k === 'pulsador') return this.b.hundidos().has(dev);
    if (k === 'contactor') return this.b.s.coils[dev] === true || this.b.manual.has(dev);
    if (k === 'rele-termico') return vw.disparados.has(dev);
    return vw.actuated.has(id);
  }

  private pintarPotencia(vw: VistaSim): void {
    const lienzo = $(this, '[data-lienzo="potencia"]');
    if (!lienzo) return;
    const q = this.b.q;
    const qCerrado = this.b.q1Cerrado && !vw.disparados.has(q);
    for (const el of $$<Element>(lienzo, '[data-el]')) {
      const id = el.getAttribute('data-el') ?? '';
      const dev = id.split(':')[0] ?? id;
      if (!/^[^:]+:\d-\d$/.test(id)) continue;
      const cerrado = dev === q ? qCerrado : this.b.s.coils[dev] === true || this.b.manual.has(dev) || contactorRetenido(this.b.faults, dev);
      alternar(el, 'is-actuated', cerrado && this.cfg.principal.devices[dev]?.kind !== 'rele-termico');
    }
    const gira = !!vw.potencia && EN_MARCHA.has(vw.potencia.etapa);
    for (const el of $$<Element>(lienzo, '[data-load]')) alternar(el, 'is-on', gira);
  }

  private pintarEstado(vw: VistaSim): void {
    const b = this.b;
    const partes: string[] = [];
    let tono: 'parado' | 'marcha' | 'falla' | 'aviso' = 'parado';
    if (!b.q1Cerrado) partes.push(`-${b.q} abierto: el tablero no tiene tensión${b.candado ? ' (candado y etiqueta colocados)' : ''}`);
    const pot = vw.potencia;
    if (pot) {
      if (pot.etapa === 'dos-fases') {
        partes.push('Motor -M1 zumbando, casi sin girar');
        tono = 'falla';
      } else if (EN_MARCHA.has(pot.etapa)) {
        partes.push('Motor -M1 en marcha');
        tono = 'marcha';
      } else partes.push(Math.abs(pot.velocidad) > 0.02 ? 'Motor -M1 parando por inercia' : 'Motor -M1 detenido');
    }
    const lamparas = this.cfg.principal.loads.filter((l) => l.kind === 'lamp');
    const encendidas = lamparas.filter((l) => vw.energized.has(l.id)).map((l) => `-${l.dev}${b.n.devices[l.dev]?.label ? ` «${b.n.devices[l.dev]?.label}»` : ''}`);
    partes.push(encendidas.length ? `Encendida${encendidas.length > 1 ? 's' : ''}: ${encendidas.join(', ')}` : 'Lámparas apagadas');
    for (const t of vw.disparados) {
      if (t !== b.q) {
        partes.push(`-${t} disparado`);
        tono = 'falla';
      }
    }
    const hundidos = [...b.hundidos()].filter((d) => !b.inp.pressed.has(d));
    if (hundidos.length) partes.push(`${hundidos.map((d) => `-${d}`).join(', ')} se ve hundido`);
    const anuncio = this.anuncio && performance.now() < this.anuncio.hasta ? this.anuncio.texto : null;
    texto($(this, '[data-dx-estado]'), anuncio ?? `${partes.join('. ')}.`);
    this.dataset['estado'] = tono;
    const ind = $(this, '[data-dx="indicadores"]');
    if (ind) {
      const filas: [string, string][] = [];
      for (const l of lamparas) {
        const d = b.n.devices[l.dev];
        filas.push([`-${l.dev}${d?.label ? ` «${d.label}»` : ''}${d?.color ? ` (${d.color === 'ambar' ? 'ámbar' : d.color})` : ''}`, vw.energized.has(l.id) ? 'encendida' : 'apagada']);
      }
      for (const k of this.cfg.principal.loads.filter((l) => l.kind === 'coil')) {
        const atraido = b.s.coils[k.dev] === true || contactorRetenido(b.faults, k.dev) || b.manual.has(k.dev);
        filas.push([`-${k.dev} (contactor)`, atraido ? (b.manual.has(k.dev) ? 'accionado a mano' : 'portacontactos atraído') : 'en reposo']);
      }
      for (const [tag, d] of Object.entries(this.cfg.principal.devices)) {
        if (d.kind === 'rele-termico') filas.push([`-${tag} (relé térmico)`, vw.disparados.has(tag) ? 'disparado' : 'normal']);
      }
      const html = filas.map(([a, z]) => `${a}|${z}`).join('\n');
      if (ind.dataset['firma'] !== html) {
        ind.dataset['firma'] = html;
        ind.replaceChildren(...filas.map(([a, z]) => nodo('li', [nodo('span', [a]), nodo('strong', [z])], z === 'encendida' || z === 'portacontactos atraído' ? 'is-on' : z === 'disparado' ? 'is-falla' : '')));
      }
    }
  }

  private pintarControles(vw: VistaSim): void {
    const hundidos = this.b.hundidos();
    for (const btn of $$(this, '[data-ctl="pulsador"]')) {
      const on = hundidos.has(btn.dataset['dev'] ?? '');
      alternar(btn, 'is-pulsado', on);
      if (this.retener) btn.setAttribute('aria-pressed', String(on));
      else btn.removeAttribute('aria-pressed');
    }
    for (const btn of $$(this, '[data-ctl="interruptor"]')) {
      const cerrado = this.b.q1Cerrado;
      btn.setAttribute('aria-pressed', String(cerrado));
      texto($(btn, '[data-pos]'), cerrado ? 'I' : '0');
      btn.setAttribute('aria-disabled', String(!cerrado && this.b.candado));
    }
    for (const btn of $$(this, '[data-ctl="rearmar"]')) btn.setAttribute('aria-disabled', String(!vw.disparados.has(btn.dataset['dev'] ?? '')));
  }

  private pintarLoto(): void {
    const b = this.b;
    const marcas: [string, boolean][] = [
      ['abrir', !b.q1Cerrado],
      ['candado', b.candado],
      ['verificar', b.verificado],
    ];
    for (const [k, ok] of marcas) {
      const li = $(this, `[data-loto="${k}"]`);
      if (!li) continue;
      li.dataset['ok'] = String(ok);
      texto($(li, '[data-loto-estado]'), ok ? 'hecho' : 'pendiente');
    }
    const retirar = $(this, '[data-dx="retirar"]');
    if (retirar) retirar.hidden = !b.candado;
    for (const m of $$(this, '[data-dx="manual"]')) {
      const dev = m.dataset['dev'] ?? '';
      m.setAttribute('aria-disabled', String(!(b.candado && b.verificado)));
      m.setAttribute('aria-pressed', String(b.manual.has(dev)));
    }
  }

  private pintarMotor(vw: VistaSim): void {
    const caja = $(this, '[data-dx-motor]');
    const pot = vw.potencia;
    if (!caja || !pot) return;
    const ahora = performance.now();
    const vel = pot.velocidad;
    const aspas = $<SVGGElement>(caja, '[data-aspas]');
    if (aspas && !this.reducido) {
      const dt = Math.min(100, ahora - (this.tAngulo || ahora));
      this.angulo = (this.angulo + vel * 0.9 * dt) % 360;
      aspas.style.transform = `rotate(${this.angulo.toFixed(1)}deg)`;
    }
    this.tAngulo = ahora;
    caja.dataset['giro'] = Math.abs(vel) > 0.02 ? 'horario' : 'parado';
    caja.dataset['etapa'] = pot.etapa;
    const estado = pot.etapa === 'dos-fases' ? 'zumba en dos fases' : EN_MARCHA.has(pot.etapa) ? 'en marcha' : Math.abs(vel) > 0.02 ? 'parando' : 'detenido';
    texto($(caja, '[data-motor-estado]'), `-M1 ${estado}`);
    texto($(caja, '[data-motor-rpm]'), `${Math.round(Math.abs(vel) * 1800)} r/min`);
    texto($(caja, '[data-motor-ruido]'), pot.etapa === 'dos-fases' ? 'zumbido fuerte' : EN_MARCHA.has(pot.etapa) ? 'ruido normal' : 'sin ruido');
  }

  private pintarPuntos(): void {
    texto($(this, '[data-dx="n"]'), String(this.b.medidas.length));
    texto($(this, '[data-dx="puntos"]'), String(this.b.puntos));
  }

  /* ---------------------------------------------------------------- registro */

  private volcarEventos(): void {
    const evs = this.b.s.events;
    const i = this.ultimoEvento ? evs.lastIndexOf(this.ultimoEvento) : -1;
    const nuevos = evs.slice(i + 1);
    if (!nuevos.length) return;
    this.ultimoEvento = evs[evs.length - 1];
    for (const e of nuevos) {
      const t = this.textoEvento(e);
      if (t) this.registrar(t, e.t, e.tipo);
    }
  }

  /** El registro cuenta lo que se ve y se oye, no la causa: eso hay que medirlo. */
  private textoEvento(e: SimEvent): string | null {
    if (/falla inyectada/i.test(e.texto)) return null;
    const motor = this.cfg.principal.power ? 'M1' : null;
    if (e.tipo === 'aviso' && e.dev && e.dev === motor) return /dos fases/i.test(e.texto) ? `-${motor} zumba fuerte y casi no gira` : null;
    if (e.tipo === 'dispara') return e.texto.replace(/ (?:por|sin) .*$/, '');
    return e.texto;
  }

  private registrar(t: string, ms = this.b?.s?.t ?? 0, tipo = 'info'): void {
    const log = $(this, '[data-dx="log"]');
    if (!log) return;
    const li = nodo('li', [nodo('span', [`${tiempoTexto(ms)} — `], 'sim-log-t'), t]);
    li.dataset['tipo'] = tipo;
    log.prepend(li);
    while (log.childElementCount > MAX_LOG) log.lastElementChild?.remove();
  }

  private anunciar(t: string): void {
    this.anuncio = { texto: t, hasta: performance.now() + 4000 };
    texto($(this, '[data-dx-estado]'), t);
    window.setTimeout(() => this.pintar(), 4050);
  }
}

if (!customElements.get('sim-diagnostico')) customElements.define('sim-diagnostico', SimDiagnostico);
