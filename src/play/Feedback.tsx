import { useEffect, useRef } from 'react';
import clsx from 'clsx';
import type { AnsweredQuestion } from '../engine/types';
import type { Collection, GeoItem } from '../types';
import { Icon } from '../components/Icon';
import { ItemCard } from '../components/ItemCard';

function correctAnswerText(a: AnsweredQuestion, item?: GeoItem): string | null {
  const b = a.question.body;
  if (b.kind === 'choice') return b.options.find((o) => o.id === b.correctId)?.label ?? null;
  if (b.kind === 'text') return b.canonical;
  if (b.kind === 'map-feature' || b.kind === 'map-point') return item?.name ?? null;
  return null;
}

export function Feedback({
  answered,
  item,
  collection,
  names,
  onNext,
  isLast,
}: {
  answered: AnsweredQuestion;
  item?: GeoItem;
  collection?: Collection;
  names: Record<string, [string, string]>;
  onNext: () => void;
  isLast: boolean;
}) {
  const { outcome, question: q } = answered;
  const next = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    next.current?.focus({ preventScroll: true });
  }, []);
  const multi = q.body.kind === 'match' || q.body.kind === 'order';
  const partial = outcome.correct && outcome.quality < 0.75;
  const verdict = outcome.correct ? (partial ? 'Correcto, por poco' : '¡Correcto!') : multi ? 'Casi' : outcome.feedback === 'Se acabó el tiempo.' ? 'Se acabó el tiempo' : 'No es correcto';
  const answer = correctAnswerText(answered, item);
  const isMap = q.body.kind === 'map-feature' || q.body.kind === 'map-point';

  return (
    <div className="pop-in flex flex-col gap-3" aria-live="polite">
      <div className="flex items-center gap-3">
        <span className={clsx('grid size-10 shrink-0 place-items-center rounded-full text-white', outcome.correct ? (partial ? 'bg-warn' : 'bg-ok') : 'bg-bad')}>
          <Icon name={outcome.correct ? 'Check' : 'X'} size={22} strokeWidth={2.6} />
        </span>
        <div className="min-w-0">
          <p className="font-condensed text-[1.45rem] font-semibold leading-tight">{verdict}</p>
          {outcome.feedback && <p className="text-[0.92rem] text-ink-soft">{outcome.feedback}</p>}
        </div>
      </div>
      {answer && (!outcome.correct || isMap || outcome.quality < 1) && (
        <p className="text-[1.05rem]">
          {isMap ? (outcome.correct ? 'Ubicación de ' : 'En verde, la ubicación real de ') : 'Respuesta correcta: '}
          <strong>{answer}</strong>
          {outcome.given && !outcome.correct && !isMap && <span className="text-ink-soft"> (has respondido «{outcome.given}»)</span>}
        </p>
      )}
      {q.explanation && <p className="text-[0.95rem] text-ink-soft">{q.explanation}</p>}
      {item?.note && <p className="border-l-2 border-chart pl-3 text-[0.9rem] text-ink-soft">{item.note}</p>}
      {q.facts.length > 0 && (
        <div className="rounded-[12px] bg-paper-2 px-3 py-2.5">
          <p className="text-[0.8rem] font-semibold text-ink-soft">Dato curioso</p>
          <p className="text-[0.95rem]">{q.facts[0]}</p>
        </div>
      )}
      {item && collection && (
        <details className="group rounded-[12px] border border-rule px-3 py-2">
          <summary className="cursor-pointer list-none text-[0.92rem] font-medium text-ink-soft">
            <span className="inline-flex items-center gap-1">
              <Icon name="ChevronRight" size={16} className="transition-transform group-open:rotate-90" />
              Ficha de {item.name}
            </span>
          </summary>
          <ItemCard item={item} collection={collection} names={names} compact className="pb-1 pt-2" />
        </details>
      )}
      <button ref={next} type="button" onClick={onNext} className="min-h-14 rounded-[14px] bg-[var(--cat,var(--color-ink))] text-[1.08rem] font-semibold text-white shadow-[var(--shadow-lift)]">
        {isLast ? 'Ver resultados' : 'Siguiente'}
      </button>
    </div>
  );
}
