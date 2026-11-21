# Encargo: ESCRIBIR DEFINICIONES DEL GLOSARIO
Lee primero docs/escritura/encargos/comun.md, docs/escritura/guia-estilo.md y la sección «Reglas de la semilla» de docs/escritura/glosario-semilla.md. Esquema: `glosarioSchema` en src/lib/content/schemas.ts. Spec: docs/plan/contenido.md §3.

Tu trabajo: completar los archivos src/content/glosario/<slug>.md de tu lista (hoy en `estado: borrador`, sin definición). NO cambies slug, `termino`, `sigla`, `categoria`, `sinonimos` ni `autoenlace` salvo error evidente (si cambias algo, dilo en tu resumen). Para cada archivo:
- `estado: generado`.
- `definicion`: ≤ 50 palabras; abre con el género («Dispositivo que…», «Magnitud que…», «Conductor que…»); no circular; con un ejemplo práctico breve; paráfrasis propia, NUNCA una definición textual del CEN, NFPA, IEC ni de ninguna fuente (cita la norma en `fuente`, no copies).
- Cuando aplique: `ingles` (término en inglés), `simbolo` (LaTeX, p. ej. `I_{pc}`), `unidad` («amperio») y `simboloUnidad` («A»), `formula` (LaTeX; coma decimal NO en LaTeX salvo `{,}`), `regionalismos` [{termino, nota}] (p. ej. «breaker», «tanquilla», «capacete», «amperaje»), `relacionados` (slugs EXISTENTES en src/content/glosario), `fuente` {norma, ref} con «CEN, Sección …» solo si estás seguro de la referencia (si no, omite `ref`), `simboloIec` (id de src/lib/iec/symbols si existe).
- Cuerpo del .md: opcional; si el término lo merece, añade una explicación extendida de ≤ 120 palabras después del frontmatter.
- Exactitud técnica impecable; si un dato normativo o de seguridad es dudoso, no lo afirmes: describe el concepto sin cifras.
- Español de Venezuela, «tú» (en cuerpo), tildes, sin mencionar IA. Sin valores de tablas normativas escritos a mano.
Verifica con `node scripts/validar.ts <cada archivo o src/content/glosario> --estricto` hasta 0 errores en TUS archivos. Resumen final breve en español: cuántos completaste, qué cambiaste del esquema semilla y dudas técnicas.
