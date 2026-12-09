#!/usr/bin/env node
/**
 * Revisa los datos publicados en public/data/ (no necesita descargar fuentes):
 *
 *   npm run content:check
 *
 * - El catálogo solo usa colecciones, campos y preguntas que existen.
 * - Cada colección tiene ids únicos, niveles 1-3 y coordenadas válidas.
 * - Toda cifra de población lleva año de referencia y fuente.
 * - Toda fuente citada está documentada en sources.json.
 * - Los nombres del índice coinciden con los de las colecciones.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateCatalog } from './lib/validate.mjs';

const DATA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public/data');
const read = (p) => JSON.parse(fs.readFileSync(path.join(DATA, p), 'utf8'));

if (!fs.existsSync(path.join(DATA, 'catalog.json'))) {
  console.error('No hay datos generados. Ejecuta antes: npm run data:build');
  process.exit(1);
}

const catalog = read('catalog.json');
const manifest = read('manifest.json');
const sources = read('sources.json');
const index = read('index.json');
const problems = [];
const warnings = [];
const itemsByCollection = {};
const meta = {};

for (const id of Object.keys(manifest.collections)) {
  const c = read(`collections/${id}.json`);
  meta[id] = c;
  itemsByCollection[id] = c.items;
  const seen = new Set();
  for (const it of c.items) {
    const where = `${id} › ${it.id}`;
    if (seen.has(it.id)) problems.push(`${where}: id repetido`);
    seen.add(it.id);
    if (![1, 2, 3].includes(it.tier)) problems.push(`${where}: nivel (tier) no válido: ${it.tier}`);
    if (!it.name?.trim()) problems.push(`${where}: sin nombre`);
    if (it.point && (Math.abs(it.point[0]) > 180 || Math.abs(it.point[1]) > 90)) problems.push(`${where}: coordenadas fuera de rango`);
    // Se admite (no sale en las modalidades de mapa), pero conviene saberlo.
    if (!it.point && !it.shape && !it.line) warnings.push(`${where}: sin ubicación (no aparecerá en las modalidades de mapa)`);
    if (index[it.id]?.[0] !== it.name) problems.push(`${where}: el índice no coincide con el nombre`);
    for (const f of c.fields) {
      const v = it.data?.[f.key];
      if (typeof v !== 'number') continue;
      if (!Number.isFinite(v) || v < 0) problems.push(`${where}: ${f.key} no válido (${v})`);
      if (f.key === 'population' && !(f.yearKey ? it.data[f.yearKey] : f.year)) problems.push(`${where}: población sin año de referencia`);
      const src = f.sourceKey ? it.data[f.sourceKey] : f.source;
      if (f.sourceKey && !src) problems.push(`${where}: ${f.key} sin fuente`);
      if (src && !sources[src]) problems.push(`${where}: fuente no documentada «${src}»`);
    }
    for (const s of it.src ?? []) if (!sources[s]) problems.push(`${where}: fuente no documentada «${s}»`);
  }
  for (const s of c.sources ?? []) if (!sources[s]) problems.push(`${id}: fuente no documentada «${s}»`);
}

problems.push(...validateCatalog(catalog, meta, manifest, itemsByCollection));

const subs = catalog.categories.reduce((n, c) => n + c.subcategories.length, 0);
const items = Object.values(itemsByCollection).reduce((n, l) => n + l.length, 0);
console.log(`${catalog.categories.length} categorías, ${subs} temas, ${Object.keys(meta).length} colecciones, ${items} elementos.`);
if (warnings.length) console.log(`\nAvisos:\n` + warnings.map((w) => `  · ${w}`).join('\n'));
if (problems.length) {
  console.error(`\n${problems.length} problemas:\n` + problems.map((p) => `  · ${p}`).join('\n'));
  process.exit(1);
}
console.log('Sin problemas.');
