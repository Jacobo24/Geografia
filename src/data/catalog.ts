// Ayudas para recorrer el catálogo y preparar colecciones.
import type { Catalog, Category, Collection, GeoItem, Subcategory } from '../types';
import { loadCollection, loadLayer } from './loader';

export function findCategory(catalog: Catalog, id: string): Category | undefined {
  return catalog.categories.find((c) => c.id === id);
}

export function findSub(catalog: Catalog, catId: string, subId: string): { cat: Category; sub: Subcategory } | undefined {
  const cat = findCategory(catalog, catId);
  const sub = cat?.subcategories.find((s) => s.id === subId);
  return cat && sub ? { cat, sub } : undefined;
}

export function allSubs(catalog: Catalog): { cat: Category; sub: Subcategory }[] {
  return catalog.categories.flatMap((cat) => cat.subcategories.map((sub) => ({ cat, sub })));
}

export function subBySkill(catalog: Catalog, skill: string) {
  return allSubs(catalog).find((x) => x.sub.skill === skill);
}

/** Conjunto de ids de geometrías disponibles en la capa de la colección. */
export async function shapeChecker(collection: Collection): Promise<(item: GeoItem) => boolean> {
  if (!collection.layer) return () => false;
  const fc = await loadLayer(collection.layer);
  const ids = new Set(fc.features.map((f) => f.properties.id));
  return (item: GeoItem) => {
    if (!item.shape) return false;
    const shapes = Array.isArray(item.shape) ? item.shape : [item.shape];
    return shapes.length > 0 && shapes.every((s) => ids.has(s));
  };
}

export async function prepareCollection(id: string) {
  const collection = await loadCollection(id);
  const hasShape = await shapeChecker(collection);
  return { collection, hasShape };
}

/** Valores disponibles para un filtro (continentes o regiones) en una colección. */
export function filterOptions(items: GeoItem[], key: 'continents' | 'region'): string[] {
  const set = new Set<string>();
  for (const it of items) {
    if (key === 'continents') for (const c of it.continents ?? (it.continent ? [it.continent] : [])) set.add(c);
    else if (it.region) set.add(it.region);
  }
  return [...set].sort((a, b) => a.localeCompare(b, 'es'));
}
