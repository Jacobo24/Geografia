// Pantalla completa (si el navegador la permite; en el iPhone, instalada como aplicación ya
// ocupa toda la pantalla).
import { useEffect, useState } from 'react';
import { Icon } from './Icon';

export function FullscreenButton({ className }: { className?: string }) {
  const supported = typeof document !== 'undefined' && Boolean(document.fullscreenEnabled);
  const [active, setActive] = useState(() => Boolean(document.fullscreenElement));
  useEffect(() => {
    const onChange = () => setActive(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  if (!supported) return null;
  const toggle = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    } catch {
      /* el navegador lo ha rechazado */
    }
  };
  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={active}
      aria-label={active ? 'Salir de pantalla completa' : 'Pantalla completa'}
      title={active ? 'Salir de pantalla completa' : 'Pantalla completa'}
      className={className ?? 'grid size-11 place-items-center rounded-full text-ink-soft hover:bg-paper-2'}
    >
      <Icon name={active ? 'Minimize2' : 'Maximize2'} size={20} />
    </button>
  );
}
