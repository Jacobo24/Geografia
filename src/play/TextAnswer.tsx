import { useEffect, useRef, useState } from 'react';
import type { Question, Outcome } from '../engine/types';
import { evaluateText } from '../engine/evaluate';
import { SecondaryButton } from '../components/ui';

type TextBody = Extract<Question['body'], { kind: 'text' }>;

export function TextAnswer({ q, done, onAnswer }: { q: Question; done: boolean; onAnswer: (o: Outcome) => void }) {
  const body = q.body as TextBody;
  const [value, setValue] = useState('');
  const [hint, setHint] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setValue('');
    setHint(false);
    // En el móvil, enfocar abre el teclado: solo se hace si no tapa el mapa.
    if (!q.usesMap || window.innerHeight > 700) input.current?.focus({ preventScroll: true });
  }, [q.id, q.usesMap]);

  const submit = () => {
    if (done || !value.trim()) return;
    const o = evaluateText(q, value);
    // Usar la pista resta calidad: cuenta como acierto «difícil» para la repetición espaciada.
    onAnswer(hint && o.correct ? { ...o, quality: Math.min(o.quality, 0.7) } : o);
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="flex flex-col gap-2"
    >
      <label className="sr-only" htmlFor="respuesta">
        Tu respuesta
      </label>
      <input
        id="respuesta"
        ref={input}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        disabled={done}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="words"
        spellCheck={false}
        enterKeyHint="done"
        placeholder="Escribe aquí…"
        className="min-h-14 w-full rounded-[12px] border-2 border-rule bg-paper px-4 text-[1.15rem] outline-none focus:border-[var(--cat,var(--color-ink))] disabled:opacity-70"
      />
      {!done && (
        <div className="flex gap-2">
          <button type="submit" disabled={!value.trim()} className="min-h-12 flex-1 rounded-[12px] bg-[var(--cat,var(--color-ink))] font-semibold text-white disabled:opacity-40">
            Comprobar
          </button>
          {body.hint && !hint && (
            <SecondaryButton onClick={() => setHint(true)} className="px-3">
              Pista
            </SecondaryButton>
          )}
          <SecondaryButton onClick={() => onAnswer({ correct: false, quality: 0, given: '', feedback: 'No pasa nada: así se aprende.' })} className="px-3">
            No lo sé
          </SecondaryButton>
        </div>
      )}
      {hint && !done && <p className="text-[0.9rem] text-ink-soft">{body.hint}.</p>}
    </form>
  );
}
