// Base de datos local (IndexedDB) con el progreso del usuario.
import Dexie, { type Table } from 'dexie';
import type { MemoryState } from '../srs/scheduler';
import type { Difficulty, ModeType } from '../types';

export interface SessionRecord {
  id?: number;
  startedAt: number;
  endedAt: number;
  /** «categoría/subcategoría» o «desafio». */
  topic: string;
  topicTitle: string;
  skill: string;
  mode: ModeType | 'mixto';
  difficulty: Difficulty;
  filters: Record<string, string>;
  questions: number;
  correct: number;
  durationMs: number;
  wrongItemIds: string[];
}

export interface AnswerRecord {
  id?: number;
  at: number;
  sessionId: number;
  skill: string;
  itemId: string;
  mode: ModeType;
  correct: boolean;
  ms: number;
  /** Región o continente del elemento, para detectar puntos débiles. */
  area?: string;
}

export interface DayRecord {
  day: string; // AAAA-MM-DD
  answers: number;
  correct: number;
  ms: number;
  sessions: number;
}

export class BrujulaDB extends Dexie {
  progress!: Table<MemoryState, string>;
  sessions!: Table<SessionRecord, number>;
  answers!: Table<AnswerRecord, number>;
  days!: Table<DayRecord, string>;

  constructor(name = 'brujula') {
    super(name);
    this.version(1).stores({
      progress: '&key, skill, itemId, due, lastAt',
      sessions: '++id, startedAt, skill, topic',
      answers: '++id, at, sessionId, skill, itemId',
      days: '&day',
    });
  }
}

export const db = new BrujulaDB();
