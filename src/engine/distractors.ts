// Elección de opciones incorrectas verosímiles: primero de la misma región, luego del
// mismo continente y, por último, de cualquier parte.
import type { GeoItem } from '../types';
import { shuffle, type Rng } from '../lib/random';
import { normalize } from '../lib/text';

function closeness(target: GeoItem, other: GeoItem): number {
  if (target.region && other.region === target.region) return 3;
  if (target.continent && other.continent === target.continent) return 2;
  if (target.countries?.some((c) => other.countries?.includes(c))) return 2;
  return 1;
}

/** Elementos distractores (distintos del objetivo y con etiqueta distinta). */
export function pickDistractorItems(
  target: GeoItem,
  candidates: GeoItem[],
  n: number,
  label: (i: GeoItem) => string | null,
  rng: Rng,
): GeoItem[] {
  const targetLabel = label(target);
  const seen = new Set<string>(targetLabel ? [normalize(targetLabel)] : []);
  const ranked = shuffle(
    candidates.filter((c) => c.id !== target.id),
    rng,
  ).sort((a, b) => closeness(target, b) - closeness(target, a));
  const out: GeoItem[] = [];
  // Mezcla: la mayoría cercanos, alguno lejano para que no sea siempre el mismo patrón.
  const near = ranked.filter((c) => closeness(target, c) >= 2);
  const far = ranked.filter((c) => closeness(target, c) < 2);
  const queue = [...near.slice(0, Math.max(0, n - 1)), ...shuffle([...near.slice(n - 1), ...far], rng)];
  for (const c of queue) {
    const l = label(c);
    if (!l) continue;
    const k = normalize(l);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(c);
    if (out.length >= n) break;
  }
  return out;
}

/** Valores distractores para preguntas sobre un campo de texto. */
export function pickDistractorValues(target: GeoItem, correct: string, candidates: GeoItem[], value: (i: GeoItem) => string | null, n: number, rng: Rng): string[] {
  const items = pickDistractorItems(target, candidates, n * 3, value, rng);
  const out: string[] = [];
  const seen = new Set([normalize(correct)]);
  for (const it of items) {
    const v = value(it);
    if (!v || seen.has(normalize(v))) continue;
    seen.add(normalize(v));
    out.push(v);
    if (out.length >= n) break;
  }
  return out;
}
