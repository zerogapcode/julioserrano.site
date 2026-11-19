I've put together the report below from web research, mainly in Nov 2026. I created and edited no files.

---

## A. Topics in demand, ranked for entry-to-intermediate industrial electricians

1. **Safety: electrically safe work condition, lockout/tagout and arc-flash awareness.** The NFPA 70E 2024 edition puts more weight on risk assessment (Sec. 130.5, likelihood and severity) and on establishing an electrically safe work condition. https://brainfiller.com/technical-articles/2024-nfpa-70e-major-changes/ , https://www.ecmag.com/magazine/articles/article-detail/2024-nfpa-70e-update-major-changes-in-the-new-edition
2. **Motor control and protection.** This covers contactors, overloads, and phase-loss and voltage-monitoring relays. It matters even more in Venezuela: rationing in 2026 and voltage swings have been damaging equipment. https://lapatilla.com/2026/08/19/apagones-y-racionamientos-electricos-afectan-la-vida-diaria-de-los-venezolanos/
3. **VFDs and soft starters.** Job ads and skills guides keep listing VFD and PLC troubleshooting as core skills (weak sources). Red Seal names variable speed drives as a key energy-saving technology. https://red-seal.ca/eng/trades/industrialelectric/trends.shtml , https://www.zippia.com/industrial-electrician-jobs/skills
4. **Diagnostics and predictive maintenance.** Insulation resistance testing and IR thermography, organised through a maintenance management system (CMMS), are "becoming more prevalent" (Red Seal, URL above).
5. **PLC basics (IEC 61131-3 ladder).** Red Seal says PLCs, HMIs and SCADA are spreading and electricians work "less with hardwired devices" (same URL).
6. **Power quality.** Teach power factor correction and basic harmonics (a line reactor with every drive). https://www.csemag.com/your-questions-answered-harmonic-distortion-essentials-and-solutions/
7. **Motor efficiency classes.** The EU minimum has been IE3 for 0.75–1000 kW since 2021, and IE4 for 75–200 kW 2/4/6-pole motors since July 2023. https://info.nord.com/efficiency-regulations-motors , https://www.lenze.com/fileadmin/lenze/documents/en/other/Ecodesign_Factsheet_Europe_en_2026.pdf
8. **Backup generation, solar PV and storage.** This is highly relevant locally. The IEA/OLACDE report (Oct 2026) finds that Latin America lacks enough trained electricians, solar installers and battery technicians. https://mase.lmneuquen.com/la-energia-impulso-750000-empleos-america-latina-pero-falta-personal-tecnico-n1257088
9. **IIoT sensors and industrial Ethernet.** Touch on these only (Red Seal).
10. **EV charging.** Touch on it only; my judgement is that it matters little locally right now.

For Venezuela, the Código Eléctrico Nacional (FONDONORMA 200:2009) is based on the US electrical code, NEC/NFPA 70 (2005/2008). Content should therefore use AWG/kcmil wire sizes and NEC-style tables. https://codelectra.org/wp-content/uploads/2020/11/NTF-200-2009.pdf

## B. Teaching formats for a static site

- **Lesson length.** Practitioners rate 2–5-minute segments as most effective, with about 10 minutes ideal and 13 the most. This is a 2017 opinion survey, not measured learning outcomes. https://www.td.org/content/atd-blog/just-how-micro-is-microlearning
- **Segmenting and pre-teaching terms.** Splitting lessons into learner-paced chunks worked in 10 of 10 tests (median effect 0.79). Teaching key terms before the lesson worked in 13 of 16 (0.75). https://my.chartered.college/impact_article/how-multimedia-can-improve-learning-and-instruction/
- **Worked examples with recall prompts.** Adding retrieval prompts to step-by-step examples improved delayed problem-solving (one 2025 study). https://research-portal.uu.nl/en/publications/retrieval-practice-in-stepwise-worked-examples-improves-learning/
- **Quiz feedback.** Explanatory feedback scored 0.49 versus 0.05 for right/wrong only (Van der Kleij 2015). A 2022 network meta-analysis agrees, but online-quiz results are mixed. https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2021.665144/pdf , https://www.leibniz-ipn.de/en/research/publications/effects-of-computer-based-feedback-on-lower-and-higher-order-learning-outcomes
- **Spaced review.** Spaced retrieval helped in 9 introductory STEM courses, but the effect disappears if calculus is removed. https://link.springer.com/article/10.1186/s40594-024-00468-5
- **Mobile.** Mobile was 65.6% of Venezuelan web use in Oct 2026, so design mobile-first. https://gs.statcounter.com/platform-market-share/mobile-desktop/venezuela
- **Accessibility.** Follow WCAG 2.2 (Oct 2023): touch targets at least 24×24 px and focused elements not hidden. https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/

**Suggested lesson template (my synthesis):**
1. Objective
2. "Términos clave" box (3–5 terms, linked to the glossary)
3. 3–4 short concept chunks, each with a diagram
4. 1 fully worked example, then 1 half-solved example
5. A safety box
6. Simulator or calculator task
7. Quiz, then a one-page PDF summary sheet

**Number of exercises (my recommendation, not from a source):** 1 check per concept chunk, plus 5–8 end-of-lesson questions. Make 2–3 of those questions about earlier lessons for spaced review. Use multiple choice, numeric answers with a tolerance (±2%), diagram hotspots and "find the fault" items.

**Static implementation:**
- Store quizzes as JSON and track progress in localStorage.
- H5P content can run without an LMS through h5p-standalone or Lumi's HTML export. https://liascript.github.io/blog/h5p-content-in-liascript
- Falstad's CircuitJS is GPL-2.0 and accepts URL options such as hiding the menu and disabling editing. I could not confirm an official embed workflow. https://github.com/pfalstad/circuitjs1/blob/master/README.md

## C. Reference sites

1. **Área Tecnología (Spanish).** A "Empieza aquí" starting path, 167 resources filterable by category, calculators (sections by current and voltage drop, AC circuits) and an auto-checking installation simulator. No glossary or PDF downloads. https://www.areatecnologia.com/electricidad.htm
2. **All About Circuits.** A 6-volume textbook with PDF worksheets linked to chapters, and calculators that each explain the concept and equations. https://www.allaboutcircuits.com/news/your-2025-back-to-school-guide-to-all-about-circuits-educational-resources
3. **Schneider Electric Energy University.** Free Spanish courses, e.g. "Factor de potencia y armónicos" and "Selección de conductores (IEC)". https://university.se.com/catalog
4. **Electrical4U.** More than 5,000 multiple-choice questions plus articles on motors and starters. https://www.electrical4u.com/electrical-engineering-objective-questions-mcq/
5. **Simutech (commercial).** Fault-finding simulators arranged in stages from foundation to mastery, used for graded homework. https://www.ecmweb.com/product-sourcing-supply/troubleshooting-training-software-real-deal

**What they share:**
- Topic navigation plus a beginner path
- Theory linked to practice sheets
- Calculators that show the formula
- Simulators that check answers automatically
- Question banks

None of them has a strong glossary or downloadable job aids, which leaves room for this site.

## D. Calculators and simulators by value

1. **Motor full-load current with protection sizing** (contactor, overload, breaker; NEC-style). Most practical for the job.
2. **Voltage drop and conductor sizing (AWG).** Southwire's free app has about 4.6★ from roughly 1.4K ratings, which shows demand. https://apps.apple.com/us/app/southwire-voltage-drop-calc/id440338420
3. **Power triangle and power factor correction (kVAR).**
4. **Star-delta starter calculator** (currents, overload setting about 0.58 × In, timer).
5. **Transformer ratio and currents.**
6. **Ohm's law, power and series-parallel.** Basic and common, so it adds little that other sites lack.
7. **HP↔kW and AWG↔mm² converters** (my suggestion, because standards are mixed locally).

**Simulators:**
- CADe_SIMU is free and widely used in Latin America but runs on Windows only, so you can link to it but not embed it. https://www.progreso.tecnm.mx/revistaAEI/index.php/aei/article/download/241/387/
- PLC Fiddle runs ladder logic in the browser (from secondary sources). https://automationforum.co/list-of-free-online-plc-simulators-and-how-to-use-an-online-plc-simulator/
- For module 8, a custom JavaScript direct-on-line / reversing / star-delta simulator with fault injection is the strongest differentiator.

## Uncertain points

- I could not confirm the current CEN edition; 2009 is the newest I found.
- The new IEC 60034-30-1 Ed. 2.0 (2025) is reported to add IE5 limits; I only saw a summary.
- PhET's embed terms and CADe_SIMU's licence need checking.
- The job-skill sources are mostly blogs.
- The lesson-length figures are opinion data.