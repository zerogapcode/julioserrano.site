# Contratos del proyecto (fuente de verdad)

> Este documento **manda** sobre `docs/plan/*.md` cuando haya diferencias. Los planes de
> `docs/plan/` (arquitectura, contenido, investigación) son referencia detallada; aquí están
> las decisiones finales. Esquemas exactos: `src/lib/content/schemas.ts`.

## 0. Decisiones del dueño (2026-11-18)

- País: **Venezuela**. Norma eléctrica: **CEN = FONDONORMA 200:2009** (se cita «CEN, Sección 430.32(A)(1)»).
- Acceso libre y gratuito. **Licencia: todos los derechos reservados** (© 2026 Julio Serrano).
- **No mencionar IA** en ningún lugar del sitio ni del contenido.
- **Retención:** se publica todo con insignia «En revisión técnica», EXCEPTO:
  - páginas con una marca `<Revision>` de tipo `seguridad`, `medico` o `legal` con `severidad="alta"` y estado ≠ `aprobado` → no se publican hasta que el dueño apruebe;
  - calculadoras cuyas `tablas` tengan `verificado: false` → no se publican.
- Simbología de mando: IEC 60617 (DIN EN 60617), códigos clásicos -K, -H, -S, -F, -Q, -M, -T, -X, -B.
- Mando de ejemplo a **120 V CA (L1–N)**; prácticas de iniciación: variante 24 V.
- Lámparas IEC 60204-1: **-H1 verde = marcha**, **-H2 ámbar = falla** (siempre -H2 para falla).
- NFPA 70E: se cita la **edición 2024** con marca de revisión «cotejar con 2027»; es referencia internacional, **nunca** ley venezolana.
- Coma decimal; trato de «tú».

## 1. Estructura de archivos y propiedad

| Contenido | Ruta | id / URL |
|---|---|---|
| Módulo | `src/content/cursos/NN-<modulo>/modulo.mdx` | `/cursos/<modulo>/` |
| Lección | `src/content/cursos/NN-<modulo>/NN-<slug>/index.mdx` | id `<modulo>/<slug>` → `/cursos/<modulo>/<slug>/` |
| Quiz | `…/NN-<slug>/quiz.yaml` | mismo id que la lección |
| Figuras propias de una lección | `…/NN-<slug>/img/<id>.svg` | — |
| Términos propuestos | `…/NN-<slug>/terminos-propuestos.yaml` | (no es colección; lo cosecha W5) |
| Práctica | `src/content/practicas/pNN-<slug>/index.mdx` (+`img/`) | `/practicas/pNN-<slug>/` |
| Glosario | `src/content/glosario/<slug>.md` | `/recursos/glosario/<slug>/` |
| Ficha | `src/content/fichas/fNN-<slug>/index.mdx` (+`img/`) | `/recursos/fichas/fNN-<slug>/` (+ `.pdf`) |
| Ejercicios | `src/content/ejercicios/NN-<modulo>/serie-{a,b,c}.mdx` | `/cursos/<modulo>/ejercicios/` |
| Caso integrador | `src/content/casos/ci-NN-<slug>/index.mdx` | `/recursos/casos/ci-NN-<slug>/` |
| Simulador | `src/content/simuladores/<slug>.mdx` | `/simuladores/<slug>/` |
| Calculadora | `src/content/calculadoras/<slug>.mdx` + `src/lib/calc/<slug>.ts` + `src/components/calc/<slug>/Calculadora.astro` | `/calculadoras/<slug>/` |
| Enlaces | `src/content/enlaces/<categoria>.yaml` | `/recursos/enlaces/` |
| Páginas | `src/content/paginas/{empieza-aqui,acerca,aviso-legal}.mdx` | `/<slug>/` |
| Tabla normativa | `src/data/tablas/<id>.json` | (colección `tablas`) |

**Regla de propiedad:** cada agente escribe SOLO en las rutas que se le asignan. Archivos de un solo
escritor (no tocar salvo que seas el agente de plataforma): `package.json`, `package-lock.json`,
`astro.config.ts`, `tsconfig.json`, `src/content.config.ts`, `src/lib/content/*`, `src/lib/iec/types.ts`,
`src/lib/ladder/types.ts`, `src/styles/tokens.css`, `src/styles/base.css`, `docs/escritura/*`.
Si necesitas un cambio ahí, descríbelo en tu informe final («Solicitudes a plataforma»).

**Nunca** instales paquetes (`npm install`) ni ejecutes `astro build`/`astro dev` (los ejecuta el
integrador). Para validar usa `npm run validar -- <ruta>` y los tests de Vitest de tu carpeta.

## 2. Estados

`estado: borrador | generado | aprobado`. Al terminar un contenido, el redactor pone
`estado: generado`. Solo el dueño pone `aprobado`. Los esqueletos existentes están en `borrador`.

## 3. Componentes MDX (globales: NO se importan en el MDX)

Todos están en `src/components/mdx/` y se registran solos por nombre de archivo. Usarlos exactamente así:

| Componente | Props | Uso |
|---|---|---|
| `<Termino slug="contactor">texto</Termino>` | `slug` | Enlace explícito al glosario (el autoenlace ya enlaza la 1.ª aparición; úsalo cuando el texto difiere del término). |
| `<Formula nombre="Potencia trifásica" variables={[{s:'P', d:'potencia activa', u:'W'}, …]}>` + bloque `$$…$$` dentro | `nombre`, `variables` | Fórmula destacada con leyenda «donde:». Deja línea en blanco antes y después del `$$`. |
| `<Comprueba pregunta="¿…?">respuesta en markdown</Comprueba>` | `pregunta` (texto plano) | Micro‑pregunta no calificada al final de cada bloque de concepto. |
| `<EjemploResuelto titulo="…" verificar={[{expr:'1500/120', esperado:12.5}]}>` con hijos `<Datos>`, `<Paso n="1" titulo="…">…<Porque>…</Porque></Paso>`, `<Resultado>`, `<Comprobacion>` | `titulo`, `verificar?` (lista; `tol` relativa opcional, defecto 0,005) | **`verificar` recalcula en el build; si no coincide, el build falla.** Úsalo en TODO ejemplo numérico. |
| `<EjemploGuiado titulo="…">` con `<Paso n visible>` / `<Paso n oculto pregunta="¿…?">` / `<Paso n oculto respuesta="6.25" unidad="A" tolerancia="0.05">` | — | «Ahora tú»: pasos ocultos con pregunta o respuesta numérica verificable en el navegador. `respuesta` con punto decimal. |
| `<EnVenezuela>…</EnVenezuela>` | — | Contexto local (tensiones, CORPOELEC, prácticas, regionalismos). |
| `<Seguridad nivel="peligro\|advertencia\|precaucion" titulo?="…">` | `nivel`, `titulo?` | Recuadro de seguridad con palabra de señal. |
| `<Nota tipo="dato\|recuerda\|en-campo">` | `tipo` | Nota breve. «en-campo» = consejo práctico de taller. |
| `<ErroresComunes>` + lista markdown | — | Cada ítem: **error** en negrita → corrección. |
| `<Herramienta tipo="simulador\|calculadora" id="arranque-directo" reto?="r1">tarea concreta + resultado esperado</Herramienta>` | | Tarjeta que enlaza a la herramienta. |
| `<Simulador id="arranque-directo" compacto />` | `id`, `compacto?` | Incrusta un simulador (úsalo con moderación: 1 por lección máx.). |
| `<Calculadora id="ley-de-ohm-y-potencia" />` | `id` | Incrusta una calculadora. |
| `<Autoevaluacion />` | — | Lugar donde se muestra el quiz de `quiz.yaml`. Obligatorio en lecciones. |
| `<Resumen>` + lista de 5 viñetas | — | |
| `<FichaDescarga id="f11-esquemas-basicos-de-mando" />` | `id` (slug de la ficha) | Tarjeta de descarga. |
| `<Norma ref="CEN, Sección 430.32(A)(1)" />` | `ref` | Chip de cita en línea. |
| `<Revision id="m5-l03-r02" tipo="normativa" severidad="alta" ref="CEN, Sección 430.32(A)(1)" motivo="…" confianza="media" estado="pendiente">texto</Revision>` | ver §5 | Marca para revisión técnica del dueño. |
| `<ValorTabla tabla="cen-310-16" fila="12 AWG" columna="cu75" />` | `tabla`, `fila` (valor de la 1.ª columna), `columna` (id) | Inserta un valor de `src/data/tablas`. **Único modo permitido de escribir un valor de tabla normativa.** |
| `<Tabla titulo="…" fuente?="…">` + tabla markdown | | Tabla con título y desplazamiento horizontal en móvil. Máx. 4 columnas sin desplazamiento. |
| `<Figura src="./img/m3-l03-f02.svg" alt="…" pie="…" />` | `src` relativo a la carpeta del contenido, `alt` funcional | SVG propio (lo inserta en línea para heredar colores). |
| ` ```esquema titulo="…" id="m5-l04-f02" ` … ` ``` ` | DSL §6 | Esquema de mando/potencia generado. |
| `<Esquema codigo={\`…\`} titulo="…" estado={{pulsados:['S2'], energizados:['K1']}} />` | | Esquema con un estado concreto resaltado. |
| `<Pendiente tipo="diagrama\|grafico" id="m3-l03-f02" descripcion="…" />` | | Hueco para una figura que dibujará el agente de figuras. **No puede quedar en contenido `generado`.** |
| `<Pasos>` + lista numerada | | Procedimiento paso a paso (LOTO, medición…). |
| `<Ejercicio id="EJ-M1-001" dificultad={1} tipo="calculo" respuesta={{valor:12.5, unidad:'A', tolerancia:{rel:0.02}}} verificar={{expr:'1500/120'}}>` con `<Enunciado>`, `<Solucion>` | | Solo en ejercicios y casos. |
| Gráficos paramétricos: `<Onda fases={3} ciclos={2} desfase={0} etiquetas />`, `<Fasores vectores={[{mod:1, ang:0, rot:'V'}, {mod:0.8, ang:-30, rot:'I'}]} />`, `<TrianguloPotencias P={40} Q={30} unidad="kW" />`, `<CajaBornes conexion="estrella\|triangulo" />`, `<CurvaDisparo tipo="B\|C\|D" />` | | Gráficos SVG generados (sin dibujar a mano). |

**MDX:** no escribas `<` seguido de letra en prosa (usa «menor que» o `$<$`), ni `{`/`}` sueltos (usa `\{`).
Títulos: empieza en `##` (nunca `#`). Matemáticas: `$…$` en línea, `$$…$$` en bloque, decimales `3{,}5`.

## 4. Quiz (`quiz.yaml`)

Esquema exacto: `quizSchema` en `src/lib/content/schemas.ts`. Resumen:

```yaml
aprobacion: 0.8
preguntas:
  - id: p01
    tipo: opcion-unica          # opcion-unica | opcion-multiple | verdadero-falso | numerica | ordenar | relacionar | encontrar-falla
    enunciado: "¿Qué función cumple -K1 (13-14) en paralelo con -S2?"
    opciones:
      - { texto: "Mantener energizada la bobina al soltar -S2.", correcta: true, retro: "Correcto: …" }
      - { texto: "Proteger el motor contra sobrecarga.", retro: "Eso lo hace -F2: …" }
      - { texto: "Encender -H1.", retro: "-H1 se alimenta por -K1 (43-44), en otra vía." }
    explicacion: "…"
    dificultad: 1
  - id: p02
    tipo: numerica
    enunciado: "Calentador de 1500 W a 120 V. ¿Corriente?"
    respuesta: { valor: 12.5, unidad: "A", tolerancia: { rel: 0.02 }, decimales: 1 }
    verificar: { expr: "1500/120" }          # OBLIGATORIO en toda pregunta numérica
    erroresComunes:
      - { valor: 0.08, retro: "Dividiste V entre P: …" }
    explicacion: "I = P/V = 1500 W / 120 V = 12,5 A"
  - id: p07
    tipo: verdadero-falso
    repasoDe: M1-L03                          # pregunta de repaso espaciado
    enunciado: "…"
    respuesta: true
    explicacion: "…"
  - id: p05
    tipo: encontrar-falla
    esquema: |
      F2 = rele-termico
      S1 = pulsador "Paro"
      S2 = pulsador "Marcha"
      K1 = contactor
      via: F2[95-96] S1[11-12] ( S2[13-14] | K1[13-14] ) K1
    sintoma: "El motor marcha solo mientras se mantiene pulsado -S2."
    candidatos:
      - { id: "S1:11-12", etiqueta: "-S1 (11-12)", retro: "Si -S1 estuviera abierto, nunca arrancaría." }
      - { id: "K1:13-14", etiqueta: "-K1 (13-14) y su cableado", correcta: true, retro: "…" }
      - { id: "K1", etiqueta: "Bobina -K1", retro: "…" }
    explicacion: "…"
```

Composición: **6–8 preguntas**; ≥1 `numerica` en lecciones de cálculo; ≥1 `encontrar-falla` u
otra de esquema en lecciones de esquemas; ≥1 `ordenar` en lecciones de procedimiento; **2–3 de repaso
espaciado** (`repasoDe`) de lecciones anteriores. Cada opción con `retro` propia y cada pregunta con
`explicacion`. Números en YAML con **punto** decimal; el texto visible usa coma.

## 5. Marcas de revisión `<Revision>`

```mdx
<Revision id="m5-l03-r02" tipo="normativa" severidad="alta" ref="CEN, Sección 430.32(A)(1)"
  confianza="media" estado="pendiente"
  motivo="Porcentajes tomados de NEC 2005/2008; confirmar contra el texto del CEN 2009.">
El relé de sobrecarga se ajusta a no más de 125 % de la corriente de placa cuando…
</Revision>
```

- `id`: `<codigo-en-minusculas>-rNN` (lección `m5-l03-r02`, práctica `p10-r01`, ficha `f07-r01`, caso `ci-02-r01`, página `empieza-aqui-r01`). Únicos.
- `tipo`: `normativa | tabla | seguridad | medico | legal | dato-local | fabricante`.
- `severidad`: `baja | media | alta`. `confianza` (del redactor): `alta | media | baja`. `estado`: `pendiente` (siempre al generar).
- **Qué se marca:** toda afirmación de lo que exige una norma (N); todo número de una tabla normativa o técnica (T);
  procedimientos, EPP, distancias, prácticas de medición (S); efectos en el cuerpo y primeros auxilios (M); leyes,
  artículos, obligaciones, quién firma proyectos (L); datos locales venezolanos (D); valores que dependen del fabricante (F).
- **Severidad alta** obligatoria en: procedimientos de trabajo sin tensión/LOTO/rescate, EPP y fronteras, primeros auxilios,
  artículos de ley, valores de tablas de protección/puesta a tierra/ampacidad. Recuerda: S/M/L alta **retiene** la página.
- La marca envuelve SOLO el pasaje afectado (1–4 frases o un ítem de lista), no secciones enteras.
- `<Seguridad>` y `<Revision>` se pueden anidar: `<Seguridad nivel="peligro"><Revision …>…</Revision></Seguridad>`.

## 6. Esquemas: DSL ```esquema```

Gramática completa: `docs/escritura/esquemas-dsl.md` (la mantiene el agente W1‑B). Resumen:

```esquema titulo="Arranque directo: circuito de mando" id="m5-l04-f02"
alimentacion: 120 V CA, F3
F3 = fusible
F2 = rele-termico
S1 = pulsador "Paro"
S2 = pulsador "Marcha"
K1 = contactor
H1 = lampara verde "Marcha"
H2 = lampara ambar "Falla"
via: F2[95-96] S1[11-12] ( S2[13-14] | K1[13-14] ) K1
via: K1[43-44] H1
via: F2[97-98] H2
potencia: directo Q1 K1 F2 M1
```

- Cada `via:` es una vía vertical de L1 a N, numerada de izquierda a derecha.
- Espacio = serie; `( a | b )` = paralelo (anidable). `{3}` = número de conductor.
- `X[ab-cd]`: contacto; NA/NC por el último dígito de borne: …2/…6 = NC, …4/…8 = NA (11-12 NC, 13-14 NA, 21-22 NC, 43-44 NA, 95-96 NC, 97-98 NA, 15-16 NC temporizado, 15-18 NA temporizado).
- Un dispositivo solo al final de la vía = su carga (bobina A1-A2, lámpara X1-X2).
- Un contacto físico (dispositivo + bornes) solo puede aparecer **una vez** en todo el esquema.
- Tipos de dispositivo: `fusible, interruptor, guardamotor, rele-termico, pulsador, pulsador-emergencia, selector, contactor, rele, temporizador-on, temporizador-off, lampara, bocina, rele-supervision, rele-nivel, final-de-carrera, presostato, flotador, sensor, motor, transformador`.
- `potencia: directo|inversion|estrella-triangulo <tags…>` añade el circuito de potencia. `enclavamiento: K1 K2` = enclavamiento mecánico.
- Ids de elementos para fallas y `encontrar-falla`: `K1:13-14` (contacto), `K1` (bobina/carga), `F3` (fusible), `{3}` (conductor).

Para ver el resultado: `npm run esquema:png -- archivo.esq salida.png` (lo crea W1‑B).

## 7. Figuras

- Esquemas de mando/potencia → DSL. Ondas, fasores, triángulo de potencias, caja de bornes, curvas → gráficos paramétricos.
- Cualquier otra figura (conexión de instrumentos, tablero, dispositivos LOTO, EPP, planos…) → el redactor deja
  `<Pendiente tipo="diagrama" id="m2-l02-f01" descripcion="descripción precisa de qué dibujar, rótulos y valores" />`
  y el agente de figuras la reemplaza por `<Figura src="./img/m2-l02-f01.svg" …/>`.
- Reglas SVG para figuras propias: `viewBox` de 440–480 de ancho; colores SOLO con `currentColor` o
  `var(--fg|--fg-2|--muted|--accent|--off|--fault|--ok|--line-2)`; trazo principal 2; textos ≥ 12 unidades en
  `font-family="JetBrains Mono, monospace"` o Barlow; sin `<script>`, sin `<foreignObject>`, sin imágenes incrustadas;
  `role="img"` y `<title>` dentro del SVG. Nunca copiar figuras de terceros.

## 8. Datos normativos

- Cualquier valor de una tabla normativa (CEN 310.16, 430.250, 250.122, NFPA 70E, IEEE 43, IEC 60479…) se toma de
  `src/data/tablas/*.json` con `<ValorTabla>`; **nunca de memoria**. Si la tabla no existe, escribe el valor dentro de
  `<Revision tipo="tabla" severidad="alta" …>` explicando la fuente y avísalo en el informe.
- Ids de tablas disponibles: ver `src/data/tablas/` (los genera W2). Cada tabla tiene `verificado: false` hasta que el dueño la coteje.

## 9. Verificación de números

`verificar` usa `src/lib/calc/expr.ts`: expresión aritmética segura con `+ - * / ^ ( )`, números con punto,
constantes `pi`, `e`, y funciones `sqrt, abs, sin, cos, tan, asin, acos, atan, atan2, ln, log10, exp, min, max, round, deg, rad`
(`sin/cos/tan` en radianes; `deg(x)` radianes→grados, `rad(x)` grados→radianes). Ej.: `sqrt(3)*480*40*0.85/1000`.

## 10. Reglas de código

- `src/lib/**` es TypeScript **puro y ejecutable en Node** (los scripts lo importan con `node scripts/x.ts`):
  importaciones relativas **con extensión `.ts`** (`import { x } from './y.ts'`), sin `import.meta.glob`,
  sin `astro:*`, sin APIs del navegador en el nivel superior. Las pruebas van junto al código: `src/lib/<area>/*.test.ts`.
- `import.meta.glob` solo en componentes `.astro` o en `src/components/**/index.ts`.
- Componentes interactivos: Astro + `<script>` que define un custom element; nada de frameworks UI.
- Tipos estrictos (`astro/tsconfigs/strictest`). Sin `any` salvo en límites con hast/mdast.
- Scripts de `scripts/*.ts` se ejecutan con `node` (strip-types de Node 22): sin enums ni namespaces, solo sintaxis borrable.
