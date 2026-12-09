// Integridad de los datos generados (public/data) y comprobación de que todas las
// modalidades del catálogo pueden generar preguntas con datos reales.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { Catalog, Collection, GeoItem } from '../src/types';
import { buildQuestions } from '../src/engine/session';
import { GAME_MODES, MODE_INFO } from '../src/engine/modes';
import { seeded } from '../src/lib/random';

const DATA = path.resolve(__dirname, '../public/data');
const read = <T>(p: string): T => JSON.parse(fs.readFileSync(path.join(DATA, p), 'utf8')) as T;
const exists = fs.existsSync(path.join(DATA, 'catalog.json'));

const catalog = exists ? read<Catalog>('catalog.json') : { categories: [] };
const index = exists ? read<Record<string, [string, string]>>('index.json') : {};
const collections = new Map<string, Collection>();
const layerIds = new Map<string, Set<string>>();

function collection(id: string): Collection {
  if (!collections.has(id)) collections.set(id, read<Collection>(`collections/${id}.json`));
  return collections.get(id)!;
}

function shapesOfLayer(id: string): Set<string> {
  if (!layerIds.has(id)) {
    const topo = read<{ objects: Record<string, { geometries: { id?: string; properties?: { id?: string } }[] }> }>(`layers/${id}.json`);
    const obj = Object.values(topo.objects)[0];
    layerIds.set(id, new Set(obj.geometries.map((g) => String(g.properties?.id ?? g.id))));
  }
  return layerIds.get(id)!;
}

function hasShapeFor(c: Collection) {
  const ids = c.layer ? shapesOfLayer(c.layer) : new Set<string>();
  return (i: GeoItem) => {
    if (!i.shape) return false;
    const s = Array.isArray(i.shape) ? i.shape : [i.shape];
    return s.length > 0 && s.every((x) => ids.has(x));
  };
}

describe.skipIf(!exists)('datos generados', () => {
  const subs = catalog.categories.flatMap((cat) => cat.subcategories.map((sub) => ({ cat, sub })));

  it('el catálogo tiene las seis categorías de contenido', () => {
    expect(catalog.categories.map((c) => c.id)).toEqual(['paises', 'rios', 'montes', 'miscelanea', 'espana', 'galicia']);
  });

  it('cada colección tiene ids únicos y coordenadas válidas', () => {
    for (const { sub } of subs) {
      const c = collection(sub.collection);
      const ids = new Set<string>();
      for (const it of c.items) {
        expect(ids.has(it.id), `${c.id}: id repetido ${it.id}`).toBe(false);
        ids.add(it.id);
        expect([1, 2, 3]).toContain(it.tier);
        expect(it.name.trim().length).toBeGreaterThan(0);
        if (it.point) {
          expect(Math.abs(it.point[0]), `${it.id} longitud`).toBeLessThanOrEqual(180);
          expect(Math.abs(it.point[1]), `${it.id} latitud`).toBeLessThanOrEqual(90);
        }
        expect(index[it.id], `${it.id} no está en el índice`).toBeTruthy();
      }
    }
  });

  it('las geometrías citadas existen en su capa', () => {
    for (const { sub } of subs) {
      const c = collection(sub.collection);
      if (!c.layer) continue;
      const ids = shapesOfLayer(c.layer);
      const missing = c.items.filter((i) => i.shape && (Array.isArray(i.shape) ? i.shape : [i.shape]).some((s) => !ids.has(s)));
      expect(missing.map((i) => i.id), `${c.id}: geometrías que faltan`).toEqual([]);
    }
  });

  it('los datos que cambian con el tiempo indican su año y su fuente', () => {
    for (const { sub } of subs) {
      const c = collection(sub.collection);
      for (const f of c.fields.filter((x) => x.key === 'population')) {
        for (const it of c.items) {
          if (typeof it.data.population !== 'number') continue;
          const year = f.yearKey ? it.data[f.yearKey] : f.year;
          expect(year, `${it.id}: población sin año`).toBeTruthy();
        }
      }
      for (const it of c.items) for (const v of Object.values(it.data)) if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true);
    }
  });

  it('hay 195 Estados, todos con capital', () => {
    const paises = collection('paises');
    const estados = paises.items.filter((i) => i.data.status === 'estado');
    expect(estados).toHaveLength(195);
    for (const e of estados) expect(e.data.capital, `${e.name} sin capital`).toBeTruthy();
    expect(paises.items.find((i) => i.id === 'pais:ESP')?.data.capital).toBe('Madrid');
  });

  it('España tiene 17 comunidades, 2 ciudades autónomas y 50 provincias; Galicia, 313 concellos y 53 comarcas', () => {
    const ccaa = collection('espana-ccaa').items;
    expect(ccaa).toHaveLength(19);
    expect(collection('espana-provincias').items.length).toBeGreaterThanOrEqual(50);
    expect(collection('galicia-concellos').items).toHaveLength(313);
    expect(collection('galicia-comarcas').items).toHaveLength(53);
    expect(collection('eeuu-estados').items).toHaveLength(50);
  });

  it('cada modalidad de cada tema genera preguntas en los tres niveles', () => {
    const problems: string[] = [];
    for (const { cat, sub } of subs) {
      const c = collection(sub.collection);
      const hasShape = hasShapeFor(c);
      sub.modes.forEach((mode, i) => {
        expect(MODE_INFO[mode.type], `${cat.id}/${sub.id}: modalidad desconocida ${mode.type}`).toBeTruthy();
        if (!GAME_MODES.includes(mode.type)) return;
        for (const difficulty of ['principiante', 'intermedio', 'avanzado'] as const) {
          const res = buildQuestions({ sub, mode, collection: c, filters: {}, difficulty, progress: new Map(), count: 5, focus: 'adaptativo', names: index, hasShape, rng: seeded(7 + i) });
          if (res.questions.length < Math.min(3, res.pool.length)) problems.push(`${cat.id}/${sub.id}/${i} ${mode.type} ${difficulty}: ${res.questions.length} preguntas (${res.problem ?? ''})`);
        }
      });
    }
    expect(problems).toEqual([]);
  });

  it('las preguntas de test tienen opciones distintas y una correcta', () => {
    for (const { sub } of subs) {
      const c = collection(sub.collection);
      sub.modes.forEach((mode, i) => {
        if (mode.type !== 'quiz') return;
        const res = buildQuestions({ sub, mode, collection: c, filters: {}, difficulty: 'avanzado', progress: new Map(), count: 20, focus: 'adaptativo', names: index, hasShape: hasShapeFor(c), rng: seeded(3 + i) });
        for (const q of res.questions) {
          if (q.body.kind !== 'choice') continue;
          const body = q.body;
          const labels = body.options.map((o) => o.label);
          expect(new Set(labels).size, `${sub.id}: opciones repetidas en «${q.prompt}»`).toBe(labels.length);
          expect(body.options.some((o) => o.id === body.correctId)).toBe(true);
          expect(q.prompt).not.toMatch(/\{|undefined|null/);
        }
      });
    }
  });
});
