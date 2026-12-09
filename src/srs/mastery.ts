import type { MemoryState } from './scheduler';

export type MasteryLevel = 0 | 1 | 2 | 3 | 4;

export const MASTERY_LABELS: Record<MasteryLevel, string> = {
  0: 'Sin estudiar',
  1: 'En aprendizaje',
  2: 'Familiarizado',
  3: 'Aprendido',
  4: 'Dominado',
};

export const MASTERY_HELP: Record<MasteryLevel, string> = {
  0: 'Todavía no lo has practicado.',
  1: 'Lo has visto, pero aún falla o es reciente.',
  2: 'Al menos dos aciertos y lo recuerdas de un día para otro.',
  3: 'Varios aciertos seguidos; lo recordarías durante semanas.',
  4: 'Aciertos en al menos tres días distintos; recuerdo estable durante más de un mes.',
};

/**
 * Nivel de dominio derivado del estado de memoria. Una sola respuesta correcta nunca basta:
 * «Dominado» exige racha, estabilidad de un mes y aciertos en tres días distintos.
 */
export function masteryOf(state: MemoryState | undefined): MasteryLevel {
  if (!state || state.reps === 0) return 0;
  if (!state.lastCorrect || state.stability < 1) return 1;
  if (state.streak >= 3 && state.stability >= 30 && state.correctDays.length >= 3) return 4;
  if (state.streak >= 2 && state.stability >= 7) return 3;
  if (state.correct >= 2 && state.stability >= 1) return 2;
  return 1;
}

/** Puntuación 0-1 para medias y barras de progreso. */
export function masteryScore(level: MasteryLevel): number {
  return [0, 0.15, 0.45, 0.75, 1][level];
}
