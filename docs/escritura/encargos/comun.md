# Contexto común (obligatorio)

Proyecto: cursos gratuitos de electricidad industrial para Venezuela (julioserrano.site), Astro 7, español de Venezuela.
Repositorio: /Volumes/SantaLucia/Antigravity_Backup/antigravity/scratch/genaropadron/julioserrano.site (rama sitio-final). Usa rutas absolutas.
LEE PRIMERO (obligatorio): docs/escritura/contratos.md (manda), docs/escritura/guia-estilo.md, docs/escritura/plantilla-leccion.mdx,
docs/escritura/esquemas-dsl.md (DSL de esquemas), docs/escritura/glosario-semilla.md (slugs del glosario), y como MODELO de calidad y formato la lección
src/content/cursos/05-control/04-arranque-directo-con-retencion/ (index.mdx + quiz.yaml).
El plan del temario (docs/plan/contenido.md y docs/plan/manifiesto.json) está en inglés: el contenido del sitio se escribe SIEMPRE en español de Venezuela.
Tablas normativas disponibles: src/data/tablas/*.json (usa <ValorTabla> para cualquier valor de tabla; nunca de memoria).
Notas del integrador de la plataforma (prevalecen sobre contratos.md si difieren):
1. Corte automático (rehype-sin-cortes): NO escribas espacios no separables a mano. «-K1», «13-14», «A1-A2», «M5-L02», «460 V», «75 °C», «3 %» ya no se parten. Escribe las designaciones con guion y sin espacio (-K1) y las unidades con espacio normal.
2. Simuladores: el frontmatter admite variantes: [{ id, titulo, circuito: | DSL }] (id ≠ «principal», sin repetir) y fallas[].cableado: | DSL (circuito realmente cableado para errores de diseño). Ambos se validan con línea y columna.
3. El <title> se recorta a 70 caracteres: los títulos de lección deben tener ~54 caracteres como máximo.
4. Quiz «encontrar-falla»: un esquema con errores de DSL rompe el build. renderEsquema(codigo, opts?) devuelve { svg, errores, … } y no lanza.
5. <ErroresComunes>: lista con viñetas (-). <Norma ref="…">: referencias cortas (≤ ~40 caracteres).
6. Títulos del frontmatter SIEMPRE con tildes.
7. Las tablas cen-240-4-d y cen-cap9-tabla-5 tienen valores repetidos en la primera columna: con <ValorTabla fila=…> usa la forma compuesta que te indique el validador.
8. Simulador personalizado (motor: personalizado): componente en src/components/sim/personalizados/<slug>/Simulador.astro, props { id: string; compacto?: boolean }; solo se muestra en /simuladores/<slug>/ (dentro de una lección <Simulador id> muestra un enlace a esa página). Calculadora: src/components/calc/<slug>/Calculadora.astro SIN props, se muestra en /calculadoras/<slug>/.
9. Fecha para «actualizado»: 2026-11-21.
10. Los simuladores (src/content/simuladores/*.mdx) y calculadoras (src/content/calculadoras/*.mdx) YA existen: usa sus ids y retos reales. Otras lecciones y prácticas se escriben en paralelo contigo: si una referencia a ellas da aviso, es aceptable.
11. En SVG NO uses var(--info): el validador lo rechaza.
REGLAS: escribe SOLO en tus rutas asignadas; no npm install; no astro build/dev; no git. Valida con: node scripts/validar.ts <carpeta>.
Ver esquemas: guarda el bloque DSL en un .esq del scratchpad y ejecuta node scripts/esquema-png.ts <archivo.esq> <salida.png>, luego mira el PNG.
Nunca mencionar IA ni herramientas de generación. Español de Venezuela con «tú». Coma decimal en el texto (3,5 A), punto en YAML y en verificar.
