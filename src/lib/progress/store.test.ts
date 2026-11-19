import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  CLAVE, CLAVE_RESPALDO, createStore, importar, sanear, validarImportacion, vacio,
} from './store.ts';
import type { AlmacenProgreso, ProgresoV1 } from './store.ts';

/** localStorage de mentira, compartible entre «pestañas». */
class Memoria implements AlmacenProgreso {
  m = new Map<string, string>();
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, String(v));
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
}

/** Almacenamiento bloqueado (Safari/Firefox con cookies bloqueadas): todo lanza SecurityError. */
class Bloqueado implements AlmacenProgreso {
  getItem(): string | null {
    throw new DOMException('bloqueado', 'SecurityError');
  }
  setItem(): void {
    throw new DOMException('bloqueado', 'SecurityError');
  }
  removeItem(): void {
    throw new DOMException('bloqueado', 'SecurityError');
  }
}

/** Lee bien pero la cuota está llena. */
class Lleno extends Memoria {
  override setItem(): void {
    throw new DOMException('lleno', 'QuotaExceededError');
  }
}

function reloj(inicio = Date.UTC(2026, 10, 18, 12)) {
  let t = inicio;
  return () => new Date((t += 60_000)).toISOString();
}

const L1 = 'fundamentos/ley-de-ohm-potencia-y-energia';
const L2 = 'control/arranque-directo-con-retencion';
const visita = (id: string, titulo = 'Lección') => ({ id, url: `/cursos/${id}/`, titulo });

describe('createStore: operaciones básicas', () => {
  it('empieza vacío y persiste en la clave v1', () => {
    const mem = new Memoria();
    const s = createStore(mem, reloj());
    expect(s.leer()).toEqual(vacio());
    expect(s.persistente).toBe(true);
    expect(s.registrarVisita(visita(L1, 'Ley de Ohm'))).toBe(true);
    const guardado = JSON.parse(mem.getItem(CLAVE)!) as ProgresoV1;
    expect(guardado.v).toBe(1);
    expect(guardado.lecciones[L1]?.visitada).toBe('2026-11-18T12:01:00.000Z');
    expect(guardado.ultima).toEqual({ id: L1, url: `/cursos/${L1}/`, titulo: 'Ley de Ohm', at: '2026-11-18T12:01:00.000Z' });
    expect(mem.getItem('js:progreso:prueba')).toBeNull();
  });

  it('la visita conserva la primera fecha y actualiza «ultima»', () => {
    const s = createStore(new Memoria(), reloj());
    s.registrarVisita(visita(L1));
    s.registrarVisita(visita(L2, 'Arranque directo'));
    s.registrarVisita(visita(L1, 'Ley de Ohm'));
    expect(s.entrada(L1)?.visitada).toBe('2026-11-18T12:01:00.000Z');
    expect(s.leer().ultima?.id).toBe(L1);
    expect(s.leer().ultima?.at).toBe('2026-11-18T12:03:00.000Z');
  });

  it('rechaza visitas con id o url peligrosos', () => {
    const s = createStore(new Memoria(), reloj());
    expect(s.registrarVisita({ id: '__proto__', url: '/x/', titulo: 'x' })).toBe(false);
    expect(s.registrarVisita({ id: L1, url: 'javascript:alert(1)', titulo: 'x' })).toBe(false);
    expect(s.registrarVisita({ id: L1, url: '//evil.example/', titulo: 'x' })).toBe(false);
    expect(s.leer()).toEqual(vacio());
  });

  it('marca y desmarca completada; cuenta completadas', () => {
    const s = createStore(new Memoria(), reloj());
    expect(s.marcarCompletada(L1)).toBe(true);
    expect(s.marcarCompletada(L1)).toBe(false); // ya estaba: conserva la fecha
    expect(s.completada(L1)).toBe(true);
    expect(s.entrada(L1)?.visitada).toBeDefined();
    expect(s.contarCompletadas([L1, L2, 'x/y'])).toBe(1);
    expect(s.marcarCompletada(L1, false)).toBe(true);
    expect(s.completada(L1)).toBe(false);
    expect(s.entrada(L1)?.visitada).toBeDefined();
    expect(s.marcarCompletada(L2, false)).toBe(false);
  });

  it('las prácticas van a «practicas»', () => {
    const s = createStore(new Memoria(), reloj());
    s.registrarVisita({ id: 'p10-arranque-directo', url: '/practicas/p10-arranque-directo/', titulo: 'P10' });
    s.marcarCompletada('p10-arranque-directo');
    expect(s.leer().practicas?.['p10-arranque-directo']?.completada).toBeDefined();
    expect(s.leer().lecciones).toEqual({});
    expect(s.completada('p10-arranque-directo')).toBe(true);
  });

  it('quiz: intentos, mejor puntaje y compleción al aprobar', () => {
    const s = createStore(new Memoria(), reloj());
    expect(s.registrarQuiz({ leccionId: L1, correctas: 3, total: 6, puntaje: 0.5, aprobado: false })).toBe(true);
    expect(s.completada(L1)).toBe(false);
    s.registrarQuiz({ leccionId: L1, correctas: 5, total: 6, aprobado: true }); // sin puntaje: 5/6
    s.registrarQuiz({ leccionId: L1, correctas: 4, total: 6, puntaje: 0.6667, aprobado: false });
    const q = s.entrada(L1)?.quiz;
    expect(q?.intentos).toBe(3);
    expect(q?.mejor).toBeCloseTo(0.8333, 4);
    expect(s.completada(L1)).toBe(true); // reprobar después no desmarca
  });

  it('quiz: puntaje fuera de rango se recalcula y datos inválidos se ignoran', () => {
    const s = createStore(new Memoria(), reloj());
    s.registrarQuiz({ leccionId: L1, correctas: 4, total: 5, puntaje: 80, aprobado: true });
    expect(s.entrada(L1)?.quiz?.mejor).toBe(0.8);
    expect(s.registrarQuiz({ leccionId: L1, correctas: 7, total: 5, aprobado: true })).toBe(false);
    expect(s.registrarQuiz({ leccionId: L1, correctas: 1, total: 0, aprobado: true })).toBe(false);
    expect(s.registrarQuiz({ leccionId: 'p10-x', correctas: 1, total: 1, aprobado: true })).toBe(false);
    expect(s.registrarQuiz(undefined as never)).toBe(false);
    expect(s.entrada(L1)?.quiz?.intentos).toBe(1);
  });

  it('diagnósticos de simulador', () => {
    const s = createStore(new Memoria(), reloj());
    s.registrarDiagnostico('arranque-directo', true);
    s.registrarDiagnostico('arranque-directo', false);
    s.registrarDiagnostico('arranque-directo', true);
    expect(s.leer().simuladores?.['arranque-directo']).toEqual({ diagnosticos: 3, aciertos: 2 });
    expect(s.registrarDiagnostico('../x', true)).toBe(false);
  });

  it('persiste entre instancias (recarga de página)', () => {
    const mem = new Memoria();
    const a = createStore(mem, reloj());
    a.marcarCompletada(L1);
    a.registrarDiagnostico('arranque-directo', true);
    const b = createStore(mem, reloj());
    expect(b.leer()).toEqual(a.leer());
  });

  it('reiniciar borra almacenamiento y estado', () => {
    const mem = new Memoria();
    const s = createStore(mem, reloj());
    s.marcarCompletada(L1);
    s.reiniciar();
    expect(s.leer()).toEqual(vacio());
    expect(mem.getItem(CLAVE)).toBeNull();
    expect(createStore(mem, reloj()).leer()).toEqual(vacio());
  });
});

describe('almacenamiento bloqueado o fallido', () => {
  it('storage = null: funciona en memoria', () => {
    const s = createStore(null, reloj());
    expect(s.persistente).toBe(false);
    s.marcarCompletada(L1);
    s.registrarQuiz({ leccionId: L2, correctas: 6, total: 6, aprobado: true });
    expect(s.contarCompletadas([L1, L2])).toBe(2);
    expect(JSON.parse(s.exportar()).lecciones[L1]).toBeDefined();
  });

  it('getItem/setItem lanzan SecurityError: nunca propaga la excepción', () => {
    const s = createStore(new Bloqueado(), reloj());
    expect(s.persistente).toBe(false);
    expect(() => {
      s.registrarVisita(visita(L1));
      s.marcarCompletada(L1);
      s.registrarDiagnostico('arranque-directo', true);
      s.reiniciar();
      s.marcarCompletada(L2);
      s.recargar();
      s.sincronizar({ key: CLAVE });
    }).not.toThrow();
    expect(s.completada(L2)).toBe(true);
  });

  it('cuota llena: los cambios en memoria no se pierden en el siguiente cambio', () => {
    const mem = new Lleno();
    mem.m.set(CLAVE, JSON.stringify({ v: 1, lecciones: { [L1]: { visitada: '2026-01-01T00:00:00.000Z' } } }));
    const s = createStore(mem, reloj());
    expect(s.persistente).toBe(false);
    expect(s.entrada(L1)).toBeDefined(); // se lee lo guardado
    s.marcarCompletada(L1);
    s.marcarCompletada(L2);
    expect(s.contarCompletadas([L1, L2])).toBe(2);
  });

  it('JSON dañado en el almacenamiento: empieza vacío y guarda respaldo', () => {
    const mem = new Memoria();
    mem.setItem(CLAVE, '{"v":1,"lecciones":{');
    const s = createStore(mem, reloj());
    expect(s.leer()).toEqual(vacio());
    expect(mem.getItem(CLAVE_RESPALDO)).toBe('{"v":1,"lecciones":{');
    s.marcarCompletada(L1);
    expect(JSON.parse(mem.getItem(CLAVE)!).lecciones[L1].completada).toBeDefined();
  });

  it('entradas inválidas guardadas se descartan sin perder las válidas', () => {
    const mem = new Memoria();
    mem.setItem(CLAVE, JSON.stringify({
      v: 1,
      lecciones: {
        [L1]: { visitada: '2026-11-01T10:00:00Z', completada: 'ayer', quiz: { mejor: 7, intentos: 1, ultima: '2026-11-01' } },
        'MAL ID': { visitada: '2026-11-01' },
        [L2]: 'x',
      },
      ultima: { id: L1, url: 'javascript:alert(1)', titulo: 'x', at: '2026-11-01' },
      extra: true,
    }));
    const s = createStore(mem, reloj());
    expect(s.leer()).toEqual({ v: 1, lecciones: { [L1]: { visitada: '2026-11-01T10:00:00Z' } } });
  });
});

describe('importar y exportar', () => {
  it('exportar → importar (otro navegador) reproduce el progreso', () => {
    const a = createStore(new Memoria(), reloj());
    a.registrarVisita(visita(L1, 'Ley de Ohm'));
    a.registrarQuiz({ leccionId: L1, correctas: 6, total: 6, aprobado: true });
    a.registrarDiagnostico('arranque-directo', true);
    const json = a.exportar();
    expect(JSON.parse(json)).toMatchObject({ sitio: 'julioserrano.site', v: 1 });
    const b = createStore(new Memoria(), reloj());
    const r = importar(b, json);
    expect(r).toMatchObject({ ok: true, descartados: 0 });
    expect(b.leer()).toEqual(a.leer());
  });

  it.each([
    ['no es JSON', 'hola', 'JSON válido'],
    ['es un arreglo', '[]', 'no contiene un progreso'],
    ['sin lecciones', '{"v":1}', 'no contiene un progreso'],
    ['lecciones no es objeto', '{"v":1,"lecciones":[]}', 'no contiene un progreso'],
    ['de otro sitio', '{"sitio":"otro.example","v":1,"lecciones":{}}', 'no contiene un progreso'],
    ['versión futura', '{"v":9,"lecciones":{}}', 'más nueva'],
    ['versión rara', '{"v":"1","lecciones":{}}', 'no es compatible'],
    ['demasiado grande', `{"v":1,"lecciones":{},"x":"${'a'.repeat(1_000_001)}"}`, 'demasiado grande'],
  ])('rechaza: %s', (_, json, mensaje) => {
    const mem = new Memoria();
    const s = createStore(mem, reloj());
    s.marcarCompletada(L1);
    const antes = mem.getItem(CLAVE);
    const r = importar(s, json);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain(mensaje);
    expect(mem.getItem(CLAVE)).toBe(antes); // nada cambia
    expect(s.completada(L1)).toBe(true);
  });

  it('sanea el archivo: descarta claves peligrosas y valores fuera de rango', () => {
    const json = JSON.stringify({
      v: 1,
      lecciones: {
        [L1]: { visitada: '2026-11-01', completada: '2026-11-02' },
        ['__proto__']: { visitada: '2026-11-01' },
        [L2]: { visitada: '2026-11-01', quiz: { mejor: 1.5, intentos: 2, ultima: '2026-11-01' } },
      },
      simuladores: { 'arranque-directo': { diagnosticos: 2, aciertos: 5 } },
      ultima: { id: L1, url: 'https://evil.example/', titulo: 'x', at: '2026-11-01' },
    });
    const r = validarImportacion(json);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.descartados).toBe(4); // __proto__, quiz de L2, simulador, ultima
    expect(Object.keys(r.datos.lecciones).sort()).toEqual([L2, L1].sort());
    expect(r.datos.lecciones[L2]).toEqual({ visitada: '2026-11-01' });
    expect(r.datos.simuladores).toBeUndefined();
    expect(r.datos.ultima).toBeUndefined();
    expect(({} as Record<string, unknown>)['visitada']).toBeUndefined(); // sin contaminación del prototipo
  });

  it('modo combinar no pierde nada de ninguno de los dos', () => {
    const a = createStore(new Memoria(), reloj(Date.UTC(2026, 0, 1)));
    a.marcarCompletada(L1);
    a.registrarQuiz({ leccionId: L2, correctas: 3, total: 6, aprobado: false });
    const b = createStore(new Memoria(), reloj(Date.UTC(2026, 5, 1)));
    b.registrarQuiz({ leccionId: L2, correctas: 6, total: 6, aprobado: true });
    b.registrarVisita(visita(L2, 'Arranque'));
    const r = importar(a, b.exportar(), 'combinar');
    expect(r.ok).toBe(true);
    expect(a.contarCompletadas([L1, L2])).toBe(2);
    expect(a.entrada(L2)?.quiz?.mejor).toBe(1);
    expect(a.entrada(L2)?.visitada).toBe('2026-01-01T00:02:00.000Z'); // la más antigua
    expect(a.leer().ultima?.id).toBe(L2);
  });

  it('modo reemplazar descarta lo local', () => {
    const a = createStore(new Memoria(), reloj());
    a.marcarCompletada(L1);
    importar(a, JSON.stringify({ v: 1, lecciones: { [L2]: { visitada: '2026-11-01' } } }));
    expect(a.leer()).toEqual({ v: 1, lecciones: { [L2]: { visitada: '2026-11-01' } } });
  });
});

describe('sincronización entre pestañas', () => {
  it('evento storage de la clave: la otra pestaña ve el cambio', () => {
    const mem = new Memoria();
    const p1 = createStore(mem, reloj());
    const p2 = createStore(mem, reloj());
    p1.marcarCompletada(L1);
    expect(p2.completada(L1)).toBe(false);
    expect(p2.sincronizar({ key: 'otra-clave' })).toBe(false);
    expect(p2.sincronizar({ key: CLAVE })).toBe(true);
    expect(p2.completada(L1)).toBe(true);
    expect(p2.sincronizar({ key: CLAVE })).toBe(false); // sin cambios nuevos
  });

  it('localStorage.clear() en otra pestaña (key null) reinicia', () => {
    const mem = new Memoria();
    const p1 = createStore(mem, reloj());
    p1.marcarCompletada(L1);
    const p2 = createStore(mem, reloj());
    mem.m.clear();
    expect(p2.sincronizar({ key: null })).toBe(true);
    expect(p2.leer()).toEqual(vacio());
  });

  it('leer‑modificar‑escribir: una pestaña desactualizada no pisa a la otra', () => {
    const mem = new Memoria();
    const p1 = createStore(mem, reloj());
    const p2 = createStore(mem, reloj());
    p1.marcarCompletada(L1);
    p2.marcarCompletada(L2); // sin haber recibido el evento storage
    expect(createStore(mem, reloj()).contarCompletadas([L1, L2])).toBe(2);
    expect(p2.completada(L1)).toBe(true);
  });

  it('reinicio en otra pestaña se propaga', () => {
    const mem = new Memoria();
    const p1 = createStore(mem, reloj());
    const p2 = createStore(mem, reloj());
    p1.marcarCompletada(L1);
    p2.sincronizar({ key: CLAVE });
    p1.reiniciar();
    expect(p2.sincronizar({ key: CLAVE })).toBe(true);
    expect(p2.completada(L1)).toBe(false);
  });
});

describe('sanear (propiedades)', () => {
  it('nunca lanza, devuelve datos estables (idempotente) y sin claves inválidas', () => {
    const fechaArb = fc.oneof(fc.constant('2026-11-18T12:00:00.000Z'), fc.string(), fc.integer());
    const entradaArb = fc.record({
      visitada: fechaArb,
      completada: fc.option(fechaArb, { nil: undefined }),
      quiz: fc.option(fc.record({ mejor: fc.double(), intentos: fc.integer(), ultima: fechaArb }), { nil: undefined }),
    }, { requiredKeys: [] });
    const idArb = fc.oneof(fc.constantFrom(L1, L2, 'p10-x', '__proto__', 'constructor', 'a/b/c'), fc.string());
    const progresoArb = fc.record({
      v: fc.constantFrom(1, 1, 2, '1' as unknown),
      lecciones: fc.dictionary(idArb, fc.oneof(entradaArb, fc.anything())),
      simuladores: fc.option(fc.dictionary(idArb, fc.record({ diagnosticos: fc.integer(), aciertos: fc.integer() })), { nil: undefined }),
      ultima: fc.option(fc.record({ id: idArb, url: fc.oneof(fc.constant('/cursos/a/b/'), fc.string()), titulo: fc.string(), at: fechaArb }), { nil: undefined }),
    }, { requiredKeys: ['v', 'lecciones'] });
    fc.assert(
      fc.property(fc.oneof(progresoArb, fc.anything()), (x) => {
        const r = sanear(x);
        if (!r) return;
        const otra = sanear(JSON.parse(JSON.stringify(r.datos)));
        expect(otra).toEqual({ datos: r.datos, descartados: 0 });
        for (const k of Object.keys(r.datos.lecciones)) expect(k).toMatch(/^[a-z0-9-]+(\/[a-z0-9-]+)?$/);
        if (r.datos.ultima) expect(r.datos.ultima.url.startsWith('/')).toBe(true);
      }),
      { numRuns: 400 },
    );
  });
});
