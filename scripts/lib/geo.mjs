// Utilidades geográficas para el pipeline de datos (Node).
import { geoArea, geoBounds, geoCentroid, geoContains, geoDistance, geoLength } from 'd3-geo';
import polylabel from 'polylabel';
import { topology } from 'topojson-server';
import { presimplify, simplify, quantile } from 'topojson-simplify';
import { merge as topoMerge } from 'topojson-client';

/** Radio medio de la Tierra (km), IUGG. */
export const EARTH_RADIUS_KM = 6371.0088;

export const round = (n, d = 4) => Math.round(n * 10 ** d) / 10 ** d;

/** Recorre todas las coordenadas [lon, lat] de una geometría. */
export function eachCoord(geometry, fn) {
  const walk = (c) => {
    if (typeof c[0] === 'number') fn(c);
    else c.forEach(walk);
  };
  if (!geometry) return;
  if (geometry.type === 'GeometryCollection') geometry.geometries.forEach((g) => eachCoord(g, fn));
  else walk(geometry.coordinates);
}

/** Polígonos (anillos) de una geometría Polygon/MultiPolygon como lista de Polygon. */
export function polygonsOf(geometry) {
  if (!geometry) return [];
  if (geometry.type === 'Polygon') return [geometry.coordinates];
  if (geometry.type === 'MultiPolygon') return geometry.coordinates;
  if (geometry.type === 'GeometryCollection') return geometry.geometries.flatMap(polygonsOf);
  return [];
}

/**
 * d3-geo interpreta los anillos exteriores en sentido horario; GeoJSON (RFC 7946) usa el
 * antihorario. Devuelve una copia con la orientación que espera d3.
 */
export function rewindForD3(geometry) {
  const fixPolygon = (rings) => {
    const area = geoArea({ type: 'Polygon', coordinates: [rings[0]] });
    if (area > 2 * Math.PI) return rings.map((r) => [...r].reverse());
    return rings;
  };
  if (geometry.type === 'Polygon') return { type: 'Polygon', coordinates: fixPolygon(geometry.coordinates) };
  if (geometry.type === 'MultiPolygon') return { type: 'MultiPolygon', coordinates: geometry.coordinates.map(fixPolygon) };
  return geometry;
}

/** Devuelve la orientación RFC 7946 (exterior antihorario), la que espera MapLibre/GeoJSON. */
export function rewindRFC(geometry) {
  const d3g = rewindForD3(geometry);
  const flip = (rings) => rings.map((r) => [...r].reverse());
  if (d3g.type === 'Polygon') return { type: 'Polygon', coordinates: flip(d3g.coordinates) };
  if (d3g.type === 'MultiPolygon') return { type: 'MultiPolygon', coordinates: d3g.coordinates.map(flip) };
  return geometry;
}

/** Superficie geodésica aproximada en km² (esfera de radio medio). */
export function areaKm2(geometry) {
  return geoArea({ type: 'Feature', geometry: rewindForD3(geometry), properties: {} }) * EARTH_RADIUS_KM ** 2;
}

export function bboxOf(geometry) {
  const b = geoBounds({ type: 'Feature', geometry: geometry.type.includes('Polygon') ? rewindForD3(geometry) : geometry, properties: {} });
  return b ? [round(b[0][0], 3), round(b[0][1], 3), round(b[1][0], 3), round(b[1][1], 3)] : null;
}

/** Caja planaria simple (sin tener en cuenta el antimeridiano). */
export function planarBbox(geometry) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  eachCoord(geometry, ([x, y]) => {
    if (x < b[0]) b[0] = x;
    if (y < b[1]) b[1] = y;
    if (x > b[2]) b[2] = x;
    if (y > b[3]) b[3] = y;
  });
  return b.map((v) => round(v, 3));
}

export function containsPoint(geometry, point) {
  return geoContains({ type: 'Feature', geometry: rewindForD3(geometry), properties: {} }, point);
}

/** Punto representativo dentro del polígono (polo de inaccesibilidad del mayor polígono). */
export function representativePoint(geometry) {
  const polys = polygonsOf(geometry);
  if (!polys.length) {
    const c = geoCentroid({ type: 'Feature', geometry, properties: {} });
    return [round(c[0]), round(c[1])];
  }
  let best = polys[0];
  let bestArea = -1;
  for (const p of polys) {
    const a = areaKm2({ type: 'Polygon', coordinates: p });
    if (a > bestArea) {
      bestArea = a;
      best = p;
    }
  }
  const pt = polylabel(best, 0.01);
  return [round(pt[0]), round(pt[1])];
}

export function distanceKm(a, b) {
  return geoDistance(a, b) * EARTH_RADIUS_KM;
}

export function lengthKm(geometry) {
  return geoLength({ type: 'Feature', geometry, properties: {} }) * EARTH_RADIUS_KM;
}

/** Douglas-Peucker planario sobre una línea [[lon,lat],...]. */
export function simplifyLine(points, tolerance) {
  if (points.length <= 2) return points;
  const sqTol = tolerance * tolerance;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  const segDist = (p, a, b) => {
    let [x, y] = a;
    let dx = b[0] - x;
    let dy = b[1] - y;
    if (dx !== 0 || dy !== 0) {
      const t = ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy);
      if (t > 1) {
        x = b[0];
        y = b[1];
      } else if (t > 0) {
        x += dx * t;
        y += dy * t;
      }
    }
    dx = p[0] - x;
    dy = p[1] - y;
    return dx * dx + dy * dy;
  };
  while (stack.length) {
    const [first, last] = stack.pop();
    let maxD = 0;
    let idx = -1;
    for (let i = first + 1; i < last; i++) {
      const d = segDist(points[i], points[first], points[last]);
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (maxD > sqTol && idx > 0) {
      keep[idx] = 1;
      stack.push([first, idx], [idx, last]);
    }
  }
  return points.filter((_, i) => keep[i]).map(([x, y]) => [round(x), round(y)]);
}

/** Une segmentos de línea que se tocan por sus extremos (para recomponer ríos). */
export function joinLines(lines, eps = 1e-4) {
  const segs = lines.map((l) => [...l]);
  const same = (a, b) => Math.abs(a[0] - b[0]) < eps && Math.abs(a[1] - b[1]) < eps;
  let changed = true;
  while (changed) {
    changed = false;
    outer: for (let i = 0; i < segs.length; i++) {
      for (let j = i + 1; j < segs.length; j++) {
        const a = segs[i];
        const b = segs[j];
        let merged = null;
        if (same(a[a.length - 1], b[0])) merged = [...a, ...b.slice(1)];
        else if (same(b[b.length - 1], a[0])) merged = [...b, ...a.slice(1)];
        else if (same(a[0], b[0])) merged = [...[...a].reverse(), ...b.slice(1)];
        else if (same(a[a.length - 1], b[b.length - 1])) merged = [...a, ...[...b].reverse().slice(1)];
        if (merged) {
          segs[i] = merged;
          segs.splice(j, 1);
          changed = true;
          break outer;
        }
      }
    }
  }
  return segs;
}

/**
 * Crea un TopoJSON simplificado a partir de un FeatureCollection.
 * `keep` es la fracción de puntos que se conserva (cuantil de importancia).
 */
export function toTopo(objects, { keep = 0.25, quantization = 1e5 } = {}) {
  let topo = topology(objects, quantization);
  if (keep < 1) {
    topo = presimplify(topo);
    const minWeight = quantile(topo, keep);
    topo = simplify(topo, minWeight);
  }
  return topo;
}

export { topoMerge, geoCentroid };
