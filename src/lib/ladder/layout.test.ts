import { readdirSync, readFileSync } from 'node:fs';
import fc from 'fast-check';
import type { Element } from 'hast';
import { describe, expect, it } from 'vitest';
import { compilarDetallado } from './compile.ts';
import { parseEsquema } from './dsl/parser.ts';
import { cajasPlano, disponerMando, disponerPotencia, GEOM, solapamientos, type Plano } from './layout.ts';

const DIR = new URL('./dsl/ejemplos/', import.meta.url);
const ejemplos = readdirSync(DIR)
  .filter((f) => f.endsWith('.esq'))
  .sort()
  .map((f) => [f, readFileSync(new URL(f, DIR), 'utf8')] as const);

function plano(src: string): Plano {
  const r = parseEsquema(src);
  if (!r.programa) throw new Error(JSON.stringify(r.errores));
  return disponerMando(compilarDetallado(r.programa));
}

/** Todos los elementos hast del plano (recorrido en profundidad). */
function elementos(pl: Plano): Element[] {
  const out: Element[] = [];
  const ir = (e: Element) => {
    out.push(e);
    for (const c of e.children) if (c.type === 'element') ir(c);
  };
  for (const p of pl.piezas) ir(p.el);
  return out;
}

/**
 * Rótulos pegados de lado al símbolo de otro dueño (misma altura, a menos de GEOM.TEXTO_SIMBOLO):
 * «-K1 ]----» se leería como si el accionamiento de la rama vecina fuera de -K1.
 */
function rotulosPegados(pl: Plano): string[] {
  const cs = cajasPlano(pl);
  const sims = cs.filter((c) => !c.texto && c.capa === 'simbolo');
  const out: string[] = [];
  for (const t of cs.filter((c) => c.texto)) {
    for (const sm of sims) {
      if (t.dueno === sm.dueno) continue;
      const dy = Math.max(0, sm.caja.minY - t.caja.maxY, t.caja.minY - sm.caja.maxY);
      const dx = Math.max(0, sm.caja.minX - t.caja.maxX, t.caja.minX - sm.caja.maxX);
      if (dy === 0 && dx < GEOM.TEXTO_SIMBOLO - 0.01) out.push(`${t.dueno} (rótulo) a ${dx.toFixed(1)} px de ${sm.dueno}`);
    }
  }
  return [...new Set(out)];
}

const traslado = (e: Element): [number, number] => {
  const m = /translate\((-?[\d.]+) (-?[\d.]+)\)/.exec(String(e.properties['transform'] ?? ''));
  return m ? [Number(m[1]), Number(m[2])] : [0, 0];
};

describe('disposición de los ejemplos', () => {
  for (const [f, src] of ejemplos) {
    it(`${f}: sin solapamientos ni avisos (mando y potencia)`, () => {
      const pl = plano(src);
      expect(solapamientos(pl.piezas)).toEqual([]);
      expect(rotulosPegados(pl)).toEqual([]);
      expect(pl.avisos).toEqual([]);
      const prog = parseEsquema(src).programa!;
      const pot = disponerPotencia(prog);
      if (pot) expect(solapamientos(pot.piezas)).toEqual([]);
    });
  }

  it('determinista: la misma entrada da exactamente el mismo dibujo', () => {
    const [, src] = ejemplos[3]!;
    const a = JSON.stringify(plano(src).piezas.map((p) => p.el));
    const b = JSON.stringify(plano(src).piezas.map((p) => p.el));
    expect(a).toBe(b);
  });
});

describe('reglas de disposición', () => {
  const SRC = `F2 = rele-termico
S1 = pulsador "Paro"
S2 = pulsador "Marcha"
K1 = contactor
H1 = lampara verde "Marcha"
via: F2[95-96] S1[11-12] {3} ( S2[13-14] | K1[13-14] ) K1
via: K1[43-44] H1`;

  it('ramas paralelas desplazadas ≥ 70 px, en el mismo nivel', () => {
    const els = elementos(plano(SRC));
    const s2 = els.find((e) => e.properties['dataEl'] === 'S2:13-14')!;
    const k1 = els.find((e) => e.properties['dataEl'] === 'K1:13-14')!;
    const [xs, ys] = traslado(s2);
    const [xk, yk] = traslado(k1);
    expect(xk - xs).toBeGreaterThanOrEqual(GEOM.DX_RAMA);
    expect(yk).toBe(ys);
  });

  it('cargas alineadas en una fila y barras L1 / N que cubren todas las vías', () => {
    const pl = plano(SRC);
    const els = elementos(pl);
    const cargas = els.filter((e) => typeof e.properties['dataLoad'] === 'string');
    expect(new Set(cargas.map((c) => traslado(c)[1])).size).toBe(1);
    const barraN = els.find((e) => e.properties['dataNode'] === 'N' && e.tagName === 'line' && e.properties['y1'] === e.properties['y2'] && Number(e.properties['x2']) - Number(e.properties['x1']) > 100);
    expect(barraN).toBeDefined();
    const ejes = cargas.map((c) => traslado(c)[0] + 45);
    expect(Number(barraN!.properties['x2'])).toBeGreaterThan(Math.max(...ejes));
    expect(Number(barraN!.properties['x1'])).toBeLessThan(Math.min(...ejes));
  });

  it('números de vía bajo N y tabla de referencias cruzadas bajo la bobina', () => {
    const pl = plano(SRC);
    const textos = elementos(pl).filter((e) => e.tagName === 'text').map((e) => (e.children[0] as { value?: string } | undefined)?.value);
    expect(textos).toContain('1');
    expect(textos).toContain('2');
    expect(textos).toEqual(expect.arrayContaining(['NA', 'NC', '13-14', '43-44']));
  });

  it('la vía que arranca en {4} sale de la altura de ese conductor con una derivación horizontal', () => {
    const src = `S1 = pulsador\nS2 = pulsador\nK1 = contactor\nK2 = contactor\nK3 = contactor
via: S1[11-12] {4} S2[13-14] K1
via: {4} K1[13-14] K2
via: {4} K1[23-24] K3`;
    const r = parseEsquema(src);
    const c = compilarDetallado(r.programa!);
    const pl = disponerMando(c);
    const nodo = c.hilos.get('4')!;
    const tramos = elementos(pl).filter((e) => e.properties['dataNode'] === nodo && e.tagName === 'line');
    const horizontal = tramos.find((e) => e.properties['y1'] === e.properties['y2'] && Number(e.properties['x2']) > Number(e.properties['x1']));
    expect(horizontal).toBeDefined();
    const y = Number(horizontal!.properties['y1']);
    // Tres vías unidas: punto en el origen y en la vía intermedia (la última es una esquina).
    const puntos = elementos(pl).filter((e) => e.tagName === 'circle' && !e.properties['dataTp'] && e.properties['dataNode'] === nodo && Number(e.properties['cy']) === y);
    expect(puntos.length).toBe(2);
    expect(pl.avisos).toEqual([]);
  });

  it('avisa si una derivación cruza otra vía o el enclavamiento une bobinas no contiguas', () => {
    const cruce = plano(`S1 = pulsador\nK1 = contactor\nK2 = contactor\nH1 = lampara verde\nvia: S1[11-12] {4} K1\nvia: K1[43-44] H1\nvia: {4} K1[13-14] K2`);
    expect(cruce.avisos.map((a) => a.mensaje)).toContain('La derivación desde el conductor {4} (vía 1) cruza la vía 2: escribe seguidas las vías que arrancan en {4}');
    const encl = plano(`K1 = contactor\nK2 = contactor\nH1 = lampara verde\nS1 = pulsador\nS2 = pulsador\nvia: S1[13-14] K1\nvia: K1[43-44] H1\nvia: S2[13-14] K2\nenclavamiento: K1 K2`);
    expect(encl.avisos.map((a) => a.mensaje)).toContain('El enclavamiento mecánico entre -K1 y -K2 cruza la vía 2: escribe sus bobinas en vías contiguas');
  });

  it('puntos de prueba: L1, N, bornes de cada elemento y conductores numerados, sin repetir', () => {
    const pl = plano(`alimentacion: 120 V CA, F3\nF3 = fusible\n${SRC}`);
    const ids = pl.puntos.map((p) => p.id);
    expect(ids.slice(0, 2)).toEqual(['L1', 'N']);
    expect(ids).toEqual(expect.arrayContaining(['F3:1', 'F3:2', 'F2:95', 'F2:96', 'S1:11', '{3}', 'K1:A1', 'K1:A2', 'H1:X1']));
    expect(new Set(ids).size).toBe(ids.length);
    expect(pl.puntos.find((p) => p.id === 'F3:1')?.node).toBe('L1');
    expect(pl.puntos.find((p) => p.id === 'K1:A2')?.node).toBe('N');
    const marcas = elementos(pl).filter((e) => typeof e.properties['dataTp'] === 'string');
    expect(marcas.every((m) => typeof m.properties['dataNode'] === 'string')).toBe(true);
  });

  it('el rótulo de una rama queda a ≥ 12 px del accionamiento de la rama vecina', () => {
    const src = 'S1 = pulsador\nS2 = pulsador "Marcha"\nK1 = contactor\nK4 = contactor\nvia: S1[11-12] ( K4[13-14] | S2[13-14] | K1[13-14] ) K1\nvia: K1[43-44] K4';
    const pl = plano(src);
    expect(rotulosPegados(pl)).toEqual([]);
    expect(solapamientos(pl.piezas)).toEqual([]);
  });

  it('cajas con dueño para depurar', () => {
    const cs = cajasPlano(plano(SRC));
    expect(cs.some((c) => c.texto && c.dueno === 'S2:13-14')).toBe(true);
  });
});

describe('propiedad: vías aleatorias se disponen sin solapamientos', () => {
  // Reserva de contactos únicos con rótulos largos (lo más difícil para la disposición).
  const DECL = [
    'S1 = pulsador "Paro general"',
    'S2 = pulsador "Marcha"',
    'S3 = selector "Manual / Automático"',
    'S4 = final-de-carrera "Puerta cerrada"',
    'B1 = flotador "Tanque lleno"',
    'K1 = contactor "Línea"',
    'K2 = contactor',
    'K3 = contactor "Triángulo"',
    'K4 = temporizador-on',
    'F2 = rele-termico',
    'H1 = lampara verde "Marcha del motor"',
    'H2 = lampara ambar "Falla"',
    'H3 = lampara blanco "Estrella"',
    'retardo: K4 3s',
  ];
  const POOL = [
    'S1[11-12]', 'S1[21-22]', 'S2[13-14]', 'S2[23-24]', 'S3[13-14]', 'S3[21-22]', 'S4[13-14]', 'B1[11-12]',
    'K1[13-14]', 'K1[23-24]', 'K1[43-44]', 'K2[13-14]', 'K2[21-22]', 'K2[43-44]', 'K3[21-22]', 'K3[13-14]',
    'K4[15-16]', 'K4[15-18]', 'F2[95-96]', 'F2[97-98]',
  ];
  const CARGAS = ['K1', 'K2', 'K3', 'K4', 'H1', 'H2', 'H3'];

  type Forma = { t: 'c' } | { t: 'w' } | { t: 'p'; ramas: Forma[][] };
  const forma: fc.Arbitrary<Forma[]> = fc.letrec<{ serie: Forma[]; el: Forma }>((tie) => ({
    serie: fc.array(tie('el'), { minLength: 1, maxLength: 3 }),
    el: fc.oneof(
      { depthSize: 'small', withCrossShrink: true },
      fc.constant<Forma>({ t: 'c' }),
      fc.constant<Forma>({ t: 'w' }),
      fc.array(tie('serie'), { minLength: 2, maxLength: 3 }).map((ramas): Forma => ({ t: 'p', ramas })),
    ),
  })).serie;

  it('sin solapamientos de rótulos ni símbolos', () => {
    fc.assert(
      fc.property(fc.array(forma, { minLength: 1, maxLength: 4 }), (vias) => {
        let k = 0;
        let w = 0;
        const txt = (s: Forma[]): string =>
          s
            .map((x) => (x.t === 'c' ? (POOL[k++ % POOL.length] ?? '') : x.t === 'w' ? `{${++w}}` : `( ${x.ramas.map(txt).join(' | ')} )`))
            .join(' ');
        // Una vía no puede empezar con un {n} nuevo: se antepone un contacto.
        const lineas = vias.map((v, i) => `via: ${txt(v[0]?.t === 'w' ? [{ t: 'c' }, ...v] : v)} ${CARGAS[i]}`);
        if (k > POOL.length) return; // sin contactos repetidos
        const src = [...DECL, ...lineas].join('\n');
        const r = parseEsquema(src);
        expect(r.errores).toEqual([]);
        const pl = disponerMando(compilarDetallado(r.programa!));
        expect(solapamientos(pl.piezas)).toEqual([]);
        expect(rotulosPegados(pl)).toEqual([]);
      }),
      { numRuns: 150, seed: 20261118 },
    );
  });
});
