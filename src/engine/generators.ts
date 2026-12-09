// Generadores de preguntas: uno por modalidad. Trabajan sobre cualquier colección que
// tenga los campos necesarios, de modo que añadir contenidos no exige tocar el código.
import type { BBox, Difficulty, GeoItem, QuestionTemplate } from '../types';
import type { ChoiceOption, GenContext, Question } from './types';
import { fieldText, fieldValue, formatCompact, formatNumber, CONTINENT_NAMES } from '../data/format';
import { pickDistractorItems, pickDistractorValues } from './distractors';
import { pick, shuffle } from '../lib/random';
import { thisWord, capitalize } from '../lib/text';
import { summary } from './describe';
import { supports } from './pool';
import { haversineKm, viewOf } from '../lib/geo';

let counter = 0;
const qid = () => `q${Date.now().toString(36)}${(counter++).toString(36)}`;

export function optionCount(d: Difficulty): number {
  return d === 'principiante' ? 3 : d === 'intermedio' ? 4 : 5;
}

const FIELD_UNIT: Record<string, string> = { population: 'hab.', area: 'km²', elevation: 'm', length: 'km' };
const FIELD_NOUN: Record<string, string> = { population: 'habitantes', area: 'superficie', elevation: 'altitud', length: 'longitud', year: 'antigüedad' };

/** Tolerancias (km) para señalar un punto, según la escala del mapa de la colección. */
export function pointTolerance(view: BBox, difficulty: Difficulty): { perfect: number; ok: number } {
  const midLat = ((view[1] + view[3]) / 2) * (Math.PI / 180);
  const spanKm = Math.max((view[3] - view[1]) * 111.2, (view[2] - view[0]) * 111.2 * Math.cos(midLat));
  const k = difficulty === 'principiante' ? 1.6 : difficulty === 'avanzado' ? 0.7 : 1;
  return { perfect: Math.max(1.5, spanKm * 0.008 * k), ok: Math.max(5, spanKm * 0.03 * k) };
}

export function shapesOf(item: GeoItem): string[] {
  if (!item.shape) return [];
  return Array.isArray(item.shape) ? item.shape : [item.shape];
}

function base(ctx: GenContext, target: GeoItem, extra: Partial<Question>): Question {
  return {
    id: qid(),
    mode: ctx.mode.type,
    skill: ctx.sub.skill,
    collectionId: ctx.collection.id,
    itemIds: [target.id],
    prompt: '',
    usesMap: false,
    revealItemId: target.id,
    explanation: summary(target, ctx.collection, ctx.names),
    facts: target.facts?.slice(0, 2) ?? [],
    body: { kind: 'choice', options: [], correctId: '', display: 'text' },
    ...extra,
  };
}

const candidates = (ctx: GenContext) => (ctx.pool.length >= 8 ? ctx.pool : ctx.all);

function nameChoice(ctx: GenContext, target: GeoItem, filter?: (i: GeoItem) => boolean): { options: ChoiceOption[]; correctId: string } | null {
  const pool = candidates(ctx).filter((i) => !filter || filter(i));
  const distractors = pickDistractorItems(target, pool, optionCount(ctx.difficulty) - 1, (i) => i.name, ctx.rng);
  if (distractors.length < 1) return null;
  const options = shuffle([target, ...distractors], ctx.rng).map((i) => ({ id: i.id, label: i.name, itemId: i.id }));
  return { options, correctId: target.id };
}

function nameText(ctx: GenContext, target: GeoItem) {
  return {
    kind: 'text' as const,
    accepted: [target.name, ...(target.aliases ?? [])],
    canonical: target.name,
    rivals: ctx.all.filter((i) => i.id !== target.id).flatMap((i) => [i.name, ...(i.aliases ?? [])]),
    hint: ctx.difficulty !== 'avanzado' ? `Empieza por «${target.name.charAt(0)}»` : undefined,
  };
}

// ------------------------------------------------------------------ Localizar
export function genLocate(ctx: GenContext, target: GeoItem): Question | null {
  if (ctx.collection.geometry === 'point') {
    if (!target.point) return null;
    return base(ctx, target, {
      prompt: target.name,
      subprompt: 'Cuanto más cerca, mejor.',
      usesMap: true,
      body: { kind: 'map-point', target: target.point, tolerance: pointTolerance(viewOf(ctx.pool, ctx.collection.view), ctx.difficulty) },
    });
  }
  const targetIds = shapesOf(target);
  if (!targetIds.length && !target.line) return null;
  return base(ctx, target, {
    prompt: target.name,
    subprompt: ctx.collection.locationNote,
    usesMap: true,
    body: { kind: 'map-feature', targetIds, lineId: target.line },
  });
}

// ------------------------------------------------------------------ Reconocer
export function genIdentify(ctx: GenContext, target: GeoItem): Question | null {
  const prompt = `¿Qué ${ctx.collection.noun} es ${thisWord(ctx.collection.gender)}?`;
  if (ctx.difficulty === 'avanzado') {
    return base(ctx, target, { prompt, subprompt: 'Escribe el nombre.', usesMap: true, focusItemId: target.id, body: nameText(ctx, target) });
  }
  const choice = nameChoice(ctx, target);
  if (!choice) return null;
  return base(ctx, target, { prompt, usesMap: true, focusItemId: target.id, body: { kind: 'choice', display: 'text', ...choice } });
}

// ------------------------------------------------------------------ Test y escritura
function fillTemplate(t: QuestionTemplate, item: GeoItem, ctx: GenContext, listValue?: string): string | null {
  let missing = false;
  const text = t.prompt.replace(/\{(\w+)\}/g, (_, key: string) => {
    if (key === t.pickFromList && listValue !== undefined) return listValue;
    const v = fieldText(item, key, ctx.names);
    if (!v) missing = true;
    return v ?? '';
  });
  return missing ? null : text;
}

function templatesFor(ctx: GenContext, target: GeoItem): QuestionTemplate[] {
  const all = ctx.sub.questions ?? [];
  const allowed = ctx.mode.questions ? all.filter((q) => ctx.mode.questions!.includes(q.id)) : all;
  return allowed.filter((q) => {
    const v = q.pickFromList ? fieldValue(target, q.pickFromList) : fieldValue(target, q.ask);
    return v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length);
  });
}

export function genQuiz(ctx: GenContext, target: GeoItem, asText = false): Question | null {
  for (const t of shuffle(templatesFor(ctx, target), ctx.rng)) {
    const answerOf = (i: GeoItem) => fieldText(i, t.ask, ctx.names);
    let prompt: string | null;
    let correct: string | null;
    let pool = candidates(ctx);
    if (t.pickFromList) {
      const list = fieldValue(target, t.pickFromList);
      if (!Array.isArray(list) || !list.length) continue;
      const raw = pick(list as string[], ctx.rng);
      const shown = ctx.names[raw]?.[0] ?? raw;
      prompt = fillTemplate(t, target, ctx, shown);
      correct = answerOf(target);
      pool = pool.filter((i) => {
        const l = fieldValue(i, t.pickFromList!);
        return !(Array.isArray(l) && (l as string[]).includes(raw));
      });
    } else {
      prompt = fillTemplate(t, target, ctx);
      correct = answerOf(target);
    }
    if (!prompt || !correct) continue;
    if (asText) {
      const accepted = [correct, ...(t.ask === 'name' ? target.aliases ?? [] : [])];
      const rivals = [...new Set(ctx.all.filter((i) => i.id !== target.id).map(answerOf).filter((x): x is string => Boolean(x)))].filter((r) => r !== correct);
      return base(ctx, target, {
        prompt,
        subprompt: 'Escribe la respuesta.',
        body: { kind: 'text', accepted, canonical: correct, rivals, hint: ctx.difficulty !== 'avanzado' ? `Empieza por «${correct.charAt(0)}»` : undefined },
      });
    }
    const distractors = pickDistractorValues(target, correct, pool, answerOf, optionCount(ctx.difficulty) - 1, ctx.rng);
    if (distractors.length < 1) continue;
    const labels = shuffle([correct, ...distractors], ctx.rng);
    const options = labels.map((l, i) => ({ id: `o${i}`, label: l }));
    return base(ctx, target, { prompt, body: { kind: 'choice', options, correctId: options[labels.indexOf(correct)].id, display: 'text' } });
  }
  return null;
}

// ------------------------------------------------------------------ Asociación
export function genMatch(ctx: GenContext, target: GeoItem): Question | null {
  const n = ctx.difficulty === 'principiante' ? 4 : ctx.difficulty === 'intermedio' ? 5 : 6;
  const leftKey = ctx.mode.left ?? 'name';
  const rightKey = ctx.mode.right ?? 'name';
  const usable = candidates(ctx).filter((i) => i.id !== target.id && supports(ctx.mode, i, ctx.sub, ctx.collection, ctx.hasShape));
  const chosen: GeoItem[] = [target];
  const seenL = new Set([fieldText(target, leftKey, ctx.names)]);
  const seenR = new Set([rightKey === 'silhouette' ? target.id : fieldText(target, rightKey, ctx.names)]);
  for (const i of shuffle(usable, ctx.rng)) {
    if (chosen.length >= n) break;
    const l = fieldText(i, leftKey, ctx.names);
    const r = rightKey === 'silhouette' ? i.id : fieldText(i, rightKey, ctx.names);
    if (!l || !r || seenL.has(l) || seenR.has(r)) continue;
    seenL.add(l);
    seenR.add(r);
    chosen.push(i);
  }
  if (chosen.length < 3) return null;
  const left = shuffle(chosen, ctx.rng).map((i) => ({ id: `L${i.id}`, label: fieldText(i, leftKey, ctx.names)! }));
  const right = shuffle(chosen, ctx.rng).map((i) =>
    rightKey === 'silhouette' ? { id: `R${i.id}`, label: i.name, silhouetteOf: i.id } : { id: `R${i.id}`, label: fieldText(i, rightKey, ctx.names)! },
  );
  const pairs = Object.fromEntries(chosen.map((i) => [`L${i.id}`, `R${i.id}`]));
  const noun = (key: string) => (key === 'name' ? ctx.collection.noun : (ctx.collection.fields.find((f) => f.key === key)?.label ?? key).toLowerCase());
  return base(ctx, target, {
    itemIds: chosen.map((i) => i.id),
    prompt: rightKey === 'silhouette' ? 'Relaciona cada nombre con su silueta' : `Relaciona cada ${noun(leftKey)} con su ${noun(rightKey)}`,
    subprompt: 'Toca un elemento de cada columna para unirlos.',
    explanation: '',
    facts: [],
    revealItemId: undefined,
    body: { kind: 'match', left, right, pairs },
  });
}

// ------------------------------------------------------------------ Comparar, ordenar e intervalos
function comparable(ctx: GenContext, target: GeoItem, field: string): GeoItem[] {
  const def = ctx.collection.fields.find((f) => f.key === field);
  const sameGroup = (i: GeoItem) =>
    (!def?.yearKey || i.data[def.yearKey] === target.data[def.yearKey]) && (!def?.sourceKey || i.data[def.sourceKey] === target.data[def.sourceKey] || field === 'area' || field === 'length' || field === 'elevation');
  return candidates(ctx).filter((i) => typeof fieldValue(i, field) === 'number' && sameGroup(i));
}

function valueText(field: string, v: number): string {
  const unit = FIELD_UNIT[field];
  if (field === 'year') return String(v);
  if (field === 'population') return formatCompact(v, 'hab.');
  return unit ? `${formatNumber(v)} ${unit}` : formatNumber(v);
}

/**
 * Elige elementos con valores suficientemente distintos para que la comparación no dependa
 * de matices. Si el conjunto es muy homogéneo (por ejemplo, los ochomiles), se relaja la
 * exigencia hasta pedir solo valores distintos.
 */
function pickSpread(target: GeoItem, others: GeoItem[], field: string, n: number, minRatio: number, ctx: GenContext): GeoItem[] {
  const val = (i: GeoItem) => fieldValue(i, field) as number;
  const shuffled = shuffle(others, ctx.rng);
  let best: GeoItem[] = [target];
  for (const ratio of [minRatio, 1 + (minRatio - 1) / 3, 1.0001]) {
    const chosen = [target];
    for (const o of shuffled) {
      if (chosen.length >= n) break;
      if (o.id === target.id) continue;
      const ok = chosen.every((c) => {
        const a = Math.abs(val(c));
        const b = Math.abs(val(o));
        if (field === 'year') return Math.abs(a - b) >= 1;
        return Math.max(a, b) / Math.max(Math.min(a, b), 1e-9) >= ratio;
      });
      if (ok) chosen.push(o);
    }
    if (chosen.length > best.length) best = chosen;
    if (best.length >= n) break;
  }
  return best;
}

export function genCompare(ctx: GenContext, target: GeoItem): Question | null {
  const field = ctx.mode.field!;
  const val = (i: GeoItem) => fieldValue(i, field) as number;
  const label = ctx.mode.label ?? 'más';
  if (ctx.mode.reference) {
    const ref = ctx.all.find((i) => i.id === ctx.mode.reference);
    if (!ref || ref.id === target.id) return null;
    const more = val(target) > val(ref);
    const noun = FIELD_NOUN[field] ?? field;
    const ratio = val(target) / val(ref);
    const ratioText = ratio >= 1 ? `${formatNumber(Math.round(ratio * 10) / 10)} veces la de ${ref.name}` : `${formatNumber(Math.round((1 / ratio) * 10) / 10)} veces menos que ${ref.name}`;
    return base(ctx, target, {
      prompt: `¿${target.name} tiene más o menos ${noun} que ${ref.name}?`,
      body: {
        kind: 'choice',
        display: 'text',
        options: [
          { id: 'mas', label: `Más que ${ref.name}` },
          { id: 'menos', label: `Menos que ${ref.name}` },
        ],
        correctId: more ? 'mas' : 'menos',
      },
      explanation: `${target.name}: ${valueText(field, val(target))}; ${ref.name}: ${valueText(field, val(ref))}. Es decir, ${ratioText}.`.replace(/\.\./g, '.'),
    });
  }
  const n = ctx.difficulty === 'avanzado' ? 3 : 2;
  const minRatio = ctx.difficulty === 'principiante' ? 1.6 : ctx.difficulty === 'intermedio' ? 1.25 : 1.1;
  const chosen = pickSpread(target, comparable(ctx, target, field), field, n, minRatio, ctx);
  if (chosen.length < 2) return null;
  const best = chosen.reduce((a, b) => (val(b) > val(a) ? b : a));
  const verb = /habitantes|superficie/.test(label) ? 'tiene' : 'es';
  return base(ctx, target, {
    prompt: `¿Cuál ${verb} ${label}?`,
    body: { kind: 'choice', display: 'text', options: shuffle(chosen, ctx.rng).map((i) => ({ id: i.id, label: i.name, itemId: i.id })), correctId: best.id },
    explanation: `${[...chosen].sort((a, b) => val(b) - val(a)).map((i) => `${i.name}: ${valueText(field, val(i))}`).join('; ')}.`.replace(/\.\.$/, '.'),
    revealItemIds: chosen.map((i) => i.id),
  });
}

export function genOrder(ctx: GenContext, target: GeoItem): Question | null {
  const field = ctx.mode.field!;
  const n = ctx.difficulty === 'principiante' ? 4 : ctx.difficulty === 'intermedio' ? 5 : 6;
  const minRatio = ctx.difficulty === 'principiante' ? 1.3 : 1.08;
  const chosen = pickSpread(target, comparable(ctx, target, field), field, n, minRatio, ctx);
  if (chosen.length < 3) return null;
  const ascending = Boolean(ctx.mode.ascending);
  const items = shuffle(chosen, ctx.rng).map((i) => {
    const v = fieldValue(i, field) as number;
    return { id: i.id, label: i.name, value: v, display: valueText(field, v) };
  });
  return base(ctx, target, {
    itemIds: chosen.map((i) => i.id),
    prompt: `Ordena ${ctx.mode.label ?? ''}`.trim(),
    subprompt: 'Arrastra los elementos o usa las flechas.',
    body: { kind: 'order', items, ascending, criterion: ctx.mode.label ?? '' },
    explanation: '',
    facts: [],
    revealItemIds: chosen.map((i) => i.id),
  });
}

export function bucketLabel(field: string, lo: number | null, hi: number | null): string {
  const unit = FIELD_UNIT[field] ?? '';
  const f = (v: number) => (field === 'population' ? formatCompact(v) : formatNumber(v));
  const u = unit && field !== 'population' ? ` ${unit}` : field === 'population' ? ' hab.' : '';
  if (lo === null && hi !== null) return `Menos de ${f(hi)}${u}`;
  if (hi === null && lo !== null) return `Más de ${f(lo)}${u}`;
  return `Entre ${f(lo!)} y ${f(hi!)}${u}`;
}

export function genRange(ctx: GenContext, target: GeoItem): Question | null {
  const field = ctx.mode.field!;
  const buckets = ctx.mode.buckets ?? [];
  if (!buckets.length) return null;
  const v = fieldValue(target, field) as number;
  const bounds: [number | null, number | null][] = [];
  bounds.push([null, buckets[0]]);
  for (let i = 0; i < buckets.length - 1; i++) bounds.push([buckets[i], buckets[i + 1]]);
  bounds.push([buckets[buckets.length - 1], null]);
  const idx = bounds.findIndex(([lo, hi]) => (lo === null || v >= lo) && (hi === null || v < hi));
  const n = optionCount(ctx.difficulty);
  let start = Math.max(0, idx - Math.floor(ctx.rng() * n));
  start = Math.min(start, Math.max(0, bounds.length - n));
  const shown = bounds.slice(start, start + n);
  const options = shown.map(([lo, hi], i) => ({ id: `b${start + i}`, label: bucketLabel(field, lo, hi) }));
  const noun = field === 'population' ? 'población' : FIELD_NOUN[field] ?? field;
  return base(ctx, target, {
    prompt: `¿Qué ${noun} tiene ${target.name}?`,
    body: { kind: 'choice', display: 'text', options, correctId: `b${idx}` },
    explanation: `${target.name}: ${valueText(field, v)}.`.replace(/\.\.$/, '.'),
  });
}

// ------------------------------------------------------------------ Siluetas
export function genSilhouette(ctx: GenContext, target: GeoItem): Question | null {
  const prompt = `¿Qué ${ctx.collection.noun} tiene esta forma?`;
  if (ctx.difficulty === 'avanzado') {
    return base(ctx, target, { prompt, subprompt: 'Escribe el nombre.', silhouetteOf: target.id, body: nameText(ctx, target) });
  }
  const choice = nameChoice(ctx, target, ctx.hasShape);
  if (!choice) return null;
  return base(ctx, target, { prompt, silhouetteOf: target.id, body: { kind: 'choice', display: 'text', ...choice } });
}

export function genSilhouettePick(ctx: GenContext, target: GeoItem): Question | null {
  const pool = candidates(ctx).filter((i) => ctx.hasShape(i) && typeof i.shape === 'string');
  const distractors = pickDistractorItems(target, pool, Math.min(optionCount(ctx.difficulty), 4) - 1, (i) => i.name, ctx.rng);
  if (distractors.length < 2) return null;
  const options = shuffle([target, ...distractors], ctx.rng).map((i) => ({ id: i.id, label: i.name, silhouetteOf: i.id, itemId: i.id }));
  return base(ctx, target, { prompt: `¿Cuál es la silueta de ${target.name}?`, body: { kind: 'choice', display: 'silhouette', options, correctId: target.id } });
}

// ------------------------------------------------------------------ Vecinos
export function genNeighbors(ctx: GenContext, target: GeoItem): Question | null {
  const neighborIds = (target.data.neighbors as string[] | undefined) ?? [];
  if (!neighborIds.length) return null;
  const byId = new Map(ctx.all.map((i) => [i.id, i]));
  const neighbors = neighborIds.map((id) => byId.get(id)).filter((x): x is GeoItem => Boolean(x));
  if (!neighbors.length) return null;
  if (ctx.difficulty === 'avanzado') {
    return base(ctx, target, {
      prompt: `Señala todos los países que limitan con ${target.name}`,
      subprompt: `Tiene ${neighbors.length === 1 ? '1 vecino' : `${neighbors.length} vecinos`} por tierra. Toca para marcar y pulsa «Comprobar».`,
      usesMap: true,
      focusItemId: target.id,
      body: { kind: 'map-multi', targetIds: neighbors.flatMap(shapesOf) },
      revealItemIds: neighbors.map((n) => n.id),
      explanation: `Vecinos de ${target.name}: ${neighbors.map((n) => n.name).join(', ')}.`,
    });
  }
  const correct = pick(neighbors, ctx.rng);
  const exclude = new Set([target.id, ...neighborIds]);
  const pool = candidates(ctx).filter((i) => !exclude.has(i.id));
  const distractors = pickDistractorItems(target, pool, optionCount(ctx.difficulty) - 1, (i) => i.name, ctx.rng);
  if (!distractors.length) return null;
  const options = shuffle([correct, ...distractors], ctx.rng).map((i) => ({ id: i.id, label: i.name, itemId: i.id }));
  return base(ctx, target, {
    prompt: `¿Cuál de estos países limita con ${target.name}?`,
    usesMap: false,
    body: { kind: 'choice', display: 'text', options, correctId: correct.id },
    revealItemIds: neighbors.map((n) => n.id),
    explanation: `Vecinos de ${target.name}: ${neighbors.map((n) => n.name).join(', ')}.`,
  });
}

// ------------------------------------------------------------------ Techos
export function genHighest(ctx: GenContext, target: GeoItem): Question | null {
  const ins = (target.data.highestIn as string[] | undefined) ?? [];
  const ofs = (target.data.highestOf as string[] | undefined) ?? [];
  const useContinent = ofs.length > 0 && ctx.rng() < 0.4;
  const place = useContinent ? pick(ofs, ctx.rng) : ins.length ? pick(ins, ctx.rng) : null;
  if (!place) return null;
  const pool = ctx.all.filter((i) => {
    const a = (i.data.highestIn as string[] | undefined) ?? [];
    const b = (i.data.highestOf as string[] | undefined) ?? [];
    return !a.includes(place) && !b.includes(place);
  });
  const distractors = pickDistractorItems(target, pool, optionCount(ctx.difficulty) - 1, (i) => i.name, ctx.rng);
  if (!distractors.length) return null;
  const options = shuffle([target, ...distractors], ctx.rng).map((i) => ({ id: i.id, label: i.name, itemId: i.id }));
  return base(ctx, target, {
    prompt: `¿Cuál es la montaña más alta de ${place}?`,
    body: { kind: 'choice', display: 'text', options, correctId: target.id },
    explanation: `${target.name}: ${formatNumber(target.data.elevation as number)} m.`,
  });
}

export function generate(ctx: GenContext, target: GeoItem): Question | null {
  switch (ctx.mode.type) {
    case 'locate':
      return genLocate(ctx, target);
    case 'identify':
      return genIdentify(ctx, target);
    case 'quiz':
      return genQuiz(ctx, target, false);
    case 'write':
      return genQuiz(ctx, target, true);
    case 'match':
      return genMatch(ctx, target);
    case 'compare':
      return genCompare(ctx, target);
    case 'order':
      return genOrder(ctx, target);
    case 'range':
      return genRange(ctx, target);
    case 'silhouette':
      return genSilhouette(ctx, target);
    case 'silhouette-pick':
      return genSilhouettePick(ctx, target);
    case 'neighbors':
      return genNeighbors(ctx, target);
    case 'highest':
      return genHighest(ctx, target);
    default:
      return null;
  }
}

/** Puntuación de una respuesta sobre el mapa por distancia. */
export function scorePoint(click: [number, number], target: [number, number], tol: { perfect: number; ok: number }) {
  const d = haversineKm(click, target);
  if (d <= tol.perfect) return { correct: true, quality: 1, distanceKm: d };
  if (d <= tol.ok) return { correct: true, quality: 1 - (0.5 * (d - tol.perfect)) / (tol.ok - tol.perfect), distanceKm: d };
  return { correct: false, quality: 0, distanceKm: d };
}

export const continentName = (k: string) => CONTINENT_NAMES[k] ?? capitalize(k);
