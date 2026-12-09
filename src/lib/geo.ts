// Utilidades geográficas del cliente.
import { geoArea, geoCentroid, geoDistance } from 'd3-geo';
import type { Feature, Geometry, MultiPolygon, Polygon, Position } from 'geojson';
import type { BBox, LngLat } from '../types';

export const EARTH_RADIUS_KM = 6371.0088;

export function haversineKm(a: LngLat, b: LngLat): number {
  return geoDistance(a, b) * EARTH_RADIUS_KM;
}

/** d3-geo espera los anillos exteriores en sentido horario; GeoJSON usa el contrario. */
export function rewindForD3<G extends Geometry>(geometry: G): G {
  const fix = (rings: Position[][]) => {
    const area = geoArea({ type: 'Polygon', coordinates: [rings[0]] });
    return area > 2 * Math.PI ? rings.map((r) => [...r].reverse()) : rings;
  };
  if (geometry.type === 'Polygon') return { ...geometry, coordinates: fix((geometry as Polygon).coordinates) };
  if (geometry.type === 'MultiPolygon') {
    return { ...geometry, coordinates: (geometry as MultiPolygon).coordinates.map(fix) };
  }
  return geometry;
}

export function polygonParts(geometry: Geometry): Position[][][] {
  if (geometry.type === 'Polygon') return [geometry.coordinates];
  if (geometry.type === 'MultiPolygon') return geometry.coordinates;
  return [];
}

export function areaKm2(geometry: Geometry): number {
  return geoArea({ type: 'Feature', geometry: rewindForD3(geometry), properties: {} }) * EARTH_RADIUS_KM ** 2;
}

/**
 * Silueta «principal»: descarta partes muy alejadas del cuerpo principal (por ejemplo, la
 * Guayana Francesa en Francia o Canarias en España) para que la forma sea reconocible.
 */
export function mainBody(geometry: Geometry, factor = 2.5): Geometry {
  const parts = polygonParts(geometry);
  if (parts.length <= 1) return geometry;
  const measured = parts.map((rings) => {
    const g: Polygon = { type: 'Polygon', coordinates: rings };
    return { rings, area: areaKm2(g), center: geoCentroid(rewindForD3(g)) as LngLat };
  });
  const largest = measured.reduce((a, b) => (b.area > a.area ? b : a));
  const radius = Math.sqrt(largest.area / Math.PI);
  const kept = measured.filter((m) => m === largest || haversineKm(m.center, largest.center) <= Math.max(radius * factor, 150));
  return { type: 'MultiPolygon', coordinates: kept.map((m) => m.rings) };
}

export function centroidOf(geometry: Geometry): LngLat {
  return geoCentroid(rewindForD3(geometry)) as LngLat;
}

export function bboxOfGeometry(geometry: Geometry): BBox {
  const b: BBox = [Infinity, Infinity, -Infinity, -Infinity];
  const walk = (c: unknown): void => {
    if (Array.isArray(c) && typeof c[0] === 'number') {
      const [x, y] = c as number[];
      if (x < b[0]) b[0] = x;
      if (y < b[1]) b[1] = y;
      if (x > b[2]) b[2] = x;
      if (y > b[3]) b[3] = y;
    } else if (Array.isArray(c)) c.forEach(walk);
  };
  if (geometry.type !== 'GeometryCollection') walk((geometry as { coordinates: unknown }).coordinates);
  return b;
}

export function unionBBox(boxes: (BBox | undefined)[]): BBox | undefined {
  const valid = boxes.filter(Boolean) as BBox[];
  if (!valid.length) return undefined;
  return [
    Math.min(...valid.map((b) => b[0])),
    Math.min(...valid.map((b) => b[1])),
    Math.max(...valid.map((b) => b[2])),
    Math.max(...valid.map((b) => b[3])),
  ];
}

/** Caja que abarca los elementos (sus cajas o, si no tienen, sus puntos). */
export function viewOf(items: { bbox?: BBox; point?: LngLat }[], fallback: BBox): BBox {
  const boxes: BBox[] = [];
  for (const it of items) {
    if (it.bbox) boxes.push(it.bbox);
    else if (it.point) boxes.push([it.point[0], it.point[1], it.point[0], it.point[1]]);
  }
  const u = unionBBox(boxes);
  if (!u) return fallback;
  return padBBox(u, 0.08, 0.5);
}

/** Amplía una caja un porcentaje de su tamaño y, como mínimo, `minDeg` grados por lado. */
export function padBBox(b: BBox, ratio = 0.1, minDeg = 0): BBox {
  const w = b[2] - b[0];
  const h = b[3] - b[1];
  const dx = Math.max(w * ratio, minDeg);
  const dy = Math.max(h * ratio, minDeg);
  return [Math.max(-180, b[0] - dx), Math.max(-85, b[1] - dy), Math.min(190, b[2] + dx), Math.min(85, b[3] + dy)];
}

/**
 * Encuadre con contexto alrededor de un elemento: al menos `share` del tamaño del mapa de la
 * colección, para que se vea dónde está (no solo su contorno).
 */
export function contextBBox(item: { bbox?: BBox; point?: LngLat }, view: BBox, share = 0.22): BBox {
  // Territorios muy dispersos (p. ej., Francia con ultramar): se centra en su punto principal.
  const bbox = item.bbox && (item.bbox[2] - item.bbox[0] < 60 || !item.point) ? item.bbox : undefined;
  const center: LngLat = bbox ? [(bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2] : item.point ?? [(view[0] + view[2]) / 2, (view[1] + view[3]) / 2];
  const vw = view[2] - view[0];
  const vh = view[3] - view[1];
  const iw = bbox ? bbox[2] - bbox[0] : 0;
  const ih = bbox ? bbox[3] - bbox[1] : 0;
  const w = Math.min(vw, Math.max(iw * 1.8, vw * share));
  const h = Math.min(vh, Math.max(ih * 1.8, vh * share));
  let [x0, y0, x1, y1] = [center[0] - w / 2, center[1] - h / 2, center[0] + w / 2, center[1] + h / 2];
  // Si se sale por un borde, se desplaza en lugar de recortarse (conserva el contexto).
  if (y1 > 80) [y0, y1] = [y0 - (y1 - 80), 80];
  if (y0 < -75) [y0, y1] = [-75, y1 + (-75 - y0)];
  if (x0 < -180) [x0, x1] = [-180, x1 + (-180 - x0)];
  if (x1 > 190) [x0, x1] = [x0 - (x1 - 190), 190];
  return [Math.max(-180, x0), Math.max(-75, y0), Math.min(190, x1), Math.min(80, y1)];
}

/** Diagonal aproximada de una caja en km (para escalar tolerancias). */
export function bboxDiagonalKm(b: BBox): number {
  return haversineKm([b[0], b[1]], [b[2], b[3]]);
}

export function featureOf(geometry: Geometry): Feature {
  return { type: 'Feature', geometry, properties: {} };
}

export function pointInBBox([x, y]: LngLat, b: BBox): boolean {
  return x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];
}

/** Rumbo inicial de a hacia b en grados (0 = norte). */
export function bearing(a: LngLat, b: LngLat): number {
  const toRad = Math.PI / 180;
  const φ1 = a[1] * toRad;
  const φ2 = b[1] * toRad;
  const Δλ = (b[0] - a[0]) * toRad;
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return ((Math.atan2(y, x) / toRad) + 360) % 360;
}

const POINTS = ['norte', 'noreste', 'este', 'sureste', 'sur', 'suroeste', 'oeste', 'noroeste'];
export function compassWord(deg: number): string {
  return POINTS[Math.round(deg / 45) % 8];
}
