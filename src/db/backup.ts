// Exportar e importar el progreso como fichero JSON.
import { db } from './db';
import type { MemoryState } from '../srs/scheduler';

export const BACKUP_FORMAT = 'brujula-progreso';
export const BACKUP_VERSION = 1;

export interface Backup {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  settings?: unknown;
  progress: MemoryState[];
  sessions: unknown[];
  answers: unknown[];
  days: unknown[];
}

export async function exportBackup(settings?: unknown): Promise<Backup> {
  const [progress, sessions, answers, days] = await Promise.all([
    db.progress.toArray(),
    db.sessions.toArray(),
    db.answers.toArray(),
    db.days.toArray(),
  ]);
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: new Date().toISOString(), settings, progress, sessions, answers, days };
}

export function downloadBackup(backup: Backup): void {
  const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `brujula-progreso-${backup.exportedAt.slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function parseBackup(text: string): Backup {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('El fichero no es un JSON válido.');
  }
  const b = data as Partial<Backup>;
  if (b.format !== BACKUP_FORMAT || !Array.isArray(b.progress)) {
    throw new Error('El fichero no es una copia de seguridad de Brújula.');
  }
  if ((b.version ?? 0) > BACKUP_VERSION) {
    throw new Error('La copia procede de una versión más reciente de Brújula. Actualiza la aplicación.');
  }
  return b as Backup;
}

/**
 * Importa una copia. Con `replace` se borra el progreso actual; si no, se combina: para cada
 * elemento se conserva el estado con el repaso más reciente.
 */
export async function importBackup(backup: Backup, { replace = false } = {}): Promise<{ items: number; sessions: number }> {
  await db.transaction('rw', db.progress, db.sessions, db.answers, db.days, async () => {
    if (replace) {
      await Promise.all([db.progress.clear(), db.sessions.clear(), db.answers.clear(), db.days.clear()]);
      await db.progress.bulkPut(backup.progress);
      await db.sessions.bulkAdd(backup.sessions as never[]);
      await db.answers.bulkAdd(backup.answers as never[]);
      await db.days.bulkPut(backup.days as never[]);
      return;
    }
    for (const incoming of backup.progress) {
      const current = await db.progress.get(incoming.key);
      if (!current || incoming.lastAt > current.lastAt) await db.progress.put(incoming);
    }
    // Historial: se añaden solo las partidas y respuestas que no estuvieran ya (por fecha).
    for (const s of backup.sessions as { id?: number; startedAt: number }[]) {
      const exists = await db.sessions.where('startedAt').equals(s.startedAt).count();
      if (!exists) {
        const { id: _id, ...rest } = s;
        await db.sessions.add(rest as never);
      }
    }
    for (const a of backup.answers as { id?: number; at: number; itemId: string }[]) {
      const exists = await db.answers.where('at').equals(a.at).filter((x) => x.itemId === a.itemId).count();
      if (!exists) {
        const { id: _id, ...rest } = a;
        await db.answers.add(rest as never);
      }
    }
    for (const d of backup.days as { day: string; answers: number; correct: number; ms: number; sessions: number }[]) {
      const cur = await db.days.get(d.day);
      if (!cur) await db.days.put(d);
      else
        await db.days.put({
          day: d.day,
          answers: Math.max(cur.answers, d.answers),
          correct: Math.max(cur.correct, d.correct),
          ms: Math.max(cur.ms, d.ms),
          sessions: Math.max(cur.sessions, d.sessions),
        });
    }
  });
  return { items: backup.progress.length, sessions: backup.sessions.length };
}
