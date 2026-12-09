// Geografía de Galicia: provincias, comarcas, concellos, cidades e vilas, ríos, rías, cabos,
// illas, praias, serras e espazos naturais.
import fs from 'node:fs';
import path from 'node:path';
import { ne, content, writeJSON, RAW } from '../lib/io.mjs';
import { toTopo, bboxOf, round, areaKm2, representativePoint, planarBbox, simplifyLine, joinLines, topoMerge } from '../lib/geo.mjs';
import { feature as topoFeature } from 'topojson-client';
import { municipalities } from './spain.mjs';

const GAL = ['15', '27', '32', '36'];
const norm = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

export function buildGalicia() {
  const cfg = content('galicia/galicia.json');
  const muni = municipalities();
  const warn = (m) => console.warn(`    ⚠ ${m}`);
  const out = {};
  const galGeoms = muni.geoms.filter((g) => GAL.includes(g.id.slice(0, 2)));
  const byName = new Map(galGeoms.map((g) => [norm(g.properties.name), g]));
  const findConcello = (name) => {
    const g = byName.get(norm(name));
    if (!g) warn(`concello no encontrado: ${name}`);
    return g;
  };
  const provName = (code) => cfg.provinces[code].name;

  // ------------------------------------------------ Comarcas (Decreto 65/1997)
  const comarcaOf = new Map();
  const comarcaFeatures = [];
  out['galicia-comarcas'] = cfg.comarcas.map((c) => {
    const geoms = c.concellos.map(findConcello).filter(Boolean);
    for (const g of geoms) {
      if (!comarcaOf.has(g.id)) comarcaOf.set(g.id, []);
      comarcaOf.get(g.id).push(c);
    }
    const geometry = topoMerge(muni.topo, geoms);
    comarcaFeatures.push({ type: 'Feature', id: c.id, properties: { id: c.id }, geometry });
    return {
      id: `comarca:${c.id}`,
      name: c.name,
      ...(c.aliases ? { aliases: c.aliases } : {}),
      tier: ['santiago', 'a-coruna', 'vigo', 'ourense', 'lugo', 'pontevedra', 'ferrol', 'salnes', 'morrazo', 'terra-cha', 'valdeorras', 'ribeiro', 'deza', 'bergantinos', 'barbanza', 'eume', 'fisterra'].includes(c.id) ? 1 : 2,
      continent: 'europa',
      continents: ['europa'],
      region: provName(c.province),
      countries: ['ESP'],
      point: representativePoint(geometry),
      bbox: bboxOf(geometry),
      shape: c.id,
      data: {
        province: provName(c.province),
        concellos: geoms.map((g) => g.properties.name),
        concellosCount: geoms.length,
        area: Math.round(areaKm2(geometry)),
        areaSource: 'calculada',
      },
      ...(c.note ? { note: c.note } : {}),
      src: ['xunta-comarcas', 'ign'],
    };
  });
  writeJSON('layers/galicia-comarcas.json', toTopo({ f: { type: 'FeatureCollection', features: comarcaFeatures } }, { keep: 0.7, quantization: 1e5 }));

  // ------------------------------------------------ Concellos (313)
  const popOf = (g) => {
    const prov = g.id.slice(0, 2);
    const table = cfg.population[prov];
    const v = table?.values[g.properties.name];
    return v ? { population: v, populationYear: table.year } : null;
  };
  const tier1 = new Set(cfg.towns['1']);
  const tier2 = new Set(cfg.towns['2']);
  const concelloFeatures = galGeoms.map((g) => ({ type: 'Feature', id: g.id, properties: { id: g.id }, geometry: topoFeature(muni.topo, g).geometry }));
  writeJSON('layers/galicia-concellos.json', toTopo({ f: { type: 'FeatureCollection', features: concelloFeatures } }, { keep: 0.7, quantization: 1e5 }));
  out['galicia-concellos'] = galGeoms.map((g) => {
    const f = concelloFeatures.find((x) => x.id === g.id);
    const pop = popOf(g);
    const comarcas = comarcaOf.get(g.id) ?? [];
    const name = g.properties.name;
    return {
      id: `concello:${g.id}`,
      name,
      tier: tier1.has(name) ? 1 : tier2.has(name) ? 2 : 3,
      continent: 'europa',
      continents: ['europa'],
      region: provName(g.id.slice(0, 2)),
      countries: ['ESP'],
      point: representativePoint(f.geometry),
      bbox: bboxOf(f.geometry),
      shape: g.id,
      data: {
        province: provName(g.id.slice(0, 2)),
        comarca: comarcas.map((c) => c.name).join(' / ') || null,
        comarcaId: comarcas[0] ? `comarca:${comarcas[0].id}` : null,
        ...(pop ?? {}),
        ...(pop ? { populationSource: 'ine' } : {}),
        area: Math.round(areaKm2(f.geometry) * 10) / 10,
        areaSource: 'calculada',
        vila: tier1.has(name) || tier2.has(name),
        capital: Object.values(cfg.provinces).some((p) => p.capital === name),
      },
      src: ['ign', ...(pop ? ['ine'] : [])],
    };
  });

  // ------------------------------------------------ Provincias
  out['galicia-provincias'] = Object.entries(cfg.provinces).map(([code, p]) => {
    const geoms = galGeoms.filter((g) => g.id.startsWith(code));
    const geometry = topoMerge(muni.topo, geoms);
    return {
      id: `provincia-gal:${code}`,
      name: p.name,
      ...(p.aliases ? { aliases: p.aliases } : {}),
      tier: 1,
      continent: 'europa',
      continents: ['europa'],
      countries: ['ESP'],
      point: representativePoint(geometry),
      bbox: bboxOf(geometry),
      shape: code,
      data: {
        capital: p.capital,
        concellosCount: geoms.length,
        comarcasCount: cfg.comarcas.filter((c) => c.province === code).length,
        area: Math.round(areaKm2(geometry)),
        areaSource: 'calculada',
      },
      src: ['ign'],
    };
  });
  const provFeatures = out['galicia-provincias'].map((p) => ({
    type: 'Feature',
    id: p.shape,
    properties: { id: p.shape },
    geometry: topoMerge(muni.topo, galGeoms.filter((g) => g.id.startsWith(p.shape))),
  }));
  writeJSON('layers/galicia-provincias.json', toTopo({ f: { type: 'FeatureCollection', features: provFeatures } }, { keep: 0.7, quantization: 1e5 }));

  // ------------------------------------------------ Elementos localizados por concellos
  const byConcellos = (prefix, spec, extraData = {}) => {
    const geoms = (spec.concellos ?? []).map(findConcello).filter(Boolean);
    const base = {
      id: `${prefix}:${spec.id}`,
      name: spec.name,
      ...(spec.aliases ? { aliases: spec.aliases } : {}),
      tier: spec.tier ?? 2,
      continent: 'europa',
      continents: ['europa'],
      countries: ['ESP'],
      ...(spec.note ? { note: spec.note } : {}),
      ...(spec.facts ? { facts: spec.facts } : {}),
      src: ['ign'],
    };
    if (!geoms.length) return { ...base, data: { ...extraData } };
    const geometry = topoMerge(muni.topo, geoms);
    const provs = [...new Set(geoms.map((g) => provName(g.id.slice(0, 2))))];
    return {
      ...base,
      region: provs[0],
      point: representativePoint(geometry),
      bbox: bboxOf(geometry),
      shape: geoms.map((g) => g.id),
      data: { concellos: geoms.map((g) => g.properties.name), province: provs.join(', '), ...extraData },
    };
  };

  // Geometrías opcionales añadidas por el usuario (p. ej. ríos del IET): data-raw/galicia/<capa>.geojson
  const extra = (name) => {
    const file = path.join(RAW, 'galicia', `${name}.geojson`);
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).features : [];
  };

  // Ríos: Miño y Sil con geometría de Natural Earth; el resto, por el concello de su desembocadura.
  const rivers10 = [...ne('ne_10m_rivers_lake_centerlines').features, ...ne('ne_10m_rivers_europe').features].filter((f) => f.geometry);
  const userRivers = extra('rios');
  const riverFeatures = [];
  out['galicia-rios'] = cfg.rivers.map((r) => {
    let feats = userRivers.filter((f) => norm(f.properties.name ?? f.properties.nome) === norm(r.name));
    if (!feats.length && r.ne) {
      feats = rivers10.filter((f) => r.ne.some((n) => norm(f.properties.name) === norm(n))).filter((f) => {
        const b = planarBbox(f.geometry);
        return b[0] > -10 && b[2] < -6 && b[1] > 41.5 && b[3] < 43.9;
      });
    }
    const item = byConcellos('rio-gal', r, {
      length: r.length ?? null,
      lengthSource: r.ls ?? null,
      mouth: r.mouth ?? null,
      source: r.source ?? null,
      provinces: (r.provinces ?? []).map(provName).join(', '),
    });
    if (feats.length) {
      const lines = feats.flatMap((f) => (f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates));
      const geometry = { type: 'MultiLineString', coordinates: joinLines(lines).map((l) => simplifyLine(l, 0.002)) };
      riverFeatures.push({ type: 'Feature', id: r.id, properties: { id: r.id }, geometry });
      const longest = geometry.coordinates.reduce((a, b) => (b.length > a.length ? b : a));
      const mid = longest[Math.floor(longest.length / 2)];
      item.line = r.id;
      item.point = [round(mid[0]), round(mid[1])];
      item.bbox = planarBbox(geometry);
    } else if (item.shape) {
      item.note = `En el mapa se resalta el concello de su desembocadura (${item.data.concellos.join(', ')}).`;
    }
    item.src = ['ign', ...(feats.length ? ['naturalearth'] : []), ...(r.ls ? [r.ls] : [])];
    return item;
  });
  writeJSON('layers/galicia-rios.json', toTopo({ f: { type: 'FeatureCollection', features: riverFeatures } }, { keep: 1, quantization: 1e5 }));

  out['galicia-rias'] = cfg.rias.map((r) => byConcellos('ria', r, { group: r.group, river: r.river ?? null }));
  out['galicia-cabos'] = cfg.capes.map((c) => byConcellos('cabo-gal', c));
  out['galicia-illas'] = cfg.islands.map((c) => byConcellos('illa', c));
  out['galicia-praias'] = cfg.beaches.map((c) => byConcellos('praia', c));
  out['galicia-serras'] = cfg.mountains.map((m) =>
    byConcellos('serra', m, { peak: m.peak ?? null, elevation: m.elevation ?? null, elevationSource: m.es ?? null }),
  );
  out['galicia-espazos'] = cfg.spaces.map((s) => byConcellos('espazo', s, { kind: s.kind }));
  return out;
}
