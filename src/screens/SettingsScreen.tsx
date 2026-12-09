import { useRef, useState } from 'react';
import { useSettings, applyTheme, type Theme } from '../state/settings';
import { exportBackup, downloadBackup, parseBackup, importBackup } from '../db/backup';
import { resetAllProgress } from '../db/progress';
import { loadManifest, loadSources, prefetchAll } from '../data/loader';
import { useAsync } from '../hooks/useAsync';
import { TopBar, Page, Segmented, Toggle, Field, SecondaryButton } from '../components/ui';
import { DIFFICULTIES } from './SetupScreen';
import { Icon } from '../components/Icon';

export function SettingsScreen() {
  const s = useSettings();
  const [msg, setMsg] = useState<{ kind: 'ok' | 'bad'; text: string } | null>(null);
  const [importMode, setImportMode] = useState<'combinar' | 'reemplazar'>('combinar');
  const [confirmReset, setConfirmReset] = useState(false);
  const [offline, setOffline] = useState<string | null>(null);
  const [pasted, setPasted] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const sources = useAsync(() => loadSources(), []).data;
  const manifest = useAsync(() => loadManifest(), []).data;

  const setTheme = (theme: Theme) => {
    s.set({ theme });
    applyTheme(theme);
  };

  const makeBackup = async () => {
    const { set: _set, ...settings } = useSettings.getState();
    void _set;
    return exportBackup(settings);
  };

  const onExport = async () => {
    const backup = await makeBackup();
    downloadBackup(backup);
    setMsg({ kind: 'ok', text: `Copia generada con ${backup.progress.length} elementos y ${backup.sessions.length} partidas. Si tu navegador no la ha descargado, usa «Copiar como texto».` });
  };

  const onCopy = async () => {
    try {
      const backup = await makeBackup();
      await navigator.clipboard.writeText(JSON.stringify(backup));
      setMsg({ kind: 'ok', text: 'Copia de seguridad copiada al portapapeles. Pégala en una nota o un fichero para guardarla.' });
    } catch {
      setMsg({ kind: 'bad', text: 'El navegador no ha permitido copiar al portapapeles. Usa «Exportar progreso».' });
    }
  };

  const onImport = async (f: File | string) => {
    try {
      const backup = parseBackup(typeof f === 'string' ? f : await f.text());
      const r = await importBackup(backup, { replace: importMode === 'reemplazar' });
      if (backup.settings && typeof backup.settings === 'object') {
        s.set(backup.settings as Partial<typeof s>);
        applyTheme(useSettings.getState().theme);
      }
      setMsg({ kind: 'ok', text: `Progreso importado: ${r.items} elementos y ${r.sessions} partidas (${importMode === 'reemplazar' ? 'sustituyendo el anterior' : 'combinado con el actual'}).` });
    } catch (err) {
      setMsg({ kind: 'bad', text: err instanceof Error ? err.message : String(err) });
    } finally {
      if (file.current) file.current.value = '';
      setPasted('');
    }
  };

  return (
    <>
      <TopBar title="Ajustes" back="/" />
      <Page className="max-w-2xl">
        {msg && (
          <p role="status" className={`mb-3 rounded-[12px] px-3 py-2 ${msg.kind === 'ok' ? 'bg-ok-soft' : 'bg-bad-soft'}`}>
            {msg.text}
          </p>
        )}

        <h2 className="mt-2 font-condensed text-[1.35rem] font-semibold">Apariencia</h2>
        <Field label="Tema">
          <Segmented<Theme>
            label="Tema"
            value={s.theme}
            onChange={setTheme}
            options={[
              { value: 'sistema', label: 'Sistema' },
              { value: 'claro', label: 'Claro' },
              { value: 'oscuro', label: 'Oscuro' },
            ]}
          />
        </Field>
        <Field label="Mapa" hint="El globo muestra la Tierra sin la distorsión de las latitudes altas; el plano es más cómodo para localizar.">
          <Segmented
            label="Proyección del mapa"
            value={s.projection}
            onChange={(projection) => s.set({ projection })}
            options={[
              { value: 'plano', label: 'Plano' },
              { value: 'globo', label: 'Globo' },
            ]}
          />
        </Field>

        <h2 className="mt-6 font-condensed text-[1.35rem] font-semibold">Partidas</h2>
        <Field label="Dificultad por defecto">
          <Segmented label="Dificultad por defecto" value={s.difficulty} onChange={(difficulty) => s.set({ difficulty })} options={DIFFICULTIES} />
        </Field>
        <Field label="Preguntas por partida">
          <Segmented label="Preguntas por partida" value={s.count} onChange={(count) => s.set({ count })} options={[5, 10, 20, 30].map((n) => ({ value: n, label: String(n) }))} />
        </Field>
        <Field label="Objetivo diario de respuestas">
          <Segmented label="Objetivo diario" value={s.dailyGoal} onChange={(dailyGoal) => s.set({ dailyGoal })} options={[10, 20, 40, 60].map((n) => ({ value: n, label: String(n) }))} />
        </Field>
        <Toggle checked={s.timed} onChange={(timed) => s.set({ timed })} label="Límite de tiempo por defecto" />
        <Field label="Segundos por pregunta">
          <Segmented label="Segundos por pregunta" value={s.secondsPerQuestion} onChange={(secondsPerQuestion) => s.set({ secondsPerQuestion })} options={[10, 20, 30, 60].map((n) => ({ value: n, label: `${n} s` }))} />
        </Field>
        <Toggle checked={s.autoAdvance} onChange={(autoAdvance) => s.set({ autoAdvance })} label="Avanzar solo tras un acierto" description="Pasa a la siguiente pregunta sin pulsar «Siguiente» cuando aciertas de lleno." />

        <h2 className="mt-8 font-condensed text-[1.35rem] font-semibold">Copia de seguridad</h2>
        <p className="text-[0.92rem] text-ink-soft">
          Tu progreso se guarda solo en este dispositivo. Exporta una copia de vez en cuando (por ejemplo, a tu nube) para no perderlo y para pasarlo a otro dispositivo.
        </p>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <SecondaryButton onClick={onExport} className="flex-1">
            <Icon name="Download" size={18} />
            Exportar progreso
          </SecondaryButton>
          <SecondaryButton onClick={() => file.current?.click()} className="flex-1">
            <Icon name="Upload" size={18} />
            Importar progreso
          </SecondaryButton>
          <input ref={file} type="file" accept="application/json,.json" className="hidden" onChange={(e) => e.target.files?.[0] && onImport(e.target.files[0])} />
        </div>
        <details className="mt-2 text-[0.92rem]">
          <summary className="cursor-pointer text-ink-soft">Copiar o pegar la copia como texto</summary>
          <div className="mt-2 flex flex-col gap-2">
            <SecondaryButton onClick={onCopy}>Copiar como texto</SecondaryButton>
            <label htmlFor="pegar" className="text-ink-soft">
              Pega aquí una copia en texto para importarla:
            </label>
            <textarea id="pegar" value={pasted} onChange={(e) => setPasted(e.target.value)} rows={3} className="w-full rounded-[12px] border border-rule bg-paper p-2 font-mono text-[0.8rem]" />
            <SecondaryButton onClick={() => onImport(pasted)} disabled={!pasted.trim()}>
              Importar el texto pegado
            </SecondaryButton>
          </div>
        </details>
        <div className="mt-2">
          <Segmented
            label="Al importar"
            value={importMode}
            onChange={setImportMode}
            options={[
              { value: 'combinar', label: 'Combinar', hint: 'Se queda lo más reciente' },
              { value: 'reemplazar', label: 'Reemplazar', hint: 'Borra lo de este dispositivo' },
            ]}
          />
        </div>

        <h2 className="mt-8 font-condensed text-[1.35rem] font-semibold">Uso sin conexión</h2>
        <p className="text-[0.92rem] text-ink-soft">
          Instalada en el teléfono, la aplicación guarda los mapas y los datos para funcionar sin Internet. Si quieres asegurarte de que está todo descargado antes de quedarte sin conexión:
        </p>
        <SecondaryButton
          className="mt-3 w-full"
          onClick={async () => {
            setOffline('Descargando…');
            await prefetchAll((done, total) => setOffline(`Descargando… ${done} de ${total}`));
            setOffline('Todo descargado.');
          }}
        >
          {offline ?? 'Descargar todos los mapas y datos'}
        </SecondaryButton>

        <h2 className="mt-8 font-condensed text-[1.35rem] font-semibold">Borrar el progreso</h2>
        {!confirmReset ? (
          <SecondaryButton className="mt-2 w-full text-bad" onClick={() => setConfirmReset(true)}>
            Borrar todo el progreso…
          </SecondaryButton>
        ) : (
          <div className="mt-2 rounded-[12px] border border-bad/50 bg-bad-soft p-3">
            <p>Se borrarán el dominio de cada elemento, el historial y las rachas. No se puede deshacer; si quieres, exporta antes una copia.</p>
            <div className="mt-3 flex gap-2">
              <SecondaryButton className="flex-1" onClick={() => setConfirmReset(false)}>
                Cancelar
              </SecondaryButton>
              <button
                type="button"
                className="min-h-12 flex-1 rounded-[12px] bg-bad font-semibold text-white"
                onClick={async () => {
                  await resetAllProgress();
                  setConfirmReset(false);
                  setMsg({ kind: 'ok', text: 'Progreso borrado.' });
                }}
              >
                Borrar definitivamente
              </button>
            </div>
          </div>
        )}

        <h2 className="mt-8 font-condensed text-[1.35rem] font-semibold">Fuentes de los datos</h2>
        <p className="text-[0.92rem] text-ink-soft">
          Los datos que cambian con el tiempo (población, por ejemplo) indican su año en cada ficha. Las cifras pueden variar según la fuente: la longitud de un río depende de dónde se sitúe su nacimiento y
          la población de una ciudad, de si se cuenta el municipio o la aglomeración.
        </p>
        <ul className="mt-3 space-y-3">
          {sources &&
            Object.entries(sources).map(([k, src]) => (
              <li key={k} className="border-t border-rule pt-2 text-[0.9rem]">
                <p className="font-medium">{src.url ? <a href={src.url} target="_blank" rel="noreferrer" className="underline underline-offset-2">{src.title}</a> : src.title}</p>
                {src.license && <p className="text-ink-soft">Licencia: {src.license}</p>}
                {src.note && <p className="text-ink-soft">{src.note}</p>}
              </li>
            ))}
        </ul>
        <p className="mt-6 text-[0.8rem] text-ink-faint">
          Brújula {__APP_VERSION__}. Datos generados el {manifest ? new Date(manifest.generatedAt).toLocaleDateString('es-ES') : '…'}.
        </p>
      </Page>
    </>
  );
}
