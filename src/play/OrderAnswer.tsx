// Ordenación con arrastrar y soltar (dnd-kit) y flechas como alternativa accesible.
import { useEffect, useState } from 'react';
import clsx from 'clsx';
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { Question, Outcome } from '../engine/types';
import { correctOrder, evaluateOrder, wellPlaced } from '../engine/evaluate';
import { Icon } from '../components/Icon';

type OrderBody = Extract<Question['body'], { kind: 'order' }>;

export function OrderAnswer({ q, done, onAnswer }: { q: Question; done: boolean; onAnswer: (o: Outcome) => void }) {
  const body = q.body as OrderBody;
  const [ids, setIds] = useState(() => body.items.map((i) => i.id));
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  useEffect(() => setIds(body.items.map((i) => i.id)), [q.id, body.items]);

  const byId = new Map(body.items.map((i) => [i.id, i]));
  const expected = done ? correctOrder(q) : [];
  const good = done ? wellPlaced(q, ids) : new Set<string>();
  const move = (from: number, to: number) => {
    if (to < 0 || to >= ids.length) return;
    setIds(arrayMove(ids, from, to));
  };
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    setIds((cur) => arrayMove(cur, cur.indexOf(String(e.active.id)), cur.indexOf(String(e.over!.id))));
  };

  return (
    <div className="flex flex-col gap-2">
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <ol className="flex flex-col gap-2">
            {ids.map((id, i) => {
              const it = byId.get(id);
              if (!it) return null;
              const ok = done ? good.has(id) : undefined;
              return (
                <SortableRow key={id} id={id} disabled={done}>
                  {(handle) => (
                    <div
                      className={clsx(
                        'flex min-h-14 items-center gap-2 rounded-[12px] border-2 bg-paper pl-1 pr-2',
                        ok === undefined ? 'border-rule' : ok ? 'border-ok bg-ok-soft' : 'border-bad bg-bad-soft',
                      )}
                    >
                      <span {...handle} className={clsx('grid h-12 w-9 shrink-0 touch-none place-items-center text-ink-faint', !done && 'cursor-grab')} aria-label={`Arrastrar ${it.label}`}>
                        <svg viewBox="0 0 10 16" className="h-4 w-3" aria-hidden="true">
                          {[3, 8, 13].map((y) => [2.5, 7.5].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.3" fill="currentColor" />))}
                        </svg>
                      </span>
                      <span className="w-5 shrink-0 text-center text-[0.85rem] text-ink-soft">{i + 1}</span>
                      <span className="flex-1 font-medium leading-snug">
                        {it.label}
                        {done && <span className="block text-[0.85rem] font-normal text-ink-soft">{it.display}</span>}
                      </span>
                      {!done && (
                        <span className="flex shrink-0 gap-1">
                          <button type="button" onClick={() => move(i, i - 1)} disabled={i === 0} aria-label={`Subir ${it.label}`} className="grid size-10 place-items-center rounded-full text-ink-soft hover:bg-paper-2 disabled:opacity-25">
                            <Icon name="ChevronUp" />
                          </button>
                          <button type="button" onClick={() => move(i, i + 1)} disabled={i === ids.length - 1} aria-label={`Bajar ${it.label}`} className="grid size-10 place-items-center rounded-full text-ink-soft hover:bg-paper-2 disabled:opacity-25">
                            <Icon name="ChevronDown" />
                          </button>
                        </span>
                      )}
                      {done && <Icon name={ok ? 'Check' : 'X'} className={ok ? 'text-ok' : 'text-bad'} />}
                    </div>
                  )}
                </SortableRow>
              );
            })}
          </ol>
        </SortableContext>
      </DndContext>
      {!done && (
        <button type="button" onClick={() => onAnswer(evaluateOrder(q, ids))} className="mt-1 min-h-14 rounded-[12px] bg-[var(--cat,var(--color-ink))] font-semibold text-white">
          Comprobar el orden
        </button>
      )}
      {done && (
        <p className="text-[0.88rem] text-ink-soft">
          Orden correcto: {expected.map((id) => `${byId.get(id)!.label} (${byId.get(id)!.display})`).join(', ')}.
        </p>
      )}
    </div>
  );
}

function SortableRow({ id, disabled, children }: { id: string; disabled: boolean; children: (handle: Record<string, unknown>) => React.ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id, disabled });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={clsx('relative', isDragging && 'z-10 opacity-90 shadow-[var(--shadow-lift)]')}
    >
      {children({ ...attributes, ...listeners })}
    </li>
  );
}
