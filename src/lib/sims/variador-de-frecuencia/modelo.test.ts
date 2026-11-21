import { describe, expect, it } from 'vitest';
import type { EstadoVfd, Parametros, TipoCarga } from './modelo.ts';
import {
  BUS_NOMINAL_V, CHOPPER_V, CONTROL_OFF_V, MOTOR, UMBRAL_OC_A, ajustarEntrada, ajustarParametro, avanzar, crearEstado,
  estadoVariador, hueco, instalarFalla, lamparas, motivoNoRearme, num, ordenMarcha, porcentajeTermico, rearmar, referencia,
  resolver, rpmEje, rpmEstimada, tiempoTexto, validarParametro,
} from './modelo.ts';

/** Arranca desde el teclado hasta `ref` Hz y deja asentar. */
function enMarcha(opc: { carga?: TipoCarga; ref?: number; p?: Partial<Parametros> } = {}): EstadoVfd {
  const s = crearEstado({ parametros: { P02: 12.5, P04: 1765, ...(opc.p ?? {}) }, entradas: { carga: opc.carga ?? 'nominal' } });
  s.refTeclado = opc.ref ?? 60;
  s.marchaTeclado = true;
  resolver(s);
  avanzar(s, 12000);
  return s;
}

describe('estado inicial', () => {
  it('red presente, bus cargado en √2 · 480 V y variador listo', () => {
    const s = crearEstado();
    expect(estadoVariador(s)).toBe('listo');
    expect(s.bus).toBeCloseTo(BUS_NOMINAL_V, -1);
    expect(s.control).toBe(true);
    expect(s.falla).toBeNull();
    expect(s.eventos).toEqual([]);
    expect(lamparas(s)).toEqual({ H1: false, H2: false });
  });
  it('rechaza una falla oculta inexistente', () => {
    expect(() => crearEstado({ fallas: [{ tipo: 'fusible-fundido', objetivo: 'F9' }] })).toThrow();
    expect(instalarFalla(crearEstado(), { tipo: 'lampara-fundida', objetivo: 'H1' })).toBeNull();
  });
});

describe('control V/f y velocidad', () => {
  it('a 30 Hz entrega la mitad de la tensión nominal', () => {
    const s = enMarcha({ ref: 30 });
    expect(estadoVariador(s)).toBe('marcha');
    expect(s.vout).toBeCloseTo(230, 0);
    expect(rpmEstimada(s)).toBeCloseTo(882.5, 0);
    expect(rpmEje(s)).toBeGreaterThan(860);
    expect(rpmEje(s)).toBeLessThan(900);
  });
  it('a 60 Hz con carga nominal: unos 10 A, bus cerca de 650 V y velocidad cerca de la de placa', () => {
    const s = enMarcha();
    expect(s.i).toBeGreaterThan(9.5);
    expect(s.i).toBeLessThan(11);
    expect(s.bus).toBeGreaterThan(640);
    expect(s.bus).toBeLessThan(660);
    expect(Math.abs(rpmEje(s) - MOTOR.rpm)).toBeLessThan(15);
  });
  it('la rampa tarda P05 · ref / P08', () => {
    const s = crearEstado({ parametros: { P05: 20 } });
    s.refTeclado = 30;
    s.marchaTeclado = true;
    resolver(s);
    avanzar(s, 9900);
    expect(estadoVariador(s)).toBe('acelerando');
    avanzar(s, 200);
    expect(estadoVariador(s)).toBe('marcha');
  });
  it('la referencia por AI1 escala entre P07 y P08', () => {
    const s = crearEstado({ parametros: { P10: 1, P07: 10, P08: 50 }, entradas: { ai1: 2.5 } });
    expect(referencia(s)).toBeCloseTo(20, 6);
  });
  it('con P01 a la mitad de la placa el motor no tiene par: dispara OC', () => {
    const s = crearEstado({ parametros: { P01: 230, P02: 12.5 } });
    s.refTeclado = 60;
    s.marchaTeclado = true;
    resolver(s);
    avanzar(s, 12000);
    expect(s.falla).toBe('OC');
  });
});

describe('fallas del variador', () => {
  it('OC: carga pesada con P05 = 1 s; con 5 s no', () => {
    expect(enMarcha({ carga: 'pesada', p: { P05: 1 } }).falla).toBe('OC');
    const ok = enMarcha({ carga: 'pesada', p: { P05: 5 } });
    expect(ok.falla).toBeNull();
    expect(estadoVariador(ok)).toBe('marcha');
  });
  it('OC: con carga ligera, 1 s de rampa sí se puede', () => {
    expect(enMarcha({ carga: 'ligera', p: { P05: 1 } }).falla).toBeNull();
  });

  const frenar = (P06: number, extra: (s: EstadoVfd) => void = () => {}) => {
    const s = enMarcha({ carga: 'inercia' });
    ajustarParametro(s, 'P06', P06);
    extra(s);
    s.marchaTeclado = false;
    resolver(s);
    let max = 0;
    for (let k = 0; k < 800 && (s.inversor || (s.w !== 0 && !s.falla)); k++) {
      avanzar(s, 50);
      max = Math.max(max, s.bus);
    }
    return { s, max };
  };
  it('OV: frenar la alta inercia en 3 s dispara; en 20 s no', () => {
    expect(frenar(3).s.falla).toBe('OV');
    const { s, max } = frenar(20);
    expect(s.falla).toBeNull();
    expect(max).toBeLessThan(760);
  });
  it('OV: la parada libre (P11 = 1) no regenera', () => {
    const { s, max } = frenar(3, (x) => ajustarParametro(x, 'P11', 1));
    expect(s.falla).toBeNull();
    expect(max).toBeLessThan(700);
  });
  it('OV: con resistencia de frenado el chopper limita el bus', () => {
    const { s, max } = frenar(3, (x) => ajustarEntrada(x, 'frenado', true));
    expect(s.falla).toBeNull();
    expect(max).toBeLessThanOrEqual(CHOPPER_V + 1e-9);
  });
  it('UV: hueco de 0,5 s con carga normal dispara; con carga ligera no', () => {
    const n = enMarcha();
    hueco(n);
    avanzar(n, 600);
    expect(n.falla).toBe('UV');
    const l = enMarcha({ carga: 'ligera' });
    hueco(l);
    avanzar(l, 600);
    expect(l.falla).toBeNull();
  });
  it('UV: con la red en hundimiento el variador parado avisa y no arranca', () => {
    const s = crearEstado();
    ajustarEntrada(s, 'red', 'hundimiento');
    avanzar(s, 8000);
    expect(estadoVariador(s)).toBe('subtension');
    expect(s.alarma).toMatch(/Subtensión/);
    s.marchaTeclado = true;
    resolver(s);
    expect(s.inversor).toBe(false);
  });
  it('OL: dispara con la sobrecarga y P02 de placa; con P02 = 20 A no, pero el devanado se recalienta', () => {
    const a = enMarcha();
    ajustarEntrada(a, 'sobrecarga', true);
    for (let k = 0; k < 300 && !a.falla; k++) avanzar(a, 50);
    expect(a.falla).toBe('OL');
    expect(motivoNoRearme(a)).toMatch(/enfriando/);
    avanzar(a, 8000);
    expect(motivoNoRearme(a)).toBeNull();
    const b = enMarcha({ p: { P02: 20 } });
    ajustarEntrada(b, 'sobrecarga', true);
    avanzar(b, 40000);
    expect(b.falla).toBeNull();
    expect(b.devanado).toBeGreaterThan(1.44);
    expect(b.eventos.some((e) => /devanado/.test(e.texto))).toBe(true);
  });
  it('OPL: abrir -K2 en marcha; OC: cerrarlo con el variador acelerando', () => {
    const a = enMarcha({ ref: 30 });
    ajustarEntrada(a, 'k2', false);
    expect(a.falla).toBe('OPL');
    const b = crearEstado({ entradas: { k2: false } });
    b.marchaTeclado = true;
    resolver(b);
    avanzar(b, 2000);
    expect(b.i).toBe(0);
    ajustarEntrada(b, 'k2', true);
    expect(b.falla).toBe('OC');
  });
  it('OC: arrancar con el ventilador girando por inercia', () => {
    const s = enMarcha({ carga: 'inercia', p: { P11: 1 } });
    s.marchaTeclado = false;
    resolver(s);
    avanzar(s, 2000);
    expect(s.w).toBeGreaterThan(0.3);
    s.marchaTeclado = true;
    resolver(s);
    expect(s.falla).toBe('OC');
  });
  it('rearme: OV solo con el bus bajo; tras el rearme no arranca solo con mando por bornes', () => {
    const s = crearEstado({ parametros: { P09: 1, P10: 1 }, entradas: { carga: 'inercia', ai1: 10 } });
    ajustarEntrada(s, 's1', true);
    avanzar(s, 12000);
    ajustarParametro(s, 'P06', 3);
    ajustarEntrada(s, 's1', false);
    avanzar(s, 2000);
    expect(s.falla).toBe('OV');
    ajustarEntrada(s, 's1', true);
    avanzar(s, 3000);
    expect(rearmar(s, 'prueba')).toBeNull();
    expect(s.requiereFlanco).toBe(true);
    avanzar(s, 40000);
    expect(s.inversor).toBe(false);
    ajustarEntrada(s, 's1', false);
    ajustarEntrada(s, 's1', true);
    expect(s.inversor).toBe(true);
  });
});

describe('bus de CC al desconectar', () => {
  it('la pantalla se apaga antes de que el bus baje de 50 V', () => {
    const s = enMarcha({ ref: 30 });
    ajustarEntrada(s, 'q1', false);
    avanzar(s, 1000);
    expect(s.falla).toBe('UV');
    let tApagado = -1;
    let tSeguro = -1;
    for (let t = 0; t < 60000; t += 100) {
      avanzar(s, 100);
      if (tApagado < 0 && !s.control) tApagado = t;
      if (tSeguro < 0 && s.bus < 50) tSeguro = t;
    }
    expect(tApagado).toBeGreaterThan(5000);
    expect(tSeguro).toBeGreaterThan(tApagado + 10000);
    expect(tSeguro).toBeLessThan(40000);
    expect(s.falla).toBeNull();
    expect(s.bus).toBeLessThan(CONTROL_OFF_V);
  });
  it('al volver la red con -S1 cerrado (bornes) no arranca solo', () => {
    const s = crearEstado({ parametros: { P09: 1 } });
    ajustarEntrada(s, 'q1', false);
    avanzar(s, 30000);
    expect(s.control).toBe(false);
    ajustarEntrada(s, 's1', true);
    ajustarEntrada(s, 'q1', true);
    avanzar(s, 2000);
    expect(estadoVariador(s)).toBe('listo');
    expect(s.requiereFlanco).toBe(true);
    expect(s.inversor).toBe(false);
  });
});

describe('mando', () => {
  it('DI1 y DI2 a la vez: orden contradictoria, no arranca', () => {
    const s = crearEstado({ parametros: { P09: 1, P10: 1 }, entradas: { ai1: 5 } });
    ajustarEntrada(s, 's1', true);
    ajustarEntrada(s, 's2', true);
    expect(ordenMarcha(s).contradictoria).toBe(true);
    avanzar(s, 1000);
    expect(s.inversor).toBe(false);
    expect(s.alarma).toMatch(/contradictoria/);
  });
  it('inversión por teclado: pasa por 0 Hz y sube en sentido contrario', () => {
    const s = enMarcha({ ref: 30, carga: 'ligera' });
    s.sentidoTeclado = -1;
    resolver(s);
    expect(estadoVariador(s)).toBe('desacelerando');
    avanzar(s, 11000);
    expect(s.f).toBeCloseTo(-30, 1);
    expect(s.w).toBeLessThan(0);
  });
  it('validarParametro: rangos y P07 menor que P08', () => {
    const s = crearEstado();
    expect(validarParametro(s, 'P05', 0.2)).toMatch(/admite/);
    expect(validarParametro(s, 'P07', 60)).toMatch(/menor/);
    expect(validarParametro(s, 'P09', 0.5)).toMatch(/selección/);
    expect(validarParametro(s, 'P05', 3)).toBeNull();
  });
  it('los datos del motor no se cambian en marcha; las rampas sí', () => {
    const s = enMarcha({ ref: 30 });
    expect(ajustarParametro(s, 'P02', 10)).toMatch(/en marcha/);
    expect(ajustarParametro(s, 'P05', 5)).toBeNull();
  });
});

describe('invariantes', () => {
  it('determinista y sin valores fuera de rango en una secuencia agitada', () => {
    const correr = () => {
      const s = crearEstado({ parametros: { P02: 12.5 } });
      const trazas: string[] = [];
      const cargas: TipoCarga[] = ['ligera', 'nominal', 'pesada', 'inercia'];
      for (let k = 0; k < 120; k++) {
        if (k % 7 === 0) s.marchaTeclado = !s.marchaTeclado;
        if (k % 11 === 0) ajustarEntrada(s, 'carga', cargas[(k / 11) % 4]!);
        if (k % 13 === 0) hueco(s);
        if (k % 17 === 0) ajustarParametro(s, 'P06', 1 + (k % 5));
        if (k % 19 === 0 && s.falla) rearmar(s, 'prueba');
        if (k % 23 === 0) s.sentidoTeclado = s.sentidoTeclado > 0 ? -1 : 1;
        resolver(s);
        avanzar(s, 250);
        expect(s.bus).toBeGreaterThanOrEqual(0);
        expect(Math.abs(s.f)).toBeLessThanOrEqual(s.p.P08 + 1e-9);
        expect(s.i).toBeGreaterThanOrEqual(0);
        expect(Number.isFinite(s.w)).toBe(true);
        if (s.falla === null && s.inversor) expect(s.i).toBeLessThanOrEqual(UMBRAL_OC_A);
        trazas.push(`${num(s.f, 3)}|${num(s.bus, 2)}|${s.falla ?? ''}`);
      }
      return trazas.join(';');
    };
    expect(correr()).toBe(correr());
  });
  it('formatos con coma decimal', () => {
    expect(num(3.456, 1)).toBe('3,5');
    expect(num(-0.01, 1)).toBe('0,0');
    expect(tiempoTexto(62150)).toBe('01:02,2');
    expect(porcentajeTermico(crearEstado())).toBe(0);
  });
});
