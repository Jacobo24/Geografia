// Planificación adaptativa de una partida: qué elementos preguntar y en qué orden.
import type { Collection, Difficulty, GeoItem, ModeDef, Subcategory } from '../types';
import type { MemoryState } from '../srs/scheduler';
import { overdueScore } from '../srs/scheduler';
import { masteryOf } from '../srs/mastery';
import { shuffle, weightedSample, type Rng } from '../lib/random';
import { basePool, poolForDifficulty, supports, type PoolFilters } from './pool';
import { generate } from './generators';
import type { GenContext, Question } from './types';

export type Focus = 'adaptativo' | 'nuevos' | 'fallados' | 'repaso';

export interface PlanOptions {
  count: number;
  focus: Focus;
  difficulty: Difficulty;
  now?: number;
  /** Elementos concretos (repetir fallos de la partida anterior). */
  onlyIds?: string[];
}

/** Nº máximo de elementos nuevos por partida según el nivel. */
export function newLimit(difficulty: Difficulty, count: number): number {
  const base = difficulty === 'principiante' ? 4 : difficulty === 'intermedio' ? 6 : 8;
  return Math.max(2, Math.min(base, Math.ceil(count * 0.6)));
}

/**
 * Elige los elementos objetivo. En modo adaptativo combina: repasos vencidos (los más
 * olvidados primero), puntos débiles (fallos recientes, baja tasa de acierto), algunos
 * elementos nuevos y, para completar, elementos ya aprendidos al azar.
 */
export function planTargets(candidates: GeoItem[], progress: Map<string, MemoryState>, opts: PlanOptions, rng: Rng): GeoItem[] {
  const now = opts.now ?? Date.now();
  const n = Math.min(opts.count, candidates.length);
  if (opts.onlyIds?.length) {
    const set = new Set(opts.onlyIds);
    return shuffle(candidates.filter((c) => set.has(c.id)), rng);
  }
  const state = (i: GeoItem) => progress.get(i.id);
  const isNew = (i: GeoItem) => !state(i) || state(i)!.reps === 0;
  const isWeak = (i: GeoItem) => {
    const s = state(i);
    if (!s || !s.reps) return false;
    return !s.lastCorrect || s.correct / Math.max(1, s.correct + s.wrong) < 0.6;
  };
  const isDue = (i: GeoItem) => {
    const s = state(i);
    return Boolean(s && s.reps > 0 && s.due <= now);
  };

  if (opts.focus === 'nuevos') {
    const fresh = candidates.filter(isNew);
    return shuffle(fresh.length ? fresh : candidates, rng).slice(0, n);
  }
  if (opts.focus === 'fallados') {
    const failed = candidates.filter((i) => {
      const s = state(i);
      return s && (s.wrong > 0 || !s.lastCorrect) && masteryOf(s) < 4;
    });
    return weightedSample(failed, (i) => 1 + (state(i)!.wrong - state(i)!.correct * 0.3) + (state(i)!.lastCorrect ? 0 : 3), n, rng);
  }
  if (opts.focus === 'repaso') {
    const studied = candidates.filter((i) => state(i)?.reps);
    return [...studied].sort((a, b) => overdueScore(state(b)!, now) - overdueScore(state(a)!, now)).slice(0, n);
  }

  const chosen: GeoItem[] = [];
  const take = (list: GeoItem[], k: number) => {
    for (const i of list) {
      if (chosen.length >= n || k <= 0) break;
      if (chosen.includes(i)) continue;
      chosen.push(i);
      k--;
    }
  };
  const due = candidates.filter(isDue).sort((a, b) => overdueScore(state(b)!, now) - overdueScore(state(a)!, now));
  const weak = shuffle(candidates.filter((i) => isWeak(i) && !isDue(i)), rng);
  const fresh = shuffle(candidates.filter(isNew), rng).sort((a, b) => a.tier - b.tier);
  const rest = candidates.filter((i) => !isNew(i) && !isDue(i) && !isWeak(i));

  take(due, Math.ceil(n * 0.5));
  take(weak, Math.ceil(n * 0.3));
  take(fresh, newLimit(opts.difficulty, n));
  // Completar con lo menos estable primero, con algo de azar.
  take(weightedSample(rest, (i) => 1 / Math.max(state(i)!.stability, 0.5), rest.length, rng), n);
  take(fresh, n);
  take(due, n);
  take(weak, n);
  return shuffle(chosen, rng);
}

export interface BuildInput {
  sub: Subcategory;
  mode: ModeDef;
  collection: Collection;
  filters: PoolFilters;
  difficulty: Difficulty;
  progress: Map<string, MemoryState>;
  count: number;
  focus: Focus;
  onlyIds?: string[];
  names: Record<string, [string, string]>;
  hasShape: (i: GeoItem) => boolean;
  rng: Rng;
}

export interface BuildResult {
  questions: Question[];
  pool: GeoItem[];
  /** Motivo si no se pudo crear la partida. */
  problem?: string;
}

export function buildQuestions(input: BuildInput): BuildResult {
  const { sub, mode, collection } = input;
  const all = basePool(sub, collection, input.filters);
  const usable = all.filter((i) => supports(mode, i, sub, collection, input.hasShape));
  const pool = input.onlyIds?.length ? usable : poolForDifficulty(usable, input.difficulty);
  if (!pool.length) {
    return { questions: [], pool, problem: 'No hay elementos para esta combinación de filtros y modalidad.' };
  }
  const ctx: GenContext = {
    sub,
    mode,
    collection,
    pool,
    all: usable.length ? usable : all,
    difficulty: input.difficulty,
    names: input.names,
    rng: input.rng,
    hasShape: input.hasShape,
  };
  const targets = planTargets(pool, input.progress, { count: input.count * 2, focus: input.focus, difficulty: input.difficulty, onlyIds: input.onlyIds }, input.rng);
  const questions: Question[] = [];
  for (const t of targets) {
    if (questions.length >= input.count) break;
    const q = generate(ctx, t);
    if (q) questions.push(q);
  }
  if (!questions.length) {
    const problem =
      input.focus === 'fallados'
        ? 'Todavía no hay preguntas falladas en este tema.'
        : input.focus === 'repaso'
          ? 'Todavía no has estudiado nada de este tema para repasarlo.'
          : 'No se han podido generar preguntas con estos ajustes.';
    return { questions, pool, problem };
  }
  return { questions, pool };
}

/** Contexto mínimo para regenerar una pregunta de repaso de un elemento fallado. */
export function retryQuestion(ctx: GenContext, item: GeoItem): Question | null {
  const q = generate(ctx, item);
  return q ? { ...q, isRetry: true } : null;
}
