// Ciudades importantes del mundo (Natural Earth, lugares poblados).
import { ne, content } from '../lib/io.mjs';
import { round } from '../lib/geo.mjs';
import { makeHelpers } from './physical.mjs';

const clean = (s) =>
  String(s ?? '')
    .replace(/[‎‏]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
const CODE_FIX = { SDS: 'SSD', PSX: 'PSE', SAH: 'ESH', KOS: 'XKX', SOL: 'SOM', CYN: 'CYP' };

export function buildCities(countries) {
  const cfg = content('world/cities.json');
  const h = makeHelpers(countries);
  const places = ne('ne_10m_populated_places').features.map((f) => f.properties);
  const include = new Set(cfg.include.map(([n, c]) => `${n}|${c}`));
  const tier1 = new Set(cfg.tier1);
  const chosen = new Map();
  for (const p of places) {
    const code = CODE_FIX[p.ADM0_A3] ?? p.ADM0_A3;
    const key = `${clean(p.NAME)}|${code}`;
    const big = p.POP_MAX >= cfg.minPopulation || (p.WORLDCITY > 0 && p.POP_MAX >= cfg.minWorldCity);
    if (!big && !include.has(`${clean(p.NAME)}|${p.ADM0_A3}`) && !include.has(key)) continue;
    if (!h.byCode.has(code)) continue;
    if (!chosen.has(key) || chosen.get(key).POP_MAX < p.POP_MAX) chosen.set(key, { ...p, code });
  }
  for (const k of include) if (![...chosen.keys()].some((c) => c === k)) console.warn(`    ⚠ ciudad no encontrada: ${k}`);

  const items = [];
  const usedIds = new Set();
  for (const p of chosen.values()) {
    const neName = clean(p.NAME);
    const name = cfg.names[neName] ?? clean(p.NAME_ES) ?? neName;
    let id = `ciudad:${p.code}-${neName}`.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9:]+/g, '-');
    while (usedIds.has(id)) id += '-2';
    usedIds.add(id);
    const country = h.byCode.get(p.code);
    const pop = p.POP2025 > 0 ? p.POP2025 * 1000 : p.POP_MAX;
    const fromUN = p.POP2025 > 0;
    let tier = 3;
    if (tier1.has(neName) || pop >= 10_000_000 || p.FEATURECLA === 'Admin-0 capital') tier = pop >= 3_000_000 || tier1.has(neName) ? 1 : 2;
    else if (pop >= 4_000_000) tier = 2;
    items.push({
      id,
      name,
      ...(cfg.aliases[neName] ? { aliases: cfg.aliases[neName] } : {}),
      tier,
      continent: country.continent,
      continents: country.continents,
      ...(country.region ? { region: country.region } : {}),
      countries: [p.code],
      point: [round(p.LONGITUDE), round(p.LATITUDE)],
      data: {
        country: country.name,
        countryId: country.id,
        // Solo se publica la población con año de referencia conocido (proyección 2025 de la ONU);
        // la cifra alternativa de Natural Earth (POP_MAX) no indica año ni criterio y se omite.
        population: fromUN ? pop : null,
        populationYear: fromUN ? 2025 : null,
        populationSource: fromUN ? 'unwup' : null,
        capital: p.FEATURECLA === 'Admin-0 capital',
      },
      ...(cfg.facts[neName] ? { facts: cfg.facts[neName] } : {}),
      src: ['naturalearth', fromUN ? 'unwup' : null].filter(Boolean),
    });
  }
  return items;
}
