// Geografía física del mundo: ríos, montes, cordilleras, mares, golfos, estrechos, cabos,
// desiertos, lagos, islas, archipiélagos, penínsulas, volcanes y cascadas.
import { ne, content, writeJSON } from '../lib/io.mjs';
import {
  toTopo,
  bboxOf,
  planarBbox,
  round,
  areaKm2,
  representativePoint,
  simplifyLine,
  joinLines,
  lengthKm,
  containsPoint,
  polygonsOf,
  topoMerge,
} from '../lib/geo.mjs';
import polylabel from 'polylabel';

const norm = (s) => String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

const CONTINENT_TEXT = {
  mundo: 'el mundo',
  asia: 'Asia',
  africa: 'África',
  europa: 'Europa',
  america: 'América',
  'america-norte': 'América del Norte',
  'america-sur': 'América del Sur',
  oceania: 'Oceanía',
  antartida: 'la Antártida',
};

export function makeHelpers(countries) {
  const byCode = new Map(countries.map((c) => [c.shape, c]));
  const continentsOf = (codes, fallback) => {
    const set = [];
    for (const code of codes ?? []) {
      const c = byCode.get(code);
      for (const k of c?.continents ?? []) if (!set.includes(k)) set.push(k);
    }
    if (!set.length && fallback) set.push(fallback);
    return set;
  };
  const primaryContinent = (codes, fallback) => {
    for (const code of codes ?? []) {
      const c = byCode.get(code);
      if (c?.continent) return c.continent;
    }
    return fallback;
  };
  const countryName = (code) => byCode.get(code)?.name ?? code;
  return { byCode, continentsOf, primaryContinent, countryName };
}

function warn(msg) {
  console.warn(`    ⚠ ${msg}`);
}

/** Índice de entidades por nombre en varias propiedades. */
function indexBy(features, keys) {
  const idx = new Map();
  for (const f of features) {
    for (const k of keys) {
      const v = norm(f.properties[k]);
      if (!v) continue;
      if (!idx.has(v)) idx.set(v, []);
      if (!idx.get(v).includes(f)) idx.get(v).push(f);
    }
  }
  return idx;
}

function baseItem(prefix, spec, h, extra = {}) {
  const countries = spec.countries ?? [];
  return {
    id: `${prefix}:${spec.id}`,
    name: spec.name,
    ...(spec.aliases ? { aliases: spec.aliases } : {}),
    tier: spec.tier ?? 2,
    continent: h.primaryContinent(countries, spec.continent),
    continents: h.continentsOf(countries, spec.continent),
    countries,
    ...extra,
    ...(spec.note ? { note: spec.note } : {}),
    ...(spec.facts?.length ? { facts: spec.facts } : {}),
  };
}

// ---------------------------------------------------------------- Ríos
function buildRivers(h) {
  const cfg = content('world/rivers.json');
  const main = ne('ne_10m_rivers_lake_centerlines').features.filter((f) => f.geometry);
  const sup = [...ne('ne_10m_rivers_europe').features, ...ne('ne_10m_rivers_north_america').features].filter((f) => f.geometry);
  const idxMain = indexBy(main, ['name', 'name_en']);
  const idxSup = indexBy(sup, ['name', 'name_en']);
  const features = [];
  const items = [];
  for (const spec of cfg.rivers) {
    let feats = [];
    for (const n of spec.ne) {
      const found = idxMain.get(norm(n)) ?? idxSup.get(norm(n)) ?? [];
      feats.push(...found);
    }
    if (spec.bbox) {
      const [w, s, e, nn] = spec.bbox;
      feats = feats.filter((f) => {
        const b = planarBbox(f.geometry);
        const cx = (b[0] + b[2]) / 2;
        const cy = (b[1] + b[3]) / 2;
        return cx >= w && cx <= e && cy >= s && cy <= nn;
      });
    }
    if (!feats.length) {
      warn(`río sin geometría: ${spec.name}`);
      continue;
    }
    const lines = [];
    for (const f of feats) {
      if (f.geometry.type === 'LineString') lines.push(f.geometry.coordinates);
      else if (f.geometry.type === 'MultiLineString') lines.push(...f.geometry.coordinates);
    }
    const joined = joinLines(lines);
    const tol = (spec.length ?? 1000) > 2500 ? 0.02 : 0.008;
    const simplified = joined.map((l) => simplifyLine(l, tol)).filter((l) => l.length > 1);
    const geometry = { type: 'MultiLineString', coordinates: simplified };
    // Punto representativo: el vértice central del tramo más largo.
    const longest = simplified.reduce((a, b) => (lengthKm({ type: 'LineString', coordinates: b }) > lengthKm({ type: 'LineString', coordinates: a }) ? b : a));
    const mid = longest[Math.floor(longest.length / 2)];
    features.push({ type: 'Feature', id: spec.id, properties: { id: spec.id }, geometry });
    items.push(
      baseItem('rio', spec, h, {
        point: [round(mid[0]), round(mid[1])],
        bbox: planarBbox(geometry),
        shape: spec.id,
        data: {
          length: spec.length ?? null,
          lengthSource: spec.ls ?? null,
          lengthNote: spec.lengthNote ?? null,
          source: spec.source ?? null,
          mouth: spec.mouth ?? null,
          countriesList: spec.countries.map((c) => `pais:${c}`),
          cities: spec.cities ?? [],
        },
        src: ['naturalearth', spec.ls].filter(Boolean),
      }),
    );
  }
  writeJSON('layers/mundo-rios.json', toTopo({ f: { type: 'FeatureCollection', features } }, { keep: 1, quantization: 1e5 }));
  return { items, lengthSources: cfg.lengthSources };
}

// ---------------------------------------------------------------- Polígonos con nombre
function polygonLayer(layerId, prefix, specs, sourceFeatures, h, { keep = 0.3, nameKeys, filter, extraData } = {}) {
  const idx = indexBy(sourceFeatures.filter((f) => !filter || filter(f)), nameKeys);
  const features = [];
  const items = [];
  for (const spec of specs) {
    const names = Array.isArray(spec.ne) ? spec.ne : [spec.ne];
    let feats = names.flatMap((n) => idx.get(norm(n)) ?? []);
    if (spec.neRegion) feats = feats.filter((f) => (f.properties.REGION ?? f.properties.region) === spec.neRegion);
    if (spec.cls) feats = feats.filter((f) => (f.properties.FEATURECLA ?? f.properties.featurecla) === spec.cls);
    if (!feats.length) {
      warn(`${prefix} sin geometría: ${spec.name} (${names.join(', ')})`);
      continue;
    }
    const polys = feats.flatMap((f) => polygonsOf(f.geometry));
    const geometry = { type: 'MultiPolygon', coordinates: polys };
    features.push({ type: 'Feature', id: spec.id, properties: { id: spec.id }, geometry });
    items.push(
      baseItem(prefix, spec, h, {
        point: representativePoint(geometry),
        bbox: bboxOf(geometry),
        shape: spec.id,
        data: { ...(spec.kind ? { kind: spec.kind } : {}), ...(extraData ? extraData(spec, geometry) : {}) },
        src: ['naturalearth'],
      }),
    );
  }
  writeJSON(`layers/${layerId}.json`, toTopo({ f: { type: 'FeatureCollection', features } }, { keep, quantization: 1e5 }));
  return items;
}

// ---------------------------------------------------------------- Islas (geometría real de costa)
function islandLayer(layerId, prefix, specs, labelPolys, h, landPolys) {
  const idx = indexBy(labelPolys, ['NAME', 'NAME_EN', 'NAME_ES']);
  const features = [];
  const items = [];
  for (const spec of specs) {
    const label = (idx.get(norm(spec.ne)) ?? [])[0];
    if (!label) {
      warn(`${prefix} sin polígono de referencia: ${spec.name} (${spec.ne})`);
      continue;
    }
    const lb = planarBbox(label.geometry);
    const parts = [];
    for (const lp of landPolys) {
      const b = lp.bbox;
      if (b[2] < lb[0] || b[0] > lb[2] || b[3] < lb[1] || b[1] > lb[3]) continue;
      if (containsPoint(label.geometry, lp.point)) parts.push(lp.rings);
    }
    const geometry = parts.length ? { type: 'MultiPolygon', coordinates: parts } : label.geometry;
    features.push({ type: 'Feature', id: spec.id, properties: { id: spec.id }, geometry });
    const computed = Math.round(areaKm2(geometry));
    items.push(
      baseItem(prefix, spec, h, {
        point: representativePoint(geometry),
        bbox: bboxOf(geometry),
        shape: spec.id,
        data: {
          area: spec.area ?? (parts.length ? computed : null),
          areaSource: spec.area ? 'wp-islas' : parts.length ? 'calculada' : null,
        },
        src: ['naturalearth', spec.area ? 'wp-islas' : 'calculada'],
      }),
    );
  }
  writeJSON(`layers/${layerId}.json`, toTopo({ f: { type: 'FeatureCollection', features } }, { keep: 0.25, quantization: 1e5 }));
  return items;
}

function prepareLand() {
  const land = [...ne('ne_10m_land').features, ...ne('ne_10m_minor_islands').features];
  const out = [];
  for (const f of land) {
    for (const rings of polygonsOf(f.geometry)) {
      const b = planarBbox({ type: 'Polygon', coordinates: rings });
      const p = polylabel(rings, 0.01);
      out.push({ rings, bbox: b, point: [p[0], p[1]] });
    }
  }
  return out;
}

// ---------------------------------------------------------------- Puntos con nombre
function pointItems(prefix, specs, points, h, { nameKeys, lon, lat, filter, extraData } = {}) {
  const idx = indexBy(points.filter((f) => !filter || filter(f)), nameKeys);
  const items = [];
  for (const spec of specs) {
    let coords = null;
    let p = null;
    if (spec.lat != null) coords = [spec.lon, spec.lat];
    else {
      let cands = idx.get(norm(spec.ne)) ?? [];
      if (spec.neRegion) cands = cands.filter((f) => f.properties.region === spec.neRegion);
      p = cands[0]?.properties;
      if (p) coords = [p[lon], p[lat]];
    }
    if (!coords) {
      warn(`${prefix} sin coordenadas: ${spec.name} (${spec.ne})`);
      continue;
    }
    items.push(
      baseItem(prefix, spec, h, {
        point: [round(coords[0]), round(coords[1])],
        data: extraData ? extraData(spec, p) : {},
        src: [spec.lat != null ? spec.es ?? 'naturalearth' : 'naturalearth'],
      }),
    );
  }
  return items;
}

export function buildWorldPhysical(countries) {
  const h = makeHelpers(countries);
  const cfg = content('world/physical.json');
  const out = {};

  const rivers = buildRivers(h);
  out['rios-mundo'] = rivers.items;

  // Cordilleras
  const regionsPolys = ne('ne_10m_geography_regions_polys').features;
  const ranges = polygonLayer('mundo-cordilleras', 'cordillera', cfg.ranges, regionsPolys, h, {
    keep: 0.5,
    nameKeys: ['NAME'],
    filter: (f) => f.properties.FEATURECLA === 'Range/mtn',
  });

  // Montes y picos
  const elev = ne('ne_10m_geography_regions_elevation_points').features;
  const rangeName = new Map(cfg.ranges.map((r) => [r.id, r.name]));
  const peakData = (spec, p) => ({
    elevation: spec.elev ?? p?.elevation ?? null,
    elevationSource: spec.elev ? spec.es ?? 'naturalearth' : 'naturalearth',
    type: spec.volcano ? 'volcán' : 'montaña',
    range: spec.range ? rangeName.get(spec.range) ?? null : null,
    rangeId: spec.range ? `cordillera:${spec.range}` : null,
    highestOf: (spec.highestOf ?? []).map((k) => CONTINENT_TEXT[k] ?? k),
    highestIn: (spec.highestIn ?? []).map((c) => h.countryName(c)),
    countriesList: (spec.countries ?? []).map((c) => `pais:${c}`),
  });
  const peaks = pointItems('monte', cfg.peaks, elev, h, { nameKeys: ['name'], lon: 'long_x', lat: 'lat_y', extraData: peakData });
  out['montes-mundo'] = peaks;
  // Cumbre más alta de cada cordillera (entre los montes del catálogo).
  for (const r of ranges) {
    const members = peaks.filter((p) => p.data.rangeId === r.id).sort((a, b) => b.data.elevation - a.data.elevation);
    r.data.highest = members[0]?.name ?? null;
    r.data.highestElevation = members[0]?.data.elevation ?? null;
    r.data.peaks = members.map((p) => p.id);
  }
  out.cordilleras = ranges;
  out.volcanes = peaks
    .filter((p) => p.data.type === 'volcán')
    .map((p) => ({ ...p, id: p.id.replace('monte:', 'volcan:') }));

  // Mares, golfos y estrechos
  const marine = ne('ne_10m_geography_marine_polys').features;
  out.mares = polygonLayer('mundo-mares', 'mar', cfg.seas, marine, h, { keep: 0.12, nameKeys: ['name'] });
  out.golfos = polygonLayer('mundo-golfos', 'golfo', cfg.gulfs, marine, h, { keep: 0.3, nameKeys: ['name'] });
  out.estrechos = polygonLayer('mundo-estrechos', 'estrecho', cfg.straits, marine, h, { keep: 0.5, nameKeys: ['name'] });

  // Cabos y cascadas
  const regionPoints = ne('ne_10m_geography_regions_points').features;
  out.cabos = pointItems('cabo', cfg.capes, regionPoints, h, {
    nameKeys: ['name'],
    lon: 'long_x',
    lat: 'lat_y',
    filter: (f) => f.properties.featurecla === 'cape',
    extraData: (spec) => ({ countriesList: (spec.countries ?? []).map((c) => `pais:${c}`) }),
  });
  out.cascadas = pointItems('cascada', cfg.waterfalls, regionPoints, h, {
    nameKeys: ['name'],
    lon: 'long_x',
    lat: 'lat_y',
    filter: (f) => f.properties.featurecla === 'waterfall',
    extraData: (spec) => ({ river: spec.river ?? null, countriesList: (spec.countries ?? []).map((c) => `pais:${c}`) }),
  });

  // Desiertos y penínsulas
  out.desiertos = polygonLayer('mundo-desiertos', 'desierto', cfg.deserts, regionsPolys, h, {
    keep: 0.5,
    nameKeys: ['NAME', 'NAME_EN', 'NAME_ES'],
    filter: (f) => f.properties.FEATURECLA === 'Desert',
  });
  out.peninsulas = polygonLayer('mundo-peninsulas', 'peninsula', cfg.peninsulas, regionsPolys, h, {
    keep: 0.5,
    nameKeys: ['NAME', 'NAME_EN', 'NAME_ES'],
    filter: (f) => ['Pen/cape', 'Peninsula', 'Plateau', 'Isthmus'].includes(f.properties.FEATURECLA),
  });

  // Lagos (superficie calculada sobre la geometría de Natural Earth)
  out.lagos = polygonLayer('mundo-lagos', 'lago', cfg.lakes, ne('ne_10m_lakes').features, h, {
    keep: 0.35,
    nameKeys: ['name', 'name_en'],
    extraData: (_spec, geometry) => ({ area: Math.round(areaKm2(geometry) / 10) * 10, areaSource: 'calculada' }),
  });

  // Islas y archipiélagos: costa real (tierras de Natural Earth dentro del área de la isla)
  const land = prepareLand();
  out.islas = islandLayer(
    'mundo-islas',
    'isla',
    cfg.islands,
    regionsPolys.filter((f) => f.properties.FEATURECLA === 'Island' || f.properties.FEATURECLA === 'Island group'),
    h,
    land,
  );
  out.archipielagos = islandLayer(
    'mundo-archipielagos',
    'archipielago',
    cfg.archipelagos,
    regionsPolys.filter((f) => f.properties.FEATURECLA === 'Island group' || f.properties.FEATURECLA === 'Island'),
    h,
    land,
  );

  return out;
}
