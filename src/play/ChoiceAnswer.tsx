import { useEffect } from 'react';
import clsx from 'clsx';
import type { Question, Outcome } from '../engine/types';
import { evaluateChoice } from '../engine/evaluate';
import { Silhouette } from '../components/Silhouette';
import { Icon } from '../components/Icon';

type ChoiceBody = Extract<Question['body'], { kind: 'choice' }>;

export function ChoiceAnswer({
  q,
  layer,
  chosen,
  done,
  onAnswer,
  compact,
  shapeOf,
}: {
  q: Question;
  layer?: string;
  shapeOf?: (itemId: string) => string | undefined;
  chosen?: string;
  done: boolean;
  onAnswer: (o: Outcome, optionId: string) => void;
  compact?: boolean;
}) {
  const body = q.body as ChoiceBody;
  const silhouettes = body.display === 'silhouette';

  useEffect(() => {
    if (done) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      const n = Number(e.key);
      if (n >= 1 && n <= body.options.length) {
        const opt = body.options[n - 1];
        onAnswer(evaluateChoice(q, opt.id), opt.id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [q, body.options, done, onAnswer]);

  return (
    <div className={clsx('grid gap-2', silhouettes ? 'grid-cols-2' : body.options.length > 3 || compact ? 'grid-cols-2' : 'grid-cols-1')} role="group" aria-label="Opciones">
      {body.options.map((o, i) => {
        const isCorrect = o.id === body.correctId;
        const isChosen = o.id === chosen;
        const state = !done ? 'idle' : isCorrect ? 'correct' : isChosen ? 'wrong' : 'other';
        return (
          <button
            key={o.id}
            type="button"
            disabled={done}
            onClick={() => onAnswer(evaluateChoice(q, o.id), o.id)}
            className={clsx(
              'relative flex items-center gap-2 rounded-[12px] border-2 text-left font-medium leading-snug transition-colors',
              silhouettes ? 'aspect-square flex-col justify-center p-2' : 'min-h-14 px-3.5 py-2',
              state === 'idle' && 'border-rule bg-paper hover:border-ink-faint active:bg-paper-2',
              state === 'correct' && 'border-ok bg-ok-soft',
              state === 'wrong' && 'border-bad bg-bad-soft',
              state === 'other' && 'border-rule bg-paper opacity-55',
            )}
          >
            {silhouettes && o.silhouetteOf && layer && shapeOf?.(o.silhouetteOf) ? (
              <>
                <Silhouette layer={layer} shape={shapeOf!(o.silhouetteOf)!} size={160} className="h-[80%] w-[80%] text-ink" title={done ? o.label : `Opción ${i + 1}`} />
                {done && <span className="text-center text-[0.85rem]">{o.label}</span>}
              </>
            ) : (
              <>
                <span className="hidden w-5 shrink-0 text-[0.8rem] text-ink-faint md:inline">{i + 1}</span>
                <span className="flex-1">{o.label}</span>
              </>
            )}
            {state === 'correct' && <Icon name="Check" className="absolute right-2 top-2 text-ok" />}
            {state === 'wrong' && <Icon name="X" className="absolute right-2 top-2 text-bad" />}
          </button>
        );
      })}
    </div>
  );
}
