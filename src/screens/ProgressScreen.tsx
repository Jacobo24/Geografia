// Mi progreso: resumen, actividad, mapa de dominio, progreso por categoría y por zona,
// fortalezas y debilidades, repasos pendientes e historial de partidas.
import { useMemo, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { useCatalog } from '../hooks/useData';
import { useAsync } from '../hooks/useAsync';
import { db } from '../db/db';
import { summarize, byCategory, weakPoints, strongPoints, playableModeIndex, type SubSummary } from '../engine/insights';
import { loadCollection } from '../data/loader';
import { basePool } from '../engine/pool';
import { masteryOf, masteryScore, MASTERY_LABELS, type MasteryLevel } from '../srs/mastery';
import { addDays, currentStreak, dayKey, formatDate, formatDay, longestStreak } from '../lib/dates';
import { CONTINENT_NAMES, formatDuration, formatNumber, formatPercent } from '../data/format';
import { MODE_INFO } from '../engine/modes';
import { GeoMap } from '../map/GeoMap';
import { TopBar, Page, StatTile, MasteryBar, MasteryLegend, Loading, Chip, Empty } from '../components/ui';
import { ColumnChart, LineChart, DataTable, type Datum } from '../components/charts';
import type { Catalog, Collection } from '../types';
import type { MemoryState } from '../srs/scheduler';

const COLOR = '#3B4D8F';

const MAP_OPTIONS = [
  { id: 'paises', label: 'Países: ubicación', collection: 'paises', skills: ['pais-ubicacion'] },
  { id: 'capitales', label: 'Capitales', collection: 'paises', skills: ['capital'] },
  { id: 'siluetas', label: 'Siluetas', collection: 'paises', skills: ['pais-silueta'] },
  { id: 'todo', label: 'Países: todo', collection: 'paises', skills: ['pais-ubicacion', 'capital', 'pais-silueta', 'pais-vecinos', 'pais-poblacion', 'pais-superficie'] },
  { id: 'provincias', label: 'Provincias de España', collection: 'espana-provincias', skills: ['es-provincia'] },
  { id: 'concellos', label: 'Municipios de Galicia', collection: 'galicia-concellos', skills: ['gal-concello'] },
  { id: 'eeuu', label: 'Estados de EE. UU.', collection: 'eeuu-estados', skills: ['eeuu-estado'] },
];

/** El progreso de capitales se guarda con ids «capital:XXX»; en el mapa se pinta el país. */
const toMapId = (itemId: string) => itemId.replace(/^capital:/, 'pais:');

export function ProgressScreen() {
  const { data: catalog } = useCatalog();
  const rows = useLiveQuery(() => db.progress.toArray(), []);
  const days = useLiveQuery(() => db.days.toArray(), []);
  const sessions = useLiveQuery(() => db.sessions.orderBy('startedAt').reverse().limit(40).toArray(), []);
  const weak = useLiveQuery(async () => (catalog ? weakPoints(catalog) : []), [catalog]);
  const strong = useLiveQuery(async () => (catalog ? strongPoints(catalog) : []), [catalog]);
  const summaries = useMemo(() => (catalog && rows ? summarize(catalog, rows) : []), [catalog, rows]);
  const cats = useMemo(() => byCategory(summaries), [summaries]);

  if (!catalog || !rows || !days) return <Loading />;

  const answers = days.reduce((a, d) => a + d.answers, 0);
  const correct = days.reduce((a, d) => a + d.correct, 0);
  const ms = days.reduce((a, d) => a + d.ms, 0);
  const activeDays = new Set(days.filter((d) => d.answers > 0).map((d) => d.day));
  const levels = summaries.reduce((acc, s) => acc.map((n, i) => n + s.levels[i]) as SubSummary['levels'], [0, 0, 0, 0, 0] as SubSummary['levels']);
  const due = summaries.reduce((a, s) => a + s.due, 0);

  return (
    <>
      <TopBar title="📊 Mi progreso" back="/" color={COLOR} />
      <Page color={COLOR}>
        <section className="grid grid-cols-2 gap-2 sm:grid-cols-3" aria-label="Resumen">
          <StatTile label="Dominados" value={formatNumber(levels[4])} detail={`Y ${formatNumber(levels[3])} ${levels[3] === 1 ? 'aprendido' : 'aprendidos'}`} />
          <StatTile label="En aprendizaje" value={formatNumber(levels[1] + levels[2])} detail={`${formatNumber(levels[0])} sin estudiar`} />
          <StatTile label="Respuestas" value={formatNumber(answers)} detail={answers ? `${formatPercent(correct / answers)} de aciertos` : 'Aún ninguna'} />
          <StatTile label="Tiempo de estudio" value={formatDuration(ms)} detail={`${activeDays.size} ${activeDays.size === 1 ? 'día' : 'días'} con actividad`} />
          <StatTile label="Racha actual" value={`${currentStreak(activeDays)} d`} detail={`Mejor racha: ${longestStreak(activeDays)} d`} />
          <StatTile label="Repasos pendientes" value={formatNumber(due)} detail={due ? 'Mejor hoy que mañana' : 'Al día'} />
        </section>

        {answers === 0 && (
          <div className="mt-5">
            <Empty title="Todavía no hay progreso que mostrar">
              Juega una partida o un <Link to="/desafio" className="underline">desafío general</Link> y aquí verás tu evolución.
            </Empty>
          </div>
        )}

        <Activity days={days} />
        <MasteryMap catalog={catalog} rows={rows} />

        <section className="mt-8" aria-labelledby="por-categoria">
          <h2 id="por-categoria" className="font-condensed text-[1.35rem] font-semibold">
            Por categoría
          </h2>
          <MasteryLegend className="mt-1" />
          <ul className="mt-3 divide-y divide-rule border-y border-rule">
            {cats.map((c) => (
              <li key={c.cat.id}>
                <details className="group py-3">
                  <summary className="flex cursor-pointer list-none flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-4">
                    <span className="flex items-center gap-2 sm:w-64">
                      <span aria-hidden="true">{c.cat.emoji}</span>
                      <span className="font-semibold">{c.cat.title}</span>
                    </span>
                    <span className="flex flex-1 items-center gap-3">
                      <MasteryBar levels={c.levels} className="flex-1" />
                      <span className="w-28 text-right text-[0.85rem] text-ink-soft">{formatPercent(c.score)} dominio</span>
                    </span>
                  </summary>
                  <ul className="mt-2 space-y-2 pl-7">
                    {summaries
                      .filter((s) => s.cat.id === c.cat.id)
                      .map((s) => (
                        <li key={s.key} className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-4">
                          <Link to={`/c/${s.cat.id}/${s.sub.id}`} className="text-[0.92rem] underline-offset-2 hover:underline sm:w-56">
                            {s.sub.title}
                          </Link>
                          <span className="flex flex-1 items-center gap-3">
                            <MasteryBar levels={s.levels} className="flex-1" />
                            <span className="w-28 text-right text-[0.8rem] text-ink-soft">
                              {s.studied} de {s.total}
                            </span>
                          </span>
                        </li>
                      ))}
                  </ul>
                </details>
              </li>
            ))}
          </ul>
        </section>

        <ByZone catalog={catalog} rows={rows} />

        <section className="mt-8 grid gap-6 md:grid-cols-2">
          <div>
            <h2 className="font-condensed text-[1.35rem] font-semibold">Puntos débiles</h2>
            <p className="text-[0.85rem] text-ink-soft">Temas y zonas con menos del 65 % de aciertos en tus últimas respuestas.</p>
            {weak?.length ? (
              <ul className="mt-2 space-y-2">
                {weak.map((w) => {
                  const filterKey = w.sub.filters?.find((f) => f.key === 'continents') ? 'continents' : 'region';
                  const areaKey = Object.entries(CONTINENT_NAMES).find(([, v]) => v === w.area)?.[0] ?? w.area;
                  return (
                    <li key={`${w.key}|${w.area}`}>
                      <Link
                        to={`/c/${w.cat.id}/${w.sub.id}/${playableModeIndex(w.sub, ['quiz', 'identify', 'locate'])}?focus=fallados&${filterKey}=${encodeURIComponent(areaKey)}`}
                        className="flex items-center gap-3 rounded-[12px] border border-rule px-3 py-2 hover:border-ink-faint"
                      >
                        <span className="h-8 w-1 rounded-full" style={{ background: w.cat.color }} />
                        <span className="flex-1">
                          <span className="block font-medium leading-snug">
                            {w.sub.title}: {w.area}
                          </span>
                          <span className="block text-[0.82rem] text-ink-soft">
                            {formatPercent(w.accuracy)} de aciertos en {w.count} respuestas. Practicar
                          </span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-2 text-[0.92rem] text-ink-soft">Aún no se detecta ninguno: hacen falta al menos 5 respuestas de un tema en una zona.</p>
            )}
          </div>
          <div>
            <h2 className="font-condensed text-[1.35rem] font-semibold">Fortalezas</h2>
            <p className="text-[0.85rem] text-ink-soft">Temas y zonas con un 85 % de aciertos o más.</p>
            {strong?.length ? (
              <ul className="mt-2 space-y-2">
                {strong.map((w) => (
                  <li key={`${w.key}|${w.area}`} className="flex items-center gap-3 rounded-[12px] border border-rule px-3 py-2">
                    <span className="h-8 w-1 rounded-full" style={{ background: w.cat.color }} />
                    <span className="flex-1">
                      <span className="block font-medium leading-snug">
                        {w.sub.title}: {w.area}
                      </span>
                      <span className="block text-[0.82rem] text-ink-soft">
                        {formatPercent(w.accuracy)} de aciertos en {w.count} respuestas
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-[0.92rem] text-ink-soft">Aparecerán cuando acumules aciertos en un tema y zona.</p>
            )}
          </div>
        </section>

        <section id="repasos" className="mt-8 scroll-mt-20">
          <h2 className="font-condensed text-[1.35rem] font-semibold">Pendientes de repaso</h2>
          {due ? (
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
              {summaries
                .filter((s) => s.due > 0)
                .sort((a, b) => b.due - a.due)
                .map((s) => (
                  <li key={s.key}>
                    <Link to={`/c/${s.cat.id}/${s.sub.id}/${playableModeIndex(s.sub)}?focus=repaso`} className="flex items-center gap-3 rounded-[12px] border border-rule px-3 py-2.5 hover:border-ink-faint">
                      <span className="h-8 w-1 rounded-full" style={{ background: s.cat.color }} />
                      <span className="flex-1">
                        <span className="block font-medium leading-snug">{s.sub.title}</span>
                        <span className="block text-[0.82rem] text-ink-soft">{s.cat.title}</span>
                      </span>
                      <span className="text-[1.2rem] font-semibold">{s.due}</span>
                    </Link>
                  </li>
                ))}
            </ul>
          ) : (
            <p className="mt-2 text-[0.92rem] text-ink-soft">No tienes repasos pendientes. Los elementos vuelven cuando la probabilidad de recordarlos baja del 90 %.</p>
          )}
        </section>

        <section className="mt-8" aria-labelledby="historial">
          <h2 id="historial" className="font-condensed text-[1.35rem] font-semibold">
            Historial de partidas
          </h2>
          {sessions?.filter((s) => s.questions > 0).length ? (
            <ol className="mt-2 divide-y divide-rule border-y border-rule">
              {sessions
                .filter((s) => s.questions > 0)
                .map((s) => (
                  <li key={s.id} className="flex items-center gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{s.topicTitle}</p>
                      <p className="text-[0.8rem] text-ink-soft">
                        {formatDate(s.startedAt)}, {s.mode === 'mixto' ? 'mixto' : MODE_INFO[s.mode]?.title.toLowerCase()}, {s.difficulty}, {formatDuration(s.durationMs)}
                      </p>
                    </div>
                    <span className="text-right">
                      <span className="block font-semibold">
                        {s.correct}/{s.questions}
                      </span>
                      <span className="block text-[0.78rem] text-ink-soft">{formatPercent(s.correct / s.questions)}</span>
                    </span>
                  </li>
                ))}
            </ol>
          ) : (
            <p className="mt-2 text-[0.92rem] text-ink-soft">Aún no has terminado ninguna partida.</p>
          )}
        </section>
      </Page>
    </>
  );
}

function Activity({ days }: { days: { day: string; answers: number; correct: number; ms: number }[] }) {
  const byDay = new Map(days.map((d) => [d.day, d]));
  const today = dayKey();
  const daily: Datum[] = Array.from({ length: 30 }, (_, i) => {
    const key = addDays(today, i - 29);
    const d = byDay.get(key);
    return { key, label: formatDay(key), value: d?.answers ?? 0, detail: d?.answers ? `${formatPercent(d.correct / d.answers)} de aciertos, ${formatDuration(d.ms)}` : 'sin actividad' };
  });
  // Acierto por semanas (lunes a domingo), últimas 12 semanas con actividad.
  const weeks = new Map<string, { answers: number; correct: number }>();
  for (const d of days) {
    if (!d.answers) continue;
    const [y, m, dd] = d.day.split('-').map(Number);
    const date = new Date(y, m - 1, dd, 12);
    const monday = addDays(d.day, -((date.getDay() + 6) % 7));
    const w = weeks.get(monday) ?? { answers: 0, correct: 0 };
    w.answers += d.answers;
    w.correct += d.correct;
    weeks.set(monday, w);
  }
  const weekly: Datum[] = [...weeks.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-12)
    .map(([key, w]) => ({ key, label: `sem. ${formatDay(key)}`, value: (w.correct / w.answers) * 100, detail: `${formatNumber(w.answers)} respuestas` }));

  return (
    <section className="mt-8 grid gap-6 md:grid-cols-2" aria-label="Evolución">
      <div>
        <h2 className="font-condensed text-[1.35rem] font-semibold">Respuestas por día</h2>
        <p className="text-[0.85rem] text-ink-soft">Últimos 30 días</p>
        <ColumnChart data={daily} valueLabel="respuestas" />
        <DataTable data={daily.filter((d) => d.value > 0)} valueLabel="Respuestas" />
      </div>
      <div>
        <h2 className="font-condensed text-[1.35rem] font-semibold">Aciertos por semana</h2>
        <p className="text-[0.85rem] text-ink-soft">Porcentaje de respuestas correctas</p>
        {weekly.length >= 2 ? (
          <>
            <LineChart data={weekly} valueLabel="aciertos" />
            <DataTable data={weekly} valueLabel="Aciertos" format={(n) => `${Math.round(n)} %`} />
          </>
        ) : (
          <p className="mt-3 text-[0.92rem] text-ink-soft">La evolución aparecerá cuando tengas actividad en al menos dos semanas.</p>
        )}
      </div>
    </section>
  );
}

function MasteryMap({ catalog, rows }: { catalog: Catalog; rows: MemoryState[] }) {
  const [optId, setOptId] = useState('paises');
  const opt = MAP_OPTIONS.find((o) => o.id === optId)!;
  const { data: collection } = useAsync(() => loadCollection(opt.collection), [opt.collection]);
  const [picked, setPicked] = useState<string>();
  void catalog;

  const mastery = useMemo(() => {
    if (!collection) return undefined;
    const bySkill = new Map<string, Map<string, MemoryState>>();
    for (const r of rows) {
      if (!opt.skills.includes(r.skill)) continue;
      if (!bySkill.has(r.skill)) bySkill.set(r.skill, new Map());
      bySkill.get(r.skill)!.set(toMapId(r.itemId), r);
    }
    const out: Record<string, number> = {};
    for (const it of collection.items) {
      const lv: number[] = opt.skills.map((sk) => masteryOf(bySkill.get(sk)?.get(it.id)));
      out[it.id] = Math.round(lv.reduce((a, b) => a + b, 0) / lv.length);
    }
    return out;
  }, [collection, rows, opt]);

  const pickedItem = collection?.items.find((i) => i.id === picked);
  return (
    <section className="mt-8" aria-labelledby="mapa-dominio">
      <h2 id="mapa-dominio" className="font-condensed text-[1.35rem] font-semibold">
        Mapa de lo que sabes
      </h2>
      <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
        {MAP_OPTIONS.map((o) => (
          <Chip key={o.id} active={o.id === optId} onClick={() => (setOptId(o.id), setPicked(undefined))}>
            <span className="whitespace-nowrap">{o.label}</span>
          </Chip>
        ))}
      </div>
      <div className="relative mt-2 h-[52vh] min-h-72 overflow-hidden rounded-[var(--radius-card)] border border-rule">
        {collection && (
          <GeoMap
            collection={collection as Collection}
            mastery={mastery}
            fit={{ bbox: collection.view, key: collection.id }}
            onPick={(p) => setPicked(p.itemIds[0])}
          />
        )}
        {pickedItem && mastery && (
          <p className="absolute bottom-2 left-2 z-10 rounded-[10px] bg-paper/95 px-3 py-1.5 text-[0.9rem] shadow-[var(--shadow-lift)]">
            <strong>{pickedItem.name}</strong>: {MASTERY_LABELS[(mastery[pickedItem.id] ?? 0) as MasteryLevel].toLowerCase()}
          </p>
        )}
      </div>
      <MasteryLegend className="mt-2" style={{ '--color-m0': 'var(--color-land)' } as CSSProperties} />
      {opt.skills.length > 1 && <p className="mt-1 text-[0.8rem] text-ink-soft">Media de los temas de países: ubicación, capital, silueta, vecinos, población y superficie.</p>}
    </section>
  );
}

function ByZone({ catalog, rows }: { catalog: Catalog; rows: MemoryState[] }) {
  const { data } = useAsync(async () => {
    const bySkill = new Map<string, Map<string, MemoryState>>();
    for (const r of rows) {
      if (!bySkill.has(r.skill)) bySkill.set(r.skill, new Map());
      bySkill.get(r.skill)!.set(r.itemId, r);
    }
    const continents = new Map<string, number[]>();
    const regions = new Map<string, { continent: string; levels: number[] }>();
    for (const cat of catalog.categories) {
      if (!['paises', 'rios', 'montes', 'miscelanea'].includes(cat.id)) continue;
      for (const sub of cat.subcategories) {
        const collection = await loadCollection(sub.collection);
        for (const it of basePool(sub, collection, {})) {
          const lv = masteryOf(bySkill.get(sub.skill)?.get(it.id));
          for (const c of it.continents ?? (it.continent ? [it.continent] : [])) {
            if (!CONTINENT_NAMES[c]) continue;
            const arr = continents.get(c) ?? [0, 0, 0, 0, 0];
            arr[lv]++;
            continents.set(c, arr);
          }
          if (cat.id === 'paises' && it.region && it.continent) {
            const r = regions.get(it.region) ?? { continent: it.continent, levels: [0, 0, 0, 0, 0] };
            r.levels[lv]++;
            regions.set(it.region, r);
          }
        }
      }
    }
    return { continents, regions };
  }, [catalog, rows]);

  if (!data) return null;
  const score = (lv: number[]) => {
    const n = lv.reduce((a, b) => a + b, 0);
    return n ? lv.reduce((a, c, i) => a + c * masteryScore(i as MasteryLevel), 0) / n : 0;
  };
  const continentList = [...data.continents.entries()].sort((a, b) => CONTINENT_NAMES[a[0]].localeCompare(CONTINENT_NAMES[b[0]], 'es'));
  return (
    <section className="mt-8" aria-labelledby="por-zona">
      <h2 id="por-zona" className="font-condensed text-[1.35rem] font-semibold">
        Por continente y región
      </h2>
      <p className="text-[0.85rem] text-ink-soft">Todo lo mundial: países, ríos, montes y miscelánea. Despliega un continente para ver sus regiones (temas de países).</p>
      <ul className="mt-3 divide-y divide-rule border-y border-rule">
        {continentList.map(([c, lv]) => (
          <li key={c}>
            <details className="py-3">
              <summary className="flex cursor-pointer list-none flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-4">
                <span className="font-semibold sm:w-64">{CONTINENT_NAMES[c]}</span>
                <span className="flex flex-1 items-center gap-3">
                  <MasteryBar levels={lv} className="flex-1" />
                  <span className="w-28 text-right text-[0.85rem] text-ink-soft">{formatPercent(score(lv))} dominio</span>
                </span>
              </summary>
              <ul className="mt-2 space-y-2 pl-4">
                {[...data.regions.entries()]
                  .filter(([, r]) => r.continent === c)
                  .sort((a, b) => a[0].localeCompare(b[0], 'es'))
                  .map(([name, r]) => (
                    <li key={name} className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-4">
                      <span className="text-[0.92rem] sm:w-56">{name}</span>
                      <span className="flex flex-1 items-center gap-3">
                        <MasteryBar levels={r.levels} className="flex-1" />
                        <span className="w-28 text-right text-[0.8rem] text-ink-soft">{formatPercent(score(r.levels))}</span>
                      </span>
                    </li>
                  ))}
              </ul>
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}
