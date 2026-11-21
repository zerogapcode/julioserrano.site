/**
 * Arma la configuración del banco a partir del frontmatter del simulador (build y pruebas).
 * No lo importa el navegador: arrastra el parser del DSL. El navegador recibe el resultado en JSON.
 */
import type { FaultKind, Netlist } from '../../ladder/types.ts';
import { compilar, parseEsquema, textoErrores } from '../../ladder/index.ts';
import { validarFalla } from '../../ladder/faults.ts';
import { opcionesDx, puntosBanco } from './puntos.ts';
import { RUTAS } from './rutas.ts';
import type { ConfigBanco, FallaBanco, Nivel, PasoRuta } from './tipos.ts';

/** Falla tal como está en el frontmatter (`cableado` en DSL). */
export interface FallaEntrada {
  id: string;
  nivel: Nivel;
  tipo: FaultKind;
  objetivo: string;
  sintoma: string;
  explicacion: string;
  medicionClave?: string | undefined;
  cableado?: string | undefined;
}

/** Compila un circuito del DSL o lanza un error con el lugar del problema. */
export function compilarCircuito(dsl: string, donde: string): Netlist {
  const p = parseEsquema(dsl);
  if (!p.programa || p.errores.length) throw new Error(`${donde}: ${textoErrores(p.errores)}`);
  return compilar(p.programa);
}

export function crearConfig(id: string, circuito: string, fallas: readonly FallaEntrada[]): ConfigBanco {
  const principal = compilarCircuito(circuito, `simulador «${id}», circuito`);
  const cableados: Netlist[] = [];
  const lista: FallaBanco[] = fallas.map((f) => {
    const base: FallaBanco = { id: f.id, nivel: f.nivel, tipo: f.tipo, objetivo: f.objetivo, sintoma: f.sintoma, explicacion: f.explicacion };
    if (f.medicionClave) base.medicionClave = f.medicionClave;
    if (f.cableado) {
      cableados.push(compilarCircuito(f.cableado, `simulador «${id}», falla ${f.id} (cableado)`));
      base.cableado = cableados.length - 1;
    } else {
      const e = validarFalla(principal, f.objetivo, f.tipo);
      if (e) throw new Error(`simulador «${id}», falla ${f.id}: ${e}`);
    }
    return base;
  });
  const rutas: Record<string, PasoRuta[]> = {};
  for (const f of lista) {
    const r = RUTAS[f.id];
    if (r) rutas[f.id] = [...r];
  }
  return { id, principal, cableados, fallas: lista, rutas, puntos: puntosBanco(principal), opciones: opcionesDx(principal) };
}
