import { describe, expect, it } from 'vitest';
import tabla8 from '../../data/tablas/cen-cap9-tabla-8.json';
import tablaEmt from '../../data/tablas/cen-cap9-tabla-4-emt.json';
import tablaRmc from '../../data/tablas/cen-cap9-tabla-4-rmc.json';
import tablaPvc40 from '../../data/tablas/cen-cap9-tabla-4-pvc40.json';
import {
  EJEMPLOS,
  MODOS,
  MM2_POR_CMIL,
  areaAwgMm2,
  awgDesdeArea,
  buscarCalibre,
  buscarTubo,
  calibreDesdeArea,
  calibresDesdeTabla,
  convertir,
  convertirLongitud,
  convertirPotencia,
  convertirTemperatura,
  deslizamiento,
  diametroAwgMm,
  leerConUnidad,
  leerTamanoTubo,
  numeroAwg,
  polosDesdeVelocidad,
  pulgadasComercial,
  tubosDesdeTabla,
  velocidadSincronica,
  type Campos,
  type DatosConversor,
  type Modo,
  type ResultadoFallo,
  type ResultadoOk,
} from './conversor-de-unidades.ts';

const datos: DatosConversor = {
  calibres: calibresDesdeTabla(tabla8),
  tubos: {
    emt: tubosDesdeTabla(tablaEmt, 'emt'),
    rmc: tubosDesdeTabla(tablaRmc, 'rmc'),
    pvc40: tubosDesdeTabla(tablaPvc40, 'pvc40'),
  },
};

function bien(modo: Modo, campos: Campos): ResultadoOk {
  const r = convertir(modo, campos, datos);
  if (r.estado !== 'ok') throw new Error(`se esperaba un resultado: ${JSON.stringify(r)}`);
  return r;
}

function mal(modo: Modo, campos: Campos): ResultadoFallo {
  const r = convertir(modo, campos, datos);
  if (r.estado === 'ok') throw new Error(`se esperaba un fallo: ${JSON.stringify(r)}`);
  return r;
}

/** Quita los espacios no separables y finos para comparar textos. */
const plano = (s: string): string => s.replace(/[  ]/g, ' ');
const valor = (r: ResultadoOk, titulo: string): string => plano(r.cifras.find((c) => c.titulo === titulo)?.valor ?? '');

/* ================================================================== aceptación (manifiesto C04) */

describe('ACEPTACIÓN (manifiesto C04)', () => {
  it('10 HP = 7,457 kW', () => {
    expect(convertirPotencia(10, 'HP').kW).toBeCloseTo(7.457, 6);
    const r = bien('potencia', { 'pot-valor': '10', 'pot-unidad': 'HP' });
    expect(valor(r, 'Kilovatios')).toBe('7,457 kW');
    expect(plano(r.resumen)).toContain('10 HP = 7,457 kW');
  });

  it('12 AWG = 3,31 mm² (Tabla 8 del Capítulo 9, leída del JSON)', () => {
    const c = buscarCalibre(datos.calibres, '12');
    expect(c?.mm2).toBe(3.31);
    const r = bien('calibre', { 'cal-sentido': 'awg', 'cal-calibre': '12' });
    expect(valor(r, 'Sección')).toBe('3,31 mm²');
    expect(r.resaltar).toEqual(['12']);
  });

  it('4 polos a 1750 rpm (60 Hz) da s = 2,78 %', () => {
    const ns = velocidadSincronica(60, 4);
    expect(ns).toBe(1800);
    const s = deslizamiento(ns, 1750);
    expect(s).toBeCloseTo(0.027778, 6);
    expect(Number((s * 100).toFixed(2))).toBe(2.78);
    const r = bien('velocidad', { 'vel-f': '60', 'vel-polos': '4', 'vel-n': '1750' });
    expect(valor(r, 'Velocidad sincrónica')).toBe('1800 rpm');
    expect(valor(r, 'Deslizamiento')).toBe('2,78 %');
  });
});

/* ================================================================== potencia */

describe('potencia', () => {
  it('usa 745,7 W por HP y 735,5 W por CV', () => {
    const r = convertirPotencia(1, 'HP');
    expect(r.W).toBe(745.7);
    expect(r.CV).toBeCloseTo(745.7 / 735.5, 10);
    expect(convertirPotencia(1, 'CV').W).toBe(735.5);
    expect(convertirPotencia(7.457, 'kW').HP).toBeCloseTo(10, 10);
    expect(convertirPotencia(7457, 'W').kW).toBeCloseTo(7.457, 10);
  });

  it('la unidad escrita manda sobre el selector y acepta coma decimal', () => {
    const r = bien('potencia', { 'pot-valor': '7,5 kW', 'pot-unidad': 'HP' });
    expect(valor(r, 'Kilovatios')).toBe('7,5 kW');
    expect(valor(r, 'Caballos de fuerza')).toBe('10,06 HP');
    expect(valor(r, 'Caballos de vapor')).toBe('10,2 CV');
  });

  it('pasos con los factores de conversión', () => {
    const r = bien('potencia', EJEMPLOS.potencia);
    expect(plano(r.pasos[0]?.lineas[0] ?? '')).toBe('P = 10 HP · 745,7 W/HP = 7457 W');
  });

  it('errores: negativo, unidad desconocida, vacío', () => {
    expect(mal('potencia', { 'pot-valor': '-3', 'pot-unidad': 'HP' }).errores['pot-valor']).toMatch(/negativa/);
    expect(mal('potencia', { 'pot-valor': '3 MW', 'pot-unidad': 'HP' }).errores['pot-valor']).toMatch(/No reconozco/);
    const v = mal('potencia', { 'pot-valor': '', 'pot-unidad': 'HP' });
    expect(v.estado).toBe('incompleto');
    expect(v.faltan).toEqual(['pot-valor']);
  });

  it('avisa cuando «1.500» pudo ser mil quinientos', () => {
    const r = bien('potencia', { 'pot-valor': '1.500', 'pot-unidad': 'W' });
    expect(r.avisos.join(' ')).toMatch(/sin punto/);
  });
});

/* ================================================================== temperatura */

describe('temperatura', () => {
  it('°C ↔ °F ↔ K', () => {
    expect(convertirTemperatura(75, 'C').F).toBeCloseTo(167, 10);
    expect(convertirTemperatura(90, 'C').F).toBeCloseTo(194, 10);
    expect(convertirTemperatura(-40, 'F').C).toBeCloseTo(-40, 10);
    expect(convertirTemperatura(212, 'F').C).toBeCloseTo(100, 10);
    expect(convertirTemperatura(0, 'K').C).toBeCloseTo(-273.15, 10);
    expect(convertirTemperatura(30, 'C').K).toBeCloseTo(303.15, 10);
  });

  it('resultado con coma decimal y aviso de diferencias', () => {
    const r = bien('temperatura', { 'tem-valor': '75', 'tem-unidad': 'C' });
    expect(valor(r, 'Grados Fahrenheit')).toBe('167 °F');
    expect(valor(r, 'Kelvin')).toBe('348,15 K');
    expect(plano(r.pasos[1]?.lineas[0] ?? '')).toBe('ΔT = 75 °C · 1,8 = 135 °F');
    const f = bien('temperatura', { 'tem-valor': '100 ºF', 'tem-unidad': 'C' });
    expect(valor(f, 'Grados Celsius')).toBe('37,78 °C');
  });

  it('rechaza temperaturas bajo el cero absoluto', () => {
    expect(mal('temperatura', { 'tem-valor': '-300', 'tem-unidad': 'C' }).errores['tem-valor']).toMatch(/cero absoluto/);
    expect(bien('temperatura', { 'tem-valor': '0', 'tem-unidad': 'K' }).estado).toBe('ok');
  });
});

/* ================================================================== longitud */

describe('longitud', () => {
  it('m ↔ ft ↔ mm ↔ pulg', () => {
    expect(convertirLongitud(1, 'ft').m).toBeCloseTo(0.3048, 12);
    expect(convertirLongitud(1, 'in').mm).toBeCloseTo(25.4, 12);
    expect(convertirLongitud(1, 'ft').in).toBeCloseTo(12, 12);
    expect(convertirLongitud(100, 'm').ft).toBeCloseTo(328.084, 3);
  });

  it('formato con 4 cifras y miles con espacio fino', () => {
    const r = bien('longitud', { 'lon-valor': '100', 'lon-unidad': 'm' });
    expect(valor(r, 'Pies')).toBe('328,1 ft');
    expect(valor(r, 'Milímetros')).toBe('100 000 mm');
    expect(r.cifras.find((c) => c.titulo === 'Milímetros')?.valor).toContain(' ');
  });

  it("reconoce ' y \" como pies y pulgadas", () => {
    expect(valor(bien('longitud', { 'lon-valor': "500'", 'lon-unidad': 'm' }), 'Metros')).toBe('152,4 m');
    expect(valor(bien('longitud', { 'lon-valor': '0,75"', 'lon-unidad': 'm' }), 'Milímetros')).toBe('19,05 mm');
  });
});

/* ================================================================== velocidad */

describe('velocidad del motor', () => {
  it('n_s = 120·f/P', () => {
    expect(velocidadSincronica(60, 2)).toBe(3600);
    expect(velocidadSincronica(60, 6)).toBe(1200);
    expect(velocidadSincronica(50, 4)).toBe(1500);
  });

  it('deduce los polos desde la velocidad de placa', () => {
    expect(polosDesdeVelocidad(60, 1750)).toBe(4);
    expect(polosDesdeVelocidad(60, 3500)).toBe(2);
    expect(polosDesdeVelocidad(60, 1160)).toBe(6);
    expect(polosDesdeVelocidad(60, 1800)).toBe(4);
    expect(polosDesdeVelocidad(60, 880)).toBe(8);
    expect(polosDesdeVelocidad(60, 3700)).toBeNull();
    expect(polosDesdeVelocidad(60, 0)).toBeNull();
    const r = bien('velocidad', { 'vel-f': '60', 'vel-polos': '', 'vel-n': '1750 rpm' });
    expect(valor(r, 'Número de polos')).toBe('4');
    expect(valor(r, 'Deslizamiento')).toBe('2,78 %');
    expect(r.pasos[0]?.titulo).toMatch(/polos/);
  });

  it('frecuencia del rotor y diferencia de velocidades', () => {
    const r = bien('velocidad', EJEMPLOS.velocidad);
    expect(valor(r, 'Diferencia')).toBe('50 rpm');
    expect(valor(r, 'Frecuencia del rotor')).toBe('1,67 Hz');
  });

  it('solo polos: n_s sin deslizamiento', () => {
    const r = bien('velocidad', { 'vel-f': '60', 'vel-polos': '6', 'vel-n': '' });
    expect(valor(r, 'Velocidad sincrónica')).toBe('1200 rpm');
    expect(r.cifras.some((c) => c.titulo === 'Deslizamiento')).toBe(false);
  });

  it('avisos y errores', () => {
    expect(bien('velocidad', { 'vel-f': '50', 'vel-polos': '4', 'vel-n': '1450' }).avisos.join(' ')).toMatch(/60 Hz/);
    expect(bien('velocidad', { 'vel-f': '60', 'vel-polos': '4', 'vel-n': '1850' }).avisos.join(' ')).toMatch(/negativo/);
    expect(bien('velocidad', { 'vel-f': '60', 'vel-polos': '2', 'vel-n': '1750' }).avisos.join(' ')).toMatch(/10 %/);
    expect(mal('velocidad', { 'vel-f': '60', 'vel-polos': '', 'vel-n': '' }).faltan).toEqual(['vel-polos', 'vel-n']);
    expect(mal('velocidad', { 'vel-f': '60', 'vel-polos': '3', 'vel-n': '' }).errores['vel-polos']).toMatch(/par/);
    expect(mal('velocidad', { 'vel-f': '60', 'vel-polos': '', 'vel-n': '4000' }).errores['vel-n']).toMatch(/2 polos/);
    expect(mal('velocidad', { 'vel-f': '0', 'vel-polos': '4', 'vel-n': '' }).errores['vel-f']).toMatch(/mayor que cero/);
  });
});

/* ================================================================== calibres */

describe('calibres AWG/kcmil ↔ mm²', () => {
  it('lee los 26 renglones de la Tabla 8, ordenados por sección', () => {
    const c = datos.calibres.calibres;
    expect(c).toHaveLength(26);
    expect(c[0]?.etiqueta.replace(' ', ' ')).toBe('18 AWG');
    expect(c[c.length - 1]?.etiqueta.replace(' ', ' ')).toBe('1000 kcmil');
    for (let i = 1; i < c.length; i++) expect((c[i]?.mm2 ?? 0) > (c[i - 1]?.mm2 ?? 0)).toBe(true);
    expect(datos.calibres.verificado).toBe(tabla8.verificado);
  });

  it('los kcmil se convierten a cmil por definición', () => {
    expect(buscarCalibre(datos.calibres, '250 kcmil')?.cmil).toBe(250000);
    expect(buscarCalibre(datos.calibres, '250 MCM')?.mm2).toBe(127);
  });

  it('busca calibres escritos de varias formas', () => {
    expect(buscarCalibre(datos.calibres, '#12')?.calibre).toBe('12');
    expect(buscarCalibre(datos.calibres, '12 AWG')?.calibre).toBe('12');
    expect(buscarCalibre(datos.calibres, '0000')?.calibre).toBe('4/0');
    expect(buscarCalibre(datos.calibres, '2/0')?.calibre).toBe('2/0');
    expect(buscarCalibre(datos.calibres, '5')).toBeNull();
    expect(buscarCalibre(datos.calibres, '12 kcmil')).toBeNull();
  });

  it('la fórmula AWG reproduce la tabla en todos los calibres AWG (±1 %)', () => {
    for (const c of datos.calibres.calibres) {
      const n = numeroAwg(c.calibre);
      if (n === null) {
        expect(Math.abs((c.cmil * MM2_POR_CMIL) / c.mm2 - 1)).toBeLessThan(0.01);
      } else {
        expect(Math.abs(areaAwgMm2(n) / c.mm2 - 1)).toBeLessThan(0.01);
        expect(Math.abs((c.cmil * MM2_POR_CMIL) / c.mm2 - 1)).toBeLessThan(0.01);
      }
    }
  });

  it('número AWG y diámetro', () => {
    expect(numeroAwg('1/0')).toBe(0);
    expect(numeroAwg('4/0')).toBe(-3);
    expect(numeroAwg('250')).toBeNull();
    expect(diametroAwgMm(36)).toBeCloseTo(0.127, 12);
    expect(diametroAwgMm(-3)).toBeCloseTo(11.684, 3);
    expect(awgDesdeArea(areaAwgMm2(12))).toBeCloseTo(12, 10);
    expect(diametroAwgMm(6) / diametroAwgMm(12)).toBeCloseTo(2, 1);
  });

  it('mm² → calibre: exacto, entre dos y fuera de la tabla', () => {
    expect(calibreDesdeArea(datos.calibres, 3.3).exacto?.calibre).toBe('12');
    const u = calibreDesdeArea(datos.calibres, 4);
    expect(u.inferior?.calibre).toBe('12');
    expect(u.superior?.calibre).toBe('10');
    expect(calibreDesdeArea(datos.calibres, 600).superior).toBeUndefined();
    expect(calibreDesdeArea(datos.calibres, 0.5).inferior).toBeUndefined();

    const r = bien('calibre', { 'cal-sentido': 'mm2', 'cal-mm2': '4 mm²' });
    expect(valor(r, 'Inmediato superior')).toBe('10 AWG');
    expect(valor(r, 'Inmediato inferior')).toBe('12 AWG');
    expect(r.resaltar).toEqual(['10', '12']);
    expect(r.pasos.some((p) => p.lineas.some((l) => l.includes('11,2')))).toBe(true);

    const e = bien('calibre', { 'cal-sentido': 'mm2', 'cal-mm2': '3,31' });
    expect(valor(e, 'Calibre')).toBe('12 AWG');

    const g = bien('calibre', { 'cal-sentido': 'mm2', 'cal-mm2': '600' });
    expect(g.avisos.join(' ')).toMatch(/más grueso/);
    expect(mal('calibre', { 'cal-sentido': 'mm2', 'cal-mm2': '0' }).errores['cal-mm2']).toMatch(/mayor que cero/);
  });

  it('marca «revisión» los valores que salen de una tabla sin verificar', () => {
    const r = bien('calibre', { 'cal-sentido': 'awg', 'cal-calibre': '12' });
    expect(r.cifras.find((c) => c.titulo === 'Sección')?.revision).toBe(!tabla8.verificado || undefined);
    expect(r.cifras.find((c) => c.titulo === 'Diámetro sólido equivalente')?.revision).toBeUndefined();
    const verificada = { ...datos, calibres: { ...datos.calibres, verificado: true } };
    const v = convertir('calibre', { 'cal-sentido': 'awg', 'cal-calibre': '12' }, verificada);
    expect(v.estado === 'ok' && v.cifras.some((c) => c.revision)).toBe(false);
  });
});

/* ================================================================== tubería */

describe('tubería: tamaño comercial ↔ designación métrica', () => {
  it('lee las tres secciones de la Tabla 4', () => {
    for (const t of ['emt', 'rmc', 'pvc40'] as const) {
      expect(datos.tubos[t].tubos).toHaveLength(10);
      expect(datos.tubos[t].tubos.map((x) => x.metrico)).toEqual([16, 21, 27, 35, 41, 53, 63, 78, 91, 103]);
    }
  });

  it('interpreta tamaños escritos de varias formas', () => {
    expect(pulgadasComercial('1 1/4')).toBe(1.25);
    expect(leerTamanoTubo('3/4')).toEqual({ estado: 'comercial', pulgadas: 0.75 });
    expect(leerTamanoTubo('1-1/4"')).toEqual({ estado: 'comercial', pulgadas: 1.25 });
    expect(leerTamanoTubo('1¼')).toEqual({ estado: 'comercial', pulgadas: 1.25 });
    expect(leerTamanoTubo('1,5 pulg')).toEqual({ estado: 'comercial', pulgadas: 1.5 });
    expect(leerTamanoTubo('21 mm')).toEqual({ estado: 'metrico', designador: 21 });
    expect(leerTamanoTubo('21')).toEqual({ estado: 'numero', valor: 21 });
    expect(leerTamanoTubo('M21').estado).toBe('error');
    expect(leerTamanoTubo('').estado).toBe('vacio');
  });

  it('busca en ambos sentidos', () => {
    const emt = datos.tubos.emt;
    const a = buscarTubo(emt, leerTamanoTubo('3/4'));
    expect(a.ok && a.tubo.metrico).toBe(21);
    const b = buscarTubo(emt, leerTamanoTubo('35'));
    expect(b.ok && b.tubo.comercial).toBe('1 1/4');
    expect(b.ok && b.desde).toBe('metrico');
    const c = buscarTubo(emt, leerTamanoTubo('2'));
    expect(c.ok && c.tubo.metrico).toBe(53);
    expect(buscarTubo(emt, leerTamanoTubo('5')).ok).toBe(false);
    expect(buscarTubo(emt, leerTamanoTubo('25')).ok).toBe(false);
  });

  it('el diámetro interno depende del tipo de tubo', () => {
    const emt = bien('tuberia', { 'tub-tipo': 'emt', 'tub-tamano': '3/4' });
    const pvc = bien('tuberia', { 'tub-tipo': 'pvc40', 'tub-tamano': '3/4' });
    expect(valor(emt, 'Designación métrica')).toBe('21');
    expect(valor(emt, 'Diámetro interno')).toBe('20,9 mm');
    expect(valor(pvc, 'Diámetro interno')).toBe('20,4 mm');
    expect(emt.resaltar).toEqual(['3/4']);
    expect(emt.pasos.some((p) => p.lineas.some((l) => plano(l).includes('19,05 mm')))).toBe(true);
  });

  it('el resumen empieza por el dato', () => {
    expect(plano(bien('tuberia', { 'tub-tipo': 'emt', 'tub-tamano': '3/4' }).resumen)).toMatch(/^EMT de tamaño comercial 3\/4 = designación métrica 21/);
    expect(plano(bien('tuberia', { 'tub-tipo': 'rmc', 'tub-tamano': '35' }).resumen)).toMatch(/^RMC de designación métrica 35 = tamaño comercial 1 1\/4/);
  });

  it('error con la lista de tamaños válidos', () => {
    expect(mal('tuberia', { 'tub-tipo': 'rmc', 'tub-tamano': '5' }).errores['tub-tamano']).toMatch(/de 1\/2 a 4/);
  });
});

/* ================================================================== generales */

describe('generales', () => {
  it('todos los ejemplos dan resultado', () => {
    for (const m of MODOS) expect(convertir(m, EJEMPLOS[m], datos).estado).toBe('ok');
  });

  it('leerConUnidad', () => {
    expect(leerConUnidad('75 °C', { '°c': 'C' })).toEqual({ estado: 'ok', valor: 75, unidad: 'C' });
    expect(leerConUnidad('3,5', {})).toEqual({ estado: 'ok', valor: 3.5 });
    expect(leerConUnidad('abc', {}).estado).toBe('error');
    expect(leerConUnidad('  ', {}).estado).toBe('vacio');
  });

  it('los textos usan coma decimal y nunca punto decimal', () => {
    for (const m of MODOS) {
      const r = bien(m, EJEMPLOS[m]);
      const textos = [r.resumen, ...r.cifras.map((c) => c.valor), ...r.pasos.flatMap((p) => p.lineas)];
      for (const t of textos) expect(t).not.toMatch(/\d\.\d/);
    }
  });
});
