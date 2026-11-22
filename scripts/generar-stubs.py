"""Genera esqueletos (estado: borrador) para TODO el temario a partir de docs/plan/manifiesto.json.
No sobrescribe archivos existentes. Uso: python3 -I scripts/generar-stubs.py"""
import json, os, re
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
man = json.load(open(os.path.join(ROOT, 'docs/plan/manifiesto.json'), encoding='utf-8'))
HOY = '2026-11-18'
creados = 0
def w(path, text):
    global creados
    p = os.path.join(ROOT, path)
    if os.path.exists(p): return
    os.makedirs(os.path.dirname(p), exist_ok=True)
    open(p, 'w', encoding='utf-8').write(text)
    creados += 1
def q(s): return json.dumps(s, ensure_ascii=False)
ICON = {'fundamentos': 'rayo', 'medicion': 'onda', 'instalaciones': 'tablero', 'maquinas': 'motor', 'control': 'control', 'seguridad': 'seguridad'}
CORTO = {'fundamentos': 'Fundamentos', 'medicion': 'Medición', 'instalaciones': 'Instalaciones', 'maquinas': 'Máquinas eléctricas', 'control': 'Control industrial', 'seguridad': 'Higiene y seguridad'}
HORAS = {'fundamentos': 4.5, 'medicion': 4, 'instalaciones': 5, 'maquinas': 5, 'control': 5, 'seguridad': 4.5}
for i, m in enumerate(man['modulos'], 1):
    w(f"src/content/cursos/{m['num']}-{m['slug']}/modulo.mdx", f"""---
numero: {i}
titulo: {q(m['titulo'])}
tituloCorto: {q(CORTO[m['slug']])}
descripcion: ""
nivel: ""
horas: {HORAS[m['slug']]}
objetivos: []
icono: {ICON[m['slug']]}
estado: borrador
---
""")
    for serie in 'abc':
        w(f"src/content/ejercicios/{m['num']}-{m['slug']}/serie-{serie}.mdx", f"""---
modulo: {m['slug']}
serie: {serie.upper()}
titulo: {q('Serie ' + serie.upper() + ' — ' + CORTO[m['slug']])}
estado: borrador
actualizado: {HOY}
---
""")
for l in man['lecciones']:
    w(l['carpeta'] + '/index.mdx', f"""---
codigo: {l['codigo']}
titulo: {q(l['titulo'])}
estado: borrador
actualizado: {HOY}
---
""")
for p in man['practicas']:
    w(f"src/content/practicas/{p['slug']}/index.mdx", f"""---
codigo: {p['codigo']}
titulo: {q(p['titulo'])}
modulo: {p['modulo']}
estado: borrador
actualizado: {HOY}
---
""")
for f in man['fichas']:
    slug = f['codigo'].lower() + '-' + re.sub(r'[^a-z0-9]+', '-', f['titulo'].lower().translate(str.maketrans('áéíóúñü', 'aeiounu'))).strip('-')
    f['slug'] = slug
    w(f"src/content/fichas/{slug}/index.mdx", f"""---
codigo: {f['codigo']}
titulo: {q(f['titulo'][:80])}
modulo: general
estado: borrador
actualizado: {HOY}
---
""")
CAT = {'C01':'basicos','C02':'basicos','C03':'potencia','C04':'conversiones','C05':'motores','C06':'conductores','C07':'motores','C08':'transformadores','C09':'conductores','C10':'mantenimiento','C11':'respaldo','C12':'conductores','C13':'motores','C14':'mantenimiento'}
for c in man['calculadoras']:
    w(f"src/content/calculadoras/{c['slug']}.mdx", f"""---
codigo: {c['codigo']}
titulo: {q(c['slug'].replace('-', ' ').capitalize())}
descripcion: "Próximamente."
categoria: {CAT[c['codigo']]}
estado: borrador
---
""")
SIMMOD = {'SIM-01':'control','SIM-03':'control','SIM-04':'control','SIM-05':'control','SIM-06':'control','SIM-07':'control','SIM-08':'control','SIM-09':'control'}
for s in man['simuladores']:
    w(f"src/content/simuladores/{s['slug']}.mdx", f"""---
codigo: {s['codigo']}
titulo: {q(s['slug'].replace('-', ' ').capitalize())}
descripcion: "Próximamente."
nivel: intermedio
modulo: {SIMMOD[s['codigo']]}
motor: {'personalizado' if s['codigo'] in ('SIM-06','SIM-08','SIM-09') else 'ladder'}
estado: borrador
---
""")
CASOS = [('ci-01-taller-de-carpinteria', 'CI-01', 'Taller de carpintería'), ('ci-02-bombeo-de-un-edificio', 'CI-02', 'Bombeo de un edificio'),
         ('ci-03-cinta-transportadora', 'CI-03', 'Cinta transportadora'), ('ci-04-el-motor-que-dispara-el-termico', 'CI-04', 'El motor que dispara el térmico')]
for slug, code, t in CASOS:
    w(f"src/content/casos/{slug}/index.mdx", f"""---
codigo: {code}
titulo: {q(t)}
estado: borrador
actualizado: {HOY}
---
""")
for slug, t in [('empieza-aqui', 'Empieza aquí'), ('acerca', 'Acerca de'), ('aviso-legal', 'Aviso legal')]:
    w(f"src/content/paginas/{slug}.mdx", f"""---
titulo: {q(t)}
descripcion: ""
estado: borrador
---
""")
json.dump(man, open(os.path.join(ROOT, 'docs/plan/manifiesto.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('creados', creados)
