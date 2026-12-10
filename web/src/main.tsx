import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { navigate } from './router';
import './styles.css';

// Service worker (site publié seulement) : installation sur l'écran d'accueil et ouverture hors ligne.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => undefined));
  // Clic sur une notification : ouvre la page concernée.
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.type === 'navigate' && typeof e.data.url === 'string') navigate(e.data.url);
  });
}
window.addEventListener('app:open', (e) => navigate((e as CustomEvent<string>).detail));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
