import { createContext, useCallback, useContext, useEffect, useState } from 'react';

const API_BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');

const AuthContext = createContext(null);
const memoryStore = new Map();

function isLocalTestMode() {
  if (import.meta.env.VITE_STORAGE_MODE === 'neon' || import.meta.env.VITE_FORCE_NEON === 'true') {
    return false;
  }
  if (
    import.meta.env.VITE_STORAGE_MODE === 'local' ||
    import.meta.env.VITE_FORCE_LOCAL_STORAGE === 'true'
  ) {
    return true;
  }
  if (typeof window === 'undefined') return false;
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

function readPersistenceValue(key) {
  if (isLocalTestMode()) {
    try {
      return localStorage.getItem(key);
    } catch {
      return memoryStore.get(key) ?? null;
    }
  }
  return memoryStore.get(key) ?? null;
}

function writePersistenceValue(key, value) {
  if (isLocalTestMode()) {
    try {
      localStorage.setItem(key, String(value));
    } catch {
      memoryStore.set(key, String(value));
    }
    return;
  }
  memoryStore.set(key, String(value));
}

function removePersistenceValue(key) {
  if (isLocalTestMode()) {
    try {
      localStorage.removeItem(key);
    } catch {
      memoryStore.delete(key);
    }
    return;
  }
  memoryStore.delete(key);
}

function clearLegacySessionStorage() {
  removePersistenceValue('bip_user_profile');
  removePersistenceValue('bip_access_token');
  removePersistenceValue('bip_user_name');
  removePersistenceValue('bip_user_birth_date');
  removePersistenceValue('bip_user_profile_photo');
  removePersistenceValue('user_name');
  removePersistenceValue('user_birth_date');
  removePersistenceValue('user_profile_photo');
  if (typeof window !== 'undefined') {
    delete window.userProfilePhotoUrl;
    delete window.currentUserName;
  }
}

function normalizeUserObject(rawUser) {
  if (!rawUser || typeof rawUser !== 'object') return null;
  const normalizedEmail = String(rawUser.email || '').trim().toLowerCase();
  return {
    ...rawUser,
    email: normalizedEmail,
    name: rawUser.name || '',
    bip_username: rawUser.bip_username || rawUser.bipUsername || '',
    profile_photo: rawUser.profile_photo || rawUser.profilePhoto || '',
    profilePhoto: rawUser.profile_photo || rawUser.profilePhoto || '',
  };
}

export function AuthProvider({ children }) {
  const localMode = isLocalTestMode();

  const [user, setUser] = useState(() => {
    if (!localMode) return null;
    try {
      const saved = JSON.parse(readPersistenceValue('bip_user_profile') || 'null');
      return normalizeUserObject(saved);
    } catch {
      return null;
    }
  });

  const recordAuthInteraction = useCallback(
    (eventType, details = {}) => {
      const entry = {
        id: Date.now() + Math.random(),
        type: eventType,
        details,
        created_at: new Date().toISOString(),
      };
      if (localMode) {
        try {
          const prev = JSON.parse(readPersistenceValue('auth_interactions') || '[]');
          const next = Array.isArray(prev) ? [entry, ...prev].slice(0, 500) : [entry];
          writePersistenceValue('auth_interactions', JSON.stringify(next));
        } catch {}
        return;
      }

      const token = readPersistenceValue('bip_access_token');
      const headers = {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      fetch(buildApiUrl('/api/auth/interactions'), {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          event_type: eventType,
          details,
          occurred_at: entry.created_at,
        }),
      }).catch(() => {});
    },
    [localMode]
  );

  useEffect(() => {
    if (localMode) return;
    const token = readPersistenceValue('bip_access_token');
    const headers = { 'X-Requested-With': 'XMLHttpRequest' };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    fetch(buildApiUrl('/api/auth/me'), {
      method: 'GET',
      credentials: 'include',
      headers,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data || typeof data !== 'object') return;
        const resolved = normalizeUserObject(data.user || data);
        if (resolved && (resolved.email || resolved.id || resolved.name)) {
          setUser(resolved);
          if (resolved.name) {
            writePersistenceValue('bip_user_name', resolved.name);
            window.currentUserName = resolved.name;
          }
          if (resolved.profile_photo) {
            writePersistenceValue('bip_user_profile_photo', resolved.profile_photo);
            window.userProfilePhotoUrl = resolved.profile_photo;
          }
        }
      })
      .catch(() => {});
  }, [localMode]);

  useEffect(() => {
    const onDocClick = (e) => {
      const targetEl = e.target.closest('button, a, [role="button"]');
      if (!targetEl) return;
      const label =
        targetEl.getAttribute('aria-label') ||
        targetEl.getAttribute('title') ||
        targetEl.id ||
        (targetEl.textContent || '').trim().slice(0, 60);
      recordAuthInteraction('click', {
        element_id: targetEl.id || '',
        label,
      });
    };
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, [recordAuthInteraction]);

  const logout = useCallback(() => {
    const token = readPersistenceValue('bip_access_token');
    const headers = { 'X-Requested-With': 'XMLHttpRequest' };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    setUser(null);
    clearLegacySessionStorage();
    recordAuthInteraction('logout');

    if (!localMode) {
      fetch(buildApiUrl('/api/auth/logout'), {
        method: 'POST',
        credentials: 'include',
        headers,
      }).catch(() => {});
    }
  }, [localMode, recordAuthInteraction]);

  const login = (payload) => {
    const rawUser = payload?.user ?? payload ?? null;
    const token = payload?.access_token ?? payload?.token ?? null;

    if (!rawUser) {
      logout();
      return;
    }

    const normalizedEmail = String(rawUser.email || '').trim().toLowerCase();
    const previousEmail = String(user?.email || '').trim().toLowerCase();

    if (previousEmail && normalizedEmail && previousEmail !== normalizedEmail) {
      clearLegacySessionStorage();
    }

    const resolvedUser = normalizeUserObject(rawUser);
    setUser(resolvedUser);
    writePersistenceValue('bip_user_profile', JSON.stringify(resolvedUser));

    if (normalizedEmail) {
      writePersistenceValue(`bip_profile_${normalizedEmail}`, JSON.stringify(resolvedUser));
    }

    if (resolvedUser.name) {
      writePersistenceValue('bip_user_name', resolvedUser.name);
      window.currentUserName = resolvedUser.name;
    } else {
      removePersistenceValue('bip_user_name');
      delete window.currentUserName;
    }

    if (resolvedUser.profile_photo) {
      writePersistenceValue('bip_user_profile_photo', resolvedUser.profile_photo);
      window.userProfilePhotoUrl = resolvedUser.profile_photo;
    } else {
      removePersistenceValue('bip_user_profile_photo');
      delete window.userProfilePhotoUrl;
    }

    if (token) {
      writePersistenceValue('bip_access_token', token);
    }

    recordAuthInteraction('login', {
      email: normalizedEmail,
      has_token: Boolean(token),
    });
  };

  return (
    <AuthContext.Provider value={{ user, isAuthenticated: Boolean(user), login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}

export default AuthContext;