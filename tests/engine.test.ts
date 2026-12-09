import { describe, expect, it } from 'vitest';
import { fixture, names } from './fixtures';
import { seeded } from '../src/lib/random';
import { generate, pointTolerance, scorePoint } from '../src/engine/generators';
import { buildQuestions, planTargets } from '../src/engine/session';
import { basePool, poolForDifficulty, supports } from '../src/engine/pool';
import { gradeFor } from '../src/engine/grading';
import { evaluateChoice, evaluateFeature, evaluateMatch, evaluateMulti, evaluateOrder, evaluatePoint, evaluateText, wellPlaced } from '../src/engine/evaluate';
import { newState, review } from '../src/srs/scheduler';
import type { GenContext, Question } from '../src/engine/types';
import type { Difficulty, ModeDef } from '../src/types';

function ctx(mode: ModeDef, difficulty: Difficulty = 'intermedio', seed = 1): GenContext {
  const { collection, sub } = fixture();
  const all = collection.items;
  return { sub: { ...sub, modes: [mode] }, mode, collection, pool: poolForDifficulty(all, difficulty), all, difficulty, names, rng: seeded(seed), hasShape: () => true };
}
const item = (id: string) => fixture().items.find((i) => i.id === id)!;

describe('selección de elementos', () => {
  it('filtra por continente y por nivel', () => {
    const { collection, sub } = fixture();
    expect(basePool(sub, collection, { continents: 'europa' }).map((i) => i.id)).not.toContain('pais:AUS');
    const easy = poolForDifficulty(collection.items, 'principiante');
    expect(easy.every((i) => i.tier === 1)).toBe(true);
    expect(poolForDifficulty(collection.items, 'avanzado')).toHaveLength(10);
  });

  it('amplía el nivel si quedan muy pocos elementos', () => {
    const { collection } = fixture();
    const few = collection.items.filter((i) => i.continent !== 'europa'); // 1 de nivel 1, 1 de nivel 2
    expect(poolForDifficulty(few, 'principiante', 2)).toHaveLength(2);
  });

  it('sabe qué elementos sirven para cada modalidad', () => {
    const { collection, sub } = fixture();
    const neighbors: ModeDef = { type: 'neighbors' };
    expect(supports(neighbors, item('pais:AUS'), sub, collection, () => true)).toBe(false);
    expect(supports(neighbors, item('pais:ESP'), sub, collection, () => true)).toBe(true);
    expect(supports({ type: 'compare', field: 'population' }, item('pais:ESP'), sub, collection, () => true)).toBe(true);
    expect(supports({ type: 'compare', field: 'length' }, item('pais:ESP'), sub, collection, () => true)).toBe(false);
  });
});

describe('planificación adaptativa', () => {
  const { collection } = fixture();
  const items = collection.items;
  const now = new Date(2026, 5, 1).getTime();
  const progress = new Map();
  // España: vencido; Francia: fallado; Italia: aprendido y no vencido.
  progress.set('pais:ESP', { ...review(newState('s', 'pais:ESP'), 'good', now - 10 * 86_400_000) });
  progress.set('pais:FRA', review(newState('s', 'pais:FRA'), 'again', now - 3_600_000));
  let ita = review(newState('s', 'pais:ITA'), 'good', now - 20 * 86_400_000);
  ita = review(ita, 'good', now - 86_400_000);
  progress.set('pais:ITA', ita);

  it('«solo nuevos» no repite lo ya visto', () => {
    const t = planTargets(items, progress, { count: 5, focus: 'nuevos', difficulty: 'avanzado', now }, seeded(2));
    expect(t.map((i) => i.id)).not.toContain('pais:ESP');
    expect(t.map((i) => i.id)).not.toContain('pais:ITA');
  });

  it('«solo fallados» se centra en los errores', () => {
    const t = planTargets(items, progress, { count: 5, focus: 'fallados', difficulty: 'avanzado', now }, seeded(2));
    expect(t.map((i) => i.id)).toEqual(['pais:FRA']);
  });

  it('el modo adaptativo prioriza repasos vencidos y fallos e incluye algo nuevo', () => {
    const t = planTargets(items, progress, { count: 4, focus: 'adaptativo', difficulty: 'principiante', now }, seeded(3)).map((i) => i.id);
    expect(t).toContain('pais:ESP');
    expect(t).toContain('pais:FRA');
    expect(t.some((id) => !progress.has(id))).toBe(true);
  });

  it('repite solo los elementos pedidos', () => {
    const t = planTargets(items, progress, { count: 10, focus: 'adaptativo', difficulty: 'avanzado', onlyIds: ['pais:PRT', 'pais:BEL'], now }, seeded(1));
    expect(t.map((i) => i.id).sort()).toEqual(['pais:BEL', 'pais:PRT']);
  });

  it('construye una partida con el número de preguntas pedido', () => {
    const { sub } = fixture();
    const res = buildQuestions({ sub, mode: { type: 'quiz' }, collection, filters: {}, difficulty: 'intermedio', progress: new Map(), count: 5, focus: 'adaptativo', names, hasShape: () => true, rng: seeded(4) });
    expect(res.questions).toHaveLength(5);
    expect(new Set(res.questions.map((q) => q.itemIds[0])).size).toBe(5);
  });

  it('explica por qué no hay partida si no hay fallos', () => {
    const { sub } = fixture();
    const res = buildQuestions({ sub, mode: { type: 'quiz' }, collection, filters: {}, difficulty: 'intermedio', progress: new Map(), count: 5, focus: 'fallados', names, hasShape: () => true, rng: seeded(4) });
    expect(res.questions).toHaveLength(0);
    expect(res.problem).toMatch(/falladas/);
  });
});

describe('generadores de preguntas', () => {
  it('test: la respuesta correcta está entre opciones distintas', () => {
    for (let seed = 1; seed < 20; seed++) {
      const q = generate(ctx({ type: 'quiz' }, 'intermedio', seed), item('pais:PRT'))!;
      const body = q.body;
      expect(body.kind).toBe('choice');
      if (body.kind !== 'choice') return;
      const labels = body.options.map((o) => o.label);
      expect(new Set(labels).size).toBe(labels.length);
      expect(body.options.find((o) => o.id === body.correctId)).toBeTruthy();
      expect(labels.length).toBe(4);
      const answer = q.prompt.includes('capital de') ? 'Lisboa' : 'Portugal';
      expect(body.options.find((o) => o.id === body.correctId)!.label).toBe(answer);
    }
  });

  it('escritura: acepta la respuesta y sus variantes', () => {
    const q = generate(ctx({ type: 'write', questions: ['capital'] }), item('pais:FRA'))!;
    expect(q.body.kind).toBe('text');
    expect(evaluateText(q, 'paris').correct).toBe(true);
    expect(evaluateText(q, 'Roma').correct).toBe(false);
  });

  it('localizar: un polígono se responde tocando su geometría', () => {
    const q = generate(ctx({ type: 'locate' }), item('pais:ITA'))!;
    expect(q.body).toEqual({ kind: 'map-feature', targetIds: ['ITA'], lineId: undefined });
    expect(evaluateFeature(q, { lngLat: [12, 42], shapeIds: ['ITA'] }).correct).toBe(true);
    const wrong = evaluateFeature(q, { lngLat: [2, 47], shapeIds: ['FRA'] }, 'Francia');
    expect(wrong.correct).toBe(false);
    expect(wrong.chosenFeatureId).toBe('FRA');
    expect(wrong.feedback).toMatch(/Francia/);
  });

  it('localizar un punto: puntúa por distancia', () => {
    const tol = pointTolerance([-10, 35, 5, 44], 'intermedio');
    expect(tol.perfect).toBeLessThan(tol.ok);
    expect(scorePoint([-3.7, 40.4], [-3.7, 40.4], tol).quality).toBe(1);
    const near = scorePoint([-3.9, 40.4], [-3.7, 40.4], { perfect: 5, ok: 50 });
    expect(near.correct).toBe(true);
    expect(near.quality).toBeLessThan(1);
    expect(scorePoint([2.35, 48.85], [-3.7, 40.4], { perfect: 5, ok: 50 }).correct).toBe(false);
  });

  it('localizar un punto: tocar el punto de otro elemento es un fallo', () => {
    const q: Question = { ...generate(ctx({ type: 'quiz' }), item('pais:ESP'))!, body: { kind: 'map-point', target: [-3.7, 40.4], tolerance: { perfect: 200, ok: 800 } } };
    const r = evaluatePoint(q, { lngLat: [-9, 38.7], shapeIds: [], snapped: { id: 'pais:PRT', name: 'Lisboa', point: [-9.1, 38.7] } }, 'pais:ESP');
    expect(r.correct).toBe(false);
    expect(r.feedback).toMatch(/Lisboa/);
  });

  it('comparar: la opción correcta es la de mayor valor', () => {
    for (let seed = 1; seed < 15; seed++) {
      const q = generate(ctx({ type: 'compare', field: 'population', label: 'más habitantes' }, 'intermedio', seed), item('pais:ITA'));
      if (!q || q.body.kind !== 'choice') continue;
      const values = q.body.options.map((o) => item(o.id).data.population as number);
      const best = q.body.options[values.indexOf(Math.max(...values))];
      expect(q.body.correctId).toBe(best.id);
    }
  });

  it('comparar con una referencia: más o menos que España', () => {
    const q = generate(ctx({ type: 'compare', field: 'area', reference: 'pais:ESP' }), item('pais:AUS'))!;
    expect(q.body.kind).toBe('choice');
    if (q.body.kind === 'choice') expect(q.body.correctId).toBe('mas');
    expect(q.explanation).toMatch(/veces/);
  });

  it('ordenar: orden correcto y elementos bien colocados', () => {
    const q = generate(ctx({ type: 'order', field: 'population' }, 'intermedio', 5), item('pais:DEU'))!;
    expect(q.body.kind).toBe('order');
    if (q.body.kind !== 'order') return;
    const sorted = [...q.body.items].sort((a, b) => b.value - a.value).map((i) => i.id);
    expect(evaluateOrder(q, sorted).correct).toBe(true);
    // Mover solo el primero al final: el resto sigue bien colocado.
    const moved = [...sorted.slice(1), sorted[0]];
    const r = evaluateOrder(q, moved);
    expect(r.correct).toBe(false);
    expect(wellPlaced(q, moved).size).toBe(sorted.length - 1);
    expect(r.perItem![sorted[0]]).toBe(false);
  });

  it('intervalos: la opción correcta contiene el valor', () => {
    const q = generate(ctx({ type: 'range', field: 'population', buckets: [1e6, 1e7, 5e7, 1e8] }), item('pais:ITA'))!;
    expect(q.body.kind).toBe('choice');
    if (q.body.kind === 'choice') {
      const body = q.body;
      expect(body.options.find((o) => o.id === body.correctId)!.label).toMatch(/Entre 50 millones y 100 millones/);
    }
  });

  it('asociación: cada pareja es coherente', () => {
    const q = generate(ctx({ type: 'match', left: 'name', right: 'capital' }), item('pais:ESP'))!;
    expect(q.body.kind).toBe('match');
    if (q.body.kind !== 'match') return;
    expect(q.prompt).toBe('Relaciona cada país con su capital');
    const first = Object.fromEntries(Object.entries(q.body.pairs));
    const r = evaluateMatch(q, first);
    expect(r.correct).toBe(true);
    const [l0, l1] = q.body.left.map((l) => l.id);
    const swapped = { ...first, [l0]: q.body.pairs[l1], [l1]: q.body.pairs[l0] };
    const r2 = evaluateMatch(q, swapped);
    expect(r2.correct).toBe(false);
    expect(Object.values(r2.perItem!).filter((x) => !x)).toHaveLength(2);
  });

  it('vecinos: en avanzado hay que marcarlos todos en el mapa', () => {
    const q = generate(ctx({ type: 'neighbors' }, 'avanzado'), item('pais:ESP'))!;
    expect(q.body.kind).toBe('map-multi');
    expect(evaluateMulti(q, ['PRT', 'FRA', 'AND']).correct).toBe(true);
    const partial = evaluateMulti(q, ['PRT', 'ITA']);
    expect(partial.correct).toBe(false);
    expect(partial.missed.sort()).toEqual(['AND', 'FRA']);
    expect(partial.extra).toEqual(['ITA']);
  });

  it('vecinos: en principiante se elige un vecino entre países que no lo son', () => {
    const q = generate(ctx({ type: 'neighbors' }, 'principiante'), item('pais:ESP'))!;
    const body = q.body;
    expect(body.kind).toBe('choice');
    if (body.kind !== 'choice') return;
    const correct = body.options.find((o) => o.id === body.correctId)!;
    expect(['pais:PRT', 'pais:FRA', 'pais:AND']).toContain(correct.id);
    for (const o of body.options) if (o.id !== correct.id) expect(['pais:PRT', 'pais:FRA', 'pais:AND', 'pais:ESP']).not.toContain(o.id);
  });

  it('reconocer: en avanzado se escribe el nombre', () => {
    const q = generate(ctx({ type: 'identify' }, 'avanzado'), item('pais:BEL'))!;
    expect(q.body.kind).toBe('text');
    expect(q.focusItemId).toBe('pais:BEL');
    expect(evaluateText(q, 'belgica').correct).toBe(true);
  });
});

describe('calificación para la repetición espaciada', () => {
  const q = generate(ctx({ type: 'quiz' }), item('pais:ESP'))!;
  it('un fallo es «otra vez»', () => {
    expect(gradeFor(q, { correct: false, quality: 0 }, 3000, 'intermedio')).toEqual({ 'pais:ESP': 'again' });
  });
  it('en principiante elegir entre opciones cuenta como acierto difícil', () => {
    expect(gradeFor(q, evaluateChoice(q, (q.body as { correctId: string }).correctId), 3000, 'principiante')['pais:ESP']).toBe('hard');
  });
  it('escribir o señalar rápido y bien es «fácil»', () => {
    const w = generate(ctx({ type: 'write', questions: ['capital'] }), item('pais:ESP'))!;
    expect(gradeFor(w, { correct: true, quality: 1 }, 4000, 'avanzado')['pais:ESP']).toBe('easy');
    expect(gradeFor(w, { correct: true, quality: 0.6 }, 4000, 'avanzado')['pais:ESP']).toBe('hard');
  });
});
