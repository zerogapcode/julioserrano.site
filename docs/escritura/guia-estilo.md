# Guía de estilo y exactitud

## Público y voz
- Técnicos, estudiantes de TSU/INCES y electricistas de Venezuela; nivel básico a intermedio.
- Español venezolano, **tú** (nunca vos/vosotros). Tono de instructor de taller: directo, concreto, sin relleno.
- Párrafos ≤ 70 palabras, una idea cada uno. Frases cortas. Lectura en móvil primero.
- Ejemplos situados en plantas, talleres, edificios y bombeo de Venezuela (sin marcas comerciales ni empresas reales inventadas).
- **No mencionar IA**, ni «este contenido fue generado». Firmar nada.

## Terminología (término preciso primero; coloquial entre paréntesis en la 1.ª aparición)
| Usa | En vez de | Nota |
|---|---|---|
| tensión | voltaje | «voltaje» solo como sinónimo coloquial entre paréntesis |
| corriente | amperaje | |
| interruptor automático (breaker) | «breaker» solo | |
| grupo electrógeno (planta eléctrica) | | «planta» es el término local habitual |
| conductor de puesta a tierra de equipos | «tierra física» | |
| contacto NA / NC | NO / NC | NA = normalmente abierto |
| tomacorriente | «contacto» (México) | |
| lámpara (bombillo) | | |
| caja (cajetín) | | |
| contactor, relé térmico, guardamotor | «magnetotérmico» | |
| L1, L2, L3 | | equivalentes: R-S-T, A-B-C |
| kVAR | | IEC escribe «kvar»; mencionarlo una vez |
Los regionalismos se marcan con `<Revision tipo="dato-local" severidad="baja">` la primera vez.

## Notación y unidades
- **Coma decimal**: 3,5 A; 0,85. En KaTeX: `3{,}5`. En YAML y `verificar`: punto (3.5).
- Miles: espacio fino o prefijo (13 800 V o 13,8 kV); 4 cifras sin espacio (1800 rpm). Nunca punto de miles.
- SI con espacio: «480 V», «75 °C», «3 %»; ángulos sin espacio: «30°».
- Conductores AWG/kcmil (como el CEN) con mm² entre paréntesis en la 1.ª mención. Motores en HP con kW al lado.
- Símbolos: V (tensión; IEC usa U), I, R, X_L, X_C, Z, P (W), Q (VAR), S (VA), FP, η, f, n_s, s. `P` = número de polos en
  $n_s = 120 f / P$ (si usas la forma IEC $60 f / p$ aclara que p = pares de polos).
- Fórmulas: variables en cursiva, unidades en redonda (`\text{A}`), producto «·», √3 explícito; tras cada fórmula, «donde:».
- Redondeo: 3–4 cifras significativas en pasos intermedios; corrientes a 0,1 A; porcentajes a 0,1 %;
  los calibres de conductor siempre al **inmediato superior**; protecciones al tamaño normalizado siguiente solo donde el CEN lo permite.
- Fechas dd-mm-aaaa.

## Citas y normas
- 1.ª mención: «Código Eléctrico Nacional (CEN, FONDONORMA 200:2009)»; después «CEN, Sección 240.4(D)». Nunca «Artículo» para el CEN.
- Leyes: «LOPCYMAT, art. …»; normas técnicas: «NT-04-2023». **NT-01-2008 está derogada**: nunca citarla como vigente.
- Distinguir texto obligatorio («debe») de Notas informativas: la caída de tensión 3 %/5 % es una **recomendación** (210.19(A) Nota 4; 215.2 Nota 2).
- NFPA 70E (2024), OSHA, IEEE, IEC: «referencia internacional usada en la industria venezolana», nunca «ley».
- Otras normas venezolanas válidas: NTF 398:2011 y NTF 391:2011 (símbolos), NTF 599:2013 (pararrayos), NVF 187:2003 (señalización),
  COVENIN 2237-89 (EPP), COVENIN 2249-93 (iluminancias), NVF 734:2004, NTF 159 (tensiones normalizadas).
  Si no estás seguro de un número de norma o artículo, márcalo con `<Revision tipo="normativa|legal" confianza="baja">`.
- Tensiones: 60 Hz; 120/240 V monofásico trifilar; 208Y/120 V; 480Y/277 V y 480 V industrial; distribución 13,8 kV y 34,5 kV.
- Colores (CEN): neutro **blanco o gris** (200.6); puesta a tierra de equipos **verde o verde con franjas amarillas** (250.119). El CEN **no** fija colores de fase.

## Seguridad (no negociable)
- Nunca presentar el trabajo en tensión como lo normal. Toda medición con tensión: «solo personal calificado, con EPP y procedimiento».
- Toda práctica con tensión de red: con instructor. Recomendar control a 24 V para iniciarse.
- Valores que dependen del fabricante: «según el fabricante» + `<Revision tipo="fabricante">`.
- Primeros auxilios: solo lo básico reconocido, con remisión a formación certificada (p. ej., Cruz Roja Venezolana). Emergencias: **911 (VEN 911)**.
- Ante la duda, marca con `<Revision>` y `confianza="baja"`; no adivines.

## Figuras y accesibilidad
- `alt` describe la **función** («Esquema de mando: -S2 en paralelo con -K1 13-14 mantiene la bobina…»), no el aspecto.
- Nada depende solo del color: rótulos y texto siempre.
- Tablas ≤ 4 columnas sin desplazamiento; si no, `<Tabla>`.

## Derechos
- Todos los derechos reservados (© Julio Serrano). No copiar texto ni figuras de terceros; extractos de normas breves y citados.
- Nunca enlazar PDFs pirateados de normas.
