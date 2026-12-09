import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const RAW = path.join(ROOT, 'data-raw');
export const CONTENT = path.join(ROOT, 'content');
export const OUT = path.join(ROOT, 'public', 'data');

const cache = new Map();

export function readJSON(file) {
  if (cache.has(file)) return cache.get(file);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  cache.set(file, data);
  return data;
}

export const ne = (name) => readJSON(path.join(RAW, 'natural-earth', `${name}.geojson`));
export const content = (rel) => readJSON(path.join(CONTENT, rel));
export const pkg = (rel) => readJSON(path.join(ROOT, 'node_modules', rel));

export function writeJSON(rel, data) {
  const file = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const text = JSON.stringify(data);
  fs.writeFileSync(file, text);
  return { file: rel, bytes: Buffer.byteLength(text) };
}

export function readCSV(file) {
  const text = fs.readFileSync(file, 'utf8');
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  const [header, ...body] = rows.filter((r) => r.length > 1);
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])));
}

/** Convierte un nombre en identificador: «Río de la Plata» → «rio-de-la-plata». */
export function slug(text) {
  return String(text)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** Corrige mayúsculas de nombres de Natural Earth («MONTAÑAS ASIR» → «Montañas Asir»). */
export function tidyName(name) {
  if (!name) return name;
  let s = name.trim().replace(/\s+/g, ' ');
  if (s === s.toUpperCase() && /[A-ZÁÉÍÓÚÑ]{3}/.test(s)) {
    s = s.toLowerCase().replace(/(^|[\s(-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
    s = s.replace(/\b(De|Del|La|Las|Los|El|Y|E)\b/g, (w) => w.toLowerCase());
  }
  // Primera letra en mayúscula («península balcánica» → «Península balcánica»).
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function log(msg) {
  console.log(msg);
}
