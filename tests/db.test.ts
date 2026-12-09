import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/db/db';
import { getAllProgress, getProgressForSkill, recordAnswer, resetAllProgress, startSession, finishSession } from '../src/db/progress';
import { exportBackup, importBackup, parseBackup, BACKUP_FORMAT } from '../src/db/backup';
import { dayKey } from '../src/lib/dates';

const T = new Date(2026, 10, 3, 12).getTime();

async function playSome() {
  const sid = await startSession({ startedAt: T, topic: 'paises/capitales', topicTitle: 'Capitales', skill: 'capital', mode: 'quiz', difficulty: 'intermedio', filters: {} });
  await recordAnswer(sid, { skill: 'capital', itemId: 'capital:ESP', mode: 'quiz', grade: 'good', ms: 3000, area: 'europa' }, T);
  await recordAnswer(sid, { skill: 'capital', itemId: 'capital:FRA', mode: 'quiz', grade: 'again', ms: 5000, area: 'europa' }, T + 1000);
  await finishSession(sid, { questions: 2, correct: 1, durationMs: 8000, wrongItemIds: ['capital:FRA'] });
  return sid;
}

beforeEach(async () => {
  await resetAllProgress();
});

describe('registro del progreso', () => {
  it('guarda el estado de memoria, las respuestas y el resumen diario', async () => {
    await playSome();
    const p = await getProgressForSkill('capital');
    expect(p.get('capital:ESP')?.correct).toBe(1);
    expect(p.get('capital:FRA')?.wrong).toBe(1);
    expect(await db.answers.count()).toBe(2);
    const day = await db.days.get(dayKey(T));
    expect(day).toMatchObject({ answers: 2, correct: 1, sessions: 1 });
    const s = await db.sessions.toArray();
    expect(s[0]).toMatchObject({ questions: 2, correct: 1, wrongItemIds: ['capital:FRA'] });
  });

  it('borra todo el progreso', async () => {
    await playSome();
    await resetAllProgress();
    expect(await getAllProgress()).toHaveLength(0);
    expect(await db.sessions.count()).toBe(0);
  });
});

describe('copias de seguridad', () => {
  it('exporta e importa sin perder datos', async () => {
    await playSome();
    const backup = await exportBackup({ theme: 'oscuro' });
    const text = JSON.stringify(backup);
    await resetAllProgress();
    const parsed = parseBackup(text);
    const r = await importBackup(parsed, { replace: true });
    expect(r.items).toBe(2);
    expect((await getAllProgress()).map((x) => x.key).sort()).toEqual(['capital|capital:ESP', 'capital|capital:FRA']);
    expect(await db.answers.count()).toBe(2);
    expect(parsed.settings).toEqual({ theme: 'oscuro' });
  });

  it('al combinar, conserva el estado más reciente de cada elemento y no duplica el historial', async () => {
    await playSome();
    const backup = await exportBackup();
    // En este dispositivo se sigue jugando: el estado local de FRA pasa a ser más reciente.
    const sid = await startSession({ startedAt: T + 86_400_000, topic: 'x', topicTitle: 'x', skill: 'capital', mode: 'quiz', difficulty: 'intermedio', filters: {} });
    await recordAnswer(sid, { skill: 'capital', itemId: 'capital:FRA', mode: 'quiz', grade: 'good', ms: 2000 }, T + 86_400_000);
    await importBackup(backup);
    const fra = (await getProgressForSkill('capital')).get('capital:FRA')!;
    expect(fra.correct).toBe(1);
    expect(await db.answers.count()).toBe(3);
    expect(await db.sessions.count()).toBe(2);
  });

  it('rechaza ficheros que no son copias de Brújula', () => {
    expect(() => parseBackup('no es json')).toThrow(/JSON/);
    expect(() => parseBackup(JSON.stringify({ format: 'otro', progress: [] }))).toThrow(/Brújula/);
    expect(() => parseBackup(JSON.stringify({ format: BACKUP_FORMAT, version: 99, progress: [] }))).toThrow(/versión/);
  });
});
