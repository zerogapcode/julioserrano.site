/**
 * HTML de SIM-08 «ladder-plc» (lo inserta src/components/sim/personalizados/ladder-plc/Simulador.astro).
 * Puro: se puede llamar desde Node (pruebas y vista previa). El navegador solo alterna clases y textos
 * (custom element <plc-sim>, plc-element.ts). Reutiliza las clases de sim.css (botones, estado, registro…)
 * y de iec.css (estados de los esquemas).
 *
 *   construirSimulador(op) → { html, avisos }
 *   RELES_DSL              → esquema de relés equivalente (lenguaje ```esquema```)
 */
import { renderEsquema, textoErrores } from '../../ladder/index.ts';
import { svgCableado, svgLadder } from './dibujo.ts';
import { APARATO, ENTRADAS, FASES, NOMBRE_FASE, SALIDAS, bornesEntrada, borneSalida, crearPlc, describirFalla, validarFalla } from './motor.ts';
import type { PasoEscenario } from './escenarios.ts';

/** Arranque directo con retención cableado con relés: la referencia que el programa reemplaza. */
export const RELES_DSL = `titulo: Esquema de relés equivalente
alimentacion: 120 V CA, F3
F3 = fusible
F2 = rele-termico
S1 = pulsador "Paro"
S2 = pulsador "Marcha"
K1 = contactor
H1 = lampara verde "Marcha"
H2 = lampara ambar "Falla"
via: F2[95-96] S1[11-12] ( S2[13-14] | K1[13-14] ) K1
via: K1[43-44] H1
via: F2[97-98] H2
`;

export type NivelFalla = 'basico' | 'intermedio' | 'avanzado';

export interface FallaEntradaPlc {
  id: string;
  nivel: NivelFalla;
  tipo: string;
  objetivo: string;
  sintoma: string;
  explicacion: string;
  medicionClave?: string | undefined;
}

export interface EscenarioPlc {
  id: string;
  titulo: string;
  pasos: PasoEscenario[];
}

export interface FallaCliente {
  id: string;
  nivel: NivelFalla;
  tipo: string;
  objetivo: string;
  nombre: string;
  sintoma: string;
  explicacion: string;
}

/** Datos que viajan al navegador en <script type="application/json" data-plc-datos>. */
export interface ConfigPlc {
  id: string;
  compacto: boolean;
  fallas: FallaCliente[];
  escenarios: EscenarioPlc[];
}

export interface OpcionesSimulador {
  /** Slug del simulador. */
  id: string;
  /** Id único del elemento en la página. */
  uid?: string;
  codigo: string;
  titulo: string;
  compacto?: boolean;
  fallas?: readonly FallaEntradaPlc[];
  escenarios?: readonly EscenarioPlc[];
}

const ESC: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (t: string): string => t.replace(/[&<>"']/g, (c) => ESC[c] ?? c);

const NIVEL: Readonly<Record<NivelFalla, string>> = { basico: 'básico', intermedio: 'intermedio', avanzado: 'avanzado' };

/** Ventilador del motor (mismo dibujo que SimPanel). */
const VENTILADOR = `<svg class="sim-vent" viewBox="-44 -44 88 88" aria-hidden="true" focusable="false"><circle class="sim-vent-caja" r="34"/><g class="sim-vent-aspas plc-aspas"><path d="M0 -6C7 -12 9 -26 0 -30C-7 -26 -7 -12 0 -6Z"/><path d="M0 -6C7 -12 9 -26 0 -30C-7 -26 -7 -12 0 -6Z" transform="rotate(120)"/><path d="M0 -6C7 -12 9 -26 0 -30C-7 -26 -7 -12 0 -6Z" transform="rotate(240)"/></g><circle class="sim-vent-eje" r="5"/><path class="sim-vent-flecha sim-vent-h" d="M28 -28A40 40 0 0 1 40 0M40 0l-6 -8M40 0l6 -7"/></svg>`;

/** Equivalencias entre el esquema de relés y el programa (tabla de 3 columnas). */
export const EQUIVALENCIAS: readonly [string, string, string][] = [
  ['-F2 95-96 (NC), en serie', 'Entrada %IX0.2', 'Contacto NA | | en el renglón 1'],
  ['-S1 11-12 (NC), en serie', 'Entrada %IX0.0', 'Contacto NA | | en el renglón 1'],
  ['-S2 13-14 (NA), en paralelo', 'Entrada %IX0.1', 'Contacto NA | | en el renglón 1'],
  ['-K1 13-14, retención', 'No se cablea', 'Contacto NA | | de %QX0.0 en paralelo con %IX0.1'],
  ['Bobina de -K1 (A1-A2)', 'Salida %QX0.0', 'Bobina ( ) %QX0.0'],
  ['-K1 43-44 y -H1', 'Salida %QX0.1', 'Renglón 2: %QX0.0 | | → ( %QX0.1 )'],
  ['-F2 97-98 y -H2', 'Salida %QX0.2', 'Renglón 3: %IX0.2 |/| → ( %QX0.2 )'],
];

function filaImagen(dir: string, entrada: boolean, borne: boolean, imagen: boolean): string {
  const b = entrada ? (borne ? '24 V' : '0 V') : borne ? '120 V' : '0 V';
  return `<tr data-fila="${dir}"><th scope="row">${dir}</th><td>${esc(APARATO[dir as keyof typeof APARATO] ?? '')}</td><td data-borne>${b}</td><td data-imagen>${imagen ? '1' : '0'}</td></tr>`;
}

/** Texto de estado inicial (el mismo que compone el cliente en reposo). */
export const ESTADO_INICIAL = 'PLC en RUN, ejecución continua. -M1 detenido; lámparas apagadas.';

export interface ResultadoSimulador {
  html: string;
  /** Avisos del esquema de relés (no impiden dibujar). */
  avisos: string[];
}

/** HTML completo del simulador. Lanza si el esquema de relés no es válido o una falla no existe. */
export function construirSimulador(op: OpcionesSimulador): ResultadoSimulador {
  const compacto = op.compacto ?? false;
  const uid = op.uid ?? `sim-${op.id}${compacto ? '-c' : ''}`;
  const st = crearPlc();
  const rel = renderEsquema(RELES_DSL, { id: `${uid}-rel`, tituloPorDefecto: 'Esquema de relés equivalente' });
  if (rel.errores.length) throw new Error(`SIM-08: el esquema de relés no es válido — ${textoErrores(rel.errores)}`);
  const ld = svgLadder({ id: uid, estado: st });
  const io = svgCableado({ id: uid, estado: st });

  const fallas: FallaCliente[] = (op.fallas ?? []).map((f) => {
    const err = validarFalla(f.objetivo, f.tipo);
    if (err) throw new Error(`SIM-08: falla ${f.id} — ${err}`);
    return { id: f.id, nivel: f.nivel, tipo: f.tipo, objetivo: f.objetivo, nombre: describirFalla(f.objetivo, f.tipo), sintoma: f.sintoma, explicacion: f.explicacion };
  });
  const escenarios = compacto ? [] : [...(op.escenarios ?? [])];
  const config: ConfigPlc = { id: op.id, compacto, fallas: compacto ? [] : fallas, escenarios };
  const json = JSON.stringify(config).replace(/</g, '\\u003c');

  const lienzo = (svg: string, etiqueta: string, area: string) =>
    `<section class="sim-lienzo plc-lienzo" data-lienzo="${area}" tabindex="0" aria-label="${esc(etiqueta)}">${svg}</section>`;
  const desc = (lineas: string[], resumen = 'Descripción del esquema') =>
    `<details class="sim-desc"><summary>${resumen}</summary><ul>${lineas.map((l) => `<li>${esc(l)}</li>`).join('')}</ul></details>`;

  const panelLadder = `<div class="plc-panel" data-area="ladder"><span class="sim-grupo-tit" id="${uid}-t-ld">Programa ladder del PLC (IEC 61131-3)</span>${lienzo(ld.svg, 'Programa ladder del PLC', 'ladder')}${desc(ld.lineas, 'Descripción del programa')}</div>`;
  const panelReles = `<div class="plc-panel" data-area="reles"><span class="sim-grupo-tit">Esquema de relés equivalente (en reposo)</span>${lienzo(rel.svg, 'Esquema de relés equivalente', 'reles')}${desc(rel.lineasDescripcion)}</div>`;
  const panelIo = `<div class="plc-panel" data-area="cableado"><span class="sim-grupo-tit">Cableado de entradas y salidas</span>${lienzo(io.svg, 'Cableado de entradas y salidas del PLC', 'cableado')}${desc(io.lineas)}</div>`;

  const boton = (dev: string, rotulo: string, rol: string) =>
    `<button type="button" class="sim-btn sim-pb" data-ctl="pulsador" data-dev="${dev}" data-rol="${rol}"><span class="sim-led" aria-hidden="true"></span><span>${rotulo}</span><span class="sim-tag">-${dev}</span></button>`;
  const mando = `<div class="plc-mando" data-area="mando">
<p class="sim-estado" role="status" aria-live="polite"><span class="sim-estado-punto" aria-hidden="true"></span><span data-estado-texto>${ESTADO_INICIAL}</span></p>
<div class="sim-grupo" role="group" aria-labelledby="${uid}-g-mando"><span class="sim-grupo-tit" id="${uid}-g-mando">Mando</span><div class="sim-botones">${boton('S2', 'Marcha', 'marcha')}${boton('S1', 'Paro', 'paro')}</div>
${compacto ? '' : `<p class="sim-nota" data-nota-retener hidden>En paso a paso, cada toque deja el pulsador pulsado o lo suelta.</p>`}</div>
</div>`;

  const ciclo = `<div class="plc-ciclo" data-area="ciclo" role="group" aria-labelledby="${uid}-g-ciclo">
<span class="sim-grupo-tit" id="${uid}-g-ciclo">Ciclo de barrido</span>
<ol class="plc-fases">${FASES.map((f, i) => `<li data-fase="${i}"${i === 0 ? ' aria-current="step"' : ''}><span class="plc-fase-n" aria-hidden="true">${i + 1}</span> ${NOMBRE_FASE[f]}</li>`).join('')}</ol>
<div class="sim-botones"><button type="button" class="sim-btn sim-btn-pri" data-ctl="paso" aria-disabled="true">Siguiente fase</button><button type="button" class="sim-btn sim-btn-sec" data-ctl="ciclo" aria-disabled="true">Terminar el ciclo</button></div>
<p class="plc-ciclo-txt" data-ciclo-texto aria-live="off">Ciclo continuo: unas 100 veces por segundo (ciclo de 10 ms). Ciclos completos: <span data-ciclos>0</span>.</p>
</div>`;

  const opcionesFalla = fallas.map((f) => `<option value="${esc(f.id)}">${esc(f.id)} · ${esc(f.nombre)} (${NIVEL[f.nivel]})</option>`).join('');
  const lateral = `<div class="sim-lateral plc-lateral" data-area="lateral">
<div class="sim-motor" data-motor data-giro="parado">${VENTILADOR}<div class="sim-motor-datos"><p class="sim-motor-estado" data-motor-estado>-M1 detenido</p><p class="sim-motor-sub" data-motor-sub>-K1 sin tensión · -H1 apagada · -H2 apagada</p><p class="sim-nota">Modelo didáctico, valores aproximados.</p></div></div>
<div class="sim-grupo" role="group" aria-labelledby="${uid}-g-plc"><span class="sim-grupo-tit" id="${uid}-g-plc">PLC -A1</span><div class="sim-botones">
<button type="button" class="sim-btn sim-sw" data-ctl="run" aria-pressed="true"><span>Selector RUN/STOP</span><span class="sim-pos" data-pos aria-hidden="true">RUN</span></button>
<button type="button" class="sim-btn sim-sw" data-ctl="red" aria-pressed="false">Corte de red</button>
</div></div>
<div class="sim-grupo" role="group" aria-labelledby="${uid}-g-cab"><span class="sim-grupo-tit" id="${uid}-g-cab">Cableado y programa</span>
<label class="sim-check"><input type="checkbox" data-ctl="cablear"> Cablear -S1 con su contacto NA (13-14)</label>
<p class="sim-nota">Al cambiar el cableado, el programa se adapta para que la máquina siga funcionando.</p>
<div class="sim-botones"><button type="button" class="sim-btn sim-btn-sec plc-instr" data-ctl="instr" aria-pressed="false">Instrucción de %IX0.0: <span data-instr-texto>contacto NA | |</span></button></div>
</div>
<div class="sim-grupo" role="group" aria-labelledby="${uid}-g-falla"><span class="sim-grupo-tit" id="${uid}-g-falla">Carga y fallas</span><div class="sim-botones">
<button type="button" class="sim-btn sim-sw sim-btn-falla" data-ctl="sobrecarga" aria-pressed="false"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.01"/></svg><span>Sobrecarga</span></button>
<button type="button" class="sim-btn" data-ctl="rearmar" aria-disabled="true">Rearmar -F2</button>
</div>
<div class="sim-indicador" data-calor data-nivel="normal"><span class="sim-indicador-tit">Relé térmico -F2:</span> <span data-valor>frío</span><span class="sim-medida" aria-hidden="true"><span class="sim-medida-barra" data-barra></span></span></div>
${fallas.length ? `<label class="sim-campo plc-falla"><span>Falla</span><select data-ctl="falla"><option value="">Sin falla</option>${opcionesFalla}</select></label>
<p class="sim-nota" data-falla-texto hidden></p>` : ''}
</div>
<div class="sim-grupo" role="group" aria-labelledby="${uid}-g-img"><span class="sim-grupo-tit" id="${uid}-g-img">Imagen de proceso</span>
<section class="sim-tabla-caja" tabindex="0" aria-label="Bornes del PLC"><table class="sim-tabla plc-tabla"><caption class="visually-hidden">Bornes del PLC e imagen de proceso de entradas y salidas</caption>
<thead><tr><th scope="col">Dirección</th><th scope="col">Aparato</th><th scope="col">Borne</th><th scope="col">Imagen</th></tr></thead>
<tbody>${ENTRADAS.map((d, i) => filaImagen(d, true, bornesEntrada(st)[i] ?? false, st.imgE[i] ?? false)).join('')}${SALIDAS.map((d, i) => filaImagen(d, false, borneSalida(st, i), st.imgS[i] ?? false)).join('')}</tbody></table></section>
<p class="sim-nota">«Borne»: lo que hay en el borne ahora (lo muestra el LED). «Imagen»: lo que el programa ve o escribe en este ciclo.</p>
</div>
<div class="sim-grupo sim-ajustes">
<label class="sim-check"><input type="checkbox" data-ctl="retener"> Mantener pulsado con un clic (para pulsar dos botones a la vez)</label>
<button type="button" class="sim-btn sim-btn-sec" data-ctl="reiniciar">Reiniciar</button>
</div>
</div>`;

  const barra = compacto
    ? ''
    : `<div class="sim-barra">
${escenarios.length ? `<fieldset class="sim-opciones"><legend>Modo</legend><label class="sim-radio"><input type="radio" name="${uid}-modo" value="libre" data-ctl="modo" checked> Libre</label><label class="sim-radio"><input type="radio" name="${uid}-modo" value="guiado" data-ctl="modo"> Guiado</label></fieldset>` : ''}
<fieldset class="sim-opciones"><legend>Ejecución del PLC</legend>
<label class="sim-radio"><input type="radio" name="${uid}-ej" value="continua" data-ctl="ejecucion" checked> Continua</label>
<label class="sim-radio"><input type="radio" name="${uid}-ej" value="lenta" data-ctl="ejecucion"> Lenta (0,8 s por fase)</label>
<label class="sim-radio"><input type="radio" name="${uid}-ej" value="paso" data-ctl="ejecucion"> Paso a paso</label>
</fieldset>
</div>`;

  const guia = escenarios.length
    ? `<section class="sim-modo-panel" data-panel-modo="guiado" aria-labelledby="${uid}-guia-t" hidden>
<div class="sim-panel-cab"><span class="sim-grupo-tit" id="${uid}-guia-t">Práctica guiada</span>
<label class="sim-campo"><span>Escenario</span><select data-ctl="escenario">${escenarios.map((e, i) => `<option value="${i}">${esc(e.titulo)}</option>`).join('')}</select></label>
<button type="button" class="sim-btn sim-btn-sec" data-ctl="reiniciar-guia">Empezar de nuevo</button></div>
<p class="sim-guia-msg" aria-live="polite" data-guia-msg></p>
<ol class="sim-pasos" data-guia-pasos></ol>
</section>`
    : '';

  const detalles = `<div class="sim-detalles">
<details class="sim-det" open><summary>Equivalencias: relés y PLC</summary><section class="sim-tabla-caja" tabindex="0" aria-label="Equivalencias entre relés y PLC"><table class="sim-tabla"><caption class="visually-hidden">Cada elemento del esquema de relés y su equivalente en el PLC</caption>
<thead><tr><th scope="col">Esquema de relés</th><th scope="col">PLC</th><th scope="col">Programa</th></tr></thead>
<tbody>${EQUIVALENCIAS.map(([a, b, c]) => `<tr><th scope="row">${esc(a)}</th><td>${esc(b)}</td><td>${esc(c)}</td></tr>`).join('')}</tbody></table></section></details>
<details class="sim-det" open><summary>Registro de eventos</summary><section class="sim-log-caja" tabindex="0" aria-label="Registro de eventos"><ol class="sim-log" data-sim-log></ol></section><button type="button" class="sim-btn sim-btn-sec" data-ctl="limpiar-log">Limpiar registro</button></details>
</div>`;

  const cab = `<div class="sim-cab"><span class="sim-cab-tit">${esc(op.codigo)} · ${esc(op.titulo)}</span><span class="sim-cab-meta"><span data-reloj>t = 00:00,0</span> · IEC 61131-3 · IEC 60617 · modelo didáctico</span></div>`;

  const cuerpo = compacto
    ? `<div class="plc-cuerpo">${panelLadder}${mando}</div>`
    : `<div class="plc-cuerpo">
<div class="plc-fila plc-fila-1">${panelReles}${panelLadder}</div>
<div class="plc-fila plc-fila-2">${mando}${ciclo}</div>
<div class="plc-fila plc-fila-3">${panelIo}${lateral}</div>
</div>${guia}${detalles}`;

  const html = `<plc-sim class="sim plc${compacto ? ' sim-compacto' : ''}" id="${uid}" data-sim="${esc(op.id)}" data-estado="parado" data-modo="libre" data-ejecucion="continua" data-s1="nc" data-instr="na" data-fase="0">
${cab}
${barra}
${cuerpo}
<noscript><p class="sim-nojs">Activa JavaScript para usar el simulador. Mientras tanto puedes estudiar el programa, el cableado y su descripción.</p></noscript>
<script type="application/json" data-plc-datos>${json}</script>
</plc-sim>`;
  return { html, avisos: rel.avisos.map((a) => a.mensaje) };
}
