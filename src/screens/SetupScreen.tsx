import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTopic, useSkillProgress } from '../hooks/useData';
import { basePool, poolForDifficulty, supports, type PoolFilters } from '../engine/pool';
import { filterOptions } from '../data/catalog';
import { MODE_INFO, modeTitle } from '../engine/modes';
import type { Focus } from '../engine/session';
import { useGame } from '../state/game';
import { useSettings } from '../state/settings';
import { TopBar, Page, Chip, Segmented, Toggle, Field, PrimaryButton, Loading, ErrorBox } from '../components/ui';
import { Icon } from '../components/Icon';
import { CONTINENT_NAMES, formatNumber } from '../data/format';
import { masteryOf } from '../srs/mastery';
import type { Difficulty } from '../types';

const FOCUS: { value: Focus; label: string; hint: string }[] = [
  { value: 'adaptativo', label: 'Adaptativo', hint: 'Repasos, fallos y algo nuevo' },
  { value: 'nuevos', label: 'Solo nuevos', hint: 'Lo que aún no has visto' },
  { value: 'fallados', label: 'Solo fallados', hint: 'Lo que has fallado antes' },
  { value: 'repaso', label: 'Repaso general', hint: 'Lo ya estudiado, lo más olvidado primero' },
];

export const DIFFICULTIES: { value: Difficulty; label: string; hint: string }[] = [
  { value: 'principiante', label: 'Principiante', hint: 'Lo más conocido' },
  { value: 'intermedio', label: 'Intermedio', hint: 'Más contenido' },
  { value: 'avanzado', label: 'Avanzado', hint: 'Todo, sin ayudas' },
];

export function SetupScreen() {
  const { cat: catId, sub: subId, mode: modeParam } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const topic = useTopic(catId, subId);
  const settings = useSettings();
  const start = useGame((s) => s.start);
  const modeIndex = Number(modeParam ?? 0);

  const [filters, setFilters] = useState<PoolFilters>(() => ({
    continents: params.get('continents') ?? undefined,
    region: params.get('region') ?? undefined,
  }));
  const [difficulty, setDifficulty] = useState<Difficulty>(settings.difficulty);
  const [count, setCount] = useState(settings.count);
  const [timed, setTimed] = useState(settings.timed);
  const [seconds, setSeconds] = useState(settings.secondsPerQuestion);
  const [focus, setFocus] = useState<Focus>((params.get('focus') as Focus) ?? 'adaptativo');
  const [starting, setStarting] = useState(false);

  const progress = useSkillProgress(topic.data?.sub.skill);
  const mode = topic.data?.sub.modes[modeIndex];

  const stats = useMemo(() => {
    if (!topic.data || !mode) return undefined;
    const { sub, collection, hasShape } = topic.data;
    const usable = basePool(sub, collection, filters).filter((i) => supports(mode, i, sub, collection, hasShape));
    const pool = poolForDifficulty(usable, difficulty);
    let fresh = 0;
    let failed = 0;
    let studied = 0;
    for (const it of pool) {
      const s = progress?.get(it.id);
      if (!s || !s.reps) fresh++;
      else {
        studied++;
        if ((s.wrong > 0 || !s.lastCorrect) && masteryOf(s) < 4) failed++;
      }
    }
    return { pool: pool.length, usable: usable.length, fresh, failed, studied };
  }, [topic.data, mode, filters, difficulty, progress]);

  useEffect(() => {
    if (mode && MODE_INFO[mode.type]?.tool) navigate(`/c/${catId}/${subId}`, { replace: true });
  }, [mode, catId, subId, navigate]);

  if (topic.error) return <ErrorBox message={topic.error} action={<Link to="/">Volver al inicio</Link>} />;
  if (!topic.data) return <Loading />;
  const { cat, sub, collection } = topic.data;
  if (!mode) return <ErrorBox message="Esta modalidad no existe." action={<Link to={`/c/${cat.id}/${sub.id}`}>Volver</Link>} />;

  const blocked =
    !stats || stats.pool === 0 ? 'No hay elementos con estos filtros.' : focus === 'fallados' && stats.failed === 0 ? 'Todavía no has fallado nada en esta selección.' : focus === 'repaso' && stats.studied === 0 ? 'Todavía no has estudiado nada en esta selección.' : focus === 'nuevos' && stats.fresh === 0 ? 'Ya has visto todos los elementos de esta selección; prueba el modo adaptativo.' : null;

  const begin = async () => {
    setStarting(true);
    const parts = [cat.title, sub.title, modeTitle(mode)];
    const area = filters.continents ? CONTINENT_NAMES[filters.continents] : filters.region;
    await start({
      kind: 'tema',
      catId: cat.id,
      subId: sub.id,
      modeIndex,
      difficulty,
      count,
      timed,
      seconds,
      focus,
      filters,
      title: `${parts[1]}: ${parts[2]}${area ? ` (${area})` : ''}`,
    });
    navigate('/jugar');
  };

  return (
    <>
      <TopBar title={modeTitle(mode)} subtitle={`${cat.title}: ${sub.title}`} back={`/c/${cat.id}/${sub.id}`} color={cat.color} />
      <Page color={cat.color} className="max-w-2xl">
        <div className="flex items-start gap-3">
          <span className="grid size-12 shrink-0 place-items-center rounded-[12px] bg-[var(--cat)] text-white">
            <Icon name={MODE_INFO[mode.type].icon} size={24} />
          </span>
          <p className="text-ink-soft">{MODE_INFO[mode.type].description}</p>
        </div>

        {sub.filters?.map((f) => {
          // Las regiones se ofrecen dentro del continente elegido para no abrumar con decenas de opciones.
          if (f.key === 'region' && sub.filters?.some((x) => x.key === 'continents') && !filters.continents) return null;
          const opts = filterOptions(basePool(sub, collection, { includeOptional: filters.includeOptional }), f.key);
          if (opts.length < 2) return null;
          const value = filters[f.key];
          return (
            <Field key={f.key} label={f.label}>
              <div className="flex flex-wrap gap-2">
                <Chip active={!value} onClick={() => setFilters({ ...filters, [f.key]: undefined, ...(f.key === 'continents' ? { region: undefined } : {}) })}>
                  Todos
                </Chip>
                {opts
                  .filter((o) => f.key !== 'region' || !filters.continents || collection.items.some((i) => i.region === o && (i.continents ?? [i.continent]).includes(filters.continents)))
                  .map((o) => (
                    <Chip key={o} active={value === o} onClick={() => setFilters({ ...filters, [f.key]: o })}>
                      {f.key === 'continents' ? CONTINENT_NAMES[o] ?? o : o}
                    </Chip>
                  ))}
              </div>
            </Field>
          );
        })}

        {sub.optionalItems && (
          <div className="py-2">
            <Toggle checked={Boolean(filters.includeOptional)} onChange={(v) => setFilters({ ...filters, includeOptional: v })} label={sub.optionalItems.label} />
          </div>
        )}

        <Field label="Dificultad" hint={difficulty === 'avanzado' ? 'Incluye los elementos menos conocidos, respuestas escritas en el reconocimiento y mapas sin marcas.' : undefined}>
          <Segmented label="Dificultad" value={difficulty} onChange={setDifficulty} options={DIFFICULTIES} />
        </Field>

        <Field label="Enfoque">
          <div className="grid grid-cols-2 gap-2">
            {FOCUS.map((f) => (
              <button
                key={f.value}
                type="button"
                aria-pressed={focus === f.value}
                onClick={() => setFocus(f.value)}
                className={`min-h-16 rounded-[12px] border px-3 py-2 text-left ${focus === f.value ? 'border-transparent bg-ink text-paper' : 'border-rule bg-paper'}`}
              >
                <span className="block font-semibold leading-tight">{f.label}</span>
                <span className={`block text-[0.78rem] leading-snug ${focus === f.value ? 'text-paper/80' : 'text-ink-soft'}`}>{f.hint}</span>
              </button>
            ))}
          </div>
        </Field>

        <Field label="Preguntas">
          <Segmented label="Número de preguntas" value={count} onChange={setCount} options={[5, 10, 20, 30].map((n) => ({ value: n, label: String(n) }))} />
        </Field>

        <div className="py-2">
          <Toggle checked={timed} onChange={setTimed} label="Límite de tiempo" description="Cuenta atrás en cada pregunta." />
          {timed && (
            <div className="mt-2">
              <Segmented label="Segundos por pregunta" value={seconds} onChange={setSeconds} options={[10, 20, 30, 60].map((n) => ({ value: n, label: `${n} s` }))} />
            </div>
          )}
        </div>

        <div className="safe-bottom sticky bottom-0 -mx-4 mt-4 border-t border-rule bg-paper/95 px-4 pt-3 backdrop-blur sm:-mx-6 sm:px-6">
          <p className="mb-2 text-center text-[0.88rem] text-ink-soft" aria-live="polite">
            {blocked ??
              (stats &&
                `${formatNumber(stats.pool)} ${stats.pool === 1 ? 'elemento' : 'elementos'} en juego: ${formatNumber(stats.fresh)} sin ver, ${formatNumber(stats.failed)} con fallos.`)}
          </p>
          <PrimaryButton onClick={begin} disabled={Boolean(blocked) || starting}>
            {starting ? 'Preparando…' : 'Comenzar'}
          </PrimaryButton>
        </div>
      </Page>
    </>
  );
}
