import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import PointsTrackerPage from './pages/PointsTrackerPage.jsx';
import { AuthProvider } from './context/AuthContext';
import './styles/pos.css';

if ('serviceWorker' in navigator) {
  if (import.meta.env.DEV) {
    // Never let the production cache intercept Vite modules or HMR during
    // local development. A stale cached React module can cause invalid-hook
    // errors after a browser refresh.
    window.addEventListener('load', async () => {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((registration) => registration.unregister()));
      const cacheKeys = await caches.keys();
      await Promise.all(cacheKeys.map((key) => caches.delete(key)));
    });
  } else {
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
  }
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {window.location.pathname === '/points' ? (
      <PointsTrackerPage />
    ) : (
      <AuthProvider>
        <App />
      </AuthProvider>
    )}
  </React.StrictMode>
);
