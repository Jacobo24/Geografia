// Almacenamiento local. Si el navegador no permite IndexedDB (algunas ventanas privadas o
// visores incrustados), se usa una base de datos en memoria para que la aplicación funcione
// igualmente, y se avisa de que el progreso no se guardará al cerrar.
import Dexie from 'dexie';

let memory = false;

export function isMemoryOnly(): boolean {
  return memory;
}

function exposed(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null && typeof indexedDB.open === 'function';
  } catch {
    return false;
  }
}

function opens(): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const name = 'brujula-comprobacion';
      const req = indexedDB.open(name);
      const timer = setTimeout(() => resolve(true), 2000);
      req.onsuccess = () => {
        clearTimeout(timer);
        req.result.close();
        try {
          indexedDB.deleteDatabase(name);
        } catch {
          /* sin importancia */
        }
        resolve(true);
      };
      req.onerror = () => {
        clearTimeout(timer);
        resolve(false);
      };
    } catch {
      resolve(false);
    }
  });
}

/** Debe ejecutarse antes de crear la base de datos (antes de importar db.ts). */
export async function ensureStorage(): Promise<void> {
  if (exposed() && (await opens())) return;
  const mem = await import('fake-indexeddb');
  Dexie.dependencies.indexedDB = mem.indexedDB;
  Dexie.dependencies.IDBKeyRange = mem.IDBKeyRange;
  // Dexie también consulta el global en algún momento: se sustituye si el navegador lo permite.
  for (const [key, value] of [
    ['indexedDB', mem.indexedDB],
    ['IDBKeyRange', mem.IDBKeyRange],
  ] as const) {
    try {
      Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
    } catch {
      /* no se puede sustituir: Dexie usará sus dependencias */
    }
  }
  memory = true;
}
