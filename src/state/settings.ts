import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Difficulty } from '../types';

export type Theme = 'sistema' | 'claro' | 'oscuro';

export interface Settings {
  theme: Theme;
  difficulty: Difficulty;
  count: number;
  timed: boolean;
  secondsPerQuestion: number;
  projection: 'plano' | 'globo';
  dailyGoal: number;
  autoAdvance: boolean;
  set: (patch: Partial<Omit<Settings, 'set'>>) => void;
}

export const useSettings = create<Settings>()(
  persist(
    (set) => ({
      theme: 'sistema',
      difficulty: 'principiante',
      count: 10,
      timed: false,
      secondsPerQuestion: 20,
      projection: 'plano',
      dailyGoal: 20,
      autoAdvance: false,
      set: (patch) => set(patch),
    }),
    { name: 'brujula-ajustes', version: 1 },
  ),
);

export function applyTheme(theme: Theme): void {
  const dark = theme === 'oscuro' || (theme === 'sistema' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0B1A26' : '#12324A');
}

export function isDark(): boolean {
  return document.documentElement.classList.contains('dark');
}
