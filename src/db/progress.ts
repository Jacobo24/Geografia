// Operaciones de progreso: registrar respuestas, consultar el estado de memoria y las
// estadísticas agregadas.
import { db, type AnswerRecord, type SessionRecord } from './db';
import { newState, review, type Grade, type MemoryState } from '../srs/scheduler';
import { dayKey } from '../lib/dates';
import type { ModeType } from '../types';

export async function getProgressForSkill(skill: string): Promise<Map<string, MemoryState>> {
  const rows = await db.progress.where('skill').equals(skill).toArray();
  return new Map(rows.map((r) => [r.itemId, r]));
}

export async function getAllProgress(): Promise<MemoryState[]> {
  return db.progress.toArray();
}

export interface AnswerInput {
  skill: string;
  itemId: string;
  mode: ModeType;
  grade: Grade;
  ms: number;
  area?: string;
}

/** Aplica una respuesta: actualiza la memoria del elemento y el registro diario. */
export async function recordAnswer(sessionId: number, input: AnswerInput, now = Date.now()): Promise<MemoryState> {
  return db.transaction('rw', db.progress, db.answers, db.days, async () => {
    const key = `${input.skill}|${input.itemId}`;
    const prev = (await db.progress.get(key)) ?? newState(input.skill, input.itemId);
    const next = review(prev, input.grade, now);
    await db.progress.put(next);
    const answer: AnswerRecord = {
      at: now,
      sessionId,
      skill: input.skill,
      itemId: input.itemId,
      mode: input.mode,
      correct: input.grade !== 'again',
      ms: input.ms,
      area: input.area,
    };
    await db.answers.add(answer);
    const day = dayKey(now);
    const d = (await db.days.get(day)) ?? { day, answers: 0, correct: 0, ms: 0, sessions: 0 };
    d.answers += 1;
    d.correct += answer.correct ? 1 : 0;
    d.ms += Math.min(input.ms, 120_000);
    await db.days.put(d);
    return next;
  });
}

export async function startSession(rec: Omit<SessionRecord, 'id' | 'endedAt' | 'questions' | 'correct' | 'durationMs' | 'wrongItemIds'>): Promise<number> {
  const id = await db.sessions.add({ ...rec, endedAt: 0, questions: 0, correct: 0, durationMs: 0, wrongItemIds: [] });
  const day = dayKey(rec.startedAt);
  const d = (await db.days.get(day)) ?? { day, answers: 0, correct: 0, ms: 0, sessions: 0 };
  d.sessions += 1;
  await db.days.put(d);
  return id;
}

/** Actualiza los contadores de una partida en curso (por si se abandona sin terminar). */
export async function updateSession(id: number, patch: Partial<Pick<SessionRecord, 'questions' | 'correct' | 'durationMs'>>): Promise<void> {
  await db.sessions.update(id, patch);
}

export async function finishSession(id: number, patch: Pick<SessionRecord, 'questions' | 'correct' | 'durationMs' | 'wrongItemIds'>): Promise<void> {
  await db.sessions.update(id, { ...patch, endedAt: Date.now() });
}

export async function resetAllProgress(): Promise<void> {
  await db.transaction('rw', db.progress, db.answers, db.days, db.sessions, async () => {
    await Promise.all([db.progress.clear(), db.answers.clear(), db.days.clear(), db.sessions.clear()]);
  });
}
