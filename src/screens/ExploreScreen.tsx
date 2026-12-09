// Exploración libre: mapa sin preguntas ni tiempo. Por defecto sin nombres; al tocar un
// elemento se abre su ficha.
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useSkillProgress, useTopic } from '../hooks/useData';
import { basePool, type PoolFilters } from '../engine/pool';
import { filterOptions } from '../data/catalog';
import { CONTINENT_NAMES } from '../data/format';
import { viewOf } from '../lib/geo';
import { masteryOf } from '../srs/mastery';
import { GeoMap } from '../map/GeoMap';
import { ST, type StCode } from '../map/palette';
import { ItemCard } from '../components/ItemCard';
import { TopBar, Chip, Loading, ErrorBox, Sheet } from '../components/ui';
import { Icon } from '../components/Icon';
import { FullscreenButton } from '../components/FullscreenButton';

export function ExploreScreen() {
  const { cat: catId, sub: subId } = useParams();
  const topic = useTopic(catId, subId);
  const progress = useSkillProgress(topic.data?.sub.skill);
  const [filters, setFilters] = useState<PoolFilters>({});
  const [labels, setLabels] = useState(false);
  const [masteryView, setMasteryView] = useState(false);
  const [selectedId, setSelectedId] = useState<string>();

  const list = useMemo(() => (topic.data ? basePool(topic.data.sub, topic.data.collection, filters) : []), [topic.data, filters]);
  const inList = useMemo(() => new Set(list.map((i) => i.id)), [list]);
  const selected = list.find((i) => i.id === selectedId);
  const states = useMemo(() => {
    const out: Record<string, StCode> = {};
    const c = topic.data?.collection;
    if (c && c.geometry !== 'point') for (const it of c.items) if (!inList.has(it.id)) out[it.id] = ST.dim;
    if (selectedId && inList.has(selectedId)) out[selectedId] = ST.focus;
    return out;
  }, [topic.data, inList, selectedId]);
  const mastery = useMemo(() => {
    if (!masteryView) return undefined;
    const out: Record<string, number> = {};
    for (const it of list) out[it.id] = masteryOf(progress?.get(it.id));
    return out;
  }, [masteryView, list, progress]);

  if (topic.error) return <ErrorBox message={topic.error} action={<Link to="/">Volver al inicio</Link>} />;
  if (!topic.data) return <Loading />;
  const { cat, sub, collection, names } = topic.data;
  const filter = sub.filters?.[0];
  const opts = filter ? filterOptions(basePool(sub, collection, {}), filter.key) : [];

  return (
    <div className="flex h-dvh flex-col">
      <TopBar title={`Explorar: ${sub.title}`} subtitle={cat.title} back={`/c/${cat.id}/${sub.id}`} color={cat.color} right={<FullscreenButton />} />
      <div className="relative min-h-0 flex-1">
        <GeoMap
          collection={collection}
          items={list}
          states={states}
          mastery={collection.geometry === 'polygon' ? mastery : undefined}
          labels={labels}
          accent={cat.color}
          fit={{ bbox: viewOf(list, collection.view), key: `${filters.continents ?? ''}|${filters.region ?? ''}` }}
          onPick={(p) => {
            const id = p.itemIds.find((x) => inList.has(x));
            setSelectedId(id);
          }}
        />
        <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-col gap-2 p-2">
          {opts.length > 1 && filter && (
            <div className="pointer-events-auto flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
              <Chip active={!filters[filter.key]} onClick={() => setFilters({})}>
                Todos
              </Chip>
              {opts.map((o) => (
                <Chip key={o} active={filters[filter.key] === o} onClick={() => setFilters({ [filter.key]: o })}>
                  <span className="whitespace-nowrap">{filter.key === 'continents' ? CONTINENT_NAMES[o] ?? o : o}</span>
                </Chip>
              ))}
            </div>
          )}
        </div>
        <div className="absolute bottom-3 left-3 z-10 flex flex-col items-start gap-2">
          <button type="button" onClick={() => setLabels(!labels)} aria-pressed={labels} className="flex min-h-11 items-center gap-1.5 rounded-full border border-rule bg-paper/95 px-3.5 shadow-[var(--shadow-lift)]">
            <Icon name={labels ? 'Check' : 'X'} size={16} />
            Nombres
          </button>
          {collection.geometry === 'polygon' && (
            <button type="button" onClick={() => setMasteryView(!masteryView)} aria-pressed={masteryView} className="flex min-h-11 items-center gap-1.5 rounded-full border border-rule bg-paper/95 px-3.5 shadow-[var(--shadow-lift)]">
              <Icon name={masteryView ? 'Check' : 'X'} size={16} />
              Mi dominio
            </button>
          )}
        </div>
        {!selected && (
          <p className={`pointer-events-none absolute left-2 z-10 rounded-[10px] bg-paper/90 px-3 py-1.5 text-[0.85rem] text-ink-soft ${opts.length > 1 ? 'top-14' : 'top-2'}`}>
            Toca {collection.gender === 'f' ? 'una' : 'un'} {collection.noun} para ver su ficha.
          </p>
        )}
        <Sheet open={Boolean(selected)} onClose={() => setSelectedId(undefined)}>
          {selected && <ItemCard item={selected} collection={collection} names={names} mastery={masteryOf(progress?.get(selected.id))} compact className="pb-4" />}
        </Sheet>
      </div>
    </div>
  );
}
