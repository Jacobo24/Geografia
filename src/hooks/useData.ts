// Acceso a datos desde los componentes.
import { useLiveQuery } from 'dexie-react-hooks';
import { useAsync } from './useAsync';
import { loadCatalog, loadIndex } from '../data/loader';
import { findSub, prepareCollection } from '../data/catalog';
import { db } from '../db/db';
import type { MemoryState } from '../srs/scheduler';

export function useCatalog() {
  return useAsync(() => loadCatalog(), []);
}

export function useNames() {
  return useAsync(() => loadIndex(), []);
}

/** Categoría, subcategoría y colección (con su comprobador de geometrías). */
export function useTopic(catId?: string, subId?: string) {
  return useAsync(async () => {
    const catalog = await loadCatalog();
    const found = findSub(catalog, catId ?? '', subId ?? '');
    if (!found) throw new Error('Este tema no existe.');
    const [{ collection, hasShape }, names] = await Promise.all([prepareCollection(found.sub.collection), loadIndex()]);
    return { ...found, collection, hasShape, names, catalog };
  }, [catId, subId]);
}

/** Estado de memoria de los elementos de una habilidad (se actualiza en vivo). */
export function useSkillProgress(skill?: string): Map<string, MemoryState> | undefined {
  return useLiveQuery(async () => {
    if (!skill) return new Map<string, MemoryState>();
    const rows = await db.progress.where('skill').equals(skill).toArray();
    return new Map(rows.map((r) => [r.itemId, r]));
  }, [skill]);
}
