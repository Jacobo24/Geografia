// Conversión de una respuesta en una calificación para la repetición espaciada.
// Las modalidades exigentes (escribir, señalar en el mapa) cuentan más que elegir entre opciones.
import type { Grade } from '../srs/scheduler';
import type { Difficulty } from '../types';
import type { Outcome, Question } from './types';

const DEMANDING = new Set(['text', 'map-point', 'map-feature', 'map-multi']);

export function gradeFor(q: Question, outcome: Outcome, ms: number, difficulty: Difficulty): Record<string, Grade> {
  const grades: Record<string, Grade> = {};
  if (q.body.kind === 'match' || q.body.kind === 'order') {
    for (const id of q.itemIds) grades[id] = outcome.perItem?.[id] ? 'good' : 'again';
    return grades;
  }
  let g: Grade;
  if (!outcome.correct) g = 'again';
  else if (outcome.quality < 0.75) g = 'hard';
  else if (DEMANDING.has(q.body.kind)) g = ms < 9000 && outcome.quality >= 0.95 ? 'easy' : 'good';
  else if (difficulty === 'principiante') g = 'hard';
  else g = 'good';
  for (const id of q.itemIds) grades[id] = g;
  return grades;
}
