// Geografía de España: comunidades, provincias, capitales, ciudades, ríos, montes, sistemas,
// costas, cabos, islas y parques nacionales.
import path from 'node:path';
import { ne, content, pkg, writeJSON, readCSV, RAW } from '../lib/io.mjs';
import { toTopo, bboxOf, round, areaKm2, representativePoint, planarBbox, simplifyLine, joinLines, topoMerge } from '../lib/geo.mjs';
import { feature as topoFeature } from 'topojson-client';

const norm = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/** Índice de municipios de es-atlas: por código INE y por (nombre, provincia). */
export function municipalities() {
  const topo = pkg('es-atlas/es/municipalities.json');
  const geoms = topo.objects.municipalities.geometries;
  const byName = new Map();
  for (const g of geoms) {
    const names = String(g.properties.name).split('/');
    for (const n of [g.properties.name, ...names]) byName.set(`${norm(n)}|${g.id.slice(0, 2)}`, g);
  }
  const find = (name, prov) => byName.get(`${norm(name)}|${prov}`) ?? null;
  return { topo, geoms, find };
}

export function buildSpain(ctx) {
  const admin = content('spain/admin.json');
  const phys = content('spain/physical.json');
  const ccaaTopo = pkg('es-atlas/es/autonomous_regions.json');
  const provTopo = pkg('es-atlas/es/provinces.json');
  const muni = municipalities();
  const nePlaces = ne('ne_10m_populated_places').features.map((f) => f.properties).filter((p) => p.ADM0_A3 === 'ESP');
  const out = {};
  const warn = (m) => console.warn(`    ⚠ ${m}`);

  // Punto de una ciudad: Natural Earth si existe; si no, el punto representativo del término municipal.
  const muniFeature = (g) => topoFeature(muni.topo, g);
  const cityPoint = (muniName, prov, label) => {
    const g = muni.find(muniName, prov);
    const nePlace = nePlaces.find((p) => norm(p.NAME_ES) === norm(label ?? muniName) || norm(p.NAME) === norm(label ?? muniName));
    if (nePlace) return { point: [round(nePlace.LONGITUDE), round(nePlace.LATITUDE)], muni: g, from: 'naturalearth' };
    if (!g) return null;
    return { point: representativePoint(muniFeature(g).geometry), muni: g, from: 'ign' };
  };

  // ------------------------------------------------ Comunidades autónomas
  const ccaaGeoms = ccaaTopo.objects.autonomous_regions.geometries;
  const ccaaFeatures = ccaaGeoms.map((g) => {
    const f = topoFeature(ccaaTopo, g);
    return { type: 'Feature', id: g.id, properties: { id: g.id, g: admin.ccaa[g.id] ? 1 : 0 }, geometry: f.geometry };
  });
  writeJSON('layers/espana-ccaa.json', toTopo({ f: { type: 'FeatureCollection', features: ccaaFeatures } }, { keep: 0.5, quantization: 1e5 }));
  const provGeoms = provTopo.objects.provinces.geometries;
  const provFeatures = provGeoms.map((g) => {
    const f = topoFeature(provTopo, g);
    return { type: 'Feature', id: g.id, properties: { id: g.id, g: admin.provinces[g.id] ? 1 : 0 }, geometry: f.geometry };
  });
  writeJSON('layers/espana-provincias.json', toTopo({ f: { type: 'FeatureCollection', features: provFeatures } }, { keep: 0.5, quantization: 1e5 }));

  const ccaaName = (code) => admin.ccaa[code]?.name;
  const provName = (code) => admin.provinces[code]?.name;

  out['espana-ccaa'] = Object.entries(admin.ccaa).map(([code, c]) => {
    const f = ccaaFeatures.find((x) => x.id === code);
    const provinces = Object.entries(admin.provinces).filter(([, p]) => p.ccaa === code);
    return {
      id: `ccaa:${code}`,
      name: c.name,
      ...(c.aliases ? { aliases: c.aliases } : {}),
      tier: c.tier,
      continent: 'europa',
      continents: ['europa'],
      countries: ['ESP'],
      point: representativePoint(f.geometry),
      bbox: bboxOf(f.geometry),
      shape: code,
      data: {
        capital: c.capitalLabel ?? c.capital,
        ...(c.otherCapitals ? { otherCapitals: c.otherCapitals } : {}),
        provinces: provinces.map(([pc]) => `provincia:${pc}`),
        provincesCount: provinces.length,
        area: Math.round(areaKm2(f.geometry)),
        areaSource: 'calculada',
        ...(c.kind ? { kind: c.kind } : {}),
      },
      ...(c.capitalNote ? { note: c.capitalNote } : {}),
      src: ['ign'],
    };
  });

  out['espana-provincias'] = Object.entries(admin.provinces).map(([code, p]) => {
    const f = provFeatures.find((x) => x.id === code);
    const peak = admin.highestPeaks[code];
    return {
      id: `provincia:${code}`,
      name: p.name,
      ...(p.aliases ? { aliases: p.aliases } : {}),
      tier: admin.provinceTier1.includes(code) ? 1 : ['51', '52', '42', '44', '19', '16', '34', '05', '40', '49', '13', '06', '10', '23'].includes(code) ? 3 : 2,
      continent: 'europa',
      continents: ['europa'],
      region: ccaaName(p.ccaa),
      countries: ['ESP'],
      point: representativePoint(f.geometry),
      bbox: bboxOf(f.geometry),
      shape: code,
      data: {
        capital: p.capitalLabel ?? p.capital,
        ccaa: ccaaName(p.ccaa),
        ccaaId: `ccaa:${p.ccaa}`,
        area: Math.round(areaKm2(f.geometry)),
        areaSource: 'calculada',
        ...(peak ? { highestPeak: peak[0], highestPeakElevation: peak[1] } : {}),
      },
      src: ['ign', ...(peak ? ['techos'] : [])],
    };
  });

  // ------------------------------------------------ Capitales (provinciales y autonómicas)
  const capitals = new Map();
  for (const [code, p] of Object.entries(admin.provinces)) {
    const label = p.capitalLabel ?? p.capital;
    const loc = cityPoint(p.capital, code, label);
    if (!loc) {
      warn(`capital sin ubicación: ${p.capital}`);
      continue;
    }
    const autonomic = Object.entries(admin.ccaa).find(([, c]) => c.capital === p.capital);
    capitals.set(label, {
      id: `capital-es:${code}`,
      name: label,
      ...(label !== p.capital ? { aliases: p.capital.split('/').filter((x) => x !== label) } : {}),
      tier: admin.provinceTier1.includes(code) ? 1 : 2,
      continent: 'europa',
      continents: ['europa'],
      region: ccaaName(p.ccaa),
      countries: ['ESP'],
      point: loc.point,
      data: {
        province: p.name,
        provinceId: `provincia:${code}`,
        ccaa: ccaaName(p.ccaa),
        autonomic: Boolean(autonomic),
        autonomicOf: autonomic ? autonomic[1].name : null,
        pointSource: loc.from,
      },
      src: [loc.from === 'naturalearth' ? 'naturalearth' : 'ign'],
    });
  }
  // Mérida y Santiago de Compostela son capitales autonómicas pero no provinciales.
  for (const [code, c] of Object.entries(admin.ccaa)) {
    const label = c.capitalLabel ?? c.capital;
    if (capitals.has(label)) continue;
    const prov = { '11': '06', '12': '15' }[code];
    const loc = prov ? cityPoint(c.capital, prov, label) : null;
    if (!loc) continue;
    capitals.set(label, {
      id: `capital-es:ccaa-${code}`,
      name: label,
      tier: 1,
      continent: 'europa',
      continents: ['europa'],
      region: c.name,
      countries: ['ESP'],
      point: loc.point,
      data: { province: provName(prov), provinceId: `provincia:${prov}`, ccaa: c.name, autonomic: true, autonomicOf: c.name, provincial: false, pointSource: loc.from },
      src: [loc.from === 'naturalearth' ? 'naturalearth' : 'ign'],
    });
  }
  out['espana-capitales'] = [...capitals.values()].map((c) => ({ ...c, data: { provincial: c.data.provincial ?? true, ...c.data } }));

  // ------------------------------------------------ Ciudades (INE)
  out['espana-ciudades'] = phys.cities.list
    .map(([muniName, label, prov, population], i) => {
      const loc = cityPoint(muniName, prov, label);
      if (!loc) {
        warn(`ciudad sin municipio: ${muniName}`);
        return null;
      }
      return {
        id: `ciudad-es:${loc.muni?.id ?? prov + '-' + i}`,
        name: label,
        ...(label !== muniName ? { aliases: muniName.split('/').filter((x) => x !== label) } : {}),
        tier: i < 20 ? 1 : i < 45 ? 2 : 3,
        continent: 'europa',
        continents: ['europa'],
        region: ccaaName(admin.provinces[prov].ccaa),
        countries: ['ESP'],
        point: loc.point,
        data: {
          province: provName(prov),
          provinceId: `provincia:${prov}`,
          ccaa: ccaaName(admin.provinces[prov].ccaa),
          population,
          populationYear: phys.cities.year,
          populationSource: 'ine',
          capital: [...capitals.values()].some((c) => c.name === label),
        },
        src: ['ine', loc.from === 'naturalearth' ? 'naturalearth' : 'ign'],
      };
    })
    .filter(Boolean);

  // ------------------------------------------------ Ríos
  const riverMain = ne('ne_10m_rivers_lake_centerlines').features.filter((f) => f.geometry);
  const riverEu = ne('ne_10m_rivers_europe').features.filter((f) => f.geometry);
  const IBERIA = [-10, 35.8, 4.5, 44];
  const inIberia = (f) => {
    const b = planarBbox(f.geometry);
    const cx = (b[0] + b[2]) / 2;
    const cy = (b[1] + b[3]) / 2;
    return cx >= IBERIA[0] && cx <= IBERIA[2] && cy >= IBERIA[1] && cy <= IBERIA[3];
  };
  const riverFeatures = [];
  out['espana-rios'] = phys.rivers
    .map((spec) => {
      const pick = (arr) => arr.filter((f) => inIberia(f) && spec.ne.some((n) => norm(f.properties.name) === norm(n)));
      let feats = pick(riverMain);
      if (!feats.length) feats = pick(riverEu);
      if (!feats.length) {
        warn(`río de España sin geometría: ${spec.name}`);
        return null;
      }
      const lines = feats.flatMap((f) => (f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates));
      const geometry = { type: 'MultiLineString', coordinates: joinLines(lines).map((l) => simplifyLine(l, 0.004)) };
      riverFeatures.push({ type: 'Feature', id: spec.id, properties: { id: spec.id }, geometry });
      const longest = geometry.coordinates.reduce((a, b) => (b.length > a.length ? b : a));
      const mid = longest[Math.floor(longest.length / 2)];
      return {
        id: `rio-es:${spec.id}`,
        name: spec.name,
        ...(spec.aliases ? { aliases: spec.aliases } : {}),
        tier: spec.tier,
        continent: 'europa',
        continents: ['europa'],
        countries: ['ESP'],
        point: [round(mid[0]), round(mid[1])],
        bbox: planarBbox(geometry),
        shape: spec.id,
        data: {
          length: spec.length ?? null,
          lengthSource: spec.ls ?? null,
          source: spec.source ?? null,
          mouth: spec.mouth ?? null,
          vertiente: spec.vertiente ?? null,
          cities: spec.cities ?? [],
        },
        ...(spec.facts ? { facts: spec.facts } : {}),
        src: ['naturalearth', spec.ls].filter(Boolean),
      };
    })
    .filter(Boolean);
  writeJSON('layers/espana-rios.json', toTopo({ f: { type: 'FeatureCollection', features: riverFeatures } }, { keep: 1, quantization: 1e5 }));

  // ------------------------------------------------ Picos y sistemas montañosos
  const elev = ne('ne_10m_geography_regions_elevation_points').features.map((f) => f.properties);
  const systemName = new Map(phys.systems.map((s) => [s.id, s.name]));
  const peaks = phys.peaks
    .map((spec) => {
      // Coordenadas: de Natural Earth («ne») o indicadas a mano con su fuente («point» + «ps»).
      const p = spec.point ? { long_x: spec.point[0], lat_y: spec.point[1], elevation: spec.elev } : elev.find((e) => e.name === spec.ne);
      if (spec.point && (!spec.ps || !spec.elev || !spec.es)) {
        warn(`pico con coordenadas manuales sin fuente («ps») o sin altitud y su fuente («elev», «es»): ${spec.name}`);
        return null;
      }
      if (!p) {
        warn(`pico sin coordenadas: ${spec.name}`);
        return null;
      }
      return {
        id: `pico-es:${spec.id}`,
        name: spec.name,
        ...(spec.aliases ? { aliases: spec.aliases } : {}),
        tier: spec.tier,
        continent: 'europa',
        continents: ['europa'],
        region: ccaaName(admin.provinces[spec.province].ccaa),
        countries: ['ESP'],
        point: [round(p.long_x), round(p.lat_y)],
        data: {
          elevation: spec.elev ?? p.elevation,
          elevationSource: spec.elev ? spec.es : 'naturalearth',
          system: systemName.get(spec.system) ?? null,
          systemId: `sistema-es:${spec.system}`,
          province: provName(spec.province),
          type: spec.volcano ? 'volcán' : 'montaña',
        },
        ...(spec.facts ? { facts: spec.facts } : {}),
        src: [...new Set([spec.elev ? spec.es : 'naturalearth', spec.point ? spec.ps : 'naturalearth'])],
      };
    })
    .filter(Boolean);
  out['espana-picos'] = peaks;
  out['espana-sistemas'] = phys.systems
    .map((s) => {
      const peak = peaks.find((p) => p.id === `pico-es:${s.peak}`);
      const rangeItem = s.world ? ctx.rangesById.get(`cordillera:${s.world}`) : null;
      const point = peak?.point ?? rangeItem?.point ?? null;
      if (!point) {
        warn(`sistema sin ubicación: ${s.name}`);
        return null;
      }
      return {
        id: `sistema-es:${s.id}`,
        name: s.name,
        ...(s.aliases ? { aliases: s.aliases } : {}),
        tier: s.tier,
        continent: 'europa',
        continents: ['europa'],
        countries: ['ESP'],
        point,
        data: {
          highest: peak?.name ?? null,
          highestElevation: peak?.data.elevation ?? null,
          highestId: peak?.id ?? null,
        },
        ...(s.facts ? { facts: s.facts } : {}),
        note: peak ? `En el mapa se señala su cima más alta (${peak.name}).` : 'En el mapa se señala el centro de la cordillera.',
        src: ['naturalearth'],
      };
    })
    .filter(Boolean);

  // ------------------------------------------------ Mares, golfos y estrechos
  const marine = ne('ne_10m_geography_marine_polys').features;
  const seaFeatures = [];
  out['espana-mares'] = phys.seas
    .map((s) => {
      const f = marine.find((m) => m.properties.name === s.ne);
      if (!f) return warn(`mar sin geometría: ${s.name}`);
      seaFeatures.push({ type: 'Feature', id: s.id, properties: { id: s.id }, geometry: f.geometry });
      return {
        id: `mar-es:${s.id}`,
        name: s.name,
        ...(s.aliases ? { aliases: s.aliases } : {}),
        tier: s.tier,
        continent: 'europa',
        continents: ['europa'],
        countries: ['ESP'],
        point: representativePoint(f.geometry),
        bbox: [-19, 27, 6, 45],
        shape: s.id,
        data: {},
        ...(s.facts ? { facts: s.facts } : {}),
        src: ['naturalearth'],
      };
    })
    .filter(Boolean);
  writeJSON('layers/espana-mares.json', toTopo({ f: { type: 'FeatureCollection', features: seaFeatures } }, { keep: 0.12, quantization: 1e5 }));

  // ------------------------------------------------ Elementos localizados por municipio
  const selected = new Map();
  const resolveMunis = (list, label) =>
    list
      .map(([name, prov]) => {
        const g = muni.find(name, prov);
        if (!g) warn(`municipio no encontrado (${label}): ${name} (${prov})`);
        else selected.set(g.id, g);
        return g?.id;
      })
      .filter(Boolean);
  const muniItem = (prefix, spec, extraData = {}) => {
    const codes = resolveMunis(spec.municipios, spec.name);
    if (!codes.length) return null;
    const feats = codes.map((c) => muniFeature(muni.geoms.find((g) => g.id === c)));
    const geometry = { type: 'MultiPolygon', coordinates: feats.flatMap((f) => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates)) };
    const provs = [...new Set(codes.map((c) => c.slice(0, 2)))];
    return {
      id: `${prefix}:${spec.id}`,
      name: spec.name,
      ...(spec.aliases ? { aliases: spec.aliases } : {}),
      tier: spec.tier,
      continent: 'europa',
      continents: ['europa'],
      region: ccaaName(admin.provinces[provs[0]].ccaa),
      countries: ['ESP'],
      point: representativePoint(geometry),
      bbox: bboxOf(geometry),
      shape: codes,
      data: {
        municipios: codes.map((c) => muni.geoms.find((g) => g.id === c).properties.name.split('/')[0]),
        province: provs.map(provName).join(', '),
        ...extraData,
      },
      ...(spec.note ? { note: spec.note } : {}),
      ...(spec.facts ? { facts: spec.facts } : {}),
      src: ['ign'],
    };
  };
  out['espana-cabos'] = phys.capes.map((c) => muniItem('cabo-es', c)).filter(Boolean);
  out['espana-parques'] = phys.parks.map((p) => muniItem('parque-es', p, { year: p.year, ccaa: p.ccaa.join(', ') })).filter(Boolean);
  const selFeatures = [...selected.values()].map((g) => ({ type: 'Feature', id: g.id, properties: { id: g.id }, geometry: muniFeature(g).geometry }));
  writeJSON('layers/espana-municipios.json', toTopo({ f: { type: 'FeatureCollection', features: selFeatures } }, { keep: 0.6, quantization: 1e5 }));

  // ------------------------------------------------ Costas (por provincias)
  out['espana-costas'] = phys.coasts.map((c) => {
    const feats = c.provinces.map((p) => provFeatures.find((f) => f.id === p));
    const geometry = { type: 'MultiPolygon', coordinates: feats.flatMap((f) => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates)) };
    return {
      id: `costa-es:${c.id}`,
      name: c.name,
      ...(c.aliases ? { aliases: c.aliases } : {}),
      tier: c.tier,
      continent: 'europa',
      continents: ['europa'],
      region: ccaaName(admin.provinces[c.provinces[0]].ccaa),
      countries: ['ESP'],
      point: representativePoint(geometry),
      bbox: bboxOf(geometry),
      shape: c.provinces,
      data: { provinces: c.provinces.map(provName).join(', ') },
      ...(c.facts ? { facts: c.facts } : {}),
      note: 'En el mapa se resaltan las provincias por las que se extiende.',
      src: ['ign'],
    };
  });

  // ------------------------------------------------ Islas (unión de municipios por isla, INE)
  const islandsCsv = readCSV(path.join(RAW, 'codeforspain', 'municipios_islas.csv'));
  const islandTopoGeoms = new Map();
  for (const row of islandsCsv) {
    const g = muni.geoms.find((x) => x.id === row.municipio_id);
    if (!g) continue;
    if (!islandTopoGeoms.has(row.isla_id)) islandTopoGeoms.set(row.isla_id, []);
    islandTopoGeoms.get(row.isla_id).push(g);
  }
  const islandFeatures = [];
  out['espana-islas'] = phys.islands
    .map((s) => {
      const geoms = islandTopoGeoms.get(s.ine);
      if (!geoms?.length) return warn(`isla sin municipios: ${s.name}`);
      const geometry = topoMerge(muni.topo, geoms);
      islandFeatures.push({ type: 'Feature', id: s.id, properties: { id: s.id }, geometry });
      return {
        id: `isla-es:${s.id}`,
        name: s.name,
        ...(s.aliases ? { aliases: s.aliases } : {}),
        tier: s.tier,
        continent: 'europa',
        continents: ['europa'],
        region: ccaaName(admin.provinces[s.province].ccaa),
        countries: ['ESP'],
        point: representativePoint(geometry),
        bbox: bboxOf(geometry),
        shape: s.id,
        data: {
          archipelago: s.province === '07' ? 'Islas Baleares' : 'Canarias',
          province: provName(s.province),
          municipalitiesCount: geoms.length,
          area: Math.round(areaKm2(geometry)),
          areaSource: 'calculada',
        },
        ...(s.facts ? { facts: s.facts } : {}),
        src: ['ign', 'calculada'],
      };
    })
    .filter(Boolean);
  writeJSON('layers/espana-islas.json', toTopo({ f: { type: 'FeatureCollection', features: islandFeatures } }, { keep: 0.6, quantization: 1e5 }));

  return out;
}
