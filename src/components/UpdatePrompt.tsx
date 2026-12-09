// Aviso de versión nueva y de que la aplicación ya funciona sin conexión.
import { useRegisterSW } from 'virtual:pwa-register/react';

export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      // Comprueba si hay versión nueva cada hora mientras la aplicación está abierta.
      if (registration) setInterval(() => void registration.update(), 60 * 60 * 1000);
    },
  });
  if (!needRefresh && !offlineReady) return null;
  return (
    <div role="status" className="pop-in safe-bottom fixed inset-x-3 bottom-3 z-50 mx-auto flex max-w-md items-center gap-3 rounded-[14px] border border-rule bg-paper px-4 py-3 shadow-[var(--shadow-lift)]">
      <p className="flex-1 text-[0.92rem]">{needRefresh ? 'Hay una versión nueva de Brújula.' : 'Brújula ya funciona sin conexión.'}</p>
      {needRefresh && (
        <button type="button" onClick={() => void updateServiceWorker(true)} className="min-h-10 rounded-[10px] bg-ink px-3 font-semibold text-paper">
          Actualizar
        </button>
      )}
      <button
        type="button"
        onClick={() => {
          setNeedRefresh(false);
          setOfflineReady(false);
        }}
        className="min-h-10 rounded-[10px] px-2 text-ink-soft"
      >
        Cerrar
      </button>
    </div>
  );
}
