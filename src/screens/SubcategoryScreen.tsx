import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { useCatalog } from '../hooks/useData';
import { findSub } from '../data/catalog';
import { db } from '../db/db';
import { summarize } from '../engine/insights';
import { MODE_INFO, modeTitle } from '../engine/modes';
import { TopBar, Page, MasteryBar, Loading, ErrorBox } from '../components/ui';
import { Icon } from '../components/Icon';
import { formatNumber } from '../data/format';
import { MASTERY_LABELS } from '../srs/mastery';
import type { ModeDef } from '../types';

export function modeLink(catId: string, subId: string, mode: ModeDef, index: number): string {
  if (mode.type === 'learn') return `/aprender/${catId}/${subId}/${index}`;
  if (mode.type === 'explore') return `/explorar/${catId}/${subId}`;
  if (mode.type === 'size') return `/tamano/${catId}/${subId}`;
  return `/c/${catId}/${subId}/${index}`;
}

export function SubcategoryScreen() {
  const { cat: catId, sub: subId } = useParams();
  const { data: catalog, error } = useCatalog();
  const found = catalog ? findSub(catalog, catId ?? '', subId ?? '') : undefined;
  const rows = useLiveQuery(() => (found ? db.progress.where('skill').equals(found.sub.skill).toArray() : []), [found?.sub.skill]);
  const summary = useMemo(() => (catalog && rows && found ? summarize(catalog, rows).find((s) => s.sub === found.sub) : undefined), [catalog, rows, found]);

  if (error) return <ErrorBox message={error} />;
  if (!catalog) return <Loading />;
  if (!found) return <ErrorBox message="Este tema no existe." action={<Link to="/">Volver al inicio</Link>} />;
  const { cat, sub } = found;
  const study = sub.modes.map((m, i) => ({ m, i })).filter(({ m }) => MODE_INFO[m.type].study);
  const play = sub.modes.map((m, i) => ({ m, i })).filter(({ m }) => !MODE_INFO[m.type].study);

  return (
    <>
      <TopBar title={sub.title} subtitle={cat.title} back={`/c/${cat.id}`} color={cat.color} />
      <Page color={cat.color}>
        <p className="max-w-prose text-ink-soft">{sub.description}</p>
        {summary && (
          <div className="mt-3 max-w-md">
            <MasteryBar levels={summary.levels} />
            <p className="mt-1.5 text-[0.85rem] text-ink-soft">
              {formatNumber(summary.levels[4])} {MASTERY_LABELS[4].toLowerCase()}s, {formatNumber(summary.levels[3])} {MASTERY_LABELS[3].toLowerCase()}s y {formatNumber(summary.levels[0])} sin estudiar, de {formatNumber(summary.total)}.
              {summary.due > 0 && <span className="font-medium text-chart"> {summary.due} pendientes de repaso.</span>}
            </p>
          </div>
        )}

        {study.length > 0 && (
          <section className="mt-6">
            <h2 className="font-condensed text-[1.15rem] font-semibold text-ink-soft">Estudiar</h2>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              {study.map(({ m, i }) => (
                <ModeTile key={i} to={modeLink(cat.id, sub.id, m, i)} icon={MODE_INFO[m.type].icon} title={modeTitle(m)} description={MODE_INFO[m.type].description} />
              ))}
            </div>
          </section>
        )}

        {play.length > 0 && (
          <section className="mt-6">
            <h2 className="font-condensed text-[1.15rem] font-semibold text-ink-soft">Practicar</h2>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {play.map(({ m, i }) => (
                <ModeTile key={i} to={modeLink(cat.id, sub.id, m, i)} icon={MODE_INFO[m.type].icon} title={modeTitle(m)} description={modeDescription(m)} solid />
              ))}
            </div>
          </section>
        )}
      </Page>
    </>
  );
}

function modeDescription(m: ModeDef): string {
  if (m.type === 'compare' && m.reference) return 'Más o menos que una referencia conocida.';
  if (m.type === 'match' && m.right === 'silhouette') return 'Une cada nombre con su silueta.';
  return MODE_INFO[m.type].description;
}

function ModeTile({ to, icon, title, description, solid }: { to: string; icon: string; title: string; description: string; solid?: boolean }) {
  return (
    <Link to={to} className="flex min-h-20 items-center gap-3 rounded-[var(--radius-card)] border border-rule bg-paper p-3 hover:border-[var(--cat)]">
      <span className={solid ? 'grid size-12 shrink-0 place-items-center rounded-[12px] bg-[var(--cat)] text-white' : 'grid size-12 shrink-0 place-items-center rounded-[12px] border-2 border-[var(--cat)] text-[var(--cat)]'}>
        <Icon name={icon} size={24} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold leading-snug">{title}</span>
        <span className="block text-[0.85rem] leading-snug text-ink-soft">{description}</span>
      </span>
    </Link>
  );
}
