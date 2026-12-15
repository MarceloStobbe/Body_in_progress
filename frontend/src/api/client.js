const API_BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');

export function isLocalRuntime() {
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

export function buildApiUrl(path = '/') {
  const cleanPath = String(path || '/').startsWith('/') ? String(path || '/') : `/${path}`;
  if (API_BASE_URL.endsWith('/api') && cleanPath.startsWith('/api/')) {
    return `${API_BASE_URL}${cleanPath.slice(4)}`;
  }
  return `${API_BASE_URL}${cleanPath}`;
}

export function getAuthToken() {
  try {
    return (
      sessionStorage.getItem('bip_access_token') ||
      sessionStorage.getItem('access_token') ||
      localStorage.getItem('bip_access_token') ||
      localStorage.getItem('access_token') ||
      null
    );
  } catch {
    return null;
  }
}

export function getAuthHeaders(includeJson = true) {
  const headers = {
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (includeJson) {
    headers['Content-Type'] = 'application/json';
  }
  const token = getAuthToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function apiFetch(path, options = {}) {
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const mergedHeaders = {
    ...getAuthHeaders(!isFormData),
    ...(options.headers || {}),
  };

  if (isFormData && mergedHeaders['Content-Type']) {
    delete mergedHeaders['Content-Type'];
  }

  return fetch(buildApiUrl(path), {
    credentials: 'include',
    ...options,
    headers: mergedHeaders,
  });
}

export async function apiRequest(path, options = {}) {
  const response = await apiFetch(path, options);
  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await response.json().catch(() => null)
    : await response.text().catch(() => '');

  if (!response.ok) {
    const message =
      (data && typeof data === 'object' && (data.message || data.error)) ||
      `Request failed with status ${response.status}`;
    const error = new Error(message);
    error.status = response.status;
    error.data = data;
    throw error;
  }

  return data;
}

export function trackInteraction(eventType, details = {}, source = 'frontend') {
  const payload = {
    event_type: eventType,
    source,
    path: window.location.pathname,
    details,
    occurred_at: new Date().toISOString(),
  };

  if (isLocalRuntime()) {
    try {
      const prev = JSON.parse(localStorage.getItem('bip_interaction_logs') || '[]');
      const next = Array.isArray(prev) ? [payload, ...prev].slice(0, 500) : [payload];
      localStorage.setItem('bip_interaction_logs', JSON.stringify(next));
    } catch {}
  }

  return apiFetch('/api/interactions', {
    method: 'POST',
    body: JSON.stringify(payload),
  }).catch(() => null);
}

const apiClient = {
  apiFetch,
  apiRequest,
  buildApiUrl,
  getAuthHeaders,
  getAuthToken,
  isLocalRuntime,
  trackInteraction,
};

export default apiClient;