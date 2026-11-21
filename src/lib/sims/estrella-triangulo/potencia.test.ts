/**
 * SIM-04: circuito de potencia con -F2 en los devanados (src/lib/sims/estrella-triangulo/potencia.ts).
 */
import { describe, expect, it } from 'vitest';
import { parseEsquema } from '../../ladder/index.ts';
import { solapamientos } from '../../ladder/layout.ts';
import { DESTINO_K3, ROLES_DEFECTO, planoPotenciaET, rolesDe, simbolosUsados, svgPotenciaET } from './potencia.ts';

const DSL = `F2 = rele-termico
S1 = pulsador "Paro"
S2 = pulsador "Marcha"
K1 = contactor "Línea"
K2 = contactor "Estrella"
K3 = contactor "Triángulo"
K4 = temporizador-on
retardo: K4 6s
via: F2[95-96] S1[11-12] ( S2[13-14] | K1[13-14] ) {4} K4
via: {4} K4[15-16] K3[21-22] K2
via: {4} ( K2[13-14] | K1[43-44] ) K1
via: {4} K4[15-18] K2[21-22] K3
potencia: estrella-triangulo Q1 K1 K2 K3 F2 M1`;

const p = parseEsquema(DSL).programa!;

/** Segmentos de cable con su nodo (para seguir la topología del dibujo). */
function cables(): { nodo: string; pts: [number, number][] }[] {
  const out: { nodo: string; pts: [number, number][] }[] = [];
  for (const pz of planoPotenciaET(p).piezas) {
    const nodo = pz.el.properties?.['dataNode'];
    if (pz.capa === 'cable' && typeof nodo === 'string') out.push({ nodo, pts: pz.segmentos.flatMap(([a, b]) => [[a[0], a[1]], [b[0], b[1]]] as [number, number][]) });
  }
  return out;
}

describe('potencia estrella–triángulo con -F2 en los devanados', () => {
  it('resuelve los papeles del circuito canónico', () => {
    expect(rolesDe(p)).toEqual(ROLES_DEFECTO);
    expect(simbolosUsados()).toContain('rele-termico-3p');
  });

  it('se dibuja sin rótulos ni símbolos encimados', () => {
    expect(solapamientos(planoPotenciaET(p).piezas)).toEqual([]);
    expect(svgPotenciaET(p, { id: 'x', titulo: 'Potencia' }).avisos).toEqual([]);
  });

  it('-K3 se deriva de la salida de -K1 (T1-T3), aguas arriba de -F2', () => {
    const cs = cables();
    const tTaps = cs.filter((c) => /^pot:T[123]$/.test(c.nodo) && c.pts.some(([x]) => x > 100));
    expect(tTaps.map((c) => c.nodo).sort()).toEqual(['pot:T1', 'pot:T2', 'pot:T3']);
    // Ningún conductor de U1-V1-W1 (salida de -F2) va hacia la derecha, donde están -K3 y -K2.
    expect(cs.filter((c) => /^pot:[UVW]1$/.test(c.nodo)).every((c) => c.pts.every(([x]) => x <= 60))).toBe(true);
  });

  it('-K3 lleva T1 → W2, T2 → U2 y T3 → V2', () => {
    expect([...DESTINO_K3]).toEqual([2, 0, 1]);
  });

  it('el SVG tiene los nodos y polos que colorea el simulador', () => {
    const { svg, descripcion } = svgPotenciaET(p, { id: 'x', titulo: 'Potencia' });
    for (const id of ['pot:L1', 'pot:L1:Q1', 'pot:T1', 'pot:U1', 'pot:U2', 'pot:V2', 'pot:W2', 'pot:estrella']) expect(svg).toContain(`data-node="${id}"`);
    for (const el of ['Q1:1-2', 'K1:3-4', 'F2:5-6', 'K2:1-2', 'K3:5-6']) expect(svg).toContain(`data-el="${el}"`);
    expect(svg).toContain('data-load="M1"');
    expect(svg).toContain('role="img"');
    expect(descripcion).toContain('por -F2 pasa solo la corriente de un devanado');
  });
});
