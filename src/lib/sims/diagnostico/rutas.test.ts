import { describe, expect, it } from 'vitest';
import { Banco, lecturaEn } from './banco.ts';
import { configReal } from './prueba-datos.ts';
import { RUTAS } from './rutas.ts';
import { cumple, textoCondicion } from './situacion.ts';

const cfg = configReal();

describe('rutas expertas del catálogo', () => {
  it('cada falla del frontmatter tiene su ruta y no sobran rutas', () => {
    const ids = cfg.fallas.map((f) => f.id);
    expect(ids.filter((id) => !RUTAS[id])).toEqual([]);
    expect(Object.keys(RUTAS).filter((id) => !ids.includes(id))).toEqual([]);
  });

  it('el catálogo cubre D01–D11 del plan y los tres niveles', () => {
    const ids = new Set(cfg.fallas.map((f) => f.id));
    for (let i = 1; i <= 11; i++) expect(ids.has(`D${String(i).padStart(2, '0')}`)).toBe(true);
    const niveles = new Set(cfg.fallas.map((f) => f.nivel));
    expect([...niveles].sort()).toEqual(['avanzado', 'basico', 'intermedio']);
  });

  for (const f of cfg.fallas) {
    describe(`${f.id} (${f.objetivo}: ${f.tipo})`, () => {
      const ruta = RUTAS[f.id] ?? [];

      it('cada paso da la lectura esperada en la situación que pide', () => {
        const b = new Banco(cfg);
        b.nueva({ semilla: 'x', fallaId: f.id });
        for (const p of ruta) {
          const r = b.lecturaPaso(p);
          expect(cumple(p.en, r.en), `${f.id}: no se alcanza «${textoCondicion(p.en)}»`).toBe(true);
          expect(r.lectura, `${f.id}: ${p.roja} a ${p.negra} ${textoCondicion(p.en)}`).toBe(p.espera);
        }
      });

      it('la ruta distingue la falla de un tablero sano', () => {
        // D08: la evidencia es la lámpara apagada CON 120 V en sus bornes; esa lectura es la de un tablero sano.
        if (f.id === 'D08') return;
        const distintas = ruta.filter((p) => lecturaEn(cfg, null, p).lectura !== p.espera);
        expect(distintas.length, `${f.id}: ninguna lectura de la ruta cambia respecto de un tablero sano`).toBeGreaterThan(0);
      });

      it('la ruta separa la falla de las otras con el mismo síntoma', () => {
        for (const g of cfg.fallas) {
          if (g.id === f.id || g.sintoma !== f.sintoma) continue;
          const distintas = ruta.filter((p) => lecturaEn(cfg, g, p).lectura !== p.espera);
          expect(distintas.length, `${f.id} y ${g.id} tienen el mismo síntoma y la ruta de ${f.id} no las separa`).toBeGreaterThan(0);
        }
      });

      it('la medición clave del frontmatter usa los puntos de la ruta', () => {
        const clave = f.medicionClave ?? '';
        const ultimo = ruta[ruta.length - 1];
        expect(ultimo).toBeDefined();
        if (ultimo && !ultimo.roja.startsWith('pot:')) expect(clave).toContain(ultimo.roja);
      });
    });
  }
});
