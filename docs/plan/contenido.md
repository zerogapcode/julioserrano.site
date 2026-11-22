# Content specification for julioserrano.site: the open Spanish-language industrial electricity course

**What I checked first.** The repo holds one static file, `/Volumes/SantaLucia/Antigravity_Backup/antigravity/scratch/genaropadron/julioserrano.site/index.html`. It contains:
- the brand: amber `#F5B301` on `#0F1216`, with the Barlow Condensed, Barlow and JetBrains Mono fonts;
- the DIN EN 60617 direct-on-line (DOL) seal-in simulator, with elements -F2 95-96, -S1, -S2 ∥ -K1, the -K1 coil A1/A2, -H1 via a -K1 NO contact and -H2 via -F2 97-98;
- a four-module placeholder syllabus.

This spec reuses the simulator's designations everywhere.

**Points in the current page that conflict with the new plan** (for the code agent):
- The simulator starts in the "run" state. It should start stopped.
- -H1 has no terminal numbers. It should be fed through -K1 43-44.
- Terminal labels are 9 viewBox units. At 360 px screen width that renders at about 7 px, which is too small.
- The hero asks visitors to sign up "cuando abran las inscripciones". That contradicts a free, open course.

**Three facts checked live this session:**
- **NFPA 70E-2027 appears to be published.** Reporting says it adds an exception to the absence-of-voltage step of 120.6. Section numbers must be pinned to whichever edition the owner chooses (see Decision D2).
- **The national emergency number is 911 (VEN 911).**
- **Venezuela officially adopted A4 in 1962, but Carta (letter) is still in common use.**

Language conventions in this spec:
- Frontmatter and YAML keys are in English, because the code reads them.
- MDX component names and their props are in Spanish, because writers use them.
- All learner-facing text is Spanish.

---

## 1. Course architecture

### 1.0 Site areas (the user's eight, in the user's order) plus an orientation page

| # | Slug | Title on the site | Type |
|---|---|---|---|
| 0 | `empieza-aqui` | Empieza aquí: cómo usar este curso y seguridad primero | Orientation page, not a module |
| 1 | `fundamentos` | Fundamentos de electricidad: parámetros eléctricos | 9 lessons |
| 2 | `medicion` | Medición de parámetros eléctricos y diagnóstico | 8 lessons + 4 practices |
| 3 | `instalaciones` | Instalaciones y circuitos: esquemas, protecciones, conductores y puesta a tierra | 9 lessons + 2 practices |
| 4 | `maquinas` | Máquinas eléctricas: motores, transformadores y generadores | 9 lessons + 3 practices |
| 5 | `control` | Control industrial: contactores, relés, sensores y diagramas de mando | 9 lessons + 9 practices |
| 6 | `seguridad` | Higiene y seguridad en el trabajo eléctrico | 9 lessons + 2 practices |
| 7 | `recursos` | Recursos: glosario, fichas, ejercicios y enlaces | Reference collections |
| 8 | `simuladores` | Simuladores de control de motores (y calculadoras) | Interactive tools |

**Orientation page (`empieza-aqui`, about 800 words plus a 600-word "Seguridad primero" section flagged S/alta).** It covers:
- who the course is for;
- learning routes;
- conventions: decimal comma, units, IEC symbols;
- what the "En revisión técnica" badge means;
- disclaimers: educational material that does not replace the CEN or qualified supervision, and Venezuelan projects require an engineer's signature (flagged L);
- the license.

**Learning routes, shown on the orientation page:**
- **Ruta completa:** modules 1 through 6 in order.
- **Ruta Control de motores:** M1-L03, L04, L05, L09 → M2-L01, L02 → M6-L03, L04, L05 → all of M5 → simulators.
- **Ruta Instalaciones:** M1 → M2-L01 to L03 → M3 → M6-L03 to L05.
- **Ruta Seguridad para supervisores:** all of M6 plus M2-L01.

**Placing safety while keeping the user's order.** Module 6 stays sixth. To cover the gap:
- every lesson from M2 onward has a mandatory safety box;
- every practice involving mains voltage lists M2-L01, M6-L03, M6-L04 and M6-L05 as hard prerequisites;
- those four lessons are produced in the first release (MVP), even though they are displayed later.

**Where the trend topics live:**
- **Arc flash and LOTO:** M6-L03, L04, L06.
- **Phase-loss and voltage monitoring relays:** M5-L03, M2-L08, simulators SIM-01 and SIM-06.
- **VFDs and soft starters:** M5-L08.
- **Megger, thermography and power quality:** M2-L05, L07, L08.
- **PLC:** M5-L09.
- **Power factor and harmonics:** M1-L08, M2-L08.
- **IE efficiency classes:** M4-L06.
- **Backup generation, PV and storage:** M4-L08, L09.
- **IIoT:** a sidebar in M5-L07.
- **EV charging:** a sidebar in M3-L03.

**Codes and slugs:**
- Lessons are coded `M{n}-L{nn}`. Slugs are lowercase ASCII without accents, hyphenated, at most 60 characters, never prefixed with a number, and stable once published.
- Proposed URLs: `/cursos/{module}/{slug}/`, `/practicas/{pNN-slug}/`, `/recursos/glosario/{term}/`, `/recursos/fichas/{fNN-slug}/`, `/simuladores/{id}/`, `/calculadoras/{id}/`.

**Lesson-block legend:** Obj = objective. Key = key concepts. Fig = diagrams. Tool = linked simulator or calculator. Flags = review flags (taxonomy in §8: N normativa, T tabla, S seguridad, M médico, L legal, D dato local, F fabricante). Practice codes refer to §1.7.

### 1.1 Module 1 `fundamentos`: level básico, about 4.5 h, mostly unflagged

**M1-L01 `carga-corriente-tension-y-resistencia`: Carga, corriente, tensión y resistencia**
- **Obj:** Explain charge, current, voltage and resistance and their units, and tell conductors from insulators.
- **Key:** coulomb; conventional current vs electron flow; potential difference; R = ρ·L/S and the effect of temperature; conductors, insulators and semiconductors; AC vs DC as a preview.
- **Fig:** battery, switch and light bulb with current direction; a water analogy with its limits labelled; a conductor showing L and S.
- **Tool:** C04 (AWG↔mm²), C01.
- **Flags:** none (generic safety box: "lo que daña es la corriente que atraviesa el cuerpo", linking to M6-L01).

**M1-L02 `ley-de-ohm-potencia-y-energia`: Ley de Ohm, potencia y energía**
- **Obj:** Calculate V, I, R, P and energy (kWh) in resistive circuits, and estimate an appliance's consumption.
- **Key:** V = I·R; P = V·I = I²R = V²/R; Joule effect; kWh; efficiency; nameplate ratings.
- **Fig:** formula wheel; water heater at 120 V and 240 V; linear V–I graph.
- **Tool:** C01.
- **Worked example:** 1 500 W heater at 120 V gives 12,5 A and 9,6 Ω.
- **Flags:** D if any tariff appears (use a clearly hypothetical tariff).

**M1-L03 `circuitos-serie-paralelo-y-mixtos`: Circuitos serie, paralelo y mixtos**
- **Obj:** Calculate equivalent R, currents and voltages in series, parallel and mixed circuits.
- **Key:** equivalent resistance; voltage divider; current divider; household loads in parallel; contacts in series = Y (AND), contacts in parallel = O (OR), previewing control logic.
- **Fig:** series, parallel and mixed circuits with values; push buttons as AND/OR logic.
- **Tool:** C02.
- **Flags:** none.

**M1-L04 `leyes-de-kirchhoff-y-deteccion-de-fallas`: Leyes de Kirchhoff aplicadas a la detección de fallas**
- **Obj:** Use Kirchhoff's current and voltage laws to predict voltmeter readings in healthy circuits and circuits with an open contact.
- **Key:** node, loop, the two laws; "un contacto abierto tiene toda la tensión entre sus bornes"; open circuit vs short circuit.
- **Fig:** node currents; loop voltage drops; a simplified control rung with one open contact and the voltmeter reading at each point.
- **Tool:** SIM-01 in "potencial" display mode.
- **Flags:** none. This lesson is the foundation for troubleshooting in M5.

**M1-L05 `magnetismo-y-electromagnetismo`: Magnetismo, electromagnetismo e inducción**
- **Obj:** Describe the field of a current, the electromagnet and induction, and recognise them in contactors, transformers and motors.
- **Key:** flux; electromagnet; force on a conductor; Faraday and Lenz; right-hand rule; eddy currents and laminations.
- **Fig:** field lines around a wire and a coil; a contactor electromagnet (core, armature, shading ring); a rotating loop producing a sine wave.
- **Tool:** none.
- **Flags:** none.

**M1-L06 `corriente-alterna-senoidal`: Corriente alterna: onda senoidal, frecuencia y valor eficaz**
- **Obj:** Read a sine wave and calculate peak, peak-to-peak, RMS, period and frequency for the 60 Hz grid.
- **Key:** cycle; T and f; V_rms = V_p/√2; phase angle; true-RMS meters (preview of M2).
- **Fig:** 120 V rms sine with V_p ≈ 170 V and T = 16,7 ms; two phase-shifted waves; rotating phasor drawn alongside its wave.
- **Tool:** none.
- **Flags:** D/baja (60 Hz).

**M1-L07 `resistencia-inductancia-capacitancia-e-impedancia`: R, L y C en corriente alterna: reactancia e impedancia**
- **Obj:** Calculate X_L, X_C and Z, and explain the phase shift in each case.
- **Key:** X_L = 2πfL; X_C = 1/(2πfC); Z = √(R² + X²); φ; lagging vs leading loads.
- **Fig:** R, L and C phasors; impedance triangle; RL series model of a contactor coil.
- **Tool:** C01 in AC mode.
- **Flags:** none.

**M1-L08 `potencia-en-ca-y-factor-de-potencia`: Potencia activa, reactiva y aparente: el triángulo de potencias**
- **Obj:** Calculate P, Q, S and power factor, and explain why a low power factor raises current and losses.
- **Key:** W, VAR, VA; FP = P/S (equal to cos φ only for sinusoidal waveforms); capacitor correction; low-PF penalties.
- **Fig:** power triangle; the same P at FP 0,70 and 0,95 with the resulting currents; motor with a capacitor bank.
- **Tool:** C03.
- **Flags:** D (whether and how CORPOELEC penalises low PF must be verified).

**M1-L09 `sistemas-trifasicos-y-tensiones-en-venezuela`: Sistemas trifásicos y tensiones normalizadas en Venezuela**
- **Obj:** Relate line and phase quantities in Y and Δ, calculate three-phase power, and identify the 120/240 V, 208Y/120 V and 480Y/277 V systems.
- **Key:** phase sequence; V_L = √3·V_F; I_L = √3·I_F; P = √3·V_L·I_L·FP; 13,8 kV and 34,5 kV distribution; phase names L1-L2-L3 (= R-S-T = A-B-C).
- **Fig:** three sines 120° apart; Y and Δ with labels; 120/240 V secondary with L-N and L-L voltages; 208Y/120 and 480Y/277 V secondaries with the voltages a meter should read.
- **Tool:** C01 (three-phase), ficha F02.
- **Worked example:** 480 V, 40 A, FP 0,85 gives 28,3 kW.
- **Flags:** D/media.

### 1.2 Module 2 `medicion`: level básico to intermedio, about 4 h

**M2-L01 `seguridad-en-la-medicion-categorias-cat`: Seguridad en la medición: categorías CAT y prueba vivo–muerto–vivo**
- **Obj:** Choose an instrument with the right measurement category and voltage, and check it before and after every measurement.
- **Key:** IEC 61010-1 CAT II/III/IV; transients; probe guards and caps; HRC fuses; live–dead–live test; dedicated voltage tester vs multimeter; limits of non-contact detectors.
- **Fig:** CAT zones in a plant from the service entrance to the outlet; anatomy of a meter and its leads; the live–dead–live sequence.
- **Tool:** ficha F12.
- **Flags:** S/alta, N.

**M2-L02 `multimetro-tension-corriente-resistencia-y-continuidad`: El multímetro: tensión, corriente, resistencia y continuidad**
- **Obj:** Connect a multimeter correctly for V (parallel), I (series), Ω and continuity, and avoid the errors that cause accidents.
- **Key:** jacks and ranges; true-RMS vs average-responding; ghost voltages and LoZ mode; diode test; Ω only on de-energised circuits; testing a contactor coil.
- **Fig:** the three connections; the error of leads in the A jack across a voltage source (a short circuit); a distorted wave read by TRMS and average-responding meters.
- **Tool:** SIM-05 virtual multimeter.
- **Flags:** S.

**M2-L03 `pinza-amperimetrica-secuencia-de-fases-y-desbalance`: Pinza amperimétrica, secuencia de fases y desbalance**
- **Obj:** Measure running and inrush current, check phase sequence, and calculate voltage and current unbalance.
- **Key:** clamp principle (CT or Hall); clamp a single conductor; inrush; leakage clamp; phase-rotation meter; % unbalance (NEMA MG-1 definition) and motor derating; neutral current.
- **Fig:** correct vs incorrect clamping; measuring the three motor currents; phase-rotation tester on motor terminals.
- **Tool:** C14.
- **Flags:** S, T (derating curve), N.

**M2-L04 `medicion-de-potencia-energia-y-factor-de-potencia`: Potencia, energía y factor de potencia: vatímetro, medidor y analizador de redes**
- **Obj:** Measure P, Q, S, power factor and energy, read an energy meter, and connect a power analyzer with clamps.
- **Key:** wattmeter coils; two-wattmeter method (concept); kWh and demand; CT ratio (for example 200/5); clamp arrow towards the load; trend logging.
- **Fig:** single-phase wattmeter; analyzer on a 3-phase 4-wire system; CT with a warning callout.
- **Tool:** C03.
- **Flags:** S/alta (never open a CT secondary under load), D (CORPOELEC meters).

**M2-L05 `resistencia-de-aislamiento-con-megohmetro`: Resistencia de aislamiento con megóhmetro**
- **Obj:** Run and interpret a spot insulation test and a polarization index (PI) test on motors and cables, safely.
- **Key:** test voltage set by the equipment's rated voltage; 1-minute reading; PI = R10/R1; dielectric absorption ratio (DAR); temperature correction; discharge afterwards; trending; disconnect VFDs and electronics first.
- **Fig:** megger from winding to frame; R vs time for healthy and wet insulation; conductor-to-conductor test on a cable.
- **Tool:** C10.
- **Flags:** S/alta, T (IEEE 43 values).

**M2-L06 `medicion-de-resistencia-de-puesta-a-tierra`: Medición de la resistencia de puesta a tierra**
- **Obj:** Measure an electrode by fall of potential and by clamp-on tester, and judge the result against the CEN.
- **Key:** earth tester; 3-point method and the 62 % rule; the plateau; clamp-on limits (needs a multi-grounded loop); Wenner method (intro); CEN Sección 250.56 (25 Ω, supplementary electrode); dry vs rainy season.
- **Fig:** E–P–C layout with distances; R vs distance curve; clamp-on in a multi-grounded system.
- **Note:** self-contained, with a forward link to M3-L09.
- **Flags:** N, T, S.

**M2-L07 `termografia-infrarroja-en-mantenimiento`: Termografía infrarroja para mantenimiento predictivo**
- **Obj:** Plan a basic IR survey of panels and motors and classify temperature differences by severity.
- **Key:** emissivity; reflected temperature; minimum load; ΔT between similar components and ΔT over ambient; NETA severity criteria; IR windows; arc-flash risk when opening panels.
- **Fig:** schematic thermogram of a loose lug; severity table (from the data file); inspection route.
- **Flags:** S/alta, T.

**M2-L08 `calidad-de-energia-fluctuaciones-y-armonicos`: Calidad de energía: fluctuaciones de tensión, desbalance y armónicos**
- **Obj:** Identify sags, swells, transients, interruptions, unbalance and harmonics, their effects, and the protections used in Venezuela.
- **Key:** THD; non-linear loads (VFDs, LEDs, UPS); triplen harmonics in the neutral; "protectores de voltaje"; supervision relays; reactors and filters; IEEE 519 (mention); FP vs displacement cos φ when harmonics are present.
- **Fig:** sag, swell, interruption and distortion waveforms; third-harmonic currents adding in the neutral; where to install a protector or supervision relay.
- **Tool:** SIM-06.
- **Flags:** D, T, F.

### 1.3 Module 3 `instalaciones`: level intermedio, about 5 h, the most normative-heavy module

**M3-L01 `codigo-electrico-nacional-como-leerlo`: El Código Eléctrico Nacional (CEN) y la normativa venezolana**
- **Obj:** Find requirements in FONDONORMA 200:2009 and tell mandatory text, exceptions and informational notes apart.
- **Key:** relation to NFPA 70; chapters, sections, parts, tables, Chapter 9; "debe" vs Nota; how to cite ("CEN, Sección 240.4(D)"); NTF 398, 391, 599 and NVF 734; authority having jurisdiction; projects signed by engineers registered with the Colegio de Ingenieros de Venezuela (CIV).
- **Fig:** map of CEN chapters; anatomy of a section with an exception and a note; how the norms relate.
- **Flags:** N/alta, D, L.

**M3-L02 `esquemas-unifilares-planos-y-simbologia`: Esquemas unifilares, multifilares y planos: simbología NTF 398**
- **Obj:** Read and draw the one-line diagram and plan of a small installation, including its load schedule.
- **Key:** one-line vs multi-line vs functional; floor plan and legend; NTF 398 symbols; NTF 391 for power one-lines; load schedule and phase balancing; branch circuits (210) vs feeders (215).
- **Fig:** one-line of a small workshop (service → meter → main panel → subpanel → circuits); multi-line of one circuit; floor plan with symbols; load schedule.
- **Tool:** ficha F05.
- **Flags:** N (symbols must be checked against NTF 398), D.

**M3-L03 `acometida-medicion-y-tableros`: Del transformador al tablero: acometida, medición y tableros**
- **Obj:** Identify the parts of a service entrance and a panelboard, and check the basics: working space, labelling and connections.
- **Key:** pole transformer; overhead and underground service; meter; main disconnect; panelboards (408); phase, neutral and ground bars; circuit directory; working space (110.26); IP/NEMA ratings; tightening torque; EV-charger sidebar (625).
- **Fig:** pole → meter → panel; panel interior; working-space clearance.
- **Flags:** N, T, D, S.

**M3-L04 `conductores-calibres-aislamientos-y-ampacidad`: Conductores: calibres, aislamientos y ampacidad**
- **Obj:** Size a copper conductor from Tabla 310.16, the termination temperature rating and the ambient and grouping corrections.
- **Key:** AWG/kcmil ↔ mm²; Cu vs Al; THW, THHN/THWN-2, TTU, XHHW insulations; 60/75/90 °C columns; 110.14(C); ambient correction (hot Venezuelan climate); more than three current-carrying conductors; 240.4(D).
- **Fig:** AWG sizes to scale; selection flowchart; THHN cross-section.
- **Tool:** C09, C04.
- **Flags:** N + T/alta.

**M3-L05 `caida-de-tension-y-seleccion-de-calibre`: Caída de tensión y selección del calibre**
- **Obj:** Calculate single- and three-phase voltage drop and upsize the conductor when it exceeds the CEN's recommendations.
- **Key:** Chapter 9 Tablas 8 and 9; one-way length; 3 % and 5 % (210.19(A) Nota 4 and 215.2 Nota 2, which are informational, so writers must say "recomienda"); motor torque ∝ V²; long rural runs.
- **Fig:** drop distributed along a circuit; % drop vs length by size; motor at the end of a long line.
- **Tool:** C06.
- **Flags:** N + T/alta.

**M3-L06 `canalizaciones-cajas-y-llenado`: Canalizaciones, cajas y porcentaje de llenado**
- **Obj:** Choose a raceway for the environment and check fill and bends.
- **Key:** EMT (358), IMC (342), RMC (344), PVC (352), flexible conduit; cable trays (392); boxes (314); 40 % fill (Chapter 9 Tabla 1); trade sizes in inches with metric designators; 360° between pull points; metal raceway as ground path; damp and corrosive locations.
- **Fig:** raceway types; fill cross-section; run with bends and a pull box.
- **Tool:** C12.
- **Flags:** N + T.

**M3-L07 `proteccion-contra-sobrecorriente`: Protección contra sobrecorriente: fusibles e interruptores automáticos**
- **Obj:** Tell overload from short circuit, read time-current curves, and select a breaker or fuse by rating and interrupting capacity.
- **Key:** thermal and magnetic trip; IEC B/C/D curves vs NEMA breakers; gG/aM and RK5/J fuses; interrupting rating (110.9); standard sizes (240.6(A)); conductor protection (240.4); selectivity concept; counterfeit and recycled breakers (local safety box).
- **Fig:** time-current curve with zones; breaker cutaway; upstream and downstream coordination.
- **Flags:** N + T/alta, S, D.

**M3-L08 `diferenciales-sobretensiones-y-protectores-de-voltaje`: Protección diferencial, sobretensiones y protectores de voltaje**
- **Obj:** Explain how GFCIs protect people and how SPDs and voltage protectors protect equipment, and where the CEN requires them.
- **Key:** residual current; GFCI (Class A) vs IEC 30 mA RCDs; TEST button; 210.8 locations; AFCI (mention); SPDs (Sección 285) in cascade; lightning protection, NTF 599 / IEC 62305 (intro); voltage protectors with reconnection delay.
- **Fig:** toroid principle; SPD cascade; voltage protector timing.
- **Flags:** N + T + S + D.

**M3-L09 `puesta-a-tierra-y-union-equipotencial`: Puesta a tierra y unión equipotencial**
- **Obj:** Tell the grounded conductor, the equipment grounding conductor (EGC) and the grounding electrode conductor (GEC) apart, and check that the neutral–ground bond exists only where it should.
- **Key:** electrode system (250.50/52); GEC (Tabla 250.66); EGC (Tabla 250.122); main bonding jumper; bond only at the service and at separately derived systems; colours (200.6, 250.119); fault-current return path; touch voltage; common errors (neutral bonded in a subpanel, ground rod used as the only return path).
- **Fig:** service grounding layout; fault path with and without an EGC; subpanel with separate bars.
- **Flags:** N + T + S/alta.

### 1.4 Module 4 `maquinas`: level intermedio, about 5 h

Transformers come first because they build directly on induction (M1-L05). The module title keeps the user's wording.

**M4-L01 `transformador-monofasico-principio-y-placa`: El transformador: principio, relación de transformación y placa**
- **Obj:** Calculate the turns ratio and currents of a single-phase transformer and read its nameplate.
- **Key:** a = N1/N2 = V1/V2 = I2/I1; kVA; iron and copper losses; efficiency; additive vs subtractive polarity; %Z and short-circuit current.
- **Fig:** core with windings; pole-transformer nameplate; polarity test.
- **Tool:** C08.
- **Worked example:** 25 kVA, 13 800/240 V gives 1,81 A and 104,2 A.
- **Flags:** D (how CORPOELEC connects pole transformers), F.

**M4-L02 `transformadores-trifasicos-de-control-y-proteccion`: Transformadores trifásicos y de control: conexiones y protección**
- **Obj:** Recognise Δ–Y, Y–Y, Δ–Δ and open-delta connections, size a control transformer, and apply the limits of Sección 450.
- **Key:** banks of three single-phase units; 30° shift in Δ–Y; open delta (57,7 %); control-transformer sealed and inrush VA; autotransformer and buck-boost; Tabla 450.3(B); PCB/askarel in old transformers.
- **Fig:** connections with phasors; pole-mounted bank; 480/120 V control transformer with fuses inside a starter.
- **Tool:** C08.
- **Flags:** N + T + D + S.

**M4-L03 `motor-de-induccion-trifasico`: Motor de inducción trifásico: campo giratorio, deslizamiento y par**
- **Obj:** Explain how the squirrel-cage motor works and calculate synchronous speed and slip.
- **Key:** stator; squirrel-cage and wound rotors; rotating field; n_s = 120·f/P (P = number of poles; writers must flag the IEC form 60·f/p, where p = pole pairs); slip; torque–speed curve; starting current 6–8·I_n; reversing by swapping two phases; NEMA design letters.
- **Fig:** exploded TEFC motor; rotating field at four instants; torque and current vs speed.
- **Tool:** C04.
- **Worked example:** 4 poles at 60 Hz, 1 750 rpm gives s = 2,8 %.
- **Flags:** F/baja.

**M4-L04 `placa-de-datos-y-conexiones-del-motor`: Placa de datos y conexiones del motor: 6, 9 y 12 puntas**
- **Obj:** Read NEMA and IEC nameplates and connect a motor in Y or Δ and at low or high voltage.
- **Key:** HP/kW, FLA, service factor (FS), kVA code letter, design letter, insulation class, ambient, duty S1, IP/enclosure, frame; U1–W2 vs T1–T12; 6-lead Y/Δ; 9-lead 230/460 V; 12-lead; why a 9-lead NEMA motor cannot be star-delta started; identifying unmarked leads by continuity.
- **Fig:** annotated NEMA and IEC nameplates; 6-lead terminal box with Y and Δ links; 9-lead connection table and diagram.
- **Tool:** ficha F10.
- **Practice:** P07.
- **Flags:** F + T + N.

**M4-L05 `seleccion-y-proteccion-de-motores-seccion-430`: Selección y protección de motores según la Sección 430 del CEN**
- **Obj:** Size the conductors, overload protection, short-circuit/ground-fault protection and disconnect for a motor circuit.
- **Key:**
  - use the table current, not the nameplate current, for conductors and short-circuit protection (430.6(A)); 430.248 and 430.250 tables;
  - conductors at 125 % (430.22);
  - overload at 115 % or 125 % of the nameplate current (430.32);
  - short-circuit device from Tabla 430.52;
  - disconnect at 115 % (430.110);
  - motor protective circuit breaker (guardamotor);
  - EGC from 250.122, which never needs to be larger than the circuit conductors.
- **Fig:** motor branch circuit broken into its parts; calculation flow; combination starter.
- **Tool:** C05.
- **Worked example:** 10 HP, 460 V. **Guided example:** 5 HP, 208 V. All values must come from the data files.
- **Flags:** N + T/alta.

**M4-L06 `eficiencia-de-motores-clases-ie-y-rebobinado`: Eficiencia de motores: clases IE, ahorro de energía y rebobinado**
- **Obj:** Compare classes IE1–IE4, estimate the annual savings of a replacement, and decide between rewinding and replacing.
- **Key:** loss categories; IEC 60034-30-1; NEMA Premium ≈ IE3; efficiency vs load; oversizing; how rewinding affects efficiency (local practice); life-cycle cost.
- **Fig:** loss Sankey diagram; efficiency vs % load; rewind-or-replace decision tree.
- **Tool:** C13.
- **Flags:** N + T + D.

**M4-L07 `motores-monofasicos`: Motores monofásicos: fase partida, capacitor y aplicaciones**
- **Obj:** Identify single-phase motor types, connect their windings and capacitors, and reverse them.
- **Key:** main and auxiliary windings; centrifugal switch; start capacitor vs permanent-split capacitor (PSC); pumps and compressors; capacitor testing after discharge; built-in thermal protector.
- **Fig:** split-phase; capacitor-start; PSC; reversing terminal board.
- **Flags:** S (capacitor discharge), F.

**M4-L08 `generadores-sincronos-y-plantas-electricas`: Generadores: alternador síncrono y plantas eléctricas**
- **Obj:** Explain the alternator and the "planta eléctrica", and estimate generator size taking motor starting into account.
- **Key:** excitation and automatic voltage regulator (AVR); f = P·n/120; governor; prime vs standby rating; transient dip on motor starting; code letters (Tabla 430.7(B)); Sección 445; carbon monoxide, fuel and siting.
- **Fig:** alternator section; block diagram of engine, alternator, AVR and controller; voltage dip when a motor starts.
- **Tool:** C11.
- **Flags:** N + T + S + D.

**M4-L09 `transferencia-ups-y-sistemas-fotovoltaicos`: Energía de respaldo: transferencia, UPS y sistemas fotovoltaicos con baterías**
- **Obj:** Describe safe connection of a backup source through a transfer switch, and compare generator, UPS and PV with storage.
- **Key:** backfeed danger to linemen; manual and automatic transfer; 3- vs 4-pole transfer and separately derived systems; Secciones 700, 701 and 702; offline, line-interactive and online UPS; PV module, string, and grid-tie, off-grid and hybrid inverters; lead-acid vs LiFePO4; Sección 690 (the CEN 2009 text predates current technology, so writers must say so); DC hazards.
- **Fig:** one-line with a transfer switch; backfeed illustration; hybrid PV + battery + grid + generator one-line.
- **Tool:** C11.
- **Flags:** N + S/alta + D + T.

### 1.5 Module 5 `control`: level intermedio to avanzado, about 5 h plus practices

Canonical designations, used in all content and simulators:

| Designation | Element |
|---|---|
| -Q1 | Main disconnect or breaker |
| -F1 | Power fuses (optional) |
| -F2 | Overload relay |
| -F3 | Control fuse or breaker |
| -F4 | Phase/voltage monitoring relay |
| -S0 | Emergency stop |
| -S1 | Stop |
| -S2 | Start / forward |
| -S3 | Reverse |
| -K1 | Line or forward contactor |
| -K2 | Reverse or star contactor |
| -K3 | Delta contactor |
| -K4 | Timer |
| -H1 | Run lamp |
| -H2 | Fault lamp, always, in every diagram |
| -H3 | Secondary state lamp |
| -M1 | Motor |
| -T1 | Control transformer |
| -X1 | Terminal strip |
| -B1… | Sensors |

**M5-L01 `esquemas-de-mando-simbologia-iec-y-elementos-de-mando`: Esquemas de mando y potencia: simbología IEC 60617, pulsadores y señalización**
- **Obj:** Read and draw power and control diagrams with IEC 60617 symbols, designations, terminal numbering and cross-references, and identify push buttons, selectors and pilot lights with their standard colours.
- **Key:** power vs control circuits; developed diagram with numbered rungs ("vías"); device letter codes; terminal function digits; contact mirror under each coil; wire numbers; NO/NC contacts, mushroom E-stop, selectors, pilot lights; IEC 60204-1 colours; ANSI/NEMA equivalents; sidebar on IEC 81346-2:2019 letter codes (-Q, -P, -B).
- **Fig:** symbol sheet; fully labelled DOL power and control diagrams; contact mirror; colour table.
- **Tool:** SIM-01; fichas F03, F04, F06.
- **Flags:** N, plus owner decision D1.

**M5-L02 `contactores-reles-y-temporizadores`: Contactores, relés auxiliares y temporizadores**
- **Obj:** Explain how a contactor works, select it by utilization category and coil voltage, and use on-delay and off-delay timers.
- **Key:** electromagnet and shading ring; main and auxiliary contacts; AC-1/AC-3/AC-4 (IEC 60947-4-1); rated operational current and power; coil voltages (24 V DC, 120 V AC, 220/240 V AC); mechanical and electrical life; auxiliary blocks; control and interface relays; on-delay, off-delay, star-delta and multifunction timers (15-16 and 15-18); timing diagrams; coil test.
- **Fig:** contactor cutaway; symbol with terminals; timing diagrams; a generic selection table.
- **Tool:** SIM-01.
- **Flags:** F + N.

**M5-L03 `proteccion-y-supervision-del-motor`: Protección del motor: relé térmico, guardamotor y relés de supervisión de red**
- **Obj:** Set an overload relay, choose between a thermal relay, a guardamotor and an electronic relay, and apply phase and voltage monitoring relays against grid faults.
- **Key:** bimetal; trip class 10/20/30; setting from nameplate current; manual vs automatic reset (danger of automatic); guardamotor; PTC thermistor relay; monitoring relay for phase loss, phase sequence, under- and overvoltage and asymmetry; restart delay after outages; contacts 11-12/11-14.
- **Fig:** class 10 and 20 trip curves; monitoring relay in the control circuit; guardamotor + contactor.
- **Tool:** SIM-01 (phase-loss fault), C05.
- **Flags:** N (430.32), F, D.

**M5-L04 `arranque-directo-con-retencion`: Arranque directo con retención y mando desde varios puntos**
- **Obj:** Analyse, wire in the simulator and verify DOL with seal-in, and explain why 3-wire control prevents automatic restart after an outage.
- **Key:** seal-in through 13-14; 2-wire vs 3-wire control; no-voltage release; stop has priority; multiple stations (stops in series, starts in parallel); jog; signalling.
- **Fig:** DOL power; DOL control; 2-wire vs 3-wire; two-station control.
- **Tool:** SIM-01 (challenges R1–R5); ficha F11.
- **Practices:** P10, P11.
- **Spaced retrieval:** M1-L03, M1-L05, M5-L02.
- **Flags:** S/baja.

**M5-L05 `inversion-de-giro-con-enclavamientos`: Inversión de giro con enclavamiento eléctrico y mecánico**
- **Obj:** Explain and verify a reversing starter with electrical, push-button and mechanical interlocks, and limit travel with limit switches.
- **Key:** swapping L1 and L3; the short circuit if both contactors close; interlock through 21-22; mechanical interlock; push-button interlock; reversing through stop vs direct reversal (plugging); limit switches on gates and hoists.
- **Fig:** K1/K2 power circuit; control with all three interlocks; gate with limit switches.
- **Tool:** SIM-03.
- **Practice:** P12.
- **Flags:** S, F.

**M5-L06 `arranque-estrella-triangulo`: Arranque estrella–triángulo: secuencia, temporizador y ajuste del térmico**
- **Obj:** Explain the current and torque reduction, check that the motor is suitable, set the timer and overload, and follow the contactor sequence.
- **Key:** about one-third current and torque in star; 6- or 12-lead motor whose Δ voltage equals the network voltage; K1 line, K2 star, K3 delta, K4 timer; about 50 ms changeover pause; K2/K3 interlock; overload at 0,58·I_n when placed in the winding phases; open-transition current spike.
- **Fig:** power; control; current and torque curves for Y, Δ and DOL; terminal box with links removed.
- **Tool:** SIM-04, C07.
- **Practice:** P13.
- **Flags:** F + N.

**M5-L07 `sensores-industriales-y-control-de-nivel`: Sensores industriales y control de nivel de bombas**
- **Obj:** Select and wire discrete sensors and design pump level control.
- **Key:** dry contact vs electronic sensor; 2-, 3- and 4-wire; PNP (sourcing) vs NPN (sinking); BN/BU/BK colours (IEC 60947-5-2); sensing distance; hydropneumatic-system pressure switch; float switch; electrode level relay; dry-run protection; low tank and high tank; IIoT sidebar (4–20 mA, IO-Link).
- **Fig:** PNP vs NPN wiring to a relay or PLC; cistern + roof-tank control; pressure switch hysteresis.
- **Tool:** SIM-06.
- **Practice:** P14.
- **Flags:** F + D.

**M5-L08 `arrancadores-suaves-y-variadores-de-frecuencia`: Arrancadores suaves y variadores de frecuencia**
- **Obj:** Compare starting methods, connect a soft starter and a VFD, and set their basic parameters safely.
- **Key:**
  - soft starter: thyristors, ramp, current limit, bypass contactor;
  - VFD: rectifier, DC bus, IGBT inverter, PWM, V/f;
  - L1-L3 vs U-V-W terminals; never open an output contactor while the motor runs; shielded cable and grounding;
  - parameters: nameplate data, ramps, min/max frequency, command source; DI and AI (0–10 V, 4–20 mA);
  - typical faults: overcurrent, DC-bus overvoltage, undervoltage; harmonics and bearing currents;
  - single-phase supply to a three-phase VFD (derating); DC-bus discharge time.
- **Fig:** VFD block diagram; power and control wiring; starting-current comparison DOL / Y-Δ / soft / VFD.
- **Tool:** SIM-09.
- **Practice:** P16.
- **Flags:** S + F/alta + N.

**M5-L09 `introduccion-al-plc-y-lenguaje-ladder`: Introducción al PLC: del esquema de relés al lenguaje ladder**
- **Obj:** Describe PLC architecture and scan cycle and translate DOL seal-in to ladder (IEC 61131-3), wiring the stop button correctly.
- **Key:** CPU, I/O and power supply; scan cycle; LD, FBD, ST and SFC; seal-in in ladder; a stop button wired NC (fail-safe) is programmed as an NO contact; TON timer; OpenPLC and CODESYS; the E-stop must not depend only on the PLC.
- **Fig:** PLC blocks; I/O wiring; ladder rung equivalent to DOL.
- **Tool:** SIM-08.
- **Practice:** P17.
- **Flags:** F, S/baja.

### 1.6 Module 6 `seguridad`: level básico to intermedio, about 4.5 h. Every lesson is `safetyCritical: true`.

**M6-L01 `riesgo-electrico-y-efectos-de-la-corriente`: El riesgo eléctrico: choque, arco y efectos de la corriente en el cuerpo**
- **Obj:** Explain how current harms the body, what aggravates a shock, and how shock, arc flash and arc blast differ.
- **Key:** direct and indirect contact; IEC 60479-1 thresholds (from the data file); path, time and body resistance (sweat); burns; arc flash vs arc blast; secondary injuries.
- **Fig:** simplified time–current zones; current paths; arc in a panel.
- **Flags:** S + M + T.

**M6-L02 `marco-legal-lopcymat-inpsasel-y-nt-04-2023`: Marco legal venezolano: LOPCYMAT, Reglamento, NT-04-2023 e INPSASEL**
- **Obj:** Identify workers' and employers' rights and duties under current Venezuelan law.
- **Key:** LOPCYMAT (G.O. 38.236, 26-07-2005); Reglamento Parcial (Decreto 5.078, 2006); INPSASEL; Servicio de SST; Comité de Seguridad y Salud Laboral; Delegados de Prevención; Programa de SST under NT-04-2023 (in force since 12-09-2023; NT-01-2008 is repealed); risk notification; accident declaration; refusing work under imminent danger; NFPA 70E and OSHA as international good practice, not Venezuelan law.
- **Fig:** the actors (company, committee, delegates, INPSASEL); timeline of the norms; accident notification flow.
- **Note:** every article number cited must be verified.
- **Flags:** L/alta + D.

**M6-L03 `cinco-reglas-de-oro-y-trabajo-sin-tension`: Trabajo sin tensión: las cinco reglas de oro**
- **Obj:** Apply the sequence that creates an electrically safe work condition and verify absence of voltage with a suitable tester.
- **Key:** the five golden rules; NFPA 70E electrically safe work condition (ESWC; 120.6 in the 2024 edition, re-check against 2027); multiple sources and backfeeds; stored energy; temporary protective grounding; test the tester before and after.
- **Fig:** the five rules illustrated; decision flowchart; one-line with grid + generator showing every point to open.
- **Tool:** SIM-05 LOTO gating.
- **Flags:** S + N/alta.

**M6-L04 `bloqueo-y-etiquetado-loto`: Bloqueo y etiquetado (LOTO): procedimiento y bloqueo grupal**
- **Obj:** Carry out individual and group lockout/tagout on a motor starter.
- **Key:** written procedure; energy inventory (electrical, mechanical, pneumatic, hydraulic, gravity, thermal); one person, one lock, one key; multi-lock hasp; group lockbox; "PELIGRO – NO OPERAR" tag; try-start plus measurement; shift change; removing an absent worker's lock; OSHA 1910.147 and NFPA 70E Art. 120 as references.
- **Fig:** lockout devices; the 8-step sequence; group lockbox.
- **Tool:** SIM-05; ficha F13.
- **Practice:** P19.
- **Flags:** S/alta + N.

**M6-L05 `equipo-de-proteccion-personal-electrico`: Equipo de protección personal para trabajos eléctricos**
- **Obj:** Select, inspect and use PPE for electrical risk.
- **Key:** COVENIN 2237-89; hierarchy of controls; dielectric glove classes, air-inflation test, leather protectors and test dates; arc-rated clothing (ATPV/EBT, cal/cm²) and PPE categories; face shield and balaclava; class E helmet; dielectric footwear; 1000 V insulated tools (IEC 60900); no synthetic clothing in hot weather; no jewellery.
- **Fig:** head-to-toe PPE; 5-step glove inspection; glove class label.
- **Tool:** ficha F14.
- **Practice:** P20.
- **Flags:** S + N + T/alta.

**M6-L06 `evaluacion-de-riesgos-fronteras-y-arco-electrico`: Evaluación de riesgos eléctricos: fronteras de aproximación y arco eléctrico**
- **Obj:** Perform a basic shock and arc-flash risk assessment, read an arc-flash label, and determine approach boundaries.
- **Key:** shock risk assessment (130.4); limited and restricted approach boundaries; qualified vs unqualified person; arc-flash risk assessment (130.5); incident-energy vs PPE-category method; arc-flash boundary; energized work permit (130.2); justification for energized work; ART and "permiso de trabajo" as used in Venezuelan industry; the 2027 additional-person requirement (to be verified).
- **Fig:** concentric boundaries; annotated arc-flash label; energized-work decision tree.
- **Flags:** S + N + T/alta.

**M6-L07 `senalizacion-orden-alturas-y-espacios-confinados`: Señalización, orden y limpieza, trabajos en altura y espacios confinados**
- **Obj:** Apply safety signage (NVF 187:2003), keep the work area orderly, and recognise working-at-height and confined-space hazards.
- **Key:** sign colours and shapes; electrical-hazard sign; barricading; 5S; fibreglass ladders and the 4:1 rule; harness and anchorage; vaults and transformer basements: atmosphere testing, permit, attendant.
- **Fig:** sign table; ladder at 4:1; vault hazards.
- **Flags:** S + N + D.

**M6-L08 `higiene-ocupacional-en-el-trabajo-electrico`: Higiene ocupacional: iluminación, ruido, calor y agentes químicos**
- **Obj:** Recognise the physical, chemical and ergonomic agents in electrical work and how to control them.
- **Key:** lighting (COVENIN 2249-93) and the lux meter; noise and hearing conservation (exact COVENIN norm to verify); heat stress; battery electrolyte and hydrogen; PCB/askarel; SF6; solvents; ergonomics; fatigue and shift work.
- **Fig:** lux table (from the data file); PCB transformer label; ventilated battery room.
- **Flags:** N + T + S + D.

**M6-L09 `emergencias-primeros-auxilios-e-incendios-electricos`: Respuesta a emergencias: rescate, primeros auxilios e incendios eléctricos**
- **Obj:** Act on an electrical accident without becoming a second victim, activate emergency services, and choose the right extinguisher.
- **Key:** de-energise before touching; insulating hook (low voltage only); call 911 (VEN 911); CPR and AED (refer learners to certified training, for example Cruz Roja Venezolana); burns; medical check after any shock; class C electrical fires: CO₂ or dry chemical powder (PQS), never water; COVENIN 1040 (verify); emergency plan; incident report (link to M6-L02).
- **Fig:** rescue sequence; extinguisher selection; chain of survival.
- **Flags:** S + M + D/alta.

### 1.7 Prácticas de taller: decision and list

**Decision.** Practices are their own content type (`practica`, coded P01–P20).
- Each belongs to a module and is listed on that module's page after its lessons.
- A cross-module index at `/practicas/` (titled "Taller") groups them all.
- **Why a separate type:** practices need a different template (materials, risk analysis, cold tests, rubric) and stricter safety gating.
- **Why attached to modules:** practice stays next to the theory it applies.
- **Why M5 has nine:** the user grouped "prácticas de taller" under control, so M5 holds the core wiring progression.
- **No workshop available:** every practice includes a "Simúlalo primero / variante sin taller" path (site simulators or CADe_SIMU), because many learners have no bench.

**Practice template sections** (1 000–1 600 words each):
1. Datos (code, level, duration, mode: supervised workshop or simulator)
2. Objective and competencies
3. Mandatory prerequisites
4. Simúlalo primero (simulator plus a specific challenge)
5. Materials, equipment and tools, with ratings
6. Required PPE
7. ART: hazard / consequence / control
8. Power and control diagrams plus a wire list (terminal to terminal, wire number)
9. Assembly steps, each with a "Verifica:" checkpoint
10. Prueba en frío (de-energised continuity test) with a table of expected values
11. Commissioning: control circuit first, then power, with the instructor
12. Record sheet, printable
13. Common faults and how to find them
14. 3–5 closing questions
15. Rubric of 8–12 items (safety, wiring, tidiness, function, documentation)
16. Variante sin taller

**Safety rules for all practices:**
- Every practice is `safetyCritical: true`.
- Mains-voltage steps require an instructor.
- For beginners, recommend control at 24 V via -T1, with 120 V AC control as the realistic variant.

| Code / slug | Title | Module | Simulator / links |
|---|---|---|---|
| P01 `p01-medicion-segura-en-circuito-ramal` | Medición segura de tensión y continuidad en un circuito ramal | M2 | M2-L01/L02 |
| P02 `p02-corrientes-secuencia-y-desbalance-de-motor` | Corrientes, secuencia de fases y desbalance de un motor | M2 | C14 |
| P03 `p03-prueba-de-aislamiento-de-motor` | Prueba de aislamiento e índice de polarización de un motor | M2 | C10 |
| P04 `p04-medicion-de-puesta-a-tierra` | Medición de puesta a tierra por caída de potencial | M2 | — |
| P05 `p05-circuito-de-iluminacion-y-tomacorrientes` | Circuito ramal: interruptor sencillo, de tres vías y tomacorriente con tierra | M3 | — |
| P06 `p06-armado-y-verificacion-de-subtablero` | Armado y verificación de un subtablero con GFCI y DPS | M3 | — |
| P07 `p07-identificacion-de-puntas-y-conexion-de-motor` | Identificación de puntas y conexión Y/Δ y 230/460 V | M4 | F10 |
| P08 `p08-relacion-y-polaridad-de-transformador` | Relación y polaridad de un transformador (baja tensión) | M4 | C08 |
| P09 `p09-planta-electrica-con-transferencia-manual` | Conexión de planta con transferencia manual (demostración supervisada) | M4 | S/alta |
| P10 `p10-arranque-directo-con-retencion` | Arranque directo con retención y señalización | M5 | SIM-01 |
| P11 `p11-mando-desde-dos-puntos-y-paro-de-emergencia` | Mando desde dos puntos con paro de emergencia | M5 | SIM-01 variant |
| P12 `p12-inversion-de-giro` | Inversión de giro con enclavamientos | M5 | SIM-03 |
| P13 `p13-arranque-estrella-triangulo` | Arranque estrella–triángulo | M5 | SIM-04 |
| P14 `p14-control-de-bomba-por-nivel-con-supervision-de-fases` | Bomba con control de nivel y relé de supervisión de fases | M5 | SIM-06 |
| P15 `p15-arranque-secuencial-de-dos-motores` | Arranque secuencial de cintas transportadoras | M5 | SIM-07 |
| P16 `p16-puesta-en-marcha-de-variador` | Puesta en marcha y parametrización básica de un variador | M5 | SIM-09 |
| P17 `p17-arranque-con-retencion-en-plc` | Arranque con retención programado en PLC | M5 | SIM-08 |
| P18 `p18-diagnostico-de-fallas-en-tablero-de-mando` | Diagnóstico de fallas inyectadas por el instructor | M5 | SIM-05 |
| P19 `p19-bloqueo-y-etiquetado-de-un-arrancador` | Bloqueo y etiquetado de un arrancador | M6 | SIM-05 |
| P20 `p20-inspeccion-de-guantes-y-epp` | Inspección de guantes dieléctricos y EPP | M6 | F14 |

### 1.8 Module and landing pages

**Module page content:**
- 150–250-word overview and "Al terminar podrás…" (3–5 outcomes);
- list of lessons and practices;
- fichas and exercise set;
- estimated hours and prerequisites;
- (phase 2) "Prueba de módulo": 15 questions sampled from the quizzes and the exercise bank.

**Module frontmatter:** `number, slug, title, description, level, hours, lessons[], practices[], fichas[], exerciseSet, icon`.

**Home page content to replace:** hero copy saying "gratis y abierto, sin registro"; the 8-area map; an "Empieza aquí" CTA; the simulator preview. The email form is optional, changed to "Avísame de nuevas lecciones" (Decision D9).

---

## 2. Lesson anatomy

### 2.1 Sections in order, with word budgets

| # | Section (Spanish heading) | Required? | Budget |
|---|---|---|---|
| 0 | Hook "¿Por qué importa?": a real scenario in a Venezuelan plant or workshop | Yes | 40–80 |
| 1 | "Antes de empezar": 2 retrieval prompts from prerequisites, answers collapsible | Yes, except M1-L01 | 40–80 |
| 2 | "Lo que vas a lograr": rendered from `objectives` (2–4, measurable verbs: calcular, identificar, conectar, medir, verificar) | Yes | auto |
| 3 | "Términos clave": 3–5 `keyTerms`, each with a one-line definition linked to the glossary | Yes | 60–120 |
| 4 | Concept blocks 1–4, each with an H2, one `<Figura>` and one `<Comprueba>` micro-question (not scored) | Yes | 200–350 each, about 1 000–1 200 total |
| 5 | "Ejemplo resuelto": every step has a "¿Por qué?", units at every step, and a closing sanity check | Yes (in descriptive lessons, a worked procedure or diagnosis) | 150–300 |
| 6 | "Ahora tú": a faded example with 2–3 hidden steps, each a retrieval prompt with a reveal | Yes | 100–200 |
| 7 | "En Venezuela": local context | Required when the lesson has a D flag, otherwise optional | 60–150 |
| 8 | "Seguridad": signal word PELIGRO / ADVERTENCIA / PRECAUCIÓN | Required in M2–M6 | 60–150 |
| 9 | "Errores comunes": 2–4 misconceptions, each with its correction | Yes | 90–180 |
| 10 | "Practica": a concrete simulator or calculator task with its expected result | Yes when a tool exists | 50–100 |
| 11 | "Autoevaluación": `<Quiz>` with 6–8 items | Yes | separate file |
| 12 | "Resumen" (5 bullets) plus the ficha download | Yes | 80–120 |
| 13 | "Normas y fuentes": citations with editions | Yes | list |

**Totals per lesson:**
- Prose of 1 400–1 900 words (target 1 600), plus examples of about 400.
- Reading time 8–12 minutes (at about 170 wpm for technical Spanish on mobile).
- Total engagement 25–35 minutes. `duration` holds the total; `readingTime` holds the reading part.

**Mobile-first rules:**
- Paragraphs of at most 70 words, one idea each.
- Tables of at most 4 columns, otherwise `<TablaDesplazable>`.
- Display formulas on their own line, followed by a "donde:" legend of variables.
- Nothing may depend on hover.
- Figures use a viewBox width of 440–480.
- Images under 60 KB. Lesson payload under 400 KB excluding fonts (bandwidth in Venezuela is limited).

### 2.2 Lesson frontmatter

```yaml
---
code: M5-L04
title: "Arranque directo con retención y mando desde varios puntos"
description: "Cómo funciona el arranque directo con contacto de retención y por qué el mando de tres hilos evita el rearranque tras un corte."  # 120–155 chars
module: control
order: 4
level: intermedio                 # basico | intermedio | avanzado
duration: 30                      # min, whole lesson
readingTime: 11
objectives:
  - "Explicar la función del contacto de retención -K1 (13-14)."
  - "Comparar el mando de dos hilos y de tres hilos ante un corte de energía."
  - "Cablear en el simulador un mando desde dos puntos."
keyTerms: [arranque-directo, contacto-de-retencion, mando-de-tres-hilos, paro-prioritario]
prerequisites: [M5-L01, M5-L02, M5-L03]
spacedFrom: [M1-L03, M1-L05, M5-L02]   # sources for retrieval items
tools:
  - { kind: simulador, id: arranque-directo, challenges: [r1, r3] }
practices: [P10, P11]
ficha: F11
quiz: m5-l04
figures: [m5-l04-f01-potencia-dol, m5-l04-f02-mando-dol, m5-l04-f03-dos-y-tres-hilos, m5-l04-f04-dos-puntos]
norms: ["CEN Sección 430", "IEC 60617", "IEC 60204-1"]
safetyCritical: false
review:
  status: pendiente               # borrador | pendiente | revisado | aprobado
  flags: [normativa, seguridad]   # union of inline <Revision> types
  highestSeverity: media          # baja | media | alta
  reviewer: null
  reviewedOn: null
  notes: ""
draft: true
version: "1.0"
updated: 2026-11-18
---
```

### 2.3 MDX components that writers use

- `<Termino slug>` for an inline glossary link.
- `<Figura id alt pie>`. Alt text is mandatory and must describe function, not appearance.
- `<Formula>`, using KaTeX.
- `<Comprueba>` for an inline micro-check.
- `<EjemploResuelto>` and `<EjemploGuiado>` with `<Datos>`, `<Paso>`, `<Porque>`, `<Resultado>` and `<Comprobacion>`.
- `<EnVenezuela>`.
- `<Seguridad nivel="peligro|advertencia|precaucion">`.
- `<ErroresComunes>`.
- `<Herramienta tipo id reto>`.
- `<Quiz id>`.
- `<Resumen>`.
- `<FichaDescarga id>`.
- `<Norma ref>`.
- `<Revision>` (§2.6).
- `<ValorTabla>` (§8.2).
- `<TablaDesplazable>`.

**Worked-example encoding:**
```mdx
<EjemploResuelto titulo="Corriente de un calentador de 1500 W a 120 V">
  <Datos>P = 1500 W · V = 120 V</Datos>
  <Paso n="1" titulo="Elige la fórmula">$I = \dfrac{P}{V}$ <Porque>Conoces potencia y tensión; la carga es resistiva (FP = 1).</Porque></Paso>
  <Paso n="2" titulo="Sustituye con unidades">$I = \dfrac{1500\ \text{W}}{120\ \text{V}} = 12{,}5\ \text{A}$</Paso>
  <Resultado>I = 12,5 A</Resultado>
  <Comprobacion>12,5 A × 120 V = 1500 W ✓. Un circuito de 20 A lo soporta.</Comprobacion>
</EjemploResuelto>

<EjemploGuiado titulo="El mismo calentador a 240 V">
  <Paso n="1" visible>…</Paso>
  <Paso n="2" oculto pregunta="¿Cambia la resistencia si el calentador es de 240 V nominales?">…</Paso>
  <Paso n="3" oculto respuesta="6.25" unidad="A" tolerancia="0.05">…</Paso>
</EjemploGuiado>
```

### 2.4 Quiz schema

One YAML file per lesson at `quizzes/<lesson-id>.yaml`. Machine numbers in YAML use a decimal point. The UI displays a decimal comma, and the answer input accepts either.

**Composition rule for each quiz (6–8 items):**
- 3–5 items on the lesson's new content:
  - at least 1 `numeric` in any calculation lesson;
  - at least 1 `fault` or diagram item in any diagram lesson;
  - at least 1 `ordering` in any procedure lesson.
- 2–3 spaced items (`spacedFrom`): one from the previous one or two lessons and one from an earlier module.
- Every option has its own feedback, and every item has an `explanation`.
- The pass threshold of 0,8 is advisory only. Retries reshuffle the items.

```yaml
id: m5-l04
lesson: M5-L04
passThreshold: 0.8
questions:
  - id: m5-l04-q01
    type: mcq                 # mcq | multi | truefalse | numeric | ordering | matching | fault
    prompt: "¿Qué función cumple -K1 (13-14) conectado en paralelo con -S2?"
    options:
      - { id: a, text: "Mantener energizada la bobina al soltar -S2.", correct: true,
          feedback: "Correcto: crea un camino paralelo a -S2; por eso se llama retención." }
      - { id: b, text: "Proteger el motor contra sobrecarga.",
          feedback: "Eso lo hace -F2: su contacto 95-96 abre el circuito de la bobina." }
      - { id: c, text: "Encender -H1.",
          feedback: "-H1 se alimenta por otro contacto NA de -K1 (43-44), en otra vía." }
    explanation: "…"
    bloom: comprender          # recordar | comprender | aplicar | analizar
    difficulty: 1              # 1–3
    anchor: "#retencion"
  - id: m5-l04-q02
    type: numeric
    prompt: "Placa: 13,6 A, FS 1,15. ¿Ajuste máximo del relé -F2?"
    answer: 17.0
    tolerance: { mode: abs, value: 0.2 }   # abs | rel
    unit: "A"
    unitChoices: null          # optional ["mA","A","kA"] to test unit sense
    displayDecimals: 1
    commonErrors:
      - { value: 15.64, tolerance: { mode: abs, value: 0.1 },
          feedback: "Usaste 115 %. Con FS ≥ 1,15 se permite hasta 125 % de la corriente de placa." }
    explanation: "13,6 A × 1,25 = 17,0 A"
    review: { type: normativa, ref: "CEN Sección 430.32(A)(1)", status: pendiente }
  - id: m5-l04-q03
    type: fault
    diagram: sim-01-mando          # SVG whose element IDs match the hotspot IDs
    symptom: "El motor marcha solo mientras se mantiene presionado -S2."
    prompt: "Toca el elemento más probablemente defectuoso."
    hotspots:                      # also rendered as an accessible button list
      - { id: s1-11-12, label: "-S1 (11-12)", feedback: "Si -S1 estuviera abierto, nunca arrancaría." }
      - { id: k1-13-14, label: "-K1 (13-14) y su cableado", correct: true, feedback: "…" }
      - { id: k1-a1-a2, label: "Bobina -K1", feedback: "Con la bobina abierta tampoco marcharía al pulsar." }
    explanation: "…"
  - id: m5-l04-q04
    type: ordering
    prompt: "Ordena lo que ocurre al pulsar -S2."
    items: ["Se cierra -S2 (13-14)", "Se energiza la bobina -K1", "Cierran los contactos principales y 13-14", "Se suelta -S2 y la retención mantiene la bobina"]  # authored in the correct order
    feedback: "…"
  - id: m5-l04-q05
    type: truefalse
    statement: "Con mando de dos hilos el motor rearranca solo al regresar la energía."
    answer: true
    feedback: "…"
  - id: m5-l04-q06
    type: matching
    prompt: "Relaciona cada borne con su función."
    pairs: [{ left: "A1-A2", right: "Bobina" }, { left: "95-96", right: "NC del relé térmico" }, { left: "97-98", right: "NA del relé térmico" }]
  - id: m5-l04-q07
    type: mcq
    spacedFrom: M1-L04
    prompt: "Con -S1 abierto, ¿qué lee un voltímetro entre 11 y 12 de -S1?"
    # …
```

### 2.5 Diagram briefs and netlists

Writers do not draw SVG. For each figure they deliver a brief, and a diagram agent builds the figure from a shared IEC 60617 symbol library. Control diagrams carry a netlist so that static figures, `fault` hotspots and simulators all use the same element IDs, formatted `<designation>-<terminals>` in lowercase (for example `k1-13-14`, `f2-95-96`, `k1-a1-a2`).

```yaml
id: m5-l04-f02-mando-dol
type: mando                 # mando | potencia | unifilar | multifilar | plano | fasorial | onda | curva | ilustracion | tabla
standard: IEC 60617         # NTF 398 for building plans, NTF 391 for power one-lines
control: "120 V CA (L1–N) desde -F3"
rails: [L1, N]
rungs:
  - n: 1
    series: [f3-1-2, f2-95-96, s1-11-12, {parallel: [[s2-13-14], [k1-13-14]]}, k1-a1-a2]
  - n: 2
    series: [k1-43-44, h1-x1-x2]
  - n: 3
    series: [f2-97-98, h2-x1-x2]
mirror: { k1: { "13-14": 1, "43-44": 2, "1-2/3-4/5-6": potencia } }
alt: "Esquema de mando de arranque directo: …"
orientation: vertical
```

**SVG style rules:**
- Colours come from CSS variables or `currentColor`, so one file renders on the dark site and in light print.
- Main stroke 2; dashed mechanical linkage 1,5.
- JetBrains Mono for labels: designations at 12 or more viewBox units, terminal numbers at 10 or more. The current site uses 9, which is too small.
- Vertical ladder with L1 at the top and N at the bottom, rung numbers along the bottom, and the contact mirror under each coil.

**Inventory:** about 185 lesson figures, about 40 practice figures and about 25 ficha figures, for roughly 250 SVGs in total.

### 2.6 Inline review flags

```mdx
<Revision id="m5-l03-r02" tipo="normativa" ref="CEN Sección 430.32(A)(1)"
  severidad="alta" confianza="media" estado="pendiente"
  motivo="Porcentajes tomados de NEC 2005/2008; confirmar contra el texto del CEN 2009.">
El relé de sobrecarga se ajusta a no más de 125 % de la corriente de placa cuando…
</Revision>
```

- **Prop values:**
  - `tipo`: normativa | tabla | seguridad | medico | legal | dato-local | fabricante.
  - `severidad`: baja | media | alta.
  - `confianza` is the writer's confidence: alta | media | baja.
  - `estado`: pendiente | corregido | aprobado. Optional `revisadoPor` and `fecha`.
- **IDs:** `{lesson}-r{nn}`, unique. The wrapper stays in place after approval, as an audit trail.
- **Rendering:**
  - `pendiente` shows an amber dashed callout labelled "En revisión técnica".
  - `aprobado` renders with no visual marker.
- **Build outputs:**
  - a report page `/revision/` (noindex) plus a CSV export for the owner, listing every open flag with its lesson, type, severity, reference and reason;
  - `review.flags` and `highestSeverity` derived automatically into frontmatter.

---

## 3. Glossary

**Size and coverage:**
- About 300 terms at full scope; 150 in the MVP.
- Rough split by category, after overlaps are removed: fundamentos 50, medición 30, instalaciones 60, máquinas 50, control 55, seguridad 40, siglas 40.

**How terms are selected, in this order:**
1. The union of all lessons' `keyTerms` (53 × 4 gives about 160 unique terms).
2. Terms that appear in simulator, calculator and ficha UIs (AC-3, 95-96, FS, clase 10…).
3. Definitions in CEN Sección 100 that fall within scope (about 40).
4. NFPA 70E Art. 100 safety terms (about 20).
5. Acronyms: CEN, NEC, LOTO, EPP, VFD, PLC, GFCI, DPS, ATS, UPS, AWG, THHN, FLC, ART…
6. Venezuelan colloquialisms. These are recorded as `regionalismos` on an entry, not as entries of their own.

**Exclusion rule:** any term not used in at least one lesson, ficha or tool is left out.

**Writing rules:**
- Open with the genus ("Dispositivo que…", "Magnitud que…").
- Definition of at most 50 words, non-circular, with one practical example.
- No verbatim CEN or NFPA definitions: paraphrase and cite.

```yaml
term: "Corriente de plena carga"
slug: corriente-de-plena-carga
acronym: "FLC"
english: "Full-load current"
category: maquinas            # fundamentos | medicion | instalaciones | maquinas | control | seguridad | normativa | siglas
definition: "Corriente que toma un motor al entregar su potencia nominal… (≤ 50 palabras)"
extended: ""                  # optional, ≤ 120 words
symbol: "I_{pc}"
unit: "amperio"
unitSymbol: "A"
formula: null
synonyms: ["corriente nominal (uso común)"]
regionalisms: [{ term: "amperaje", note: "coloquial; en textos técnicos usa «corriente»" }]
related: [corriente-nominal, factor-de-servicio, placa-de-datos]
source: { norm: "CEN", ref: "Sección 430.6(A)(1)" }
figure: null
review: { status: pendiente, type: normativa }
# lessons: generated automatically as backlinks; never authored
```

**Features:** an A–Z index, a category filter, search, an individual page per term (useful for "qué es…" searches), and an IEC Electropedia cross-check link where one exists.

---

## 4. Fichas (one-page downloads)

**Paper format and print rules:**
- **Format:** Venezuela officially adopted A4 in 1962, but Carta (216 × 279 mm) remains the common paper. Ship one PDF in Carta size, with all content inside the A4∩Carta safe box (210 × 279 mm) and margins of at least 12 mm. That leaves a usable 186 × 255 mm, which prints at actual size on either paper without clipping or scaling.
- **Black-and-white legibility:** white background, no dark fills, colour only as a redundant cue (pair it with patterns or labels), because many prints are photocopies.
- **Type sizes:** body at least 9 pt, tables at least 8 pt, lines at least 0,5 pt, fonts embedded.
- **File size:** vector PDF under 300 KB.
- **HTML twin:** each ficha also has an accessible HTML page.
- **Header:** logo, title, code Fxx, version, date, review status.
- **Footer:** URL, a QR code to the lesson, the license, and "Material educativo: verifica siempre con el CEN vigente".

| Code | Title | Content outline | Flags |
|---|---|---|---|
| F01 | Fórmulas esenciales de electricidad | Ohm and power (DC, 1φ, 3φ); RMS; X_L, X_C, Z; P, Q, S, FP; n_s and slip; HP/CV/kW conversions | baja |
| F02 | Sistemas de tensión en Venezuela | 120/240, 208Y/120, 480Y/277 and 480 Δ diagrams with expected L-N, L-L and L-G readings; 13,8 and 34,5 kV; phase naming | D |
| F03 | Simbología IEC 60617 para mando y potencia | about 40 symbols plus letter codes (-Q, -F, -K, -S, -H, -M, -T, -X, -B) and the IEC 81346 note | N |
| F04 | Numeración de bornes | contactor (1/L1…6/T3, 13-14, 21-22, 43-44, A1-A2); overload (95-96, 97-98); timers (15-16-18); monitoring relay (11-12-14); function-digit rules | N, F |
| F05 | Simbología de planos (NTF 398 / NTF 391) | outlets, switches, luminaires, panels, special outlets; one-line symbols | N |
| F06 | Colores normalizados | 200.6 neutral, 250.119 ground, common phase practice (not mandated); IEC 60204-1 push buttons and lamps; sensor BN/BU/BK | N, D |
| F07 | Conductores: calibres y ampacidad | AWG/kcmil ↔ mm² extract; Tabla 310.16 Cu 60/75/90 °C extract (14 AWG–500 kcmil); ambient and grouping factors; 240.4(D); 110.14(C) | T/alta |
| F08 | Caída de tensión | formulas; 3 %/5 % (informational); Tabla 8 R extract; worked mini-example | T/alta |
| F09 | Motores: corriente y protección (Sección 430) | 430.250 extract (208/230/460 V); 125 %, 115/125 % rules; Tabla 430.52 %; 430.110; calculation flow | T/alta |
| F10 | Placa y conexiones de motores | annotated NEMA and IEC nameplates; 6-, 9- and 12-lead diagrams; U1…W2 ↔ T1…T12 | F, T |
| F11 | Esquemas básicos de mando | DOL, reversing and Y-Δ mini-diagrams with settings (0,58·I_n, timer guidance) | F |
| F12 | Medición segura | CAT table; live–dead–live; meter connections; megger test voltages, PI criteria, discharge | S, T |
| F13 | LOTO y cinco reglas de oro | tick-box checklist; group lockout; lock removal; verification | S/alta |
| F14 | EPP eléctrico y fronteras | glove classes and test dates; inspection; PPE categories; boundary table (from data file) | S, T/alta |
| F15 | Emergencia por choque eléctrico | rescue sequence; 911; CPR/AED pointer; extinguisher selection | S, M/alta |
| F16 | Diagnóstico de fallas | symptom → likely cause → test, for control circuits and motors | baja |

**Optional, phase 3:** F17 Corrección del FP (table of tan φ1 − tan φ2 factors, computed); F18 Puesta a tierra (250.66 and 250.122 extracts, measurement); F19 Termografía (ΔT criteria); F20 Señalización (NVF 187).

---

## 5. Exercise bank

**Structure:**
- One MDX file per exercise, with ID `EJ-M{n}-{nnn}`.
- Body sections: Enunciado, Datos, Se pide, a numeric self-check (same engine as quiz `numeric`), "Ver solución" (full steps with units), Errores frecuentes, Norma.
- Frontmatter: `id, module, lessons[], level, type (calculo | lectura-de-esquema | diagnostico | consulta-normativa | diseno | escenario), answer{value, unit, tolerance}, review`.
- Sets are generated per module as Serie A básico (about 40 %), Serie B intermedio (about 40 %) and Serie C avanzado/diagnóstico (about 20 %).

| Module | Count | Topic split |
|---|---|---|
| M1 | 30 | Ohm/power 6; series-parallel 6; Kirchhoff/fault voltages 5; RMS/period 4; impedance 3; PF 3; three-phase 3 |
| M2 | 20 | CAT selection 3; connections and errors 4; clamp and unbalance 4; power/CT ratio 3; megger PI/temperature 3; earth test 2; thermography 1 |
| M3 | 30 | citations 3; load schedule and balance 4; ampacity with corrections 6; voltage drop 6; conduit fill 3; overcurrent devices 4; grounding sizing 4 |
| M4 | 30 | transformer ratio 5; 3φ and control transformers 4; speed/slip 4; nameplate and connections 5; Sección 430 sizing 6; efficiency savings 3; generator/backup 3 |
| M5 | 30 | diagram reading and numbering 5; timing diagrams 4; overload setting 4; DOL faults 5; reversing 4; Y-Δ 4; PNP/NPN 2; ladder 2 |
| M6 | 20 | hazard identification 4; LOTO ordering 3; PPE selection 4; boundaries and labels 3; legal 3; emergency 3 |

**Total: 160 exercises.** In addition, four integrating cases of 1 500–2 500 words each, with staged questions and full solutions:
- **CI-01 Taller de carpintería:** 208Y/120 V; three motors (5, 3 and 2 HP); load schedule; conductors; protection; voltage drop; DOL with E-stop.
- **CI-02 Bombeo de un edificio:** hydropneumatic system; level control; phase relay; generator with transfer switch; LOTO for maintenance.
- **CI-03 Cinta transportadora:** sequential start; reversing; VFD; sensors; ladder.
- **CI-04 El motor que dispara el térmico:** currents; unbalance; megger; thermography; root cause.

---

## 6. Enlaces

**Record format:**
```yaml
id: cadesimu
title: "CADe_SIMU"
url: "https://…"          # MUST be verified live before publishing
category: simuladores
language: es
cost: gratis               # gratis | gratis-con-registro | freemium | pago
registration: false
description: "≤ 40 palabras"
whyRecommended: "…"
relatedLessons: [M5-L04, M5-L05]
lastChecked: 2026-11-18
status: por-verificar      # activo | roto | por-verificar
accessFromVenezuela: por-verificar
```

**Categories and candidate links (every URL to be verified):**
- **A. Normativa y organismos venezolanos:** FONDONORMA (where to buy the CEN), INPSASEL, Ministerio del Trabajo, CORPOELEC, CODELECTRA, Colegio de Ingenieros de Venezuela, SENCAMER, Gaceta Oficial (TSJ / Imprenta Nacional), INCES.
- **B. Normas y guías internacionales de libre consulta:** NFPA free read-only access, IEC Electropedia, OSHA en español (1910.147, 1910.333), INSST España (NTP notes and the electrical-risk guide for RD 614/2001), ESFI.
- **C. Fabricantes (catálogos y guías técnicas en español):** WEG (motor guide, very common in LatAm), Schneider Electric (TeSys, Energy University), Siemens (SIRIUS, low-voltage manual), ABB (Cuadernos de aplicaciones técnicas), Eaton, Fluke (application notes), Megger (insulation-testing guide), Phoenix Contact, Finder, Telemecanique Sensors, Omron, VFD makers (Danfoss, Delta, LS).
- **D. Simuladores y software libre o gratuito:** CADe_SIMU, PC_SIMU, QElectroTech, Falstad Circuit Simulator, PhET circuit kits (Spanish), OpenPLC, CODESYS, EcoStruxure Machine Expert Basic, LOGO! Soft Comfort (demo), Tinkercad Circuits.
- **E. Formación gratuita:** Schneider Energy University, Área Tecnología, All About Circuits (English), Khan Academy (circuits, Spanish).
- **F. Comunidad:** a few vetted Spanish-language YouTube channels, each reviewed individually.

**Link policy:**
- Every link is verified live before publishing (HTTP 200 and content that matches the description), then re-checked monthly by an automated checker.
- Never link pirated PDFs of the CEN, NFPA or IEC standards.
- Prefer official sources and resources that need no registration.
- Mark registration and language.
- Check access from Venezuela: some US vendors restrict downloads under export controls.
- Target 30 links in the MVP and 50–70 at full scope.

---

## 7. Simulators and calculators

### 7.0 Behaviour common to all simulators

- **Push buttons are momentary.** Pointer down and up, or Space press and release; a click counts as a 300 ms press. Selectors and E-stops latch.
- **Two display modes:**
  - "Corriente" colours only the segments in a complete energised path.
  - "Potencial" colours every segment connected to L1 through closed elements, which is exactly what a voltmeter to N would read. This is the core lesson of M1-L04.
- **Colours:** energised = amber; fault = `#FF8A65`; de-energised = grey.
- **Status messages:** an `aria-live` region with Spanish messages. Colour is never the only cue.
- **Event log ("Registro de eventos"):** for example "00:02,1 — S2 presionado → -K1 energizado (A1-A2: 120 V)".
- **"Cámara lenta" toggle:** slows transitions ×10.
- **Timings are didactic,** and labelled "modelo didáctico, valores aproximados".
- **Every simulator page carries** about 500 words: Cómo usar, Qué aprenderás, Retos, a downloadable diagram, and the related lessons.

### SIM-01 `arranque-directo`: upgrade of the existing simulator (MVP)

**Elements:**
- **Power:** L1-L2-L3-PE, -Q1, -K1 1/L1–6/T3, -F2 (2-4-6 → U1 V1 W1), -M1.
- **Control at 120 V AC (L1–N, tapped downstream of -Q1), in series:** -F3 (1-2), -F2 95-96, (-S0 11-12 in the variant), -S1 11-12, [-S2 13-14 ∥ -K1 13-14], -K1 A1-A2.
- **Rung 2:** -K1 43-44 → -H1.
- **Rung 3:** -F2 97-98 → -H2.
- **Variant elements:** -S3 and -S4 (second station), -S5 2-wire selector, -F4 phase monitor with 11-12 in series after -F3 and -H3 "falla de red".

**Inputs:**
- S2 and S1 (momentary); S0 (latching).
- Open/close -Q1.
- "Corte de energía" (supply off/on).
- "Sobrecarga": F2 heats for 4 s, with a "calentando" bar, then trips.
- "Rearmar F2": enabled after a 5 s cool-down; manual by default, automatic as an option.
- "Pérdida de fase" with a choice of L1, L2 or L3.
- Mode: 3 hilos or 2 hilos.
- Display mode: corriente or potencial.

**Logic, iterated until stable (at most 5 passes):**

```
Vc  = supply ∧ Q1 ∧ F3ok ∧ ¬lost(L1) [∧ F4ok if the monitor is fitted]
3 hilos: K1 = Vc ∧ ¬F2trip ∧ ¬S0 ∧ ¬S1 ∧ (S2 ∨ K1)
2 hilos: K1 = Vc ∧ ¬F2trip ∧ ¬S0 ∧ S5
H1 = Vc ∧ K1
H2 = Vc ∧ F2trip
Motor = supply ∧ Q1 ∧ K1, with states MARCHA, DETENIDO, DOS_FASES
```

**What learners should observe:**
- **Losing L2 or L3** puts the motor in DOS_FASES (humming, high current) and F2 trips in about 3 s.
- **Losing L1** kills the whole control circuit, because control is taken from L1–N.
- **With -F4 fitted,** K1 drops instantly on phase loss and H3 lights. When power returns there is a 5 s reconnection delay. In 3-wire the motor stays off; in 2-wire it restarts after the delay.
- **After F2 is reset,** K1 stays off in 3-wire mode. In 2-wire mode with automatic reset, the motor restarts and the log warns "Rearranque automático: peligro para el personal".

**Default state:** stopped, with all lamps off.

**Challenges:**
- R1: stop has priority. Hold S1 and press S2.
- R2: try to start before resetting F2.
- R3: power outage in 3-wire vs 2-wire.
- R4: lose L3 with and without -F4.
- R5: lose L1. Why does the whole control circuit die?

**Learning goals:** seal-in; no-voltage release; series and parallel logic; overload behaviour; why phase monitoring matters in Venezuela.

### SIM-03 `inversion-de-giro` (MVP)

**Power:** -K1 connects L1→U1, L2→V1, L3→W1. -K2 swaps L1 and L3. -F2 and -M1 as in SIM-01.

**Control:**
- After -F3, -F2 95-96 and -S1:
  - rung K1: [-S2 13-14 ∥ -K1 13-14] → (-S3 21-22 if push-button interlock) → -K2 21-22 → -K1 A1-A2;
  - rung K2: [-S3 13-14 ∥ -K2 13-14] → (-S2 21-22) → -K1 21-22 → -K2 A1-A2.
- Lamps: -H1 adelante (K1 43-44), -H3 atrás (K2 43-44), -H2 falla.
- The mechanical interlock is drawn as a dashed triangle between the two coils.

**Configuration toggles:** electrical interlock (default on), mechanical interlock (on), push-button interlock (off).

**Logic:**

```
K1 = Vc ∧ ¬F2 ∧ ¬S1 ∧ (S2 ∨ K1) ∧ [¬K2 if electrical] ∧ [¬S3 if push-button]
K2 = mirror of K1
```

**Behaviour:**
- **Both coils energised with the mechanical interlock on:** the contactor already closed stays closed and the other is blocked. Log: "bobina bloqueada: zumbido, riesgo de quemarse". If both are energised simultaneously, K1 has priority.
- **Both close with the mechanical interlock off:** state CORTOCIRCUITO L1–L3. -Q1 trips, everything goes dark, and the learner must press "Rearmar Q1". The log explains the cause.
- **Direct reversal with the push-button interlock on:** a current gauge spikes (labelled "≈ 2× la corriente de arranque", qualitative), the speed ramps from +n to −n, and a warning about mechanical stress appears.
- **Motor display:** a fan with a direction arrow.

**Challenges:**
- R1: forward → stop → reverse.
- R2: press S2 and S3 together, with and without each interlock.
- R3: direct reversal.
- R4: sandbox with no interlocks, then explain the result.

**Learning goals:** phase swap; three layers of interlock; plugging.

### SIM-04 `estrella-triangulo` (phase 2)

The canonical circuit below must be checked by the owner against a manufacturer application note (flag F).

**Power:** -Q1; -K1 (line → U1, V1, W1); -F2 placed after -K1, in the winding phases; -K2 shorts U2-V2-W2; -K3 connects the delta (W2→L1, U2→L2, V2→L3, i.e. U1–W2, V1–U2, W1–V2).

**Control:**
- [-S2 ∥ -K1 13-14] → node B.
- B → -K4 A1-A2 (on-delay timer).
- B → -K4 15-16 → -K3 21-22 → -K2 coil.
- B → [-K2 13-14 ∥ -K1 43-44] → -K1 coil. The star contactor closes first, so K2 never makes under load.
- B → -K4 15-18 → -K2 21-22 → -K3 coil.
- Lamps: -H3 estrella (K2), -H1 marcha (K3), -H2 falla.

**States:** DETENIDO → ESTRELLA (K2 + K1, timer running) → CONMUTACIÓN (pause of at least 50 ms, K1 only) → TRIÁNGULO (K1 + K3) → DETENIDO or FALLA.

**Inputs:**
- S1, S2; F2 trip and reset.
- Timer setting, 1–15 s (default 6).
- Load: ligera, nominal or pesada, giving 2, 4 or 8 s to reach about 90 % speed. A heavy load plateaus at about 75 %.
- F2 setting in amperes, with motor I_n shown (example: 10 HP at 230 V, 28 A, so the correct setting is 16,2 A).

**Outputs:**
- **Speed bar.**
- **Line-current chart in multiples of I_n:**
  - DOL reference: 6×;
  - star start: about 2×;
  - changeover spike: about 2,5× if speed is at least 90 %, about 4,5× at about 70 %, about 6× below 60 %.
- **F2 heating:** builds when the motor stays in star too long under heavy load, or when F2 is set to I_n so that the windings overheat without a trip.

**Faults:**
- timer too short or too long (set by the learner);
- K4 coil open (stuck in star);
- K2 contacts welded or overlapping timer contacts, giving a K2 + K3 short and a Q1 trip;
- wrong delta wiring (advanced: the motor brakes at changeover and Q1 trips);
- F2 set to I_n.

**Learning goals:** one-third current and torque; motor suitability; changeover timing; the 0,58 setting.

### SIM-05 `diagnostico`: fault injection with a virtual multimeter (phase 2; MVP has symptom-only `fault` quiz items)

**Flow:**
1. A hidden fault is drawn at the chosen level.
2. A symptom is reported: "El operador reporta: …".
3. The learner may operate the controls to observe.
4. The learner measures with the virtual multimeter:
   - **Voltage:** black probe on N by default (movable), red probe on any labelled test point (`F3:2, F2:95, F2:96, S1:11, S1:12, S2:13, S2:14, K1:13, K1:14, K1:A1, K1:A2, H1:X1…`). The reading is 120 V or 0 V from node potential. Floating nodes read 0 V, or a 30–80 V "tensión fantasma" at advanced level unless LoZ is selected.
   - **Resistance/continuity:** allowed only after Q1 is open, a padlock is applied and absence of voltage is verified. Trying it live gives a warning and a score penalty. Values are didactic: coil about 80 Ω, closed contact 0,1 Ω, open contact OL.
5. The learner diagnoses by picking a component and a failure mode.
6. Feedback compares the learner's measurement count with an expert path and explains the fault.

**SIM-01 fault catalogue:**

| ID | Level | Fault | Symptom | Key measurement |
|---|---|---|---|---|
| D01 | básico | -F3 blown | nothing works, no lamps | F3:1 = 120 V, F3:2 = 0 V |
| D02 | intermedio | loose wire at -F2:96, no trip | won't start, H2 off | 95 = 120 V, 96 = 0 V |
| D03 | básico | -S1 NC contact open | won't start | S1:11 = 120 V, S1:12 = 0 V |
| D04 | intermedio | -S2 doesn't close | won't start | S2:14 = 0 V while pressed |
| D05 | básico | seal-in 13-14 open | runs only while S2 is held | K1:14 = 0 V after releasing S2 |
| D06 | intermedio | -K1 coil open | won't start, H1 off | 120 V across A1-A2; under LOTO, OL |
| D07 | avanzado | A2–N return open | won't start | A1 = 120 V and A2 = 120 V to N |
| D08 | básico | -H1 burnt out | runs, lamp off | 120 V across H1 |
| D09 | avanzado | -K1 main contacts welded | S1 drops the coil but the motor keeps running; must open Q1 | safety debrief |
| D10 | intermedio | upstream loss of L3 | hums, F2 trips | L-L voltages in the power view |
| D11 | avanzado | seal-in wired across S1 + S2 | cannot be stopped with S1 | design-error debrief |

SIM-03 and SIM-04 each get about six faults (listed under those simulators).

### Phase 3 simulators (brief specs)

- **SIM-06 `control-de-bomba-por-nivel`:**
  - **Elements:** cistern with electrodes giving dry-run protection (-K5 level relay); roof tank or hydropneumatic system with float or pressure switch -B2; -F4 phase monitor with reconnection delay; DOL.
  - **Inputs:** water consumption; intermittent mains water supply; outages; voltage sag and swell; phase loss.
  - **Goals:** hysteresis; dry-run protection; staggered restart.
- **SIM-07 `arranque-secuencial`:** M2 can start only if M1 is running; reverse-order or timed stop; E-stop stops everything.
- **SIM-08 `ladder-plc`:**
  - **Layout:** relay diagram and ladder side by side, with IEC addresses (%IX0.0 = S1 wired NC, %IX0.1 = S2, %IX0.2 = F2 95-96, %QX0.0 = K1).
  - **Behaviour:** step-through scan cycle; a "cablear S1 como NA" toggle followed by a broken-wire fault demonstrates the fail-unsafe case.
- **SIM-09 `variador-de-frecuencia`:**
  - **Interface:** keypad; parameters (motor V, I, f, rpm; accel/decel; f min/max; command source); DI forward/reverse; 0–10 V reference slider.
  - **Display:** f, I and DC-bus voltage.
  - **Faults:** OC from short accel with heavy load; OV from short decel with high inertia; UV on supply sag; motor overload.
  - **After power-off:** the DC-bus reading decays with "espera N min según fabricante".

### Calculators

Every calculator page carries:
- purpose, input explanations, "Cómo se calcula", a worked example, limitations and references (300–500 words);
- the disclaimer "Herramienta educativa; no reemplaza el diseño profesional ni la consulta del CEN".

Inputs accept a decimal comma or point; outputs display a comma. The expected outputs below are acceptance tests for the code agent.

| ID / slug | Inputs | Outputs and formulas | Data tables | Risk | Phase |
|---|---|---|---|---|---|
| C01 `ley-de-ohm-y-potencia` | any 2 of V, I, R, P; mode DC / AC 1φ (+FP) / 3φ (V_L, I_L, FP) | V=IR, P=VI…, P=√3·V_L·I_L·FP. **Tests:** 120 V and 1 500 W give 12,5 A and 9,6 Ω; 480 V, 40 A, 0,85 gives 28,27 kW | none | baja | MVP |
| C02 `resistencias-serie-paralelo` | list of R values, topology (nested groups), optional V | R_eq, branch currents and drops | none | baja | MVP |
| C03 `triangulo-de-potencias-y-correccion-fp` | P (kW) or V, I, FP; FP actual, FP target; V_L; 1φ/3φ; Δ/Y; f = 60 | S, Q; Qc = P(tan φ1 − tan φ2); I before and after; C per phase: Δ C = Qc/(3·2πf·V_L²), Y C = Qc/(2πf·V_L²). **Test:** 50 kW, 0,70 → 0,95 gives 34,6 kVAR | optional standard capacitor sizes (manufacturer data) | baja | MVP |
| C04 `conversor-de-unidades` | HP↔kW↔CV (745,7 W and 735,5 W); AWG/kcmil↔mm²; °C↔°F; m↔ft; f, poles, n → n_s and slip; conduit trade size ↔ metric designator | n_s = 120·f/P; s = (n_s − n)/n_s. **Tests:** 10 HP = 7,457 kW; 12 AWG = 3,31 mm²; 4 poles at 1 750 rpm gives s = 2,78 % | AWG table (check against Tabla 8 areas); trade sizes | baja/T | MVP |
| C05 `corriente-de-motor-y-protecciones` | HP, voltage column (115/200/208/230/460/575), phases, nameplate FLA, service factor or temperature rise, short-circuit device type | FLC (table) → conductor ≥ 1,25·FLC → size (60/75 °C per 110.14(C)); overload ≤ 1,15 or 1,25 × nameplate; maximum short-circuit device (% from Tabla 430.52, next standard size per 430.52(C)(1) Exc. 1); disconnect ≥ 1,15·FLC; EGC (Tabla 250.122, capped at the size of the circuit conductors). **Test case** (owner must confirm the expected outputs): 10 HP at 460 V → FLC 14 A | Tablas 430.248, 430.250, 430.52, 240.6(A), 310.16, 250.122, 430.7(B) | T/alta, gated | 2 |
| C06 `caida-de-tension-y-calibre` | system (1φ 2-wire, 120/240 V, 3φ); V; I or kW + FP; one-way length (m/ft); Cu/Al; conduit type; limit 3 %/5 % | 1φ ΔV = 2·I·L·(R cos φ + X sin φ); 3φ ΔV = √3·I·L·(…); simplified mode uses Tabla 8 R; result: smallest size meeting both ampacity and drop | Cap. 9 Tablas 8 and 9; 310.16 | T/alta, gated | 2 |
| C07 `estrella-triangulo` | motor kW/HP, V, nameplate I_n (or from C05), F2 position, starting multiplier (default 6) | DOL vs star starting current; K1, K3 ≥ 0,58·I_n; K2 ≥ 0,33·I_n; F2 = 0,58·I_n (winding position) or I_n (line position); motor-suitability check. **Test:** I_n 28 A gives F2 = 16,2 A | manufacturer factors | F/media | 2 |
| C08 `transformador` | kVA, V1, V2, 1φ/3φ, %Z | I1, I2, a; I_sc ≈ I2/(%Z/100); maximum protection per Tabla 450.3(B) (gated part). **Test:** 25 kVA, 13 800/240 V gives 1,81 A / 104,2 A, a = 57,5 | Tabla 450.3(B) | T/alta for the protection part | 2 |
| C09 `ampacidad-de-conductores` | size, Cu/Al, insulation, termination temperature, ambient, number of current-carrying conductors; or reverse (current → size) | corrected ampacity = table value × ambient factor × grouping factor; 240.4(D) cap | 310.16 + factors | T/alta, gated | 2 |
| C14 `desbalance-de-tension` | V_ab, V_bc, V_ca (or three currents) | average; maximum deviation; % = max dev/avg × 100; derating | NEMA MG-1 derating curve | T/media | 2 |
| C10 `resistencia-de-aislamiento` | IR reading, winding temperature, test voltage, IR1 and IR10, winding type | IR corrected to 40 °C (halves per 10 °C, approximate); PI; pass/fail vs minimum | IEEE 43 minimums and test voltages | T/alta | 3 |
| C11 `respaldo-baterias-y-planta` | load list (W, hours, motor?), autonomy, battery V, DoD, η | Wh; Ah = Wh/(V·DoD·η); inverter VA; generator kVA including motor starting kVA (code letter) | Tabla 430.7(B) | T/media | 3 |
| C12 `llenado-de-tuberia` | conductor type, size and count; raceway type | % fill; minimum trade size | Cap. 9 Tablas 1, 4, 5 | T/alta | 3 |
| C13 `ahorro-por-eficiencia-de-motor` | P_out, η1, η2, hours, tariff | ΔkW = P_out(1/η1 − 1/η2); kWh per year; cost; payback | optional IE table | baja | 3 |

---

## 8. Accuracy, review policy and conventions

### 8.1 What gets flagged

| Type | Covers | Default severity |
|---|---|---|
| `normativa` (N) | any statement of what the CEN, an NTF, COVENIN or IEC norm requires | media; alta for protection and grounding |
| `tabla` (T) | any number taken from a normative or technical table | alta |
| `seguridad` (S) | procedures, PPE, distances, tester practice | alta |
| `medico` (M) | body effects, first aid | alta |
| `legal` (L) | laws, articles, obligations, who may sign projects | alta |
| `dato-local` (D) | Venezuelan voltages, tariffs, institutions, practices, colloquial terms | media |
| `fabricante` (F) | settings that depend on the manufacturer (timer times, contactor factors, VFD parameters, DC-bus discharge time, Y-Δ wiring) | media |

**Publishing gates (recommended):**
- Lessons with `safetyCritical: true` stay `draft: true` until every S, M and L flag with severity alta is `aprobado`.
- Calculators C05, C06, C08 (protection part), C09, C10 and C12 stay hidden until the tables they use are `verified: true`.
- N, D and F flags may be published with the visible "En revisión técnica" badge.

### 8.2 One source of truth for every normative number

All high-risk tables live in data files (for example `src/data/tablas/cen-310-16.json`) with metadata `{source, edition, section, transcribedBy, verifiedBy, verifiedOn, verified}`.

- Lessons, fichas, quizzes and calculators read the data. They never retype it.
- In MDX, writers insert table values with `<ValorTabla tabla="cen-310-16" fila="12" columna="cu75" />`.
- **Writers must never type a high-risk value from memory,** and that includes Claude's memory of the NEC.
- **Transcription procedure:** two people independently type each table from the owner's physical CEN 2009; a script diffs the two; the owner resolves differences and marks `verified`.
- **CEN wins:** where CEN numbering or values differ from NEC 2005/2008, the CEN is used.

**High-risk tables:**
- **CEN:** 310.16 (Cu and Al, 60/75/90 °C) and its ambient correction factors; the grouping adjustment (310.15(B)(2)(a) in the NEC 2005/2008 numbering, to be confirmed in the CEN); 240.4(D); 240.6(A); 430.248; 430.250; 430.52; the 430.32 percentages; 430.7(B); 250.66; 250.122; 450.3(B); 110.26 working space; Chapter 9 Tablas 1, 4, 5, 8, 9.
- **NFPA 70E (edition per Decision D2):** approach boundaries; PPE category tables; glove test intervals.
- **Other standards:** ASTM D120 glove classes; IEEE 43 minimums, test voltages and PI; NETA thermography ΔT; IEC 60479-1 thresholds; NEMA MG-1 unbalance derating; IEC 60034-30-1 efficiencies; COVENIN 2249-93 lux levels; NVF 187 colours; IEC 60204-1 colours.
- **Contacts:** emergency numbers.

### 8.3 Writing rules for accuracy

1. Cite the CEN with "Sección", never "Artículo", for example "CEN, Sección 430.32(A)(1)". Laws use "artículo", for example "LOPCYMAT, art. …". The first mention reads "Código Eléctrico Nacional (CEN, FONDONORMA 200:2009)".
2. Keep mandatory text and Notas distinct. The 3 % and 5 % voltage-drop figures are recommendations.
3. Never present OSHA or NFPA as Venezuelan law. Call them "referencia internacional usada en la industria venezolana".
4. Never cite NT-01-2008 as current. Every NFPA 70E citation states its edition.
5. Never teach energised work as a default. Every live measurement is framed as "solo personal calificado, con EPP y procedimiento", and mains practices require an instructor.
6. Manufacturer-dependent values say "según el fabricante" and carry an F flag.
7. A separate verifier agent recomputes every worked example and quiz answer.
   - Keep 3–4 significant figures in intermediate steps.
   - Round currents to 0,1 A and percentages to 0,1 %.
   - Conductor sizes always round up.
   - Protective devices go to the next standard size only where the CEN permits it.
8. First aid is limited to recognised basics and always refers to certified training.
9. Writers record uncertainty honestly with `confianza="baja"` rather than guessing.

### 8.4 Notation and units

- **Decimal comma** (3,5 A). Reasons:
  - It is the Venezuelan convention in schools, FONDONORMA documents and commerce.
  - ISO 80000-1 allows it.
  - It matches what learners see in local documents.
  - Calculators and numeric quizzes accept both separators.
- **No point as a thousands separator.** Use a non-breaking thin space for five or more digits (13 800 V), or a prefix (13,8 kV). Four-digit numbers take no space (1800 rpm).
- **In KaTeX, write decimals as `3{,}5`.** A bare comma adds unwanted space.
- **Exceptions where a point is kept:** code, PLC programs, CSV and YAML machine values, and nameplates quoted exactly as printed (with a note).
- **Units:** SI with a non-breaking space ("480 V", "75 °C", "3 %"); angles without a space ("30°"). AWG/kcmil for conductors as the CEN uses; mm² in parentheses at first mention. HP for motors with kW alongside; CV explained as the metric horsepower. Conduit as "3/4 pulg (21)". "rpm" as on nameplates. "kVAR" as used locally; the glossary notes the IEC spelling "kvar".
- **Symbols:** V for voltage (note that IEC documents use U); I, R, X_L, X_C, Z; P (W), Q (VAR), S (VA); FP; η; f; n_s; s; P = number of poles in 120·f/P; subscripts V_L, V_F, I_n, I_a.
- **Formula layout:** variables italic, units roman, multiplication as "·", √3 written explicitly; every displayed formula followed by "donde:".
- **Contacts:** NA and NC, with NO noted as the English equivalent.
- **Phases:** L1, L2, L3 (= R, S, T = A, B, C).
- **Dates:** dd-mm-aaaa.

### 8.5 Style guide summary for writers

- **Register:** Venezuelan Spanish with "tú" (matching the current site); no voseo or vosotros.
- **Precise term first, colloquial word in parentheses at first mention:** interruptor automático (breaker); tensión (voltaje); corriente (no "amperaje"); grupo electrógeno (planta eléctrica); lámpara (bombillo); cinta aislante (teipe); caja (cajetín); portalámparas (sócate). The local terms carry a D flag for the owner to confirm.
- **Ambiguous regionalisms to avoid:** "contacto" meaning an outlet (Mexico); "tierra física"; "llave térmica"; "magnetotérmico" except as a listed synonym.
- **Symbol families:** control diagrams always use IEC 60617; building plans use NTF 398; power one-lines use the NTF 391 style. M3-L02 and M5-L01 explain why both families exist.
- **Copyright:** CEN and NFPA content appears only as short, cited extracts (see Decision D6). Draw every figure in-house.

---

## 9. Production order and size

### 9.1 Phase 0: groundwork that blocks the writers

1. Spanish style guide (§8.4–8.5), lesson and practice templates, quiz and frontmatter schemas, and the `<Revision>` and `<ValorTabla>` components.
2. IEC 60617 SVG symbol library and netlist format. These are shared by figures, `fault` items and simulators.
3. Data tables, transcribed twice and verified by the owner. This is the critical path for M3, M4 and calculators C05–C12.
4. Seed glossary list of about 150 slugs, so all writers link the same terms.
5. Behaviour spec for SIM-01 frozen, because M5 lessons reference its element names exactly.

### 9.2 Phase 1: MVP launch

- **20 lessons:**
  - M1-L01 to L09 (9): low risk, foundational;
  - M2-L01 and L02 (2): safe measurement;
  - M5-L01 to L05 (5): the brand promise, aligned with SIM-01 and SIM-03;
  - M6-L01, L03, L04 and L05 (4): practice prerequisites, reviewed before publishing.
- **Simulators:** SIM-01 upgraded, SIM-03, and symptom-only `fault` quiz items.
- **Calculators:** C01–C04.
- **Fichas:** F01, F03, F04, F06, F11, F12, F13.
- **Glossary:** 150 terms.
- **Exercises:** M1 (30) and M5-A/B (about 20).
- **Practices:** P01, P10, P12, P19.
- **Links:** 30.
- **Orientation page and new home-page copy.**
- **Size:** about 87 000 words; about 80 review flags.

### 9.3 Phase 2: complete core

- **22 lessons:** M3-L01 to L09 (after tables are verified); M4-L01 to L05; M5-L06 and L07; M2-L03 to L05; M6-L02, L06 and L09.
- **Simulators:** SIM-04 and full SIM-05.
- **Calculators:** C05–C09 and C14.
- **Fichas:** F02, F05, F07, F08, F09, F10, F14, F15, F16.
- **Glossary:** grown to 250.
- **Exercises:** M2, M3, M4 and M6.
- **Practices:** P02, P03, P05, P06, P07, P11, P13, P18, P20.
- **Module tests.**

### 9.4 Phase 3: extensions

- **11 lessons:** M2-L06 to L08; M4-L06 to L09; M5-L08 and L09; M6-L07 and L08.
- **Simulators:** SIM-06 to SIM-09.
- **Calculators:** C10–C13.
- **Fichas:** F17–F20.
- **Practices:** P04, P08, P09, P14–P17.
- **Integrating cases:** CI-01 to CI-04.
- **Glossary:** grown to 300.
- **Links:** 50–70.

### 9.5 Totals

**Content counts:** 53 lessons; 20 practices; about 370 quiz items; 160 exercises plus 4 cases; 300 glossary terms; 16 (+4) fichas; 9 simulators; 14 calculators; about 250 SVGs. Learner time is about 26 h of lessons plus 40–60 h of practices and exercises.

**Word count:**

| Item | Words |
|---|---|
| Lessons (53 × about 2 000) | 106 000 |
| Quizzes | 26 000 |
| Practices | 26 000 |
| Exercises and cases | 41 000 |
| Glossary | 16 500 |
| Fichas | 7 000 |
| Simulator and calculator pages | 9 600 |
| Links | 2 400 |
| Orientation and legal pages | 3 000 |
| **Total** | **about 237 000** |

**Owner review load:** about 300 flags in total. At 3–5 minutes per low or medium flag and 15–30 minutes per table, that is roughly 40–60 hours, front-loaded on the tables.

### 9.6 Writer workflow

**Packet each writer receives:** this spec row, the templates, the style guide, the verified data, the glossary seed, and the key terms of neighbouring lessons (used for spaced retrieval).

**What each writer returns:**
- `lesson.mdx`;
- `quiz.yaml`;
- diagram briefs and netlists;
- new glossary entries;
- a list of their flags with sources.

**Verifier-agent checks before owner review:**
- recompute all numbers and check units;
- check citations against the data files;
- grep for forbidden strings ("NT-01-2008", "Artículo" next to a CEN reference, a point as thousands separator);
- check word counts, alt text, quiz composition, and that `keyTerms` resolve in the glossary.

---

## 10. Decisions the owner needs to make

- **D1. Device letter codes.** Keep the classic DIN/IEC 61346 codes (-K for contactors, -H for lamps), as the existing simulator uses, or switch to IEC 81346-2:2019 (-Q, -P, -B). **Recommendation:** keep the classic codes and add a sidebar on the new ones.
- **D2. NFPA 70E edition to cite.** The 2027 edition appears to be published. Reported changes include a new exception to the absence-of-voltage step in 120.6 and possibly an additional-person requirement. Pin all section numbers to one edition.
- **D3. Run and fault lamp colours.** IEC 60204-1 (green = normal/running, yellow = abnormal/fault) or the US convention some plants use (red = energised). **Recommendation:** IEC, with an "En Venezuela" note on the US practice.
- **D4. Default control voltage in examples.** 120 V AC from L1–N, or 220/240 V, or 24 V for beginner practices.
- **D5. Publishing gates** as proposed in §8.1.
- **D6. Licensing and copyright.** Content license (CC BY-SA 4.0 or BY-NC-SA 4.0), and how much of the CEN tables may be reproduced given FONDONORMA's and NFPA's copyright.
- **D7. Disclosure** of AI-assisted drafting with technical review by Julio Serrano.
- **D8. Access to a CEN 2009 copy** for transcribing the tables. This is the critical path.
- **D9. Email signup on the home page:** keep it, change it, or remove it, given the free and open model.

---

### Critical Files for Implementation
- `/Volumes/SantaLucia/Antigravity_Backup/antigravity/scratch/genaropadron/julioserrano.site/index.html` (existing brand tokens and the DOL simulator whose designations the whole curriculum reuses)
- `/Volumes/SantaLucia/Antigravity_Backup/antigravity/scratch/genaropadron/julioserrano.site/src/content/config.ts` (to be created: schemas for lessons, practices, quizzes, glossary, fichas, exercises and links, matching §2.2, §2.4, §3, §5 and §6)
- `/Volumes/SantaLucia/Antigravity_Backup/antigravity/scratch/genaropadron/julioserrano.site/src/data/tablas/` (to be created: the single verified source for CEN and NFPA numbers, §8.2)
- `/Volumes/SantaLucia/Antigravity_Backup/antigravity/scratch/genaropadron/julioserrano.site/src/components/Revision.astro` (to be created: inline review flags plus the `/revision/` report)
- `/Volumes/SantaLucia/Antigravity_Backup/antigravity/scratch/genaropadron/julioserrano.site/src/content/lecciones/control/arranque-directo-con-retencion.mdx` (to be created: reference lesson to build first as the template exemplar)

Sources:
- [NFPA 70E 2027: What Changed (Graceport)](https://www.graceport.com/blog/nfpa-70e-2027-what-changed-and-what-it-means-for-your-electrical-safety-program)
- [2027 NFPA 70E update, Articles 90–120 (EC&M)](https://www.ecmag.com/magazine/articles/article-detail/2027-nfpa-70e-update--a-look-at-the-significant-changes-to-articles-90--105--110-and-120)
- [2027 NFPA 70E – Absence of Current (Brainfiller)](https://brainfiller.com/technical-articles/absence-of-current-nfpa-70e/)
- [El 088 no es número de emergencia en Venezuela (El Diario)](https://eldiario.com/2024/02/24/el-088-no-es-numero-de-emergencia-en-venezuela/)
- [Central 911 en Venezuela (La Patilla)](https://www.lapatilla.com/2019/09/20/regimen-de-maduro-crea-la-central-911-para-llamadas-de-emergencias/)
- [Paper size (Wikipedia mirror)](https://ipfs.ssi.eecc.de/ipns/en.wikipedia-on-ipfs.org/wiki/Paper_size)
- [Paper size by locale (Microsoft Learn)](https://learn.microsoft.com/en-us/globalization/locale/paper-size)