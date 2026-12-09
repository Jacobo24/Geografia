#!/usr/bin/env node
/**
 * Descarga las fuentes de datos abiertas en data-raw/ (carpeta ignorada por Git).
 *
 *   npm run data:fetch            descarga lo que falte
 *   npm run data:fetch -- --force vuelve a descargarlo todo
 *
 * Las fuentes distribuidas como paquetes npm (es-atlas, us-atlas, world-countries)
 * se instalan con `npm install` y se leen desde node_modules, con versión fijada en
 * package-lock.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RAW = path.join(ROOT, 'data-raw');
const FORCE = process.argv.includes('--force');

/** Versión de Natural Earth (etiqueta del repositorio nvkelso/natural-earth-vector). */
export const NATURAL_EARTH_TAG = 'v5.1.2';
const NE = `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/${NATURAL_EARTH_TAG}/geojson`;

const NATURAL_EARTH_LAYERS = [
  'ne_50m_admin_0_countries',
  'ne_10m_admin_1_states_provinces',
  'ne_10m_populated_places',
  'ne_10m_rivers_lake_centerlines',
  'ne_10m_rivers_europe',
  'ne_10m_rivers_north_america',
  'ne_10m_lakes',
  'ne_10m_geography_marine_polys',
  'ne_10m_geography_regions_polys',
  'ne_10m_geography_regions_points',
  'ne_10m_geography_regions_elevation_points',
  'ne_10m_land',
  'ne_10m_minor_islands',
];

const DOWNLOADS = [
  ...NATURAL_EARTH_LAYERS.map((name) => ({
    url: `${NE}/${name}.geojson`,
    file: `natural-earth/${name}.geojson`,
  })),
  {
    // Banco Mundial, WDI, indicador SP.POP.TOTL, empaquetado por DataHub (dominio público).
    url: 'https://raw.githubusercontent.com/datasets/population/main/data/population.csv',
    file: 'worldbank/population.csv',
  },
  {
    // Relación municipio-isla del INE (Baleares y Canarias), empaquetada por Code for Spain.
    url: 'https://raw.githubusercontent.com/codeforspain/ds-organizacion-administrativa/master/data/municipios_islas.csv',
    file: 'codeforspain/municipios_islas.csv',
  },
];

// Tipografías para las etiquetas del mapa (formato PBF de MapLibre), de protomaps/basemaps-assets.
// Se guardan en public/fonts y se incluyen en el repositorio; solo se descargan si faltan.
const FONT_STACKS = ['Noto Sans Regular', 'Noto Sans Medium', 'Noto Sans Italic'];
const FONT_RANGES = ['0-255', '256-511', '512-767', '7680-7935', '8192-8447'];
for (const stack of FONT_STACKS) {
  for (const range of FONT_RANGES) {
    DOWNLOADS.push({
      url: `https://raw.githubusercontent.com/protomaps/basemaps-assets/main/fonts/${encodeURIComponent(stack)}/${range}.pbf`,
      file: `../public/fonts/${stack}/${range}.pbf`,
    });
  }
}

async function download({ url, file }) {
  const dest = path.join(RAW, file);
  if (!FORCE && fs.existsSync(dest) && fs.statSync(dest).size > 0) {
    console.log(`✓ ${file} (ya existe)`);
    return;
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} al descargar ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(dest, buf);
  console.log(`↓ ${file} (${(buf.length / 1e6).toFixed(1)} MB)`);
}

async function main() {
  fs.mkdirSync(RAW, { recursive: true });
  for (const d of DOWNLOADS) {
    await download(d);
  }
  fs.writeFileSync(
    path.join(RAW, 'FETCHED.json'),
    JSON.stringify({ fetchedAt: new Date().toISOString(), naturalEarth: NATURAL_EARTH_TAG }, null, 2),
  );
  console.log('Fuentes descargadas en data-raw/. Ahora ejecuta: npm run data:build');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
