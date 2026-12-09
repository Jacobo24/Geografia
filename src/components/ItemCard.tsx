// Ficha de un elemento geográfico: datos con su año y fuente, curiosidades y nivel de dominio.
import clsx from 'clsx';
import type { Collection, FieldDef, GeoItem } from '../types';
import { CONTINENT_NAMES, formatValue } from '../data/format';
import { loadSources } from '../data/loader';
import { useAsync } from '../hooks/useAsync';
import { MasteryBadge } from './ui';
import type { MasteryLevel } from '../srs/mastery';

export const isHydro = (collectionId: string) => /rios|mares|golfos|estrechos|lagos|rias|cascadas/.test(collectionId);

function refNames(v: unknown, f: FieldDef, names: Record<string, [string, string]>): string | null {
  if (!Array.isArray(v) || !v.length) return null;
  const list = v.map((x) => {
    const key = f.type === 'countries' ? `pais:${x}` : String(x);
    return names[key]?.[0] ?? String(x);
  });
  return list.join(', ');
}

export function ItemCard({
  item,
  collection,
  names,
  mastery,
  className,
  compact = false,
}: {
  item: GeoItem;
  collection: Collection;
  names: Record<string, [string, string]>;
  mastery?: MasteryLevel;
  className?: string;
  compact?: boolean;
}) {
  const sources = useAsync(() => loadSources(), []).data ?? {};
  const where = [item.region, item.continent && !item.region ? CONTINENT_NAMES[item.continent] : null].filter(Boolean).join(', ');
  const rows: { label: string; value: string; detail?: string }[] = [];
  for (const f of collection.fields) {
    if (f.key === 'continent' && item.region) continue;
    const v = f.key in item.data ? item.data[f.key] : (item as unknown as Record<string, unknown>)[f.key];
    let text: string | null;
    if (f.type === 'refs' || f.type === 'countries') text = refNames(v, f, names);
    else text = v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length) ? null : formatValue(v as never, f, item);
    if (!text) continue;
    const details: string[] = [];
    const year = f.yearKey ? item.data[f.yearKey] : f.year;
    if (year) details.push(String(year));
    const src = f.sourceKey ? item.data[f.sourceKey] : f.source;
    if (typeof src === 'string' && sources[src]) details.push(sources[src].title.replace(/\s*\(.*$/, ''));
    const note = f.noteKey ? item.data[f.noteKey] : f.note;
    if (typeof note === 'string' && note) details.push(note);
    if (f.type === 'number' && (src === 'calculada' || f.approx)) {
      if (!text.startsWith('≈')) text = `≈ ${text}`;
    }
    rows.push({ label: f.label, value: text, detail: details.join('; ') || undefined });
  }
  const srcNames = (item.src ?? collection.sources).map((s) => sources[s]?.title.replace(/\s*\(.*$/, '') ?? s);
  return (
    <article className={clsx('min-w-0', className)}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className={clsx('text-[1.7rem] leading-tight', isHydro(collection.id) ? 'hydro' : 'font-condensed font-semibold')}>{item.name}</h2>
        {mastery !== undefined && <MasteryBadge level={mastery} />}
      </div>
      {where && <p className="text-ink-soft">{where}</p>}
      {item.aliases?.length ? <p className="text-[0.88rem] text-ink-faint">También: {item.aliases.join(', ')}</p> : null}
      {rows.length > 0 && (
        <dl className={clsx('mt-3 grid gap-x-4 gap-y-2', compact ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2')}>
          {rows.map((r) => (
            <div key={r.label} className="border-t border-rule pt-1.5">
              <dt className="text-[0.8rem] text-ink-soft">{r.label}</dt>
              <dd className="font-medium">
                {r.value}
                {r.detail && <span className="ml-1 text-[0.78rem] font-normal text-ink-faint">({r.detail})</span>}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {item.facts?.length ? (
        <ul className="mt-4 space-y-1.5">
          {item.facts.map((f) => (
            <li key={f} className="flex gap-2">
              <svg viewBox="0 0 10 10" className="mt-[0.45em] size-2.5 shrink-0" aria-hidden="true">
                <path d="M5 0 L6.4 3.6 L10 5 L6.4 6.4 L5 10 L3.6 6.4 L0 5 L3.6 3.6 Z" fill="var(--color-chart)" />
              </svg>
              <span>{f}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {item.note && <p className="mt-3 text-[0.88rem] italic text-ink-soft">{item.note}</p>}
      {!compact && <p className="mt-4 text-[0.75rem] text-ink-faint">Fuentes: {[...new Set(srcNames)].join('; ')}</p>}
    </article>
  );
}
