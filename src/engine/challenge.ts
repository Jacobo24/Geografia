// Desafío general: partida mixta con preguntas de varios temas, adaptada a lo estudiado.
import type { Catalog, ModeDef, Subcategory } from '../types';
import type { GenContext, Question } from './types';
import { allSubs, prepareCollection } from '../data/catalog';
import { getAllProgress } from '../db/progress';
import { buildQuestions } from './session';
import { basePool, poolForDifficulty, supports } from './pool';
import { GAME_MODES } from './modes';
import { defaultRng, pick, weightedSample } from '../lib/random';
import type { GameConfig } from '../state/game';
import type { MemoryState } from '../srs/scheduler';

/** Temas recomendados para empezar si aún no hay nada estudiado. */
export const STARTER_PATH = [
  'paises/ubicacion',
  'paises/capitales',
  'espana/ccaa',
  'espana/provincias',
  'galicia/provincias',
  'rios/recorrido',
  'montes/picos',
  'miscelanea/mares',
  'miscelanea/continentes',
  'espana/rios',
  'galicia/comarcas',
  'paises/siluetas',
];

export async function planChallenge(catalog: Catalog, names: Record<string, [string, string]>, config: GameConfig) {
  const progress = await getAllProgress();
  const bySkill = new Map<string, MemoryState[]>();
  for (const p of progress) {
    if (!bySkill.has(p.skill)) bySkill.set(p.skill, []);
    bySkill.get(p.skill)!.push(p);
  }
  const now = Date.now();
  const subs = allSubs(catalog).filter(({ sub }) => sub.modes.some((m) => GAME_MODES.includes(m.type)));
  const studied = subs.filter(({ sub }) => bySkill.has(sub.skill));
  const starters = subs.filter(({ cat, sub }) => STARTER_PATH.includes(`${cat.id}/${sub.id}`) && !bySkill.has(sub.skill));
  const weight = (sub: Subcategory) => {
    const rows = bySkill.get(sub.skill) ?? [];
    const due = rows.filter((r) => r.due <= now).length;
    const weak = rows.filter((r) => !r.lastCorrect).length;
    return 1 + due + 2 * weak;
  };
  let chosen = weightedSample(studied, ({ sub }) => weight(sub), 6, defaultRng);
  if (chosen.length < 3) chosen = [...chosen, ...starters.slice(0, 4 - chosen.length)];
  else if (starters.length && defaultRng() < 0.5) chosen.push(starters[0]);

  const prepared = new Map<string, Awaited<ReturnType<typeof prepareCollection>>>();
  const contexts = new Map<string, GenContext>();
  const questions: Question[] = [];
  let guard = 0;
  while (questions.length < config.count && guard++ < config.count * 6 && chosen.length) {
    const { sub } = pick(chosen, defaultRng);
    const modes = sub.modes.filter((m: ModeDef) => GAME_MODES.includes(m.type));
    const mode = pick(modes, defaultRng);
    if (!prepared.has(sub.collection)) prepared.set(sub.collection, await prepareCollection(sub.collection));
    const { collection, hasShape } = prepared.get(sub.collection)!;
    const progressMap = new Map((bySkill.get(sub.skill) ?? []).map((r) => [r.itemId, r]));
    const res = buildQuestions({
      sub,
      mode,
      collection,
      filters: {},
      difficulty: config.difficulty,
      progress: progressMap,
      count: 1,
      focus: 'adaptativo',
      names,
      hasShape,
      rng: defaultRng,
    });
    const q = res.questions[0];
    if (!q || questions.some((x) => x.itemIds[0] === q.itemIds[0] && x.skill === q.skill)) continue;
    questions.push(q);
    const all = basePool(sub, collection, {}).filter((i) => supports(mode, i, sub, collection, hasShape));
    contexts.set(sub.skill, {
      sub,
      mode,
      collection,
      pool: poolForDifficulty(all, config.difficulty),
      all,
      difficulty: config.difficulty,
      names,
      rng: defaultRng,
      hasShape,
    });
  }
  return { questions, contexts };
}
