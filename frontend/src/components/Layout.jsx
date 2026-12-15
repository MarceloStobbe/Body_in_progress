import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const API_BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');
const API_ORIGIN = API_BASE_URL.replace(/\/api\/?$/, '');

const DEFAULT_ACCENT = 'default';
const DEFAULT_ACCENT_HEX = '#82764f';

const ACCENT_THEMES = [
  { name: 'default', label: 'Noble Gold', color: '#82764f' },
  { name: 'titanium-gray', label: 'Titanium Gray', color: '#9CA3AF' },
  { name: 'neon-green', label: 'Neon Green', color: '#00FF66' },
  { name: 'pink-energy', label: 'Pink Energy', color: '#FF2A85' },
  { name: 'flame-orange', label: 'Flame Orange', color: '#FF6600' },
  { name: 'electric-blue', label: 'Electric Blue', color: '#00E5FF' },
];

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

function getAuthHeaders(includeJson = true) {
  const token =
    readPersistenceValue('bip_access_token') || readPersistenceValue('access_token');
  const headers = { 'X-Requested-With': 'XMLHttpRequest' };
  if (includeJson) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

function getUserAccentStorageKey(user) {
  const identifier = (user?.email || user?.id || user?.username || '')
    .toString()
    .trim()
    .toLowerCase();
  return identifier ? `BIP_accent_user_${identifier}` : 'BIP_accent_user_default';
}

export function getSavedUserAccent(user) {
  if (!isLocalTestMode()) {
    return readPersistenceValue(getUserAccentStorageKey(user)) || DEFAULT_ACCENT;
  }
  const userKey = getUserAccentStorageKey(user);
  return (
    readPersistenceValue(userKey) ||
    readPersistenceValue('BIP_last_user_accent') ||
    DEFAULT_ACCENT
  );
}

export function saveUserAccent(user, accentName) {
  const normalized = accentName || DEFAULT_ACCENT;
  const userKey = getUserAccentStorageKey(user);
  if (normalized === DEFAULT_ACCENT) {
    removePersistenceValue(userKey);
    removePersistenceValue('BIP_last_user_accent');
  } else {
    writePersistenceValue(userKey, normalized);
    if (isLocalTestMode()) {
      writePersistenceValue('BIP_last_user_accent', normalized);
    }
  }
}

function applyAccentToDom(accentName) {
  if (!accentName || accentName === DEFAULT_ACCENT) {
    document.body.removeAttribute('data-accent');
    document.documentElement.style.setProperty('--accent-color', DEFAULT_ACCENT_HEX);
    document.body.style.setProperty('--accent-color', DEFAULT_ACCENT_HEX);
  } else {
    document.body.setAttribute('data-accent', accentName);
    document.documentElement.style.removeProperty('--accent-color');
    document.body.style.removeProperty('--accent-color');
  }
}

function readRadioStation() {
  const raw = readPersistenceValue('bip_header_radio_station');
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export default function Layout({ children }) {
  const localMode = isLocalTestMode();
  const auth = useAuth?.() || {};
  const user = auth.user ?? null;
  const logout = typeof auth.logout === 'function' ? auth.logout : () => {};
  const isAuthenticated = Boolean(auth.isAuthenticated ?? user);
  const isAdmin = user?.role === 'admin';

  const navigate = useNavigate();
  const location = useLocation();

  const isPublicOrAuthRoute =
    location.pathname === '/' || location.pathname === '/login';

  const [theme, setTheme] = useState(() =>
    localMode ? readPersistenceValue('BIP_theme') || 'dark' : 'dark'
  );
  const [accent, setAccent] = useState(() =>
    isAuthenticated ? getSavedUserAccent(user) : DEFAULT_ACCENT
  );
  const [imgError, setImgError] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  const [accentOpen, setAccentOpen] = useState(false);
  const [userOpen, setUserOpen] = useState(false);

  const accentDropdownRef = useRef(null);
  const userDropdownRef = useRef(null);

  const [radioStation, setRadioStation] = useState(() =>
    localMode ? readRadioStation() : null
  );
  const [radioClosed, setRadioClosed] = useState(() =>
    localMode ? readPersistenceValue('bip_header_radio_closed') === 'true' : true
  );
  const [radioPlaying, setRadioPlaying] = useState(() =>
    localMode ? readPersistenceValue('bip_header_radio_playing') === 'true' : false
  );

  const audioRef = useRef(null);

  const recordLayoutInteraction = useCallback(
    (eventType, details = {}) => {
      const entry = {
        id: Date.now() + Math.random(),
        type: eventType,
        path: location.pathname,
        details,
        created_at: new Date().toISOString(),
      };
      if (localMode) {
        try {
          const prev = JSON.parse(readPersistenceValue('layout_interactions') || '[]');
          const next = Array.isArray(prev) ? [entry, ...prev].slice(0, 500) : [entry];
          writePersistenceValue('layout_interactions', JSON.stringify(next));
        } catch {}
        return;
      }

      fetch(buildApiUrl('/api/layout/interactions'), {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(true),
        body: JSON.stringify({
          event_type: eventType,
          path: location.pathname,
          details,
          occurred_at: entry.created_at,
        }),
      }).catch(() => {});
    },
    [localMode, location.pathname]
  );

  const syncLayoutPreferencesToNeon = useCallback(
    (patch = {}) => {
      if (localMode) return;
      fetch(buildApiUrl('/api/preferences/layout'), {
        method: 'PUT',
        credentials: 'include',
        headers: getAuthHeaders(true),
        body: JSON.stringify(patch),
      }).catch(() => {});
    },
    [localMode]
  );

  useEffect(() => {
    if (localMode || !isAuthenticated) return;

    fetch(buildApiUrl('/api/preferences/layout'), {
      method: 'GET',
      credentials: 'include',
      headers: getAuthHeaders(false),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data || typeof data !== 'object') return;
        const pref = data.preferences || data;
        if (pref.theme === 'dark' || pref.theme === 'light') {
          setTheme(pref.theme);
          writePersistenceValue('BIP_theme', pref.theme);
        }
        if (pref.accent) {
          setAccent(pref.accent);
          saveUserAccent(user, pref.accent);
        }
        if (pref.radioStation && typeof pref.radioStation === 'object') {
          setRadioStation(pref.radioStation);
          writePersistenceValue('bip_header_radio_station', JSON.stringify(pref.radioStation));
          setRadioClosed(Boolean(pref.radioClosed));
          setRadioPlaying(Boolean(pref.radioPlaying));
        }
      })
      .catch(() => {});
  }, [localMode, isAuthenticated, user]);

  useEffect(() => {
    const onDocClick = (e) => {
      const targetEl = e.target.closest('button, a, [role="button"]');
      if (!targetEl) return;
      const label =
        targetEl.getAttribute('aria-label') ||
        targetEl.getAttribute('title') ||
        targetEl.id ||
        (targetEl.textContent || '').trim().slice(0, 60);
      recordLayoutInteraction('click', {
        element_id: targetEl.id || '',
        href: targetEl.getAttribute('href') || '',
        label,
      });
    };
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, [recordLayoutInteraction]);

  const stopAndCloseRadio = useCallback(() => {
    writePersistenceValue('bip_header_radio_closed', 'true');
    writePersistenceValue('bip_header_radio_playing', 'false');
    setRadioClosed(true);
    setRadioPlaying(false);

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
      audioRef.current.load();
    }

    const pageAudio = document.getElementById('workoutRadioAudio');
    if (pageAudio) {
      pageAudio.pause();
      pageAudio.removeAttribute('src');
      pageAudio.load();
    }

    window.dispatchEvent(new CustomEvent('bipRadioStateChanged'));
    window.dispatchEvent(
      new CustomEvent('bipHeaderRadioCommand', { detail: { action: 'close' } })
    );
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      stopAndCloseRadio();
    }
  }, [isAuthenticated, stopAndCloseRadio]);

  useEffect(() => {
    if (!isAuthenticated) {
      setUnreadCount(0);
      return;
    }

    fetch(buildApiUrl('/api/notifications'), {
      credentials: 'include',
      headers: getAuthHeaders(false),
    })
      .then((res) => (res.ok ? res.json() : []))
      .then((list) => {
        if (!Array.isArray(list)) return;
        const count = list.filter((n) => !n.is_read && n.recipient_id === user?.id).length;
        setUnreadCount(count);
      })
      .catch(() => {});
  }, [isAuthenticated, user?.id, location.pathname]);

  useEffect(() => {
    setImgError(false);
  }, [user?.profile_photo, user?.profilePhoto]);

  useEffect(() => {
    const handleProfileUpdated = (event) => {
      setImgError(false);
      const nextPhoto = event.detail?.profile_photo || event.detail?.profilePhoto;
      if (nextPhoto) {
        window.userProfilePhotoUrl = nextPhoto;
      }
      if (event.detail?.name || event.detail?.username) {
        window.currentUserName = event.detail.name || event.detail.username;
      }
    };

    window.addEventListener('bipProfileUpdated', handleProfileUpdated);
    return () => window.removeEventListener('bipProfileUpdated', handleProfileUpdated);
  }, []);

  useEffect(() => {
    setAccentOpen(false);
    setUserOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (accentDropdownRef.current && !accentDropdownRef.current.contains(event.target)) {
        setAccentOpen(false);
      }
      if (userDropdownRef.current && !userDropdownRef.current.contains(event.target)) {
        setUserOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    document.body.setAttribute('data-theme', theme);
    writePersistenceValue('BIP_theme', theme);
  }, [theme]);

  useEffect(() => {
    if (!isAuthenticated || isPublicOrAuthRoute) {
      setAccent(DEFAULT_ACCENT);
      applyAccentToDom(DEFAULT_ACCENT);
      return;
    }

    const saved = getSavedUserAccent(user);
    setAccent(saved);
    applyAccentToDom(saved);
  }, [isAuthenticated, isPublicOrAuthRoute, user]);

  useEffect(() => {
    if (!isAuthenticated || isPublicOrAuthRoute) {
      applyAccentToDom(DEFAULT_ACCENT);
      return;
    }
    applyAccentToDom(accent);
  }, [accent, isAuthenticated, isPublicOrAuthRoute]);

  const syncRadioState = useCallback(() => {
    const nextStation = readRadioStation();
    const nextClosed = readPersistenceValue('bip_header_radio_closed') === 'true';
    const nextPlaying = readPersistenceValue('bip_header_radio_playing') === 'true';
    setRadioStation(nextStation);
    setRadioClosed(nextClosed);
    setRadioPlaying(nextPlaying);
    syncLayoutPreferencesToNeon({
      radioStation: nextStation,
      radioClosed: nextClosed,
      radioPlaying: nextPlaying,
    });
  }, [syncLayoutPreferencesToNeon]);

  useEffect(() => {
    const handleRadioChange = () => syncRadioState();
    window.addEventListener('bipRadioStateChanged', handleRadioChange);
    return () => window.removeEventListener('bipRadioStateChanged', handleRadioChange);
  }, [syncRadioState]);

  useEffect(() => {
    const audioEl = audioRef.current;
    if (!audioEl) return;

    const hasValidStation = Boolean(
      isAuthenticated && radioStation && radioStation.stream && !radioClosed
    );

    if (!hasValidStation) {
      audioEl.pause();
      audioEl.removeAttribute('src');
      audioEl.load();
      return;
    }

    if (audioEl.src !== radioStation.stream) {
      audioEl.src = radioStation.stream;
    }

    if (radioPlaying) {
      if (audioEl.paused) {
        audioEl.play().catch(() => {});
      }
    } else if (!audioEl.paused) {
      audioEl.pause();
    }
  }, [isAuthenticated, radioStation, radioClosed, radioPlaying]);

  const handleToggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    writePersistenceValue('BIP_theme', nextTheme);
    syncLayoutPreferencesToNeon({ theme: nextTheme });
    recordLayoutInteraction('toggle_theme', { theme: nextTheme });
  };

  const handleSelectAccent = (e, themeName) => {
    e.preventDefault();
    setAccent(themeName);
    saveUserAccent(user, themeName);
    if (isAuthenticated && !isPublicOrAuthRoute) {
      applyAccentToDom(themeName);
    }
    setAccentOpen(false);
    syncLayoutPreferencesToNeon({ accent: themeName });
    recordLayoutInteraction('select_accent_color', { accent: themeName });
  };

  const handleLogout = (e) => {
    e.preventDefault();
    setUserOpen(false);
    stopAndCloseRadio();
    applyAccentToDom(DEFAULT_ACCENT);
    recordLayoutInteraction('logout');
    logout();
    navigate('/login');
  };

  const handleToggleRadio = (e) => {
    e.preventDefault();
    e.stopPropagation();

    if (radioPlaying) {
      writePersistenceValue('bip_header_radio_playing', 'false');
      setRadioPlaying(false);
      audioRef.current?.pause();
      syncLayoutPreferencesToNeon({ radioPlaying: false });
      recordLayoutInteraction('pause_header_radio', { station: radioStation?.name || '' });
    } else {
      writePersistenceValue('bip_header_radio_closed', 'false');
      writePersistenceValue('bip_header_radio_playing', 'true');
      setRadioClosed(false);
      setRadioPlaying(true);
      if (radioStation?.stream && audioRef.current) {
        if (audioEl.src !== radioStation.stream) {
          audioRef.current.src = radioStation.stream;
        }
        audioRef.current.play().catch(() => {});
      }
      syncLayoutPreferencesToNeon({ radioClosed: false, radioPlaying: true });
      recordLayoutInteraction('play_header_radio', { station: radioStation?.name || '' });
    }
  };

  const handleCloseRadio = (e) => {
    e.preventDefault();
    e.stopPropagation();
    stopAndCloseRadio();
    syncLayoutPreferencesToNeon({ radioClosed: true, radioPlaying: false });
    recordLayoutInteraction('close_header_radio', { station: radioStation?.name || '' });
  };

  const rawDisplayName =
    user?.name ||
    user?.username ||
    readPersistenceValue('bip_user_name') ||
    window.currentUserName ||
    (isAuthenticated ? 'Marcelo Stobbe' : 'User');
  const firstName =
    rawDisplayName && rawDisplayName !== 'User' ? rawDisplayName.split(' ')[0] : 'Marcelo';
  const avatarInitial = (firstName[0] || 'M').toUpperCase();

  const rawPhoto =
    user?.profile_photo ||
    user?.profilePhoto ||
    window.userProfilePhotoUrl ||
    readPersistenceValue('bip_user_profile_photo') ||
    null;

  const profilePhotoUrl = rawPhoto
    ? rawPhoto.startsWith('data:') || rawPhoto.startsWith('http') || rawPhoto.startsWith('/')
      ? rawPhoto
      : `${API_ORIGIN}/static/uploads/profile_photos/${rawPhoto}`
    : null;

  const showRadioBar = Boolean(
    isAuthenticated && radioStation && radioStation.stream && !radioClosed
  );

  return (
    <div className="d-flex flex-column min-vh-100">
      <header className="navbar navbar-dark bg-dark border-bottom border-secondary py-3">
        <div className="container">
          <div className="d-flex align-items-center justify-content-between w-100 px-2 px-sm-0 gap-2">
            <Link
              className="navbar-brand fw-bold fs-4 text-decoration-none m-0"
              to={isAuthenticated ? (isAdmin ? '/notifications' : '/dashboard') : '/'}
            >
              <span className="d-inline d-sm-none" style={{ color: 'var(--accent-color)' }}>
                BIP
              </span>
              <span className="d-none d-sm-inline">
                BODY IN <span style={{ color: 'var(--accent-color)' }}>PROGRESS</span>
              </span>
            </Link>

            {isAuthenticated ? (
              <div
                className={`d-flex align-items-center justify-content-end gap-2 gap-sm-3 ${
                  showRadioBar
                    ? 'flex-column flex-sm-row align-items-end align-items-sm-center'
                    : 'flex-row flex-wrap'
                }`}
              >
                {showRadioBar && (
                  <div
                    id="headerRadioBar"
                    className="d-flex align-items-center gap-2 px-2 py-1 rounded-pill shadow-sm"
                    style={{
                      backgroundColor: 'rgba(212, 175, 55, 0.12)',
                      border: '1px solid var(--accent-color)',
                      maxWidth: '260px',
                    }}
                  >
                    <Link
                      id="headerRadioLink"
                      to="/playlist"
                      className="d-flex align-items-center gap-1 text-decoration-none text-truncate small fw-semibold"
                      style={{ color: 'var(--text-main)', maxWidth: '155px' }}
                      title="Open Training Playlist"
                    >
                      <i className="bi bi-broadcast" style={{ color: 'var(--accent-color)' }}></i>
                      <span id="headerRadioName" className="text-truncate">
                        {radioStation.name || 'Radio'}
                      </span>
                    </Link>
                    <button
                      type="button"
                      id="headerRadioToggleBtn"
                      onClick={handleToggleRadio}
                      className="btn btn-sm p-0 d-flex align-items-center justify-content-center rounded-circle"
                      style={{
                        width: '24px',
                        height: '24px',
                        backgroundColor: 'var(--accent-color)',
                        color: '#111',
                      }}
                      title="Play / Pause Radio"
                    >
                      <i
                        id="headerRadioToggleIcon"
                        className={`bi ${radioPlaying ? 'bi-pause-fill' : 'bi-play-fill'}`}
                        style={{ fontSize: '0.75rem' }}
                      ></i>
                    </button>
                    <button
                      type="button"
                      id="headerRadioCloseBtn"
                      onClick={handleCloseRadio}
                      className="btn btn-sm p-0 d-flex align-items-center justify-content-center rounded-circle btn-outline-secondary"
                      style={{
                        width: '24px',
                        height: '24px',
                        borderColor: 'rgba(255,255,255,0.25)',
                        color: 'var(--text-main)',
                      }}
                      title="Stop & Close Radio"
                    >
                      <i className="bi bi-x" style={{ fontSize: '0.85rem' }}></i>
                    </button>
                  </div>
                )}

                <div className="d-flex align-items-center gap-2 gap-sm-3 flex-wrap justify-content-end">
                  {unreadCount > 0 && (
                    <Link
                      to="/notifications"
                      className="btn btn-sm btn-outline-secondary rounded-circle p-0 d-flex align-items-center justify-content-center position-relative text-decoration-none shadow-sm"
                      style={{
                        width: '36px',
                        height: '36px',
                        borderColor: 'rgba(255, 255, 255, 0.2)',
                      }}
                      title={isAdmin ? 'New Admin Notifications' : 'New Notifications'}
                    >
                      <i className="bi bi-bell-fill" style={{ color: 'var(--accent-color)' }}></i>
                      <span
                        className="position-absolute top-0 start-100 translate-middle badge rounded-pill bg-danger"
                        style={{ fontSize: '0.6rem' }}
                      >
                        {unreadCount}
                      </span>
                    </Link>
                  )}

                  <Link
                    to="/bip"
                    className="btn btn-sm rounded-circle p-0 d-flex align-items-center justify-content-center text-decoration-none shadow-sm"
                    style={{
                      width: '36px',
                      height: '36px',
                      backgroundColor: 'color-mix(in srgb, var(--accent-color) 15%, transparent)',
                      border: '2px solid var(--accent-color)',
                    }}
                    title="BIP Social Feed"
                  >
                    <span
                      className="fw-bold"
                      style={{
                        fontSize: '0.65rem',
                        color: 'var(--accent-color)',
                        letterSpacing: '-0.5px',
                      }}
                    >
                      BIP
                    </span>
                  </Link>

                  <div className="dropdown position-relative" ref={accentDropdownRef}>
                    <button
                      className="btn btn-sm btn-outline-secondary rounded-circle p-0 d-flex align-items-center justify-content-center dropdown-toggle-no-caret"
                      type="button"
                      id="accentColorDropdown"
                      aria-expanded={accentOpen}
                      onClick={() => {
                        setAccentOpen((prev) => !prev);
                        setUserOpen(false);
                      }}
                      style={{
                        width: '36px',
                        height: '36px',
                        borderColor: 'rgba(255, 255, 255, 0.2)',
                      }}
                      title="Choose accent color"
                    >
                      <i className="bi bi-palette-fill" style={{ color: 'var(--accent-color)' }}></i>
                    </button>
                    <ul
                      className={`dropdown-menu dropdown-menu-dark dropdown-menu-end shadow border-secondary ${
                        accentOpen ? 'show' : ''
                      }`}
                      aria-labelledby="accentColorDropdown"
                      style={
                        accentOpen
                          ? { display: 'block', position: 'absolute', right: 0, top: '100%', marginTop: '6px' }
                          : undefined
                      }
                    >
                      <li>
                        <h6
                          className="dropdown-header text-uppercase small"
                          style={{ letterSpacing: '1px' }}
                        >
                          Accent Color
                        </h6>
                      </li>
                      {ACCENT_THEMES.map((item) => (
                        <li key={item.name}>
                          <a
                            className="dropdown-item d-flex align-items-center gap-2"
                            href="#"
                            onClick={(e) => handleSelectAccent(e, item.name)}
                          >
                            <span
                              className="rounded-circle d-inline-block"
                              style={{
                                width: '12px',
                                height: '12px',
                                backgroundColor: item.color,
                              }}
                            ></span>
                            {item.label}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    id="themeToggleBtn"
                    type="button"
                    onClick={handleToggleTheme}
                    className="btn btn-sm btn-outline-secondary rounded-circle p-0 d-flex align-items-center justify-content-center"
                    style={{
                      width: '36px',
                      height: '36px',
                      borderColor: 'rgba(255, 255, 255, 0.2)',
                    }}
                    title="Toggle Light/Dark Mode"
                  >
                    <i
                      id="themeIcon"
                      className={`bi ${theme === 'light' ? 'bi-moon-fill' : 'bi-sun-fill'}`}
                      style={{ color: 'var(--accent-color)' }}
                    ></i>
                  </button>

                  <div className="dropdown position-relative" ref={userDropdownRef}>
                    <button
                      className="btn btn-sm p-0 rounded-circle border-0 dropdown-toggle-no-caret d-flex align-items-center justify-content-center overflow-hidden shadow-sm"
                      type="button"
                      id="userMenuDropdown"
                      aria-expanded={userOpen}
                      onClick={() => {
                        setUserOpen((prev) => !prev);
                        setAccentOpen(false);
                      }}
                      style={{
                        width: '36px',
                        height: '36px',
                        border: '2px solid var(--accent-color)',
                      }}
                      title="User Navigation Hub"
                    >
                      {profilePhotoUrl && !imgError ? (
                        <img
                          src={profilePhotoUrl}
                          alt="Profile"
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          onError={() => setImgError(true)}
                        />
                      ) : (
                        <div
                          className="w-100 h-100 d-flex align-items-center justify-content-center fw-bold"
                          style={{
                            backgroundColor: 'var(--bg-card)',
                            fontSize: '0.85rem',
                            color: 'var(--accent-color)',
                          }}
                        >
                          {avatarInitial}
                        </div>
                      )}
                    </button>
                    <ul
                      className={`dropdown-menu dropdown-menu-dark dropdown-menu-end shadow border-secondary py-2 ${
                        userOpen ? 'show' : ''
                      }`}
                      aria-labelledby="userMenuDropdown"
                      style={
                        userOpen
                          ? {
                              display: 'block',
                              position: 'absolute',
                              right: 0,
                              top: '100%',
                              marginTop: '6px',
                              minWidth: '240px',
                            }
                          : { minWidth: '240px' }
                      }
                    >
                      <li>
                        <div
                          className="px-3 py-2 border-bottom border-secondary mb-1"
                          style={{ color: '#adb5bd', fontSize: '0.9rem' }}
                        >
                          Signed as{' '}
                          <strong style={{ color: 'var(--accent-color)' }}>{firstName}</strong>
                        </div>
                      </li>

                      {!isAdmin && (
                        <li>
                          <Link
                            className="dropdown-item py-2 d-flex align-items-center gap-2"
                            to="/dashboard"
                            onClick={() => setUserOpen(false)}
                          >
                            <i
                              className="bi bi-speedometer2"
                              style={{ color: 'var(--accent-color)' }}
                            ></i>
                            Dashboard
                          </Link>
                        </li>
                      )}

                      <li>
                        <Link
                          className="dropdown-item py-2 d-flex align-items-center gap-2"
                          to="/notifications"
                          onClick={() => setUserOpen(false)}
                        >
                          <i
                            className="bi bi-bell"
                            style={{ color: 'var(--accent-color)' }}
                          ></i>
                          {isAdmin ? 'Admin Board' : 'Notifications'}
                        </Link>
                      </li>

                      {isAdmin && (
                        <li>
                          <Link
                            className="dropdown-item py-2 d-flex align-items-center gap-2"
                            to="/bip"
                            onClick={() => setUserOpen(false)}
                          >
                            <i
                              className="bi bi-people-fill"
                              style={{ color: 'var(--accent-color)' }}
                            ></i>
                            BIP Social Feed
                          </Link>
                        </li>
                      )}

                      {!isAdmin && (
                        <>
                          <li>
                            <Link
                              className="dropdown-item py-2 d-flex align-items-center gap-2"
                              to="/workout"
                              onClick={() => setUserOpen(false)}
                            >
                              <i
                                className="bi bi-activity"
                                style={{ color: 'var(--accent-color)' }}
                              ></i>
                              Workout Center
                            </Link>
                          </li>
                          <li>
                            <Link
                              className="dropdown-item py-2 d-flex align-items-center gap-2"
                              to="/body"
                              onClick={() => setUserOpen(false)}
                            >
                              <i
                                className="bi bi-rulers"
                                style={{ color: 'var(--accent-color)' }}
                              ></i>
                              Body Metrics
                            </Link>
                          </li>
                          <li>
                            <Link
                              className="dropdown-item py-2 d-flex align-items-center gap-2"
                              to="/sleep"
                              onClick={() => setUserOpen(false)}
                            >
                              <i
                                className="bi bi-moon-stars"
                                style={{ color: 'var(--accent-color)' }}
                              ></i>
                              Sleep &amp; Recovery
                            </Link>
                          </li>
                          <li>
                            <Link
                              className="dropdown-item py-2 d-flex align-items-center gap-2"
                              to="/water"
                              onClick={() => setUserOpen(false)}
                            >
                              <i
                                className="bi bi-droplet-half"
                                style={{ color: 'var(--accent-color)' }}
                              ></i>
                              Water Tracker
                            </Link>
                          </li>
                          <li>
                            <Link
                              className="dropdown-item py-2 d-flex align-items-center gap-2"
                              to="/progress"
                              onClick={() => setUserOpen(false)}
                            >
                              <i
                                className="bi bi-graph-up-arrow"
                                style={{ color: 'var(--accent-color)' }}
                              ></i>
                              Progress
                            </Link>
                          </li>
                          <li>
                            <Link
                              className="dropdown-item py-2 d-flex align-items-center gap-2"
                              to="/playlist"
                              onClick={() => setUserOpen(false)}
                            >
                              <i
                                className="bi bi-music-note-beamed"
                                style={{ color: 'var(--accent-color)' }}
                              ></i>
                              Training Playlist
                            </Link>
                          </li>
                        </>
                      )}

                      <li>
                        <hr className="dropdown-divider border-secondary" />
                      </li>

                      <li>
                        <Link
                          className="dropdown-item py-2 d-flex align-items-center gap-2"
                          to="/profile"
                          onClick={() => setUserOpen(false)}
                        >
                          <i className="bi bi-person-gear"></i>
                          Edit Profile
                        </Link>
                      </li>
                      <li>
                        <Link
                          className="dropdown-item py-2 d-flex align-items-center gap-2"
                          to="/password"
                          onClick={() => setUserOpen(false)}
                        >
                          <i className="bi bi-key"></i>
                          Edit Password
                        </Link>
                      </li>

                      <li>
                        <hr className="dropdown-divider border-secondary" />
                      </li>

                      <li>
                        <a
                          className="dropdown-item py-2 d-flex align-items-center gap-2 text-danger"
                          href="#logout"
                          onClick={handleLogout}
                        >
                          <i className="bi bi-box-arrow-right"></i>
                          Logout
                        </a>
                      </li>
                    </ul>
                  </div>
                </div>
              </div>
            ) : (
              <Link
                to="/login"
                className="btn btn-sm px-3 py-2 rounded-pill fw-bold shadow-sm"
                style={{
                  backgroundColor: 'var(--accent-color)',
                  color: '#111',
                  fontFamily: 'inherit',
                  fontSize: '0.85rem',
                }}
              >
                <i className="bi bi-box-arrow-in-right me-1"></i> Login / Register
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="flex-shrink-0 py-4">
        <div className="container">{children}</div>
      </main>

      <footer className="footer mt-auto py-2 pt-1.5 bg-dark border-top border-secondary">
        <div className="container text-center">
          <div className="mb-1">
            <span className="fw-bold text-light" style={{ fontSize: '0.9rem' }}>
              BODY IN <span style={{ color: 'var(--accent-color)' }}>PROGRESS</span>
            </span>
          </div>
          <div className="mb-1 text-light small" style={{ fontSize: '0.8rem', opacity: 0.85 }}>
            &copy; 2026 All rights reserved.
          </div>
          <div className="text-light small" style={{ fontSize: '0.75rem', opacity: 0.7 }}>
            By using this application, you agree to our{' '}
            <Link
              to="/terms"
              className="text-decoration-underline"
              style={{ color: 'var(--accent-color)' }}
            >
              Terms of Service
            </Link>{' '}
            and{' '}
            <Link
              to="/privacy"
              className="text-decoration-underline"
              style={{ color: 'var(--accent-color)' }}
            >
              Privacy Policy
            </Link>
            .
          </div>
        </div>
      </footer>

      <audio
        ref={audioRef}
        id="bipGlobalRadioAudio"
        preload="none"
        style={{ display: 'none' }}
      />
    </div>
  );
}