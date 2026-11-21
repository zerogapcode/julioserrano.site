import { describe, expect, it } from 'vitest';
import { renderEsquema } from '../../ladder/index.ts';
import type { Netlist } from '../../ladder/types.ts';
import { CIRCUITOS, INSTALACIONES, type Instalacion } from './circuitos.ts';
import {
  AGUA_CALLE, BOMBA_CISTERNA, ELECTRODO_ALTO, ELECTRODO_BAJO, FLOTADOR_ARRANCA, FLOTADOR_PARA, PRESOSTATO_ARRANCA, PRESOSTATO_PARA,
  SimBomba, T_DANO_SECO_MS, etiquetaFalla, partidaAveria,
} from './modelo.ts';

const netlists = Object.fromEntries(
  INSTALACIONES.map((i) => {
    const r = renderEsquema(CIRCUITOS[i]);
    return [i, r.netlist];
  }),
) as Record<Instalacion, Netlist>;

/** Avanza hasta que se cumpla `cond` (o se agote `maxMs`) y devuelve el tiempo transcurrido. */
function hasta(sim: SimBomba, cond: () => boolean, maxMs = 300000): number {
  const t0 = sim.s.t;
  while (!cond() && sim.s.t - t0 < maxMs) sim.avanzar(100);
  return sim.s.t - t0;
}

describe('circuitos de SIM-06', () => {
  for (const i of INSTALACIONES) {
    it(`«${i}» es válido, sin avisos y con los aparatos esperados`, () => {
      const r = renderEsquema(CIRCUITOS[i]);
      expect(r.errores).toEqual([]);
      expect(r.avisos).toEqual([]);
      expect(r.svg).toContain('<svg');
      expect(r.svgPotencia).toContain('<svg');
      for (const tag of ['F3', 'F4', 'F2', 'S5', 'K5', 'B2', 'K1', 'H1', 'H2', 'H3', 'H4']) expect(r.netlist.devices[tag], tag).toBeDefined();
      expect(r.netlist.devices['B2']?.kind).toBe(i === 'tanque' ? 'flotador' : 'presostato');
      expect(r.netlist.devices['F4']?.presetMs).toBe(5000);
    });
  }
});

describe('reposo y arranque', () => {
  it('arranca en reposo: -S5 en 0, -K5 con agua, lámparas apagadas', () => {
    const sim = new SimBomba(netlists);
    const f = sim.foto();
    expect(f).toMatchObject({ S5: false, K1: false, K5: true, B2: false, H1: false, H2: false, H3: false, H4: false, motor: 'parado', F4: 'sana', arranques: 0 });
    expect(sim.totalEventos).toBe(0);
  });

  it('-S5 en Automático arranca la bomba y se cuenta un arranque', () => {
    const sim = new SimBomba(netlists);
    sim.selector(true);
    expect(sim.foto()).toMatchObject({ K1: true, H1: true, motor: 'marcha', arranques: 1 });
    expect(sim.foto().iBomba).toBeGreaterThan(5);
  });

  it('es determinista: un paso largo y muchos cortos dan lo mismo', () => {
    const a = new SimBomba(netlists, { s5: true });
    const b = new SimBomba(netlists, { s5: true });
    a.avanzar(90000);
    for (let i = 0; i < 900; i++) b.avanzar(100);
    expect(a.foto()).toEqual(b.foto());
  });
});

describe('histéresis del flotador y del presostato', () => {
  it('para al 90 % y vuelve a arrancar al 50 % (diferencial amplio)', () => {
    const sim = new SimBomba(netlists, { s5: true });
    hasta(sim, () => sim.foto().B2);
    expect(sim.p.tanque).toBeGreaterThanOrEqual(FLOTADOR_PARA - 0.01);
    expect(sim.foto().K1).toBe(false);
    hasta(sim, () => sim.foto().K1);
    expect(sim.p.tanque).toBeLessThanOrEqual(FLOTADOR_ARRANCA.amplio + 0.01);
    expect(sim.p.tanque).toBeGreaterThan(FLOTADOR_ARRANCA.amplio - 1);
    expect(sim.foto().arranques).toBe(2);
  });

  it('el diferencial estrecho multiplica los arranques', () => {
    const contar = (d: 'amplio' | 'estrecho') => {
      const sim = new SimBomba(netlists, { s5: true });
      sim.diferencial(d);
      sim.avanzar(180000);
      return sim.foto().arranques;
    };
    expect(contar('estrecho')).toBeGreaterThanOrEqual(2 * contar('amplio'));
  });

  it('presostato: para a 40 psi y arranca a 20 psi', () => {
    const sim = new SimBomba(netlists, { instalacion: 'hidroneumatico', s5: true });
    hasta(sim, () => sim.foto().B2);
    expect(sim.p.presion).toBeGreaterThanOrEqual(PRESOSTATO_PARA - 0.01);
    hasta(sim, () => sim.foto().K1);
    expect(sim.p.presion).toBeLessThanOrEqual(PRESOSTATO_ARRANCA.amplio + 0.01);
  });

  it('hidroneumático con consumo alto: la presión no llega a 40 psi y la bomba no para', () => {
    const sim = new SimBomba(netlists, { instalacion: 'hidroneumatico', s5: true, consumo: 'alto' });
    sim.avanzar(60000);
    expect(sim.foto()).toMatchObject({ K1: true, B2: false, arranques: 1 });
    expect(sim.p.presion).toBeLessThan(PRESOSTATO_PARA);
  });
});

describe('relé de nivel -K5: marcha en seco', () => {
  it('para en el electrodo bajo y no rearranca hasta el electrodo alto', () => {
    const sim = new SimBomba(netlists, { s5: true, agua: 'cortada' });
    sim.nivel('cisterna', 30);
    expect(sim.foto().K1).toBe(true);
    hasta(sim, () => !sim.foto().K1);
    expect(sim.p.cisterna).toBeLessThan(ELECTRODO_BAJO);
    expect(sim.p.cisterna).toBeGreaterThan(ELECTRODO_BAJO - 1);
    expect(sim.foto()).toMatchObject({ K5: false, H4: true, seco: false });
    sim.agua('continua');
    hasta(sim, () => sim.p.cisterna >= 40);
    expect(sim.foto().K1).toBe(false);
    const t = hasta(sim, () => sim.foto().K1);
    expect(sim.p.cisterna).toBeGreaterThanOrEqual(ELECTRODO_ALTO - 0.01);
    expect(t).toBeLessThan(((ELECTRODO_ALTO - 40) / AGUA_CALLE) * 1000 + 500);
  });

  it('con el puente en -K5 la bomba gira en seco y se daña', () => {
    const sim = new SimBomba(netlists, { s5: true, cisterna: 25, agua: 'cortada' });
    sim.puente('K5', true);
    hasta(sim, () => sim.foto().seco, 60000);
    expect(sim.foto()).toMatchObject({ seco: true, K1: true, K5: false, H4: true });
    sim.avanzar(T_DANO_SECO_MS + 200);
    expect(sim.foto().dano).toBe(true);
    expect(sim.eventos.some((e) => /sello mecánico/.test(e.texto))).toBe(true);
  });

  it('pierde la memoria sin alimentación: tras un corte, con el nivel entre electrodos, espera al electrodo alto', () => {
    const sim = new SimBomba(netlists, { s5: true, cisterna: 45, agua: 'cortada' });
    // Al energizarse, -K5 no tiene memoria: con 45 % (por debajo de E1) no cierra.
    expect(sim.foto().K1).toBe(false);
    sim.nivel('cisterna', 70);
    expect(sim.foto().K1).toBe(true);
    sim.nivel('cisterna', 45);
    expect(sim.foto().K5).toBe(true); // histéresis: sigue con agua
    sim.corte();
    sim.retorno();
    sim.avanzar(6000);
    expect(sim.foto()).toMatchObject({ K5: false, K1: false, H4: true });
  });
});

describe('red eléctrica y -F4', () => {
  it('reconexión retardada después de un corte', () => {
    const sim = new SimBomba(netlists, { s5: true });
    sim.corte();
    expect(sim.foto()).toMatchObject({ K1: false, red: false, H3: false });
    sim.retorno();
    expect(sim.foto()).toMatchObject({ F4: 'reconexion', H3: true, K1: false });
    const t = hasta(sim, () => sim.foto().K1, 20000);
    expect(t).toBe(5000);
    expect(sim.eventos.some((e) => /Arranque automático/.test(e.texto))).toBe(true);
  });

  it('el retardo de -F4 se puede ajustar', () => {
    const sim = new SimBomba(netlists, { s5: true });
    sim.retardoF4(10000);
    sim.corte();
    sim.retorno();
    expect(hasta(sim, () => sim.foto().K1, 30000)).toBe(10000);
  });

  it('retorno inestable: arranques según el retardo y con -F4 puenteado', () => {
    const arranques = (retardo: number | null) => {
      const sim = new SimBomba(netlists, { s5: true });
      if (retardo === null) sim.puente('F4', true);
      else sim.retardoF4(retardo);
      sim.avanzar(3000);
      sim.corte();
      sim.retorno(true);
      sim.avanzar(30000);
      return { n: sim.foto().arranques - 1, pico: sim.foto().pico };
    };
    const sin = arranques(null);
    const r1 = arranques(1000);
    const r10 = arranques(10000);
    expect(sin.n).toBe(3);
    expect(r1.n).toBe(2);
    expect(r10.n).toBe(1);
    expect(sin.pico).toBeGreaterThan(14);
    expect(r1.pico).toBeGreaterThan(14);
    expect(r10.pico).toBeLessThanOrEqual(10.5);
  });

  it('tensión baja: -F4 cae; al normalizarse reconecta después del retardo', () => {
    const sim = new SimBomba(netlists, { s5: true });
    sim.tension('baja');
    expect(sim.foto()).toMatchObject({ K1: false, F4: 'falla', H3: true });
    sim.avanzar(30000);
    expect(sim.foto()).toMatchObject({ K1: false, F4: 'falla', F2: 'normal' });
    sim.tension('normal');
    expect(sim.foto().F4).toBe('reconexion');
    expect(hasta(sim, () => sim.foto().K1, 20000)).toBe(5000);
  });

  it('tensión alta con -F4: cae; con -F4 puenteado la bomba sigue y -F2 no se entera', () => {
    const a = new SimBomba(netlists, { s5: true });
    a.tension('alta');
    expect(a.foto()).toMatchObject({ K1: false, F4: 'falla' });
    const b = new SimBomba(netlists, { s5: true });
    b.puente('F4', true);
    b.tension('alta');
    b.avanzar(40000);
    expect(b.foto()).toMatchObject({ F4: 'falla', H3: true, F2: 'normal' });
    expect(b.eventos.some((e) => /Tensión alta/.test(e.texto))).toBe(true);
  });

  it('tensión baja con -F4 puenteado: -F2 dispara a los ≈ 25 s', () => {
    const sim = new SimBomba(netlists, { s5: true });
    sim.puente('F4', true);
    sim.avanzar(3000);
    sim.tension('baja');
    const t = hasta(sim, () => sim.foto().F2 === 'disparado', 60000);
    expect(t).toBeGreaterThan(20000);
    expect(t).toBeLessThan(30000);
    expect(sim.foto()).toMatchObject({ K1: false, H2: true });
  });

  it('tensión muy baja: aun con -F4 puenteado, -K1 no retiene', () => {
    const sim = new SimBomba(netlists, { s5: true });
    sim.puente('F4', true);
    sim.tension('muy-baja');
    expect(sim.foto().K1).toBe(false);
    sim.tension('normal');
    expect(sim.foto().K1).toBe(true);
  });

  it('pérdida de L3: con -F4 para al instante; puenteado queda en dos fases y dispara -F2', () => {
    const sim = new SimBomba(netlists, { s5: true });
    sim.avanzar(2000);
    sim.fase('L3', true);
    expect(sim.foto()).toMatchObject({ K1: false, H3: true, motor: 'parado' });
    sim.fase('L3', false);
    sim.avanzar(5500);
    sim.puente('F4', true);
    sim.fase('L3', true);
    expect(sim.foto()).toMatchObject({ K1: true, motor: 'dos-fases' });
    hasta(sim, () => sim.foto().F2 === 'disparado', 10000);
    expect(sim.foto()).toMatchObject({ K1: false, H2: true });
  });

  it('pérdida de L1: muere todo el mando y -K5 pierde la alimentación', () => {
    const sim = new SimBomba(netlists, { s5: true });
    sim.fase('L1', true);
    expect(sim.foto()).toMatchObject({ K1: false, H3: false, H4: false, K5alimentado: false });
  });

  it('-F2 disparado: se rearma después de enfriarse y la bomba vuelve sola (2 hilos)', () => {
    const sim = new SimBomba(netlists, { s5: true });
    sim.puente('F4', true);
    sim.fase('L3', true);
    hasta(sim, () => sim.foto().F2 === 'disparado', 10000);
    sim.fase('L3', false);
    expect(sim.rearmarF2()).toBeTruthy();
    hasta(sim, () => sim.foto().F2 === 'rearmable', 20000);
    expect(sim.rearmarF2()).toBeUndefined();
    expect(sim.foto()).toMatchObject({ F2: 'normal', K1: true });
  });
});

describe('agua de la calle y consumo', () => {
  it('intermitente: llega 40 s y se va 80 s', () => {
    const sim = new SimBomba(netlists);
    sim.agua('intermitente');
    expect(sim.foto().aguaCalle).toBe(true);
    sim.avanzar(40000);
    expect(sim.foto().aguaCalle).toBe(false);
    sim.avanzar(80000);
    expect(sim.foto().aguaCalle).toBe(true);
  });

  it('la bomba saca agua de la cisterna al ritmo previsto', () => {
    const sim = new SimBomba(netlists, { s5: true, agua: 'cortada' });
    sim.avanzar(5000);
    const c0 = sim.p.cisterna;
    sim.avanzar(10000);
    expect(c0 - sim.p.cisterna).toBeCloseTo(BOMBA_CISTERNA * 10, 0);
  });
});

describe('averías del catálogo', () => {
  const caso = (objetivo: string, tipo: Parameters<SimBomba['falla']>[1], ms: number) => {
    const sim = new SimBomba(netlists, partidaAveria(objetivo, tipo));
    sim.falla(objetivo, tipo, true);
    sim.avanzar(ms);
    return sim;
  };

  it('F3 fundido: no funciona nada', () => {
    expect(caso('F3', 'fusible-fundido', 2000).foto()).toMatchObject({ K1: false, H1: false, H2: false, H3: false, H4: false, K5alimentado: false, F3: 'fundido' });
  });
  it('F2 disparado: -H2 encendida', () => {
    expect(caso('F2', 'termico-disparado', 2000).foto()).toMatchObject({ K1: false, H2: true });
  });
  it('electrodo E1 cortado: cisterna llena y -H4 encendida', () => {
    expect(caso('K5:E1', 'cable-abierto', 5000).foto()).toMatchObject({ K1: false, K5: false, H4: true });
  });
  it('electrodo E2 cortado: la bomba arranca y para cada pocos segundos', () => {
    expect(caso('K5:E2', 'cable-abierto', 60000).foto().arranques).toBeGreaterThanOrEqual(4);
  });
  it('flotador trabado arriba: tanque vacío sin lámparas de falla', () => {
    const f = caso('B2:11-12', 'contacto-abierto', 30000).foto();
    expect(f).toMatchObject({ K1: false, H2: false, H3: false, H4: false, vacio: true });
  });
  it('flotador trabado abajo: rebose', () => {
    expect(caso('B2:11-12', 'contacto-soldado', 20000).foto()).toMatchObject({ K1: true, rebose: true });
  });
  it('falta L2: -H3 encendida y la bomba parada', () => {
    expect(caso('L2', 'perdida-de-fase', 2000).foto()).toMatchObject({ K1: false, H3: true });
  });
  it('bobina de -K1 abierta: -K5 y -B2 piden agua y no pasa nada', () => {
    expect(caso('K1', 'bobina-abierta', 2000).foto()).toMatchObject({ K1: false, H1: false, K5: true, B2: false });
  });
  it('puente en -K5: marcha en seco al irse el agua', () => {
    expect(caso('K5:13-14', 'error-de-cableado', 30000).foto()).toMatchObject({ seco: true, K1: true });
  });
  it('etiquetas legibles', () => {
    expect(etiquetaFalla('K5:E1', 'cable-abierto')).toMatch(/electrodo E1/);
    expect(etiquetaFalla('K5:13-14', 'error-de-cableado')).toMatch(/Puente/);
    expect(etiquetaFalla('L2', 'perdida-de-fase')).toMatch(/L2/);
  });
  it('reparar devuelve el circuito a la normalidad', () => {
    const sim = caso('K1', 'bobina-abierta', 1000);
    sim.reparar();
    expect(sim.foto().K1).toBe(true);
  });
});
