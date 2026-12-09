import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/index.css';
import { applyTheme, useSettings } from './state/settings';
import { ensureStorage } from './db/storage';

applyTheme(useSettings.getState().theme);
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme(useSettings.getState().theme));

// Pide al navegador que no borre los datos locales (progreso) si falta espacio.
if (navigator.storage?.persist) void navigator.storage.persist().catch(() => undefined);

// La base de datos se crea al importar la aplicación, así que antes se comprueba que el
// navegador permite guardar datos (si no, se usa memoria).
void ensureStorage().then(async () => {
  const { App } = await import('./App');
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
