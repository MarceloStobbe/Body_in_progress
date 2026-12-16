import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  buildApiUrl,
  getAuthHeaders,
  getAuthToken,
  isLocalRuntime,
  setAuthToken,
} from '../api/client';

const AuthContext = createContext(null);

function readStorage(key) {
  try {
    if (isLocalRuntime()) {
      return localStorage.getItem(key) ?? sessionStorage.getItem(key);
    }
    return sessionStorage.getItem(key) ?? localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key, value) {
  try {
    if (isLocalRuntime()) {
      localStorage.setItem(key, String(value));
    } else {
      sessionStorage.setItem(key, String(value));
      localStorage.setItem(key, String(value));
    }
  } catch {}
}

function removeStorage(key) {
  try {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  } catch {}
}

function clearLegacySessionStorage() {
  setAuthToken(null);
  removeStorage('bip_user_profile');
  removeStorage('bip_user_name');
  removeStorage('bip_user_birth_date');
  removeStorage('bip_user_profile_photo');
  removeStorage('user_name');
  removeStorage('user_birth_date');
  removeStorage('user_profile_photo');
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
  const localMode = isLocalRuntime();

  const [user, setUser] = useState(() => {
    try {
      const saved = JSON.parse(readStorage('bip_user_profile') || 'null');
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
          const prev = JSON.parse(readStorage('auth_interactions') || '[]');
          const next = Array.isArray(prev) ? [entry, ...prev].slice(0, 500) : [entry];
          writeStorage('auth_interactions', JSON.stringify(next));
        } catch {}
        return;
      }

      fetch(buildApiUrl('/api/auth/interactions'), {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(true),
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
    const token = getAuthToken();
    if (!token && localMode) return;

    fetch(buildApiUrl('/api/auth/me'), {
      method: 'GET',
      credentials: 'include',
      headers: getAuthHeaders(false),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data || typeof data !== 'object') return;
        const resolved = normalizeUserObject(data.user || data);
        if (resolved && (resolved.email || resolved.id || resolved.name)) {
          setUser(resolved);
          writeStorage('bip_user_profile', JSON.stringify(resolved));
          if (resolved.name) {
            writeStorage('bip_user_name', resolved.name);
            window.currentUserName = resolved.name;
          }
          if (resolved.profile_photo) {
            writeStorage('bip_user_profile_photo', resolved.profile_photo);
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
    const headers = getAuthHeaders(false);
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
    const token = payload?.access_token ?? payload?.token ?? getAuthToken() ?? null;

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
    writeStorage('bip_user_profile', JSON.stringify(resolvedUser));

    if (normalizedEmail) {
      writeStorage(`bip_profile_${normalizedEmail}`, JSON.stringify(resolvedUser));
    }

    if (resolvedUser.name) {
      writeStorage('bip_user_name', resolvedUser.name);
      window.currentUserName = resolvedUser.name;
    } else {
      removeStorage('bip_user_name');
      delete window.currentUserName;
    }

    if (resolvedUser.profile_photo) {
      writeStorage('bip_user_profile_photo', resolvedUser.profile_photo);
      window.userProfilePhotoUrl = resolvedUser.profile_photo;
    } else {
      removeStorage('bip_user_profile_photo');
      delete window.userProfilePhotoUrl;
    }

    if (token) {
      setAuthToken(token);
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