import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import './index.css';
import App from './App';
import { iniciarFuente } from './net/fuente';
import { useMundo } from './store/mundo';
import { useUi } from './store/ui';
import { posiciones, useVisual } from './store/visual';

iniciarFuente();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Acceso de depuración al estado desde la consola del navegador (solo en desarrollo).
if (import.meta.env.DEV) Object.assign(window, { __mundo: useMundo, __ui: useUi, __posiciones: posiciones, __visual: useVisual });
