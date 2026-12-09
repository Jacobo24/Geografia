import { useEffect, type CSSProperties } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { useGame } from '../state/game';
import { useCatalog } from '../hooks/useData';
import { findCategory } from '../data/catalog';
import { TopBar, Page, PrimaryButton, SecondaryButton, StatTile } from '../components/ui';
import { Icon } from '../components/Icon';
import { formatClock, formatPercent } from '../data/format';
import type { AnsweredQuestion } from '../engine/types';

function answerLine(a: AnsweredQuestion): string | null {
  const b = a.question.body;
  if (b.kind === 'choice') return b.options.find((o) => o.id === b.correctId)?.label ?? null;
  if (b.kind === 'text') return b.canonical;
  if (b.kind === 'map-point' && a.outcome.distanceKm !== undefined) return `a ${Math.round(a.outcome.distanceKm)} km`;
  return a.outcome.feedback ?? null;
}

export function ResultsScreen() {
  const navigate = useNavigate();
  const { status, answers, config, startedAt, retryFailed, start } = useGame();
  const { data: catalog } = useCatalog();

  useEffect(() => {
    if (status === 'idle' || !config) navigate('/', { replace: true });
  }, [status, config, navigate]);
  if (!config) return null;

  const total = answers.length;
  const correct = answers.filter((a) => a.outcome.correct).length;
  const failedItems = new Set(answers.flatMap((a) => Object.entries(a.grades).filter(([, g]) => g === 'again').map(([id]) => `${a.question.skill}|${id}`)));
  const time = answers.reduce((s, a) => s + a.ms, 0) || Date.now() - startedAt;
  const cat = config.catId && catalog ? findCategory(catalog, config.catId) : undefined;
  const color = cat?.color ?? '#C7781A';
  const back = config.kind === 'tema' ? `/c/${config.catId}/${config.subId}` : '/';
  const ratio = total ? correct / total : 0;
  const message = !total ? 'No has respondido ninguna pregunta.' : ratio === 1 ? 'Rumbo perfecto: todo correcto.' : ratio >= 0.8 ? 'Muy buen rumbo.' : ratio >= 0.5 ? 'Vas bien; repasa lo fallado para fijarlo.' : 'Cada fallo es una oportunidad: lo fallado volverá pronto en tus repasos.';

  return (
    <>
      <TopBar title="Resultados" subtitle={config.title} back={back} color={color} />
      <Page color={color} className="max-w-2xl">
        <section className="flex items-end gap-4">
          <div>
            <p className="text-[3.4rem] font-semibold leading-none">
              {correct}
              <span className="text-[1.6rem] font-medium text-ink-soft"> de {total}</span>
            </p>
            <p className="mt-1 text-ink-soft">{message}</p>
          </div>
        </section>
        <div className="mt-4 grid grid-cols-3 gap-2">
          <StatTile label="Aciertos" value={formatPercent(ratio)} />
          <StatTile label="Tiempo" value={formatClock(time)} />
          <StatTile label="Por repasar" value={failedItems.size} />
        </div>

        <div className="mt-5 flex flex-col gap-2">
          {failedItems.size > 0 && (
            <PrimaryButton
              onClick={async () => {
                await retryFailed();
                navigate('/jugar', { replace: true });
              }}
            >
              <Icon name="RotateCcw" />
              Repetir solo las falladas
            </PrimaryButton>
          )}
          <div className="grid grid-cols-2 gap-2">
            <SecondaryButton
              onClick={async () => {
                await start({ ...config, onlyIds: undefined, title: config.title.replace(/ \(fallos\)$/, '') });
                navigate('/jugar', { replace: true });
              }}
            >
              Otra partida
            </SecondaryButton>
            <Link to={back} className="flex min-h-12 items-center justify-center rounded-[12px] border border-rule bg-paper px-4 font-medium">
              {config.kind === 'tema' ? 'Volver al tema' : 'Inicio'}
            </Link>
          </div>
        </div>

        <section className="mt-7" aria-labelledby="detalle">
          <h2 id="detalle" className="font-condensed text-[1.2rem] font-semibold">
            Pregunta a pregunta
          </h2>
          <ol className="mt-2 divide-y divide-rule border-y border-rule">
            {answers.map((a, i) => {
              const line = answerLine(a);
              const partial = a.outcome.correct && a.outcome.quality < 0.75;
              return (
                <li key={a.question.id} className="flex gap-3 py-2.5" style={{ '--cat': color } as CSSProperties}>
                  <span className={clsx('mt-0.5 grid size-7 shrink-0 place-items-center rounded-full text-white', a.outcome.correct ? (partial ? 'bg-warn' : 'bg-ok') : 'bg-bad')}>
                    <Icon name={a.outcome.correct ? 'Check' : 'X'} size={16} strokeWidth={2.6} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="leading-snug">
                      <span className="text-ink-faint">{i + 1}. </span>
                      {a.question.body.kind === 'map-feature' || a.question.body.kind === 'map-point' ? `Localizar ${a.question.prompt}` : a.question.prompt}
                    </p>
                    {line && <p className="text-[0.88rem] text-ink-soft">{line}</p>}
                    {!a.outcome.correct && a.outcome.given && <p className="text-[0.85rem] text-bad">Tu respuesta: {a.outcome.given}</p>}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      </Page>
    </>
  );
}
