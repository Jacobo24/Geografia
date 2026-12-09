// Partida en curso: enunciado, respuesta (mapa, opciones, escritura, asociación u
// ordenación) y corrección con la ubicación real.
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { useGame } from '../state/game';
import { useSettings } from '../state/settings';
import { itemMap } from '../data/loader';
import { subBySkill } from '../data/catalog';
import { useCatalog } from '../hooks/useData';
import { GeoMap, type MapPick } from '../map/GeoMap';
import { ST, type StCode } from '../map/palette';
import type { BBox, GeoItem, LngLat } from '../types';
import type { Outcome, Question } from '../engine/types';
import { evaluateFeature, evaluateMulti, evaluatePoint, TIMEOUT_OUTCOME, type MapPickInput } from '../engine/evaluate';
import { contextBBox, padBBox, unionBBox, viewOf } from '../lib/geo';
import { shapesOf } from '../engine/generators';
import { ChoiceAnswer } from '../play/ChoiceAnswer';
import { TextAnswer } from '../play/TextAnswer';
import { MatchAnswer } from '../play/MatchAnswer';
import { OrderAnswer } from '../play/OrderAnswer';
import { Feedback } from '../play/Feedback';
import { Silhouette } from '../components/Silhouette';
import { isHydro } from '../components/ItemCard';
import { ScaleBar, Loading, ErrorBox, SecondaryButton } from '../components/ui';
import { Icon } from '../components/Icon';
import { FullscreenButton } from '../components/FullscreenButton';

const CHALLENGE_COLOR = '#C7781A';

interface MapScene {
  states: Record<string, StCode>;
  shapeStates: Record<string, StCode>;
  shown?: GeoItem[];
  labels: boolean;
  marks?: { click?: LngLat; target?: LngLat };
  fit: BBox;
  visible: boolean;
}

/** Caja de varios elementos; los territorios muy dispersos (Francia con sus departamentos de
 * ultramar, por ejemplo) cuentan por su punto principal. */
function boxOf(items: (GeoItem | undefined)[], extra: LngLat[] = []): BBox | undefined {
  const compact = (i: GeoItem) => (i.bbox && (i.bbox[2] - i.bbox[0] < 60 || !i.point) ? i.bbox : i.point ? ([i.point[0], i.point[1], i.point[0], i.point[1]] as BBox) : undefined);
  return unionBBox([
    ...items.map((i) => (i ? compact(i) : undefined)),
    ...extra.map((p) => [p[0], p[1], p[0], p[1]] as BBox),
  ]);
}

export function PlayScreen() {
  const navigate = useNavigate();
  const { status, questions, index, config, contexts, answers, answer, next, finish, error, reset } = useGame();
  const autoAdvance = useSettings((s) => s.autoAdvance);
  const { data: catalog } = useCatalog();
  const q: Question | undefined = questions[index];
  const ctx = q ? contexts.get(q.skill) : undefined;
  const items = q ? itemMap(q.collectionId) : undefined;
  const answered = q ? answers.find((a) => a.question.id === q.id) : undefined;
  const target = q ? items?.get(q.itemIds[0]) : undefined;

  const [chosen, setChosen] = useState<string>();
  const [pick, setPick] = useState<MapPickInput & { name?: string }>();
  const [multi, setMulti] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState(config?.seconds ?? 0);

  const color = (q && catalog ? subBySkill(catalog, q.skill)?.cat.color : undefined) ?? CHALLENGE_COLOR;

  useEffect(() => {
    if (status === 'finished') navigate('/resultados', { replace: true });
    if (status === 'idle') navigate('/', { replace: true });
  }, [status, navigate]);

  useEffect(() => {
    setChosen(undefined);
    setPick(undefined);
    setMulti([]);
    setLeft(config?.seconds ?? 0);
  }, [q?.id, config?.seconds]);

  const submit = useCallback(
    async (o: Outcome) => {
      if (answered || busy) return;
      setBusy(true);
      await answer(o);
      setBusy(false);
    },
    [answered, busy, answer],
  );

  // Cuenta atrás.
  useEffect(() => {
    if (!config?.timed || answered || !q) return;
    const t = setInterval(() => setLeft((l) => l - 1), 1000);
    return () => clearInterval(t);
  }, [q, answered, config?.timed]);
  useEffect(() => {
    if (config?.timed && left <= 0 && q && !answered) void submit(TIMEOUT_OUTCOME);
  }, [left, config?.timed, q, answered, submit]);

  // Avance automático tras un acierto limpio.
  useEffect(() => {
    if (!autoAdvance || !answered?.outcome.correct || answered.outcome.quality < 1) return;
    const t = setTimeout(() => next(), 1200);
    return () => clearTimeout(t);
  }, [autoAdvance, answered, next]);

  // Enter para seguir.
  useEffect(() => {
    if (!answered) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) next();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [answered, next]);

  const scene: MapScene | undefined = useMemo(() => {
    if (!q || !ctx) return undefined;
    const coll = ctx.collection;
    const inPlay = ctx.difficulty === 'principiante' ? ctx.pool : ctx.all;
    const playView = viewOf(inPlay, coll.view);
    const s: MapScene = { states: {}, shapeStates: {}, labels: false, fit: playView, visible: q.usesMap };
    const body = q.body;
    const get = (id?: string) => (id ? items?.get(id) : undefined);
    const context = (list: (GeoItem | undefined)[], extra: LngLat[] = [], share = 0.2) => {
      const b = boxOf(list, extra);
      return b ? contextBBox({ bbox: b }, coll.view, share) : playView;
    };

    if (body.kind === 'map-feature' && coll.geometry === 'polygon') {
      const active = new Set(inPlay.map((i) => i.id));
      for (const it of coll.items) if (!active.has(it.id)) for (const sh of shapesOf(it)) s.shapeStates[sh] = ST.dim;
    }

    if (!answered) {
      if (body.kind === 'map-feature') {
        if (pick?.shapeIds[0]) s.shapeStates[pick.shapeIds[0]] = ST.selected;
      } else if (body.kind === 'map-point') {
        s.shown = ctx.difficulty === 'avanzado' ? [] : inPlay;
        if (pick) s.marks = { click: pick.lngLat };
        if (pick?.snapped) s.states[pick.snapped.id] = ST.selected;
      } else if (body.kind === 'map-multi') {
        const focus = get(q.focusItemId);
        if (focus) s.states[focus.id] = ST.focus;
        for (const sh of multi) s.shapeStates[sh] = ST.selected;
        // Encuadre del país y su entorno (vecinos incluidos, sin señalarlos).
        const around = boxOf([focus, ...(q.revealItemIds ?? []).map(get)]);
        s.fit = around ? padBBox(around, 0.25, 2) : context([focus], [], 0.3);
      } else if (q.focusItemId) {
        const focus = get(q.focusItemId);
        if (focus) {
          s.states[focus.id] = ST.focus;
          s.shown = [focus];
          s.fit = contextBBox(focus, coll.view, 0.3);
        }
      }
      return s;
    }

    // Corrección: se muestra siempre la ubicación real.
    const o = answered.outcome;
    s.labels = true;
    if (body.kind === 'map-feature') {
      const chosenItem = pick?.snapped ? undefined : get(pickedItemId(pick, items, target?.id));
      if (target) s.states[target.id] = o.correct ? ST.correct : ST.reveal;
      if (!o.correct && o.chosenFeatureId) s.shapeStates[o.chosenFeatureId] = ST.wrong;
      s.shown = [target, chosenItem].filter((x): x is GeoItem => Boolean(x));
      s.fit = context(s.shown, o.clickPoint ? [o.clickPoint] : []);
      s.visible = true;
    } else if (body.kind === 'map-point') {
      const snappedItem = get(pick?.snapped?.id);
      s.marks = { click: o.clickPoint, target: body.target };
      s.shown = [target, snappedItem !== target ? snappedItem : undefined].filter((x): x is GeoItem => Boolean(x));
      if (target) s.states[target.id] = ST.correct;
      if (snappedItem && snappedItem !== target) s.states[snappedItem.id] = ST.wrong;
      s.fit = context([target], o.clickPoint ? [o.clickPoint] : [], 0.12);
      s.visible = true;
    } else if (body.kind === 'map-multi') {
      const focus = get(q.focusItemId);
      const r = evaluateMulti(q, multi);
      if (focus) s.states[focus.id] = ST.focus;
      for (const sh of r.hit) s.shapeStates[sh] = ST.correct;
      for (const sh of r.missed) s.shapeStates[sh] = ST.reveal;
      for (const sh of r.extra) s.shapeStates[sh] = ST.wrong;
      const neighbors = (q.revealItemIds ?? []).map(get);
      s.shown = [focus, ...neighbors].filter((x): x is GeoItem => Boolean(x));
      s.fit = context(s.shown, [], 0.25);
      s.visible = true;
    } else {
      const reveal = [...(q.revealItemIds ?? []), ...(q.revealItemId ? [q.revealItemId] : [])].map(get).filter((x): x is GeoItem => Boolean(x && (x.point || x.shape || x.line)));
      const uniq = [...new Map(reveal.map((i) => [i.id, i])).values()];
      for (const it of uniq) s.states[it.id] = ST.selected;
      if (body.kind === 'choice') {
        const best = get(body.options.find((op) => op.id === body.correctId)?.itemId);
        if (best) s.states[best.id] = ST.correct;
        const wrong = get(body.options.find((op) => op.id === chosen)?.itemId);
        if (wrong && !o.correct) {
          s.states[wrong.id] = ST.wrong;
          if (!uniq.includes(wrong)) uniq.push(wrong);
        }
      }
      if (target && uniq.includes(target) && body.kind !== 'choice') s.states[target.id] = ST.correct;
      if (q.focusItemId && target) s.states[target.id] = o.correct ? ST.correct : ST.reveal;
      s.shown = uniq;
      s.visible = q.usesMap || uniq.length > 0;
      if (uniq.length) s.fit = q.focusItemId && target ? contextBBox(target, coll.view, 0.22) : context(uniq);
    }
    return s;
  }, [q, ctx, items, answered, pick, multi, chosen, target]);

  const onPick = useCallback(
    (p: MapPick) => {
      if (!q || answered) return;
      if (q.body.kind === 'map-feature') {
        if (!p.shapeIds.length) return;
        const name = p.itemIds.map((id) => items?.get(id)?.name).find(Boolean);
        setPick({ lngLat: p.lngLat, shapeIds: p.shapeIds, name });
      } else if (q.body.kind === 'map-point') {
        const hit = p.itemIds.map((id) => items?.get(id)).find((it) => it?.point);
        setPick(hit ? { lngLat: hit.point!, shapeIds: [], snapped: { id: hit.id, name: hit.name, point: hit.point! } } : { lngLat: p.lngLat, shapeIds: [] });
      } else if (q.body.kind === 'map-multi') {
        const focusShapes = new Set(shapesOf(items?.get(q.focusItemId ?? '') ?? ({ shape: [] } as unknown as GeoItem)));
        const sh = p.shapeIds.find((x) => !focusShapes.has(x));
        if (!sh) return;
        setMulti((cur) => (cur.includes(sh) ? cur.filter((x) => x !== sh) : [...cur, sh]));
      }
    },
    [q, answered, items],
  );

  if (status === 'loading' || status === 'idle') return <Loading label="Preparando la partida…" />;
  if (status === 'error' || !config)
    return (
      <ErrorBox
        message={error ?? 'No se ha podido preparar la partida.'}
        action={
          <Link to="/" onClick={() => reset()} className="font-semibold underline">
            Volver al inicio
          </Link>
        }
      />
    );
  if (!q || !ctx) return <Loading />;

  const body = q.body;
  const onMap = body.kind === 'map-feature' || body.kind === 'map-point' || body.kind === 'map-multi';
  const quit = async () => {
    if (answers.length) {
      await finish();
      navigate('/resultados', { replace: true });
    } else {
      const back = config.kind === 'tema' ? `/c/${config.catId}/${config.subId}/${config.modeIndex}` : '/desafio';
      reset();
      navigate(back, { replace: true });
    }
  };
  const confirmMap = () => {
    if (!pick && body.kind !== 'map-multi') return;
    if (body.kind === 'map-feature') void submit(evaluateFeature(q, pick!, pick!.name));
    else if (body.kind === 'map-point') void submit(evaluatePoint(q, pick!, q.itemIds[0]));
    else if (body.kind === 'map-multi') void submit(evaluateMulti(q, multi));
  };
  const dontKnow = () => void submit({ correct: false, quality: 0, feedback: 'No pasa nada: así se aprende.' });
  const silhouetteShape = q.silhouetteOf ? shapeOfItem(items?.get(q.silhouetteOf)) : undefined;
  const shapeOf = (id: string) => shapeOfItem(items?.get(id));
  const showMap = Boolean(scene?.visible);
  const isLast = index + 1 >= questions.length;

  const prompt = (
    <div className={clsx(onMap && !answered && 'pointer-events-none')}>
      {q.isRetry && <p className="mb-1 inline-block rounded-full bg-chart-soft px-2 py-0.5 text-[0.75rem] font-medium text-chart">Otra vez, para fijarlo</p>}
      {onMap && body.kind !== 'map-multi' ? (
        <>
          <p className="text-[0.82rem] text-ink-soft">Señala en el mapa</p>
          <p className={clsx('text-[1.6rem] leading-tight', isHydro(q.collectionId) ? 'hydro' : 'font-condensed font-semibold')}>{q.prompt}</p>
        </>
      ) : (
        <p className="font-condensed text-[1.45rem] font-semibold leading-tight">{q.prompt}</p>
      )}
      {q.subprompt && !answered && <p className="mt-0.5 text-[0.85rem] text-ink-soft">{q.subprompt}</p>}
    </div>
  );

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-paper" style={{ '--cat': color } as CSSProperties}>
      <header className="safe-top shrink-0 border-b border-rule">
        <div className="flex h-14 items-center gap-3 px-2">
          <button type="button" onClick={quit} aria-label="Terminar la partida" className="grid size-11 place-items-center rounded-full text-ink-soft hover:bg-paper-2">
            <Icon name="X" size={22} />
          </button>
          <ScaleBar value={(index + (answered ? 1 : 0)) / questions.length} color={color} className="flex-1" label="Progreso de la partida" />
          <span className="w-14 text-right text-[0.9rem] tabular-nums text-ink-soft">
            {index + 1}/{questions.length}
          </span>
          <FullscreenButton className="grid size-10 shrink-0 place-items-center rounded-full text-ink-soft hover:bg-paper-2" />
          {config.timed && (
            <span className={clsx('flex w-14 items-center gap-1 text-[0.95rem] tabular-nums', left <= 5 && !answered ? 'font-semibold text-bad' : 'text-ink-soft')} aria-label={`${Math.max(0, left)} segundos`}>
              <Icon name="Clock" size={16} />
              {Math.max(0, left)}
            </span>
          )}
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1 flex-col md:landscape:flex-row">
        <div
          className={clsx(
            'relative min-h-0 md:landscape:h-auto md:landscape:flex-1',
            showMap ? (q.usesMap ? 'flex-1' : 'h-[38%] shrink-0') : 'h-0 md:landscape:block',
          )}
        >
          <GeoMap
            collection={ctx.collection}
            items={scene?.shown}
            states={scene?.states}
            shapeStates={scene?.shapeStates}
            labels={scene?.labels}
            marks={scene?.marks}
            fit={scene ? { bbox: scene.fit, key: `${q.id}-${answered ? 'r' : 'a'}`, maxZoom: ctx.collection.view[2] - ctx.collection.view[0] < 10 ? 11 : 7 } : undefined}
            interactive={onMap && !answered}
            onPick={onPick}
            accent={color}
          />
          {onMap && !answered && <div className="absolute inset-x-2 top-2 z-10 rounded-[14px] border border-rule bg-paper/94 px-3.5 py-2.5 shadow-[var(--shadow-lift)] backdrop-blur md:landscape:hidden">{prompt}</div>}
        </div>

        <section
          className={clsx(
            'safe-bottom flex min-h-0 flex-col gap-3 overflow-y-auto border-rule px-4 pt-3 md:landscape:w-[26rem] md:landscape:flex-none md:landscape:border-l',
            showMap && q.usesMap ? 'max-h-[58%] shrink-0 border-t md:landscape:max-h-none' : 'flex-1',
          )}
        >
          <div className={clsx(onMap && !answered && 'hidden md:landscape:block')}>{prompt}</div>

          {q.silhouetteOf && silhouetteShape && ctx.collection.layer && (
            <div className="grid place-items-center py-1">
              <Silhouette layer={ctx.collection.layer} shape={silhouetteShape} size={260} className={clsx('h-auto w-full max-w-[15rem] text-[var(--cat)]', answered && 'opacity-80')} title="Silueta" />
            </div>
          )}

          {!answered && onMap && (
            <div className="flex gap-2">
              <SecondaryButton onClick={dontKnow} className="px-4">
                No lo sé
              </SecondaryButton>
              <button
                type="button"
                onClick={confirmMap}
                disabled={body.kind === 'map-multi' ? multi.length === 0 : !pick}
                className="min-h-12 flex-1 rounded-[12px] bg-[var(--cat)] font-semibold text-white disabled:opacity-40"
              >
                {body.kind === 'map-multi' ? `Comprobar (${multi.length})` : pick ? 'Confirmar' : 'Toca el mapa'}
              </button>
            </div>
          )}

          {body.kind === 'choice' && (!answered || !q.usesMap) && (
            <ChoiceAnswer
              key={`choice-${q.id}`}
              q={q}
              layer={ctx.collection.layer}
              shapeOf={shapeOf}
              chosen={chosen}
              done={Boolean(answered)}
              compact={q.usesMap}
              onAnswer={(o, id) => {
                setChosen(id);
                void submit(o);
              }}
            />
          )}
          {body.kind === 'text' && !answered && <TextAnswer key={`text-${q.id}`} q={q} done={false} onAnswer={(o) => void submit(o)} />}
          {body.kind === 'match' && <MatchAnswer key={`match-${q.id}`} q={q} done={Boolean(answered)} onAnswer={(o) => void submit(o)} layer={ctx.collection.layer} shapeOf={shapeOf} />}
          {body.kind === 'order' && <OrderAnswer key={`order-${q.id}`} q={q} done={Boolean(answered)} onAnswer={(o) => void submit(o)} />}

          {answered && <Feedback key={`feedback-${q.id}`} answered={answered} item={body.kind === 'match' || body.kind === 'order' ? undefined : target} collection={ctx.collection} names={ctx.names} onNext={next} isLast={isLast} />}
          <div className="h-2 shrink-0" />
        </section>
      </div>
    </div>
  );
}

function shapeOfItem(item?: GeoItem): string | undefined {
  return typeof item?.shape === 'string' ? item.shape : undefined;
}

function pickedItemId(pick: (MapPickInput & { name?: string }) | undefined, items: Map<string, GeoItem> | undefined, targetId?: string): string | undefined {
  if (!pick || !items) return undefined;
  for (const sh of pick.shapeIds) {
    for (const it of items.values()) {
      if (it.id === targetId) continue;
      const shapes = typeof it.shape === 'string' ? [it.shape] : it.shape ?? [];
      if (shapes.includes(sh) || (it.line && sh === `line:${it.line}`)) return it.id;
    }
  }
  return undefined;
}
