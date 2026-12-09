// Tamaño real: superposición de siluetas a la misma escala y comparación con una referencia
// conocida (por defecto, España).
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTopic } from '../hooks/useData';
import { normalize } from '../lib/text';
import { formatNumber } from '../data/format';
import { SizeCompare, type SizeShape } from '../components/SizeCompare';
import { TopBar, Page, Loading, ErrorBox } from '../components/ui';
import { Icon } from '../components/Icon';
import type { GeoItem } from '../types';

// Colores categóricos (validados para distinguirse entre sí con daltonismo) para 3 siluetas.
const COLORS = ['var(--color-cmp-1)', 'var(--color-cmp-2)', 'var(--color-cmp-3)'];

export function SizeScreen() {
  const { cat: catId, sub: subId } = useParams();
  const topic = useTopic(catId, subId);
  const [refId, setRefId] = useState<string>();
  const [others, setOthers] = useState<string[] | null>(null);
  const [query, setQuery] = useState('');

  // Herramienta de consulta: incluye también los territorios (por ejemplo, Groenlandia).
  const items = useMemo(() => (topic.data ? topic.data.collection.items.filter((i) => typeof i.shape === 'string' && topic.data!.hasShape(i)) : []), [topic.data]);
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const reference = byId.get(refId ?? '') ?? byId.get('pais:ESP') ?? items.find((i) => i.tier === 1);
  const compared = (others ?? ['pais:FRA', 'pais:GRL'].filter((id) => byId.has(id))).map((id) => byId.get(id)).filter((x): x is GeoItem => Boolean(x));

  const suggestions = useMemo(() => {
    const q = normalize(query);
    if (!q) return [];
    return items.filter((i) => normalize(i.name).includes(q) || i.aliases?.some((a) => normalize(a).includes(q))).slice(0, 6);
  }, [items, query]);

  if (topic.error) return <ErrorBox message={topic.error} action={<Link to="/">Volver al inicio</Link>} />;
  if (!topic.data) return <Loading />;
  const { cat, sub, collection } = topic.data;
  if (!reference || !collection.layer) return <ErrorBox message="Este tema no tiene siluetas para comparar." />;

  const shapes: SizeShape[] = [
    { id: reference.id, name: reference.name, layer: collection.layer, shape: reference.shape as string, color: 'var(--color-ink)', outline: true },
    ...compared.map((c, i) => ({ id: c.id, name: c.name, layer: collection.layer!, shape: c.shape as string, color: COLORS[i] })),
  ];
  const area = (i: GeoItem) => (typeof i.data.area === 'number' ? i.data.area : undefined);
  const refArea = area(reference);
  const add = (id: string) => {
    const cur = others ?? compared.map((c) => c.id);
    if (cur.includes(id) || id === reference.id) return;
    setOthers([...cur, id].slice(-3));
    setQuery('');
  };

  return (
    <>
      <TopBar title="Tamaño real" subtitle={`${cat.title}: ${sub.title}`} back={`/c/${cat.id}/${sub.id}`} color={cat.color} />
      <Page color={cat.color} className="max-w-3xl">
        <p className="max-w-prose text-[0.95rem] text-ink-soft">
          En los mapas habituales (Mercator) los territorios se agrandan cuanto más lejos están del ecuador. Aquí cada silueta se dibuja con una proyección equivalente centrada en ella misma y todas a la
          misma escala, así que las superficies se pueden comparar a simple vista. Arrastra las siluetas para superponerlas.
        </p>

        <div className="mt-4 grid gap-4 md:grid-cols-[1fr_16rem]">
          <SizeCompare shapes={shapes} className="rounded-[var(--radius-card)] border border-rule bg-paper p-2" />
          <div>
            <ul className="flex flex-col gap-2">
              {shapes.map((s, i) => {
                const it = i === 0 ? reference : compared[i - 1];
                const a = area(it);
                return (
                  <li key={s.id} className="flex items-start gap-2 rounded-[12px] border border-rule p-2.5">
                    <span
                      className="mt-1 inline-block size-3.5 shrink-0 rounded-sm"
                      style={i === 0 ? { border: '2px dashed var(--color-ink)' } : { background: s.color }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold leading-tight">
                        {it.name}
                        {i === 0 && <span className="font-normal text-ink-soft"> (referencia)</span>}
                      </p>
                      {a !== undefined && <p className="text-[0.88rem] text-ink-soft">{formatNumber(a)} km²</p>}
                      {i > 0 && a !== undefined && refArea !== undefined && (
                        <p className="text-[0.88rem]">{a >= refArea ? `${formatNumber(Math.round((a / refArea) * 10) / 10)} veces ${reference.name}` : `${formatNumber(Math.round((refArea / a) * 10) / 10)} veces menor que ${reference.name}`}</p>
                      )}
                    </div>
                    {i > 0 ? (
                      <button type="button" aria-label={`Quitar ${it.name}`} onClick={() => setOthers(compared.filter((c) => c.id !== it.id).map((c) => c.id))} className="grid size-9 place-items-center rounded-full text-ink-soft hover:bg-paper-2">
                        <Icon name="X" size={18} />
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            <div className="relative mt-3">
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={compared.length >= 3 ? 'Sustituir el más antiguo…' : 'Añadir para comparar…'}
                aria-label="Buscar para comparar"
                className="min-h-12 w-full rounded-[12px] border border-rule bg-paper px-3"
              />
              {suggestions.length > 0 && (
                <ul className="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-[12px] border border-rule bg-paper shadow-[var(--shadow-lift)]">
                  {suggestions.map((s) => (
                    <li key={s.id} className="flex">
                      <button type="button" onClick={() => add(s.id)} className="min-h-11 flex-1 px-3 text-left hover:bg-paper-2">
                        {s.name}
                      </button>
                      <button type="button" onClick={() => (setRefId(s.id), setQuery(''))} className="min-h-11 px-3 text-[0.8rem] text-ink-soft hover:bg-paper-2">
                        Usar de referencia
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <p className="mt-2 text-[0.78rem] text-ink-faint">Superficies oficiales de cada ficha; las siluetas usan la geometría simplificada de Natural Earth.</p>
          </div>
        </div>
      </Page>
    </>
  );
}
