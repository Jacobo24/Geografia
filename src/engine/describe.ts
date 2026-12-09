// Textos explicativos que acompañan a la corrección.
import type { Collection, GeoItem } from '../types';
import { fieldValue, formatValue, fieldText } from '../data/format';

/** Resumen breve con los datos principales del elemento («Capital: París. Población: …»). */
export function summary(item: GeoItem, collection: Collection, names: Record<string, [string, string]> = {}, max = 3): string {
  const parts: string[] = [];
  for (const f of collection.fields) {
    if (parts.length >= max) break;
    if (f.type === 'refs' || f.type === 'countries') {
      const v = fieldValue(item, f.key);
      if (Array.isArray(v) && v.length && v.length <= 6) {
        const list = f.type === 'countries' ? v.map((c) => names[`pais:${c}`]?.[0] ?? c) : v.map((r) => names[String(r)]?.[0] ?? r);
        parts.push(`${f.label}: ${list.join(', ')}`);
      }
      continue;
    }
    const v = fieldValue(item, f.key);
    if (v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)) continue;
    let text = formatValue(v, f, item);
    if (f.type === 'number' && f.yearKey && item.data[f.yearKey]) text += ` (${item.data[f.yearKey]})`;
    parts.push(`${f.label}: ${text}`);
  }
  return parts.length ? `${parts.join('. ')}.` : '';
}

export function locationLine(item: GeoItem, collection: Collection): string {
  const c = fieldText(item, 'continent');
  const r = item.region;
  if (collection.id.startsWith('galicia') || collection.id.startsWith('espana')) return r ? `${item.name} (${r})` : item.name;
  return [item.name, r ?? c].filter(Boolean).join(', ');
}
