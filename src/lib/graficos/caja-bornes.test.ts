import { describe, expect, it } from 'vitest';
import {
  type Borne, CAJA, DEVANADOS, FILA_INFERIOR, FILA_SUPERIOR, NEMA, nodos, posicionBorne, puentes, svgCajaBornes, textosCaja,
} from './caja-bornes.ts';
import { revisarSvg } from './svg.ts';

function nodoDe(grupos: Borne[][], b: Borne): number {
  return grupos.findIndex((g) => g.includes(b));
}

describe('CajaBornes: topología', () => {
  it('disposición normalizada U1 V1 W1 / W2 U2 V2', () => {
    expect(FILA_SUPERIOR).toEqual(['U1', 'V1', 'W1']);
    expect(FILA_INFERIOR).toEqual(['W2', 'U2', 'V2']);
  });
  it('estrella: W2–U2–V2 unidos (neutro) y U1, V1, W1 libres para L1, L2, L3', () => {
    expect(puentes('estrella')).toEqual([['W2', 'U2', 'V2']]);
    const g = nodos('estrella');
    expect(g).toHaveLength(4);
    expect(g).toContainEqual(['U2', 'V2', 'W2']);
    // cada devanado va de su línea al neutro común
    const neutro = nodoDe(g, 'U2');
    for (const [a, b] of DEVANADOS) {
      expect(nodoDe(g, b)).toBe(neutro);
      expect(nodoDe(g, a)).not.toBe(neutro);
    }
  });
  it('triángulo: U1–W2, V1–U2, W1–V2 y los devanados forman un lazo cerrado', () => {
    expect(puentes('triangulo')).toEqual([['U1', 'W2'], ['V1', 'U2'], ['W1', 'V2']]);
    const g = nodos('triangulo');
    expect(g).toHaveLength(3);
    // cada devanado une dos vértices distintos, y los tres pares son distintos (triángulo)
    const aristas = DEVANADOS.map(([a, b]) => [nodoDe(g, a), nodoDe(g, b)].sort().join('-'));
    expect(new Set(aristas).size).toBe(3);
    for (const [a, b] of DEVANADOS) expect(nodoDe(g, a)).not.toBe(nodoDe(g, b));
  });
  it('puentes del triángulo verticales (mismo x) y de la estrella horizontal (misma fila)', () => {
    for (const [a, b] of puentes('triangulo')) expect(posicionBorne(a!)[0]).toBe(posicionBorne(b!)[0]);
    for (const b of puentes('estrella')[0]!) expect(posicionBorne(b)[1]).toBe(CAJA.yInf);
  });
  it('equivalencia NEMA de 6 terminales', () => {
    expect(NEMA).toEqual({ U1: 'T1', V1: 'T2', W1: 'T3', U2: 'T4', V2: 'T5', W2: 'T6' });
  });
  it('rechaza conexiones no válidas', () => {
    expect(() => puentes('zigzag' as 'estrella')).toThrow(/conexion/);
  });
});

describe('CajaBornes: SVG', () => {
  it('cumple las reglas de figuras en todas las variantes', () => {
    for (const conexion of ['estrella', 'triangulo'] as const) {
      for (const tipo of ['iec', 'nema'] as const) {
        expect(revisarSvg(svgCajaBornes({ conexion, tipo }, `c-${conexion}-${tipo}`))).toEqual([]);
      }
    }
    expect(revisarSvg(svgCajaBornes({ conexion: 'estrella', esquema: false, alimentacion: false }, 'c0'))).toEqual([]);
  });
  it('dibuja los puentes correctos', () => {
    const y = svgCajaBornes({ conexion: 'estrella' }, 'a');
    expect(y.match(/data-puente="/g)).toHaveLength(1);
    expect(y).toContain('data-puente="W2-U2-V2"');
    const d = svgCajaBornes({ conexion: 'triangulo' }, 'b');
    expect(d.match(/data-puente="/g)).toHaveLength(3);
    for (const p of ['U1-W2', 'V1-U2', 'W1-V2']) expect(d).toContain(`data-puente="${p}"`);
  });
  it('equivalente Δ: en NEMA los devanados se rotulan con sus terminales (sin letras IEC)', () => {
    const nema = svgCajaBornes({ conexion: 'triangulo', tipo: 'nema' }, 'dn');
    for (const [letra, rot] of [['U', 'T1–T4'], ['V', 'T2–T5'], ['W', 'T3–T6']]) {
      expect(nema).toMatch(new RegExp(`data-devanado="${letra}"[^>]*>${rot}<`));
    }
    expect(nema).not.toMatch(/data-devanado="[UVW]"[^>]*>[UVW]</);
    const iec = svgCajaBornes({ conexion: 'triangulo' }, 'di');
    for (const letra of ['U', 'V', 'W']) expect(iec).toMatch(new RegExp(`data-devanado="${letra}"[^>]*>${letra}<`));
  });
  it('rótulos NEMA y descripción', () => {
    const svg = svgCajaBornes({ conexion: 'triangulo', tipo: 'nema' }, 'n');
    expect(svg).toContain('T1–T6 · T2–T4 · T3–T5');
    expect(textosCaja({ conexion: 'triangulo' }).descripcion).toContain('unen U1 con W2, V1 con U2 y W1 con V2');
    expect(textosCaja({ conexion: 'estrella', tipo: 'nema' }).descripcion).toContain('une T6, T4 y T5');
  });
});
