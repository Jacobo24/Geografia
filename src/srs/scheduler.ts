// Modelo de memoria para la repetición espaciada.
//
// Inspirado en FSRS: cada par (habilidad, elemento) tiene una «estabilidad» S (días que
// tardaría la probabilidad de recordar en bajar al 90 %) y una «dificultad» D (1-10).
// La probabilidad de recordar t días después del último repaso sigue la curva de olvido
// R(t) = (1 + t / (9·S))⁻¹, así que con un objetivo de retención del 90 % el siguiente
// repaso toca a los S días. Los aciertos difíciles de conseguir (R baja) aumentan mucho la
// estabilidad; repetir lo mismo el mismo día apenas la aumenta, como ocurre con la memoria.

import { DAY_MS, dayKey } from '../lib/dates';

export type Grade = 'again' | 'hard' | 'good' | 'easy';

export interface MemoryState {
  key: string; // `${skill}|${itemId}`
  skill: string;
  itemId: string;
  stability: number; // días
  difficulty: number; // 1 (fácil) – 10 (difícil)
  due: number; // timestamp del próximo repaso
  lastAt: number; // timestamp del último repaso
  reps: number;
  lapses: number;
  correct: number;
  wrong: number;
  streak: number; // aciertos seguidos
  correctDays: string[]; // días distintos con acierto (máx. 12)
  lastCorrect: boolean;
}

const GRADE_VALUE: Record<Grade, number> = { again: 1, hard: 2, good: 3, easy: 4 };
const INITIAL_STABILITY: Record<Grade, number> = { again: 0.15, hard: 0.6, good: 1.5, easy: 4 };
const INITIAL_DIFFICULTY: Record<Grade, number> = { again: 7, hard: 6, good: 5, easy: 4 };
const GROWTH: Record<Grade, number> = { again: 0, hard: 0.5, good: 1, easy: 1.45 };

export const MIN_INTERVAL_MS = 10 * 60 * 1000; // 10 minutos
export const MAX_STABILITY = 365;

export function retrievability(state: Pick<MemoryState, 'stability' | 'lastAt'>, now = Date.now()): number {
  const t = Math.max(0, (now - state.lastAt) / DAY_MS);
  return 1 / (1 + t / (9 * Math.max(state.stability, 0.01)));
}

export function newState(skill: string, itemId: string): MemoryState {
  return {
    key: `${skill}|${itemId}`,
    skill,
    itemId,
    stability: 0,
    difficulty: 5,
    due: 0,
    lastAt: 0,
    reps: 0,
    lapses: 0,
    correct: 0,
    wrong: 0,
    streak: 0,
    correctDays: [],
    lastCorrect: false,
  };
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** Devuelve el nuevo estado tras una respuesta calificada con `grade`. */
export function review(prev: MemoryState, grade: Grade, now = Date.now()): MemoryState {
  const s = { ...prev, correctDays: [...prev.correctDays] };
  const ok = grade !== 'again';
  if (prev.reps === 0) {
    s.stability = INITIAL_STABILITY[grade];
    s.difficulty = INITIAL_DIFFICULTY[grade];
  } else if (!ok) {
    // Olvido: la estabilidad cae a una fracción y la dificultad sube.
    s.stability = clamp(prev.stability * 0.25, 0.1, 5);
    s.difficulty = clamp(prev.difficulty + 1.2, 1, 10);
    s.lapses += 1;
  } else {
    const r = retrievability(prev, now);
    const sameDay = dayKey(prev.lastAt) === dayKey(now);
    const growth = sameDay
      ? 0.12 * GROWTH[grade]
      : Math.exp(1.4) * (11 - prev.difficulty) * Math.pow(prev.stability, -0.2) * (Math.exp(0.9 * (1 - r)) - 1) * GROWTH[grade];
    s.stability = clamp(prev.stability * (1 + growth), prev.stability, MAX_STABILITY);
    // La dificultad se acerca a 5 con los aciertos normales y baja con los fáciles.
    s.difficulty = clamp(prev.difficulty - 0.5 * (GRADE_VALUE[grade] - 3) + 0.05 * (5 - prev.difficulty), 1, 10);
  }
  s.reps += 1;
  s.lastAt = now;
  if (ok) {
    s.correct += 1;
    s.streak += 1;
    const today = dayKey(now);
    if (!s.correctDays.includes(today)) s.correctDays = [...s.correctDays, today].slice(-12);
  } else {
    s.wrong += 1;
    s.streak = 0;
  }
  s.lastCorrect = ok;
  const interval = ok ? s.stability * DAY_MS : MIN_INTERVAL_MS;
  s.due = now + Math.max(interval, MIN_INTERVAL_MS);
  return s;
}

/** Prioridad de repaso: cuanto más vencido y menos estable, antes. */
export function overdueScore(state: MemoryState, now = Date.now()): number {
  if (!state.reps) return 0;
  const overdueDays = (now - state.due) / DAY_MS;
  return overdueDays / Math.max(state.stability, 0.1);
}
