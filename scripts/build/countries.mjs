// Países, capitales y continentes del mundo.
import path from 'node:path';
import { ne, content, pkg, readCSV, RAW, writeJSON } from '../lib/io.mjs';
import { toTopo, topoMerge, bboxOf, round, areaKm2, representativePoint } from '../lib/geo.mjs';

const REGION_ES = {
  'Northern Africa': 'Norte de África',
  'Western Africa': 'África occidental',
  'Middle Africa': 'África central',
  'Eastern Africa': 'África oriental',
  'Southern Africa': 'África austral',
  'North America': 'América del Norte',
  'Central America': 'América Central',
  Caribbean: 'Caribe',
  'South America': 'América del Sur',
  'Eastern Asia': 'Asia oriental',
  'South-Eastern Asia': 'Sudeste asiático',
  'Southern Asia': 'Asia meridional',
  'Central Asia': 'Asia central',
  'Western Asia': 'Asia occidental',
  'Northern Europe': 'Europa del Norte',
  'Western Europe': 'Europa occidental',
  'Southern Europe': 'Europa del Sur',
  'Eastern Europe': 'Europa oriental',
  'Central Europe': 'Europa central',
  'Southeast Europe': 'Europa del Sudeste',
  'Australia and New Zealand': 'Australia y Nueva Zelanda',
  Melanesia: 'Melanesia',
  Micronesia: 'Micronesia',
  Polynesia: 'Polinesia',
};

const CONTINENT_ES = {
  Africa: 'africa',
  Americas: 'america',
  Asia: 'asia',
  Europe: 'europa',
  Oceania: 'oceania',
  Antarctic: 'antartida',
};

export const CONTINENT_NAMES = {
  africa: 'África',
  america: 'América',
  asia: 'Asia',
  europa: 'Europa',
  oceania: 'Oceanía',
  antartida: 'Antártida',
};

function worldBankPopulation() {
  const rows = readCSV(path.join(RAW, 'worldbank', 'population.csv'));
  const byCode = new Map();
  for (const r of rows) {
    const year = Number(r.Year);
    const value = Number(r.Value);
    if (!value) continue;
    const prev = byCode.get(r['Country Code']);
    if (!prev || year > prev.year) byCode.set(r['Country Code'], { year, value });
  }
  return byCode;
}

export function buildCountries() {
  const cfg = content('world/countries.json');
  const src = ne('ne_50m_admin_0_countries');
  const places = ne('ne_10m_populated_places');
  const mledoze = pkg('world-countries/countries.json');
  const mByCode = new Map(mledoze.map((c) => [c.cca3, c]));
  const wb = worldBankPopulation();

  const codeOf = (p) => {
    if (cfg.codeAliases[p.ADM0_A3]) return cfg.codeAliases[p.ADM0_A3];
    return p.ISO_A3 && p.ISO_A3 !== '-99' ? p.ISO_A3 : p.ADM0_A3;
  };

  // 1) Topología con todas las piezas para poder fusionar (Chipre, Somalia).
  const raw = {
    type: 'FeatureCollection',
    features: src.features.map((f) => ({
      type: 'Feature',
      properties: { code: codeOf(f.properties), ne: f.properties.ADM0_A3 },
      geometry: f.geometry,
    })),
  };
  const fullTopo = toTopo({ all: raw }, { keep: 1, quantization: 1e6 });
  const groups = new Map();
  fullTopo.objects.all.geometries.forEach((g) => {
    const code = g.properties.code;
    if (!groups.has(code)) groups.set(code, []);
    groups.get(code).push(g);
  });

  const neByCode = new Map();
  for (const f of src.features) {
    const code = codeOf(f.properties);
    if (cfg.mergeInto[f.properties.ADM0_A3]) continue; // piezas fusionadas: el principal manda
    neByCode.set(code, f.properties);
  }

  const features = [];
  const items = [];
  const capitals = [];
  const excluded = new Set(cfg.excludeFromGame);
  const tier1 = new Set(cfg.tiers['1']);
  const tier3 = new Set(cfg.tiers['3']);

  for (const [code, geoms] of groups) {
    const p = neByCode.get(code);
    if (!p) continue;
    const geometry = topoMerge(fullTopo, geoms);
    const playable = !excluded.has(code);
    features.push({ type: 'Feature', id: code, properties: { id: code, g: playable ? 1 : 0 }, geometry });
    if (!playable) continue;

    const m = mByCode.get(cfg.mledozeCodes[code] ?? code);
    const override = cfg.names[code] ?? {};
    const sovereign =
      code === 'ISR' ||
      (['Sovereign country', 'Country', 'Sovereignty'].includes(p.TYPE) && !['GRL', 'HKG', 'MAC', 'ABW', 'CUW', 'FRO', 'PRI'].includes(code));
    const name = override.name ?? p.NAME_ES ?? p.NAME;
    const status = ['XKX', 'TWN', 'ESH'].includes(code)
      ? 'disputado'
      : sovereign || code === 'PSE'
        ? 'estado'
        : 'territorio';

    const continentPrimary = m ? CONTINENT_ES[m.region] : p.CONTINENT === 'Antarctica' ? 'antartida' : null;
    const continents = cfg.continents[code] ?? (continentPrimary ? [continentPrimary] : []);
    const region = m ? REGION_ES[m.subregion] ?? m.subregion : undefined;

    const wbPop = wb.get(code === 'XKX' ? 'XKX' : code);
    const population = wbPop ? wbPop.value : p.POP_EST || null;
    const populationYear = wbPop ? wbPop.year : p.POP_YEAR || null;
    const populationSource = wbPop ? 'worldbank' : 'naturalearth';

    let tier = 2;
    if (tier1.has(code)) tier = 1;
    else if (tier3.has(code) || status === 'territorio') tier = 3;

    const point = [round(p.LABEL_X), round(p.LABEL_Y)];
    const neighbors = (m?.borders ?? [])
      .map((b) => (b === 'UNK' ? 'XKX' : b))
      .filter((b) => groups.has(b) && !excluded.has(b));

    const capCfg = cfg.capitals[code] ?? {};
    const parent = status === 'territorio' ? (p.SOVEREIGNT !== p.ADMIN ? p.SOVEREIGNT : null) : null;

    // Capital: nombre en español y coordenadas de Natural Earth.
    let capPlace = null;
    const neCountry = capCfg.neCountry ?? p.ADM0_A3;
    if (capCfg.ne) {
      capPlace = places.features.find((f) => f.properties.NAME === capCfg.ne && (f.properties.ADM0_A3 === neCountry || f.properties.SOV_A3 === p.SOV_A3))?.properties;
    }
    if (!capPlace && !capCfg.noPoint) {
      const candidates = places.features
        .map((f) => f.properties)
        .filter((q) => (q.ADM0_A3 === p.ADM0_A3 || q.ADM0_A3 === code) && (q.FEATURECLA === 'Admin-0 capital' || (status !== 'estado' && q.FEATURECLA === 'Admin-0 region capital')));
      candidates.sort((a, b) => (a.FEATURECLA === 'Admin-0 capital' ? -1 : 1) - (b.FEATURECLA === 'Admin-0 capital' ? -1 : 1) || b.POP_MAX - a.POP_MAX);
      capPlace = candidates[0] ?? null;
    }
    const capitalName = capCfg.name ?? capPlace?.NAME_ES ?? capPlace?.NAME ?? null;

    const item = {
      id: `pais:${code}`,
      name,
      ...(override.aliases ? { aliases: override.aliases } : {}),
      tier,
      continent: continents[0],
      continents,
      ...(region ? { region } : {}),
      countries: [code],
      point,
      bbox: bboxOf(geometry),
      shape: code,
      data: {
        capital: capitalName,
        population,
        populationYear,
        populationSource,
        area: m?.area ?? round(areaKm2(geometry), 0),
        areaSource: m?.area ? 'mledoze' : 'calculada',
        status,
        ...(parent ? { parent } : {}),
        neighbors: neighbors.map((n) => `pais:${n}`),
        landlocked: m?.landlocked ?? false,
      },
      src: ['naturalearth', 'mledoze', wbPop ? 'worldbank' : 'naturalearth'],
    };
    items.push(item);

    if (capitalName && (status === 'estado' || status === 'disputado')) {
      const cap = {
        id: `capital:${code}`,
        name: capitalName,
        ...(capCfg.aliases ? { aliases: capCfg.aliases } : {}),
        tier,
        continent: continents[0],
        continents,
        ...(region ? { region } : {}),
        countries: [code],
        ...(capPlace && !capCfg.noPoint ? { point: [round(capPlace.LONGITUDE), round(capPlace.LATITUDE)] } : {}),
        data: {
          country: name,
          countryId: `pais:${code}`,
          ...(capCfg.other ? { otherCapitals: capCfg.other } : {}),
        },
        ...(capCfg.note ? { note: capCfg.note } : {}),
        src: ['naturalearth', 'rae'],
      };
      capitals.push(cap);
    }
  }

  // 2) Capa final simplificada.
  const layer = toTopo({ paises: { type: 'FeatureCollection', features } }, { keep: 0.45, quantization: 1e5 });
  const layerInfo = writeJSON('layers/mundo-paises.json', layer);

  // 3) Continentes: fusión de países por continente principal. Rusia se divide en su parte
  //    europea y asiática con los distritos federales de Natural Earth admin-1 (los Urales,
  //    Siberia y Extremo Oriente son Asia).
  const contCfg = content('world/continents.json');
  const byCont = new Map();
  for (const it of items) {
    if (!it.continent || it.shape === 'RUS') continue;
    const g = layer.objects.paises.geometries.find((x) => x.id === it.shape);
    if (!byCont.has(it.continent)) byCont.set(it.continent, []);
    byCont.get(it.continent).push(g);
  }
  const antarctica = layer.objects.paises.geometries.find((x) => x.id === 'ATA');
  if (antarctica) byCont.set('antartida', [antarctica]);
  const admin1 = ne('ne_10m_admin_1_states_provinces');
  const ruParts = { europa: [], asia: [] };
  for (const f of admin1.features) {
    if (f.properties.adm0_a3 !== 'RUS') continue;
    const part = ['Siberian', 'Far Eastern', 'Urals'].includes(f.properties.region) ? 'asia' : 'europa';
    ruParts[part].push({ type: 'Feature', properties: {}, geometry: f.geometry });
  }
  const ruTopo = toTopo(
    { eu: { type: 'FeatureCollection', features: ruParts.europa }, as: { type: 'FeatureCollection', features: ruParts.asia } },
    { keep: 0.08, quantization: 1e5 },
  );
  const ruGeom = {
    europa: topoMerge(ruTopo, ruTopo.objects.eu.geometries),
    asia: topoMerge(ruTopo, ruTopo.objects.as.geometries),
  };
  const contFeatures = [];
  for (const [cont, geoms] of byCont) {
    const merged = topoMerge(layer, geoms);
    if (ruGeom[cont]) merged.coordinates.push(...ruGeom[cont].coordinates);
    contFeatures.push({ type: 'Feature', id: cont, properties: { id: cont }, geometry: merged });
  }
  const contLayer = toTopo({ continentes: { type: 'FeatureCollection', features: contFeatures } }, { keep: 0.35, quantization: 1e5 });
  writeJSON('layers/mundo-continentes.json', contLayer);

  const statesOnly = items.filter((i) => i.data.status === 'estado');
  const continentItems = [...byCont.keys()].map((cont) => {
    const members = statesOnly.filter((i) => i.continents.includes(cont));
    const primary = statesOnly.filter((i) => i.continent === cont);
    const feature = contFeatures.find((f) => f.id === cont);
    const population = primary.reduce((s, i) => s + (i.data.population ?? 0), 0);
    return {
      id: `continente:${cont}`,
      name: CONTINENT_NAMES[cont],
      tier: 1,
      continent: cont,
      continents: [cont],
      point: representativePoint(feature.geometry),
      bbox: bboxOf(feature.geometry),
      shape: cont,
      data: {
        countriesCount: primary.length,
        countries: members.map((i) => i.id),
        population: population || 0,
        populationYear: 2025,
        area: contCfg.areas[cont],
      },
      facts: contCfg.facts[cont] ?? [],
      src: ['naturalearth', 'worldbank', contCfg.source],
    };
  });

  return { items, capitals, continentItems, layerInfo };
}
