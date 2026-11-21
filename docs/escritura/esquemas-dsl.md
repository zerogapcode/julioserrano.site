# Esquemas de mando y potencia: guía del lenguaje ```esquema```

Los esquemas de mando no se dibujan a mano. Escribes un texto corto que dice qué aparatos hay y
cómo se conectan, y el sitio genera el dibujo IEC 60617 (DIN EN 60617), la descripción accesible,
la tabla de referencias cruzadas y el circuito de potencia. El mismo texto alimenta el simulador,
las preguntas «encontrar-falla» y el multímetro virtual, así que las designaciones y los bornes
tienen que ser los reales.

Esta guía la mantiene el responsable del lenguaje de esquemas. Si algo no se puede expresar,
pídelo; no lo resuelvas con un dibujo hecho a mano.

---

## 1. Dónde se usa

| Lugar | Cómo se escribe |
|---|---|
| Lección, práctica, ficha | Bloque de código ` ```esquema titulo="…" id="m5-l04-f02" ` … ` ``` ` |
| Lección, con un estado resaltado | `<Esquema codigo={\`…\`} titulo="…" estado={{ pulsados: ['S2'], energizados: ['K1'] }} />` |
| Quiz «encontrar-falla» | Campo `esquema: \|` del `quiz.yaml` (mismo lenguaje) |
| Simulador | Campo `circuito:` del simulador (mismo lenguaje) |

En el bloque, `titulo` es obligatorio en la práctica (es el pie de la figura y el nombre accesible
del SVG; también vale `título="…"`, con tilde) e `id` también (sirve para enlazar la figura y debe
ser único en todo el sitio: `m5-l04-f02` = módulo 5, lección 4, figura 2). Si el bloque no trae
`titulo="…"`, se usa el `titulo:` del propio esquema; si tampoco hay, la figura se llama
«Esquema de mando» y el validador avisa, porque dos figuras con el mismo nombre no se distinguen
con un lector de pantalla.

Para ver el resultado antes de publicar:

```sh
npm run esquema:png -- mi-esquema.esq /tmp/mi-esquema.png
npm run esquema:png -- mi-esquema.esq /tmp/en-marcha.png --estado '{"pulsados":["S2"],"energizados":["K1"]}'
```

Abre el PNG y revisa que se lea bien. El comando también lista los errores y avisos con su línea.

---

## 2. Ejemplo mínimo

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

Se lee así: el mando va a 120 V CA, protegido por el fusible -F3. En la vía 1, la corriente pasa
por el contacto NC 95-96 del relé térmico -F2, el NC 11-12 del pulsador de paro -S1 y, en
paralelo, el NA 13-14 del pulsador de marcha -S2 o el NA 13-14 de autorretención de -K1, hasta la
bobina de -K1. La vía 2 enciende la lámpara verde -H1 con el contacto 43-44 de -K1. La vía 3
enciende la ámbar -H2 cuando dispara -F2. Debajo se dibuja el circuito de potencia del arranque
directo.

---

## 3. Reglas generales

- Una instrucción por línea. Las líneas en blanco no cuentan.
- `#` empieza un comentario hasta el final de la línea (salvo dentro de comillas).
- Las designaciones se escriben **sin guion**: `K1`, `S2`, `H1`. En el dibujo salen como `-K1`.
  Si escribes `-K1` también se acepta. Formato: 1 a 3 letras y 1 a 3 cifras (`K1`, `KM1`, `F21`).
- Mayúsculas, minúsculas y tildes en los tipos dan igual: `relé-térmico` = `rele-termico`.
- El orden de las líneas es libre, salvo que una vía que arranca en un conductor `{n}` debe ir
  después de la vía donde aparece `{n}`.
- Códigos de letra de siempre: -K contactores y relés, -S pulsadores y selectores, -H lámparas y
  bocinas, -F fusibles, térmicos y relés de protección, -Q interruptores, -M motores,
  -T transformadores, -B sensores, flotadores y presostatos.
- Convenciones del sitio: mando a **120 V CA entre L1 y N** (24 V en prácticas de iniciación);
  **-H1 verde = marcha**, **-H2 ámbar = falla**.

---

## 4. Declaraciones: `TAG = tipo …`

Cada aparato que aparece en el esquema se declara una vez:

```
K1 = contactor
K1 = contactor "Línea"            # con rótulo
H1 = lampara verde "Marcha"       # lámpara con color y rótulo
S5 = selector "Automático"
S7 = pulsador "Rearme" retencion  # pulsador con retención mecánica
```

Después del tipo pueden ir, en cualquier orden:

- **Un rótulo entre comillas** (`"Paro"` o `«Paro»`). En pulsadores, selectores, flotadores y
  demás entradas se escribe junto a cada contacto; en bobinas y lámparas, junto a la carga.
- **Un color** (solo lámparas): `verde`, `ámbar` (o `ambar`, `amarillo`), `rojo`, `blanco`, `azul`.
  El color se escribe también como texto en el dibujo: nunca se depende solo del color.
- `retencion` (o `momentaneo`) para cambiar la retención por defecto del tipo.

Los tiempos **no** van en la declaración: se escriben con `retardo:` (sección 9).

### Tipos de dispositivo

| Tipo | Qué es | Contactos válidos | ¿Puede ser carga? |
|---|---|---|---|
| `fusible` | Fusible | ninguno: en una vía se escribe solo `F5` | no |
| `interruptor` | Interruptor automático de un polo | `Q2` solo (el propio interruptor) · auxiliares 13-14 NA, 21-22 NC | no |
| `guardamotor` | Guardamotor (en `potencia:`) | auxiliares 13-14 NA, 21-22 NC · señal 95-96 NC, 97-98 NA | no |
| `rele-termico` | Relé térmico de sobrecarga | **95-96 NC, 97-98 NA** | no |
| `pulsador` | Pulsador (sin retención) | x1-x2 NC, x3-x4 NA (11-12, 13-14, 21-22, 23-24…) | no |
| `pulsador-emergencia` | Seta de emergencia (con retención) | 11-12 NC, 21-22 NC; 13-14 NA para señalización | no |
| `selector` | Selector (con retención) | x1-x2 NC, x3-x4 NA | no |
| `contactor` | Contactor | auxiliares **13-14, 23-24, 33-34, 43-44 NA; 11-12, 21-22, 31-32, 41-42 NC** | sí: bobina A1-A2 |
| `rele` | Relé auxiliar | x1-x2 NC, x3-x4 NA, conmutado 11-12 / 11-14 | sí: bobina A1-A2 |
| `temporizador-on` | Temporizador a la conexión (al trabajo) | **15-16 NC temporizado, 15-18 NA temporizado** (también 25-26/25-28, 55-56, 67-68); instantáneos 11-12, 13-14 | sí: bobina A1-A2 |
| `temporizador-off` | Temporizador a la desconexión (al reposo) | igual que el anterior | sí: bobina A1-A2 |
| `lampara` | Lámpara de señalización | ninguno | sí: X1-X2 |
| `bocina` | Bocina o sirena | ninguno | sí: X1-X2 |
| `rele-supervision` | Relé de supervisión de fases (falta, secuencia, tensión) | **11-14 NA**: cerrado con la red sana, va en serie con el mando · **11-12 NC**: se cierra con falla de red o sin alimentación (señalización) | no |
| `rele-nivel` | Relé de nivel por electrodos | x1-x2 NC, x3-x4 NA, conmutado 11-12 / 11-14 | sí: alimentación A1-A2 |
| `final-de-carrera` | Final de carrera | x1-x2 NC, x3-x4 NA | no |
| `presostato` | Presostato (con retención) | x1-x2 NC, x3-x4 NA | no |
| `flotador` | Interruptor de flotador (con retención) | x1-x2 NC, x3-x4 NA | no |
| `sensor` | Sensor (inductivo, fotoeléctrico…) | x1-x2 NC, x3-x4 NA | no |
| `motor` | Motor | va solo en `potencia:` | no |
| `transformador` | Transformador de mando | va solo en `alimentacion:` | no |

«Con retención» quiere decir que el aparato se queda en la posición en que lo dejas (la seta
hasta que la rearmas, el selector hasta que lo giras, el flotador mientras el tanque esté lleno).

El relé de supervisión de fases es de **seguridad positiva**: su relé de salida está energizado
mientras la red está sana. Por eso, dibujado en reposo (sin tensión), su 11-14 aparece abierto,
pero en servicio normal está cerrado: es el contacto que va **en serie con el mando**. Con falla
de red (falta o inversión de fase, tensión fuera de rango) o sin alimentación, el relé cae, abre
11-14 y cierra 11-12, que sirve para encender la lámpara «Falla de red». Si pones 11-12 en serie
con una bobina, el validador te avisa: con ese cableado la máquina no arranca con la red sana y
sí puede arrancar con una fase perdida.
En el simulador eso se maneja con un interruptor en vez de un botón momentáneo.

---

## 5. Alimentación: `alimentacion:`

```
alimentacion: 120 V CA, F3
alimentacion: 24 V CA, T1, F3
```

Primero el texto de la tensión de mando; después, separados por comas, el fusible del mando y,
si lo hay, el transformador. Se dibujan en una columna a la izquierda, antes de la barra L1:
transformador (primario entre L1 y L2) → fusible → barra de mando. Si no escribes
`alimentacion:`, la barra superior es L1 directamente.

El fusible de la alimentación **no** se repite en ninguna vía.

---

## 6. Vías: `via:`

Cada `via:` es una vía vertical (un camino de corriente) que va de la barra L1, arriba, al
neutro N, abajo. Se numeran de izquierda a derecha en el orden en que las escribes, y el número
sale debajo de N.

```
via: F2[95-96] S1[11-12] ( S2[13-14] | K1[13-14] ) K1
```

- **Espacio = serie.** Los elementos se dibujan uno debajo del otro.
- **`( a | b )` = paralelo.** Cada rama puede tener varios elementos en serie, y los paralelos se
  pueden anidar: `( S2[13-14] ( K1[13-14] | K4[13-14] ) | K2[23-24] )`. Las ramas se dibujan a la
  derecha, separadas al menos 70 px. Un paréntesis sin `|` es un error.
- **`X[ab-cd]` = contacto** del aparato X entre los bornes ab y cd, escritos en orden
  (`11-12`, no `12-11`).
- **`{n}` = número de conductor.** Se dibuja como un tramo de cable con su número. Sirve de punto
  de prueba para el multímetro y como objetivo de una falla «cable abierto». Cada número aparece
  una sola vez como tramo.
- **La carga va sola al final**: la designación de una bobina (`K1`), lámpara (`H1`) o bocina
  (`H5`), sin bornes. Si quieres, puedes escribirlos: `K1[A1-A2]`, `H1[X1-X2]`. **Nada** puede ir
  después de la carga, y la carga no puede ir dentro de un paralelo.
- **Fusibles e interruptores de un polo** dentro de una vía se escriben sin bornes: `F5`, `Q2`.

### Vías que arrancan en un conductor

Cuando varias vías salen del mismo punto (típico del estrella–triángulo o de la inversión de
giro), numera ese punto en la primera vía y empieza las otras con el mismo número:

```
via: F2[95-96] {2} S1[11-12] {3} ( S2[13-14] | K1[13-14] ) {4} K4
via: {4} K4[15-16] K3[21-22] K2
via: {4} ( K2[13-14] | K1[43-44] ) K1
```

La vía 2 y la vía 3 arrancan después del conductor 4 de la vía 1: en el dibujo sale una
derivación horizontal con su punto de unión. **Escribe seguidas** las vías que arrancan en el
mismo conductor; si queda otra vía en medio, la derivación la cruza y el validador te avisa.

---

## 7. Bornes, NA y NC

El tipo de contacto sale de la **última cifra del segundo borne** (IEC 60947-5-1):

| Cifras de función | Contacto | Ejemplos |
|---|---|---|
| x1-x2 | NC | 11-12, 21-22, 31-32, 41-42 |
| x3-x4 | NA | 13-14, 23-24, 33-34, 43-44 |
| x1-x4 | NA de un conmutado | 11-14 (relé de supervisión, relé auxiliar) |
| x5-x6 | NC especial: temporizado o de protección | 15-16 (temporizador), 95-96 (térmico) |
| x7-x8 / x5-x8 | NA especial: temporizado o de protección | 15-18, 67-68 (temporizador), 97-98 (térmico) |

En un `temporizador-on` o `temporizador-off`, los contactos x5-x6, x5-x8 y x7-x8 son
**temporizados** (se dibujan con el símbolo de retardo); los x1-x2 y x3-x4 son instantáneos.

Los bornes 1-2, 3-4 y 5-6 de un contactor son sus **contactos principales**: van en el circuito
de potencia, nunca en una vía de mando.

**Un contacto físico aparece una sola vez** en todo el esquema. Si necesitas otro contacto de
-K1, usa otro par libre (13-14 para la retención, 23-24 o 43-44 para la lámpara…). Un contacto
conmutado (15-16 y 15-18 del mismo temporizador) son dos contactos distintos con el borne común
15: deben arrancar en el mismo punto.

---

## 8. Potencia: `potencia:`

```
potencia: directo Q1 K1 F2 M1
potencia: inversion Q1 K1 K2 F2 M1
potencia: estrella-triangulo Q1 K1 K2 K3 F2 M1
```

Añade una segunda figura con el circuito de potencia (L1, L2, L3) de la plantilla elegida:

| Plantilla | Aparatos | Qué dibuja |
|---|---|---|
| `directo` | interruptor, contactor, térmico, motor | -Q1 → -K1 → -F2 → -M1 (U1, V1, W1) |
| `inversion` | interruptor, contactor adelante, contactor atrás, térmico, motor | -K1 conecta L1-L2-L3 a U1-V1-W1; -K2 intercambia L1 y L3 |
| `estrella-triangulo` | interruptor, contactor de línea, de estrella, de triángulo, térmico, motor | -K1 línea → -F2 → U1-V1-W1; -K2 une U2-V2-W2; -K3 (derivado de la salida de -K1, antes de -F2) conecta T1-W2, T2-U2, T3-V2 (U1-W2, V1-U2, W1-V2) |

- Los contactores se asignan en el orden en que los escribes (en estrella–triángulo: línea,
  estrella, triángulo). Deben estar declarados y su bobina tiene que estar en alguna vía.
- El interruptor (`Q1`) y el motor (`M1`) no hace falta declararlos. Si declaras `Q1 = guardamotor`
  puedes omitir el relé térmico.
- Bajo cada bobina, la tabla de contactos indica `1-6 pot` cuando sus contactos principales están
  en el circuito de potencia.

---

## 9. Enclavamiento mecánico y retardos

```
enclavamiento: K1 K2      # enclavamiento mecánico entre dos contactores
retardo: K4 6s            # temporizador: 6 s
retardo: K3 1,5 s         # coma decimal
retardo: F4 5s            # relé de supervisión: retardo de reconexión
```

- `enclavamiento:` une dos contactores con bobina en el esquema. Se dibuja como una línea
  discontinua con un triángulo entre las dos bobinas; escribe esas bobinas en **vías contiguas**.
- `retardo:` acepta `s`, `ms` y `min` (`6s`, `6 s`, `500ms`, `2 min`), entre 0,1 s y 3600 s.
  Todo temporizador debe tener su `retardo:` (si falta, el simulador usa 5 s y el validador avisa).

`titulo:` es opcional y da el título a la figura cuando el bloque no trae `titulo="…"` (y en
simuladores y vista previa). Si están los dos, manda el del bloque.

---

## 10. Identificadores: fallas, «encontrar-falla» y multímetro

| Elemento | Id | Ejemplo de falla |
|---|---|---|
| Contacto | `K1:13-14` | `contacto-abierto`, `contacto-soldado` |
| Bobina o carga | `K1`, `H1` | `bobina-abierta`, `lampara-fundida` |
| Fusible o interruptor | `F3`, `Q2` | `fusible-fundido` |
| Conductor numerado | `{3}` | `cable-abierto` |
| Fase de la red | `L1`, `L2`, `L3` | `perdida-de-fase` |

Usa estos ids en `candidatos` de las preguntas «encontrar-falla» y en `fallas` de los
simuladores. Los puntos de prueba del multímetro son los bornes de cada elemento (`F3:1`, `F3:2`,
`F2:95`, `S1:12`, `K1:A1`, `H1:X2`…), los conductores numerados (`{3}`) y las barras (`L1`, `N`).
Por eso conviene numerar los conductores en los esquemas de diagnóstico.

---

## 11. Qué se dibuja solo

- Barra L1 arriba y N abajo; números de vía debajo de N.
- Todas las cargas (bobinas, lámparas, bocinas) alineadas en una fila, justo encima de N.
- Bajo cada bobina, la **tabla de referencias cruzadas** (espejo de contactos): columna NA y
  columna NC, cada contacto con el número de la vía donde está.
- Accionamientos: pulsador `]`, seta de emergencia, selector, térmico, flotador, presostato,
  final de carrera y el símbolo de retardo en los contactos temporizados.
- La descripción accesible en prosa («Vía 1: desde L1, contacto NC 95-96 del relé térmico -F2…»),
  dentro del SVG y en el desplegable «Descripción del esquema» debajo de la figura.
- En pantallas angostas la figura se desplaza de lado (se puede enfocar con el teclado).

### Estado resaltado (`<Esquema estado=…>`)

```mdx
<Esquema titulo="Motor en marcha: la retención mantiene la bobina" id="m5-l04-f03"
  codigo={`F2 = rele-termico
S1 = pulsador "Paro"
S2 = pulsador "Marcha"
K1 = contactor
via: F2[95-96] S1[11-12] ( S2[13-14] | K1[13-14] ) K1`}
  estado={{ energizados: ['K1'] }} />
```

- `pulsados`: aparatos accionados a mano (`'S2'`), o un contacto concreto (`'K4:15-18'`).
- `energizados`: bobinas y cargas con tensión (`'K1'`); sus contactos instantáneos se dibujan
  accionados. Los temporizados dependen del tipo:
  - **temporizador a la conexión** (`temporizador-on`): sus temporizados conmutan cuando pasa el
    tiempo. Si en tu figura el tiempo ya pasó, ponlos en `pulsados` (`'K4:15-18'`);
  - **temporizador a la desconexión** (`temporizador-off`): sus temporizados conmutan en cuanto
    se energiza la bobina, así que se dibujan accionados solos. Para mostrar el retardo después
    de desenergizar (bobina sin tensión, contacto todavía accionado), quita la bobina de
    `energizados` y pon el contacto en `pulsados` (`'K3:15-18'`).
- `disparados`: relé térmico disparado (`'F2'`), relé de supervisión con falla de red (`'F4'`),
  fusible fundido (`'F3'`), interruptor abierto (`'Q1'`). Mientras no estén aquí, el relé de
  supervisión se dibuja con la red sana (11-14 cerrado) y los interruptores, cerrados.
- `vivos`: puntos que quieres marcar con tensión además de los calculados (`'{3}'`, `'K1:14'`).

El sitio calcula qué conductores tienen tensión y cuáles llevan corriente, y te avisa si el
estado no cuadra (por ejemplo, una bobina «energizada» cuya vía está abierta).

---

## 12. Errores y avisos frecuentes

Los errores detienen la publicación y dicen la línea y la columna. Los más comunes:

| Mensaje (resumido) | Qué hacer |
|---|---|
| «-K9 no está declarado» | Declara el aparato o corrige la designación. |
| «Los bornes 13-15 no corresponden a un contactor» | Usa un par válido de la tabla de la sección 4. |
| «1-2, 3-4 y 5-6 son contactos principales» | En el mando usa auxiliares (13-14, 21-22…). |
| «El contacto 13-14 de -K1 ya se usó en la vía 1» | Usa otro contacto libre (el mensaje te sugiere uno). |
| «El borne 14 de -K6 ya es del contacto 13-14» | Un borne pertenece a un solo contacto: usa otro par libre. Solo el común de un conmutado (11 en 11-12 / 11-14, 15 en 15-16 / 15-18) se repite. |
| «La bobina de -K1 se conecta por A1-A2, no por A2-A1» | Escribe los bornes de la carga en orden (o solo `K1`). |
| «Falta cerrar «]» en los bornes de -S1» | Cierra el corchete: `S1[11-12]`. |
| «La vía no termina en una carga» | Escribe la bobina o la lámpara al final. |
| «Nada puede ir después de la carga» | Mueve el contacto antes de la carga o a otra vía. |
| «Un paréntesis sin «\|» no es un paralelo» | Escribe `( a \| b )` o quita los paréntesis. |
| «La vía empieza en el conductor {5}, pero {5} no aparece…» | Escribe primero la vía que tiene `{5}`. |
| «-K2 está en el circuito de potencia, pero su bobina no aparece» | Añade la vía de la bobina de -K2. |

Los avisos no detienen la publicación, pero revísalos: lámpara sin color, falla que no es
ámbar, aparato declarado sin usar, contactos de una bobina que no está en el esquema,
temporizador sin `retardo:`, conmutado con el común en dos puntos, NC (11-12) de un relé de
supervisión en serie con una bobina (va 11-14), derivación que cruza otra vía, enclavamiento entre
bobinas no contiguas, rótulos encimados, bloque sin título.

Si una vía tiene un error, el validador no revisa todavía lo que depende de todas las vías
(bobinas de `potencia:` y de `enclavamiento:`, aparatos sin usar): corrige primero los errores de
las vías y vuelve a validar.

---

## 13. Ejemplos canónicos

Todos están probados: se validan, se dibujan sin solapamientos y se comportan como deben en el
simulador. Los mismos textos están en `src/lib/ladder/dsl/ejemplos/*.esq` (puedes pasarlos a
`npm run esquema:png`). En una lección, copia el cuerpo y pon `titulo` e `id` en la apertura del
bloque.

### 13.1 Arranque directo con retención y lámparas

El caso base: paro NC en serie, marcha NA en paralelo con la autorretención 13-14 de -K1, lámpara
verde de marcha por 43-44 y lámpara ámbar de falla por el 97-98 del térmico. Los conductores 2,
3 y 4 quedan numerados para el multímetro.

<!-- ejemplo: 01-arranque-directo -->
```esquema titulo="Arranque directo con retención" id="ejemplo-arranque-directo"
# Arranque directo con autorretención y lámparas (mando a 120 V CA entre L1 y N)
titulo: Arranque directo con retención
alimentacion: 120 V CA, F3
F3 = fusible
F2 = rele-termico
S1 = pulsador "Paro"
S2 = pulsador "Marcha"
K1 = contactor
H1 = lampara verde "Marcha"
H2 = lampara ambar "Falla"
via: F2[95-96] {2} S1[11-12] {3} ( S2[13-14] | K1[13-14] ) {4} K1
via: K1[43-44] H1
via: F2[97-98] H2
potencia: directo Q1 K1 F2 M1
```

### 13.2 Mando desde dos puntos

Los paros de las dos estaciones van **en serie** (cualquiera abre la vía) y las marchas **en
paralelo** con la retención (cualquiera la cierra). Un paralelo de tres ramas.

<!-- ejemplo: 02-dos-puntos -->
```esquema titulo="Mando desde dos puntos" id="ejemplo-dos-puntos"
# Mando desde dos puntos: los paros van en serie y las marchas en paralelo con la retención
titulo: Mando desde dos puntos
alimentacion: 120 V CA, F3
F3 = fusible
F2 = rele-termico
S1 = pulsador "Paro 1"
S3 = pulsador "Paro 2"
S2 = pulsador "Marcha 1"
S4 = pulsador "Marcha 2"
K1 = contactor
H1 = lampara verde "Marcha"
H2 = lampara ambar "Falla"
via: F2[95-96] S1[11-12] S3[11-12] ( S2[13-14] | S4[13-14] | K1[13-14] ) K1
via: K1[43-44] H1
via: F2[97-98] H2
potencia: directo Q1 K1 F2 M1
```

### 13.3 Inversión de giro con enclavamientos eléctrico, de pulsadores y mecánico

La vía 2 arranca en el conductor 3 (después del paro). Cada bobina lleva en serie el NC 21-22 del
otro contactor (enclavamiento eléctrico) y el NC 21-22 del pulsador contrario (enclavamiento de
pulsadores), y las dos bobinas se unen con `enclavamiento:` (mecánico). Con el enclavamiento de
pulsadores, pulsar -S3 con el motor en adelante lo invierte directamente.

<!-- ejemplo: 03-inversion -->
```esquema titulo="Inversión de giro con enclavamientos" id="ejemplo-inversion"
# Inversión de giro con tres enclavamientos:
#  - eléctrico: NC 21-22 del otro contactor en serie con cada bobina;
#  - de pulsadores: NC 21-22 del pulsador contrario;
#  - mecánico: «enclavamiento: K1 K2».
titulo: Inversión de giro con enclavamientos
alimentacion: 120 V CA, F3
F3 = fusible
F2 = rele-termico
S1 = pulsador "Paro"
S2 = pulsador "Adelante"
S3 = pulsador "Atrás"
K1 = contactor "Adelante"
K2 = contactor "Atrás"
H1 = lampara verde "Adelante"
H3 = lampara blanco "Atrás"
H2 = lampara ambar "Falla"
via: F2[95-96] {2} S1[11-12] {3} ( S2[13-14] | K1[13-14] ) S3[21-22] K2[21-22] K1
via: {3} ( S3[13-14] | K2[13-14] ) S2[21-22] K1[21-22] K2
via: K1[43-44] H1
via: K2[43-44] H3
via: F2[97-98] H2
enclavamiento: K1 K2
potencia: inversion Q1 K1 K2 F2 M1
```

### 13.4 Estrella–triángulo con temporizador

-K4 (a la conexión, 6 s) cuenta desde la marcha. Su NC temporizado 15-16 alimenta la estrella -K2
y su NA temporizado 15-18 el triángulo -K3; los NC 21-22 cruzados de -K2 y -K3 impiden que cierren
a la vez. -K1 (línea) se mantiene con 13-14 y entra por el 13-14 de -K2, así la estrella cierra
antes y sin carga. Las vías 2, 3 y 4 arrancan en el conductor 4.

<!-- ejemplo: 04-estrella-triangulo -->
```esquema titulo="Arranque estrella-triángulo" id="ejemplo-estrella-triangulo"
# Arranque estrella–triángulo con temporizador a la conexión -K4
# K1 = línea, K2 = estrella, K3 = triángulo. K2 cierra antes que K1 (no conecta con carga).
titulo: Arranque estrella-triángulo
alimentacion: 120 V CA, F3
F3 = fusible
F2 = rele-termico
S1 = pulsador "Paro"
S2 = pulsador "Marcha"
K1 = contactor "Línea"
K2 = contactor "Estrella"
K3 = contactor "Triángulo"
K4 = temporizador-on
H1 = lampara verde "Marcha"
H3 = lampara blanco "Estrella"
H2 = lampara ambar "Falla"
retardo: K4 6s
via: F2[95-96] {2} S1[11-12] {3} ( S2[13-14] | K1[13-14] ) {4} K4
via: {4} K4[15-16] K3[21-22] K2
via: {4} ( K2[13-14] | K1[43-44] ) K1
via: {4} K4[15-18] K2[21-22] K3
via: K2[43-44] H3
via: K3[43-44] H1
via: F2[97-98] H2
potencia: estrella-triangulo Q1 K1 K2 K3 F2 M1
```

### 13.5 Bomba con relé de nivel y relé de supervisión de fases

Caso típico de edificios y plantas en Venezuela. El relé de supervisión -F4 deja pasar el mando
solo con la red sana por su 11-14 (está energizado mientras la red está bien, así que ese NA
queda cerrado) y, si falta una fase o la red se va, cae y enciende -H3 por su 11-12; al volver la
red espera 5 s antes de reconectar. El relé de nivel -K5 (electrodos en la cisterna) evita que la bomba trabaje en
seco, y el flotador -B2 del tanque elevado la para cuando se llena.

<!-- ejemplo: 05-bomba-nivel -->
```esquema titulo="Bomba con relé de nivel y supervisión de fases" id="ejemplo-bomba-nivel"
# Bomba de agua: cisterna con electrodos (relé de nivel -K5, protege contra marcha en seco),
# tanque elevado con flotador -B2 y relé de supervisión de fases -F4 (retardo de reconexión).
titulo: Bomba con relé de nivel y supervisión de fases
alimentacion: 120 V CA, F3
F3 = fusible
F4 = rele-supervision
F2 = rele-termico
S5 = selector "Automático"
K5 = rele-nivel "Cisterna con agua"
B2 = flotador "Tanque lleno"
K1 = contactor "Bomba"
H1 = lampara verde "Bomba en marcha"
H2 = lampara ambar "Falla"
H3 = lampara ambar "Falla de red"
retardo: F4 5s
via: F4[11-14] {1} K5
via: {1} F2[95-96] {2} S5[13-14] {3} K5[13-14] {4} B2[11-12] K1
via: K1[43-44] H1
via: F2[97-98] H2
via: F4[11-12] H3
potencia: directo Q1 K1 F2 M1
```

### 13.6 Mando de 2 hilos con selector

Sin autorretención: el selector -S5 mantiene la bobina. Después de un corte de energía el motor
**arranca solo** al volver la red; úsalo solo donde ese rearranque no ponga a nadie en peligro
(compáralo con el ejemplo 13.1). La seta -S0 corta el mando y queda enclavada.

<!-- ejemplo: 06-dos-hilos -->
```esquema titulo="Mando de 2 hilos con selector" id="ejemplo-dos-hilos"
# Mando de 2 hilos con selector: -S5 queda en su posición; si vuelve la energía después de un
# corte, el motor arranca solo (ojo con el rearranque automático).
titulo: Mando de 2 hilos con selector
alimentacion: 120 V CA, F3
F3 = fusible
F2 = rele-termico
S0 = pulsador-emergencia "Emergencia"
S5 = selector "Marcha"
K1 = contactor
H1 = lampara verde "Marcha"
H2 = lampara ambar "Falla"
via: F2[95-96] {2} S0[11-12] {3} S5[13-14] {4} K1
via: K1[43-44] H1
via: F2[97-98] H2
potencia: directo Q1 K1 F2 M1
```

### 13.7 Mando a 24 V con transformador y temporizador a la desconexión

Para las prácticas de iniciación: el transformador -T1 baja a 24 V CA. El temporizador a la
desconexión -K3 mantiene el ventilador -K2 10 s después de parar el motor -K1.

<!-- ejemplo: 07-mando-24v -->
```esquema titulo="Mando a 24 V con ventilación temporizada" id="ejemplo-mando-24v"
# Mando a 24 V CA con transformador (prácticas de iniciación) y temporizador a la desconexión:
# el ventilador -K2 sigue 10 s después de parar el motor -K1.
titulo: Mando a 24 V con ventilación temporizada
alimentacion: 24 V CA, T1, F3
T1 = transformador
F3 = fusible
F2 = rele-termico
S1 = pulsador "Paro"
S2 = pulsador "Marcha"
K1 = contactor "Motor"
K3 = temporizador-off
K2 = contactor "Ventilador"
H1 = lampara verde "Marcha"
retardo: K3 10s
via: F2[95-96] S1[11-12] ( S2[13-14] | K1[13-14] ) K1
via: K1[23-24] K3
via: K3[15-18] K2
via: K1[43-44] H1
```

---

## 14. Resumen de la gramática

```
línea        := declaración | directiva | comentario | (vacía)
declaración  := TAG "=" tipo { color | "rótulo" | retencion | momentaneo }
directiva    := "via:" vía
              | "alimentacion:" texto { "," TAG }
              | "potencia:" plantilla TAG { TAG }
              | "enclavamiento:" TAG TAG
              | "retardo:" TAG tiempo
              | "titulo:" texto
vía          := [ "{n}" ] serie carga
serie        := { elemento }
elemento     := TAG "[" borne "-" borne "]"      (contacto)
              | TAG                               (fusible o interruptor en serie)
              | "{" número "}"                    (conductor numerado)
              | "(" serie { "|" serie } ")"       (paralelo: al menos dos ramas)
carga        := TAG [ "[" A1-A2 | X1-X2 "]" ]
TAG          := 1–3 letras + 1–3 cifras, con «-» opcional delante
```
