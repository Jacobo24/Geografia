import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGame } from '../state/game';
import { useSettings } from '../state/settings';
import { TopBar, Page, Segmented, Toggle, Field, PrimaryButton } from '../components/ui';
import { DIFFICULTIES } from './SetupScreen';
import type { Difficulty } from '../types';

const COLOR = '#C7781A';

export function ChallengeScreen() {
  const navigate = useNavigate();
  const settings = useSettings();
  const start = useGame((s) => s.start);
  const [difficulty, setDifficulty] = useState<Difficulty>(settings.difficulty);
  const [count, setCount] = useState(Math.max(10, settings.count));
  const [timed, setTimed] = useState(settings.timed);
  const [starting, setStarting] = useState(false);

  const begin = async () => {
    setStarting(true);
    await start({ kind: 'desafio', difficulty, count, timed, seconds: settings.secondsPerQuestion, focus: 'adaptativo', filters: {}, title: 'Desafío general' });
    navigate('/jugar');
  };

  return (
    <>
      <TopBar title="🎯 Desafío general" back="/" color={COLOR} />
      <Page color={COLOR} className="max-w-2xl">
        <p className="text-ink-soft">
          Una partida con preguntas de distintas categorías y modalidades. Se eligen sobre todo entre los temas que ya has estudiado, dando prioridad a lo que toca repasar y a tus puntos débiles, y
          se añade de vez en cuando un tema nuevo del itinerario recomendado.
        </p>
        <Field label="Dificultad">
          <Segmented label="Dificultad" value={difficulty} onChange={setDifficulty} options={DIFFICULTIES} />
        </Field>
        <Field label="Preguntas">
          <Segmented label="Número de preguntas" value={count} onChange={setCount} options={[10, 20, 30].map((n) => ({ value: n, label: String(n) }))} />
        </Field>
        <div className="py-2">
          <Toggle checked={timed} onChange={setTimed} label="Límite de tiempo" description={`${settings.secondsPerQuestion} segundos por pregunta (se cambia en Ajustes).`} />
        </div>
        <PrimaryButton onClick={begin} disabled={starting} className="mt-4">
          {starting ? 'Preparando…' : 'Comenzar el desafío'}
        </PrimaryButton>
      </Page>
    </>
  );
}
