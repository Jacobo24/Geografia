#!/usr/bin/env node
/**
 * Genera public/data/ a partir de data-raw/ (fuentes descargadas) y content/ (curado).
 *
 *   npm run data:build
 *
 * Salida:
 *   public/data/manifest.json          índice de colecciones y capas
 *   public/data/collections/<id>.json  elementos geográficos con sus atributos
 *   public/data/layers/<id>.json       geometrías (TopoJSON o GeoJSON)
 *   public/data/catalog.json           categorías, subcategorías y modalidades
 *   public/data/sources.json           bibliografía
 */
import fs from 'node:fs';
import path from 'node:path';
import { content, writeJSON, OUT, RAW } from './lib/io.mjs';
import { buildCountries } from './build/countries.mjs';
import { buildWorldPhysical } from './build/physical.mjs';
import { buildCities } from './build/cities.mjs';
import { buildUSA } from './build/usa.mjs';
import { buildSpain } from './build/spain.mjs';
import { buildGalicia } from './build/galicia.mjs';
import { validateCatalog } from './lib/validate.mjs';

if (!fs.existsSync(path.join(RAW, 'natural-earth'))) {
  console.error('Faltan las fuentes. Ejecuta primero: npm run data:fetch');
  process.exit(1);
}

const meta = {
  ...content('collections.json'),
  ...content('world/collections.json'),
  ...content('spain/collections.json'),
  ...content('galicia/collections.json'),
};
const manifest = { generatedAt: new Date().toISOString().slice(0, 10), collections: {}, layers: {} };
const allIds = new Set();
const itemsByCollection = {};

function emit(id, items) {
  const m = meta[id];
  if (!m) throw new Error(`Falta la definición de la colección «${id}» en content/**/collections.json`);
  for (const it of items) {
    if (allIds.has(it.id)) throw new Error(`Identificador duplicado: ${it.id}`);
    allIds.add(it.id);
  }
  items.sort((a, b) => a.name.localeCompare(b.name, 'es'));
  itemsByCollection[id] = items;
  const info = writeJSON(`collections/${id}.json`, { id, ...m, items });
  manifest.collections[id] = { title: m.title, count: items.length, bytes: info.bytes, layer: m.layer ?? null };
  console.log(`  ${id.padEnd(24)} ${String(items.length).padStart(5)} elementos  ${(info.bytes / 1024).toFixed(0)} KB`);
}

console.log('Mundo: países, capitales y continentes');
const world = buildCountries();
emit('paises', world.items);
emit('capitales', world.capitals);
emit('continentes', world.continentItems);

console.log('Mundo: geografía física');
const physical = buildWorldPhysical(world.items);
for (const [id, items] of Object.entries(physical)) emit(id, items);

console.log('Mundo: ciudades');
emit('ciudades', buildCities(world.items));

console.log('Estados Unidos');
for (const [id, items] of Object.entries(buildUSA())) emit(id, items);

console.log('España');
for (const [id, items] of Object.entries(buildSpain({ rangesById: new Map(physical.cordilleras.map((i) => [i.id, i])) }))) emit(id, items);

console.log('Galicia');
for (const [id, items] of Object.entries(buildGalicia())) emit(id, items);

// Capas: tamaño de cada fichero.
for (const file of fs.readdirSync(path.join(OUT, 'layers'))) {
  const bytes = fs.statSync(path.join(OUT, 'layers', file)).size;
  manifest.layers[file.replace(/\.json$/, '')] = { bytes };
}

// Catálogo y fuentes.
const catalog = content('catalog.json');
const problems = validateCatalog(catalog, meta, manifest, itemsByCollection);
if (problems.length) {
  console.error('\nProblemas en content/catalog.json:\n' + problems.map((p) => '  · ' + p).join('\n'));
  process.exit(1);
}
// Nº de elementos de cada tema (para mostrar el progreso sin cargar las colecciones).
const fieldOf = (item, key) => (key === 'name' ? item.name : key in item.data ? item.data[key] : item[key]);
const matches = (item, f) => {
  const v = fieldOf(item, f.field);
  if (f.in && !(typeof v === 'string' && f.in.includes(v))) return false;
  if (f.equals !== undefined && v !== f.equals) return false;
  if (f.min !== undefined && !(typeof v === 'number' && v >= f.min)) return false;
  if (f.max !== undefined && !(typeof v === 'number' && v <= f.max)) return false;
  if (f.nonEmpty && !(Array.isArray(v) ? v.length > 0 : v !== null && v !== undefined && v !== '')) return false;
  return true;
};
for (const cat of catalog.categories) {
  for (const sub of cat.subcategories) {
    const items = itemsByCollection[sub.collection] ?? [];
    sub.count = items.filter((it) => !sub.itemFilter || matches(it, sub.itemFilter)).length;
  }
}
writeJSON('catalog.json', catalog);
// Índice ligero id → [nombre, colección] para resolver referencias sin cargar colecciones enteras.
const index = {};
for (const [cid, items] of Object.entries(itemsByCollection)) for (const it of items) index[it.id] = [it.name, cid];
writeJSON('index.json', index);
writeJSON('sources.json', content('sources.json'));
writeJSON('manifest.json', manifest);

const total = [...Object.values(manifest.collections), ...Object.values(manifest.layers)].reduce((s, x) => s + x.bytes, 0);
console.log(`\nListo: ${allIds.size} elementos, ${(total / 1e6).toFixed(1)} MB en public/data/`);
