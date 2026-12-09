import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { useCatalog } from '../hooks/useData';
import { findCategory } from '../data/catalog';
import { db } from '../db/db';
import { summarize } from '../engine/insights';
import { TopBar, Page, MasteryBar, MasteryLegend, Loading, ErrorBox } from '../components/ui';
import { Icon } from '../components/Icon';
import { formatNumber } from '../data/format';

export function CategoryScreen() {
  const { cat: catId } = useParams();
  const { data: catalog, error } = useCatalog();
  const rows = useLiveQuery(() => db.progress.toArray(), []);
  const cat = catalog ? findCategory(catalog, catId ?? '') : undefined;
  const summaries = useMemo(() => (catalog && rows ? summarize(catalog, rows).filter((s) => s.cat.id === catId) : []), [catalog, rows, catId]);

  if (error) return <ErrorBox message={error} />;
  if (!catalog) return <Loading />;
  if (!cat) return <ErrorBox message="Esta categoría no existe." action={<Link to="/">Volver al inicio</Link>} />;

  const groups: { name: string | undefined; subs: typeof cat.subcategories }[] = [];
  for (const sub of cat.subcategories) {
    const g = groups.find((x) => x.name === sub.group);
    if (g) g.subs.push(sub);
    else groups.push({ name: sub.group, subs: [sub] });
  }

  return (
    <>
      <TopBar title={`${cat.emoji} ${cat.title}`} back="/" color={cat.color} />
      <Page color={cat.color}>
        <p className="max-w-prose text-ink-soft">{cat.description}</p>
        <MasteryLegend className="mt-3" />
        {groups.map((g) => (
          <section key={g.name ?? 'todo'} className="mt-5">
            {g.name && <h2 className="mb-1 font-condensed text-[1.15rem] font-semibold text-ink-soft">{g.name}</h2>}
            <ul className="divide-y divide-rule border-y border-rule">
              {g.subs.map((sub) => {
                const s = summaries.find((x) => x.sub.id === sub.id);
                return (
                  <li key={sub.id}>
                    <Link to={`/c/${cat.id}/${sub.id}`} className="flex items-center gap-3 py-3.5 pr-1 hover:bg-paper-2/60">
                      <span className="min-w-0 flex-1">
                        <span className="block font-condensed text-[1.25rem] font-semibold leading-tight">{sub.title}</span>
                        <span className="block text-[0.88rem] leading-snug text-ink-soft">{sub.description}</span>
                        <span className="mt-2 flex items-center gap-3">
                          <MasteryBar levels={s?.levels ?? [sub.count ?? 0, 0, 0, 0, 0]} className="max-w-60 flex-1" />
                          <span className="text-[0.8rem] text-ink-soft">
                            {formatNumber(s?.studied ?? 0)} de {formatNumber(s?.total ?? sub.count ?? 0)}
                            {s && s.due > 0 && <span className="ml-2 font-medium text-chart">{s.due} por repasar</span>}
                          </span>
                        </span>
                      </span>
                      <Icon name="ChevronRight" className="shrink-0 text-ink-faint" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </Page>
    </>
  );
}
