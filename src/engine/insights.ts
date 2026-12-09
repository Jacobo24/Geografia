// Resúmenes de progreso, puntos débiles y recomendaciones.
import type { Catalog, Category, Subcategory } from '../types';
import { allSubs } from '../data/catalog';
import { db } from '../db/db';
import { masteryOf, masteryScore, type MasteryLevel } from '../srs/mastery';
import type { MemoryState } from '../srs/scheduler';
import { GAME_MODES } from './modes';
import { STARTER_PATH } from './challenge';
import { CONTINENT_NAMES } from '../data/format';

export interface SubSummary {
  key: string;
  cat: Category;
  sub: Subcategory;
  total: number;
  studied: number;
  levels: [number, number, number, number, number];
  due: number;
  correct: number;
  wrong: number;
  /** 0-1: media del dominio sobre todos los elementos del tema. */
  score: number;
}

/**
 * Resumen por tema a partir de las filas de progreso (una por elemento estudiado) y del nº
 * de elementos de cada tema que trae el catálogo. No necesita cargar las colecciones.
 */
export function summarize(catalog: Catalog, rows: MemoryState[], now = Date.now()): SubSummary[] {
  const bySkill = new Map<string, MemoryState[]>();
  for (const r of rows) {
    if (!bySkill.has(r.skill)) bySkill.set(r.skill, []);
    bySkill.get(r.skill)!.push(r);
  }
  const out: SubSummary[] = [];
  for (const { cat, sub } of allSubs(catalog)) {
    const states = bySkill.get(sub.skill) ?? [];
    const total = Math.max(sub.count ?? 0, states.length);
    const levels: SubSummary['levels'] = [0, 0, 0, 0, 0];
    let studied = 0;
    let due = 0;
    let correct = 0;
    let wrong = 0;
    let scoreSum = 0;
    for (const s of states) {
      if (!s.reps) continue;
      const lv = masteryOf(s);
      levels[lv]++;
      scoreSum += masteryScore(lv);
      studied++;
      correct += s.correct;
      wrong += s.wrong;
      if (s.due <= now) due++;
    }
    levels[0] = Math.max(0, total - studied);
    out.push({ key: `${cat.id}/${sub.id}`, cat, sub, total, studied, levels, due, correct, wrong, score: total ? scoreSum / total : 0 });
  }
  return out;
}

export interface CategorySummary {
  cat: Category;
  total: number;
  studied: number;
  levels: [number, number, number, number, number];
  due: number;
  score: number;
}

export function byCategory(summaries: SubSummary[]): CategorySummary[] {
  const map = new Map<string, CategorySummary>();
  for (const s of summaries) {
    const c = map.get(s.cat.id) ?? { cat: s.cat, total: 0, studied: 0, levels: [0, 0, 0, 0, 0] as CategorySummary['levels'], due: 0, score: 0 };
    c.total += s.total;
    c.studied += s.studied;
    c.due += s.due;
    c.score += s.score * s.total;
    s.levels.forEach((n, i) => (c.levels[i] += n));
    map.set(s.cat.id, c);
  }
  return [...map.values()].map((c) => ({ ...c, score: c.total ? c.score / c.total : 0 }));
}

export interface WeakPoint {
  key: string;
  cat: Category;
  sub: Subcategory;
  area: string;
  accuracy: number;
  count: number;
}

async function areaGroups(catalog: Catalog, lastN: number): Promise<WeakPoint[]> {
  const answers = await db.answers.orderBy('at').reverse().limit(lastN).toArray();
  const groups = new Map<string, { ok: number; n: number; skill: string; area: string }>();
  for (const a of answers) {
    if (!a.area) continue;
    const k = `${a.skill}|${a.area}`;
    const g = groups.get(k) ?? { ok: 0, n: 0, skill: a.skill, area: a.area };
    g.n++;
    if (a.correct) g.ok++;
    groups.set(k, g);
  }
  const subs = allSubs(catalog);
  const out: WeakPoint[] = [];
  for (const g of groups.values()) {
    const found = subs.find((x) => x.sub.skill === g.skill);
    if (!found) continue;
    out.push({ key: `${found.cat.id}/${found.sub.id}`, cat: found.cat, sub: found.sub, area: CONTINENT_NAMES[g.area] ?? g.area, accuracy: g.ok / g.n, count: g.n });
  }
  return out;
}

/** Combinaciones tema-zona con baja tasa de acierto en las últimas respuestas. */
export async function weakPoints(catalog: Catalog, lastN = 500): Promise<WeakPoint[]> {
  const all = await areaGroups(catalog, lastN);
  return all.filter((g) => g.count >= 5 && g.accuracy < 0.65).sort((a, b) => a.accuracy - b.accuracy).slice(0, 6);
}

/** Combinaciones tema-zona que ya dominas (mucho acierto con suficientes respuestas). */
export async function strongPoints(catalog: Catalog, lastN = 800): Promise<WeakPoint[]> {
  const all = await areaGroups(catalog, lastN);
  return all.filter((g) => g.count >= 8 && g.accuracy >= 0.85).sort((a, b) => b.accuracy * Math.log(b.count) - a.accuracy * Math.log(a.count)).slice(0, 6);
}

export interface Recommendation {
  kind: 'repaso' | 'debil' | 'continuar' | 'nuevo';
  title: string;
  detail: string;
  to: string;
  color: string;
}

export function playableModeIndex(sub: Subcategory, prefer: string[] = ['identify', 'quiz', 'locate']): number {
  for (const p of prefer) {
    const i = sub.modes.findIndex((m) => m.type === p);
    if (i >= 0) return i;
  }
  const i = sub.modes.findIndex((m) => GAME_MODES.includes(m.type));
  return Math.max(0, i);
}

export function recommend(summaries: SubSummary[], weak: WeakPoint[]): Recommendation[] {
  const recs: Recommendation[] = [];
  const dueSorted = summaries.filter((s) => s.due > 0).sort((a, b) => b.due - a.due);
  for (const s of dueSorted.slice(0, 2)) {
    recs.push({
      kind: 'repaso',
      title: `Repasar: ${s.sub.title}`,
      detail: `${s.cat.title}: ${s.due} ${s.due === 1 ? 'elemento pendiente' : 'elementos pendientes'} de repaso`,
      to: `/c/${s.cat.id}/${s.sub.id}/${playableModeIndex(s.sub)}?focus=repaso`,
      color: s.cat.color,
    });
  }
  for (const w of weak.slice(0, 2)) {
    const filterKey = w.sub.filters?.find((f) => f.key === 'continents') ? 'continents' : 'region';
    const areaKey = Object.entries(CONTINENT_NAMES).find(([, v]) => v === w.area)?.[0] ?? w.area;
    recs.push({
      kind: 'debil',
      title: `Reforzar: ${w.sub.title} (${w.area})`,
      detail: `${Math.round(w.accuracy * 100)} % de aciertos en tus últimas ${w.count} respuestas`,
      to: `/c/${w.cat.id}/${w.sub.id}/${playableModeIndex(w.sub, ['quiz', 'identify', 'locate'])}?focus=fallados&${filterKey}=${encodeURIComponent(areaKey)}`,
      color: w.cat.color,
    });
  }
  const started = summaries.filter((s) => s.studied > 0 && s.studied < s.total).sort((a, b) => b.studied / b.total - a.studied / a.total);
  if (started[0]) {
    const s = started[0];
    recs.push({
      kind: 'continuar',
      title: `Seguir con: ${s.sub.title}`,
      detail: `${s.cat.title}: llevas ${s.studied} de ${s.total}`,
      to: `/c/${s.cat.id}/${s.sub.id}/${playableModeIndex(s.sub)}?focus=nuevos`,
      color: s.cat.color,
    });
  }
  const next = STARTER_PATH.map((k) => summaries.find((s) => s.key === k)).find((s) => s && s.studied === 0);
  if (next) {
    recs.push({
      kind: 'nuevo',
      title: `Empezar: ${next.sub.title}`,
      detail: `${next.cat.title}: ${next.total} elementos por descubrir`,
      to: `/c/${next.cat.id}/${next.sub.id}`,
      color: next.cat.color,
    });
  }
  return recs.slice(0, 4);
}

export type { MasteryLevel };
