import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'bootstrap/dist/css/bootstrap.min.css';
import 'bootstrap-icons/font/bootstrap-icons.css';
import 'bootstrap/dist/js/bootstrap.bundle.min.js';
import './styles/variables.css';
import './styles/components.css';
import App from './App.jsx';

const API_BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');

function isLocalRuntime() {
  if (import.meta.env.VITE_STORAGE_MODE === 'neon' || import.meta.env.VITE_FORCE_NEON === 'true') {
    return false;
  }
  if (
    import.meta.env.VITE_STORAGE_MODE === 'local' ||
    import.meta.env.VITE_FORCE_LOCAL_STORAGE === 'true'
  ) {
    return true;
  }
  const host = String(window.location.hostname || '').toLowerCase();
  if (host.endsWith('.onrender.com')) return false;
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '[::1]' ||
    host.endsWith('.local') ||
    import.meta.env.DEV === true
  );
}

function buildApiUrl(path) {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  if (API_BASE_URL.endsWith('/api') && cleanPath.startsWith('/api/')) {
    return `${API_BASE_URL}${cleanPath.slice(4)}`;
  }
  return `${API_BASE_URL}${cleanPath}`;
}

function dispatchEntryInteraction(eventType, details = {}) {
  const entry = {
    id: Date.now() + Math.random(),
    type: eventType,
    path: window.location.pathname,
    details,
    created_at: new Date().toISOString(),
  };

  if (isLocalRuntime()) {
    try {
      const prev = JSON.parse(localStorage.getItem('entry_interactions') || '[]');
      const next = Array.isArray(prev) ? [entry, ...prev].slice(0, 500) : [entry];
      localStorage.setItem('entry_interactions', JSON.stringify(next));
    } catch {}
    return;
  }

  const headers = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
  fetch(buildApiUrl('/api/interactions'), {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify({
      event_type: eventType,
      source: 'main.jsx',
      path: entry.path,
      details,
      occurred_at: entry.created_at,
    }),
  }).catch(() => {});
}

window.addEventListener('DOMContentLoaded', () => {
  dispatchEntryInteraction('app_mount', {
    mode: isLocalRuntime() ? 'local' : 'neon',
  });
});

document.addEventListener('click', (event) => {
  const el = event.target.closest('button, a, [role="button"]');
  if (!el) return;
  dispatchEntryInteraction('click', {
    element_id: el.id || '',
    href: el.getAttribute('href') || '',
    label: (
      el.getAttribute('aria-label') ||
      el.getAttribute('title') ||
      el.textContent ||
      ''
    )
      .trim()
      .slice(0, 60),
  });
});

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);