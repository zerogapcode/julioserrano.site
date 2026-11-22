# Encargo: REVISAR Y CORREGIR UNA PRÁCTICA DE TALLER
Lee primero docs/escritura/encargos/revisar.md (pasadas técnica, normativa/seguridad y formato) y docs/escritura/encargos/practica.md (estructura de la práctica; no tiene quiz) y docs/plan/contenido.md §1.7. Escribe SOLO en la carpeta de tu práctica.
Reglas fijadas por el dueño y las revisiones:
- Seguridad crítica: pasos con tensión de red solo con instructor; mando a 24 V con -T1 para iniciarse; procedimientos de trabajo sin tensión, LOTO y verificación de ausencia de tensión con <Revision tipo="seguridad" severidad="alta">.
- Cinco reglas de oro, redacción unificada: 1) desconectar (seccionar), 2) impedir la reconexión (bloqueo y etiquetado), 3) verificar la ausencia de tensión (vivo–muerto–vivo), 4) poner a tierra y en cortocircuito, 5) proteger frente a elementos próximos en tensión y delimitar la zona. El procedimiento de montaje/mantenimiento de la práctica debe seguirlas en ese orden.
- NFPA 70E solo como «NFPA 70E-2024, Art. 120» SIN número de apartado (no «120.5/120.6»). Normas con apartados solo si los puedes verificar.
- Valores de tablas normativas solo con <ValorTabla>. Recalcula TODOS los números con node -e y que coincidan texto, verificar y tablas.
- Tensiones normalizadas: no cites «NTF 159» ni «COVENIN 159» sin <Revision tipo="normativa">.
- SOLO las marcas de seguridad/medico/legal con severidad alta pendientes retienen una página: no cambies severidades para evitar o provocar retención.
- Mira cada esquema DSL y SVG en PNG (scripts/esquema-png.ts, Playwright) cuando lo cambies.
- Actualiza `actualizado: 2026-11-21`; extensión objetivo 1000–1600 palabras (recorta sin perder contenido técnico).
Cierra con node scripts/validar.ts <carpeta> --estricto en 0 errores. Resumen final en español, breve: problemas por severidad y qué corregiste, dudas técnicas para el dueño.
