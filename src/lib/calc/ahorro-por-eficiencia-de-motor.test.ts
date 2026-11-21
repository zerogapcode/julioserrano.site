import { describe, expect, it } from 'vitest';
import tablaIE from '../../data/tablas/iec-60034-30-1-ie-60hz-4p.json';
import {
  EJEMPLO,
  HORAS_ANIO,
  IE_KW_MAX,
  KW_POR_HP,
  calcularAhorro,
  cifras,
  diferenciaPotencia,
  eficienciaIE,
  energiaAnual,
  evaluarFormulario,
  fmtDinero,
  fmtPct,
  fmtTarifa,
  leerFraccion,
  leerPotencia,
  perdidas,
  potenciaEntrada,
  potenciaKw,
  retornoSimple,
  tablaIEDesdeJson,
  type DatosIE,
  type FalloAhorro,
  type FormularioAhorro,
  type ResultadoAhorro,
} from './ahorro-por-eficiencia-de-motor.ts';

const NB = ' ';
const datos: DatosIE = tablaIEDesdeJson(tablaIE);
/** La misma tabla marcada como verificada (para comprobar que la insignia depende de la tabla). */
const datosVerificados: DatosIE = tablaIEDesdeJson({ ...tablaIE, verificado: true });

/** Fila de la tabla JSON por potencia (los valores se leen del archivo, nunca se escriben aquí). */
function filaJson(kw: number): (typeof tablaIE.filas)[number] {
  const f = tablaIE.filas.find((x) => x.kw === kw);
  if (!f) throw new Error(`la tabla no tiene la fila de ${kw} kW`);
  return f;
}

function bien(f: Partial<FormularioAhorro>, d: DatosIE | null = datos): ResultadoAhorro {
  const r = evaluarFormulario({ ...EJEMPLO, ...f }, d);
  if (!r.ok) throw new Error(`se esperaba un resultado: ${JSON.stringify(r)}`);
  return r;
}

function mal(f: Partial<FormularioAhorro>, d: DatosIE | null = datos): FalloAhorro {
  const r = evaluarFormulario({ ...EJEMPLO, ...f }, d);
  if (r.ok) throw new Error('se esperaba un fallo');
  return r;
}

describe('fórmulas (manifiesto C13: ΔkW = P_out · (1/η1 − 1/η2))', () => {
  it('ΔP, energía, costo y retorno del caso de aceptación', () => {
    // 15 kW al 80 % → P_eje = 12 kW; η 88,0 % → 93,6 %; 6000 h; 0,10 USD/kWh; 1200 USD
    const dP = diferenciaPotencia(12, 0.88, 0.936);
    expect(dP).toBeCloseTo(12 * (1 / 0.88 - 1 / 0.936), 12);
    expect(dP).toBeCloseTo(0.8159, 4);
    const dE = energiaAnual(dP, 6000);
    expect(dE).toBeCloseTo(4895.1, 1);
    expect(dE * 0.1).toBeCloseTo(489.51, 2);
    expect(retornoSimple(1200, dE * 0.1)).toBeCloseTo(2.4514, 4);
  });

  it('segundo caso: 10 kW en el eje, 85 % → 90 %, 8760 h', () => {
    const dP = diferenciaPotencia(10, 0.85, 0.9);
    expect(dP).toBeCloseTo(0.65359, 5);
    expect(energiaAnual(dP, HORAS_ANIO)).toBeCloseTo(5725.5, 1);
  });

  it('ΔP es la diferencia de pérdidas, y P_ent − P_eje son las pérdidas', () => {
    expect(potenciaEntrada(12, 0.88)).toBeCloseTo(13.636, 3);
    expect(perdidas(12, 0.88)).toBeCloseTo(1.6364, 4);
    expect(diferenciaPotencia(12, 0.88, 0.936)).toBeCloseTo(perdidas(12, 0.88) - perdidas(12, 0.936), 12);
  });

  it('HP → kW con 745,7 W/HP', () => {
    expect(KW_POR_HP).toBe(0.7457);
    expect(potenciaKw(20, 'HP')).toBeCloseTo(14.914, 3);
    expect(potenciaKw(15, 'kW')).toBe(15);
  });

  it('eficiencia fuera de (0, 1) lanza; sin ahorro el retorno es infinito', () => {
    expect(() => potenciaEntrada(10, 1)).toThrow(RangeError);
    expect(() => potenciaEntrada(10, 0)).toThrow(RangeError);
    expect(retornoSimple(1000, 0)).toBe(Number.POSITIVE_INFINITY);
    expect(retornoSimple(1000, -5)).toBe(Number.POSITIVE_INFINITY);
  });
});

describe('tabla IE (iec-60034-30-1-ie-60hz-4p)', () => {
  it('se reduce completa, ordenada y sin verificar', () => {
    expect(datos.tabla).toBe('iec-60034-30-1-ie-60hz-4p');
    expect(datos.filas).toHaveLength(tablaIE.filas.length);
    expect(datos.verificado).toBe(tablaIE.verificado);
    for (let i = 1; i < datos.filas.length; i++) expect(datos.filas[i]!.kw).toBeGreaterThan(datos.filas[i - 1]!.kw);
  });

  it('potencia tabulada: devuelve el valor de esa fila', () => {
    for (const fila of tablaIE.filas) {
      for (const clase of ['ie1', 'ie2', 'ie3', 'ie4'] as const) {
        const q = eficienciaIE(datos, fila.kw, clase);
        expect(q?.porcentaje).toBe(fila[clase]);
        expect(q?.eta).toBeCloseTo(fila[clase] / 100, 12);
        expect(q?.regla).toBe('exacta');
      }
    }
  });

  it('1 HP (0,7457 kW) y 20 HP (14,91 kW) caen en las filas de 0,75 y 15 kW', () => {
    expect(eficienciaIE(datos, potenciaKw(1, 'HP'), 'ie3')?.fila.kw).toBe(0.75);
    const q = eficienciaIE(datos, potenciaKw(20, 'HP'), 'ie3');
    expect(q?.fila.kw).toBe(15);
    expect(q?.porcentaje).toBe(filaJson(15).ie3);
  });

  it('potencia intermedia: regla del punto medio', () => {
    // Entre 3,7 y 5,5 kW el punto medio es 4,6 kW.
    const menor = eficienciaIE(datos, 4, 'ie3');
    expect(menor?.regla).toBe('menor');
    expect(menor?.porcentaje).toBe(Math.min(filaJson(3.7).ie3, filaJson(5.5).ie3));
    const medio = eficienciaIE(datos, 4.6, 'ie3');
    expect(medio?.regla).toBe('mayor');
    expect(medio?.porcentaje).toBe(Math.max(filaJson(3.7).ie3, filaJson(5.5).ie3));
    const mayor = eficienciaIE(datos, 5, 'ie1');
    expect(mayor?.porcentaje).toBe(Math.max(filaJson(3.7).ie1, filaJson(5.5).ie1));
    expect(mayor?.vecinas?.map((f) => f.kw)).toEqual([3.7, 5.5]);
  });

  it('alcance: de 0,75 kW a 200 kW (la última fila cubre hasta 200 kW)', () => {
    const ultima = tablaIE.filas[tablaIE.filas.length - 1]!;
    const q = eficienciaIE(datos, IE_KW_MAX, 'ie4');
    expect(q?.regla).toBe('ultima');
    expect(q?.porcentaje).toBe(ultima.ie4);
    expect(eficienciaIE(datos, IE_KW_MAX + 1, 'ie4')).toBeNull();
    expect(eficienciaIE(datos, 0.7, 'ie4')).toBeNull();
    expect(eficienciaIE(datos, 0, 'ie4')).toBeNull();
  });
});

describe('lectura de campos', () => {
  it('eficiencia y carga en porcentaje o en fracción, con coma o punto', () => {
    expect(leerFraccion('93,6')).toBeCloseTo(0.936, 12);
    expect(leerFraccion('93.6 %')).toBeCloseTo(0.936, 12);
    expect(leerFraccion('0,936')).toBeCloseTo(0.936, 12);
    expect(leerFraccion('80')).toBeCloseTo(0.8, 12);
    expect(leerFraccion('')).toBeUndefined();
    expect(leerFraccion('abc')).toBeNull();
  });

  it('potencia con unidad escrita', () => {
    expect(leerPotencia('20 HP', 'kW')).toEqual({ valor: 20, unidad: 'HP' });
    expect(leerPotencia('7,5 kw', 'HP')).toEqual({ valor: 7.5, unidad: 'kW' });
    expect(leerPotencia('15', 'HP')).toEqual({ valor: 15, unidad: 'HP' });
  });
});

describe('evaluarFormulario: caso de aceptación (ejemplo de la página)', () => {
  const r = bien({});

  it('números', () => {
    expect(r.Peje).toBeCloseTo(12, 12);
    expect(r.dP).toBeCloseTo(0.81585, 5);
    expect(r.dE).toBeCloseTo(4895.1, 1);
    expect(r.ahorro).toBeCloseTo(489.51, 2);
    expect(r.retorno).toBeCloseTo(2.4514, 4);
    expect(r.reduccionPerdidas).toBeCloseTo(0.4986, 4);
    expect(r.actual.Pent).toBeCloseTo(13.636, 3);
    expect(r.nuevo.Pent).toBeCloseTo(12.821, 3);
    expect(r.revision).toBe(false);
    expect(r.avisos).toEqual([]);
  });

  it('cifras con coma decimal y unidades', () => {
    expect(r.cifras.map((c) => c.valor)).toEqual([
      `489,51${NB}USD`,
      `4895${NB}kWh`,
      `0,8159${NB}kW`,
      `2,5${NB}años`,
    ]);
    expect(r.cifras[3]?.detalle).toBe(`29${NB}meses: 1200${NB}USD ÷ 489,51${NB}USD/año`);
    expect(r.cifras[0]?.principal).toBe(true);
    expect(r.cifras.every((c) => !c.revision)).toBe(true);
  });

  it('pasos «Cómo se calculó» con los datos', () => {
    const texto = r.pasos.map((p) => `${p.titulo}: ${p.html}`).join('\n');
    expect(r.pasos).toHaveLength(8);
    expect(texto).toContain(`<strong>12${NB}kW</strong>`);
    expect(texto).toContain('1/0,88 − 1/0,936');
    expect(texto).toContain(`<strong>4895,1${NB}kWh</strong>`);
    expect(texto).toContain(`<strong>489,51${NB}USD</strong>`);
    expect(texto).toContain(`1200${NB}USD`);
    expect(texto).not.toMatch(/\d\.\d/);
  });

  it('tabla comparativa y resumen', () => {
    expect(r.comparacion.map((f) => f.magnitud)).toContain('Pérdidas');
    const perd = r.comparacion.find((f) => f.magnitud === 'Pérdidas')!;
    expect(perd.actual.texto).toBe(`1,636${NB}kW`);
    expect(perd.diferencia.texto).toBe(`−${NB}49,9${NB}%`);
    expect(r.resumen).toBe(
      `Ahorras 4895${NB}kWh al año (0,8159${NB}kW menos de la red), unos 489,51${NB}USD al año. ` +
        `La inversión se recupera en 2,5${NB}años (29${NB}meses).`,
    );
  });
});

describe('evaluarFormulario: tabla IE e insignia «En revisión técnica»', () => {
  it('eficiencias de la tabla para 20 HP: IE1 → IE3', () => {
    const r = bien({ P: '20', unidad: 'HP', fuente1: 'ie1', fuente2: 'ie3' });
    expect(r.Pplaca).toBeCloseTo(14.914, 3);
    expect(r.actual.eta).toBeCloseTo(filaJson(15).ie1 / 100, 12);
    expect(r.nuevo.eta).toBeCloseTo(filaJson(15).ie3 / 100, 12);
    expect(r.dP).toBeCloseTo(r.Peje * (1 / r.actual.eta - 1 / r.nuevo.eta), 12);
    // tabla sin verificar → todo lo que depende de ella lleva la insignia
    expect(r.revision).toBe(!tablaIE.verificado);
    expect(r.cifras.every((c) => c.revision === !tablaIE.verificado)).toBe(true);
    const eta = r.comparacion.find((f) => f.magnitud.startsWith('Eficiencia'))!;
    expect(eta.actual.revision).toBe(!tablaIE.verificado);
    expect(r.pasos[1]?.titulo).toContain('IE1');
    expect(r.pasos[1]?.revision).toBe(!tablaIE.verificado);
    expect(r.pasos[1]?.nota).toContain(`15${NB}kW`);
    expect(r.avisos.some((a) => a.includes('rebobinado'))).toBe(true);
  });

  it('con datos de placa no hay insignia aunque la tabla esté sin verificar', () => {
    const r = bien({ fuente1: 'placa', fuente2: 'placa' });
    expect(r.revision).toBe(false);
    expect(r.pasos.every((p) => !p.revision)).toBe(true);
  });

  it('solo un motor de la tabla: la insignia va en su celda y en los resultados', () => {
    const r = bien({ fuente2: 'ie3' });
    const eta = r.comparacion.find((f) => f.magnitud.startsWith('Eficiencia'))!;
    expect(eta.actual.revision).toBe(false);
    expect(eta.nuevo.revision).toBe(true);
    expect(r.cifras[0]?.revision).toBe(true);
  });

  it('con la tabla verificada desaparece la insignia', () => {
    const r = bien({ fuente1: 'ie1', fuente2: 'ie3' }, datosVerificados);
    expect(r.revision).toBe(false);
    expect(r.resumen).not.toContain('revisión');
  });

  it('potencia fuera de la tabla o tabla ausente → error en el selector', () => {
    expect(mal({ P: '250', unidad: 'kW', fuente2: 'ie3' }).errores.fuente2).toContain('escribe la eficiencia de placa');
    expect(mal({ P: '0,5', fuente1: 'ie2' }).errores.fuente1).toBeDefined();
    expect(mal({ fuente1: 'ie2' }, null).errores.fuente1).toContain('no está disponible');
    // Con datos de placa, cualquier potencia vale.
    expect(bien({ P: '250' }).dP).toBeGreaterThan(0);
  });
});

describe('evaluarFormulario: validación y avisos', () => {
  it('campos obligatorios vacíos', () => {
    const r = mal({ P: '', eta1: '', eta2: '', horas: '' });
    expect(r.faltan).toEqual(['P', 'eta1', 'eta2', 'horas']);
    expect(r.errores).toEqual({});
  });

  it('la eficiencia de un motor de tabla no se pide', () => {
    const r = mal({ eta1: '', eta2: '', fuente2: 'ie3' });
    expect(r.faltan).toEqual(['eta1']);
  });

  it('valores ilegibles o fuera de rango', () => {
    expect(mal({ P: 'abc' }).errores.P).toContain('coma o punto');
    expect(mal({ P: 'abc' }).faltan).not.toContain('P');
    expect(mal({ eta2: '100' }).errores.eta2).toBeDefined();
    expect(mal({ eta1: '0' }).errores.eta1).toBeDefined();
    expect(mal({ horas: '9000' }).errores.horas).toContain('8760');
    expect(mal({ horas: '0' }).errores.horas).toBeDefined();
    expect(mal({ carga: '200' }).errores.carga).toBeDefined();
    expect(mal({ tarifa: '0' }).errores.tarifa).toBeDefined();
    expect(mal({ inversion: '-5' }).errores.inversion).toBeDefined();
  });

  it('carga vacía = 100 %; tarifa e inversión son opcionales', () => {
    const r = bien({ carga: '', tarifa: '', inversion: '' });
    expect(r.carga).toBe(1);
    expect(r.Peje).toBe(15);
    expect(r.ahorro).toBeUndefined();
    expect(r.retorno).toBeUndefined();
    expect(r.cifras[0]?.titulo).toBe('Energía ahorrada al año');
    expect(r.cifras[0]?.principal).toBe(true);
    expect(r.pasos).toHaveLength(6);
  });

  it('inversión sin tarifa: aviso y sin retorno', () => {
    const r = bien({ tarifa: '' });
    expect(r.retorno).toBeUndefined();
    expect(r.avisos.some((a) => a.includes('costo del kWh'))).toBe(true);
  });

  it('motor nuevo menos eficiente: ΔP negativa, aviso y sin retorno', () => {
    const r = bien({ eta1: '93,6', eta2: '88' });
    expect(r.dP).toBeCloseTo(-0.81585, 5);
    expect(r.retorno).toBe(Number.POSITIVE_INFINITY);
    expect(r.cifras.find((c) => c.titulo.startsWith('Retorno'))?.valor).toBe('no se recupera');
    expect(r.avisos[0]).toContain('menos eficiente');
    expect(r.resumen).toContain('no ahorra');
  });

  it('avisos de carga baja y de sobrecarga', () => {
    expect(bien({ carga: '40' }).avisos.some((a) => a.includes('50'))).toBe(true);
    expect(bien({ carga: '110' }).avisos.some((a) => a.includes('sobrecargado'))).toBe(true);
  });

  it('moneda en bolívares', () => {
    const r = bien({ moneda: 'Bs', tarifa: '2,5', inversion: '' });
    // 4895,10 kWh × 2,5 Bs./kWh = 12 237,76 Bs. (miles con espacio fino)
    expect(r.ahorro).toBeCloseTo(12237.76, 2);
    expect(r.cifras[0]?.valor).toBe(`12 237,76${NB}Bs.`);
    expect(r.pasos.at(-1)?.html).toContain(`2,50${NB}Bs./kWh`);
  });
});

describe('formato', () => {
  it('coma decimal, espacio no separable y miles', () => {
    expect(fmtPct(0.936)).toBe(`93,6${NB}%`);
    expect(fmtDinero(489.5104, 'USD')).toBe(`489,51${NB}USD`);
    expect(fmtDinero(1200, 'USD')).toBe(`1200${NB}USD`);
    expect(fmtDinero(12237.76, 'Bs')).toBe(`12 237,76${NB}Bs.`);
    expect(fmtTarifa(0.1)).toBe('0,10');
    expect(fmtTarifa(0.0123)).toBe('0,0123');
    expect(cifras(0.815851)).toBe('0,8159');
  });

  it('calcularAhorro acepta números ya leídos', () => {
    const r = calcularAhorro({ P: 15, carga: 0.8, eta1: 0.88, eta2: 0.936, horas: 6000 }, datos);
    expect(r.ok && r.dE).toBeCloseTo(4895.1, 1);
  });
});
