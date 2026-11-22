import { describe, expect, it } from 'vitest';
import { AVISO_FANTASMA, Banco, COSTO, HOLGURA, PUNTOS_INICIALES } from './banco.ts';
import { configReal } from './prueba-datos.ts';
import { RUTAS } from './rutas.ts';

const cfg = configReal();

function banco(id: string): Banco {
  const b = new Banco(cfg);
  expect(b.nueva({ semilla: 'prueba', fallaId: id })?.id).toBe(id);
  return b;
}

/** -Q1 abierto, candado y verificación. */
function bloquear(b: Banco): void {
  expect(b.interruptor(false).ok).toBe(true);
  expect(b.colocarCandado().ok).toBe(true);
  expect(b.verificarAusencia().ok).toBe(true);
}

describe('sesión', () => {
  it('la misma semilla y el mismo nivel dan la misma avería', () => {
    const a = new Banco(cfg).nueva({ semilla: '4821', nivel: 'intermedio' });
    const b = new Banco(cfg).nueva({ semilla: '4821', nivel: 'intermedio' });
    expect(a?.id).toBe(b?.id);
    expect(a?.nivel).toBe('intermedio');
  });

  it('el tablero empieza con -Q1 abierto, sin tensión y sin descuentos', () => {
    const b = banco('D01');
    expect(b.q1Cerrado).toBe(false);
    expect(b.vista().fuente).toBe(false);
    expect(b.puntos).toBe(PUNTOS_INICIALES);
  });

  it('una pulsación breve se suelta sola al avanzar el tiempo', () => {
    const b = banco('D08');
    b.interruptor(true);
    b.pulso('S2');
    expect(b.inp.pressed.has('S2')).toBe(true);
    b.avanzar(400);
    expect(b.inp.pressed.has('S2')).toBe(false);
    expect(b.s.coils['K1']).toBe(true);
  });

  it('D13: al cerrar -Q1 el motor arranca solo y Paro solo lo para mientras se mantiene', () => {
    const b = banco('D13');
    b.interruptor(true);
    expect(b.s.coils['K1']).toBe(true);
    b.pulsar('S1');
    expect(b.s.coils['K1']).toBe(false);
    b.soltar('S1');
    expect(b.s.coils['K1']).toBe(true);
  });

  it('D09: el motor gira con la bobina sin tensión y para solo al abrir -Q1', () => {
    const b = banco('D09');
    b.interruptor(true);
    b.avanzar(2000);
    expect(b.s.coils['K1']).not.toBe(true);
    expect(b.vista().motor).toBe('marcha');
    b.interruptor(false);
    expect(b.vista().motor).toBe('parado');
  });

  it('D15: el térmico no rearma mientras la causa sigue', () => {
    const b = banco('D15');
    b.interruptor(true);
    const r = b.rearmar('F2');
    expect(r.ok).toBe(false);
    expect(r.mensaje).toMatch(/vuelve a disparar/);
  });

  it('un pulsador trabado por la falla se ve hundido', () => {
    const b = new Banco({ ...cfg, fallas: [{ id: 'T', nivel: 'basico', tipo: 'pulsador-trabado', objetivo: 'S2', sintoma: '', explicacion: '' }] });
    b.nueva({ semilla: '1', fallaId: 'T' });
    expect([...b.hundidos()]).toEqual(['S2']);
  });
});

describe('bloqueo y óhmetro', () => {
  it('medir resistencia con tensión no da lectura y descuenta 15 puntos', () => {
    const b = banco('D06');
    b.interruptor(true);
    const r = b.medir('K1:A1', 'K1:A2', 'ohmios', false);
    expect(r.medida).toBeNull();
    expect(r.aviso).toMatch(/energizado/);
    expect(b.puntos).toBe(PUNTOS_INICIALES - COSTO.ohmetro);
  });

  it('con -Q1 abierto pero sin candado tampoco se permite', () => {
    const b = banco('D06');
    const r = b.medir('K1:A1', 'K1:A2', 'ohmios', false);
    expect(r.medida).toBeNull();
    expect(r.aviso).toMatch(/candado/);
  });

  it('el candado exige -Q1 abierto, y con candado -Q1 no se puede cerrar', () => {
    const b = banco('D06');
    b.interruptor(true);
    expect(b.colocarCandado().ok).toBe(false);
    b.interruptor(false);
    expect(b.colocarCandado().ok).toBe(true);
    expect(b.interruptor(true).ok).toBe(false);
    expect(b.verificarAusencia().ok).toBe(true);
    b.retirarCandado();
    expect(b.verificado).toBe(false);
    expect(b.interruptor(true).ok).toBe(true);
  });

  it('bajo bloqueo: bobina sana 80 Ω, bobina abierta OL', () => {
    const b = banco('D06');
    bloquear(b);
    expect(b.medir('K1:A1', 'K1:A2', 'ohmios', false).medida?.lectura).toBe('OL');
    const sano = banco('D08');
    bloquear(sano);
    expect(sano.medir('K1:A1', 'K1:A2', 'ohmios', false).medida?.lectura).toBe('80,0 Ω');
  });

  it('accionar -K1 a mano solo bajo bloqueo; con la retención sana, 13-14 marca 0,1 Ω', () => {
    const b = banco('D08');
    expect(b.accionarManual('K1', true).ok).toBe(false);
    bloquear(b);
    expect(b.medir('K1:13', 'K1:14', 'ohmios', false).medida?.lectura).toBe('OL');
    expect(b.accionarManual('K1', true).ok).toBe(true);
    expect(b.medir('K1:13', 'K1:14', 'ohmios', false).medida?.lectura).toBe('0,1 Ω');
    b.retirarCandado();
    expect(b.manual.size).toBe(0);
  });

  it('el óhmetro no mide en la potencia', () => {
    const b = banco('D10');
    bloquear(b);
    expect(b.medir('pot:U1', 'pot:V1', 'ohmios', false).aviso).toMatch(/mando/);
  });
});

describe('voltímetro', () => {
  it('D10: tensiones entre fases a la salida de -Q1', () => {
    const b = banco('D10');
    b.interruptor(true);
    expect(b.medir('pot:L1:Q1', 'pot:L2:Q1', 'voltios', false).medida?.lectura).toBe('208 V');
    expect(b.medir('pot:L2:Q1', 'pot:L3:Q1', 'voltios', false).medida?.lectura).toBe('0 V');
    expect(b.medir('pot:L1', 'N', 'voltios', false).medida?.lectura).toBe('120 V');
  });

  it('D16 (avanzado): tensión fantasma sin LoZ, 0 V con LoZ', () => {
    const b = banco('D16');
    b.interruptor(true);
    const sin = b.medir('S2:13', 'N', 'voltios', false);
    expect(sin.medida?.lectura).toBe('48 V');
    expect(sin.aviso).toBe(AVISO_FANTASMA);
    expect(b.medir('S2:13', 'N', 'voltios', true).medida?.lectura).toBe('0 V');
  });

  it('en nivel intermedio no hay tensión fantasma (D02)', () => {
    const b = banco('D02');
    b.interruptor(true);
    expect(b.medir('F2:96', 'N', 'voltios', false).medida?.lectura).toBe('0 V');
  });

  it('D11 se simula con el circuito realmente cableado', () => {
    const b = banco('D11');
    b.interruptor(true);
    b.pulso('S2');
    b.avanzar(800);
    b.pulsar('S1');
    expect(b.s.coils['K1']).toBe(true);
    expect(b.medir('K1:13', 'N', 'voltios', false).medida?.lectura).toBe('120 V');
  });

  it('una medición igual a otra en la misma situación se marca repetida', () => {
    const b = banco('D01');
    b.interruptor(true);
    expect(b.medir('F3:2', 'N', 'voltios', false).medida?.repetida).toBe(false);
    expect(b.medir('N', 'F3:2', 'voltios', false).medida?.repetida).toBe(true);
    b.pulsar('S2');
    expect(b.medir('F3:2', 'N', 'voltios', false).medida?.repetida).toBe(false);
  });

  it('puntas en el mismo punto: no cuenta', () => {
    const b = banco('D01');
    expect(b.medir('N', 'N', 'voltios', false).medida).toBeNull();
    expect(b.medidas).toHaveLength(0);
  });
});

describe('diagnóstico e informe', () => {
  it('ruta experta completa y diagnóstico exacto: 100 puntos y ruta cumplida', () => {
    const b = banco('D01');
    b.interruptor(true);
    b.medir('F3:1', 'N', 'voltios', false);
    b.medir('F3:2', 'N', 'voltios', false);
    const v = b.diagnosticar('F3', 'fusible-fundido');
    expect(v.tipo).toBe('correcto');
    if (v.tipo !== 'correcto') return;
    expect(v.equivalente).toBe(false);
    expect(v.informe.puntos).toBe(100);
    expect(v.informe.ruta.map((p) => p.tuya)).toEqual([1, 2]);
    expect(v.informe.ruta.map((p) => p.lectura)).toEqual(['120 V', '0 V']);
    expect(b.diagnosticar('F3', 'fusible-fundido').tipo).toBe('cerrado');
  });

  it('una medición en otra situación no cumple el paso de la ruta', () => {
    const b = banco('D04');
    b.interruptor(true);
    b.medir('S2:14', 'N', 'voltios', false); // sin pulsar -S2
    b.pulsar('S2');
    b.medir('S2:14', 'N', 'voltios', false); // con -S2 pulsado
    expect(b.emparejar()).toEqual([null, null, 2]);
  });

  it('aparato correcto con otra falla: −10; otro aparato: −20', () => {
    const b = banco('D02');
    expect(b.diagnosticar('F2:97-98', 'contacto-abierto').tipo).toBe('elemento');
    expect(b.diagnosticar('S1:11-12', 'contacto-abierto').tipo).toBe('incorrecto');
    expect(b.puntos).toBe(PUNTOS_INICIALES - COSTO.elemento - COSTO.incorrecto);
  });

  it('falta elegir: no cuenta como intento', () => {
    const b = banco('D02');
    expect(b.diagnosticar('', '').tipo).toBe('incompleto');
    expect(b.intentos).toBe(0);
  });

  it('las pistas siguen la ruta y cuestan 10 puntos', () => {
    const b = banco('D01');
    expect(b.pista()).toMatch(/-F3:1 y N, en reposo/);
    b.interruptor(true);
    b.medir('F3:1', 'N', 'voltios', false);
    expect(b.pista()).toMatch(/-F3:2 y N/);
    expect(b.puntos).toBe(PUNTOS_INICIALES - 2 * COSTO.pista);
  });

  it('mediciones de más sobre la ruta + holgura: −2 cada una (máximo −20)', () => {
    const b = banco('D01');
    b.interruptor(true);
    const extra = 3;
    const total = (RUTAS['D01']?.length ?? 0) + HOLGURA + extra;
    for (let i = 0; i < total; i++) b.medir(i % 2 ? 'F3:1' : 'F3:2', 'N', 'voltios', false);
    const v = b.diagnosticar('F3', 'fusible-fundido');
    expect(v.tipo === 'correcto' && v.informe.puntos).toBe(100 - extra * COSTO.porMedicion);
  });

  it('rendirse deja la puntuación en 0 y muestra la solución', () => {
    const b = banco('D07');
    const inf = b.revelar();
    expect(inf.acierto).toBe(false);
    expect(inf.puntos).toBe(0);
    expect(inf.falla.id).toBe('D07');
    expect(b.resuelto).toBe(true);
  });

  it('tablero de referencia sin falla: arranca y retiene', () => {
    const b = banco('D03');
    b.quitarFalla();
    b.interruptor(true);
    b.pulso('S2');
    b.avanzar(800);
    expect(b.s.coils['K1']).toBe(true);
  });
});
