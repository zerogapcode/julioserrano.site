import { describe, expect, it } from 'vitest';
import type { FaultKind } from '../../ladder/types.ts';
import { Banco } from './banco.ts';
import { firma, planFirma } from './firma.ts';
import { configReal } from './prueba-datos.ts';

const cfg = configReal();
const plan = planFirma(cfg.principal);

function equivale(id: string, objetivo: string, tipo: FaultKind): boolean {
  const b = new Banco(cfg);
  b.nueva({ semilla: 'x', fallaId: id });
  return b.equivalente(objetivo, tipo);
}

describe('firma de comportamiento', () => {
  it('es determinista', () => {
    expect(firma(cfg.principal, { F3: 'fusible-fundido' }, plan)).toBe(firma(cfg.principal, { F3: 'fusible-fundido' }, plan));
  });

  it('cada falla del catálogo se distingue de un tablero sano', () => {
    const sano = firma(cfg.principal, {}, plan);
    for (const f of cfg.fallas) {
      const n = f.cableado !== undefined ? cfg.cableados[f.cableado]! : cfg.principal;
      const ff = f.cableado !== undefined ? {} : { [f.objetivo]: f.tipo };
      expect(firma(n, ff, plan), f.id).not.toBe(sano);
    }
  });

  it('las fallas del catálogo con el mismo síntoma no son equivalentes entre sí', () => {
    const firmas = new Map(
      cfg.fallas.map((f) => [f.id, firma(f.cableado !== undefined ? cfg.cableados[f.cableado]! : cfg.principal, f.cableado !== undefined ? {} : { [f.objetivo]: f.tipo }, plan)]),
    );
    for (const a of cfg.fallas) {
      for (const b of cfg.fallas) {
        if (a.id < b.id) expect(firmas.get(a.id) === firmas.get(b.id), `${a.id} ≡ ${b.id}`).toBe(false);
      }
    }
  });
});

describe('diagnósticos equivalentes (no se distinguen midiendo)', () => {
  it('D02: borne 96 suelto ≡ contacto 95-96 que no cierra ≡ borne 95 suelto', () => {
    expect(equivale('D02', 'F2:95-96', 'contacto-abierto')).toBe(true);
    expect(equivale('D02', 'F2:95', 'cable-abierto')).toBe(true);
    expect(equivale('D02', '{2}', 'cable-abierto')).toBe(false);
  });

  it('D04: el NA de la marcha no cierra ≡ bloque trabado en reposo ≡ borne suelto', () => {
    expect(equivale('D04', 'S2:13-14', 'pulsador-trabado')).toBe(true);
    expect(equivale('D04', 'S2:14', 'cable-abierto')).toBe(true);
    expect(equivale('D04', 'S2', 'pulsador-trabado')).toBe(false);
  });

  it('D14: paro trabado ≡ contacto del paro soldado; no ≡ error de cableado (D11)', () => {
    expect(equivale('D14', 'S1:11-12', 'contacto-soldado')).toBe(true);
    expect(equivale('D14', 'K1:13-14', 'error-de-cableado')).toBe(false);
  });

  it('D09: contactor soldado ≡ un polo soldado (retiene el portacontactos)', () => {
    expect(equivale('D09', 'K1:1-2', 'contacto-soldado')).toBe(true);
    expect(equivale('D09', 'K1:13-14', 'contacto-soldado')).toBe(false);
  });

  it('D13: retención soldada no ≡ pulsador de marcha trabado (el botón hundido se ve)', () => {
    expect(equivale('D13', 'S2', 'pulsador-trabado')).toBe(false);
    expect(equivale('D13', 'S2:13-14', 'contacto-soldado')).toBe(false);
  });

  it('D06 bobina abierta no ≡ D07 retorno abierto ni borne A1 suelto', () => {
    expect(equivale('D06', 'K1:A2', 'cable-abierto')).toBe(false);
    expect(equivale('D06', 'K1:A1', 'cable-abierto')).toBe(false);
  });

  it('D12 conductor 5 no ≡ lámpara fundida ni borne X1 suelto', () => {
    expect(equivale('D12', 'H1', 'lampara-fundida')).toBe(false);
    expect(equivale('D12', 'H1:X1', 'cable-abierto')).toBe(false);
  });

  it('un diagnóstico equivalente cuenta como correcto en el banco', () => {
    const b = new Banco(cfg);
    b.nueva({ semilla: 'x', fallaId: 'D02' });
    const v = b.diagnosticar('F2:95-96', 'contacto-abierto');
    expect(v.tipo).toBe('correcto');
    expect(v.tipo === 'correcto' && v.equivalente).toBe(true);
  });
});
