/**
 * Valida contenido sin construir el sitio.
 *
 *   node scripts/validar.ts <archivo o carpeta…> [--estricto] [--global] [--json] [--detalle]
 *   npm run validar -- src/content/cursos/05-control/04-arranque-directo-con-retencion/
 *
 * Sin rutas valida todo src/content y src/data/tablas e incluye la consistencia global.
 *   --estricto  los avisos también hacen fallar (código de salida 1)
 *   --global    añade la consistencia global (ids únicos, referencias, numeración, glosario)
 *   --json      salida en JSON (para otras herramientas)
 *   --detalle   lista también los borradores sin problemas
 * Código de salida: 0 sin errores · 1 con errores · 2 uso incorrecto.
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import { encontrarRaiz, formatearInforme, RAIZ_REPO, validarRutas } from './lib-validacion.ts';

const AYUDA = `Uso: node scripts/validar.ts <archivo o carpeta de contenido…> [--estricto] [--global] [--json] [--detalle]
Ejemplos:
  npm run validar -- src/content/cursos/05-control/04-arranque-directo-con-retencion/
  npm run validar -- src/content/fichas/f11-esquemas-basicos-de-mando/index.mdx --estricto
  npm run validar                      (todo el contenido + consistencia global)`;

async function main(argv: string[]): Promise<number> {
  const banderas = new Set(argv.filter((a) => a.startsWith('--')));
  const rutas = argv.filter((a) => !a.startsWith('--'));
  if (banderas.has('--ayuda') || banderas.has('--help')) {
    console.log(AYUDA);
    return 0;
  }
  const conocidas = ['--estricto', '--global', '--json', '--detalle'];
  for (const b of banderas)
    if (!conocidas.includes(b)) {
      console.error(`Opción desconocida: ${b}\n${AYUDA}`);
      return 2;
    }
  for (const r of rutas)
    if (!existsSync(r)) {
      console.error(`✖ No existe: ${r}`);
      return 2;
    }
  const estricto = banderas.has('--estricto');
  const global = banderas.has('--global') || rutas.length === 0;
  const t0 = performance.now();
  // Cada ruta se valida contra su raíz de contenido (el repositorio o una carpeta de fixtures).
  const grupos = new Map<string, string[]>();
  if (!rutas.length) grupos.set(RAIZ_REPO, []);
  for (const r of rutas) {
    const raiz = encontrarRaiz(path.resolve(r));
    grupos.set(raiz, [...(grupos.get(raiz) ?? []), path.resolve(r)]);
  }
  const informes = [];
  for (const [raiz, rs] of grupos) informes.push(await validarRutas(rs, { raiz, global }));
  if (banderas.has('--json')) {
    const salida = informes.map((inf) => ({
      raiz: inf.raiz,
      resultados: inf.resultados.map((r) => ({ ...r, archivo: r.relativo })),
      globales: inf.globales,
    }));
    console.log(JSON.stringify(salida.length === 1 ? salida[0] : salida, null, 2));
  } else {
    const titulo = rutas.length ? rutas.join(', ') : 'todo el contenido';
    console.log(`Validando ${titulo}\n`);
    for (const inf of informes) {
      if (informes.length > 1) console.log(`— raíz ${path.relative(process.cwd(), inf.raiz) || '.'}`);
      const { texto } = formatearInforme(inf, { estricto, color: process.stdout.isTTY === true, detalle: banderas.has('--detalle') });
      console.log(texto);
    }
    console.log(`  (${Math.round(performance.now() - t0)} ms)`);
  }
  const hs = informes.flatMap((inf) => [...inf.resultados.flatMap((r) => r.hallazgos), ...inf.globales]);
  const nErr = hs.filter((h) => h.nivel === 'error').length;
  const nAv = hs.filter((h) => h.nivel === 'aviso').length;
  return nErr > 0 || (estricto && nAv > 0) ? 1 : 0;
}

process.exitCode = await main(process.argv.slice(2));
