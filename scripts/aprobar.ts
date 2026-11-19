/**
 * Aprobación del dueño.
 *
 *   node scripts/aprobar.ts <id-revision…> [--revisor "Julio Serrano"] [--fecha AAAA-MM-DD] [--simular]
 *   node scripts/aprobar.ts --tabla <id-tabla> [--revisor "Julio Serrano"] [--fecha AAAA-MM-DD] [--simular]
 *   npm run aprobar -- m5-l03-r02
 *
 * Revisión: pone estado="aprobado", revisadoPor="…" y fecha="…" en la etiqueta <Revision id="…"> del MDX
 * (sin tocar el resto del archivo) e informa si la página ya no tiene marcas que retengan su publicación.
 * Tabla: pone verificado: true, verificadoPor y fechaVerificacion en src/data/tablas/<id>.json e informa
 * qué calculadoras quedan liberadas.
 *   --simular  muestra el cambio sin escribir
 *   --raiz     carpeta que contiene src/content (por defecto, el repositorio)
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml } from 'yaml';
import { extraerRevisiones, retiene } from '../src/lib/content/revisiones.ts';

const RAIZ_REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const REVISOR_DEFECTO = 'Julio Serrano';

export interface OpcionesAprobar {
  revisor?: string | undefined;
  /** AAAA-MM-DD (por defecto, hoy). */
  fecha?: string | undefined;
  simular?: boolean | undefined;
}
export interface ResultadoAprobar {
  ok: boolean;
  mensajes: string[];
  archivo?: string | undefined;
}

const hoyIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const escaparRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function listar(dir: string, extension: RegExp): string[] {
  const out: string[] = [];
  if (!existsSync(dir)) return out;
  const pila = [dir];
  while (pila.length) {
    const d = pila.pop()!;
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.name.startsWith('.')) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) pila.push(p);
      else if (extension.test(e.name)) out.push(p);
    }
  }
  return out.sort();
}

function separar(texto: string): { datos: Record<string, unknown>; cuerpo: string } {
  const m = /^﻿?---[ \t]*\r?\n([\s\S]*?)\r?\n?---[ \t]*(?:\r?\n|$)/.exec(texto);
  if (!m) return { datos: {}, cuerpo: texto };
  try {
    const v: unknown = parseYaml(m[1] ?? '');
    return { datos: v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}, cuerpo: texto.slice(m[0].length) };
  } catch {
    return { datos: {}, cuerpo: texto.slice(m[0].length) };
  }
}

/** Cambia (o añade) un atributo de texto en una etiqueta JSX de apertura, sin tocar el resto. */
export function fijarAtributo(etiqueta: string, nombre: string, valor: string): string {
  const re = new RegExp(`(\\s${nombre}\\s*=\\s*)(?:"[^"]*"|'[^']*'|\\{[^}]*\\})`);
  if (re.test(etiqueta)) return etiqueta.replace(re, (_t, previo: string) => `${previo}"${valor}"`);
  return etiqueta.replace(/\s*(\/?>)$/, (_t, cierre: string) => ` ${nombre}="${valor}"${cierre}`);
}

function validarValor(v: string, que: string): string | null {
  if (/["<>{}]/.test(v)) return `${que} no puede contener comillas, «<», «>» ni llaves`;
  if (!v.trim()) return `${que} vacío`;
  return null;
}

export function aprobarRevision(id: string, raiz: string = RAIZ_REPO, op: OpcionesAprobar = {}): ResultadoAprobar {
  const revisor = op.revisor ?? REVISOR_DEFECTO;
  const fecha = op.fecha ?? hoyIso();
  for (const [v, q] of [[revisor, 'El revisor'], [fecha, 'La fecha']] as const) {
    const e = validarValor(v, q);
    if (e) return { ok: false, mensajes: [`✖ ${e}`] };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return { ok: false, mensajes: [`✖ Fecha «${fecha}» inválida (AAAA-MM-DD)`] };
  const reEtiqueta = new RegExp(`<Revision\\b[^>]*?\\sid\\s*=\\s*["']${escaparRe(id)}["'][^>]*>`, 'g');
  const hallados: { archivo: string; texto: string; m: RegExpExecArray }[] = [];
  for (const archivo of listar(path.join(raiz, 'src', 'content'), /\.mdx?$/)) {
    const texto = readFileSync(archivo, 'utf8');
    if (!texto.includes(id)) continue;
    for (const m of texto.matchAll(reEtiqueta)) hallados.push({ archivo, texto, m: m as RegExpExecArray });
  }
  if (!hallados.length) return { ok: false, mensajes: [`✖ No se encontró ninguna <Revision id="${id}"> en src/content`] };
  if (hallados.length > 1)
    return {
      ok: false,
      mensajes: [`✖ El id ${id} está repetido; corrígelo antes de aprobar:`, ...hallados.map((h) => `   ${path.relative(raiz, h.archivo)}`)],
    };
  const { archivo, texto, m } = hallados[0]!;
  const rel = path.relative(raiz, archivo).split(path.sep).join('/');
  const original = m[0];
  let nueva = fijarAtributo(original, 'estado', 'aprobado');
  nueva = fijarAtributo(nueva, 'revisadoPor', revisor);
  nueva = fijarAtributo(nueva, 'fecha', fecha);
  const inicio = m.index ?? 0;
  const actualizado = texto.slice(0, inicio) + nueva + texto.slice(inicio + original.length);
  const linea = texto.slice(0, inicio).split('\n').length;
  const mensajes: string[] = [];
  const yaAprobada = /\sestado\s*=\s*["']aprobado["']/.test(original);
  mensajes.push(`${yaAprobada ? 'ℹ Ya estaba aprobada; se actualizan revisor y fecha:' : '✔ Aprobada'} ${id} — ${rel}:${linea}`);
  if (op.simular) mensajes.push(`   (simulación) ${original.replace(/\s+/g, ' ')}`, `            →  ${nueva.replace(/\s+/g, ' ')}`);
  else writeFileSync(archivo, actualizado, 'utf8');

  const { datos, cuerpo } = separar(op.simular ? actualizado : readFileSync(archivo, 'utf8'));
  const marcas = extraerRevisiones(cuerpo);
  if (!marcas.some((r) => r.id === id && r.estado === 'aprobado'))
    mensajes.push(`⚠ La marca no se lee como aprobada con el lector de retención: revisa la etiqueta en ${rel}:${linea} (npm run validar -- ${rel})`);
  const quedan = marcas.filter(retiene);
  const estado = typeof datos['estado'] === 'string' ? datos['estado'] : '';
  if (!quedan.length) {
    mensajes.push(
      estado === 'borrador'
        ? `✔ ${rel} ya no tiene marcas que retengan su publicación (el contenido sigue en borrador).`
        : `✔ ${rel} ya no tiene marcas que retengan su publicación: se publicará en el próximo build.`,
    );
  } else mensajes.push(`ℹ ${rel} sigue retenida por: ${quedan.map((r) => `${r.id} (${r.tipo}, ${r.severidad})`).join(', ')}`);
  const pendientes = marcas.filter((r) => r.estado !== 'aprobado' && !retiene(r)).length;
  if (pendientes) mensajes.push(`ℹ Quedan ${pendientes} marca(s) sin aprobar que no retienen la página (se muestran como «En revisión técnica»).`);
  return { ok: true, mensajes, archivo };
}

export function aprobarTabla(id: string, raiz: string = RAIZ_REPO, op: OpcionesAprobar = {}): ResultadoAprobar {
  const revisor = op.revisor ?? REVISOR_DEFECTO;
  const fecha = op.fecha ?? hoyIso();
  const e = validarValor(revisor, 'El revisor');
  if (e) return { ok: false, mensajes: [`✖ ${e}`] };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return { ok: false, mensajes: [`✖ Fecha «${fecha}» inválida (AAAA-MM-DD)`] };
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) return { ok: false, mensajes: [`✖ Id de tabla «${id}» inválido`] };
  const archivo = path.join(raiz, 'src', 'data', 'tablas', `${id}.json`);
  if (!existsSync(archivo)) return { ok: false, mensajes: [`✖ No existe src/data/tablas/${id}.json`] };
  const texto = readFileSync(archivo, 'utf8');
  let datos: Record<string, unknown>;
  try {
    datos = JSON.parse(texto) as Record<string, unknown>;
  } catch (err) {
    return { ok: false, mensajes: [`✖ ${id}.json no es JSON válido: ${err instanceof Error ? err.message : String(err)}`] };
  }
  // Sustitución textual para conservar el formato; si falta alguna clave, se reescribe el JSON.
  const valores: [string, string][] = [
    ['verificado', 'true'],
    ['verificadoPor', JSON.stringify(revisor)],
    ['fechaVerificacion', JSON.stringify(fecha)],
  ];
  let nuevo = texto;
  let faltan = false;
  for (const [k, v] of valores) {
    const re = new RegExp(`("${k}"\\s*:\\s*)(?:true|false|null|"(?:[^"\\\\]|\\\\.)*")`);
    if (re.test(nuevo)) nuevo = nuevo.replace(re, (_t, p: string) => `${p}${v}`);
    else faltan = true;
  }
  if (faltan) {
    datos['verificado'] = true;
    datos['verificadoPor'] = revisor;
    datos['fechaVerificacion'] = fecha;
    nuevo = `${JSON.stringify(datos, null, 2)}\n`;
  }
  const comprobado = JSON.parse(nuevo) as Record<string, unknown>;
  if (comprobado['verificado'] !== true || comprobado['verificadoPor'] !== revisor || comprobado['fechaVerificacion'] !== fecha)
    return { ok: false, mensajes: [`✖ No se pudo actualizar ${id}.json de forma segura; edítalo a mano`] };
  const mensajes = [`✔ Tabla ${id} verificada por ${revisor} (${fecha})`];
  if (op.simular) mensajes.push('   (simulación: no se escribió el archivo)');
  else writeFileSync(archivo, nuevo, 'utf8');

  // Calculadoras afectadas
  const verificada = (t: string) => {
    if (t === id) return true;
    try {
      return (JSON.parse(readFileSync(path.join(raiz, 'src', 'data', 'tablas', `${t}.json`), 'utf8')) as Record<string, unknown>)['verificado'] === true;
    } catch {
      return false;
    }
  };
  for (const f of listar(path.join(raiz, 'src', 'content', 'calculadoras'), /\.mdx$/)) {
    const { datos: d } = separar(readFileSync(f, 'utf8'));
    const tablas = Array.isArray(d['tablas']) ? d['tablas'].filter((x): x is string => typeof x === 'string') : [];
    if (!tablas.includes(id)) continue;
    const slug = path.basename(f, '.mdx');
    const faltan2 = tablas.filter((t) => !verificada(t));
    if (faltan2.length) mensajes.push(`ℹ Calculadora ${slug}: sigue retenida por ${faltan2.join(', ')}`);
    else if (d['estado'] === 'borrador') mensajes.push(`ℹ Calculadora ${slug}: todas sus tablas verificadas (la calculadora sigue en borrador)`);
    else mensajes.push(`✔ Calculadora ${slug}: todas sus tablas verificadas; se publicará en el próximo build`);
  }
  return { ok: true, mensajes, archivo };
}

function opcion(args: string[], nombre: string): string | undefined {
  const i = args.indexOf(nombre);
  return i >= 0 ? args[i + 1] : undefined;
}

export function main(args: string[]): number {
  const conValor = ['--revisor', '--fecha', '--raiz', '--tabla'];
  const libres: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (conValor.includes(a)) i++;
    else if (a === '--simular') continue;
    else if (a.startsWith('--')) {
      console.error(`✖ Opción desconocida: ${a}`);
      return 2;
    } else libres.push(a);
  }
  const op: OpcionesAprobar = { revisor: opcion(args, '--revisor'), fecha: opcion(args, '--fecha'), simular: args.includes('--simular') };
  const raiz = path.resolve(opcion(args, '--raiz') ?? RAIZ_REPO);
  const tabla = opcion(args, '--tabla');
  if (!tabla && !libres.length) {
    console.error('Uso: node scripts/aprobar.ts <id-revision…> [--revisor "Julio Serrano"] [--fecha AAAA-MM-DD] [--simular]\n     node scripts/aprobar.ts --tabla <id> [--revisor "…"]');
    return 2;
  }
  let ok = true;
  const resultados = [...(tabla ? [aprobarTabla(tabla, raiz, op)] : []), ...libres.map((id) => aprobarRevision(id, raiz, op))];
  for (const r of resultados) {
    ok &&= r.ok;
    for (const m of r.mensajes) (r.ok ? console.log : console.error)(m);
  }
  return ok ? 0 : 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
