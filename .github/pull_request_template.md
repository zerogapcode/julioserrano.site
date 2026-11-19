## Qué cambia

<!-- Una o dos frases: qué lección, componente o herramienta toca este PR y por qué. -->

## Rutas que toca

<!-- Lista de carpetas o archivos. Solo las rutas asignadas a esta rama (contratos §1). -->

- 

## Comprobaciones

- [ ] `npm run validar -- <mis rutas>` sin errores (y revisé los avisos)
- [ ] `npm test` en verde
- [ ] `npm run verificar` en verde (check, test, build y qa:dist)
- [ ] Contenido nuevo con `estado: generado` (nunca `aprobado`: eso lo pone el dueño)
- [ ] Ningún `<Pendiente>` en contenido `generado`
- [ ] Todo ejemplo numérico con `verificar`; toda pregunta numérica con `verificar.expr`
- [ ] Valores de tablas normativas solo con `<ValorTabla>`; lo demás normativo marcado con `<Revision>`
- [ ] Seguridad, primeros auxilios y textos legales marcados con `<Revision … severidad="alta">`
- [ ] Figuras revisadas a la vista (`npm run captura -- <ruta> salida.png --movil`)
- [ ] Accesible: foco visible, objetivos táctiles ≥ 24 px, nada solo por color, `prefers-reduced-motion`
- [ ] Sin peticiones a terceros, sin menciones a cómo se produjo el contenido

## Marcas de revisión nuevas

<!-- Salida de: npm run informe:revisiones -- --pendientes (solo las de este PR), o «ninguna». -->

## Solicitudes a plataforma

<!-- Cambios necesarios en archivos de un solo escritor (package.json, astro.config.ts, schemas.ts, tokens.css…). «Ninguna» si no hay. -->

- Ninguna
