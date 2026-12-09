// Selección del conjunto de elementos con el que se juega.
import type { Collection, DataValue, Difficulty, GeoItem, ItemFilter, ModeDef, Subcategory, Tier } from '../types';
import { fieldValue } from '../data/format';

export interface PoolFilters {
  continents?: string;
  region?: string;
  includeOptional?: boolean;
}

export function matchesFilter(item: GeoItem, f: ItemFilter): boolean {
  const v = fieldValue(item, f.field) as DataValue | undefined;
  if (f.in && !(typeof v === 'string' && f.in.includes(v))) return false;
  if (f.equals !== undefined && v !== f.equals) return false;
  if (f.min !== undefined && !(typeof v === 'number' && v >= f.min)) return false;
  if (f.max !== undefined && !(typeof v === 'number' && v <= f.max)) return false;
  if (f.nonEmpty && !(Array.isArray(v) ? v.length > 0 : v !== null && v !== undefined && v !== '')) return false;
  return true;
}

/** Elementos de la subcategoría tras el filtro propio y los filtros elegidos por el usuario. */
export function basePool(sub: Subcategory, collection: Collection, filters: PoolFilters = {}): GeoItem[] {
  return collection.items.filter((item) => {
    const inBase = !sub.itemFilter || matchesFilter(item, sub.itemFilter);
    const inOptional = filters.includeOptional && sub.optionalItems && matchesFilter(item, sub.optionalItems.filter);
    if (!inBase && !inOptional) return false;
    if (filters.continents && !(item.continents ?? [item.continent]).includes(filters.continents)) return false;
    if (filters.region && item.region !== filters.region) return false;
    return true;
  });
}

export function tiersFor(difficulty: Difficulty): Tier[] {
  if (difficulty === 'principiante') return [1];
  if (difficulty === 'intermedio') return [1, 2];
  return [1, 2, 3];
}

/** Aplica el nivel; si quedan muy pocos elementos, se amplía al nivel siguiente. */
export function poolForDifficulty(items: GeoItem[], difficulty: Difficulty, min = 6): GeoItem[] {
  const order: Difficulty[] = ['principiante', 'intermedio', 'avanzado'];
  for (let i = order.indexOf(difficulty); i < order.length; i++) {
    const tiers = tiersFor(order[i]);
    const pool = items.filter((it) => tiers.includes(it.tier));
    if (pool.length >= min || i === order.length - 1) return pool;
  }
  return items;
}

export function hasLocation(item: GeoItem): boolean {
  return Boolean(item.point || item.shape || item.line);
}

/** ¿Se puede preguntar por este elemento en esta modalidad? */
export function supports(mode: ModeDef, item: GeoItem, sub: Subcategory, collection: Collection, hasShape: (i: GeoItem) => boolean): boolean {
  switch (mode.type) {
    case 'locate':
      return collection.geometry === 'point' ? Boolean(item.point) : hasShape(item) || Boolean(item.line);
    case 'identify':
      return collection.geometry === 'point' ? Boolean(item.point) : hasShape(item) || Boolean(item.line);
    case 'compare':
    case 'order':
    case 'range': {
      const v = fieldValue(item, mode.field ?? '');
      return typeof v === 'number' && Number.isFinite(v);
    }
    case 'silhouette':
    case 'silhouette-pick':
      return collection.geometry === 'polygon' && hasShape(item) && typeof item.shape === 'string';
    case 'neighbors':
      return Array.isArray(item.data.neighbors) && (item.data.neighbors as string[]).length > 0;
    case 'highest':
      return Array.isArray(item.data.highestIn) && (item.data.highestIn as string[]).length > 0;
    case 'quiz':
    case 'write':
    case 'match': {
      const qs = sub.questions ?? [];
      if (mode.type === 'match') {
        const right = mode.right ?? 'name';
        if (right === 'silhouette') return hasShape(item) && typeof item.shape === 'string';
        const v = fieldValue(item, right);
        return v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length);
      }
      const allowed = mode.questions ? qs.filter((q) => mode.questions!.includes(q.id)) : qs;
      return allowed.some((q) => {
        const v = q.pickFromList ? fieldValue(item, q.pickFromList) : fieldValue(item, q.ask);
        return v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length);
      });
    }
    default:
      return true;
  }
}
