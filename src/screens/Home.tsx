import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { useCatalog } from '../hooks/useData';
import { db } from '../db/db';
import { summarize, byCategory, recommend, weakPoints } from '../engine/insights';
import { Compass } from '../components/Compass';
import { ScaleBar, Loading, ErrorBox } from '../components/ui';
import { Icon } from '../components/Icon';
import { currentStreak, dayKey } from '../lib/dates';
import { useSettings } from '../state/settings';
import { formatNumber } from '../data/format';
import { isMemoryOnly } from '../db/storage';

const EXTRA = [
  { id: 'desafio', title: 'Desafío general', emoji: '🎯', color: '#C7781A', description: 'Preguntas variadas de todo lo que estudias, adaptadas a tu nivel.', to: '/desafio' },
  { id: 'progreso', title: 'Mi progreso', emoji: '📊', color: '#3B4D8F', description: 'Dominio por tema y zona, historial, rachas y repasos pendientes.', to: '/progreso' },
];

export function Home() {
  const { data: catalog, error } = useCatalog();
  const rows = useLiveQuery(() => db.progress.toArray(), []);
  const days = useLiveQuery(() => db.days.toArray(), []);
  const weak = useLiveQuery(async () => (catalog ? weakPoints(catalog) : []), [catalog]);
  const goal = useSettings((s) => s.dailyGoal);

  const summaries = useMemo(() => (catalog && rows ? summarize(catalog, rows) : []), [catalog, rows]);
  const cats = useMemo(() => byCategory(summaries), [summaries]);
  const recs = useMemo(() => recommend(summaries, weak ?? []), [summaries, weak]);
  const today = days?.find((d) => d.day === dayKey());
  const streak = currentStreak(new Set((days ?? []).filter((d) => d.answers > 0).map((d) => d.day)));
  const due = summaries.reduce((a, s) => a + s.due, 0);
  const answeredToday = today?.answers ?? 0;

  if (error) return <ErrorBox message={error} />;

  return (
    <main className="mx-auto w-full max-w-5xl px-4 pb-16 sm:px-6">
      <header className="safe-top flex items-center gap-4 pt-5">
        <Compass size={84} className="shrink-0" />
        <div className="min-w-0 flex-1">
          <h1 className="font-condensed text-[2.6rem] font-bold leading-none tracking-tight">Brújula</h1>
          <p className="mt-1 text-ink-soft">Tu cuaderno de geografía física y política</p>
        </div>
        <Link to="/ajustes" aria-label="Ajustes" className="grid size-11 place-items-center self-start rounded-full text-ink-soft hover:bg-paper-2">
          <Icon name="Settings" size={22} />
        </Link>
      </header>

      {isMemoryOnly() && (
        <p role="status" className="mt-4 rounded-[12px] border border-warn/50 bg-paper-2 px-3 py-2 text-[0.9rem]">
          Este navegador no permite guardar datos en el dispositivo: tu progreso se perderá al cerrar. Ábrela en una ventana normal o instálala para conservarlo.
        </p>
      )}

      <section aria-label="Hoy" className="mt-5 grid grid-cols-3 gap-2 text-center">
        <div className="col-span-3 rounded-[var(--radius-card)] border border-rule bg-paper px-4 py-3 text-left sm:col-span-1">
          <div className="flex items-baseline justify-between">
            <span className="text-[0.85rem] text-ink-soft">Hoy</span>
            <span className="text-[0.85rem] text-ink-soft">
              {formatNumber(answeredToday)} de {goal} respuestas
            </span>
          </div>
          <ScaleBar value={answeredToday / Math.max(goal, 1)} color="var(--color-chart)" className="mt-2" label="Objetivo diario" />
        </div>
        <Link to="/progreso" className="rounded-[var(--radius-card)] border border-rule bg-paper px-3 py-2.5 sm:col-span-1">
          <div className="text-[1.6rem] font-semibold leading-tight">{streak}</div>
          <div className="text-[0.8rem] text-ink-soft">{streak === 1 ? 'día de racha' : 'días de racha'}</div>
        </Link>
        <Link to="/progreso#repasos" className="col-span-2 rounded-[var(--radius-card)] border border-rule bg-paper px-3 py-2.5 sm:col-span-1">
          <div className="text-[1.6rem] font-semibold leading-tight">{formatNumber(due)}</div>
          <div className="text-[0.8rem] text-ink-soft">{due === 1 ? 'repaso pendiente' : 'repasos pendientes'}</div>
        </Link>
      </section>

      {recs.length > 0 && (
        <section className="mt-6" aria-labelledby="rumbo">
          <h2 id="rumbo" className="font-condensed text-[1.3rem] font-semibold">
            Próximo rumbo
          </h2>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {recs.map((r) => (
              <li key={r.to}>
                <Link to={r.to} className="flex min-h-16 items-center gap-3 rounded-[var(--radius-card)] border border-rule bg-paper py-2.5 pl-3 pr-2 hover:border-ink-faint">
                  <span className="h-10 w-1 shrink-0 rounded-full" style={{ background: r.color }} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold leading-snug">{r.title}</span>
                    <span className="block text-[0.85rem] leading-snug text-ink-soft">{r.detail}</span>
                  </span>
                  <Icon name="ChevronRight" className="shrink-0 text-ink-faint" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-7" aria-labelledby="leyenda">
        <h2 id="leyenda" className="sr-only">
          Categorías
        </h2>
        {!catalog ? (
          <Loading />
        ) : (
          <div className="border border-ink/60 p-[3px]">
            <div className="chart-grid-soft border border-ink/25 p-3 sm:p-4">
              <ul className="grid gap-x-6 sm:grid-cols-2">
                {catalog.categories.map((cat) => {
                  const c = cats.find((x) => x.cat.id === cat.id);
                  const pct = Math.round((c?.score ?? 0) * 100);
                  return (
                    <li key={cat.id} className="border-b border-rule last:border-b-0 sm:[&:nth-last-child(-n+2)]:border-b-0">
                      <CategoryRow to={`/c/${cat.id}`} emoji={cat.emoji} color={cat.color} title={cat.title} description={cat.description}>
                        <div className="mt-2 flex items-center gap-3">
                          <ScaleBar value={c?.score ?? 0} color={cat.color} className="flex-1" label={`Dominio de ${cat.title}`} />
                          <span className="w-24 text-right text-[0.8rem] text-ink-soft">{pct} % dominado</span>
                        </div>
                      </CategoryRow>
                    </li>
                  );
                })}
                {EXTRA.map((e) => (
                  <li key={e.id} className="border-b border-rule last:border-b-0 sm:[&:nth-last-child(-n+2)]:border-b-0">
                    <CategoryRow to={e.to} emoji={e.emoji} color={e.color} title={e.title} description={e.description} />
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}

function CategoryRow({ to, emoji, color, title, description, children }: { to: string; emoji: string; color: string; title: string; description: string; children?: React.ReactNode }) {
  return (
    <Link to={to} className="group flex gap-3.5 py-3.5">
      <span className="grid size-14 shrink-0 place-items-center rounded-[10px] border-2 text-[1.75rem]" style={{ borderColor: color, background: `color-mix(in oklab, ${color} 14%, transparent)` }} aria-hidden="true">
        {emoji}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1 font-condensed text-[1.3rem] font-semibold leading-tight group-hover:underline">
          {title}
          <Icon name="ChevronRight" size={18} className="text-ink-faint" />
        </span>
        <span className="mt-0.5 block text-[0.88rem] leading-snug text-ink-soft">{description}</span>
        {children}
      </span>
    </Link>
  );
}
