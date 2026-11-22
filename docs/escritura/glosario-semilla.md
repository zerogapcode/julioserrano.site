# Glosario: semilla de términos (slugs canónicos)

> Lista generada con la semilla del glosario (`src/content/glosario/<slug>.md`, todos en `estado: borrador`,
> sin definición). **Usa EXACTAMENTE estos slugs** en `terminosClave` de las lecciones y en `<Termino slug="…">`.
> Si necesitas un concepto que no está, NO inventes el slug: proponlo en `terminos-propuestos.yaml` de tu lección.

Total de la semilla: **504 términos** (más las entradas añadidas al final de este documento, 680 en total). Fundamentos 77 · Medición 56 · Instalaciones 77 · Máquinas 80 · Control 94 · Seguridad 74 · Normativa 21 · Siglas 25.

**Slugs renombrados** (ninguna lección los usaba): `realimentacion` → `energizacion-inversa`. No uses el slug viejo.

## Reglas de la semilla

- **slug** = término en ASCII minúsculas con guiones (sin tildes; ñ→n). No cambia aunque se reescriba la definición.
- **termino** en minúscula, salvo nombres propios y siglas. Un concepto = un archivo.
- **`sinonimos`: solo sinónimos reales, plurales y variantes** de escritura o de uso («breaker», «tester», «corriente directa»). Nunca conceptos vecinos, partes, tipos, casos concretos, unidades, instrumentos ni documentos: esos tienen entrada propia (enlazada en `relacionados`) o se explican en la definición. Los sinónimos **se publican**: salen como «Sinónimos» en la página del término y como `alternateName` en sus datos estructurados.
- **La sigla va solo en `sigla`**, nunca repetida en `sinonimos`.
- **Autoenlace** (`remark-glosario`): enlaza la 1.ª aparición en el documento del término, de cualquiera de sus sinónimos y de su sigla; gana la coincidencia más larga y nunca entra en encabezados, enlaces, código, fórmulas ni componentes. El término y los sinónimos se comparan **sin distinguir mayúsculas**. La sigla escrita toda en MAYÚSCULAS enlaza **solo si aparece exactamente igual**: «ART» enlaza y «art. 53» no; «PI» enlaza y «pi» no; «NA» enlaza y «Na» no. Una sigla con minúsculas (`DoD`, `LoZ`) se compara sin distinguir mayúsculas.
- Por eso no hay formas repetidas entre entradas: cada término, sinónimo y sigla pertenece a una sola entrada.
- `autoenlace: false` en palabras ambiguas; desactiva también sus sinónimos y su sigla. Para enlazarlas usa `<Termino slug="…">texto</Termino>`. Úsalo también cuando una forma ambigua de otro término deba enlazar en tu texto (por ejemplo, «torque» como par motor).
- `relacionados`: entradas vecinas que la página del término muestra como enlaces (el par que antes estaba mal puesto como sinónimo).
- Lección = lección principal del término (orienta a los redactores; no limita su uso).
- Los archivos `src/content/glosario/*.md` son la fuente de verdad. Si se añaden o renombran términos, actualiza esta tabla; un slug publicado no se renombra.

### Términos sin autoenlace

`carga`, `carga-electrica`, `ciclo`, `conductor`, `excitacion`, `fase`, `frecuencia`, `logica-o`, `logica-y`, `malla`, `periodo`, `potencia`, `tierra`, `transitorio`, `via`

## Fundamentos (77)

| slug | término | sigla | lección |
|---|---|---|---|
| `aislante` | aislante | — | M1-L01 |
| `angulo-de-fase` | ángulo de fase | — | M1-L06 |
| `banco-de-capacitores` | banco de capacitores | — | M1-L08 |
| `bobina` | bobina | — | M1-L07 |
| `campo-magnetico` | campo magnético | — | M1-L05 |
| `capacitancia` | capacitancia | — | M1-L07 |
| `capacitor` | capacitor | — | M1-L07 |
| `carga` | carga *(sin autoenlace)* | — | M1-L03 |
| `carga-capacitiva` | carga capacitiva | — | M1-L07 |
| `carga-electrica` | carga eléctrica *(sin autoenlace)* | — | M1-L01 |
| `carga-inductiva` | carga inductiva | — | M1-L07 |
| `ciclo` | ciclo *(sin autoenlace)* | — | M1-L06 |
| `circuito-abierto` | circuito abierto | — | M1-L04 |
| `circuito-paralelo` | circuito paralelo | — | M1-L03 |
| `circuito-serie` | circuito serie | — | M1-L03 |
| `conductor` | conductor *(sin autoenlace)* | — | M1-L01 |
| `conexion-estrella` | conexión estrella | — | M1-L09 |
| `conexion-triangulo` | conexión triángulo | — | M1-L09 |
| `correccion-del-factor-de-potencia` | corrección del factor de potencia | — | M1-L08 |
| `corriente-alterna` | corriente alterna | CA | M1-L01 |
| `corriente-continua` | corriente continua | CC | M1-L01 |
| `corriente-de-fase` | corriente de fase | — | M1-L09 |
| `corriente-de-linea` | corriente de línea | — | M1-L09 |
| `corriente-electrica` | corriente eléctrica | — | M1-L01 |
| `corrientes-parasitas` | corrientes parásitas | — | M1-L05 |
| `cortocircuito` | cortocircuito | — | M1-L04 |
| `divisor-de-corriente` | divisor de corriente | — | M1-L03 |
| `divisor-de-tension` | divisor de tensión | — | M1-L03 |
| `efecto-joule` | efecto Joule | — | M1-L02 |
| `eficiencia` | eficiencia | — | M1-L02 |
| `electroiman` | electroimán | — | M1-L05 |
| `factor-de-potencia` | factor de potencia | FP | M1-L08 |
| `factor-de-potencia-de-desplazamiento` | factor de potencia de desplazamiento | — | M1-L08 |
| `fase` | fase *(sin autoenlace)* | — | M1-L09 |
| `flujo-magnetico` | flujo magnético | — | M1-L05 |
| `frecuencia` | frecuencia *(sin autoenlace)* | — | M1-L06 |
| `impedancia` | impedancia | — | M1-L07 |
| `induccion-electromagnetica` | inducción electromagnética | — | M1-L05 |
| `inductancia` | inductancia | — | M1-L07 |
| `kilovatio-hora` | kilovatio-hora | — | M1-L02 |
| `ley-de-faraday` | ley de Faraday | — | M1-L05 |
| `ley-de-lenz` | ley de Lenz | — | M1-L05 |
| `ley-de-ohm` | ley de Ohm | — | M1-L02 |
| `logica-o` | lógica O *(sin autoenlace)* | — | M1-L03 |
| `logica-y` | lógica Y *(sin autoenlace)* | — | M1-L03 |
| `malla` | malla *(sin autoenlace)* | — | M1-L04 |
| `nodo` | nodo | — | M1-L04 |
| `nucleo-laminado` | núcleo laminado | — | M1-L05 |
| `onda-senoidal` | onda senoidal | — | M1-L06 |
| `periodo` | período *(sin autoenlace)* | — | M1-L06 |
| `potencia` | potencia *(sin autoenlace)* | — | M1-L02 |
| `potencia-activa` | potencia activa | — | M1-L08 |
| `potencia-aparente` | potencia aparente | — | M1-L08 |
| `potencia-reactiva` | potencia reactiva | — | M1-L08 |
| `primera-ley-de-kirchhoff` | primera ley de Kirchhoff | — | M1-L04 |
| `reactancia-capacitiva` | reactancia capacitiva | — | M1-L07 |
| `reactancia-inductiva` | reactancia inductiva | — | M1-L07 |
| `regla-de-la-mano-derecha` | regla de la mano derecha | — | M1-L05 |
| `resistencia-electrica` | resistencia eléctrica | — | M1-L01 |
| `resistencia-equivalente` | resistencia equivalente | — | M1-L03 |
| `resistividad` | resistividad | — | M1-L01 |
| `secuencia-de-fases` | secuencia de fases | — | M1-L09 |
| `segunda-ley-de-kirchhoff` | segunda ley de Kirchhoff | — | M1-L04 |
| `semiconductor` | semiconductor | — | M1-L01 |
| `sentido-convencional-de-la-corriente` | sentido convencional de la corriente | — | M1-L01 |
| `sistema-monofasico-trifilar` | sistema monofásico trifilar | — | M1-L09 |
| `sistema-trifasico` | sistema trifásico | — | M1-L09 |
| `tension` | tensión | — | M1-L01 |
| `tension-de-fase` | tensión de fase | — | M1-L09 |
| `tension-de-linea` | tensión de línea | — | M1-L09 |
| `tension-fase-neutro` | tensión fase-neutro | — | M1-L09 |
| `tension-normalizada` | tensión normalizada | — | M1-L09 |
| `triangulo-de-impedancias` | triángulo de impedancias | — | M1-L07 |
| `triangulo-de-potencias` | triángulo de potencias | — | M1-L08 |
| `valor-eficaz` | valor eficaz | — | M1-L06 |
| `valor-pico` | valor pico | — | M1-L06 |
| `valor-pico-a-pico` | valor pico a pico | — | M1-L06 |

## Medición (56)

| slug | término | sigla | lección |
|---|---|---|---|
| `amperimetro` | amperímetro | — | M2-L02 |
| `analizador-de-redes` | analizador de redes | — | M2-L04 |
| `armonico` | armónico | — | M2-L08 |
| `armonicos-triples` | armónicos triples | — | M2-L08 |
| `calidad-de-energia` | calidad de energía | — | M2-L08 |
| `camara-termografica` | cámara termográfica | — | M2-L07 |
| `carga-no-lineal` | carga no lineal | — | M2-L08 |
| `categoria-de-medicion` | categoría de medición | CAT | M2-L01 |
| `corriente-de-fuga` | corriente de fuga | — | M2-L03 |
| `criterio-de-severidad` | criterio de severidad | — | M2-L07 |
| `delta-t` | delta T | — | M2-L07 |
| `demanda-electrica` | demanda eléctrica | — | M2-L04 |
| `desbalance-de-tension` | desbalance de tensión | — | M2-L03 |
| `desclasificacion` | desclasificación | — | M2-L03 |
| `detector-de-tension-sin-contacto` | detector de tensión sin contacto | — | M2-L01 |
| `distorsion-armonica-total` | distorsión armónica total | THD | M2-L08 |
| `efecto-hall` | efecto Hall | — | M2-L03 |
| `emisividad` | emisividad | — | M2-L07 |
| `filtro-de-armonicos` | filtro de armónicos | — | M2-L08 |
| `fusible-hrc` | fusible HRC | — | M2-L01 |
| `hueco-de-tension` | hueco de tensión | — | M2-L08 |
| `indice-de-polarizacion` | índice de polarización | PI | M2-L05 |
| `interrupcion-del-suministro` | interrupción del suministro | — | M2-L08 |
| `luxometro` | luxómetro | — | M6-L08 |
| `mantenimiento-predictivo` | mantenimiento predictivo | — | M2-L07 |
| `medidor-de-energia` | medidor de energía | — | M2-L04 |
| `megohmetro` | megóhmetro | — | M2-L05 |
| `metodo-de-caida-de-potencial` | método de caída de potencial | — | M2-L06 |
| `metodo-de-los-dos-vatimetros` | método de los dos vatímetros | — | M2-L04 |
| `metodo-de-wenner` | método de Wenner | — | M2-L06 |
| `modo-de-baja-impedancia` | modo de baja impedancia | LoZ | M2-L02 |
| `multimetro` | multímetro | — | M2-L02 |
| `ohmetro` | óhmetro | — | M2-L02 |
| `pinza-amperimetrica` | pinza amperimétrica | — | M2-L03 |
| `pinza-de-fuga` | pinza de fuga | — | M2-L03 |
| `probador-de-tension` | probador de tensión | — | M2-L01 |
| `prueba-de-continuidad` | prueba de continuidad | — | M2-L02 |
| `prueba-de-diodos` | prueba de diodos | — | M2-L02 |
| `prueba-vivo-muerto-vivo` | prueba vivo-muerto-vivo | — | M2-L01 |
| `regla-del-62` | regla del 62 % | — | M2-L06 |
| `relacion-de-absorcion-dielectrica` | relación de absorción dieléctrica | DAR | M2-L05 |
| `resistencia-de-aislamiento` | resistencia de aislamiento | — | M2-L05 |
| `resistencia-de-puesta-a-tierra` | resistencia de puesta a tierra | — | M2-L06 |
| `secuencimetro` | secuencímetro | — | M2-L03 |
| `sobretension` | sobretensión | — | M2-L08 |
| `telurometro` | telurómetro | — | M2-L06 |
| `telurometro-de-pinza` | telurómetro de pinza | — | M2-L06 |
| `temperatura-reflejada` | temperatura reflejada | — | M2-L07 |
| `tension-fantasma` | tensión fantasma | — | M2-L02 |
| `termografia-infrarroja` | termografía infrarroja | — | M2-L07 |
| `transformador-de-corriente` | transformador de corriente | TC | M2-L03 |
| `transitorio` | transitorio *(sin autoenlace)* | — | M2-L01 |
| `vatimetro` | vatímetro | — | M2-L04 |
| `ventana-infrarroja` | ventana infrarroja | — | M2-L07 |
| `verdadero-valor-eficaz` | verdadero valor eficaz | TRMS | M2-L02 |
| `voltimetro` | voltímetro | — | M2-L02 |

## Instalaciones (77)

| slug | término | sigla | lección |
|---|---|---|---|
| `acometida` | acometida | — | M3-L03 |
| `alimentador` | alimentador | — | M3-L02 |
| `ampacidad` | ampacidad | — | M3-L04 |
| `balance-de-cargas` | balance de cargas | — | M3-L02 |
| `bandeja-portacables` | bandeja portacables | — | M3-L06 |
| `barra-de-neutro` | barra de neutro | — | M3-L03 |
| `barra-de-puesta-a-tierra` | barra de puesta a tierra | — | M3-L03 |
| `caida-de-tension` | caída de tensión | — | M3-L05 |
| `caja-de-paso` | caja de paso | — | M3-L06 |
| `calibre` | calibre | — | M3-L04 |
| `canalizacion` | canalización | — | M3-L06 |
| `capacidad-de-interrupcion` | capacidad de interrupción | — | M3-L07 |
| `circuito-ramal` | circuito ramal | — | M3-L02 |
| `clase-de-fusible` | clase de fusible | — | M3-L07 |
| `conductor-de-puesta-a-tierra-de-equipos` | conductor de puesta a tierra de equipos | — | M3-L09 |
| `conductor-del-electrodo-de-puesta-a-tierra` | conductor del electrodo de puesta a tierra | — | M3-L09 |
| `conductor-neutro` | conductor neutro | — | M3-L09 |
| `conductor-portador-de-corriente` | conductor portador de corriente | — | M3-L04 |
| `conductor-puesto-a-tierra` | conductor puesto a tierra | — | M3-L09 |
| `corriente-de-falla` | corriente de falla | — | M3-L09 |
| `corriente-residual` | corriente residual | — | M3-L08 |
| `cuadro-de-cargas` | cuadro de cargas | — | M3-L02 |
| `curva-b` | curva B | — | M3-L07 |
| `curva-c` | curva C | — | M3-L07 |
| `curva-d` | curva D | — | M3-L07 |
| `curva-tiempo-corriente` | curva tiempo-corriente | — | M3-L07 |
| `diametro-comercial` | diámetro comercial | — | M3-L06 |
| `directorio-de-circuitos` | directorio de circuitos | — | M3-L03 |
| `disparo-magnetico` | disparo magnético | — | M3-L07 |
| `disparo-termico` | disparo térmico | — | M3-L07 |
| `dispositivo-de-proteccion-contra-sobretensiones` | dispositivo de protección contra sobretensiones | DPS | M3-L08 |
| `electrodo-de-puesta-a-tierra` | electrodo de puesta a tierra | — | M3-L09 |
| `electrodo-suplementario` | electrodo suplementario | — | M2-L06 |
| `espacio-de-trabajo` | espacio de trabajo | — | M3-L03 |
| `esquema-multifilar` | esquema multifilar | — | M3-L02 |
| `esquema-unifilar` | esquema unifilar | — | M3-L02 |
| `factor-de-ajuste-por-agrupamiento` | factor de ajuste por agrupamiento | — | M3-L04 |
| `factor-de-correccion-por-temperatura-ambiente` | factor de corrección por temperatura ambiente | — | M3-L04 |
| `falla-a-tierra` | falla a tierra | — | M3-L08 |
| `fusible` | fusible | — | M3-L07 |
| `fusible-am` | fusible aM | — | M3-L07 |
| `fusible-clase-j` | fusible clase J | — | M3-L07 |
| `fusible-clase-rk5` | fusible clase RK5 | — | M3-L07 |
| `fusible-gg` | fusible gG | — | M3-L07 |
| `grado-de-proteccion-ip` | grado de protección IP | — | M3-L03 |
| `interruptor-automatico` | interruptor automático | — | M3-L07 |
| `interruptor-de-circuito-por-falla-a-tierra` | interruptor de circuito por falla a tierra | GFCI | M3-L08 |
| `interruptor-de-circuito-por-falla-de-arco` | interruptor de circuito por falla de arco | AFCI | M3-L08 |
| `interruptor-diferencial` | interruptor diferencial | RCD | M3-L08 |
| `interruptor-principal` | interruptor principal | — | M3-L03 |
| `longitud-en-un-solo-sentido` | longitud en un solo sentido | — | M3-L05 |
| `medio-de-desconexion` | medio de desconexión | — | M3-L03 |
| `par-de-apriete` | par de apriete | — | M3-L03 |
| `porcentaje-de-llenado` | porcentaje de llenado | — | M3-L06 |
| `protector-de-voltaje` | protector de voltaje | — | M3-L08 |
| `puente-de-union-principal` | puente de unión principal | — | M3-L09 |
| `puesta-a-tierra` | puesta a tierra | — | M3-L09 |
| `retardo-de-reconexion` | retardo de reconexión | — | M3-L08 |
| `selectividad` | selectividad | — | M3-L07 |
| `sistema-de-proteccion-contra-rayos` | sistema de protección contra rayos | — | M3-L08 |
| `sistema-derivado-separadamente` | sistema derivado separadamente | — | M3-L09 |
| `sobrecarga` | sobrecarga | — | M3-L07 |
| `sobrecorriente` | sobrecorriente | — | M3-L07 |
| `subtablero` | subtablero | — | M3-L03 |
| `tablero` | tablero | — | M3-L03 |
| `tamano-normalizado` | tamaño normalizado | — | M3-L07 |
| `temperatura-nominal-de-los-terminales` | temperatura nominal de los terminales | — | M3-L04 |
| `temperatura-nominal-del-aislamiento` | temperatura nominal del aislamiento | — | M3-L04 |
| `tension-de-contacto` | tensión de contacto | — | M3-L09 |
| `tierra` | tierra *(sin autoenlace)* | — | M3-L09 |
| `tomacorriente` | tomacorriente | — | P05 |
| `transformador-de-distribucion` | transformador de distribución | — | M3-L03 |
| `trayectoria-de-la-corriente-de-falla` | trayectoria de la corriente de falla | — | M3-L09 |
| `tuberia-de-pvc` | tubería de PVC | — | M3-L06 |
| `tuberia-flexible` | tubería flexible | — | M3-L06 |
| `union-equipotencial` | unión equipotencial | — | M3-L09 |
| `varilla-de-puesta-a-tierra` | varilla de puesta a tierra | — | M3-L09 |

## Máquinas (80)

| slug | término | sigla | lección |
|---|---|---|---|
| `autotransformador` | autotransformador | — | M4-L02 |
| `banco-de-transformadores` | banco de transformadores | — | M4-L02 |
| `caballo-de-fuerza` | caballo de fuerza | HP | M4-L04 |
| `caballo-de-vapor` | caballo de vapor | CV | M4-L04 |
| `caida-transitoria-de-tension` | caída transitoria de tensión | — | M4-L08 |
| `caja-de-bornes` | caja de bornes | — | M4-L04 |
| `campo-magnetico-giratorio` | campo magnético giratorio | — | M4-L03 |
| `capacitor-de-arranque` | capacitor de arranque | — | M4-L07 |
| `capacitor-de-marcha` | capacitor de marcha | — | M4-L07 |
| `circuito-ramal-de-motor` | circuito ramal de motor | — | M4-L05 |
| `clase-de-aislamiento` | clase de aislamiento | — | M4-L04 |
| `clase-de-eficiencia-ie` | clase de eficiencia IE | — | M4-L06 |
| `conexion-delta-estrella` | conexión delta-estrella | — | M4-L02 |
| `corriente-de-arranque` | corriente de arranque | — | M4-L03 |
| `corriente-de-cortocircuito` | corriente de cortocircuito | — | M4-L01 |
| `corriente-de-irrupcion` | corriente de irrupción | — | M2-L03 |
| `corriente-de-placa` | corriente de placa | FLA | M4-L04 |
| `corriente-de-plena-carga` | corriente de plena carga | FLC | M4-L05 |
| `corriente-de-rotor-bloqueado` | corriente de rotor bloqueado | LRA | M4-L03 |
| `curva-par-velocidad` | curva par-velocidad | — | M4-L03 |
| `delta-abierto` | delta abierto | — | M4-L02 |
| `deslizamiento` | deslizamiento | — | M4-L03 |
| `devanado-auxiliar` | devanado auxiliar | — | M4-L07 |
| `devanado-primario` | devanado primario | — | M4-L01 |
| `devanado-principal` | devanado principal | — | M4-L07 |
| `devanado-secundario` | devanado secundario | — | M4-L01 |
| `energizacion-inversa` | energización inversa | — | M4-L09 |
| `estator` | estator | — | M4-L03 |
| `excitacion` | excitación *(sin autoenlace)* | — | M4-L08 |
| `factor-de-servicio` | factor de servicio | FS | M4-L04 |
| `generador-sincrono` | generador síncrono | — | M4-L08 |
| `grupo-electrogeno` | grupo electrógeno | — | M4-L08 |
| `impedancia-porcentual` | impedancia porcentual | — | M4-L01 |
| `interruptor-centrifugo` | interruptor centrífugo | — | M4-L07 |
| `interruptor-de-transferencia` | interruptor de transferencia | — | M4-L09 |
| `interruptor-de-transferencia-automatica` | interruptor de transferencia automática | ATS | M4-L09 |
| `inversor` | inversor | — | M4-L09 |
| `inversor-aislado` | inversor aislado | — | M4-L09 |
| `inversor-de-conexion-a-red` | inversor de conexión a red | — | M4-L09 |
| `inversor-hibrido` | inversor híbrido | — | M4-L09 |
| `letra-de-codigo` | letra de código | — | M4-L04 |
| `letra-de-diseno` | letra de diseño | — | M4-L03 |
| `marcacion-de-terminales-del-motor` | marcación de terminales del motor | — | M4-L04 |
| `modulo-fotovoltaico` | módulo fotovoltaico | — | M4-L09 |
| `motor-de-12-puntas` | motor de 12 puntas | — | M4-L04 |
| `motor-de-6-puntas` | motor de 6 puntas | — | M4-L04 |
| `motor-de-9-puntas` | motor de 9 puntas | — | M4-L04 |
| `motor-de-capacitor-permanente` | motor de capacitor permanente | PSC | M4-L07 |
| `motor-de-fase-partida` | motor de fase partida | — | M4-L07 |
| `motor-de-induccion` | motor de inducción | — | M4-L03 |
| `motor-monofasico` | motor monofásico | — | M4-L07 |
| `nema-premium` | NEMA Premium | — | M4-L06 |
| `numero-de-polos` | número de polos | — | M4-L03 |
| `par-de-arranque` | par de arranque | — | M4-L03 |
| `par-de-polos` | par de polos | — | M4-L03 |
| `par-motor` | par motor | — | M4-L03 |
| `perdidas-en-el-cobre` | pérdidas en el cobre | — | M4-L01 |
| `perdidas-en-el-hierro` | pérdidas en el hierro | — | M4-L01 |
| `placa-de-datos` | placa de datos | — | M4-L04 |
| `polaridad-aditiva` | polaridad aditiva | — | M4-L01 |
| `polaridad-del-transformador` | polaridad del transformador | — | M4-L01 |
| `polaridad-sustractiva` | polaridad sustractiva | — | M4-L01 |
| `potencia-de-reserva` | potencia de reserva | — | M4-L08 |
| `potencia-principal` | potencia principal | PRP | M4-L08 |
| `profundidad-de-descarga` | profundidad de descarga | DoD | M4-L09 |
| `proteccion-contra-cortocircuito-y-falla-a-tierra` | protección contra cortocircuito y falla a tierra | — | M4-L05 |
| `proteccion-contra-sobrecarga-del-motor` | protección contra sobrecarga del motor | — | M4-L05 |
| `protector-termico` | protector térmico | — | M4-L07 |
| `rebobinado` | rebobinado | — | M4-L06 |
| `regimen-de-servicio` | régimen de servicio | — | M4-L04 |
| `regulador-automatico-de-tension` | regulador automático de tensión | AVR | M4-L08 |
| `relacion-de-transformacion` | relación de transformación | — | M4-L01 |
| `rotor-bobinado` | rotor bobinado | — | M4-L03 |
| `rotor-jaula-de-ardilla` | rotor jaula de ardilla | — | M4-L03 |
| `servicio-s1` | servicio S1 | — | M4-L04 |
| `sistema-de-alimentacion-ininterrumpida` | sistema de alimentación ininterrumpida | UPS | M4-L09 |
| `sistema-fotovoltaico` | sistema fotovoltaico | — | M4-L09 |
| `transformador` | transformador | — | M4-L01 |
| `transformador-de-control` | transformador de control | — | M4-L02 |
| `velocidad-sincronica` | velocidad sincrónica | — | M4-L03 |

## Control (94)

| slug | término | sigla | lección |
|---|---|---|---|
| `ac-1` | AC-1 | — | M5-L02 |
| `ac-3` | AC-3 | — | M5-L02 |
| `ac-4` | AC-4 | — | M5-L02 |
| `arrancador` | arrancador | — | M5-L04 |
| `arrancador-inversor` | arrancador inversor | — | M5-L05 |
| `arrancador-suave` | arrancador suave | — | M5-L08 |
| `arranque-directo` | arranque directo | — | M5-L04 |
| `arranque-estrella-triangulo` | arranque estrella-triángulo | — | M5-L06 |
| `bimetal` | bimetal | — | M5-L03 |
| `bloque-de-contactos-auxiliares` | bloque de contactos auxiliares | — | M5-L02 |
| `borne` | borne | — | M5-L01 |
| `bus-de-cc` | bus de CC | — | M5-L08 |
| `categoria-de-empleo` | categoría de empleo | — | M5-L02 |
| `ciclo-de-barrido` | ciclo de barrido | — | M5-L09 |
| `cifra-de-funcion` | cifra de función | — | M5-L01 |
| `circuito-de-mando` | circuito de mando | — | M5-L01 |
| `circuito-de-potencia` | circuito de potencia | — | M5-L01 |
| `clase-10` | clase 10 | — | M5-L03 |
| `clase-20` | clase 20 | — | M5-L03 |
| `clase-30` | clase 30 | — | M5-L03 |
| `clase-de-disparo` | clase de disparo | — | M5-L03 |
| `contacto-95-96` | contacto 95-96 | — | M5-L03 |
| `contacto-97-98` | contacto 97-98 | — | M5-L03 |
| `contacto-de-retencion` | contacto de retención | — | M5-L04 |
| `contacto-normalmente-abierto` | contacto normalmente abierto | NA | M5-L01 |
| `contacto-normalmente-cerrado` | contacto normalmente cerrado | NC | M5-L01 |
| `contacto-seco` | contacto seco | — | M5-L07 |
| `contactor` | contactor | — | M5-L02 |
| `contactor-de-bypass` | contactor de bypass | — | M5-L08 |
| `contactos-auxiliares` | contactos auxiliares | — | M5-L02 |
| `contactos-principales` | contactos principales | — | M5-L02 |
| `control-v-f` | control V/f | — | M5-L08 |
| `controlador-logico-programable` | controlador lógico programable | PLC | M5-L09 |
| `corriente-nominal-de-empleo` | corriente nominal de empleo | — | M5-L02 |
| `designacion-de-referencia` | designación de referencia | — | M5-L01 |
| `diagnostico-de-fallas` | diagnóstico de fallas | — | F16 |
| `diagrama-de-bloques-de-funciones` | diagrama de bloques de funciones | FBD | M5-L09 |
| `diagrama-funcional-secuencial` | diagrama funcional secuencial | SFC | M5-L09 |
| `enclavamiento-electrico` | enclavamiento eléctrico | — | M5-L05 |
| `enclavamiento-mecanico` | enclavamiento mecánico | — | M5-L05 |
| `enclavamiento-por-pulsadores` | enclavamiento por pulsadores | — | M5-L05 |
| `entradas-y-salidas-del-plc` | entradas y salidas del PLC | E/S | M5-L09 |
| `espejo-de-contactos` | espejo de contactos | — | M5-L01 |
| `espira-de-sombra` | espira de sombra | — | M5-L02 |
| `esquema-desarrollado` | esquema desarrollado | — | M5-L01 |
| `final-de-carrera` | final de carrera | — | M5-L05 |
| `frenado-por-contracorriente` | frenado por contracorriente | — | M5-L05 |
| `guardamotor` | guardamotor | — | M5-L03 |
| `interruptor-de-flotador` | interruptor de flotador | — | M5-L07 |
| `inversion-de-giro` | inversión de giro | — | M5-L05 |
| `lampara-de-senalizacion` | lámpara de señalización | — | M5-L01 |
| `lazo-de-corriente-de-4-20-ma` | lazo de corriente de 4-20 mA | — | M5-L07 |
| `lenguaje-ladder` | lenguaje ladder | — | M5-L09 |
| `logica-a-prueba-de-fallas` | lógica a prueba de fallas | — | M5-L09 |
| `mando-a-dos-hilos` | mando a dos hilos | — | M5-L04 |
| `mando-a-tres-hilos` | mando a tres hilos | — | M5-L04 |
| `mando-desde-varios-puntos` | mando desde varios puntos | — | M5-L04 |
| `marcha-por-impulsos` | marcha por impulsos | — | M5-L04 |
| `modulacion-por-ancho-de-pulso` | modulación por ancho de pulso | PWM | M5-L08 |
| `numeracion-de-bornes` | numeración de bornes | — | M5-L01 |
| `numeracion-de-conductores` | numeración de conductores | — | M5-L01 |
| `parada-de-emergencia` | parada de emergencia | — | M5-L01 |
| `perdida-de-fase` | pérdida de fase | — | M5-L03 |
| `presostato` | presostato | — | M5-L07 |
| `proteccion-contra-marcha-en-seco` | protección contra marcha en seco | — | M5-L07 |
| `proteccion-por-falta-de-tension` | protección por falta de tensión | — | M5-L04 |
| `pulsador` | pulsador | — | M5-L01 |
| `pulsador-de-parada-de-emergencia` | pulsador de parada de emergencia | — | M5-L01 |
| `rampa-de-aceleracion` | rampa de aceleración | — | M5-L08 |
| `rampa-de-desaceleracion` | rampa de desaceleración | — | M5-L08 |
| `reactor-de-linea` | reactor de línea | — | M2-L08 |
| `rearme` | rearme | — | M5-L03 |
| `rearme-automatico` | rearme automático | — | M5-L03 |
| `rearme-manual` | rearme manual | — | M5-L03 |
| `rectificador` | rectificador | — | M5-L08 |
| `rele-auxiliar` | relé auxiliar | — | M5-L02 |
| `rele-de-interfaz` | relé de interfaz | — | M5-L02 |
| `rele-de-nivel-por-electrodos` | relé de nivel por electrodos | — | M5-L07 |
| `rele-de-supervision-de-red` | relé de supervisión de red | — | M5-L03 |
| `rele-de-termistor-ptc` | relé de termistor PTC | — | M5-L03 |
| `rele-termico` | relé térmico | — | M5-L03 |
| `salida-npn` | salida NPN | — | M5-L07 |
| `salida-pnp` | salida PNP | — | M5-L07 |
| `selector` | selector | — | M5-L01 |
| `sensor-de-proximidad` | sensor de proximidad | — | M5-L07 |
| `sistema-hidroneumatico` | sistema hidroneumático | — | M5-L07 |
| `temporizador` | temporizador | — | M5-L02 |
| `temporizador-a-la-conexion` | temporizador a la conexión | — | M5-L02 |
| `temporizador-a-la-desconexion` | temporizador a la desconexión | — | M5-L02 |
| `texto-estructurado` | texto estructurado | ST | M5-L09 |
| `tiristor` | tiristor | — | M5-L08 |
| `transicion-abierta` | transición abierta | — | M5-L06 |
| `variador-de-frecuencia` | variador de frecuencia | VFD | M5-L08 |
| `via` | vía *(sin autoenlace)* | — | M5-L01 |

## Seguridad (74)

| slug | término | sigla | lección |
|---|---|---|---|
| `accidente-de-trabajo` | accidente de trabajo | — | M6-L02 |
| `analisis-de-riesgo-del-trabajo` | análisis de riesgo del trabajo | ART | M6-L06 |
| `arco-electrico` | arco eléctrico | — | M6-L01 |
| `arnes-de-seguridad` | arnés de seguridad | — | M6-L07 |
| `askarel` | askarel | — | M4-L02 |
| `bifenilos-policlorados` | bifenilos policlorados | PCB | M6-L08 |
| `bloqueo-grupal` | bloqueo grupal | — | M6-L04 |
| `bloqueo-y-etiquetado` | bloqueo y etiquetado | LOTO | M6-L04 |
| `caja-de-bloqueo-grupal` | caja de bloqueo grupal | — | M6-L04 |
| `calzado-dielectrico` | calzado dieléctrico | — | M6-L05 |
| `candado-de-bloqueo` | candado de bloqueo | — | M6-L04 |
| `categoria-de-epp` | categoría de EPP | — | M6-L06 |
| `choque-electrico` | choque eléctrico | — | M6-L01 |
| `cinco-reglas-de-oro` | cinco reglas de oro | — | M6-L03 |
| `clasificacion-de-arco` | clasificación de arco | — | M6-L05 |
| `comite-de-seguridad-y-salud-laboral` | comité de seguridad y salud laboral | — | M6-L02 |
| `condicion-de-trabajo-electricamente-segura` | condición de trabajo eléctricamente segura | — | M6-L03 |
| `contacto-directo` | contacto directo | — | M6-L01 |
| `contacto-indirecto` | contacto indirecto | — | M6-L01 |
| `declaracion-de-accidente` | declaración de accidente | — | M6-L02 |
| `delegado-de-prevencion` | delegado de prevención | — | M6-L02 |
| `desfibrilador-externo-automatico` | desfibrilador externo automático | DEA | M6-L09 |
| `electrocucion` | electrocución | — | M6-L01 |
| `energia-almacenada` | energía almacenada | — | M6-L03 |
| `energia-incidente` | energía incidente | — | M6-L06 |
| `equipo-de-proteccion-personal` | equipo de protección personal | EPP | M6-L05 |
| `escalera-de-fibra-de-vidrio` | escalera de fibra de vidrio | — | M6-L07 |
| `espacio-confinado` | espacio confinado | — | M6-L07 |
| `estres-termico` | estrés térmico | — | M6-L08 |
| `explosion-de-arco` | explosión de arco | — | M6-L01 |
| `exposicion-al-ruido` | exposición al ruido | — | M6-L08 |
| `extintor-de-dioxido-de-carbono` | extintor de dióxido de carbono | — | M6-L09 |
| `extintor-de-polvo-quimico-seco` | extintor de polvo químico seco | PQS | M6-L09 |
| `fibrilacion-ventricular` | fibrilación ventricular | — | M6-L01 |
| `frontera-de-aproximacion-limitada` | frontera de aproximación limitada | — | M6-L06 |
| `frontera-de-aproximacion-restringida` | frontera de aproximación restringida | — | M6-L06 |
| `frontera-de-relampago-de-arco` | frontera de relámpago de arco | — | M6-L06 |
| `fuego-clase-c` | fuego clase C | — | M6-L09 |
| `guante-dielectrico` | guante dieléctrico | — | M6-L05 |
| `herramienta-aislada` | herramienta aislada | — | M6-L05 |
| `hexafluoruro-de-azufre` | hexafluoruro de azufre | SF6 | M6-L08 |
| `higiene-ocupacional` | higiene ocupacional | — | M6-L08 |
| `iluminancia` | iluminancia | — | M6-L08 |
| `jerarquia-de-controles` | jerarquía de controles | — | M6-L05 |
| `metodologia-5s` | metodología 5S | 5S | M6-L07 |
| `notificacion-de-riesgos` | notificación de riesgos | — | M6-L02 |
| `orden-y-limpieza` | orden y limpieza | — | M6-L07 |
| `peligro-inminente` | peligro inminente | — | M6-L02 |
| `permiso-de-trabajo` | permiso de trabajo | — | M6-L06 |
| `permiso-de-trabajo-energizado` | permiso de trabajo energizado | — | M6-L06 |
| `persona-calificada` | persona calificada | — | M6-L06 |
| `pertiga-de-rescate` | pértiga de rescate | — | M6-L09 |
| `pinza-de-bloqueo-multiple` | pinza de bloqueo múltiple | — | M6-L04 |
| `plan-de-emergencia` | plan de emergencia | — | M6-L09 |
| `primeros-auxilios` | primeros auxilios | — | M6-L09 |
| `programa-de-seguridad-y-salud-en-el-trabajo` | programa de seguridad y salud en el trabajo | — | M6-L02 |
| `puesta-a-tierra-temporal` | puesta a tierra temporal | — | M6-L03 |
| `punto-de-anclaje` | punto de anclaje | — | M6-L07 |
| `quemadura-electrica` | quemadura eléctrica | — | M6-L01 |
| `reanimacion-cardiopulmonar` | reanimación cardiopulmonar | RCP | M6-L09 |
| `regla-4-1` | regla 4:1 | — | M6-L07 |
| `relampago-de-arco` | relámpago de arco | — | M6-L01 |
| `resistencia-del-cuerpo-humano` | resistencia del cuerpo humano | — | M6-L01 |
| `riesgo-electrico` | riesgo eléctrico | — | M6-L01 |
| `ropa-resistente-al-arco` | ropa resistente al arco | — | M6-L05 |
| `seguridad-y-salud-en-el-trabajo` | seguridad y salud en el trabajo | SST | M6-L02 |
| `senal-de-riesgo-electrico` | señal de riesgo eléctrico | — | M6-L07 |
| `senalizacion-de-seguridad` | señalización de seguridad | — | M6-L07 |
| `servicio-de-seguridad-y-salud-en-el-trabajo` | servicio de seguridad y salud en el trabajo | — | M6-L02 |
| `tarjeta-de-peligro` | tarjeta de peligro | — | M6-L04 |
| `trabajo-en-altura` | trabajo en altura | — | M6-L07 |
| `trabajo-en-tension` | trabajo en tensión | — | M6-L03 |
| `ven-911` | VEN 911 | — | M6-L09 |
| `verificacion-de-ausencia-de-tension` | verificación de ausencia de tensión | — | M6-L03 |

## Normativa (21)

| slug | término | sigla | lección |
|---|---|---|---|
| `autoridad-competente` | autoridad competente | — | M3-L01 |
| `codigo-electrico-nacional` | Código Eléctrico Nacional | CEN | M3-L01 |
| `covenin-2237-89` | COVENIN 2237-89 | — | M6-L05 |
| `covenin-2249-93` | COVENIN 2249-93 | — | M6-L08 |
| `iec-60204-1` | IEC 60204-1 | — | M5-L01 |
| `iec-60479-1` | IEC 60479-1 | — | M6-L01 |
| `iec-60617` | IEC 60617 | — | M5-L01 |
| `iec-61010-1` | IEC 61010-1 | — | M2-L01 |
| `iec-61131-3` | IEC 61131-3 | — | M5-L09 |
| `ieee-519` | IEEE 519 | — | M2-L08 |
| `lopcymat` | LOPCYMAT | — | M6-L02 |
| `nec` | NEC | — | M3-L01 |
| `nfpa-70e` | NFPA 70E | — | M6-L03 |
| `nota-informativa` | nota informativa | — | M3-L01 |
| `nt-04-2023` | NT-04-2023 | — | M6-L02 |
| `ntf-391` | NTF 391 | — | M3-L01 |
| `ntf-398` | NTF 398 | — | M3-L02 |
| `ntf-599` | NTF 599 | — | M3-L01 |
| `nvf-187` | NVF 187 | — | M6-L07 |
| `nvf-734` | NVF 734 | — | M3-L01 |
| `reglamento-parcial-de-la-lopcymat` | Reglamento Parcial de la LOPCYMAT | — | M6-L02 |

## Siglas (25)

| slug | término | sigla | lección |
|---|---|---|---|
| `atpv` | ATPV | — | M6-L05 |
| `awg` | AWG | — | M3-L04 |
| `civ` | CIV | — | M3-L01 |
| `corpoelec` | CORPOELEC | — | general |
| `covenin` | COVENIN | — | general |
| `ebt` | EBT | — | M6-L05 |
| `emt` | EMT | — | M3-L06 |
| `fondonorma` | FONDONORMA | — | general |
| `iec` | IEC | — | general |
| `ieee` | IEEE | — | general |
| `igbt` | IGBT | — | M5-L08 |
| `imc` | IMC | — | M3-L06 |
| `inpsasel` | INPSASEL | — | M6-L02 |
| `kcmil` | kcmil | — | M3-L04 |
| `nema` | NEMA | — | general |
| `nfpa` | NFPA | — | general |
| `osha` | OSHA | — | M6-L02 |
| `rmc` | RMC | — | M3-L06 |
| `thhn` | THHN | — | M3-L04 |
| `thw` | THW | — | M3-L04 |
| `thwn` | THWN | — | M3-L04 |
| `thwn-2` | THWN-2 | — | M3-L04 |
| `ttu` | TTU | — | M3-L04 |
| `xhhw` | XHHW | — | M3-L04 |
| `xhhw-2` | XHHW-2 | — | M3-L04 |

## Por lección (candidatos para `terminosClave`, máx. 6)

Puedes usar también slugs de otras lecciones (por ejemplo, conceptos de M1 en lecciones de M5).

- **F16:** `diagnostico-de-fallas`
- **M1-L01:** `carga-electrica`, `corriente-electrica`, `tension`, `resistencia-electrica`, `resistividad`, `conductor`, `aislante`, `semiconductor`, `corriente-continua`, `corriente-alterna`, `sentido-convencional-de-la-corriente`
- **M1-L02:** `ley-de-ohm`, `potencia`, `efecto-joule`, `kilovatio-hora`, `eficiencia`
- **M1-L03:** `carga`, `circuito-serie`, `circuito-paralelo`, `resistencia-equivalente`, `divisor-de-tension`, `divisor-de-corriente`, `logica-y`, `logica-o`
- **M1-L04:** `primera-ley-de-kirchhoff`, `segunda-ley-de-kirchhoff`, `nodo`, `malla`, `circuito-abierto`, `cortocircuito`
- **M1-L05:** `campo-magnetico`, `flujo-magnetico`, `electroiman`, `regla-de-la-mano-derecha`, `induccion-electromagnetica`, `ley-de-faraday`, `ley-de-lenz`, `corrientes-parasitas`, `nucleo-laminado` · reutiliza: `espira-de-sombra`
- **M1-L06:** `onda-senoidal`, `ciclo`, `periodo`, `frecuencia`, `valor-pico`, `valor-pico-a-pico`, `valor-eficaz`, `angulo-de-fase`
- **M1-L07:** `inductancia`, `capacitancia`, `capacitor`, `bobina`, `reactancia-inductiva`, `reactancia-capacitiva`, `impedancia`, `triangulo-de-impedancias`, `carga-inductiva`, `carga-capacitiva`
- **M1-L08:** `potencia-activa`, `potencia-reactiva`, `potencia-aparente`, `triangulo-de-potencias`, `factor-de-potencia`, `factor-de-potencia-de-desplazamiento`, `correccion-del-factor-de-potencia`, `banco-de-capacitores`
- **M1-L09:** `sistema-trifasico`, `sistema-monofasico-trifilar`, `fase`, `secuencia-de-fases`, `tension-de-linea`, `tension-de-fase`, `tension-fase-neutro`, `corriente-de-linea`, `corriente-de-fase`, `conexion-estrella`, `conexion-triangulo`, `tension-normalizada`
- **M2-L01:** `categoria-de-medicion`, `transitorio`, `prueba-vivo-muerto-vivo`, `probador-de-tension`, `detector-de-tension-sin-contacto`, `fusible-hrc`, `iec-61010-1`
- **M2-L02:** `multimetro`, `voltimetro`, `amperimetro`, `ohmetro`, `verdadero-valor-eficaz`, `tension-fantasma`, `modo-de-baja-impedancia`, `prueba-de-continuidad`, `prueba-de-diodos`
- **M2-L03:** `pinza-amperimetrica`, `efecto-hall`, `transformador-de-corriente`, `corriente-de-fuga`, `pinza-de-fuga`, `secuencimetro`, `corriente-de-irrupcion`, `desbalance-de-tension`, `desclasificacion`
- **M2-L04:** `analizador-de-redes`, `vatimetro`, `metodo-de-los-dos-vatimetros`, `medidor-de-energia`, `demanda-electrica` · reutiliza: `potencia-activa`, `potencia-reactiva`, `factor-de-potencia`, `kilovatio-hora`, `transformador-de-corriente`
- **M2-L05:** `megohmetro`, `resistencia-de-aislamiento`, `indice-de-polarizacion`, `relacion-de-absorcion-dielectrica`
- **M2-L06:** `telurometro`, `telurometro-de-pinza`, `metodo-de-caida-de-potencial`, `regla-del-62`, `metodo-de-wenner`, `resistencia-de-puesta-a-tierra`, `electrodo-suplementario`
- **M2-L07:** `termografia-infrarroja`, `camara-termografica`, `emisividad`, `temperatura-reflejada`, `delta-t`, `criterio-de-severidad`, `ventana-infrarroja`, `mantenimiento-predictivo`
- **M2-L08:** `calidad-de-energia`, `hueco-de-tension`, `sobretension`, `interrupcion-del-suministro`, `distorsion-armonica-total`, `armonico`, `armonicos-triples`, `carga-no-lineal`, `filtro-de-armonicos`, `reactor-de-linea`, `ieee-519`
- **M3-L01:** `codigo-electrico-nacional`, `nec`, `nota-informativa`, `autoridad-competente`, `civ`, `ntf-391`, `ntf-599`, `nvf-734`
- **M3-L02:** `esquema-unifilar`, `esquema-multifilar`, `cuadro-de-cargas`, `balance-de-cargas`, `circuito-ramal`, `alimentador`, `ntf-398`
- **M3-L03:** `transformador-de-distribucion`, `acometida`, `medio-de-desconexion`, `interruptor-principal`, `tablero`, `subtablero`, `barra-de-neutro`, `barra-de-puesta-a-tierra`, `directorio-de-circuitos`, `espacio-de-trabajo`, `grado-de-proteccion-ip`, `par-de-apriete`
- **M3-L04:** `calibre`, `awg`, `kcmil`, `ampacidad`, `temperatura-nominal-del-aislamiento`, `temperatura-nominal-de-los-terminales`, `factor-de-correccion-por-temperatura-ambiente`, `factor-de-ajuste-por-agrupamiento`, `conductor-portador-de-corriente`, `thhn`, `thwn`, `thwn-2`, `thw`, `ttu`, `xhhw`, `xhhw-2`
- **M3-L05:** `caida-de-tension`, `longitud-en-un-solo-sentido` · reutiliza: `resistividad`, `calibre`, `impedancia`, `par-motor`
- **M3-L06:** `canalizacion`, `tuberia-de-pvc`, `tuberia-flexible`, `emt`, `imc`, `rmc`, `bandeja-portacables`, `caja-de-paso`, `porcentaje-de-llenado`, `diametro-comercial`
- **M3-L07:** `sobrecorriente`, `sobrecarga`, `interruptor-automatico`, `disparo-termico`, `disparo-magnetico`, `curva-tiempo-corriente`, `curva-b`, `curva-c`, `curva-d`, `fusible`, `clase-de-fusible`, `fusible-gg`, `fusible-am`, `fusible-clase-rk5`, `fusible-clase-j`, `capacidad-de-interrupcion`, `tamano-normalizado`, `selectividad`
- **M3-L08:** `falla-a-tierra`, `corriente-residual`, `interruptor-de-circuito-por-falla-a-tierra`, `interruptor-diferencial`, `interruptor-de-circuito-por-falla-de-arco`, `dispositivo-de-proteccion-contra-sobretensiones`, `sistema-de-proteccion-contra-rayos`, `protector-de-voltaje`, `retardo-de-reconexion`
- **M3-L09:** `puesta-a-tierra`, `tierra`, `union-equipotencial`, `conductor-puesto-a-tierra`, `conductor-neutro`, `conductor-de-puesta-a-tierra-de-equipos`, `conductor-del-electrodo-de-puesta-a-tierra`, `electrodo-de-puesta-a-tierra`, `varilla-de-puesta-a-tierra`, `puente-de-union-principal`, `sistema-derivado-separadamente`, `corriente-de-falla`, `trayectoria-de-la-corriente-de-falla`, `tension-de-contacto`
- **M4-L01:** `transformador`, `devanado-primario`, `devanado-secundario`, `relacion-de-transformacion`, `perdidas-en-el-hierro`, `perdidas-en-el-cobre`, `polaridad-del-transformador`, `polaridad-aditiva`, `polaridad-sustractiva`, `impedancia-porcentual`, `corriente-de-cortocircuito`
- **M4-L02:** `conexion-delta-estrella`, `delta-abierto`, `banco-de-transformadores`, `transformador-de-control`, `autotransformador`, `askarel` · reutiliza: `corriente-de-irrupcion`
- **M4-L03:** `motor-de-induccion`, `estator`, `rotor-jaula-de-ardilla`, `rotor-bobinado`, `campo-magnetico-giratorio`, `velocidad-sincronica`, `numero-de-polos`, `par-de-polos`, `deslizamiento`, `par-motor`, `par-de-arranque`, `curva-par-velocidad`, `corriente-de-arranque`, `corriente-de-rotor-bloqueado`, `letra-de-diseno`
- **M4-L04:** `placa-de-datos`, `corriente-de-placa`, `factor-de-servicio`, `letra-de-codigo`, `clase-de-aislamiento`, `regimen-de-servicio`, `servicio-s1`, `caballo-de-fuerza`, `caballo-de-vapor`, `caja-de-bornes`, `marcacion-de-terminales-del-motor`, `motor-de-6-puntas`, `motor-de-9-puntas`, `motor-de-12-puntas` · reutiliza: `letra-de-diseno`, `corriente-de-rotor-bloqueado`
- **M4-L05:** `corriente-de-plena-carga`, `circuito-ramal-de-motor`, `proteccion-contra-sobrecarga-del-motor`, `proteccion-contra-cortocircuito-y-falla-a-tierra`
- **M4-L06:** `clase-de-eficiencia-ie`, `nema-premium`, `rebobinado` · reutiliza: `eficiencia`, `kilovatio-hora`, `placa-de-datos`, `motor-de-induccion`
- **M4-L07:** `motor-monofasico`, `devanado-principal`, `devanado-auxiliar`, `motor-de-fase-partida`, `interruptor-centrifugo`, `capacitor-de-arranque`, `motor-de-capacitor-permanente`, `capacitor-de-marcha`, `protector-termico`
- **M4-L08:** `generador-sincrono`, `excitacion`, `regulador-automatico-de-tension`, `grupo-electrogeno`, `potencia-de-reserva`, `potencia-principal`, `caida-transitoria-de-tension`
- **M4-L09:** `energizacion-inversa`, `interruptor-de-transferencia`, `interruptor-de-transferencia-automatica`, `sistema-de-alimentacion-ininterrumpida`, `sistema-fotovoltaico`, `modulo-fotovoltaico`, `inversor`, `inversor-de-conexion-a-red`, `inversor-aislado`, `inversor-hibrido`, `profundidad-de-descarga`
- **M5-L01:** `circuito-de-potencia`, `circuito-de-mando`, `esquema-desarrollado`, `via`, `designacion-de-referencia`, `numeracion-de-bornes`, `borne`, `cifra-de-funcion`, `numeracion-de-conductores`, `espejo-de-contactos`, `contacto-normalmente-abierto`, `contacto-normalmente-cerrado`, `pulsador`, `selector`, `pulsador-de-parada-de-emergencia`, `parada-de-emergencia`, `lampara-de-senalizacion`, `iec-60617`, `iec-60204-1`
- **M5-L02:** `contactor`, `contactos-principales`, `contactos-auxiliares`, `bloque-de-contactos-auxiliares`, `espira-de-sombra`, `categoria-de-empleo`, `ac-1`, `ac-3`, `ac-4`, `corriente-nominal-de-empleo`, `rele-auxiliar`, `rele-de-interfaz`, `temporizador`, `temporizador-a-la-conexion`, `temporizador-a-la-desconexion`
- **M5-L03:** `rele-termico`, `bimetal`, `clase-de-disparo`, `clase-10`, `clase-20`, `clase-30`, `rearme`, `rearme-manual`, `rearme-automatico`, `guardamotor`, `rele-de-termistor-ptc`, `rele-de-supervision-de-red`, `perdida-de-fase`, `contacto-95-96`, `contacto-97-98`
- **M5-L04:** `arranque-directo`, `contacto-de-retencion`, `mando-a-dos-hilos`, `mando-a-tres-hilos`, `proteccion-por-falta-de-tension`, `marcha-por-impulsos`, `mando-desde-varios-puntos`, `arrancador`
- **M5-L05:** `inversion-de-giro`, `arrancador-inversor`, `enclavamiento-electrico`, `enclavamiento-por-pulsadores`, `enclavamiento-mecanico`, `frenado-por-contracorriente`, `final-de-carrera`
- **M5-L06:** `arranque-estrella-triangulo`, `transicion-abierta` · reutiliza: `conexion-estrella`, `conexion-triangulo`, `temporizador-a-la-conexion`, `rele-termico`, `corriente-de-arranque`, `motor-de-6-puntas`
- **M5-L07:** `contacto-seco`, `sensor-de-proximidad`, `salida-pnp`, `salida-npn`, `presostato`, `sistema-hidroneumatico`, `interruptor-de-flotador`, `rele-de-nivel-por-electrodos`, `proteccion-contra-marcha-en-seco`, `lazo-de-corriente-de-4-20-ma`
- **M5-L08:** `arrancador-suave`, `tiristor`, `contactor-de-bypass`, `variador-de-frecuencia`, `rectificador`, `bus-de-cc`, `modulacion-por-ancho-de-pulso`, `igbt`, `control-v-f`, `rampa-de-aceleracion`, `rampa-de-desaceleracion` · reutiliza: `inversor`, `corriente-de-arranque`
- **M5-L09:** `controlador-logico-programable`, `entradas-y-salidas-del-plc`, `ciclo-de-barrido`, `lenguaje-ladder`, `texto-estructurado`, `diagrama-de-bloques-de-funciones`, `diagrama-funcional-secuencial`, `logica-a-prueba-de-fallas`, `iec-61131-3`
- **M6-L01:** `riesgo-electrico`, `choque-electrico`, `electrocucion`, `contacto-directo`, `contacto-indirecto`, `resistencia-del-cuerpo-humano`, `fibrilacion-ventricular`, `quemadura-electrica`, `arco-electrico`, `relampago-de-arco`, `explosion-de-arco`, `iec-60479-1`
- **M6-L02:** `lopcymat`, `reglamento-parcial-de-la-lopcymat`, `nt-04-2023`, `inpsasel`, `seguridad-y-salud-en-el-trabajo`, `servicio-de-seguridad-y-salud-en-el-trabajo`, `programa-de-seguridad-y-salud-en-el-trabajo`, `comite-de-seguridad-y-salud-laboral`, `delegado-de-prevencion`, `notificacion-de-riesgos`, `peligro-inminente`, `accidente-de-trabajo`, `declaracion-de-accidente`, `osha`
- **M6-L03:** `cinco-reglas-de-oro`, `condicion-de-trabajo-electricamente-segura`, `verificacion-de-ausencia-de-tension`, `energia-almacenada`, `puesta-a-tierra-temporal`, `trabajo-en-tension`, `nfpa-70e`
- **M6-L04:** `bloqueo-y-etiquetado`, `candado-de-bloqueo`, `bloqueo-grupal`, `caja-de-bloqueo-grupal`, `pinza-de-bloqueo-multiple`, `tarjeta-de-peligro`
- **M6-L05:** `equipo-de-proteccion-personal`, `jerarquia-de-controles`, `guante-dielectrico`, `ropa-resistente-al-arco`, `clasificacion-de-arco`, `atpv`, `ebt`, `calzado-dielectrico`, `herramienta-aislada`, `covenin-2237-89`
- **M6-L06:** `frontera-de-aproximacion-limitada`, `frontera-de-aproximacion-restringida`, `persona-calificada`, `energia-incidente`, `categoria-de-epp`, `frontera-de-relampago-de-arco`, `permiso-de-trabajo`, `permiso-de-trabajo-energizado`, `analisis-de-riesgo-del-trabajo`
- **M6-L07:** `senalizacion-de-seguridad`, `senal-de-riesgo-electrico`, `nvf-187`, `metodologia-5s`, `orden-y-limpieza`, `trabajo-en-altura`, `arnes-de-seguridad`, `punto-de-anclaje`, `escalera-de-fibra-de-vidrio`, `regla-4-1`, `espacio-confinado`
- **M6-L08:** `higiene-ocupacional`, `iluminancia`, `luxometro`, `covenin-2249-93`, `exposicion-al-ruido`, `estres-termico`, `bifenilos-policlorados`, `hexafluoruro-de-azufre` · reutiliza: `askarel`
- **M6-L09:** `pertiga-de-rescate`, `reanimacion-cardiopulmonar`, `desfibrilador-externo-automatico`, `primeros-auxilios`, `fuego-clase-c`, `extintor-de-polvo-quimico-seco`, `extintor-de-dioxido-de-carbono`, `plan-de-emergencia`, `ven-911`
- **P05:** `tomacorriente`
- **General (siglas de organismos):** `fondonorma`, `covenin`, `corpoelec`, `iec`, `ieee`, `nema`, `nfpa`

## Distinciones para la fase de definiciones

Diferencias y avisos que la definición debe respetar (la semilla anterior mezclaba varios de estos pares como sinónimos). Cuando hay otra entrada implicada, ya figura en `relacionados`.

- `askarel`: El askarel es el aceite aislante; los PCB son los compuestos que contiene (`bifenilos-policlorados`).
- `caballo-de-fuerza`: No equivale al caballo de vapor: son unidades distintas (C04 usa 745,7 W para el HP y 735,5 W para el CV). Ver `caballo-de-vapor`.
- `campo-magnetico`: Campo (B, en teslas) y flujo (Φ, en webers) son magnitudes distintas (`flujo-magnetico`).
- `categoria-de-empleo`: AC-1, AC-3 y AC-4 tienen entrada propia; no van como sinónimos.
- `choque-electrico`: La electrocución es el choque eléctrico mortal (`electrocucion`); no son sinónimos. «Descarga eléctrica» tampoco va como sinónimo (también nombra el rayo o la descarga de un capacitor).
- `clase-de-disparo`: Clase 10, 20 y 30 tienen entrada propia; no van como sinónimos.
- `clase-de-eficiencia-ie`: NEMA Premium es otra clasificación (≈ IE3), con entrada propia; IE1…IE4 se explican en la definición.
- `clase-de-fusible`: gG, aM, RK5 y J tienen entrada propia.
- `corriente-de-arranque`: Distinguir de la corriente de rotor bloqueado (`corriente-de-rotor-bloqueado`, base de la letra de código) y de la corriente de irrupción del transformador o la fuente (`corriente-de-irrupcion`).
- `corriente-de-falla`: Más amplia que la corriente de cortocircuito: incluye la falla a tierra y la de arco.
- `curva-tiempo-corriente`: Las curvas B, C y D tienen entrada propia.
- `energizacion-inversa`: Energía que vuelve a la red desde una planta o un inversor (backfeed). No confundir con la realimentación (feedback) de un lazo de control, que no tiene entrada.
- `excitacion`: Sin autoenlace: «corriente de excitación» del transformador es otro concepto.
- `frecuencia`: Sin autoenlace por el modismo «con frecuencia» (ver solicitud a plataforma). Enlaza con <Termino slug="frecuencia">.
- `grado-de-proteccion-ip`: Sin `sigla` a propósito: «IP» suelto enlazaría «dirección IP». Se enlaza por «código IP» y «grado IP».
- `interruptor-diferencial`: La corriente residual es la magnitud que mide (`corriente-residual`), no un sinónimo del dispositivo.
- `inversion-de-giro`: Es la función; el equipo es el `arrancador-inversor` («inversor de giro»), y el `inversor` es el convertidor CC/CA.
- `malla`: Sin autoenlace: «malla de puesta a tierra» es otro concepto.
- `multimetro`: Reúne las funciones de voltímetro, amperímetro y óhmetro, que tienen entrada propia.
- `numeracion-de-bornes`: Es el sistema de numeración; el borne es el punto de conexión (`borne`) y la cifra de función, el segundo dígito (`cifra-de-funcion`).
- `numero-de-polos`: P = número de polos = 2 × p (pares de polos). La guía usa P en n_s = 120 f / P; la forma IEC 60 f / p usa `par-de-polos`.
- `parada-de-emergencia`: Es la función (IEC 60204-1); el dispositivo es el `pulsador-de-parada-de-emergencia`.
- `periodo`: Sin autoenlace: «período» también es un intervalo cualquiera («período de lluvias», M2-L06).
- `potencia-activa`: Rellenar `unidad` y `simboloUnidad` (vatio, W). Las unidades no van en sinónimos. Igual en potencia reactiva (voltamperio reactivo, var/VAR; la guía usa kVAR) y aparente (voltamperio, VA).
- `rampa-de-aceleracion`: La rampa de desaceleración es el concepto opuesto (`rampa-de-desaceleracion`). En el arrancador suave la «rampa de arranque» es de tensión; en el variador, de frecuencia.
- `rele-termico`: El bimetal (`bimetal`) también está en el disparo térmico del interruptor automático; no es sinónimo del relé.
- `ropa-resistente-al-arco`: No la equipares con «ropa ignífuga»: toda prenda con clasificación de arco es ignífuga, pero no toda prenda ignífuga tiene clasificación de arco (NFPA 70E).
- `seguridad-y-salud-en-el-trabajo`: El Servicio de SST y el Programa de SST son figuras distintas de la LOPCYMAT con entrada propia.
- `sistema-de-proteccion-contra-rayos`: «Pararrayos» no es sinónimo: en distribución también nombra al descargador de sobretensiones del poste.
- `tension-de-fase`: Tensión en cada fase de la carga o del devanado: en estrella es la tensión fase-neutro; en triángulo es igual a la de línea. La tensión fase-neutro tiene entrada propia (`tension-fase-neutro`).
- `thwn-2`: THWN y THWN-2 tienen distinta temperatura nominal en lugar mojado; cambia la columna de ampacidad (M3-L04). Lo mismo XHHW frente a XHHW-2.
- `transitorio`: Sin autoenlace: «transitorio» también es adjetivo («régimen transitorio»). Enlaza con <Termino slug="transitorio">.
- `valor-pico`: En una senoide, el valor pico a pico es el doble del valor pico (`valor-pico-a-pico`).

## Sinónimos registrados

Formas que el autoenlace reconoce además del término y la sigla (útil para no duplicar al proponer términos nuevos).

- `ac-1`: «categoría AC-1»
- `ac-3`: «categoría AC-3»
- `ac-4`: «categoría AC-4»
- `accidente-de-trabajo`: «accidentes de trabajo», «accidente laboral»
- `acometida`: «acometidas»
- `aislante`: «aislantes», «material aislante», «materiales aislantes»
- `alimentador`: «alimentadores»
- `ampacidad`: «ampacidades», «capacidad de conducción de corriente»
- `amperimetro`: «amperímetros»
- `analisis-de-riesgo-del-trabajo`: «análisis de riesgos del trabajo», «análisis de riesgo en el trabajo»
- `analizador-de-redes`: «analizadores de redes», «analizador de calidad de energía», «analizador de energía»
- `angulo-de-fase`: «ángulos de fase», «desfase», «desfasaje»
- `arco-electrico`: «arcos eléctricos»
- `armonico`: «armónicos»
- `armonicos-triples`: «armónicos múltiplos de tres», «armónicos triplen»
- `arnes-de-seguridad`: «arneses de seguridad», «arnés de cuerpo completo»
- `arrancador`: «arrancadores», «arrancador de motor»
- `arrancador-inversor`: «arrancadores inversores», «inversor de giro», «inversores de giro»
- `arrancador-suave`: «arrancadores suaves», «arrancador progresivo», «soft starter»
- `arranque-directo`: «arranque directo a la línea», «arranque a plena tensión», «DOL»
- `arranque-estrella-triangulo`: «arranque estrella–triángulo», «arranque Y-Δ», «estrella-triángulo»
- `askarel`: «askareles»
- `autoridad-competente`: «autoridad con jurisdicción», «AHJ»
- `autotransformador`: «autotransformadores»
- `awg`: «calibre AWG»
- `balance-de-cargas`: «balance de fases», «balanceo de cargas», «balanceo de fases»
- `banco-de-capacitores`: «bancos de capacitores», «banco de condensadores», «bancos de condensadores»
- `banco-de-transformadores`: «bancos de transformadores», «banco trifásico de transformadores»
- `bandeja-portacables`: «bandejas portacables», «bandeja de cables»
- `barra-de-neutro`: «barras de neutro», «barra del neutro»
- `barra-de-puesta-a-tierra`: «barras de puesta a tierra», «barra de tierra»
- `bimetal`: «bimetales», «lámina bimetálica», «láminas bimetálicas»
- `bloque-de-contactos-auxiliares`: «bloques de contactos auxiliares», «bloque auxiliar», «bloques auxiliares»
- `bloqueo-grupal`: «bloqueo colectivo»
- `bloqueo-y-etiquetado`: «bloqueo/etiquetado», «bloqueo-etiquetado»
- `bobina`: «bobinas», «inductor», «inductores»
- `borne`: «bornes», «borna», «bornas»
- `bus-de-cc`: «bus de continua», «bus DC», «enlace de CC»
- `caballo-de-fuerza`: «caballos de fuerza»
- `caballo-de-vapor`: «caballos de vapor»
- `caida-de-tension`: «caídas de tensión», «caída de voltaje»
- `caida-transitoria-de-tension`: «caída de tensión transitoria»
- `caja-de-bloqueo-grupal`: «cajas de bloqueo grupal», «caja de bloqueo», «cajas de bloqueo»
- `caja-de-bornes`: «cajas de bornes», «caja de conexiones del motor», «bornera del motor»
- `caja-de-paso`: «cajas de paso», «caja de halado»
- `calibre`: «calibres», «calibre del conductor»
- `calidad-de-energia`: «calidad de la energía», «calidad de potencia»
- `calzado-dielectrico`: «botas dieléctricas», «zapatos dieléctricos»
- `camara-termografica`: «cámaras termográficas», «cámara infrarroja», «cámaras infrarrojas»
- `campo-magnetico`: «campos magnéticos»
- `campo-magnetico-giratorio`: «campo giratorio», «campo rotatorio»
- `canalizacion`: «canalizaciones»
- `candado-de-bloqueo`: «candados de bloqueo», «candado de seguridad», «candado personal»
- `capacidad-de-interrupcion`: «capacidad de ruptura», «poder de corte», «capacidad interruptiva»
- `capacitancia`: «capacidad eléctrica»
- `capacitor`: «capacitores», «condensador», «condensadores»
- `capacitor-de-arranque`: «capacitores de arranque», «condensador de arranque»
- `capacitor-de-marcha`: «capacitores de marcha», «condensador de marcha», «capacitor permanente»
- `carga`: «cargas»
- `carga-capacitiva`: «cargas capacitivas»
- `carga-inductiva`: «cargas inductivas»
- `carga-no-lineal`: «cargas no lineales»
- `categoria-de-empleo`: «categorías de empleo», «categoría de utilización», «categorías de utilización»
- `categoria-de-epp`: «categorías de EPP», «categoría de EPP para arco»
- `categoria-de-medicion`: «categorías de medición», «categoría CAT»
- `choque-electrico`: «choques eléctricos», «corrientazo»
- `ciclo`: «ciclos»
- `ciclo-de-barrido`: «ciclo de scan», «ciclo de exploración»
- `cifra-de-funcion`: «cifras de función»
- `cinco-reglas-de-oro`: «5 reglas de oro»
- `circuito-abierto`: «circuitos abiertos»
- `circuito-de-mando`: «circuitos de mando», «circuito de control»
- `circuito-de-potencia`: «circuitos de potencia», «circuito principal»
- `circuito-paralelo`: «circuito en paralelo», «circuitos en paralelo», «conexión en paralelo»
- `circuito-ramal`: «circuitos ramales»
- `circuito-ramal-de-motor`: «circuitos ramales de motor», «circuito derivado de motor»
- `circuito-serie`: «circuito en serie», «circuitos en serie», «conexión en serie»
- `civ`: «Colegio de Ingenieros de Venezuela»
- `clase-10`: «clase de disparo 10»
- `clase-20`: «clase de disparo 20»
- `clase-30`: «clase de disparo 30»
- `clase-de-aislamiento`: «clases de aislamiento», «clase térmica»
- `clase-de-disparo`: «clases de disparo»
- `clase-de-eficiencia-ie`: «clases de eficiencia IE», «clases IE», «clase IE»
- `clase-de-fusible`: «clases de fusibles», «clases de fusible»
- `clasificacion-de-arco`: «valor de arco»
- `codigo-electrico-nacional`: «FONDONORMA 200:2009», «FONDONORMA 200»
- `comite-de-seguridad-y-salud-laboral`: «comités de seguridad y salud laboral», «comité de seguridad»
- `condicion-de-trabajo-electricamente-segura`: «condición eléctricamente segura»
- `conductor`: «conductores»
- `conductor-de-puesta-a-tierra-de-equipos`: «conductores de puesta a tierra de equipos», «conductor de tierra de equipos», «conductor de protección», «tierra física»
- `conductor-del-electrodo-de-puesta-a-tierra`: «conductor del electrodo de tierra»
- `conductor-neutro`: «neutro», «neutros», «conductores neutros»
- `conductor-portador-de-corriente`: «conductores portadores de corriente»
- `conductor-puesto-a-tierra`: «conductores puestos a tierra»
- `conexion-delta-estrella`: «conexión triángulo-estrella», «conexión Δ-Y», «delta-estrella»
- `conexion-estrella`: «conexión en estrella»
- `conexion-triangulo`: «conexión en triángulo», «conexión delta», «conexión en delta»
- `contacto-95-96`: «95-96», «contacto 95–96»
- `contacto-97-98`: «97-98», «contacto 97–98»
- `contacto-de-retencion`: «contactos de retención», «contacto de autorretención», «contacto de sostenimiento»
- `contacto-directo`: «contactos directos»
- `contacto-indirecto`: «contactos indirectos»
- `contacto-normalmente-abierto`: «contacto NA», «contactos NA», «normalmente abierto», «contactos normalmente abiertos»
- `contacto-normalmente-cerrado`: «contacto NC», «contactos NC», «normalmente cerrado», «contactos normalmente cerrados»
- `contacto-seco`: «contactos secos», «contacto libre de potencial»
- `contactor`: «contactores»
- `contactor-de-bypass`: «contactores de bypass», «contactor de derivación»
- `contactos-auxiliares`: «contacto auxiliar»
- `contactos-principales`: «contacto principal», «contactos de potencia»
- `control-v-f`: «control escalar»
- `controlador-logico-programable`: «controladores lógicos programables», «autómata programable»
- `corpoelec`: «Corporación Eléctrica Nacional»
- `correccion-del-factor-de-potencia`: «corrección del FP», «compensación de reactivos»
- `corriente-alterna`: «corrientes alternas»
- `corriente-continua`: «corriente directa»
- `corriente-de-arranque`: «corrientes de arranque»
- `corriente-de-cortocircuito`: «corrientes de cortocircuito», «corriente de cortocircuito disponible»
- `corriente-de-falla`: «corrientes de falla»
- `corriente-de-fase`: «corrientes de fase»
- `corriente-de-fuga`: «corrientes de fuga»
- `corriente-de-irrupcion`: «corrientes de irrupción», «corriente de inserción», «inrush»
- `corriente-de-linea`: «corrientes de línea»
- `corriente-de-placa`: «corriente nominal de placa»
- `corriente-de-plena-carga`: «corriente de tabla», «corriente a plena carga»
- `corriente-de-rotor-bloqueado`: «corrientes de rotor bloqueado»
- `corriente-electrica`: «corriente», «corrientes», «intensidad de corriente», «amperaje»
- `corriente-nominal-de-empleo`: «corriente de empleo»
- `corriente-residual`: «corriente diferencial residual», «corriente diferencial»
- `corrientes-parasitas`: «corriente parásita», «corrientes de Foucault»
- `cortocircuito`: «cortocircuitos», «corto circuito»
- `covenin`: «Comisión Venezolana de Normas Industriales»
- `covenin-2237-89`: «COVENIN 2237»
- `covenin-2249-93`: «COVENIN 2249»
- `criterio-de-severidad`: «criterios de severidad»
- `cuadro-de-cargas`: «cuadros de cargas», «planilla de cargas», «tabla de cargas»
- `curva-b`: «curva tipo B», «curva de disparo B»
- `curva-c`: «curva tipo C», «curva de disparo C»
- `curva-d`: «curva tipo D», «curva de disparo D»
- `curva-par-velocidad`: «curva par–velocidad», «curvas par-velocidad»
- `curva-tiempo-corriente`: «curvas tiempo-corriente», «curva de disparo», «curvas de disparo»
- `declaracion-de-accidente`: «declaración del accidente», «declaraciones de accidentes»
- `delegado-de-prevencion`: «delegados de prevención», «delegada de prevención»
- `delta-abierto`: «conexión delta abierto», «triángulo abierto», «conexión en V»
- `delta-t`: «ΔT»
- `demanda-electrica`: «demanda de potencia»
- `desbalance-de-tension`: «desequilibrio de tensión», «desbalance de tensiones», «asimetría de tensión»
- `desclasificacion`: «derrateo»
- `desfibrilador-externo-automatico`: «desfibriladores externos automáticos»
- `designacion-de-referencia`: «designaciones de referencia»
- `deslizamiento`: «resbalamiento»
- `detector-de-tension-sin-contacto`: «detectores de tensión sin contacto», «detector sin contacto»
- `devanado-auxiliar`: «devanado de arranque», «bobina de arranque»
- `devanado-primario`: «devanados primarios», «bobinado primario»
- `devanado-principal`: «devanado de marcha», «devanado de trabajo»
- `devanado-secundario`: «devanados secundarios», «bobinado secundario»
- `diagnostico-de-fallas`: «detección de fallas», «localización de fallas», «búsqueda de fallas»
- `diametro-comercial`: «diámetros comerciales», «tamaño comercial»
- `directorio-de-circuitos`: «directorios de circuitos»
- `disparo-magnetico`: «disparador magnético», «protección magnética», «disparo instantáneo»
- `disparo-termico`: «disparador térmico»
- `dispositivo-de-proteccion-contra-sobretensiones`: «SPD», «supresor de picos», «protector contra sobretensiones»
- `distorsion-armonica-total`: «THDv», «THDi»
- `divisor-de-corriente`: «divisores de corriente»
- `divisor-de-tension`: «divisores de tensión», «divisor de voltaje»
- `efecto-joule`: «calentamiento por efecto Joule»
- `eficiencia`: «eficiencias»
- `electrocucion`: «electrocuciones»
- `electrodo-de-puesta-a-tierra`: «electrodos de puesta a tierra»
- `electrodo-suplementario`: «electrodos suplementarios»
- `electroiman`: «electroimanes»
- `emt`: «tubería EMT», «tubo EMT»
- `enclavamiento-electrico`: «enclavamientos eléctricos»
- `enclavamiento-mecanico`: «enclavamientos mecánicos»
- `enclavamiento-por-pulsadores`: «enclavamientos por pulsadores»
- `energia-almacenada`: «energías almacenadas», «energía residual»
- `energizacion-inversa`: «alimentación inversa», «backfeed»
- `entradas-y-salidas-del-plc`: «I/O»
- `equipo-de-proteccion-personal`: «equipos de protección personal», «equipo de protección individual»
- `escalera-de-fibra-de-vidrio`: «escaleras de fibra de vidrio», «escalera dieléctrica»
- `espacio-confinado`: «espacios confinados»
- `espacio-de-trabajo`: «espacios de trabajo», «espacio de trabajo libre»
- `espejo-de-contactos`: «tabla de contactos», «réplica de contactos»
- `espira-de-sombra`: «espiras de sombra», «anillo de sombra», «anillos de sombra»
- `esquema-desarrollado`: «esquemas desarrollados», «diagrama desarrollado»
- `esquema-multifilar`: «esquemas multifilares», «diagrama multifilar», «diagramas multifilares»
- `esquema-unifilar`: «esquemas unifilares», «diagrama unifilar», «diagramas unifilares»
- `estator`: «estatores»
- `estres-termico`: «estrés por calor»
- `explosion-de-arco`: «arc blast», «onda de presión del arco»
- `exposicion-al-ruido`: «ruido ocupacional»
- `extintor-de-dioxido-de-carbono`: «extintor de CO2», «extintor de CO₂», «extintores de dióxido de carbono»
- `extintor-de-polvo-quimico-seco`: «extintor PQS», «extintores de polvo químico seco»
- `factor-de-ajuste-por-agrupamiento`: «factor de agrupamiento», «factores de ajuste», «ajuste por agrupamiento»
- `factor-de-correccion-por-temperatura-ambiente`: «factor de corrección por temperatura», «factores de corrección por temperatura», «corrección por temperatura ambiente»
- `factor-de-potencia`: «factores de potencia»
- `factor-de-potencia-de-desplazamiento`: «cos φ», «coseno de fi», «coseno phi»
- `falla-a-tierra`: «fallas a tierra», «defecto a tierra»
- `fase`: «fases»
- `fibrilacion-ventricular`: «fibrilación»
- `filtro-de-armonicos`: «filtros de armónicos», «filtro armónico»
- `final-de-carrera`: «finales de carrera», «interruptor de fin de carrera»
- `fondonorma`: «Fondo para la Normalización y Certificación de la Calidad»
- `frecuencia`: «frecuencias»
- `frenado-por-contracorriente`: «inversión directa», «plugging»
- `frontera-de-aproximacion-limitada`: «frontera limitada»
- `frontera-de-aproximacion-restringida`: «frontera restringida»
- `frontera-de-relampago-de-arco`: «frontera de arco eléctrico», «frontera de protección contra arco»
- `fuego-clase-c`: «incendio clase C», «fuego eléctrico», «incendio eléctrico», «incendios eléctricos»
- `fusible`: «fusibles»
- `fusible-am`: «fusibles aM»
- `fusible-clase-j`: «fusibles clase J»
- `fusible-clase-rk5`: «fusibles clase RK5»
- `fusible-gg`: «fusibles gG»
- `fusible-hrc`: «fusibles HRC»
- `generador-sincrono`: «generadores síncronos», «generador sincrónico», «alternador», «alternadores»
- `grado-de-proteccion-ip`: «código IP», «grado IP», «índice de protección IP»
- `grupo-electrogeno`: «grupos electrógenos», «planta eléctrica», «plantas eléctricas»
- `guante-dielectrico`: «guantes dieléctricos», «guante aislante», «guantes aislantes»
- `guardamotor`: «guardamotores», «interruptor guardamotor», «disyuntor de motor»
- `herramienta-aislada`: «herramientas aisladas»
- `hexafluoruro-de-azufre`: «SF₆»
- `higiene-ocupacional`: «higiene industrial»
- `hueco-de-tension`: «huecos de tensión», «caída momentánea de tensión»
- `iec`: «Comisión Electrotécnica Internacional»
- `iec-60617`: «DIN EN 60617», «simbología IEC 60617»
- `igbt`: «transistor IGBT», «transistores IGBT»
- `iluminancia`: «nivel de iluminación», «niveles de iluminación»
- `imc`: «tubería IMC», «tubo IMC»
- `impedancia`: «impedancias»
- `impedancia-porcentual`: «%Z», «Z%», «impedancia de cortocircuito»
- `indice-de-polarizacion`: «índices de polarización»
- `inductancia`: «inductancias»
- `inpsasel`: «Instituto Nacional de Prevención, Salud y Seguridad Laborales»
- `interrupcion-del-suministro`: «corte de energía», «cortes de energía», «apagón», «apagones»
- `interruptor-automatico`: «interruptores automáticos», «breaker», «breakers», «disyuntor», «interruptor termomagnético»
- `interruptor-centrifugo`: «interruptores centrífugos», «switch centrífugo»
- `interruptor-de-circuito-por-falla-a-tierra`: «interruptor GFCI», «interruptores GFCI»
- `interruptor-de-circuito-por-falla-de-arco`: «interruptor AFCI», «interruptores AFCI»
- `interruptor-de-flotador`: «interruptores de flotador», «pera de nivel»
- `interruptor-de-transferencia`: «interruptores de transferencia»
- `interruptor-de-transferencia-automatica`: «transferencia automática»
- `interruptor-diferencial`: «interruptores diferenciales», «interruptor diferencial residual», «dispositivo diferencial residual»
- `interruptor-principal`: «interruptores principales», «interruptor general»
- `inversion-de-giro`: «inversión del sentido de giro», «cambio de sentido de giro»
- `inversor`: «inversores»
- `inversor-aislado`: «inversores aislados», «inversor off-grid», «inversor autónomo»
- `inversor-de-conexion-a-red`: «inversores de conexión a red», «inversor on-grid»
- `inversor-hibrido`: «inversores híbridos»
- `jerarquia-de-controles`: «jerarquía de control»
- `kcmil`: «MCM»
- `kilovatio-hora`: «kilovatios-hora», «kilovatio hora», «kWh»
- `lampara-de-senalizacion`: «lámparas de señalización», «lámpara piloto», «luz piloto»
- `lazo-de-corriente-de-4-20-ma`: «4-20 mA», «4–20 mA», «señal de 4-20 mA»
- `lenguaje-ladder`: «ladder», «diagrama de contactos», «lenguaje de contactos»
- `letra-de-codigo`: «letra código», «letras de código»
- `letra-de-diseno`: «letras de diseño», «letra de diseño NEMA»
- `ley-de-faraday`: «ley de inducción de Faraday»
- `logica-a-prueba-de-fallas`: «a prueba de fallas», «fail-safe»
- `logica-o`: «función OR», «lógica OR»
- `logica-y`: «función AND», «lógica AND»
- `longitud-en-un-solo-sentido`: «longitud de un solo sentido», «distancia en un solo sentido»
- `lopcymat`: «Ley Orgánica de Prevención, Condiciones y Medio Ambiente de Trabajo»
- `luxometro`: «luxómetros»
- `malla`: «mallas»
- `mando-a-dos-hilos`: «mando de 2 hilos», «control a dos hilos», «control de 2 hilos»
- `mando-a-tres-hilos`: «mando de 3 hilos», «control a tres hilos», «control de 3 hilos»
- `mando-desde-varios-puntos`: «mando desde varios lugares», «mando multipunto», «control desde varios puntos»
- `mantenimiento-predictivo`: «mantenimiento basado en condición»
- `marcacion-de-terminales-del-motor`: «marcado de terminales del motor», «marcación de las puntas del motor»
- `marcha-por-impulsos`: «marcha a impulsos», «mando por impulsos», «jog»
- `medidor-de-energia`: «medidores de energía», «medidor de consumo», «contador de energía», «medidor de luz»
- `medio-de-desconexion`: «medios de desconexión»
- `megohmetro`: «megóhmetros», «megohmímetro»
- `metodo-de-caida-de-potencial`: «método de los tres puntos», «método de 3 puntos»
- `metodo-de-los-dos-vatimetros`: «método de dos vatímetros», «método de Aron»
- `metodo-de-wenner`: «método Wenner»
- `metodologia-5s`: «método de las 5S»
- `modo-de-baja-impedancia`: «modo LoZ»
- `modulo-fotovoltaico`: «módulos fotovoltaicos», «panel fotovoltaico», «paneles fotovoltaicos», «panel solar», «paneles solares»
- `motor-de-12-puntas`: «motor de doce puntas», «12 puntas»
- `motor-de-6-puntas`: «motor de seis puntas», «6 puntas»
- `motor-de-9-puntas`: «motor de nueve puntas», «9 puntas»
- `motor-de-capacitor-permanente`: «motor PSC», «motores de capacitor permanente»
- `motor-de-fase-partida`: «motores de fase partida»
- `motor-de-induccion`: «motores de inducción», «motor asíncrono», «motores asíncronos»
- `motor-monofasico`: «motores monofásicos»
- `multimetro`: «multímetros», «tester», «polímetro»
- `nec`: «NFPA 70»
- `nema-premium`: «eficiencia NEMA Premium»
- `nfpa-70e`: «NFPA 70E-2024»
- `nodo`: «nodos»
- `nota-informativa`: «notas informativas»
- `notificacion-de-riesgos`: «notificación de riesgo», «notificaciones de riesgos»
- `nt-04-2023`: «NT-04», «Norma Técnica NT-04-2023»
- `ntf-391`: «NTF 391:2011»
- `ntf-398`: «NTF 398:2011»
- `ntf-599`: «NTF 599:2013»
- `nucleo-laminado`: «núcleos laminados», «núcleo de chapas»
- `numeracion-de-bornes`: «marcado de bornes», «marcación de bornes»
- `numeracion-de-conductores`: «numeración de cables», «marcado de conductores»
- `nvf-187`: «NVF 187:2003»
- `nvf-734`: «NVF 734:2004»
- `ohmetro`: «óhmetros», «ohmímetro»
- `onda-senoidal`: «ondas senoidales», «senoide», «onda sinusoidal», «sinusoide»
- `par-de-apriete`: «pares de apriete», «torque de apriete»
- `par-de-arranque`: «torque de arranque», «par de rotor bloqueado»
- `par-de-polos`: «pares de polos»
- `par-motor`: «par del motor», «torque del motor»
- `parada-de-emergencia`: «paro de emergencia», «función de parada de emergencia»
- `perdida-de-fase`: «pérdidas de fase», «falta de fase», «pérdida de una fase»
- `perdidas-en-el-cobre`: «pérdidas en los devanados», «pérdidas con carga»
- `perdidas-en-el-hierro`: «pérdidas en el núcleo», «pérdidas de vacío»
- `periodo`: «períodos»
- `permiso-de-trabajo`: «permisos de trabajo»
- `permiso-de-trabajo-energizado`: «permiso para trabajo energizado», «permiso de trabajo en tensión»
- `persona-calificada`: «personas calificadas», «personal calificado», «trabajador calificado»
- `pertiga-de-rescate`: «gancho aislante», «gancho de rescate»
- `pinza-amperimetrica`: «pinzas amperimétricas», «amperímetro de gancho», «amperímetro de pinza»
- `pinza-de-bloqueo-multiple`: «pinzas de bloqueo múltiple», «pinza multibloqueo»
- `pinza-de-fuga`: «pinzas de fuga», «pinza de corriente de fuga»
- `placa-de-datos`: «placas de datos», «placa de características»
- `plan-de-emergencia`: «planes de emergencia»
- `porcentaje-de-llenado`: «llenado de tubería», «factor de llenado», «porcentaje de ocupación»
- `potencia-activa`: «potencia real»
- `potencia-de-reserva`: «potencia standby», «régimen de reserva»
- `potencia-principal`: «potencia prime»
- `presostato`: «presostatos», «interruptor de presión»
- `primera-ley-de-kirchhoff`: «ley de corrientes de Kirchhoff», «ley de nodos»
- `primeros-auxilios`: «primer auxilio»
- `probador-de-tension`: «probadores de tensión», «comprobador de tensión», «detector de tensión bipolar»
- `programa-de-seguridad-y-salud-en-el-trabajo`: «programa de SST», «programas de SST», «programas de seguridad y salud en el trabajo»
- `proteccion-contra-cortocircuito-y-falla-a-tierra`: «protección de cortocircuito y falla a tierra»
- `proteccion-contra-sobrecarga-del-motor`: «protección de sobrecarga del motor», «protección contra sobrecarga de motores»
- `proteccion-por-falta-de-tension`: «liberación por falta de tensión», «desconexión por falta de tensión»
- `protector-de-voltaje`: «protectores de voltaje», «protector de tensión»
- `protector-termico`: «protector térmico incorporado», «protector térmico interno»
- `prueba-de-continuidad`: «pruebas de continuidad», «medición de continuidad»
- `prueba-de-diodos`: «prueba de diodo», «modo diodo»
- `prueba-vivo-muerto-vivo`: «vivo-muerto-vivo», «prueba vivo–muerto–vivo»
- `puente-de-union-principal`: «puente principal de unión»
- `puesta-a-tierra`: «puestas a tierra», «sistema de puesta a tierra», «aterramiento»
- `puesta-a-tierra-temporal`: «puesta a tierra provisional», «tierras temporales», «puesta a tierra y en cortocircuito»
- `pulsador`: «pulsadores», «botón pulsador»
- `pulsador-de-parada-de-emergencia`: «pulsador de emergencia», «pulsador de paro de emergencia», «hongo de emergencia», «seta de emergencia»
- `punto-de-anclaje`: «puntos de anclaje»
- `quemadura-electrica`: «quemaduras eléctricas»
- `rampa-de-aceleracion`: «rampas de aceleración», «tiempo de aceleración», «rampa de arranque»
- `rampa-de-desaceleracion`: «rampas de desaceleración», «tiempo de desaceleración»
- `reactancia-capacitiva`: «reactancias capacitivas»
- `reactancia-inductiva`: «reactancias inductivas»
- `reactor-de-linea`: «reactores de línea»
- `rearme-automatico`: «reposición automática»
- `rearme-manual`: «reposición manual»
- `rebobinado`: «rebobinar», «rebobinados»
- `rectificador`: «rectificadores», «etapa rectificadora»
- `regimen-de-servicio`: «regímenes de servicio», «tipo de servicio»
- `regla-4-1`: «regla del 4 a 1»
- `regla-del-62`: «regla del 62%»
- `reglamento-parcial-de-la-lopcymat`: «Reglamento de la LOPCYMAT»
- `relacion-de-transformacion`: «relación de vueltas», «relación de espiras»
- `relampago-de-arco`: «destello de arco», «arc flash»
- `rele-auxiliar`: «relés auxiliares», «relé de control», «contactor auxiliar»
- `rele-de-interfaz`: «relés de interfaz»
- `rele-de-nivel-por-electrodos`: «relé de nivel», «control de nivel por electrodos»
- `rele-de-supervision-de-red`: «relés de supervisión de red», «relé de supervisión de fases», «supervisor de red», «monitor de fases»
- `rele-de-termistor-ptc`: «relés de termistor PTC», «relé PTC», «relé de termistores»
- `rele-termico`: «relés térmicos», «relé térmico de sobrecarga», «relé de sobrecarga», «relés de sobrecarga»
- `resistencia-de-aislamiento`: «resistencias de aislamiento»
- `resistencia-de-puesta-a-tierra`: «resistencia de tierra», «resistencia del electrodo»
- `resistencia-del-cuerpo-humano`: «resistencia del cuerpo», «resistencia corporal»
- `resistencia-electrica`: «resistencias eléctricas»
- `resistencia-equivalente`: «resistencias equivalentes»
- `resistividad`: «resistividad eléctrica»
- `retardo-de-reconexion`: «tiempo de reconexión», «retardo de rearranque», «demora de reconexión»
- `riesgo-electrico`: «riesgos eléctricos»
- `rmc`: «tubería RMC», «tubería metálica rígida»
- `ropa-resistente-al-arco`: «ropa con clasificación de arco», «ropa AR»
- `rotor-bobinado`: «rotores bobinados», «rotor devanado»
- `rotor-jaula-de-ardilla`: «jaula de ardilla», «rotor de jaula»
- `salida-npn`: «NPN»
- `salida-pnp`: «PNP»
- `secuencia-de-fases`: «secuencia de fase», «rotación de fases», «orden de fases»
- `secuencimetro`: «secuencímetros», «indicador de secuencia de fases», «indicador de rotación de fases»
- `segunda-ley-de-kirchhoff`: «ley de tensiones de Kirchhoff», «ley de mallas»
- `seguridad-y-salud-en-el-trabajo`: «seguridad y salud laboral»
- `selectividad`: «coordinación de protecciones», «coordinación selectiva»
- `selector`: «selectores», «selector de posiciones»
- `semiconductor`: «semiconductores», «material semiconductor», «materiales semiconductores»
- `senal-de-riesgo-electrico`: «señales de riesgo eléctrico»
- `senalizacion-de-seguridad`: «señales de seguridad», «señal de seguridad»
- `sensor-de-proximidad`: «sensores de proximidad», «detector de proximidad»
- `sentido-convencional-de-la-corriente`: «sentido convencional»
- `servicio-de-seguridad-y-salud-en-el-trabajo`: «servicio de SST», «servicios de SST», «servicios de seguridad y salud en el trabajo»
- `servicio-s1`: «régimen S1», «servicio continuo S1»
- `sistema-de-alimentacion-ininterrumpida`: «SAI»
- `sistema-de-proteccion-contra-rayos`: «protección contra rayos», «protección atmosférica»
- `sistema-derivado-separadamente`: «sistemas derivados separadamente», «sistema derivado independiente»
- `sistema-fotovoltaico`: «sistemas fotovoltaicos», «sistema solar fotovoltaico»
- `sistema-hidroneumatico`: «sistemas hidroneumáticos», «hidroneumático», «equipo hidroneumático»
- `sistema-monofasico-trifilar`: «monofásico trifilar», «sistema 120/240 V»
- `sistema-trifasico`: «sistemas trifásicos», «red trifásica»
- `sobrecarga`: «sobrecargas»
- `sobrecorriente`: «sobrecorrientes»
- `sobretension`: «sobretensiones»
- `subtablero`: «subtableros»
- `tablero`: «tableros», «tablero eléctrico», «tableros eléctricos»
- `tamano-normalizado`: «tamaños normalizados», «valores normalizados de protección»
- `tarjeta-de-peligro`: «tarjetas de peligro», «tarjeta de bloqueo», «etiqueta de peligro»
- `telurometro`: «telurómetros», «medidor de puesta a tierra»
- `telurometro-de-pinza`: «telurómetros de pinza», «pinza telurométrica»
- `temperatura-nominal-de-los-terminales`: «temperatura nominal de las terminales»
- `temperatura-nominal-del-aislamiento`: «temperatura máxima del aislamiento», «temperatura nominal del conductor»
- `temperatura-reflejada`: «temperatura aparente reflejada»
- `temporizador`: «temporizadores», «relé temporizado», «relé de tiempo»
- `temporizador-a-la-conexion`: «temporizador ON-delay», «retardo a la conexión», «temporizador al trabajo», «temporizador TON»
- `temporizador-a-la-desconexion`: «temporizador OFF-delay», «retardo a la desconexión», «temporizador al reposo»
- `tension`: «tensión eléctrica», «tensiones», «diferencia de potencial», «voltaje»
- `tension-de-contacto`: «tensiones de contacto», «tensión de toque»
- `tension-de-fase`: «tensiones de fase»
- `tension-de-linea`: «tensión entre líneas», «tensión línea-línea», «tensión compuesta», «tensión entre fases», «tensión fase-fase»
- `tension-fantasma`: «tensiones fantasma», «voltaje fantasma»
- `tension-fase-neutro`: «tensiones fase-neutro», «tensión línea-neutro», «tensión simple»
- `tension-normalizada`: «tensiones normalizadas»
- `termografia-infrarroja`: «termografía», «inspección termográfica»
- `thhn`: «cable THHN», «conductor THHN»
- `thw`: «cable THW», «conductor THW»
- `thwn`: «cable THWN», «conductor THWN»
- `thwn-2`: «cable THWN-2», «conductor THWN-2»
- `tiristor`: «tiristores»
- `tomacorriente`: «tomacorrientes», «toma de corriente»
- `trabajo-en-altura`: «trabajos en altura»
- `trabajo-en-tension`: «trabajos en tensión», «trabajo con tensión», «trabajo energizado»
- `transformador`: «transformadores»
- `transformador-de-control`: «transformadores de control», «transformador de mando»
- `transformador-de-corriente`: «transformadores de corriente»
- `transformador-de-distribucion`: «transformadores de distribución»
- `transitorio`: «transitorios», «sobretensión transitoria», «sobretensiones transitorias»
- `trayectoria-de-la-corriente-de-falla`: «trayectoria efectiva de la corriente de falla», «retorno de la corriente de falla»
- `triangulo-de-impedancias`: «triángulo de impedancia»
- `triangulo-de-potencias`: «triángulo de potencia»
- `ttu`: «cable TTU», «conductor TTU»
- `tuberia-de-pvc`: «tuberías de PVC», «tubería PVC», «tubo de PVC», «tubos de PVC»
- `tuberia-flexible`: «tuberías flexibles», «tubo flexible», «tubos flexibles»
- `union-equipotencial`: «conexión equipotencial», «equipotencialidad»
- `valor-eficaz`: «valores eficaces», «valor RMS», «RMS»
- `valor-pico`: «valor de pico», «valores pico»
- `valor-pico-a-pico`: «valor de pico a pico», «valores pico a pico»
- `variador-de-frecuencia`: «variadores de frecuencia», «variador de velocidad», «convertidor de frecuencia»
- `varilla-de-puesta-a-tierra`: «varillas de puesta a tierra», «varilla de tierra»
- `vatimetro`: «vatímetros», «wattímetro»
- `velocidad-sincronica`: «velocidad de sincronismo», «velocidad síncrona»
- `ven-911`: «911»
- `ventana-infrarroja`: «ventanas infrarrojas»
- `verdadero-valor-eficaz`: «true RMS»
- `verificacion-de-ausencia-de-tension`: «comprobación de ausencia de tensión»
- `via`: «vías»
- `voltimetro`: «voltímetros»
- `xhhw`: «cable XHHW», «conductor XHHW»
- `xhhw-2`: «cable XHHW-2», «conductor XHHW-2»

## Entradas añadidas tras la cosecha de las lecciones (176)

Términos que las lecciones propusieron en `terminos-propuestos.yaml` y que no estaban en la semilla. Están en `estado: generado`. Total actual del glosario: **680** (504 de la semilla + 176). Por categoría: control 28 · fundamentos 28 · instalaciones 31 · maquinas 28 · medicion 36 · normativa 4 · seguridad 20 · siglas 1.

Descartados o fusionados: `corriente-de-cortocircuito-disponible`, `asimetria-de-tension` y `temporizador-ton` (ya son sinónimos de `corriente-de-cortocircuito`, `desbalance-de-tension` y `temporizador-a-la-conexion`); `realimentacion` (slug renombrado a `energizacion-inversa`); `envolvente-tefc` (fusionado con `motor-cerrado-con-ventilacion-exterior`, sigla TEFC).

| slug | término | sigla | categoría | lección |
|---|---|---|---|---|
| `apertura-positiva` | apertura positiva | — | control | M5-L01 |
| `armadura-del-electroiman` | armadura | — | control | M1-L05 |
| `autoexcitacion-del-motor` | autoexcitación del motor | — | maquinas | M1-L08 |
| `banco-desintonizado` | banco desintonizado | — | fundamentos | M1-L08 |
| `barrera-tactil` | barrera táctil | — | medicion | M2-L03 |
| `bobina-de-rogowski` | bobina de Rogowski | — | medicion | M2-L04 |
| `borne-de-guarda` | borne de guarda | — | medicion | M2-L05 |
| `bornera-de-prueba` | bornera de prueba | — | medicion | M2-L04 |
| `cabeza-de-acometida` | cabeza de acometida | — | instalaciones | M3-L03 |
| `cadena-de-supervivencia` | cadena de supervivencia | — | seguridad | M6-L09 |
| `cadena-fotovoltaica` | cadena fotovoltaica | — | maquinas | M4-L09 |
| `camara-de-extincion` | cámara de extinción | — | instalaciones | M3-L07 |
| `carcasa-del-motor` | carcasa del motor | — | maquinas | M4-L04 |
| `carga-continua` | carga continua | — | instalaciones | M3-L01 |
| `carga-equilibrada` | carga equilibrada | — | fundamentos | M1-L09 |
| `carga-instalada` | carga instalada | — | instalaciones | M3-L02 |
| `carga-resistiva` | carga resistiva | — | fundamentos | M1-L02 |
| `casco-clase-e` | casco clase E | — | seguridad | M6-L05 |
| `centro-de-control-de-motores` | centro de control de motores | CCM | instalaciones | M2-L01 |
| `cifra-de-orden` | cifra de orden | — | control | M5-L01 |
| `circuito-cerrado` | circuito cerrado | — | fundamentos | M1-L01 |
| `circuito-mixto` | circuito mixto | — | fundamentos | M1-L03 |
| `codelectra` | CODELECTRA | — | siglas | M3-L01 |
| `coeficiente-de-temperatura-de-la-resistencia` | coeficiente de temperatura de la resistencia | — | fundamentos | M1-L01 |
| `componente-de-secuencia-inversa` | componente de secuencia inversa | — | medicion | M2-L03 |
| `compresor-hermetico` | compresor hermético | — | maquinas | M4-L07 |
| `conato-de-incendio` | conato de incendio | — | seguridad | M6-L09 |
| `consumo-de-la-bobina` | consumo de la bobina | — | control | M1-L07 |
| `contacto-temporizado` | contacto temporizado | — | control | M5-L02 |
| `contactor-de-salida` | contactor de salida | — | control | M5-L08 |
| `corriente-de-absorcion` | corriente de absorción | — | medicion | M2-L05 |
| `corriente-de-carga-capacitiva` | corriente de carga capacitiva | — | medicion | M2-L05 |
| `corriente-de-excitacion` | corriente de excitación | — | maquinas | M4-L01 |
| `corriente-presunta` | corriente presunta | — | instalaciones | M3-L07 |
| `corrientes-en-rodamientos` | corrientes en rodamientos | — | maquinas | M5-L08 |
| `costo-del-ciclo-de-vida` | costo del ciclo de vida | — | maquinas | M4-L06 |
| `cuerpo-de-conduit` | cuerpo de conduit | — | instalaciones | M3-L06 |
| `delegados-de-prevencion-escala` | escala de delegados de prevención | — | seguridad | M6-L02 |
| `derivacion-del-transformador` | derivación del transformador | — | maquinas | M4-L01 |
| `desbalance-de-corriente` | desbalance de corriente | — | medicion | M2-L03 |
| `descargador-de-sobretensiones` | descargador de sobretensiones | — | instalaciones | M3-L08 |
| `diagrama-de-escalera` | diagrama de escalera | — | control | M5-L01 |
| `diagrama-fasorial` | diagrama fasorial | — | fundamentos | M2-L04 |
| `dielectrico` | dieléctrico | — | fundamentos | M1-L07 |
| `disparo-intempestivo` | disparo intempestivo | — | instalaciones | M3-L08 |
| `distancia-de-deteccion` | distancia de detección | — | control | M5-L07 |
| `distancia-de-trabajo` | distancia de trabajo | — | seguridad | M6-L06 |
| `distancia-libre-de-caida` | distancia libre de caída | — | seguridad | M6-L07 |
| `dosis-de-ruido` | dosis de ruido | — | seguridad | M6-L08 |
| `durabilidad-electrica` | durabilidad eléctrica | — | control | M5-L02 |
| `durabilidad-mecanica` | durabilidad mecánica | — | control | M5-L02 |
| `electrodo-auxiliar` | electrodo auxiliar | — | instalaciones | M3-L09 |
| `electrodo-empotrado-en-concreto` | electrodo empotrado en concreto | — | instalaciones | M3-L09 |
| `electron-libre` | electrón libre | — | fundamentos | M1-L01 |
| `energia-reactiva` | energía reactiva | — | fundamentos | M1-L08 |
| `entrada-analogica` | entrada analógica | — | control | M5-L08 |
| `entrehierro` | entrehierro | — | fundamentos | M1-L05 |
| `equipo-de-acometida` | equipo de acometida | — | instalaciones | M3-L03 |
| `estacion-de-mando` | estación de mando | — | control | M5-L04 |
| `excepcion` | excepción | — | normativa | M3-L01 |
| `excitatriz` | excitatriz | — | maquinas | — |
| `factor-de-cresta` | factor de cresta | — | medicion | M2-L02 |
| `factor-de-demanda` | factor de demanda | — | instalaciones | M3-L02 |
| `factor-de-multiplicacion` | factor de multiplicación | — | medicion | M2-L04 |
| `factor-de-transmision` | factor de transmisión | — | medicion | M2-L07 |
| `faradio` | faradio | — | fundamentos | M1-L07 |
| `fasor` | fasor | — | fundamentos | M1-L06 |
| `ficha-de-datos-de-seguridad` | ficha de datos de seguridad | — | seguridad | M6-L08 |
| `final-de-sobrerrecorrido` | final de sobrerrecorrido | — | control | M5-L05 |
| `fluctuacion-de-tension` | fluctuación de tensión | — | medicion | M2-L08 |
| `frecuencia-angular` | frecuencia angular | — | fundamentos | M1-L06 |
| `frecuencia-del-rotor` | frecuencia del rotor | — | maquinas | M4-L03 |
| `frente-muerto` | frente muerto | — | instalaciones | M3-L03 |
| `fuente-de-prueba` | fuente de prueba | — | medicion | M2-L01 |
| `fundamental` | fundamental | — | medicion | M2-L08 |
| `fusible-limitador-de-corriente` | fusible limitador de corriente | — | instalaciones | M3-L07 |
| `gobernador` | gobernador | — | maquinas | — |
| `grado-electrico` | grado eléctrico | — | fundamentos | M1-L06 |
| `henrio` | henrio | — | fundamentos | M1-L07 |
| `histeresis` | histéresis | — | control | M5-L07 |
| `iec-61243-3` | IEC 61243-3 | — | normativa | M2-L01 |
| `imagen-de-proceso` | imagen de proceso | — | control | M5-L09 |
| `impedancia-de-entrada` | impedancia de entrada | — | medicion | M2-L02 |
| `intento-de-arranque` | intento de arranque | — | seguridad | M6-L04 |
| `inventario-de-energias` | inventario de energías | — | seguridad | M6-L04 |
| `io-link` | IO-Link | — | control | M5-L07 |
| `junta-de-expansion` | junta de expansión | — | instalaciones | M3-L06 |
| `lesion-secundaria` | lesión secundaria | — | seguridad | M6-L01 |
| `limite-de-corriente` | límite de corriente | — | control | M5-L08 |
| `limite-inferior-de-explosividad` | límite inferior de explosividad | — | seguridad | M6-L07 |
| `llenado-de-cajas` | llenado de cajas | — | instalaciones | M3-L06 |
| `lugar-mojado` | lugar mojado | — | instalaciones | M3-L06 |
| `media-tension` | media tensión | — | instalaciones | M1-L09 |
| `meseta-de-la-curva-de-potencial` | meseta de la curva de potencial | — | medicion | M2-L06 |
| `metodo-selectivo` | método selectivo | — | medicion | M2-L06 |
| `monoxido-de-carbono` | monóxido de carbono | CO | seguridad | — |
| `motor-cerrado-con-ventilacion-exterior` | motor cerrado con ventilación exterior | TEFC | maquinas | M4-L03 |
| `motor-de-arranque-por-capacitor` | motor de arranque por capacitor | — | maquinas | M4-L07 |
| `motor-de-capacitor-de-dos-valores` | motor de capacitor de dos valores | — | maquinas | M4-L07 |
| `motor-sobredimensionado` | motor sobredimensionado | — | maquinas | M4-L06 |
| `motor-universal` | motor universal | — | maquinas | M1-L05 |
| `multimetro-de-respuesta-promedio` | multímetro de respuesta promedio | — | medicion | M1-L06 |
| `neutro-abierto` | neutro abierto | — | instalaciones | M1-L09 |
| `nivel-basico-de-aislamiento-al-impulso` | nivel básico de aislamiento al impulso | NBI | maquinas | M4-L01 |
| `nivel-de-proteccion` | nivel de protección | — | instalaciones | M3-L08 |
| `osciloscopio` | osciloscopio | — | medicion | M1-L06 |
| `par-maximo` | par máximo | — | maquinas | M4-L03 |
| `paro-prioritario` | paro prioritario | — | control | M5-L04 |
| `pausa-de-conmutacion` | pausa de conmutación | — | control | M5-L06 |
| `perdidas-adicionales-con-carga` | pérdidas adicionales con carga | — | maquinas | M4-L06 |
| `permiso-de-entrada` | permiso de entrada | — | seguridad | M6-L07 |
| `persona-autorizada` | persona autorizada | — | seguridad | M6-L04 |
| `persona-no-calificada` | persona no calificada | — | seguridad | M6-L06 |
| `pica-de-prueba` | pica de prueba | — | medicion | M2-L06 |
| `pinza-vatimetrica` | pinza vatimétrica | — | medicion | M2-L04 |
| `plano-de-planta` | plano de planta | — | instalaciones | M3-L02 |
| `potencial-electrico` | potencial eléctrico | — | fundamentos | M1-L04 |
| `proteccion-antiisla` | protección antiisla | — | maquinas | M4-L09 |
| `protector-de-cuero` | protector de cuero | — | seguridad | M6-L05 |
| `protector-de-dedos` | protector de dedos | — | medicion | M2-L01 |
| `prueba-de-aire` | prueba de aire | — | seguridad | M6-L05 |
| `prueba-puntual` | prueba puntual | — | medicion | M2-L05 |
| `puente-de-union-del-sistema` | puente de unión del sistema | — | instalaciones | M3-L09 |
| `punta-de-prueba` | punta de prueba | — | medicion | M2-L01 |
| `punto-caliente` | punto caliente | — | medicion | M2-L07 |
| `punto-de-acoplamiento-comun` | punto de acoplamiento común | PCC | medicion | M2-L08 |
| `punto-de-entrega` | punto de entrega | — | instalaciones | M3-L01 |
| `punto-de-halado` | punto de halado | — | instalaciones | M3-L06 |
| `punto-de-prueba` | punto de prueba | — | medicion | M1-L04 |
| `punto-de-rocio` | punto de rocío | — | medicion | M2-L05 |
| `rama` | rama | — | fundamentos | M1-L04 |
| `reactancia` | reactancia | — | fundamentos | M1-L07 |
| `reactancia-transitoria` | reactancia transitoria | — | maquinas | — |
| `regla-obligatoria` | regla obligatoria | — | normativa | M3-L01 |
| `regla-permisiva` | regla permisiva | — | normativa | M3-L01 |
| `rele-de-arranque` | relé de arranque | — | maquinas | M4-L07 |
| `rele-electronico-de-sobrecarga` | relé electrónico de sobrecarga | — | control | M5-L03 |
| `rendimiento-del-transformador` | rendimiento del transformador | — | maquinas | M4-L01 |
| `resistencia-anticondensacion` | resistencia anticondensación | — | maquinas | M2-L05 |
| `resistencia-de-contacto` | resistencia de contacto | — | fundamentos | M2-L07 |
| `resistencia-de-descarga` | resistencia de descarga | — | instalaciones | M1-L08 |
| `resistencia-de-frenado` | resistencia de frenado | — | control | M5-L08 |
| `salida` | salida | — | instalaciones | M3-L02 |
| `santamaria` | santamaría | — | control | M5-L05 |
| `seccion-transversal` | sección transversal | — | fundamentos | M1-L01 |
| `seccionador` | seccionador | — | instalaciones | M6-L03 |
| `seguidor-del-punto-de-maxima-potencia` | seguidor del punto de máxima potencia | MPPT | maquinas | M4-L09 |
| `seguridad-positiva` | seguridad positiva | — | control | M5-L03 |
| `semiciclo` | semiciclo | — | fundamentos | M1-L06 |
| `sensor-de-dos-hilos` | sensor de dos hilos | — | control | M5-L07 |
| `separador-de-linea` | separador de línea | — | medicion | M2-L03 |
| `shunt` | shunt | — | medicion | M2-L02 |
| `sistema-de-electrodos-de-puesta-a-tierra` | sistema de electrodos de puesta a tierra | — | instalaciones | M3-L09 |
| `sistema-de-gestion-de-baterias` | sistema de gestión de baterías | BMS | maquinas | M4-L09 |
| `sobrecompensacion` | sobrecompensación | — | fundamentos | M1-L08 |
| `subtension` | subtensión | — | medicion | M2-L08 |
| `supresor-de-bobina` | supresor de bobina | — | control | M1-L05 |
| `temperatura-ambiente-de-placa` | temperatura ambiente de placa | — | maquinas | M4-L04 |
| `temporizador-multifuncion` | temporizador multifunción | — | control | M5-L02 |
| `tension-de-impulso` | tensión de impulso | — | medicion | M2-L01 |
| `tension-inducida` | tensión inducida | — | fundamentos | M1-L05 |
| `tension-nominal` | tensión nominal | — | fundamentos | M1-L09 |
| `termograma` | termograma | — | medicion | M2-L07 |
| `tierra-remota` | tierra remota | — | medicion | M2-L06 |
| `tipo-de-gabinete-nema` | tipo de gabinete NEMA | — | instalaciones | M3-L03 |
| `toma-central` | toma central | — | maquinas | M1-L09 |
| `transformador-de-potencial` | transformador de potencial | TP | medicion | M2-L04 |
| `transicion-cerrada` | transición cerrada | — | control | M5-L06 |
| `valor-instantaneo` | valor instantáneo | — | fundamentos | M1-L06 |
| `valor-nominal` | valor nominal | — | fundamentos | M1-L02 |
| `variable-remanente` | variable remanente | — | control | M5-L09 |
| `varistor` | varistor | MOV | instalaciones | M3-L08 |
| `vatio` | vatio | — | fundamentos | M1-L02 |
| `vigia-de-espacio-confinado` | vigía de espacio confinado | — | seguridad | M6-L07 |
| `zona-de-influencia` | zona de influencia | — | medicion | M2-L06 |
| `zonas-tiempo-corriente` | zonas tiempo/corriente | — | seguridad | M6-L01 |
