# Encargo: REDACTAR UNA LECCIÓN COMPLETA
Lee primero docs/escritura/encargos/comun.md y todo lo que allí se indica.

Especificación: la entrada con tu `codigo` en docs/plan/manifiesto.json (lecciones[].titulo y lecciones[].spec) y su bloque en docs/plan/contenido.md §1; lee también §2 (anatomía) y §8 (exactitud y marcas). Mira las 2–3 lecciones anteriores del mismo módulo (léelas si ya están escritas; si no, su especificación) para continuidad y repaso espaciado.
Tu carpeta: index.mdx ya existe (esqueleto en borrador, o borrador a medias de un intento interrumpido: reescríbelo completo, aprovechando lo útil). Crea quiz.yaml, terminos-propuestos.yaml (con envoltorio `terminos:` como las demás lecciones) e img/ si hace falta.

Requisitos:
- Estructura y orden EXACTOS de docs/escritura/plantilla-leccion.mdx; frontmatter completo según leccionSchema (estado: generado, actualizado: 2026-11-21, objetivos medibles, terminosClave con slugs de glosario-semilla.md y definiciones de una línea, prerrequisitos, repasoDe, herramientas, practicas, fichas, normas, seguridadCritica true en el módulo de seguridad; en otros, según el contenido). Título ≤ ~54 caracteres.
- 1400–1900 palabras de prosa (más ejemplos). 3–4 bloques de concepto (##), cada uno con una figura (DSL de esquema, gráfico paramétrico o SVG propio) y un <Comprueba>.
- Ejemplo resuelto con verificar en TODOS sus números; ejemplo guiado; En Venezuela (si aplica); Seguridad (obligatoria en módulos 2–6); Errores comunes; Practica con <Herramienta> si existe herramienta; <Autoevaluacion />; Resumen; FichaDescarga si la lección tiene ficha; Normas y fuentes.
- Exactitud técnica impecable. Marcas <Revision> según contratos §5.
- quiz.yaml: 6–8 preguntas, composición del contrato §4 (numéricas con verificar, ≥2 de repaso con repasoDe de lecciones anteriores salvo M1-L01, retro por opción, explicación).
- Estilo: español de Venezuela con «tú», tildes, párrafos ≤70 palabras, sin anglicismos innecesarios, alt funcional, nada solo por color.

## Autoverificación antes de las figuras (dos pasadas distintas; corrige lo que encuentres)
1. TÉCNICA Y CÁLCULO: recalcula TODOS los números (ejemplos, guiados, quiz, texto) con node -e; física y electrotecnia (fórmulas, unidades, desfases, Y/Δ, √3, rendimientos); bornes IEC y designaciones (-K1 13-14 retención, 43-44 señalización, 95-96/97-98, A1-A2, 11-12/11-14…); lógica de los esquemas DSL (míralos en PNG); que las respuestas correctas del quiz lo sean y los distractores sean plausibles pero inequívocamente incorrectos, con retro que explique el error.
2. NORMATIVA Y SEGURIDAD: citas del CEN (FONDONORMA 200:2009) con «Sección» y numeración plausible (base NEC 2005/2008); las Notas informativas no se presentan como obligatorias; NT-04-2023 vigente (NT-01-2008 derogada); LOPCYMAT/INPSASEL correctos; NFPA 70E (2024)/OSHA/IEEE/IEC solo como referencia internacional; valores de tablas solo vía <ValorTabla>; TODA afirmación normativa/tabla/seguridad/médica/legal/local/fabricante con su <Revision> de tipo y severidad adecuados (alta en seguridad/medico/legal retiene la página: solo para procedimientos o datos críticos); el trabajo en tensión nunca es la norma; advertencias donde hay peligro; primeros auxilios limitados con remisión a formación certificada y 911.

## Figuras (obligatorio antes de terminar)
Para CADA <Pendiente … /> que quede: dibuja la figura como SVG propio en <carpeta>/img/<id>.svg siguiendo contratos §7 (viewBox 440–480 de ancho; solo currentColor y var(--fg|--fg-2|--muted|--accent|--off|--fault|--ok|--line-2); trazo 2; textos ≥12 unidades en JetBrains Mono o Barlow; role="img" y <title>; sin script/foreignObject/imágenes; rótulos en español con coma decimal; simbología IEC 60617 coherente con src/lib/iec). Reemplaza el <Pendiente> por <Figura src="./img/<id>.svg" alt="…" pie="…" /> (props exactas en contratos §3). Si encaja mejor como esquema DSL o gráfico paramétrico (<Onda>, <Fasores>, <TrianguloPotencias>, <CajaBornes>, <CurvaDisparo>), úsalo.
Revisa cada SVG visualmente: HTML temporal (en un directorio temporal propio) con <link> a src/styles/tokens.css y fondo #12161B, captura PNG con Playwright (@playwright/test chromium) a 480 y 360 px y MÍRALO; corrige solapamientos y textos cortados. Ningún <Pendiente> puede quedar.

## Cierre
Ejecuta node scripts/validar.ts <carpeta> --estricto hasta 0 errores (los avisos por referencias a contenidos que otros escriben en paralelo pueden quedar). Devuelve en español un resumen breve: palabras, figuras, marcas <Revision> por tipo/severidad, si la página queda retenida, avisos restantes y dudas técnicas para el dueño.
