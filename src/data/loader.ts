// Carga de datos estáticos (public/data) con caché en memoria. El service worker se
// encarga de la caché persistente para el uso sin conexión.
import { feature } from 'topojson-client';
import type { Topology, GeometryObject } from 'topojson-specification';
import type { FeatureCollection, Geometry } from 'geojson';
import type { Catalog, Collection, GeoItem, Manifest, SourceInfo } from '../types';

const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');
const memo = new Map<string, Promise<unknown>>();

export function dataUrl(path: string): string {
  return `${BASE}/data/${path}`;
}

async function fetchJSON<T>(path: string): Promise<T> {
  if (!memo.has(path)) {
    const p = fetch(dataUrl(path)).then((res) => {
      if (!res.ok) throw new Error(`No se pudo cargar ${path} (${res.status})`);
      return res.json();
    });
    memo.set(path, p);
    p.catch(() => memo.delete(path));
  }
  return memo.get(path) as Promise<T>;
}

export const loadCatalog = () => fetchJSON<Catalog>('catalog.json');
export const loadManifest = () => fetchJSON<Manifest>('manifest.json');
export const loadSources = () => fetchJSON<Record<string, SourceInfo>>('sources.json');
export const loadIndex = () => fetchJSON<Record<string, [string, string]>>('index.json');

const collectionMaps = new Map<string, Map<string, GeoItem>>();

export async function loadCollection(id: string): Promise<Collection> {
  const c = await fetchJSON<Collection>(`collections/${id}.json`);
  if (!collectionMaps.has(id)) collectionMaps.set(id, new Map(c.items.map((i) => [i.id, i])));
  return c;
}

export function itemMap(collectionId: string): Map<string, GeoItem> | undefined {
  return collectionMaps.get(collectionId);
}

export type LayerFC = FeatureCollection<Geometry, { id: string; g?: number }>;
const layerMemo = new Map<string, Promise<LayerFC>>();

/** Capa geográfica convertida a GeoJSON (las capas se guardan como TopoJSON). */
export function loadLayer(id: string): Promise<LayerFC> {
  if (!layerMemo.has(id)) {
    const p = fetchJSON<Topology>(`layers/${id}.json`).then((topo) => {
      const key = Object.keys(topo.objects)[0];
      const fc = feature(topo, topo.objects[key] as GeometryObject) as unknown as LayerFC;
      for (const f of fc.features) {
        f.properties = { ...(f.properties ?? {}), id: String(f.properties?.id ?? f.id) };
        f.id = undefined;
      }
      return fc;
    });
    layerMemo.set(id, p);
  }
  return layerMemo.get(id)!;
}

/** Precarga todo el contenido para que funcione sin conexión aunque no se haya visitado. */
export async function prefetchAll(onProgress?: (done: number, total: number) => void): Promise<void> {
  const manifest = await loadManifest();
  const files = [
    ...Object.keys(manifest.collections).map((c) => `collections/${c}.json`),
    ...Object.keys(manifest.layers).map((l) => `layers/${l}.json`),
  ];
  let done = 0;
  for (const f of files) {
    await fetchJSON(f).catch(() => undefined);
    done++;
    onProgress?.(done, files.length);
  }
}
