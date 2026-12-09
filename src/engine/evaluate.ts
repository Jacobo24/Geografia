// Corrección de cada tipo de respuesta. Son funciones puras para poder probarlas.
import type { LngLat } from '../types';
import type { Outcome, Question } from './types';
import { matchAnswer } from '../lib/text';
import { scorePoint } from './generators';
import { formatNumber } from '../data/format';

type Body<K extends Question['body']['kind']> = Extract<Question['body'], { kind: K }>;

function bodyOf<K extends Question['body']['kind']>(q: Question, kind: K): Body<K> {
  if (q.body.kind !== kind) throw new Error(`Se esperaba una pregunta de tipo ${kind}`);
  return q.body as Body<K>;
}

export function evaluateChoice(q: Question, optionId: string): Outcome {
  const body = bodyOf(q, 'choice');
  const correct = optionId === body.correctId;
  const given = body.options.find((o) => o.id === optionId)?.label;
  return { correct, quality: correct ? 1 : 0, given };
}

export function evaluateText(q: Question, input: string): Outcome {
  const body = bodyOf(q, 'text');
  const r = matchAnswer(input, body.accepted, body.rivals);
  let feedback: string | undefined;
  if (r.correct && r.quality < 1) feedback = `Se da por buena, aunque se escribe «${body.canonical}».`;
  else if (!r.correct && r.confusedWith) feedback = `«${input.trim()}» es otra respuesta: ${r.confusedWith}.`;
  else if (r.correct && r.matched && r.matched !== body.canonical) feedback = `También se conoce como «${body.canonical}».`;
  return { correct: r.correct, quality: r.quality, given: input.trim(), feedback };
}

export interface MapPickInput {
  lngLat: LngLat;
  shapeIds: string[];
  /** Punto de otro elemento tocado (se usa su posición exacta). */
  snapped?: { id: string; name: string; point: LngLat };
}

export function evaluateFeature(q: Question, pick: MapPickInput, chosenName?: string): Outcome {
  const body = bodyOf(q, 'map-feature');
  const targets = new Set(body.targetIds);
  const hit = pick.shapeIds.some((s) => targets.has(s) || (body.lineId !== undefined && s === `line:${body.lineId}`));
  return {
    correct: hit,
    quality: hit ? 1 : 0,
    clickPoint: pick.lngLat,
    chosenFeatureId: hit ? undefined : pick.shapeIds[0],
    given: hit ? undefined : chosenName,
    feedback: hit ? undefined : chosenName ? `Has señalado ${chosenName}.` : pick.shapeIds.length ? undefined : 'No has señalado ningún elemento del mapa.',
  };
}

export function evaluatePoint(q: Question, pick: MapPickInput, targetItemId: string): Outcome {
  const body = bodyOf(q, 'map-point');
  if (pick.snapped && pick.snapped.id !== targetItemId) {
    const d = scorePoint(pick.snapped.point, body.target, body.tolerance).distanceKm;
    return {
      correct: false,
      quality: 0,
      clickPoint: pick.snapped.point,
      distanceKm: d,
      given: pick.snapped.name,
      feedback: `Has señalado ${pick.snapped.name}, a ${formatNumber(Math.round(d))} km.`,
    };
  }
  const click = pick.snapped ? pick.snapped.point : pick.lngLat;
  const r = scorePoint(click, body.target, body.tolerance);
  const km = r.distanceKm < 10 ? formatNumber(Math.round(r.distanceKm * 10) / 10) : formatNumber(Math.round(r.distanceKm));
  const feedback = r.quality === 1 ? `¡En el sitio! A ${km} km.` : r.correct ? `Cerca: a ${km} km.` : `A ${km} km de su ubicación real.`;
  return { correct: r.correct, quality: r.quality, clickPoint: click, distanceKm: r.distanceKm, feedback };
}

export function evaluateMulti(q: Question, selected: string[]): Outcome & { missed: string[]; extra: string[]; hit: string[] } {
  const body = bodyOf(q, 'map-multi');
  const targets = new Set(body.targetIds);
  const sel = new Set(selected);
  const hit = [...sel].filter((s) => targets.has(s));
  const extra = [...sel].filter((s) => !targets.has(s));
  const missed = [...targets].filter((t) => !sel.has(t));
  const union = new Set([...targets, ...sel]).size;
  const correct = extra.length === 0 && missed.length === 0;
  const parts: string[] = [];
  if (missed.length) parts.push(`te ${missed.length === 1 ? 'ha faltado 1' : `han faltado ${missed.length}`}`);
  if (extra.length) parts.push(`${extra.length === 1 ? 'sobra 1' : `sobran ${extra.length}`}`);
  return {
    correct,
    quality: union ? hit.length / union : 0,
    feedback: correct ? `Los ${targets.size} correctos.` : `Has acertado ${hit.length} de ${targets.size}; ${parts.join(' y ')}.`,
    missed,
    extra,
    hit,
  };
}

/** `attempts`: para cada elemento de la izquierda, la primera pareja que se eligió. */
export function evaluateMatch(q: Question, firstChoice: Record<string, string>): Outcome {
  const body = bodyOf(q, 'match');
  const perItem: Record<string, boolean> = {};
  let ok = 0;
  for (const l of body.left) {
    const good = firstChoice[l.id] === body.pairs[l.id];
    perItem[l.id.slice(1)] = good;
    if (good) ok++;
  }
  const n = body.left.length;
  return {
    correct: ok === n,
    quality: n ? ok / n : 0,
    perItem,
    feedback: ok === n ? 'Todas las parejas a la primera.' : `${ok} de ${n} parejas a la primera.`,
  };
}

/** Orden correcto (ids) según el criterio; los empates son intercambiables. */
export function correctOrder(q: Question): string[] {
  const body = bodyOf(q, 'order');
  return [...body.items].sort((a, b) => (body.ascending ? a.value - b.value : b.value - a.value)).map((i) => i.id);
}

/**
 * Elementos bien colocados: los de la subsecuencia más larga que ya está en el orden
 * correcto. Así, si solo un elemento está fuera de sitio, solo ese cuenta como fallo.
 */
export function wellPlaced(q: Question, ids: string[]): Set<string> {
  const body = bodyOf(q, 'order');
  const byId = new Map(body.items.map((i) => [i.id, i]));
  const sign = body.ascending ? 1 : -1;
  const vals = ids.map((id) => sign * (byId.get(id)?.value ?? 0));
  // Subsecuencia no decreciente más larga (O(n²): como mucho hay 6 elementos).
  const len = vals.map(() => 1);
  const prev = vals.map(() => -1);
  for (let i = 0; i < vals.length; i++) {
    for (let j = 0; j < i; j++) {
      if (vals[j] <= vals[i] && len[j] + 1 > len[i]) {
        len[i] = len[j] + 1;
        prev[i] = j;
      }
    }
  }
  let end = len.indexOf(Math.max(...len));
  const keep = new Set<string>();
  while (end >= 0) {
    keep.add(ids[end]);
    end = prev[end];
  }
  return keep;
}

export function evaluateOrder(q: Question, ids: string[]): Outcome {
  const body = bodyOf(q, 'order');
  const byId = new Map(body.items.map((i) => [i.id, i]));
  const good = wellPlaced(q, ids);
  const perItem: Record<string, boolean> = {};
  for (const id of ids) perItem[id] = good.has(id);
  const n = body.items.length;
  const ok = good.size;
  const moved = ids.filter((id) => !good.has(id)).map((id) => byId.get(id)?.label ?? id);
  return {
    correct: ok === n,
    quality: n ? ok / n : 0,
    perItem,
    feedback: ok === n ? 'Orden perfecto.' : `${ok} de ${n} bien colocados. Había que mover: ${moved.join(', ')}.`,
  };
}

export const TIMEOUT_OUTCOME: Outcome = { correct: false, quality: 0, given: undefined, feedback: 'Se acabó el tiempo.' };
