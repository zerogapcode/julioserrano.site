import { describe, expect, it } from 'vitest';
import { PAUSA_CONMUTACION_MS } from '../engine.ts';
import { banco, arranqueEstrellaTriangulo } from '../testing.ts';

const textos = (evs: { texto: string }[]) => evs.map((e) => e.texto).join(' | ');

/** Recorre el arranque en pasos de 10 ms y anota el estado de los contactores. */
function trazar(presetMs: number, hasta: number, carga: 'ligera' | 'nominal' | 'pesada' = 'nominal') {
  const b = banco(arranqueEstrellaTriangulo({ presetMs }), {}, { carga });
  b.pulsar('S2').soltar('S2');
  const traza: { t: number; K1: boolean; K2: boolean; K3: boolean; motor: string }[] = [];
  for (let t = 0; t <= hasta; t += 10) {
    if (t > 0) b.esperar(10);
    traza.push({ t: b.s.t, K1: b.bobina('K1'), K2: b.bobina('K2'), K3: b.bobina('K3'), motor: b.motor() });
  }
  return { b, traza };
}

describe('SIM-04 estrella–triángulo', () => {
  it('estrella antes del tiempo ajustado, triángulo después', () => {
    const { traza } = trazar(6000, 8000);
    for (const p of traza.filter((x) => x.t < 6000)) {
      expect(p.motor).toBe('estrella');
      expect(p.K1 && p.K2 && !p.K3).toBe(true);
    }
    for (const p of traza.filter((x) => x.t >= 6000 + PAUSA_CONMUTACION_MS)) {
      expect(p.motor).toBe('triangulo');
      expect(p.K1 && !p.K2 && p.K3).toBe(true);
    }
  });

  it('nunca -K2 y -K3 a la vez, y pausa de conmutación ≥ 50 ms con solo -K1', () => {
    const { traza } = trazar(3000, 5000);
    expect(traza.some((p) => p.K2 && p.K3)).toBe(false);
    const pausa = traza.filter((p) => p.K1 && !p.K2 && !p.K3);
    expect(pausa.length).toBeGreaterThan(0);
    const t0 = Math.min(...pausa.map((p) => p.t));
    const t1 = Math.max(...pausa.map((p) => p.t));
    expect(t0).toBe(3000);
    expect(t1 + 10 - t0).toBeGreaterThanOrEqual(PAUSA_CONMUTACION_MS);
    expect(pausa.every((p) => p.motor === 'parado')).toBe(true);
  });

  it('corriente: ≈ 2 × In al arrancar en estrella; pico ≈ 2,5 × In al conmutar a ≥ 90 %', () => {
    const b = banco(arranqueEstrellaTriangulo({ presetMs: 6000 }));
    b.pulsar('S2');
    expect(b.vista().potencia?.corriente).toBe(2);
    b.soltar('S2').esperar(6000 + PAUSA_CONMUTACION_MS);
    const v = b.vista().potencia;
    expect(v?.etapa).toBe('triangulo');
    expect(v?.corriente).toBe(2.5);
    b.esperar(3000);
    expect(b.vista().potencia?.corriente).toBeLessThan(1.3);
  });

  it('conmutar demasiado pronto (velocidad baja) da un pico ≈ 6 × In', () => {
    const b = banco(arranqueEstrellaTriangulo({ presetMs: 1000 }), {}, { carga: 'pesada' });
    b.pulsar('S2').soltar('S2');
    b.eventos();
    b.esperar(1000 + PAUSA_CONMUTACION_MS);
    expect(b.vista().potencia?.corriente).toBe(6);
    expect(textos(b.eventos())).toMatch(/Conmutación a triángulo con -M1 al \d+ % de velocidad: pico ≈ 6 × In/);
  });

  it('carga pesada y tiempo excesivo en estrella: el térmico dispara', () => {
    const b = banco(arranqueEstrellaTriangulo({ presetMs: 15000 }), {}, { carga: 'pesada' });
    b.pulsar('S2').soltar('S2');
    expect(b.proximo()).toBe(10000);
    b.eventos();
    b.esperar(10000);
    expect(textos(b.eventos())).toContain('-F2 disparado por arranque prolongado en estrella');
    expect(b.bobina('K1')).toBe(false);
    expect(b.motor()).toBe('parado');
  });

  it('S1 para desde triángulo', () => {
    const b = banco(arranqueEstrellaTriangulo({ presetMs: 2000 }));
    b.pulsar('S2').soltar('S2').esperar(3000).pulsar('S1');
    expect(b.bobina('K1') || b.bobina('K2') || b.bobina('K3') || b.bobina('K4')).toBe(false);
    expect(b.motor()).toBe('parado');
  });

  it('bobina de -K4 abierta: el motor se queda en estrella', () => {
    const b = banco(arranqueEstrellaTriangulo({ presetMs: 2000 }), { K4: 'bobina-abierta' });
    b.pulsar('S2').soltar('S2').esperar(20000);
    expect(b.motor()).toBe('estrella');
  });

  it('contactos principales de -K2 soldados: al conmutar, K2+K3 = cortocircuito y -Q1 dispara', () => {
    const b = banco(arranqueEstrellaTriangulo({ presetMs: 2000 }), { K2: 'contacto-soldado' });
    b.pulsar('S2').soltar('S2');
    b.eventos();
    b.esperar(2000 + PAUSA_CONMUTACION_MS);
    const ev = b.eventos();
    expect(ev.some((e) => e.tipo === 'cortocircuito')).toBe(true);
    expect(b.s.blown.has('Q1')).toBe(true);
    expect(b.motor()).toBe('cortocircuito');
  });

  it('triángulo mal cableado: el motor frena y -Q1 dispara al conmutar', () => {
    const b = banco(arranqueEstrellaTriangulo({ presetMs: 2000 }), { K3: 'error-de-cableado' });
    b.pulsar('S2').soltar('S2');
    b.eventos();
    b.esperar(2000 + PAUSA_CONMUTACION_MS);
    expect(textos(b.eventos())).toContain('Conexión del triángulo errada');
    expect(b.s.blown.has('Q1')).toBe(true);
  });

  it('sin enclavamiento eléctrico tampoco se solapan (la pausa del temporizador los separa)', () => {
    const b = banco(arranqueEstrellaTriangulo({ presetMs: 1000, enclavamientoElectrico: false }));
    b.pulsar('S2').soltar('S2').esperar(5000);
    expect(b.vista().short).toBe(false);
    expect(b.motor()).toBe('triangulo');
  });
});
