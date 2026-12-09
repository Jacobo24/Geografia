#!/usr/bin/env node
/**
 * Convierte las tipografías del mapa de dist/fonts (.pbf) a JSON con el binario en base64,
 * para alojamientos que no sirven ficheros .pbf. Úsalo tras compilar con
 * VITE_GLYPHS_AS_JSON=1:
 *
 *   VITE_GLYPHS_AS_JSON=1 npm run build && node scripts/glifos-json.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const FONTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist/fonts');
if (!fs.existsSync(FONTS)) {
  console.error('No existe dist/fonts. Compila antes con: VITE_GLYPHS_AS_JSON=1 npm run build');
  process.exit(1);
}
let n = 0;
for (const stack of fs.readdirSync(FONTS)) {
  for (const file of fs.readdirSync(path.join(FONTS, stack))) {
    if (!file.endsWith('.pbf')) continue;
    const src = path.join(FONTS, stack, file);
    fs.writeFileSync(src.replace(/\.pbf$/, '.json'), JSON.stringify(fs.readFileSync(src).toString('base64')));
    fs.unlinkSync(src);
    n++;
  }
}
console.log(`${n} ficheros de glifos convertidos a JSON.`);
