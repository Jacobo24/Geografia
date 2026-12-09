import { describe, expect, it } from 'vitest';
import { MIN_INTERVAL_MS, newState, retrievability, review, type Grade, type MemoryState } from '../src/srs/scheduler';
import { masteryOf } from '../src/srs/mastery';
import { DAY_MS } from '../src/lib/dates';

const T0 = new Date(2026, 0, 5, 10, 0).getTime();

function run(grades: [Grade, number][]): MemoryState {
  let s = newState('pais-ubicacion', 'pais:ESP');
  for (const [g, day] of grades) s = review(s, g, T0 + day * DAY_MS);
  return s;
}

describe('repetición espaciada', () => {
  it('programa el primer repaso según la primera respuesta', () => {
    const good = run([['good', 0]]);
    const again = run([['again', 0]]);
    expect(good.stability).toBeGreaterThan(again.stability);
    expect(good.due - T0).toBeGreaterThan(DAY_MS);
    expect(again.due - T0).toBe(MIN_INTERVAL_MS);
  });

  it('los aciertos espaciados aumentan mucho la estabilidad', () => {
    const s = run([
      ['good', 0],
      ['good', 2],
      ['good', 8],
      ['good', 30],
    ]);
    expect(s.stability).toBeGreaterThan(30);
    expect(s.streak).toBe(4);
    expect(s.correctDays.length).toBe(4);
  });

  it('repetir el mismo día apenas aumenta la estabilidad', () => {
    const sameDay = run([
      ['good', 0],
      ['good', 0.01],
      ['good', 0.02],
    ]);
    expect(sameDay.stability).toBeLessThan(2.5);
  });

  it('un fallo reduce la estabilidad y sube la dificultad', () => {
    const before = run([
      ['good', 0],
      ['good', 3],
    ]);
    const after = review(before, 'again', T0 + 10 * DAY_MS);
    expect(after.stability).toBeLessThan(before.stability);
    expect(after.difficulty).toBeGreaterThan(before.difficulty);
    expect(after.lapses).toBe(1);
    expect(after.streak).toBe(0);
  });

  it('la probabilidad de recordar baja con el tiempo y vale 0,9 al vencer', () => {
    const s = run([['good', 0]]);
    expect(retrievability(s, s.lastAt)).toBeCloseTo(1);
    expect(retrievability(s, s.due)).toBeCloseTo(0.9, 2);
    expect(retrievability(s, s.due + 10 * DAY_MS)).toBeLessThan(0.9);
  });
});

describe('niveles de dominio', () => {
  it('sin respuestas es «sin estudiar»', () => {
    expect(masteryOf(undefined)).toBe(0);
    expect(masteryOf(newState('a', 'b'))).toBe(0);
  });

  it('una sola respuesta correcta nunca basta para dominar', () => {
    expect(masteryOf(run([['easy', 0]]))).toBeLessThan(3);
    expect(masteryOf(run([['good', 0]]))).toBeLessThan(3);
  });

  it('muchos aciertos el mismo día tampoco bastan', () => {
    const s = run(Array.from({ length: 8 }, (_, i) => ['easy', i * 0.01] as [Grade, number]));
    expect(masteryOf(s)).toBeLessThan(4);
  });

  it('se llega a dominado con aciertos espaciados en varios días', () => {
    const s = run([
      ['good', 0],
      ['good', 2],
      ['good', 8],
      ['good', 30],
      ['good', 90],
    ]);
    expect(masteryOf(s)).toBe(4);
  });

  it('un fallo reciente devuelve a «en aprendizaje»', () => {
    const s = run([
      ['good', 0],
      ['good', 2],
      ['good', 8],
      ['again', 30],
    ]);
    expect(masteryOf(s)).toBe(1);
  });
});
