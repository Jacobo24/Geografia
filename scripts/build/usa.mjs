// Estados de EE. UU., capitales estatales y principales ciudades.
import { ne, content, writeJSON } from '../lib/io.mjs';
import { toTopo, bboxOf, round, representativePoint } from '../lib/geo.mjs';

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

export function buildUSA() {
  const cfg = content('usa/states.json');
  const admin1 = ne('ne_10m_admin_1_states_provinces').features.filter((f) => f.properties.adm0_a3 === 'USA');
  const places = ne('ne_10m_populated_places').features.map((f) => f.properties).filter((p) => p.ADM0_A3 === 'USA');

  const features = [];
  const states = [];
  const capitals = [];
  for (const f of admin1) {
    const en = f.properties.name;
    const code = f.properties.postal;
    const meta = cfg.states[en];
    features.push({ type: 'Feature', id: code, properties: { id: code, g: meta ? 1 : 0 }, geometry: f.geometry });
    if (!meta) continue; // Distrito de Columbia: se dibuja pero no se pregunta
    const cap = places.find((p) => p.FEATURECLA === 'Admin-1 capital' && p.ADM1NAME === en);
    const capName = cap ? cfg.capitalNames[clean(cap.NAME)] ?? clean(cap.NAME_ES || cap.NAME) : null;
    states.push({
      id: `eeuu:${code}`,
      name: meta.name,
      ...(meta.aliases ? { aliases: meta.aliases } : {}),
      tier: meta.tier,
      continent: 'america',
      continents: ['america'],
      region: 'Estados Unidos',
      countries: ['USA'],
      point: representativePoint(f.geometry),
      bbox: bboxOf(f.geometry),
      shape: code,
      data: { capital: capName, postal: code },
      ...(meta.facts ? { facts: meta.facts } : {}),
      src: ['naturalearth'],
    });
    if (cap) {
      capitals.push({
        id: `eeuu-capital:${code}`,
        name: capName,
        tier: meta.tier,
        continent: 'america',
        continents: ['america'],
        countries: ['USA'],
        point: [round(cap.LONGITUDE), round(cap.LATITUDE)],
        data: { state: meta.name, stateId: `eeuu:${code}` },
        src: ['naturalearth'],
      });
    }
  }
  writeJSON('layers/eeuu-estados.json', toTopo({ f: { type: 'FeatureCollection', features } }, { keep: 0.08, quantization: 1e5 }));

  const cities = [];
  for (const [neName, name, tier] of cfg.cities) {
    const p = places
      .filter((q) => clean(q.NAME) === neName)
      .sort((a, b) => b.POP_MAX - a.POP_MAX)[0];
    if (!p) {
      console.warn(`    ⚠ ciudad de EE. UU. no encontrada: ${neName}`);
      continue;
    }
    const stateEn = p.ADM1NAME;
    const meta = cfg.states[stateEn];
    const st = states.find((s) => s.name === meta?.name);
    cities.push({
      id: `eeuu-ciudad:${neName.toLowerCase().replace(/[^a-z]+/g, '-')}`,
      name,
      tier,
      continent: 'america',
      continents: ['america'],
      countries: ['USA'],
      point: [round(p.LONGITUDE), round(p.LATITUDE)],
      data: {
        state: meta?.name ?? (neName.startsWith('Washington') ? 'Distrito de Columbia' : stateEn),
        stateId: st?.id ?? null,
        // Sin proyección de la ONU con año conocido no se publica cifra (ver cities.mjs).
        population: p.POP2025 > 0 ? p.POP2025 * 1000 : null,
        populationYear: p.POP2025 > 0 ? 2025 : null,
        populationSource: p.POP2025 > 0 ? 'unwup' : null,
      },
      src: ['naturalearth', p.POP2025 > 0 ? 'unwup' : null].filter(Boolean),
    });
  }
  return { 'eeuu-estados': states, 'eeuu-capitales': capitals, 'eeuu-ciudades': cities };
}
