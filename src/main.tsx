import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

declare global {
  interface Window {
    __PINTU_BOOTED__?: boolean;
  }
}

if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (registration) {
        registration.update().catch(() => {});
      }
    },
  });
}

window.addEventListener('vite:preloadError', () => {
  try {
    if (!sessionStorage.getItem('pintu_preload_reload')) {
      sessionStorage.setItem('pintu_preload_reload', '1');
      window.location.reload();
    }
  } catch {
    window.location.reload();
  }
});

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(<App />);
  window.__PINTU_BOOTED__ = true;
}
