// Estado de la partida en curso.
import { create } from 'zustand';
import type { Difficulty, GeoItem } from '../types';
import type { AnsweredQuestion, GenContext, Outcome, Question } from '../engine/types';
import type { PoolFilters } from '../engine/pool';
import { basePool, poolForDifficulty, supports } from '../engine/pool';
import { buildQuestions, retryQuestion, type Focus } from '../engine/session';
import { generate } from '../engine/generators';
import { gradeFor } from '../engine/grading';
import { loadCatalog, loadIndex, itemMap } from '../data/loader';
import { findSub, prepareCollection } from '../data/catalog';
import { getProgressForSkill, recordAnswer, startSession, finishSession, updateSession } from '../db/progress';
import { planChallenge } from '../engine/challenge';
import { defaultRng } from '../lib/random';

export interface GameConfig {
  kind: 'tema' | 'desafio';
  catId?: string;
  subId?: string;
  modeIndex?: number;
  difficulty: Difficulty;
  count: number;
  timed: boolean;
  seconds: number;
  focus: Focus;
  filters: PoolFilters;
  onlyIds?: string[];
  title: string;
}

interface GameState {
  status: 'idle' | 'loading' | 'playing' | 'finished' | 'error';
  config?: GameConfig;
  questions: Question[];
  index: number;
  answers: AnsweredQuestion[];
  startedAt: number;
  questionStartedAt: number;
  sessionId?: number;
  error?: string;
  contexts: Map<string, GenContext>;
  retried: Set<string>;
  start: (config: GameConfig) => Promise<void>;
  /** Nueva partida solo con lo fallado en la anterior. */
  retryFailed: () => Promise<void>;
  answer: (outcome: Outcome) => Promise<AnsweredQuestion | undefined>;
  next: () => void;
  finish: () => Promise<void>;
  reset: () => void;
}

async function launch(config: GameConfig, questions: Question[], contexts: Map<string, GenContext>, skill: string, mode: Question['mode'] | 'mixto'): Promise<Partial<GameState>> {
  const now = Date.now();
  const sessionId = await startSession({
    startedAt: now,
    topic: config.kind === 'tema' ? `${config.catId}/${config.subId}` : 'desafio',
    topicTitle: config.title,
    skill,
    mode,
    difficulty: config.difficulty,
    filters: Object.fromEntries(Object.entries(config.filters).filter(([, v]) => typeof v === 'string')) as Record<string, string>,
  });
  return { status: 'playing', questions, contexts, sessionId, startedAt: now, questionStartedAt: now, index: 0 };
}

export const useGame = create<GameState>()((set, get) => ({
  status: 'idle',
  questions: [],
  index: 0,
  answers: [],
  startedAt: 0,
  questionStartedAt: 0,
  contexts: new Map(),
  retried: new Set(),

  async start(config) {
    set({ status: 'loading', config, questions: [], answers: [], index: 0, error: undefined, contexts: new Map(), retried: new Set() });
    try {
      const [catalog, names] = await Promise.all([loadCatalog(), loadIndex()]);
      let questions: Question[] = [];
      const contexts = new Map<string, GenContext>();
      let skill = 'mixto';
      let mode: Question['mode'] | 'mixto' = 'mixto';
      if (config.kind === 'tema') {
        const found = findSub(catalog, config.catId!, config.subId!);
        if (!found) throw new Error('Tema no encontrado.');
        const { sub } = found;
        const modeDef = sub.modes[config.modeIndex ?? 0];
        const { collection, hasShape } = await prepareCollection(sub.collection);
        const progress = await getProgressForSkill(sub.skill);
        const res = buildQuestions({
          sub,
          mode: modeDef,
          collection,
          filters: config.filters,
          difficulty: config.difficulty,
          progress,
          count: config.count,
          focus: config.focus,
          onlyIds: config.onlyIds,
          names,
          hasShape,
          rng: defaultRng,
        });
        if (!res.questions.length) throw new Error(res.problem ?? 'No hay preguntas.');
        questions = res.questions;
        const all = basePool(sub, collection, config.filters).filter((i) => supports(modeDef, i, sub, collection, hasShape));
        contexts.set(sub.skill, {
          sub,
          mode: modeDef,
          collection,
          pool: poolForDifficulty(all, config.difficulty),
          all,
          difficulty: config.difficulty,
          names,
          rng: defaultRng,
          hasShape,
        });
        skill = sub.skill;
        mode = modeDef.type;
      } else {
        const plan = await planChallenge(catalog, names, config);
        questions = plan.questions;
        for (const [k, v] of plan.contexts) contexts.set(k, v);
        if (!questions.length) throw new Error('No se han podido preparar preguntas para el desafío.');
      }
      set(await launch(config, questions, contexts, skill, mode));
    } catch (err) {
      set({ status: 'error', error: err instanceof Error ? err.message : String(err) });
    }
  },

  async retryFailed() {
    const { answers, contexts, config } = get();
    if (!config) return;
    const questions: Question[] = [];
    const covered = new Set<string>();
    for (const a of answers) {
      for (const [itemId, grade] of Object.entries(a.grades)) {
        const key = `${a.question.skill}|${itemId}`;
        if (grade !== 'again' || covered.has(key)) continue;
        const ctx = contexts.get(a.question.skill);
        const item = ctx ? itemMap(ctx.collection.id)?.get(itemId) : undefined;
        if (!ctx || !item) continue;
        const q = generate({ ...ctx, mode: ctx.sub.modes.find((m) => m.type === a.question.mode) ?? ctx.mode }, item);
        if (!q) continue;
        questions.push(q);
        for (const id of q.itemIds) covered.add(`${q.skill}|${id}`);
      }
    }
    if (!questions.length) return;
    const retryConfig: GameConfig = { ...config, title: config.title.endsWith('(fallos)') ? config.title : `${config.title} (fallos)`, count: questions.length };
    set({ status: 'loading', config: retryConfig, questions: [], answers: [], index: 0, error: undefined, retried: new Set() });
    const skills = new Set(questions.map((q) => q.skill));
    const modes = new Set(questions.map((q) => q.mode));
    set(await launch(retryConfig, questions, contexts, skills.size === 1 ? [...skills][0] : 'mixto', modes.size === 1 ? [...modes][0] : 'mixto'));
  },

  async answer(outcome) {
    const { questions, index, sessionId, config, contexts, retried } = get();
    const q = questions[index];
    if (!q || sessionId === undefined || !config) return undefined;
    if (get().answers.some((a) => a.question.id === q.id)) return undefined;
    const ms = Date.now() - get().questionStartedAt;
    const grades = gradeFor(q, outcome, ms, config.difficulty);
    const answered: AnsweredQuestion = { question: q, outcome, ms, grades };
    set({ answers: [...get().answers, answered] });
    const items = itemMap(q.collectionId);
    for (const [itemId, grade] of Object.entries(grades)) {
      const item: GeoItem | undefined = items?.get(itemId);
      await recordAnswer(sessionId, { skill: q.skill, itemId, mode: q.mode, grade, ms, area: item?.region ?? item?.continent });
    }
    const all = get().answers;
    await updateSession(sessionId, { questions: all.length, correct: all.filter((a) => a.outcome.correct).length, durationMs: Date.now() - get().startedAt });
    // Repaso inmediato: lo fallado vuelve a salir más adelante en la misma partida.
    const target = q.itemIds[0];
    if (!outcome.correct && !q.isRetry && q.body.kind !== 'match' && q.body.kind !== 'order' && !retried.has(target)) {
      const ctx = contexts.get(q.skill);
      const item = items?.get(target);
      if (ctx && item) {
        const retry = retryQuestion(ctx, item);
        if (retry) {
          const at = Math.min(questions.length, index + 3);
          const nextQs = [...questions];
          nextQs.splice(at, 0, retry);
          retried.add(target);
          set({ questions: nextQs });
        }
      }
    }
    return answered;
  },

  next() {
    const { index, questions } = get();
    if (index + 1 >= questions.length) {
      void get().finish();
      return;
    }
    set({ index: index + 1, questionStartedAt: Date.now() });
  },

  async finish() {
    const { sessionId, answers, startedAt, status } = get();
    if (status === 'finished') return;
    set({ status: 'finished' });
    if (sessionId === undefined) return;
    const wrong = new Set<string>();
    for (const a of answers) for (const [id, g] of Object.entries(a.grades)) if (g === 'again') wrong.add(id);
    await finishSession(sessionId, {
      questions: answers.length,
      correct: answers.filter((a) => a.outcome.correct).length,
      durationMs: Date.now() - startedAt,
      wrongItemIds: [...wrong],
    });
  },

  reset() {
    set({ status: 'idle', questions: [], answers: [], index: 0, config: undefined, sessionId: undefined, error: undefined });
  },
}));
