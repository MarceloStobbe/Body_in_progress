import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'bootstrap/dist/css/bootstrap.min.css';
import 'bootstrap-icons/font/bootstrap-icons.css';
import 'bootstrap/dist/js/bootstrap.bundle.min.js';
import './styles/variables.css';
import './styles/components.css';
import App from './App.jsx';
import { buildApiUrl, getAuthHeaders, isLocalRuntime } from './api/client';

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

  fetch(buildApiUrl('/api/interactions'), {
    method: 'POST',
    credentials: 'include',
    headers: getAuthHeaders(true),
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