# Build plan: julioserrano.site as a free Spanish (Venezuela) industrial-electricity course

The plan is a custom Astro 7 site with no Starlight. Author-facing content uses Spanish names: MDX components, YAML data and a small text format (DSL) for ladder diagrams. Everything technical is pure TypeScript that runs at build time and is unit-tested: one shared IEC symbol library, one ladder-logic engine, quiz grading, progress tracking and calculators. In the browser, interactivity is plain custom elements with no UI framework. The work is ordered so that dozens of agents can each own a separate folder, with almost nothing shared.

I checked current versions on the npm registry today. Five of them affect the plan:
- astro 7.4.13
- @astrojs/mdx 8.1.6, which requires `@astrojs/markdown-satteri ^0.4.0` as a peer
- katex: latest is 0.19.1, but rehype-katex 7.0.1 requires `katex ^0.16.0`
- typescript: latest is 7.0.2, but @astrojs/check 0.9.12 only accepts typescript `^5 || ^6`
- pagefind 1.6.0, which now ships its own search UI as custom elements (`<pagefind-modal>`, `<pagefind-input>` and others)

---

## 1. Decision: custom Astro layout, not Starlight

**Why custom wins for this site:**
1. **Brand.** The site's identity is square corners, Barlow Condensed in uppercase, the hazard stripe, mono labels and dark-only colors. Starlight would need about ten component overrides plus CSS fighting its `@layer starlight` styles. Each Starlight 0.x minor release (0.38 to 0.43 changed the sidebar, the mobile menu markup and style scoping) would put those overrides at risk again.
2. **Course features are custom either way.** Module landing pages, per-lesson progress, "continuar donde quedaste", quizzes, simulators, calculators and print fichas are all missing from Starlight. Starlight only gives sidebar, TOC, search UI, prev/next, sitemap and Spanish UI strings, and each of those is 50 to 150 lines when built ourselves.
3. **One source of truth for navigation.** Course order comes from the folder layout (`NN-modulo/NN-leccion/`). Starlight needs its own sidebar config or `sidebar.order` frontmatter, which is a second, shared, conflict-prone place to keep in sync.
4. **Collections.** Starlight forces one `docs` collection through `docsLoader`. Our clean split (modulos, lecciones, quizzes, glosario, fichas, ejercicios, simuladores, calculadoras, enlaces) is simpler for agents and for validation.
5. **Markdown plugins.** Our remark plugins (math, decimal comma, glossary links, `esquema` blocks, review-flag collection) apply to every collection, including fichas and glossary. They are not tied to Starlight's docs pipeline.

**What we must build to replace Starlight (about 1.5 agent-days, covered by axe and keyboard end-to-end tests):**

| Starlight feature | Our replacement |
|---|---|
| Page shell | `BaseLayout.astro`: `lang="es"`, skip link, hazard stripe, landmarks, `scroll-padding-top` for the sticky header |
| Header and mobile menu | `Header.astro` with brand, primary nav and search trigger. The mobile menu is a native `<dialog>`, so focus trapping and Esc come for free |
| Sidebar | `CourseNav.astro`, built from collections. Modules are native `<details>`, the current module is open, each lesson has a completion check, drafts show "Próximamente" |
| Table of contents | `Toc.astro` from `render(entry).headings` (h2/h3). Optional scroll-spy with IntersectionObserver, about 1 KB |
| Prev/next | `Paginacion.astro`. Computed once in `getStaticPaths` from a list sorted by [module number, lesson number], continuing across modules |
| Breadcrumbs | `Breadcrumbs.astro`, also emits BreadcrumbList JSON-LD |
| Search | astro-pagefind 2.0.1 runs indexing; we render Pagefind's own search elements ourselves |
| SEO | `Seo.astro` (canonical, OG, Twitter) and `JsonLd.astro`, plus @astrojs/sitemap, a generated robots.txt and astro-og-canvas images |
| Callouts | Our own MDX components (Seguridad, Nota, Revision) |
| UI strings | `src/i18n/ui.ts`, a single file of Spanish strings |
| Other | `404.astro`; heading anchor links (Astro already adds heading ids); Shiki dark theme for the few code blocks |

**Starlight fallback (only if the owner overrules).** Map tokens this way:
- `--sl-color-black` = #0F1216, `--sl-color-gray-6` = #12161B, `--sl-color-gray-5` = #2A3038, `--sl-color-gray-4` = #6B7480, `--sl-color-gray-3` = #9AA3AE, `--sl-color-gray-2` = #C9CED4, `--sl-color-gray-1` = #E8EAED, `--sl-color-white` = #FFFFFF
- `--sl-color-accent-low` = #3A2B00, `--sl-color-accent` = #F5B301, `--sl-color-accent-high` = #FFD25E
- `--sl-font` = Barlow, `--sl-font-system-mono` = JetBrains Mono

Then override Header, SiteTitle, ThemeSelect (render nothing), ThemeProvider (force dark), PageTitle (module and lesson metadata plus completion), Sidebar (progress checks), Pagination, Footer, MarkdownContent (append quiz and key terms) and Head (OG image).

---

## 2. Repo structure, naming, URLs and schemas

### Reuse map from `/Volumes/SantaLucia/Antigravity_Backup/antigravity/scratch/genaropadron/julioserrano.site/index.html`

| Lines | Content | New location |
|---|---|---|
| 18–37 | `:root` tokens | `src/styles/tokens.css`, verbatim, with fixes below |
| 38–55 | Base resets and focus styles | `src/styles/base.css` |
| 57, 169 | Hazard stripe | `components/site/Hazard.astro` |
| 58 | `.wrap` | `base.css` |
| 63–70, 172–183 | Header and brand (logo SVG at 175) | `Header.astro`, `Brand.astro` |
| 13 | Favicon data URI | `public/favicon.svg` |
| 73–77, 186–190 | Hero | `src/pages/index.astro` |
| 97–129 | Simulator CSS (state classes 103–114, status 116–123, controls 125–129) | Generalized into `src/styles/iec.css` and `components/sim/*` |
| 214–338 | Simulator markup | Replaced by the DSL version of the same circuit (`arranque-directo.yaml`); keeps the `.sim-head` caption pattern (215–218), the status line (319–322) and the button styles (324–337) |
| 445–471 | Simulator JS | Replaced by the engine |
| 131–152, 341–432 | Topic cards | `ModuleCard.astro` (cards become links instead of an accordion) |
| 155, 435–438 | Footer | `Footer.astro`. Line 437 placeholders `[FECHA]` and `[TU CORREO]` need owner data |
| 157–165 | Responsive and reduced-motion rules | `base.css` |

Two things are dropped:
- **The signup form (79–95, 192–211, 473–505) is removed.** It shows "Listo, estás en la lista" but stores nothing. It comes back only if the owner chooses a real backend.
- **Google Fonts (14–16) are replaced** by self-hosted Fontsource latin subsets.

**Accessibility fixes in the token port:**
- `--off` #4A535F on the panel is 2.3:1, which fails WCAG 1.4.11 (3:1 for graphics) for de-energized wires. Use **#6B7480** (3.8:1).
- The rails' #3A424D (line 222) is 1.8:1. Use `--off`.
- SVG small text #6B7480 at 9–11px (lines 230, 276) is 3.8:1, which fails 1.4.3. Use `--muted-2` #8A939E (6.0:1) and a minimum of 11px.
- The input border `--line-2` on `--input` is about 1.5:1. Form-field borders use #6B7480.
- Add `--ok: #4CC38A` for correct answers and green lamps. It is always paired with an icon and text, never color alone.

### Directory tree (repo root: `/Volumes/SantaLucia/Antigravity_Backup/antigravity/scratch/genaropadron/julioserrano.site`)

```
.github/workflows/{ci.yml, deploy.yml, links.yml}
.github/pull_request_template.md   CODEOWNERS
.npmrc                 save-exact=true, engine-strict=true
astro.config.ts  tsconfig.json  vitest.config.ts  playwright.config.ts
.htmlvalidate.json  lychee.toml  pagefind.yml
docs/escritura/{guia.md, componentes.md, esquemas-dsl.md, quiz.md, revision.md, terminologia.md}
docs/escritura/esquemas/*.esq         canonical example circuits for writers
public/{CNAME, favicon.svg}
scripts/{check-links.mjs, check-katex.mjs, check-budget.mjs, check-ownership.mjs,
         nueva-leccion.mjs, informe-revisiones.mjs, esquema-png.mjs, captura.mjs, fichas-pdf.mjs}
src/
  content.config.ts
  content/
    cursos/
      06-control-motores/            (module number + slug; curriculum decides names)
        modulo.mdx                   module landing intro + metadata
        ejercicios.mdx               module exercise set
        01-arranque-directo/
          index.mdx                  the lesson
          quiz.yaml                  its quiz (same id as the lesson)
          diagramas/*.esq            optional DSL files
          img/*                      optional images, optimized by astro:assets
          terminos-propuestos.yaml   glossary proposals (no collection loads this)
    glosario/<slug>.md               one file per term
    fichas/<slug>.mdx
    simuladores/<slug>.yaml
    calculadoras/<slug>.yaml         metadata only
    enlaces/<categoria>.yaml
    paginas/{acerca,licencia,aviso}.mdx
  data/
    tablas/{cen-310-16.json, cen-430-250.json, cen-430-248.json, awg-mm2.json, conductores-cap9.json}
    site.ts  redirects.json
  i18n/ui.ts
  layouts/{BaseLayout, PageLayout, ModuleLayout, LessonLayout, ToolLayout, PrintLayout}.astro
  components/
    site/   Header, Brand, MenuMovil, Footer, Hazard, Breadcrumbs, Seo, JsonLd, SearchModal, SkipLink
    curso/  CourseNav, Toc, Paginacion, ModuleCard, LessonList, ProgressBar, ResumeCard,
            MarcarCompletada, LessonMeta, BannerRevision, TerminosLeccion
    mdx/    index.ts (map built with import.meta.glob), Formula, EjemploResuelto, Enunciado, Solucion,
            Seguridad, Nota, Revision, Norma, Termino, Pasos, Figura, Tabla, Esquema, Simulador,
            Calculadora, Pregunta, Ejercicio, FichaEnlace, Pendiente
            graficos/  Onda, Fasores, TrianguloPotencias, CajaBornes, CurvaDisparo
    quiz/   Quiz.astro, QChoice, QNumeric, QOrder, QFault, quiz-element.ts
    sim/    SimPanel.astro, SimControls, SimStatus, SimStateTable, Multimetro, sim-element.ts
    calc/<slug>/{Calculadora.astro, calc-element.ts}   one folder per calculator
  lib/
    content/ ids.ts, nav.ts, publish.ts, schemas.ts (pure zod, shared with tests)
    iec/     types.ts, grid.ts, svg.ts (hastscript helpers), symbols/*.ts (one per symbol, found by glob)
    ladder/  types.ts, dsl/{lexer,parser,errors}.ts, compile.ts, layout.ts, render.ts,
             describe.ts, crossref.ts, engine.ts, faults.ts, power/{directo,inversion,estrella-triangulo}.ts
    quiz/    grade.ts, numeric.ts, shuffle.ts, inline-md.ts
    calc/    <slug>.ts (one per calculator, each exports `verificables`), format.ts (es-VE)
    progress/ store.ts, migrate.ts
    markdown/ remark-decimal-comma.ts, remark-esquema.ts, remark-glosario.ts,
              remark-revisiones.ts, katex-macros.ts
    seo/     jsonld.ts
  styles/ tokens.css, base.css, prose.css, iec.css, print.css, pagefind.css
  assets/fonts/*.ttf      for OG images only
  pages/
    index.astro
    cursos/index.astro
    cursos/[modulo]/index.astro
    cursos/[modulo]/[leccion].astro
    cursos/[modulo]/ejercicios.astro
    simuladores/{index,[slug]}.astro
    calculadoras/{index,[slug]}.astro
    recursos/index.astro
    recursos/glosario/{index,[termino]}.astro
    recursos/fichas/{index,[slug]}.astro
    recursos/simbologia.astro       generated from the symbol library
    recursos/enlaces.astro
    buscar.astro  progreso.astro  [pagina].astro  404.astro
    robots.txt.ts  og/[...route].ts
    interno/{revisiones,esquemas}.astro   only built when INTERNO=1
tests/
  unit/        (or *.test.ts next to the code in src/lib)
  contenido/   content-lint, quiz-verificar, sims-escenarios, glosario, tablas
  e2e/         home, leccion, quiz, progreso, simuladores, calculadoras, busqueda, fichas-print, a11y
```

**Naming conventions:**
- **Writer-facing names are Spanish without accents:** frontmatter keys in camelCase (`duracionMin`), component names (`EjemploResuelto`), YAML keys and URL slugs in kebab-case ASCII (`tension`, not `tensión`; `n` for `ñ`).
- **Internal code is English:** lib functions, types, CSS classes. SVG classes use an `iec-` prefix.
- **Content folders use numeric prefixes `NN-`.** The number gives the order; the URL slug drops it. Reordering never changes URLs or progress ids.
- **Lesson id** is `<modulo-slug>/<leccion-slug>` (for example `control-motores/arranque-directo`). It is used for progress, quiz pairing and Pagefind metadata.
- **Device tags** are stored without the dash (`K1`) and displayed as `-K1`.
- **Branches:** `plataforma/*`, `motor/*`, `contenido/<modulo>/<leccion>`, `glosario/<rango>`, `sim/<slug>`, `calc/<slug>`, `ficha/<slug>`.
- **Commits** are in Spanish with conventional-commit prefixes.

**URL structure** (`trailingSlash: 'always'`, `build.format: 'directory'`, `site: 'https://julioserrano.site'`, no `base`):

```
/                                   home: hero, hero simulator, modules, resume card
/cursos/                            module catalog with progress
/cursos/<modulo>/                   module landing page
/cursos/<modulo>/<leccion>/         lesson
/cursos/<modulo>/ejercicios/        module exercise set
/simuladores/  /simuladores/<slug>/
/calculadoras/ /calculadoras/<slug>/
/recursos/  /recursos/glosario/  /recursos/glosario/<termino>/
/recursos/fichas/  /recursos/fichas/<slug>/  (later: /recursos/fichas/<slug>.pdf)
/recursos/simbologia/  /recursos/enlaces/
/buscar/  /progreso/  /acerca/  /licencia/  /aviso/  /404.html  /og/**.png
```

### Content schemas (zod sketches; `astro/zod` is Zod 4)

```ts
// src/content.config.ts
import { defineCollection, reference } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { quizSchema } from './lib/content/schemas';
import { stripNum } from './lib/content/ids';

const estado = z.enum(['borrador', 'revisado', 'aprobado']);
const fecha = z.coerce.date();
const BASE = './src/content/cursos';

const modulos = defineCollection({
  loader: glob({ base: BASE, pattern: '[0-9][0-9]-*/modulo.mdx',
    generateId: ({ entry }) => stripNum(entry.split('/')[0]) }),
  schema: z.object({
    titulo: z.string().max(60), tituloCorto: z.string().max(28),
    descripcion: z.string().min(70).max(160),
    icono: z.enum(['rayo','onda','seguridad','tablero','motor','control','plc']),
    objetivos: z.array(z.string()).min(3).max(8),
    prerrequisitos: z.array(reference('modulos')).default([]),
    horasEstimadas: z.number().positive(), estado, actualizado: fecha,
  }),
});

const lecciones = defineCollection({
  loader: glob({ base: BASE, pattern: '[0-9][0-9]-*/[0-9][0-9]-*/index.mdx',
    generateId: ({ entry }) => entry.replace(/\/index\.mdx$/, '').split('/').map(stripNum).join('/') }),
  schema: ({ image }) => z.object({
    titulo: z.string().max(70), descripcion: z.string().min(70).max(160),
    duracionMin: z.number().int().min(5).max(90),
    nivel: z.enum(['basico','intermedio','avanzado']),
    objetivos: z.array(z.string()).min(2).max(6),
    terminos: z.array(reference('glosario')).default([]),
    simuladores: z.array(reference('simuladores')).default([]),
    calculadoras: z.array(reference('calculadoras')).default([]),
    fichas: z.array(reference('fichas')).default([]),
    referencias: z.array(z.object({ titulo: z.string(), norma: z.string().optional(),
      seccion: z.string().optional(), url: z.url().optional() })).default([]),
    portada: image().optional(),
    glosarioAuto: z.boolean().default(true),
    estado, actualizado: fecha,
    revision: z.object({ revisor: z.string(), fecha, notas: z.string().optional() }).optional(),
  }).refine(d => d.estado === 'borrador' || !!d.revision,
    { message: 'Una lección revisada/aprobada requiere el bloque "revision"' }),
});

const quizzes = defineCollection({   // id === lesson id
  loader: glob({ base: BASE, pattern: '[0-9][0-9]-*/[0-9][0-9]-*/quiz.yaml',
    generateId: ({ entry }) => entry.replace(/\/quiz\.yaml$/, '').split('/').map(stripNum).join('/') }),
  schema: quizSchema,
});

const ejercicios = defineCollection({
  loader: glob({ base: BASE, pattern: '[0-9][0-9]-*/ejercicios.mdx',
    generateId: ({ entry }) => stripNum(entry.split('/')[0]) }),
  schema: z.object({ titulo: z.string(), descripcion: z.string().max(160), estado, actualizado: fecha }),
});

const glosario = defineCollection({
  loader: glob({ base: './src/content/glosario', pattern: '*.md' }),
  schema: z.object({
    termino: z.string(), alias: z.array(z.string()).default([]),   // plurals, variants
    ingles: z.string().optional(),                                  // rendered with lang="en"
    categoria: z.enum(['magnitudes','componentes','motores','control','protecciones',
                       'instalaciones','seguridad','normas','medicion','plc']),
    definicion: z.string().min(20).max(240),     // plain text: tooltip + meta description
    simbolo: z.string().optional(),              // IEC symbol id from the library
    relacionados: z.array(reference('glosario')).default([]),
    autoenlace: z.boolean().default(true), estado,
  }),
});

const fichas = defineCollection({
  loader: glob({ base: './src/content/fichas', pattern: '*.mdx' }),
  schema: z.object({ titulo: z.string().max(60), descripcion: z.string().max(160),
    numero: z.number().int(), modulo: reference('modulos'),
    lecciones: z.array(reference('lecciones')).default([]),
    paginas: z.union([z.literal(1), z.literal(2)]),
    orientacion: z.enum(['vertical','horizontal']).default('vertical'),
    estado, actualizado: fecha }),
});

const falla = z.object({ id: z.string(),
  tipo: z.enum(['contacto-abierto','contacto-soldado','bobina-abierta','cable-abierto',
                'fusible-fundido','lampara-fundida','termico-disparado','pulsador-trabado']),
  objetivo: z.string(),                        // 'K1:13-14' | 'K1' | '{3}' | 'F1'
  sintoma: z.string(), explicacion: z.string(), dificultad: z.number().int().min(1).max(3) });
const paso = z.object({ accion: z.string(),   // 'pulsar S2' | 'soltar S2' | 'esperar 5s' | 'rearmar F2' | 'falla <id>'
  espera: z.record(z.string(), z.union([z.boolean(), z.string()])).default({}),  // { K1: true, M1: 'marcha' }
  texto: z.string().optional() });

const simuladores = defineCollection({
  loader: glob({ base: './src/content/simuladores', pattern: '*.yaml' }),
  schema: z.object({ titulo: z.string(), descripcion: z.string().max(160),
    nivel: z.enum(['basico','intermedio','avanzado']), modulo: reference('modulos'),
    lecciones: z.array(reference('lecciones')).default([]),
    circuito: z.string(),                      // DSL text, compiled and validated in tests and at render
    explicacion: z.string(),                   // markdown, rendered below the simulator (SEO and a11y)
    modos: z.array(z.enum(['libre','guiado','diagnostico'])).default(['libre']),
    estadoInicial: z.array(z.string()).default([]),   // e.g. ['pulsar S2','soltar S2'] gives the hero "running" state
    fallas: z.array(falla).default([]),
    escenarios: z.array(z.object({ titulo: z.string(), pasos: z.array(paso) })).default([]),
    estado }),
});

const calculadoras = defineCollection({
  loader: glob({ base: './src/content/calculadoras', pattern: '*.yaml' }),
  schema: z.object({ titulo: z.string(), descripcion: z.string().max(160),
    categoria: z.enum(['basicos','potencia','conductores','motores','transformadores','conversiones']),
    lecciones: z.array(reference('lecciones')).default([]), normas: z.array(z.string()).default([]),
    advertencia: z.string().optional(), estado }),
});

const enlaces = defineCollection({
  loader: glob({ base: './src/content/enlaces', pattern: '*.yaml' }),
  schema: z.object({ categoria: z.string(), orden: z.number(), descripcion: z.string(),
    enlaces: z.array(z.object({ titulo: z.string(), url: z.url(), descripcion: z.string().max(200),
      idioma: z.enum(['es','en','pt']),
      tipo: z.enum(['norma','fabricante','curso','video','herramienta','libro','articulo']),
      gratuito: z.boolean(), verificado: fecha })) }),
});

export const collections = { modulos, lecciones, quizzes, ejercicios, glosario, fichas,
  simuladores, calculadoras, enlaces, paginas /* titulo, descripcion */ };
```

The quiz schema itself is in section 5.

**Publishing rule.** `src/lib/content/publish.ts` exports `isPublished(e)`, which returns `e.data.estado !== 'borrador' || import.meta.env.MOSTRAR_BORRADORES === '1'`. Every `getStaticPaths`, list, autolink and card goes through it. Drafts still exist in collections, so `reference()` checks pass from day one, but they render as "Próximamente" text, not links. Sorting is always explicit: `nav.ts` parses the `NN-` prefixes from `entry.filePath`, because collection order is not deterministic.

---

## 3. MDX components, the IEC symbol library and diagram authoring

**How components reach MDX.** Lessons are `.mdx` and import nothing. The lesson page renders `<Content components={mdxComponents} />`. `mdxComponents` is built automatically by `import.meta.glob('./*.astro', { eager: true })` in `src/components/mdx/index.ts`, so adding a component never touches a shared registry. MDX resolves undeclared capitalized tags from `components`; this is checked in the Phase 0 spike. If it fails, the fallback is a single import line, `import * as C from '@/components/mdx'`.

**Writer-facing components:**

| Component | Props | Notes |
|---|---|---|
| `<Formula nombre id? variables?>` | `variables: {s, d, u}[]` | Wraps a `$$…$$` block (blank lines around it). Renders the name and a symbol/meaning/unit legend. |
| `<EjemploResuelto titulo nivel? abierto? verificar?>` with `<Enunciado>` and `<Solucion>` children | `verificar: { fn, args, esperado, tol? }` | Solution collapsed by default ("Intenta primero"). **`verificar` calls `src/lib/calc/*` at build time and fails the build if the stated result is wrong**, so AI arithmetic is checked automatically. |
| `<Ejercicio n dificultad verificar?>` with `<Enunciado>`/`<Solucion>` | same | Used in `ejercicios.mdx`. The solution has `data-pagefind-ignore`. |
| `<Seguridad nivel="peligro\|advertencia\|precaucion" titulo? aprobado?>` | `aprobado: 'YYYY-MM-DD'` | Signal words follow ISO 3864/ANSI Z535 practice: peligro uses `--stop` plus the hazard stripe, advertencia uses `--fault`, precaucion uses `--accent`. `role="note"`. **Every Seguridad block without `aprobado` goes into the owner's review queue.** |
| `<Revision tipo="normativa\|seguridad\|tecnica\|dato" motivo norma? aprobado?>children</Revision>` | | Wraps the passage being flagged. If pending, it shows a small "Verificación pendiente" badge and a left border. Once approved, it renders as plain content but stays in the source as an audit trail. |
| `<Nota tipo="dato\|recuerda\|en-campo">` | | "En campo" is a practical-tip voice that fits the brand. |
| `<Norma codigo="CEN" seccion="430.32" />` | | Inline citation chip ("CEN §430.32"), also collected into the lesson's references. |
| `<Termino slug>texto</Termino>` | | Explicit glossary link, for cases where autolinking is off or the wording differs. |
| `<Pasos>` | | Ordered procedure styling (for example LOTO steps). |
| `<Figura src alt pie credito? licencia? fuente?>` | | `astro:assets`. `credito`, `licencia` and `fuente` are required when the image is external (Wikimedia, for example). |
| `<Tabla titulo fuente? verificado?>` | | Responsive scroll wrapper with `<caption>`. Normative tables carry `verificado`. |
| ` ```esquema ` fenced block, or `<Esquema codigo titulo estado? interactivo?>` | `estado: { pulsados?, energizados?, disparados? }` | Ladder diagram from the DSL (below). |
| `<Simulador slug compacto?>` | | Embeds a full simulator from the collection. |
| `<Calculadora tipo valores?>` | | Embeds `components/calc/<tipo>/Calculadora.astro` (found by glob), with optional prefilled values. |
| `<Pregunta id="p3" />` | | Inline checkpoint question from this lesson's `quiz.yaml`. The lesson is known through `Astro.locals.leccionId`, which the page sets. |
| `<FichaEnlace slug />` | | Card linking to a printable ficha. |
| `<Pendiente tipo="diagrama\|grafico\|foto" descripcion>` | | Placeholder for a graphic someone else will make. **It fails any build where the lesson is `revisado` or `aprobado`.** |
| `graficos/`: `<Onda fases ciclos desfase>`, `<Fasores vectores>`, `<TrianguloPotencias P Q unidad>`, `<CajaBornes conexion="estrella\|triangulo">`, `<CurvaDisparo tipo="B\|C\|D">` | | Parametric, build-time SVG. Writers never draw SVG by hand. |

**Rendered by the layout, not by writers:**
- Objectives and duration (`LessonMeta`)
- Key terms (`TerminosLeccion`, combining frontmatter `terminos` with terms detected by the autolinker)
- The quiz, appended after the content
- Related simulators, calculators and fichas
- References
- The review banner
- Completion button, then prev/next

### IEC 60617 symbol library (`src/lib/iec/`)

**Form.** Symbols are pure TypeScript functions that return **hast** (hastscript `s()`), not a `<symbol>` sprite. Three reasons:
1. Contacts need per-part classes, such as `.blade`, so the actuated contact can rotate. `<use>` shadow trees cannot do this.
2. The same output must work in three places: Astro (`hast-util-to-html` plus `set:html`), the remark plugin (hast nodes inserted directly) and Vitest snapshots.
3. All colors come from CSS variables, so `@media print` can switch diagrams to black ink.

**Contract** (`iec/types.ts`, frozen in Phase 1):
```ts
interface SymbolDef {
  id: string;                     // 'contacto-na', 'contacto-nc', 'pulsador-na', 'seta-emergencia', 'termico-nc',
                                  // 'temporizado-na-on', 'bobina', 'bobina-temporizada-on', 'lampara', 'fusible',
                                  // 'guardamotor', 'contactor-tripolar', 'rele-termico-tripolar', 'motor-3f', 'trafo', 'tierra'...
  iec?: string;                   // IEC 60617 database identifier, verified by the owner
  nombre: string;                 // Spanish name for /recursos/simbologia/
  w: number; h: number;           // in grid units (GRID = 5px). Contacts are 6×6 (30px, as in lines 238–243)
  anchors: { top: Pt; bottom: Pt };
  render(o: { x: number; y: number; tag?: string; terms?: [string, string];
              elId?: string; actuator?: 'push'|'thermal'|'mushroom'|'turn'|'timer' }): HastElement;
}
```
Geometry comes from the existing drawing:
- Wires use stroke 2. Mechanical linkage is dashed `3 3` at 1.5 (lines 253–257).
- The push-actuator path is `M87 133H92V147H87`. The thermal actuator is `M94 85V79H88V91H82V85`.
- The coil is a 28×20 rectangle (line 250). The lamp is r=14 with an X (lines 286–288). Junction dots are r=4.
- Tags (`-K1`) are 12px mono to the right. Terminal numbers (A1/A2, 13/14) are 11px.

Each symbol is its own file in `symbols/`, discovered with `import.meta.glob`, so several agents can add symbols without conflicts. `/recursos/simbologia/` is generated from the glob. It is public reference content and also the visual-regression target.

**Energized-state CSS** (`styles/iec.css`, generalizing lines 103–123):
```css
.iec { --wire: var(--off); --wire-live: var(--accent); --wire-fault: var(--fault); --ink: var(--fg-2); --term: var(--muted-2); }
.iec [data-node] { stroke: var(--wire); stroke-width: 2; transition: stroke .25s ease; }
.iec [data-node].is-live { stroke: var(--wire-live); stroke-width: 2.75; }        /* width change, not color alone */
.iec .junction.is-live { fill: var(--wire-live); }
.iec [data-el] .blade { transform-box: fill-box; transition: transform .15s ease; }
.iec [data-el].is-actuated .blade { transform: rotate(var(--blade-rot)); }       /* origin set per symbol */
.iec [data-load].is-on .coil-body { fill: var(--accent); fill-opacity: .22; }
.iec [data-load].is-on .bulb { fill: var(--lamp, var(--accent)); animation: glow 1.4s ease-in-out infinite; }
.iec [data-el].has-fault, .iec [data-node].has-fault { stroke: var(--wire-fault); stroke-dasharray: 4 3; }
@media print { .iec { --wire: #000; --wire-live: #000; --ink: #000; --term: #333; } }
@media (prefers-reduced-motion: reduce) { .iec * { animation: none !important; transition: none !important; } }
```

### Diagram authoring: the esquema DSL

Writers never place coordinates. They write a short text block, and the build parses it, validates it, compiles it to a netlist, lays it out and renders it:

````md
```esquema titulo="Circuito de mando con autorretención" id="retencion"
alimentacion: 230 V CA, F1
F1 = fusible
F2 = rele-termico
S1 = pulsador "Paro"
S2 = pulsador "Marcha"
K1 = contactor
H1 = lampara verde "Marcha"
H2 = lampara ambar "Falla"
via: F2[95-96] {2} S1[11-12] {3} ( S2[13-14] | K1[13-14] ) {4} K1
via: K1[23-24] H1
via: F2[97-98] H2
potencia: directo Q1 K1 F2 M1
```
````

**Grammar** (documented in `docs/escritura/esquemas-dsl.md`):
- One `via:` line is one current path, drawn vertically from L1 down to N, with column numbers along the bottom as in lines 230–234.
- Within a line, whitespace means series and `( a b | c )` means parallel; groups can nest.
- `X[ab-cd]` is a contact. **NO/NC is inferred from the IEC terminal function digit:** 1-2 NC, 3-4 NO, 5-6 NC with special function (timed or overload), 7-8 NO with special function (95-96, 97-98, 55-56, 67-68). A bare `X` at the end of a line is the load (coil A1-A2, lamp, horn). `{n}` is a numbered conductor; it is drawn as a wire number, works as a meter test point and can be a fault target.
- `alimentacion:` puts the control fuse and transformer in the supply rail. `potencia: <plantilla> …` adds the power-circuit template.

**Validation**, with Spanish messages that give the line and column:
- Every device must be declared.
- Terminal pairs must suit the device type.
- **A physical contact may appear only once.** This catches a real flaw in the current site: the comments at index.html lines 236 and 281 imply that K1's seal-in contact and its signalling contact are both 13-14. The golden version uses 13-14 for the seal-in and 23-24 for the lamp.
- A line must end in a load.
- No contact may sit after a load.
- A layout pass warns when labels overlap.

**What it generates automatically:**
- The SVG, with `data-node`, `data-el` and `data-load` attributes on every element.
- A `<desc>` plus a visible `<details>Descripción del esquema</details>`, written as Spanish prose ("Vía 1: desde L1, contacto NC 95-96 de -F2, … en paralelo: NA 13-14 de -S2 o NA 13-14 de -K1; bobina A1-A2 de -K1 hasta N"). This gives screen-reader access and doubles as review text.
- The **IEC contact cross-reference table under each coil** (for example K1: 13-14 in path 1, 23-24 in path 2).
- Figure numbering within each lesson.

**Layout algorithm.** Series-parallel tree measurement: a series group's width is the maximum of its children's widths and its height is their sum; a parallel group's width is the sum and its height is the maximum, with shorter branches padded by wire. Parallel branches are offset by 70px, matching 120→190 in the current drawing. Paths are columns; rails span the whole width. The result is deterministic, so snapshot tests are stable.

**Preview loop for agents.** `npm run esquema:png -- path.esq /scratch/out.png` renders the diagram with Playwright so the agent can open the PNG and look at it. `npm run captura -- /cursos/x/y/` takes a full-page screenshot. There is also a dev-only `/interno/esquemas/` page with a textarea for live preview.

**Diagrams the DSL does not cover** (single-line diagrams, terminal boxes, waveforms) come from the parametric `graficos/*` components or a `<Pendiente>` placeholder for the graphics agent. Writers do not hand-write SVG.

---

## 4. Simulator engine (`src/lib/ladder/`)

**Model.** The DSL compiles to a **netlist graph** rather than boolean expressions. This is what allows partial wire highlighting (the line is live up to the open contact) and a virtual voltmeter.

```ts
type NodeId = string;
interface Netlist {
  rails: { live: NodeId; neutral: NodeId };
  nodes: { id: NodeId; label?: string }[];                      // label = wire number {3}
  conductors: { id: string; kind: 'contact'|'fuse'|'wire'|'breaker'; dev?: string;
                nc?: boolean; timed?: 'on'|'off'; a: NodeId; b: NodeId }[];
  loads: { id: string; dev: string; kind: 'coil'|'timer-coil'|'lamp'|'horn'; a: NodeId; b: NodeId; order: number }[];
  devices: Record<string, { kind: DeviceKind; label?: string; presetMs?: number; color?: string }>;
  power?: { template: 'directo'|'inversion'|'estrella-triangulo'; map: Record<string, string> };
}
interface Inputs { pressed: ReadonlySet<string>; latched: ReadonlySet<string>; breakersOn: ReadonlySet<string>; overloadCondition?: boolean }
type Faults = Readonly<Record<string, FaultKind>>;     // key = 'K1:13-14' | 'K1' | '{3}' | 'F1'
interface SimState { t: number; coils: Record<string, boolean>;
  timers: Record<string, { since: number | null; done: boolean }>;
  overloads: Record<string, { heat: number; tripped: boolean }>;
  blown: ReadonlySet<string>; events: SimEvent[] }

export function settle(n: Netlist, s: SimState, i: Inputs, f: Faults): SimState;
export function step(n: Netlist, s: SimState, i: Inputs, f: Faults, dtMs: number): SimState;
export function nextEventIn(n: Netlist, s: SimState, i: Inputs, f: Faults): number | null;
export function view(n: Netlist, s: SimState, i: Inputs, f: Faults): View;  // liveNodes, actuated, energized, motor, short
export function probe(n: Netlist, s: SimState, f: Faults, a: NodeId, b: NodeId): { volts: number; flotante: boolean };
```

**Evaluation rules:**
- **Conduction.** A contact conducts when (NO and actuated) or (NC and not actuated); faults override this. Actuation sources:
  - pushbutton: pressed or latched
  - contactor and relay: coil on
  - timer, instantaneous contacts: coil on; timed contacts: `done`
  - overload: tripped
- **Liveness.** Union-find over conducting edges gives a live set (connected to L1) and a neutral set (connected to N). A load is energized when one terminal is live and the other is neutral. **A node that is both live and neutral is a short circuit:** the first upstream fuse blows, a `cortocircuito` event fires, and the circuit settles again.
- **Settling with one change per micro-step.** Compute every load's target state, apply only the first difference in path order, and repeat. The cap is 64 iterations, after which an `oscilacion` event fires. This makes relay races deterministic: if both direction buttons are pressed on an interlocked reversing circuit, the earlier path wins. The UI notes that real relays race unpredictably.
- **Time is explicit.** No `Date.now()` in the engine. `step` advances on-delay and off-delay timers and the overload heat model; heat builds while the motor runs with `overloadCondition` and trips after a short compressed time such as 3 s. Trips latch until the owner or user presses "Rearmar". `nextEventIn` lets the UI set a precise `setTimeout` and lets tests jump straight to the next event.
- **Power templates** (`power/*.ts`, one file each) handle three-phase semantics that a 2-terminal graph cannot:
  - `directo`: motor runs when Q1 and K1 are closed
  - `inversion`: K1 runs forward, K2 reverse; K1 and K2 together is a phase-to-phase short, so Q1 trips
  - `estrella-triangulo`: KM1+KM3 is star, KM1+KM2 is delta, KM2+KM3 is a short
  Each template draws its own SVG with per-phase `data-node` attributes and returns `{ motor: 'parado'|'adelante'|'atras'|'estrella'|'triangulo', corrienteRel, eventos }`.
- **Faults** are an overlay and never mutate the netlist:
  - `contacto-abierto`: never conducts
  - `contacto-soldado`: always conducts
  - `bobina-abierta`: never energizes
  - `cable-abierto`: a `{n}` wire stops conducting
  - `fusible-fundido`, `lampara-fundida` (path unaffected, lamp dark), `termico-disparado`
  - `pulsador-trabado`: held pressed or held released

**Simulator as data.** A simulator is a `simuladores/<slug>.yaml` file: the DSL in `circuito`, plus `fallas`, `escenarios`, `modos` and `estadoInicial`. No code is required unless a new power template is needed.

**Rendering.**
- At build time: compile, lay out and render to SVG; generate the controls from devices (momentary pushbuttons, latching E-stop, selectors, Q1, overload reset); create the status line and a `SimStateTable` (an `<table>` listing each device's state); embed the netlist JSON in `<script type="application/json">`.
- In the browser: the `<sim-panel>` custom element imports `engine.ts` and only toggles classes and text. Pushbuttons are momentary: `pointerdown`/`keydown` presses, `pointerup`/`pointercancel`/`keyup` releases, and a `click` without pointer events gives a 300ms pulse for assistive technology.
- Lessons use a tiny loader that dynamically imports the simulator module only if `<sim-panel>` exists on the page.

**Modes:**
- **libre:** free play.
- **guiado:** the `escenarios` steps are shown as a checklist that advances as the user acts.
- **diagnostico:** a seeded random fault (`?semilla=` makes it shareable), visible symptoms, a `<Multimetro>` that measures between two test points chosen from accessible selects or by clicking node markers, then the user picks the faulty element. An ohmmeter mode is only allowed with Q1 open and warns "Nunca midas resistencia con el circuito energizado". Scores are saved to progress.

**Tests (Vitest, node):**
- Parser: valid and invalid fixtures and exact error messages.
- Layout: snapshot of coordinates; no bounding-box overlaps.
- Engine:
  - Seal-in (press S2 gives K1; release keeps K1; S1 drops it).
  - Overload trip and reset.
  - Reversing interlock race.
  - Star-delta timing (star before the preset, delta after, never KM2 and KM3 together).
  - Short circuit blows F1.
  - **Welded seal-in contact restarts the motor as soon as S1 is released.** This is a classic hazard and must be tested.
- **Property tests with fast-check:** random input and time sequences on fault-free simulators must never energize K1 and K2 together, or KM2 and KM3 together.
- **Data-driven:** `tests/contenido/sims-escenarios.test.ts` runs every simulator's `escenarios` through the engine and checks `espera`, so every new simulator YAML is tested automatically.
- Container API render snapshot of `arranque-directo`.

---

## 5. Quiz engine

**Data format:** `quiz.yaml` next to each lesson (shape in `src/lib/content/schemas.ts`, shared with tests).

```ts
const md = z.string().trim().min(1);   // inline markdown + $math$, rendered at build
const tol = z.union([z.object({ abs: z.number().positive() }), z.object({ rel: z.number().positive().max(0.2) })]);
const opcion = z.object({ texto: md, correcta: z.boolean().default(false), retro: md.optional() });
const base = z.object({ id: z.string().regex(/^p\d{1,2}$/), enunciado: md, explicacion: md,
                        figura: z.object({ esquema: z.string() }).optional() });
export const pregunta = z.discriminatedUnion('tipo', [
  base.extend({ tipo: z.literal('opcion-unica'),    opciones: z.array(opcion).min(3).max(6) }),
  base.extend({ tipo: z.literal('opcion-multiple'), opciones: z.array(opcion).min(3).max(8) }),
  base.extend({ tipo: z.literal('verdadero-falso'), respuesta: z.boolean() }),
  base.extend({ tipo: z.literal('numerica'),
    respuesta: z.object({ valor: z.number(), unidad: z.string(), tolerancia: tol.default({ rel: 0.02 }),
                          unidadesAlternativas: z.array(z.string()).default([]) }),
    verificar: z.object({ fn: z.string(), args: z.record(z.string(), z.number()) }).optional(),
    erroresComunes: z.array(z.object({ valor: z.number(), tolerancia: tol.optional(), retro: md })).default([]) }),
  base.extend({ tipo: z.literal('ordenar'), elementos: z.array(md).min(3).max(8) }),   // written in correct order
  base.extend({ tipo: z.literal('encontrar-falla'), esquema: z.string(), sintoma: md,
    candidatos: z.array(z.string()).min(3), correcta: z.string(),
    retroCandidatos: z.record(z.string(), md).default({}) }),
]);
export const quizSchema = z.object({ aprobacion: z.number().min(0.5).max(1).default(0.7),
  preguntas: z.array(pregunta).min(5).max(10) })
  .superRefine(/* unique ids; exactly one `correcta` in opcion-unica, at least one in multiple;
                  correcta ∈ candidatos */);
```

**Content tests** (`tests/contenido/quiz-verificar.test.ts`):
- For every numeric question with `verificar`, recompute with `src/lib/calc/*` and assert the stated answer is within tolerance.
- Every `encontrar-falla` question's DSL compiles and every candidate exists in it.
- Each `erroresComunes` value must lie outside the correct answer's tolerance.

**Rendering:**
- `inline-md.ts` runs a unified pipeline (remark-parse, remark-math, remark-decimal-comma, remark-rehype, rehype-katex, rehype-stringify) on YAML strings at build time, so math looks identical to the lessons. **No KaTeX ships to the browser.**
- Each question is a `<fieldset>`/`<legend>` with native radio and checkbox inputs, and rows at least 44px tall.
- Numeric questions use `<input type="text" inputmode="decimal">` with a visible unit suffix, or a unit `<select>` when `unidadesAlternativas` is set.
- Ordering questions use "Subir"/"Bajar" buttons per item, so no dragging is required (WCAG 2.5.7).
- `encontrar-falla` is a radio list of elements with the diagram above it; clicking an element in the SVG selects the matching radio.
- Option order is shuffled deterministically at build, seeded by question id, so there is no hydration mismatch. "Reintentar" reshuffles.

**Grading** (`grade.ts`, pure and tested):
- `numeric.ts` accepts "11", "11,0", "11.0", "1.234,5", "1,234.5" (the last separator is taken as the decimal mark), "11 A", "0,011 kA" and "11000 mA" (SI prefixes p, n, µ/u, m, k, M, G). It rejects a wrong unit dimension with "Revisa la unidad: se esperaba A".
- If the answer is wrong but matches a common error, it shows that error's feedback. If it is within 10% but outside tolerance, it says "Cerca: revisa el redondeo".

**Feedback:**
- Each "Comprobar" reveals the explanation in an `aria-live="polite"` region and moves focus to the result heading.
- Results are shown with icon plus text ("Correcto", "Incorrecto"), never color alone.
- The final summary reads like "5/6 · Aprobado".
- Passing marks the lesson complete and stores the best score.

**Without JavaScript:** every question includes `<details class="quiz-respuesta"><summary>Ver respuesta</summary>…</details>`, which the custom element removes when it upgrades. Answers carry `data-pagefind-ignore`.

---

## 6. Progress tracking and navigation (all client-side)

**`src/lib/progress/store.ts`**: pure, with storage injected (`createStore(storage: Storage | null, now)`).

```ts
// key 'js:progreso:v1'
interface ProgressV1 { v: 1;
  lecciones: Record<string, { visitada: string; completada?: string;
                              quiz?: { mejor: number; intentos: number; ultima: string } }>;
  simuladores?: Record<string, { diagnosticos: number; aciertos: number }>;
  ultima?: { id: string; url: string; titulo: string; at: string } }
```
- Every read and write is wrapped in try/catch, with an in-memory fallback for private mode or a full quota.
- `migrate.ts` handles version changes and renamed ids via `src/data/redirects.json`, which also feeds Astro `redirects`.
- A `storage` event listener keeps tabs in sync. Updates dispatch `window` `CustomEvent('progreso:cambio')`.

**UI** (one script, `progress-ui.ts`, about 2 KB gz):
- Elements with `[data-leccion-id]` get `data-done` (checks in course nav, module lists and cards).
- `<progress-bar modulo>` reads the lesson ids rendered at build time into a data attribute and shows a native `<progress>` with a text label "3 de 7 lecciones".
- `<resume-card>` on the home page and `/cursos/` defaults to "Empieza por el Módulo 1". The script swaps text and link inside a box of the same size, so there is no layout shift.
- `MarcarCompletada` is a button with `aria-pressed`. Passing the quiz also marks the lesson complete.
- `/progreso/` offers export as a JSON download, import and reset with confirmation. There are no accounts, so export/import is how users move devices.

**Module landing page:** number in mono ("MÓDULO 06"), title, description, progress bar, objectives, prerequisites, a "Empezar"/"Continuar" CTA updated by the script, the lesson list with duration and check state, links to exercises, fichas, simulators and calculators, then the `modulo.mdx` body. Emits Course JSON-LD.

---

## 7. Glossary autolinking, search, SEO, accessibility and performance

**`remark-glosario`:**
- On first run it reads `src/content/glosario/*.md` frontmatter from disk with `yaml` and caches it; a dev server restart picks up new terms.
- It builds a matcher of terms plus aliases, longest match first, case-insensitive, using Unicode word boundaries (`(?<![\p{L}\p{N}])…(?![\p{L}\p{N}])`, flags `iu`).
- It links **only the first occurrence per lesson**. It skips headings, links, code, math, `Formula`, `Esquema`, `Termino` and quiz blocks, and terms with `autoenlace: false` (ambiguous words such as "carga" or "fase").
- In production it skips draft terms, and lessons can opt out with `glosarioAuto: false`.
- Output is `<a class="term" href="/recursos/glosario/<slug>/" data-def="…">`. A small toggletip script shows the definition on hover or focus; it is dismissible with Esc, can be hovered and stays put (WCAG 1.4.13).
- Detected slugs are written to `file.data.astro.frontmatter.terminosDetectados`, which the layout reads through `render().remarkPluginFrontmatter` for the "Términos de esta lección" box.

**Glossary pages:**
- `/recursos/glosario/` has an A–Z jump bar with targets at least 24px, a client-side filter as progressive enhancement, category chips, and DefinedTermSet JSON-LD.
- Each term gets its own page (for "qué es un contactor" searches): definition, `ingles` wrapped in `lang="en"` (WCAG 3.1.2), the IEC symbol rendered from the library, related terms and the lessons that use it.

**Other remark plugins:**
- `remark-decimal-comma` rewrites `(\d),(\d)` to `$1{,}$2` inside math nodes, so writers can type "1,5" naturally.
- `remark-revisiones` collects `Revision` and `Seguridad` attributes into frontmatter, which feeds the lesson banner and `/interno/revisiones/`.
- `remark-esquema` turns fenced `esquema` blocks into hast.

**Search: Pagefind 1.6.0 through astro-pagefind 2.0.1.**
- Header: `<pagefind-modal-trigger>` and `<pagefind-modal>` (built-in Ctrl/Cmd+K). `/buscar/`: `<pagefind-input>`, `<pagefind-summary>`, `<pagefind-results>`, `<pagefind-filter-pane>`.
- Theme with `data-pf-theme="dark"` and `--pf-*` variables mapped to the tokens: `--pf-background: var(--panel)`, `--pf-text: var(--fg)`, `--pf-border: var(--line-2)`, `--pf-mark: var(--accent)`, `--pf-font: var(--body)`, `--pf-border-radius: 0`, `--pf-outline-focus: var(--fg)`.
- Indexing:
  - `data-pagefind-body` only on the article in lessons, glossary terms, fichas, the simulator and calculator explanation text, and module pages.
  - `data-pagefind-filter="tipo:Lección|Glosario|Ficha|Simulador|Calculadora"` and `modulo:…`.
  - `data-pagefind-weight="7"` on glossary `<h1>`.
  - `data-pagefind-ignore` on solutions and quiz answers.
  - `pagefind.yml` `exclude_selectors: [".katex", ".iec", "nav", ".quiz-respuesta"]`.
- Use `<html lang="es">`; Pagefind lists Spanish stemming and UI for `es`, and the spike checks whether `es-VE` would split the index. Use `og:locale es_VE` and JSON-LD `inLanguage: "es-VE"`.
- Without JS, `/buscar/` points users to the course index and the glossary A–Z.

**SEO:**
- Titles: `Lección · Módulo | Julio Serrano`. Descriptions come from frontmatter (zod enforces 70–160 characters). Canonicals use trailing slashes. Lessons use `og:type=article` and `article:modified_time` from `actualizado`.
- astro-og-canvas 0.13.3 generates 1200×630 images: background #0F1216, a 12px #F5B301 bar, Barlow Condensed **.ttf** files in `src/assets/fonts` (CanvasKit cannot use the Fontsource woff2). To limit build time, generate per-page images for lessons, modules, simulators, calculators and fichas only; glossary terms share section images.
- @astrojs/sitemap 3.7.6 with a `filter` excluding `/interno/`, `/progreso/` and `/buscar/`, and `lastmod` from `actualizado`. `robots.txt.ts` points to the sitemap.
- JSON-LD:
  - Home: Person (Julio Serrano) and WebSite.
  - `/cursos/`: ItemList of Course.
  - Each module: Course with `provider`, `offers {price: 0, category: "Free"}`, `hasCourseInstance {courseMode: "Online", courseWorkload: "PT…H"}`, `isAccessibleForFree`, `inLanguage`, `license`.
  - Lessons: LearningResource with `isPartOf` Course, `timeRequired` "PT30M", `educationalLevel`, `teaches` from objectives, `learningResourceType: "Lesson"`.
  - Glossary: DefinedTermSet and DefinedTerm.
  - BreadcrumbList everywhere.

**Accessibility (WCAG 2.2 AA):**
- Landmarks, a skip link, one `h1` per page. Writers start at `##`; a lint fails on any `#` in MDX.
- Focus ring from line 50. `scroll-padding-top` so focus is never hidden under the sticky header (2.4.11).
- Targets at least 24px (2.5.8; axe `target-size`); controls are 48px as in line 126.
- Wire state is shown by color, stroke width, the state table and the status text.
- Reduced motion (lines 163–165) also stops lamp blinking, blade animation and scroll-spy smoothing.
- Diagrams sit in a focusable horizontal scroll region (`tabindex=0`, `role="region"`, `aria-label`) with a minimum rendered text size of 11px. This is the 1.4.10 two-dimensional-content exception.
- The mobile menu is a `<dialog>` and returns focus when closed.
- Calculator results use `<output>` with polite live regions.

**Performance budget** (enforced by `scripts/check-budget.mjs`, which gzips the assets referenced by each page in `dist/`):

| Page type | JS (gz) | CSS (gz) | Notes |
|---|---|---|---|
| Lesson | ≤ 25 KB (progress, quiz, toggletip, TOC; simulator lazy) | ≤ 35 KB (site plus KaTeX about 7 KB) | HTML ≤ 120 KB |
| Simulator page | ≤ 45 KB | | |
| Calculator page | ≤ 20 KB | | |

- Fonts: 2 preloaded latin woff2 files (Barlow 400, Barlow Condensed 700), total font bytes ≤ 110 KB. KaTeX fonts load only when used.
- No third-party requests (privacy and Venezuelan bandwidth). Pagefind loads only on interaction.
- Targets: LCP ≤ 2.5 s on a mid-range Android over 4G, CLS ≤ 0.05, INP ≤ 200 ms. Lighthouse CI on 3 URLs is optional.

---

## 8. Build and QA pipeline

**`astro.config.ts`:**
```ts
export default defineConfig({
  site: 'https://julioserrano.site', trailingSlash: 'always', build: { format: 'directory' },
  compressHTML: true,     // lossless; the 'jsx' default can drop spaces between inline elements
  markdown: { processor: unified({
    remarkPlugins: [remarkMath, remarkDecimalComma, remarkEsquema,
                    [remarkGlosario, { dir: './src/content/glosario' }], remarkRevisiones],
    rehypePlugins: [[rehypeKatex, { output: 'htmlAndMathml', throwOnError: true, strict: 'ignore', macros: katexMacros }]],
  }) },
  integrations: [mdx() /* inherits the processor (extendMarkdownConfig: true) */,
                 sitemap({ filter }), pagefind()],
  redirects: (await import('./src/data/redirects.json')).default,
  vite: { cacheDir: '.vite' },  // per worktree, so a symlinked node_modules is safe
});
```

**npm scripts:**
- `dev`, `build` (`astro build`, Pagefind runs through the integration), `preview` (port 4321)
- `check` (`astro check --minimumFailingSeverity warning && tsc -p tsconfig.scripts.json --noEmit`)
- `test` (Vitest projects `unit` and `contenido`), `test:e2e` (Playwright)
- `qa:html` (`html-validate "dist/**/*.html"`, recommended preset with inline styles allowed for KaTeX)
- `qa:enlaces` (`check-links.mjs`: every internal href and src resolves in `dist`, **including `#fragment` ids**, so links to unpublished drafts fail)
- `qa:katex` (no `katex-error` in `dist`, and `npm ls katex` resolves to exactly one version)
- `qa:peso`
- `qa:dist` (the four above)
- **`verificar`**: check, test, build, qa:dist. Every agent runs this before opening a PR.
- `nueva:leccion`, `informe:revisiones` (prints to stdout), `esquema:png`, `captura`, `pdf:fichas` (Phase 5)

**TypeScript:** `tsconfig` extends `astro/tsconfigs/strictest` with the `@/*` alias to `src/*`.

**Vitest 5.1.1** (`getViteConfig()`):
- `unit` covers `src/lib/**`: parser, layout, engine, faults, power templates, quiz grading and numeric parsing, progress store, calculators (with reference values), `nav.ts` ordering and prev/next, markdown plugins on fixtures.
- `contenido` covers:
  - quiz verification
  - simulator scenarios
  - glossary terms and aliases unique across files
  - folder prefixes contiguous
  - every lesson has a `quiz.yaml`
  - word count between 1,500 and 2,500
  - no `#` headings
  - a terminology lint from `docs/escritura/terminologia.md` (for example "tensión" rather than "voltaje" outside glossary aliases, NA/NC rather than NO/NC)
  - table JSON files carry `fuente` and `verificado`
- Component snapshots use the Astro Container API, which is experimental.

**Playwright 1.65.1:**
- Projects: desktop Chromium and a Pixel 7 emulation. `webServer: npm run preview`.
- Flows:
  - Home simulator: hold and release S2, seal-in, stop, overload trip and reset.
  - Lesson quiz: answer, read feedback, reload, progress persists, module bar updates, resume card.
  - A calculator with es-VE formatted output.
  - Search returns the golden lesson.
  - The ficha in print media renders within `paginas` pages, using `page.pdf()` to count pages.
  - With reduced motion, `document.getAnimations().length === 0`.
- **Axe** (@axe-core/playwright 4.14.0, tags `wcag2a`, `wcag2aa`, `wcag21aa`, `wcag22aa`) runs on **every URL in `dist/sitemap-0.xml`** (about 300 pages, a few minutes) plus states after interaction: search modal open, quiz feedback shown, simulator in fault.

**`.github/workflows/ci.yml`** (on `pull_request`; permissions `contents: read`; concurrency cancels in-progress runs per ref):
1. checkout@v7, setup-node with Node 24 and npm cache, `npm ci`
2. `check`, `test`
3. `build`, `qa:dist`
4. `node scripts/check-ownership.mjs` (the PR may only touch paths owned by its branch prefix)
5. `npx playwright install --with-deps chromium`, then `test:e2e`
6. Upload the Playwright report on failure

**`.github/workflows/deploy.yml`** (push to `main` and `workflow_dispatch`; permissions `contents: read`, `pages: write`, `id-token: write`; concurrency group `pages`, `cancel-in-progress: false`):
- Build job: checkout@v7, `withastro/action@v6` with `node-version: 24`, which runs `npm run build` and uploads the Pages artifact. Then a quick `npm test && npm run qa:dist`; failure blocks deployment.
- Deploy job: `needs: build`, `environment: github-pages`, `actions/deploy-pages@v5`.
- Pin third-party actions by commit SHA.

**`.github/workflows/links.yml`:** weekly cron, `lycheeverse/lychee-action@v2` over `src/content/**/*.{md,mdx,yaml}` with `lychee.toml` exclusions and rate limits. Opens an issue on failure.

**Switching Pages from legacy to Actions without downtime.** Do this as a separate step from the Astro migration:
1. Record the current settings: `gh api repos/zerogapcode/julioserrano.site/pages --jq '{build_type,cname,https_enforced,source,status}'`.
2. **Rehearsal PR:** a `deploy.yml` that copies `index.html` and `CNAME` into `_site/` and deploys with `actions/upload-pages-artifact` and `deploy-pages@v5`. Same site, new mechanism.
3. Immediately before merging it, run `gh api -X PUT repos/zerogapcode/julioserrano.site/pages -f build_type=workflow`. The last legacy deployment keeps serving until the workflow deploys, so the old Jekyll build never sees the new tree. Then merge and run `gh run watch`.
4. Verify: `gh api …/pages --jq '.build_type,.cname,.https_enforced'` returns workflow, julioserrano.site, true. `curl -sSI https://julioserrano.site/` returns 200 with the certificate intact.
   - If cname was cleared: `gh api -X PUT …/pages -f cname=julioserrano.site`, then `-F https_enforced=true`.
   - If the environment blocks `main`: fix Settings → Environments → github-pages → deployment branches.
5. Rollback if needed: `gh api -X PUT …/pages -f build_type=legacy -f 'source[branch]=main' -f 'source[path]=/'`, then revert.
6. Later, the Astro PR only changes the workflow's build steps (to `withastro/action`), moves `CNAME` to `public/CNAME` (harmless) and deletes the root `index.html`. No Pages setting changes again.

**Optional draft preview for the owner:** a second repository served at `borradores.julioserrano.site` (owner adds a DNS CNAME record), built from an `integracion` branch with `MOSTRAR_BORRADORES=1 INTERNO=1`, `noindex` meta and `Disallow: /`. Using a subdomain avoids `base` paths, so internal links need no rewriting.

---

## 9. Phased build order for many parallel agents

**Ground rules:**
- Reserve every id early. In Phase 1, create stub entries for all planned modules, lessons, quizzes, glossary terms, fichas, simulators and calculators, all with `estado: borrador`, so `reference()` checks pass from the start.
- Discover everything by glob: MDX components, symbols, calculators, power templates. Navigation comes from folders. There are **no shared registries.**
- One agent per folder. `check-ownership.mjs` enforces this in CI.

**Single-writer files** (platform agent only after Phase 1; changes requested through the PR description section "Solicitudes a plataforma"):
- `package.json`, `package-lock.json`, `.npmrc`, `astro.config.ts`, `tsconfig*.json`, `vitest.config.ts`, `playwright.config.ts`, `.github/**`, `pagefind.yml`
- `src/content.config.ts`, `src/lib/content/schemas.ts`, `src/lib/content/{ids,nav,publish}.ts`
- `src/lib/iec/types.ts`, `src/lib/ladder/types.ts` (contracts frozen in Phase 1)
- `src/styles/{tokens,base,prose}.css`, `src/i18n/ui.ts`, `src/data/site.ts`, `src/data/redirects.json`
- `src/components/mdx/index.ts`, plus the component APIs once frozen at the end of Phase 3
- `docs/escritura/**`

There is no navigation file and no glossary index to write; both are derived. **All dependencies are installed in Phase 1**, so fan-out agents never touch the lockfile.

| Phase | Agents | Owns | Output and exit gate |
|---|---|---|---|
| **0. Spikes and Pages rehearsal** | 1 (platform) | throwaway branch, `deploy.yml` (static) | Pages on Actions with domain and HTTPS confirmed. Spike checks: unified processor plus remark-math/rehype-katex in `.md` **and** `.mdx`; the `components` map resolves undeclared MDX tags; `compressHTML: true`; glob `generateId` for `index.mdx`; `data.hName` hast from a remark plugin inside MDX; Pagefind with `lang="es"`; Container API in Vitest. |
| **1. Foundation** | 1 platform + 1 design (styles) + 1 data | single-writer files; `styles/*`; `src/data/tablas/*` | Every dependency pinned. Schemas, layouts, header, footer, mobile menu, course nav, TOC, prev/next, breadcrumbs, SEO, every route rendering stubs. **Curriculum stubs for every folder and entry.** `ci.yml` live. The home page ported from index.html lines 172–438 without the fake form. The data agent creates the CEN tables JSON (`fuente`, `verificado: null`) plus tests. |
| **2. Engines and libraries** (parallel) | A symbols · B DSL/compile/layout/render/describe · C engine/faults/power logic · D quiz · E progress · F markdown plugins and MDX components (with `verificar`) · G search, OG, JSON-LD, QA scripts, Playwright and axe harness · H graphics components | `lib/iec/symbols/*` and `recursos/simbologia`; `lib/ladder/{dsl,compile,layout,render,describe,crossref}`; `lib/ladder/{engine,faults,power}`; `lib/quiz` and `components/quiz`; `lib/progress` and progress UI; `lib/markdown/*` and `components/mdx/*`; `components/site/{Seo,JsonLd,SearchModal}`, `og/`, `scripts/check-*`, `tests/e2e` harness; `components/mdx/graficos/*` | A and B work against `iec/types.ts`; B and C share `ladder/types.ts`. Each has at least 90% unit coverage of its pure logic. |
| **3. Integration and golden samples** | 2 | `components/sim/*`, `simuladores/arranque-directo.yaml`, the golden lesson folder, one golden glossary term, ficha, `ejercicios.mdx` and calculator (`ley-de-ohm`), `docs/escritura/*`, `scripts/nueva-leccion.mjs` | The home simulator is driven by the engine. **Golden lesson "Arranque directo con retención"** uses every feature: KaTeX, esquema, simulator, all 6 question types, Seguridad, Revision with a CEN reference, EjemploResuelto with `verificar`, Calculadora, autolinks. **Owner checkpoint on voice and accuracy before fan-out.** Schemas and component APIs freeze here. |
| **4. Fan-out** (parallel) | about 45 lesson writers (one per lesson folder) · 6 module agents (`modulo.mdx`, `ejercicios.mdx`) · 3 glossary agents (term ranges A–F, G–O, P–Z) · 12–16 ficha agents · 3–4 simulator agents (YAML plus their own `power/<template>.ts`) · 7–8 calculator agents (`lib/calc/<slug>.ts`, its test, `components/calc/<slug>/`, `content/calculadoras/<slug>.yaml`) · 1 links agent · 1 graphics agent (fills `<Pendiente>` requests) | Exactly their own folders or files | Each agent works in its own worktree and branch, runs `npm run verificar`, renders its diagrams with `esquema:png` and checks them visually, then opens a PR. New glossary terms go into `terminos-propuestos.yaml` inside the lesson folder. |
| **5. Review and hardening** (parallel by module) | 6 technical reviewers (never the writer of that module) · 1 glossary harvester · 1 a11y/performance auditor · owner | Lesson folders, handed over after the writer's PR merges; glossary | Reviewers apply `docs/escritura/revision.md`: recompute every number, check IEC terminals and symbols, flag every CEN value and safety procedure, check distractor quality and Venezuelan terminology. They then set `estado: revisado` and fill `revision`. The owner works through `/interno/revisiones/` and table `verificado`. Optional: PDFs and offline support. |
| **6. Launch** | platform | `site.ts`, header chip | Remove "Sitio en construcción", add Search Console (owner), final deploy. |

**Merge protocol:**
- Use `git worktree add ../wt-<slug> -b <prefix>/<slug> origin/main`, or the EnterWorktree tool. Because the lockfile is frozen, `node_modules` can be symlinked from the main checkout (`vite.cacheDir` is per worktree), which saves disk on the external volume.
- Rebase on `main` before opening the PR.
- CI must pass, including the ownership guard. An integrator agent squash-merges in batches with `gh pr merge --squash`.
- Folder ownership does not overlap, so merges are conflict-free. Only `revisado` and `aprobado` content renders publicly, so `main` can deploy continuously.

---

## 10. Risks, mitigations and pinned versions

| Risk | Mitigation |
|---|---|
| Astro 7's Rust compiler rejects invalid nesting and unclosed tags | Writers only author MDX and YAML. Every `.astro` change runs `verificar` in CI. Component templates come from the golden set. |
| MDX syntax traps (`<` before a letter, `{` in prose) | Writer guide: use math or `&lt;`, and `\{`. The build fails with file and line. |
| Sätteri is the default and the unified path may become second-class | All plugins are isolated in `lib/markdown/`, with spike tests. Fallback documented: `satteri({features:{math}})` plus satteri-katex, with care that `$$` is not rendered as code. |
| @astrojs/mdx 8.1.6 has a hard peer dependency on `@astrojs/markdown-satteri ^0.4.0` | Install it explicitly at 0.4.10 so the lockfile is deterministic. |
| **KaTeX version skew:** rehype-katex 7.0.1 needs `katex ^0.16`, latest is 0.19.1, so a plain `npm i katex` would mismatch the CSS and the generated HTML | Pin `katex@0.16.47` at the top level (it dedupes). `qa:katex` asserts a single version. |
| **TypeScript 7.0.2 is outside @astrojs/check 0.9.12's peer range** | Pin `typescript@6.0.3`. |
| `compressHTML: 'jsx'` drops whitespace | Set `compressHTML: true` (lossless). |
| MDX global component map not resolving | Spike in Phase 0; fallback is one import line. |
| Pagefind's search elements are new (1.5+) | Pin pagefind 1.6.0. Fallback is our own UI over `pagefind.js`. Verify the Spanish UI strings. |
| Pages switch breaks the domain or HTTPS | Separate rehearsal, verification commands and a rollback command (section 8). |
| Mistakes in AI-written content | `verificar` (build fails), quiz recomputation tests, simulator scenario tests, IEC terminal validation, independent reviewers, `estado` gating, `<Revision>` and `<Seguridad>` in the owner queue, table `verificado` banners, and a site-wide notice that the course does not replace the CEN or a CIV-registered professional. |
| Parallel conflicts | Glob discovery, early id reservation, the ownership guard, a single-writer list and schemas frozen after Phase 3 (later changes need a platform-written migration script). |
| Diagrams on small screens | Scroll region, minimum 11px text, auto-layout warnings, visual check via `esquema:png`. |
| No `localStorage` | In-memory fallback; export and import. |
| OG image build time and CanvasKit fonts | `.ttf` fonts; per-page images only for main page types. |

**Exact pins** (`save-exact`; engines `node >=22.23.4`; CI and deploy on Node 24 ≥ 24.8 because html-validate requires it):
- Verified on the registry today:
  - astro **7.4.13**, @astrojs/mdx **8.1.6**, @astrojs/markdown-remark **7.3.10**, @astrojs/markdown-satteri **0.4.10**
  - remark-math **6.0.0**, rehype-katex **7.0.1**, katex **0.16.47**
  - astro-pagefind **2.0.1**, pagefind **1.6.0**
  - @astrojs/check **0.9.12**, typescript **6.0.3**, html-validate **11.21.1**, fast-check **4.10.3**
- From the research (not re-checked): @astrojs/sitemap 3.7.6, astro-og-canvas 0.13.3, vitest 5.1.1, @playwright/test 1.65.1, @axe-core/playwright 4.14.0
- Resolve and pin on scaffold day: unified, remark-parse, remark-rehype, rehype-stringify, unist-util-visit, hastscript, hast-util-to-html, yaml, @fontsource/barlow, @fontsource/barlow-condensed, @fontsource/jetbrains-mono
- Actions: checkout@v7, withastro/action@v6, deploy-pages@v5, lychee-action@v2, pinned by SHA

**Owner decisions needed:**
- Content license (suggested: CC BY-SA 4.0 for content, MIT for code)
- Whether the signup form is removed or gets a real backend
- Footer contact details and launch date
- "IEC 60617" or "DIN EN 60617" labelling (the plan uses IEC)
- Which CEN edition is authoritative for the tables, and the rule for motor-current tables at voltages between columns (agents must not invent interpolation)
- Timer terminal convention (EN 50005: 55-56 / 67-68)
- Whether to set up the draft preview subdomain

### Critical Files for Implementation
- /Volumes/SantaLucia/Antigravity_Backup/antigravity/scratch/genaropadron/julioserrano.site/index.html (source for tokens at 18–37, simulator CSS and SVG at 97–129 and 214–338, header, cards and footer)
- /Volumes/SantaLucia/Antigravity_Backup/antigravity/scratch/genaropadron/julioserrano.site/src/content.config.ts (new: every schema, generateId and loader pattern)
- /Volumes/SantaLucia/Antigravity_Backup/antigravity/scratch/genaropadron/julioserrano.site/astro.config.ts (new: unified processor, KaTeX, remark plugins, compressHTML, integrations)
- /Volumes/SantaLucia/Antigravity_Backup/antigravity/scratch/genaropadron/julioserrano.site/src/lib/ladder/engine.ts (new: netlist evaluation, timers, faults, probe; together with `src/lib/ladder/dsl/parser.ts`)
- /Volumes/SantaLucia/Antigravity_Backup/antigravity/scratch/genaropadron/julioserrano.site/src/layouts/LessonLayout.astro (new: course nav, TOC, quiz, progress, review banner, prev/next)