// Modo aprendizaje: fichas con los datos de cada elemento, su ubicación en el mapa y listas
// ordenables (por ejemplo, los países más y menos poblados de cada continente).
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import clsx from 'clsx';
import { useSkillProgress, useTopic } from '../hooks/useData';
import { basePool, type PoolFilters } from '../engine/pool';
import { filterOptions } from '../data/catalog';
import { CONTINENT_NAMES, fieldValue, formatValue } from '../data/format';
import { contextBBox, viewOf } from '../lib/geo';
import { normalize } from '../lib/text';
import { masteryOf } from '../srs/mastery';
import { GeoMap } from '../map/GeoMap';
import { ST } from '../map/palette';
import { ItemCard } from '../components/ItemCard';
import { TopBar, Chip, Loading, ErrorBox, MASTERY_VARS } from '../components/ui';
import { Icon } from '../components/Icon';
import { FullscreenButton } from '../components/FullscreenButton';
import type { GeoItem } from '../types';

export function LearnScreen() {
  const { cat: catId, sub: subId, mode: modeParam } = useParams();
  const topic = useTopic(catId, subId);
  const progress = useSkillProgress(topic.data?.sub.skill);
  const mode = topic.data?.sub.modes[Number(modeParam ?? 0)];
  const [filters, setFilters] = useState<PoolFilters>({});
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [asc, setAsc] = useState(false);
  const [selectedId, setSelectedId] = useState<string>();
  const [labels, setLabels] = useState(true);
  const [bigMap, setBigMap] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (mode?.sortBy) setSortKey(mode.sortBy);
  }, [mode?.sortBy]);

  const numericFields = useMemo(() => (topic.data ? topic.data.collection.fields.filter((f) => f.type === 'number' && !/Count$/.test(f.key)) : []), [topic.data]);

  const list = useMemo(() => {
    if (!topic.data) return [];
    const { sub, collection } = topic.data;
    let items = basePool(sub, collection, filters);
    const qn = normalize(query);
    if (qn) items = items.filter((i) => [i.name, ...(i.aliases ?? [])].some((n) => normalize(n).includes(qn)));
    if (sortKey) {
      const withValue = items.filter((i) => typeof fieldValue(i, sortKey) === 'number');
      withValue.sort((a, b) => ((fieldValue(a, sortKey) as number) - (fieldValue(b, sortKey) as number)) * (asc ? 1 : -1));
      return withValue;
    }
    return [...items].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [topic.data, filters, query, sortKey, asc]);

  const selected: GeoItem | undefined = list.find((i) => i.id === selectedId) ?? list[0];
  const idx = selected ? list.indexOf(selected) : -1;
  const inList = useMemo(() => new Set(list.map((i) => i.id)), [list]);
  const states = useMemo(() => {
    const out: Record<string, (typeof ST)[keyof typeof ST]> = {};
    const collection = topic.data?.collection;
    if (collection && collection.geometry !== 'point') for (const it of collection.items) if (!inList.has(it.id)) out[it.id] = ST.dim;
    if (selected) out[selected.id] = ST.focus;
    return out;
  }, [topic.data, inList, selected]);

  if (topic.error) return <ErrorBox message={topic.error} action={<Link to="/">Volver al inicio</Link>} />;
  if (!topic.data) return <Loading />;
  const { cat, sub, collection, names } = topic.data;
  const sortField = numericFields.find((f) => f.key === sortKey);
  const select = (id: string) => {
    setSelectedId(id);
    cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="flex h-dvh flex-col" style={{ '--cat': cat.color } as React.CSSProperties}>
      <TopBar title={`Fichas: ${sub.title}`} subtitle={cat.title} back={`/c/${cat.id}/${sub.id}`} color={cat.color} right={<FullscreenButton />} />
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <div className={clsx('relative shrink-0 md:h-auto md:flex-1', bigMap ? 'h-[calc(100%-4.5rem)]' : 'h-[40%]')}>
          <GeoMap
            collection={collection}
            items={list}
            states={states}
            labels={labels}
            accent={cat.color}
            fit={selected ? { bbox: contextBBox(selected, collection.view, 0.25), key: selected.id, maxZoom: collection.view[2] - collection.view[0] < 10 ? 11 : 6 } : { bbox: viewOf(list, collection.view), key: 'all' }}
            onPick={(p) => {
              const id = p.itemIds.find((x) => inList.has(x));
              if (id) select(id);
            }}
          />
          <div className="absolute bottom-3 left-3 z-10 flex gap-2">
            <button
              type="button"
              onClick={() => setLabels(!labels)}
              aria-pressed={labels}
              className="flex min-h-10 items-center gap-1.5 rounded-full border border-rule bg-paper/95 px-3 text-[0.88rem] shadow-[var(--shadow-lift)]"
            >
              <Icon name={labels ? 'Check' : 'X'} size={16} />
              Nombres
            </button>
            <button
              type="button"
              onClick={() => setBigMap(!bigMap)}
              aria-pressed={bigMap}
              className="flex min-h-10 items-center gap-1.5 rounded-full border border-rule bg-paper/95 px-3 text-[0.88rem] shadow-[var(--shadow-lift)] md:hidden"
            >
              <Icon name={bigMap ? 'Minimize2' : 'Maximize2'} size={16} />
              {bigMap ? 'Reducir mapa' : 'Ampliar mapa'}
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto md:w-[28rem] md:flex-none md:border-l md:border-rule">
          <div ref={cardRef} className="scroll-mt-2 px-4 pt-4">
            {selected ? (
              <>
                <ItemCard item={selected} collection={collection} names={names} mastery={masteryOf(progress?.get(selected.id))} />
                <div className="mt-4 flex items-center gap-2">
                  <button type="button" disabled={idx <= 0} onClick={() => setSelectedId(list[idx - 1]?.id)} className="grid size-12 place-items-center rounded-full border border-rule disabled:opacity-30" aria-label="Anterior">
                    <Icon name="ArrowLeft" />
                  </button>
                  <span className="flex-1 text-center text-[0.88rem] text-ink-soft">
                    {idx + 1} de {list.length}
                  </span>
                  <button type="button" disabled={idx >= list.length - 1} onClick={() => setSelectedId(list[idx + 1]?.id)} className="grid size-12 place-items-center rounded-full border border-rule disabled:opacity-30" aria-label="Siguiente">
                    <Icon name="ArrowLeft" className="rotate-180" />
                  </button>
                </div>
              </>
            ) : (
              <p className="text-ink-soft">No hay elementos con estos filtros.</p>
            )}
          </div>

          <div className="mt-5 border-t border-rule px-4 pb-10 pt-3">
            <div className="flex flex-wrap gap-2">
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar…"
                aria-label="Buscar"
                className="min-h-10 min-w-0 flex-1 rounded-full border border-rule bg-paper px-4"
              />
              {numericFields.length > 0 && (
                <select
                  value={sortKey ?? ''}
                  onChange={(e) => {
                    setSortKey(e.target.value || null);
                    setAsc(false);
                  }}
                  aria-label="Ordenar por"
                  className="min-h-10 rounded-full border border-rule bg-paper px-3"
                >
                  <option value="">A-Z</option>
                  {numericFields.map((f) => (
                    <option key={f.key} value={f.key}>
                      {f.label}
                    </option>
                  ))}
                </select>
              )}
              {sortKey && (
                <button type="button" onClick={() => setAsc(!asc)} className="min-h-10 rounded-full border border-rule px-3 text-[0.9rem]">
                  {asc ? 'De menos a más' : 'De más a menos'}
                </button>
              )}
            </div>
            {sub.filters?.map((f) => {
              // Las regiones se muestran dentro del continente elegido.
              if (f.key === 'region' && sub.filters?.some((x) => x.key === 'continents') && !filters.continents) return null;
              const opts = filterOptions(basePool(sub, collection, { continents: f.key === 'region' ? filters.continents : undefined }), f.key);
              if (opts.length < 2) return null;
              return (
                <div key={f.key} className="mt-2 flex flex-wrap gap-1.5">
                  <Chip active={!filters[f.key]} onClick={() => setFilters({ ...filters, [f.key]: undefined, ...(f.key === 'continents' ? { region: undefined } : {}) })}>
                    Todos
                  </Chip>
                  {opts.map((o) => (
                    <Chip key={o} active={filters[f.key] === o} onClick={() => setFilters({ ...filters, [f.key]: o, ...(f.key === 'continents' ? { region: undefined } : {}) })}>
                      {f.key === 'continents' ? CONTINENT_NAMES[o] ?? o : o}
                    </Chip>
                  ))}
                </div>
              );
            })}
            {sortField?.yearKey && <p className="mt-2 text-[0.8rem] text-ink-soft">Cada cifra lleva su año de referencia; las de años distintos no son del todo comparables.</p>}
            <ol className="mt-3 divide-y divide-rule">
              {list.map((it, i) => {
                const lv = masteryOf(progress?.get(it.id));
                const v = sortField ? fieldValue(it, sortField.key) : undefined;
                const year = sortField?.yearKey ? it.data[sortField.yearKey] : undefined;
                return (
                  <li key={it.id}>
                    <button type="button" onClick={() => select(it.id)} className={clsx('flex min-h-12 w-full items-center gap-3 py-2 text-left', it.id === selected?.id && 'font-semibold')}>
                      {sortField && <span className="w-8 shrink-0 text-right text-[0.85rem] tabular-nums text-ink-faint">{i + 1}</span>}
                      <span className="inline-block size-2.5 shrink-0 rounded-full" style={{ background: MASTERY_VARS[lv], outline: lv === 0 ? '1px solid var(--color-rule)' : undefined }} aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate">{it.name}</span>
                      {sortField && v !== undefined && (
                        <span className="shrink-0 text-[0.88rem] tabular-nums text-ink-soft">
                          {formatValue(v, sortField, it)}
                          {year ? <span className="text-ink-faint"> ({String(year)})</span> : null}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}
