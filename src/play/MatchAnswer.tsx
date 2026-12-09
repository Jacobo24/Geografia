// Asociación: se toca un elemento de cada columna. Las parejas correctas quedan fijadas; para
// la repetición espaciada cuenta si cada pareja se acertó al primer intento.
import { useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import type { Question, Outcome } from '../engine/types';
import { evaluateMatch } from '../engine/evaluate';
import { Silhouette } from '../components/Silhouette';

type MatchBody = Extract<Question['body'], { kind: 'match' }>;

export function MatchAnswer({
  q,
  done,
  onAnswer,
  layer,
  shapeOf,
}: {
  q: Question;
  done: boolean;
  onAnswer: (o: Outcome) => void;
  layer?: string;
  shapeOf?: (itemId: string) => string | undefined;
}) {
  const body = q.body as MatchBody;
  const [left, setLeft] = useState<string | null>(null);
  const [right, setRight] = useState<string | null>(null);
  const [locked, setLocked] = useState<Record<string, string>>({});
  const [first, setFirst] = useState<Record<string, string>>({});
  const [flash, setFlash] = useState<{ l: string; r: string } | null>(null);
  const lockedRight = useMemo(() => new Set(Object.values(locked)), [locked]);

  useEffect(() => {
    setLeft(null);
    setRight(null);
    setLocked({});
    setFirst({});
  }, [q.id]);

  useEffect(() => {
    if (!left || !right) return;
    const good = body.pairs[left] === right;
    const nextFirst = left in first ? first : { ...first, [left]: right };
    setFirst(nextFirst);
    if (good) {
      const next = { ...locked, [left]: right };
      setLocked(next);
      setLeft(null);
      setRight(null);
      if (Object.keys(next).length === body.left.length) onAnswer(evaluateMatch(q, nextFirst));
    } else {
      setFlash({ l: left, r: right });
      const t = setTimeout(() => {
        setFlash(null);
        setLeft(null);
        setRight(null);
      }, 650);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left, right]);

  const silhouettes = body.right.some((r) => r.silhouetteOf);
  const pairIndex = (leftId: string) => body.left.findIndex((l) => l.id === leftId);

  return (
    <div className="grid grid-cols-2 gap-3" role="group" aria-label="Parejas">
      <ul className="flex flex-col gap-2">
        {body.left.map((l) => {
          const isLocked = l.id in locked;
          const wasWrong = done && first[l.id] !== body.pairs[l.id];
          return (
            <li key={l.id}>
              <button
                type="button"
                disabled={done || isLocked}
                aria-pressed={left === l.id}
                onClick={() => setLeft(l.id)}
                className={clsx(
                  'flex min-h-14 w-full items-center gap-2 rounded-[12px] border-2 px-3 py-2 text-left font-medium leading-snug transition-colors',
                  isLocked ? (wasWrong ? 'border-warn/60 bg-paper-2' : 'border-ok/60 bg-ok-soft') : left === l.id ? 'border-ink bg-paper-2' : 'border-rule bg-paper',
                  flash?.l === l.id && 'border-bad bg-bad-soft',
                )}
              >
                {isLocked && <PairNumber n={pairIndex(l.id) + 1} />}
                <span className="flex-1">{l.label}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <ul className={clsx('gap-2', silhouettes ? 'grid grid-cols-1 sm:grid-cols-2' : 'flex flex-col')}>
        {body.right.map((r) => {
          const owner = Object.entries(locked).find(([, v]) => v === r.id)?.[0];
          const isLocked = lockedRight.has(r.id);
          return (
            <li key={r.id}>
              <button
                type="button"
                disabled={done || isLocked}
                aria-pressed={right === r.id}
                onClick={() => left && setRight(r.id)}
                aria-label={r.silhouetteOf && !isLocked ? 'Silueta' : r.label}
                className={clsx(
                  'flex w-full items-center gap-2 rounded-[12px] border-2 px-3 py-2 text-left font-medium leading-snug transition-colors',
                  r.silhouetteOf ? 'min-h-20 justify-center' : 'min-h-14',
                  isLocked ? 'border-ok/60 bg-ok-soft' : right === r.id ? 'border-ink bg-paper-2' : left ? 'border-rule bg-paper hover:border-ink-faint' : 'border-rule bg-paper',
                  flash?.r === r.id && 'border-bad bg-bad-soft',
                )}
              >
                {owner && <PairNumber n={pairIndex(owner) + 1} />}
                {r.silhouetteOf && layer && shapeOf?.(r.silhouetteOf) ? (
                  <Silhouette layer={layer} shape={shapeOf(r.silhouetteOf)!} size={120} className="size-16 text-ink" title={isLocked ? r.label : 'Silueta'} />
                ) : (
                  <span className="flex-1">{r.label}</span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {!done && <p className="col-span-2 text-center text-[0.85rem] text-ink-soft">{left ? 'Ahora elige su pareja en la columna derecha.' : 'Elige un elemento de la izquierda.'}</p>}
    </div>
  );
}

function PairNumber({ n }: { n: number }) {
  return <span className="grid size-6 shrink-0 place-items-center rounded-full bg-ok text-[0.75rem] font-semibold text-white">{n}</span>;
}
