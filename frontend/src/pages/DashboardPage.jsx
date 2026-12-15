import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const API_BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');

const CORE_MODULES = [
  {
    id: 'workout',
    title: 'Workout Center',
    subtitle: 'Routines, sets & overload tracking',
    description:
      'Build custom split routines, manage resistance progressions, execute session timers, and track personal lifting records.',
    icon: 'bi-activity',
    to: '/workout',
    cta: 'Access Workout Hub',
  },
  {
    id: 'body',
    title: 'Body Metrics',
    subtitle: 'Circumferences & BMI evolution',
    description:
      'Track physical transformation over time by recording circumferences across trunk, upper limbs, and lower limbs with interactive charts.',
    icon: 'bi-rulers',
    to: '/body',
    cta: 'Access Body Metrics',
  },
  {
    id: 'progress',
    title: 'Progress Analytics',
    subtitle: 'Holistic cross-domain insights',
    description:
      'Analyze integrated correlations combining workout overload, recovery, hydration efficiency, and export professional PDF/Image reports.',
    icon: 'bi-graph-up-arrow',
    to: '/progress',
    cta: 'Access Analytics Hub',
  },
  {
    id: 'playlist',
    title: 'Audio & Playlist',
    subtitle: 'High-energy training streams',
    description:
      'Control built-in audio players, tune into high-octane workout beats, and keep your motivation elevated throughout your heavy sessions.',
    icon: 'bi-music-note-beamed',
    to: '/playlist',
    cta: 'Access Audio Hub',
  },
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

function getConfiguredRoutineCount(routinesOverride = null) {
  try {
    const routines =
      routinesOverride !== null
        ? routinesOverride
        : JSON.parse(readPersistenceValue('bip_custom_routines') || '[]');
    if (Array.isArray(routines) && routines.length > 0) {
      return Math.min(8, Math.max(1, routines.length));
    }
  } catch {
    return 1;
  }
  return 1;
}

function getCurrentWeekDateStrings() {
  const now = new Date();
  const startOfWeek = new Date(now);
  const dayOfWeek = startOfWeek.getDay();
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  startOfWeek.setDate(startOfWeek.getDate() + diffToMonday);
  startOfWeek.setHours(0, 0, 0, 0);

  const endOfWeek = new Date(startOfWeek);
  endOfWeek.setDate(startOfWeek.getDate() + 6);
  endOfWeek.setHours(23, 59, 59, 999);

  const dates = new Set();
  const cursor = new Date(startOfWeek);
  while (cursor <= endOfWeek) {
    const year = cursor.getFullYear();
    const month = String(cursor.getMonth() + 1).padStart(2, '0');
    const day = String(cursor.getDate()).padStart(2, '0');
    dates.add(`${year}-${month}-${day}`);
    cursor.setDate(cursor.getDate() + 1);
  }

  return dates;
}

function getWeeklyCompletedWorkoutDays(muscleHistoryOverride = null) {
  try {
    const muscleHistory =
      muscleHistoryOverride !== null
        ? muscleHistoryOverride
        : JSON.parse(readPersistenceValue('bip_muscle_logs') || '{}');
    if (!muscleHistory || typeof muscleHistory !== 'object') {
      return 0;
    }

    const weekDates = getCurrentWeekDateStrings();
    const activeDays = new Set();

    Object.keys(muscleHistory).forEach((muscleGroup) => {
      const logs = muscleHistory[muscleGroup];
      if (!Array.isArray(logs)) return;

      logs.forEach((dayLog) => {
        if (dayLog && dayLog.date && weekDates.has(dayLog.date)) {
          const hasSets =
            Array.isArray(dayLog.exercises) &&
            dayLog.exercises.some((ex) => Array.isArray(ex.sets) && ex.sets.length > 0);
          if (hasSets) {
            activeDays.add(dayLog.date);
          }
        }
      });
    });

    return activeDays.size;
  } catch {
    return 0;
  }
}

function formatConsistencyPercentage(value) {
  const rounded = Math.round(value * 100) / 100;
  if (Number.isInteger(rounded)) {
    return String(rounded);
  }
  return rounded.toFixed(2).replace(/\.?0+$/, '');
}

function computeDashboardMetricsFromSources({
  bodyHistory = [],
  sleepConsumed = null,
  waterConsumed = null,
  muscleLogs = {},
  customRoutines = [],
}) {
  let weightDisplay = '-- kg';
  try {
    if (Array.isArray(bodyHistory) && bodyHistory.length > 0) {
      const latestWeight = bodyHistory[bodyHistory.length - 1]?.Weight;
      if (latestWeight > 0) {
        weightDisplay = `${latestWeight} kg`;
      }
    }
  } catch {
    weightDisplay = '-- kg';
  }

  let sleepDisplay = '-- hrs';
  if (
    sleepConsumed !== null &&
    sleepConsumed !== '' &&
    !Number.isNaN(parseFloat(sleepConsumed))
  ) {
    sleepDisplay = `${parseFloat(sleepConsumed).toFixed(1)} hrs`;
  }

  let waterDisplay = '-- L';
  if (
    waterConsumed !== null &&
    waterConsumed !== '' &&
    !Number.isNaN(parseFloat(waterConsumed))
  ) {
    waterDisplay = `${parseFloat(waterConsumed).toFixed(1)} L`;
  }

  const weeklyDays = getWeeklyCompletedWorkoutDays(muscleLogs);
  const routineCount = getConfiguredRoutineCount(customRoutines);
  const stepPercentage = 100 / routineCount;
  const rawConsistency = Math.min(100, weeklyDays * stepPercentage);
  const formattedConsistency = formatConsistencyPercentage(rawConsistency);

  return {
    weightDisplay,
    sleepDisplay,
    waterDisplay,
    weeklyDays,
    rawConsistency,
    formattedConsistency,
  };
}

function readLocalDashboardMetrics() {
  if (!isLocalTestMode()) {
    return computeDashboardMetricsFromSources({});
  }

  let bodyHistory = [];
  try {
    bodyHistory = JSON.parse(readPersistenceValue('body_metrics_history') || '[]');
  } catch {
    bodyHistory = [];
  }

  let muscleLogs = {};
  try {
    muscleLogs = JSON.parse(readPersistenceValue('bip_muscle_logs') || '{}');
  } catch {
    muscleLogs = {};
  }

  let customRoutines = [];
  try {
    customRoutines = JSON.parse(readPersistenceValue('bip_custom_routines') || '[]');
  } catch {
    customRoutines = [];
  }

  return computeDashboardMetricsFromSources({
    bodyHistory,
    sleepConsumed: readPersistenceValue('sleep_consumed_today'),
    waterConsumed: readPersistenceValue('water_consumed_today'),
    muscleLogs,
    customRoutines,
  });
}

function readActiveTheme() {
  if (typeof document === 'undefined') return 'dark';
  return (
    document.body.getAttribute('data-theme') ||
    (isLocalTestMode() ? readPersistenceValue('BIP_theme') : null) ||
    'dark'
  );
}

export default function DashboardPage() {
  const localMode = isLocalTestMode();
  const { user } = useAuth();
  const [theme, setTheme] = useState(() => readActiveTheme());
  const [serverSummary, setServerSummary] = useState(null);

  const recordDashboardInteraction = useCallback(
    (eventType, details = {}) => {
      const entry = {
        id: Date.now() + Math.random(),
        type: eventType,
        details,
        created_at: new Date().toISOString(),
      };
      if (localMode) {
        try {
          const prev = JSON.parse(readPersistenceValue('dashboard_interactions') || '[]');
          const next = Array.isArray(prev) ? [entry, ...prev].slice(0, 500) : [entry];
          writePersistenceValue('dashboard_interactions', JSON.stringify(next));
        } catch {
        }
        return;
      }

      fetch(buildApiUrl('/api/dashboard/interactions'), {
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
    if (!document.body.getAttribute('data-theme')) {
      const initialTheme = localMode ? readPersistenceValue('BIP_theme') || 'dark' : 'dark';
      document.body.setAttribute('data-theme', initialTheme);
    }
    setTheme(readActiveTheme());

    const observer = new MutationObserver(() => {
      setTheme(readActiveTheme());
    });

    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });

    const handleStorage = (event) => {
      if (!localMode) return;
      if (event.key === 'BIP_theme') {
        setTheme(event.newValue || 'dark');
      }
    };

    const handleClick = (e) => {
      const targetEl = e.target.closest('a, button, [role="button"]');
      if (!targetEl) return;
      const label =
        targetEl.getAttribute('aria-label') ||
        targetEl.getAttribute('title') ||
        targetEl.id ||
        (targetEl.textContent || '').trim().slice(0, 60);
      const href = targetEl.getAttribute('href') || '';
      recordDashboardInteraction('click', {
        element_id: targetEl.id || '',
        label,
        href,
      });
    };

    window.addEventListener('storage', handleStorage);
    document.addEventListener('click', handleClick);
    return () => {
      observer.disconnect();
      window.removeEventListener('storage', handleStorage);
      document.removeEventListener('click', handleClick);
    };
  }, [localMode, recordDashboardInteraction]);

  useEffect(() => {
    if (localMode) return;

    fetch(buildApiUrl('/api/dashboard/summary'), {
      method: 'GET',
      credentials: 'include',
      headers: getAuthHeaders(false),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data === 'object') {
          setServerSummary(data.summary || data);
        }
      })
      .catch(() => {});
  }, [localMode]);

  const isLight = theme === 'light';

  const cardStyle = {
    backgroundColor: isLight ? '#ffffff' : '#242424',
    color: isLight ? '#111111' : '#ffffff',
    border: isLight ? '1px solid rgba(0, 0, 0, 0.12)' : '1px solid rgba(255, 255, 255, 0.1)',
  };

  const streakBoxStyle = {
    backgroundColor: isLight ? '#f4f4f2' : '#161616',
    color: isLight ? '#111111' : '#ffffff',
    border: isLight ? '1px solid rgba(0, 0, 0, 0.14)' : '1px solid rgba(255, 255, 255, 0.08)',
  };

  const outlineBtnStyle = {
    backgroundColor: isLight ? '#f4f4f2' : '#1c1c1c',
    color: isLight ? '#111111' : '#ffffff',
    border: isLight ? '1px solid rgba(0, 0, 0, 0.2)' : '1px solid rgba(255, 255, 255, 0.18)',
  };

  const moduleBtnStyle = {
    backgroundColor: isLight ? 'rgba(130, 118, 79, 0.12)' : 'rgba(130, 118, 79, 0.16)',
    color: isLight ? '#111111' : '#ffffff',
    border: '1px solid rgba(130, 118, 79, 0.45)',
  };

  const primaryTextStyle = {
    color: isLight ? '#111111' : '#ffffff',
  };

  const mutedTextStyle = {
    color: isLight ? '#4b5563' : '#b5b5b5',
  };

  const metrics = useMemo(() => {
    if (localMode) {
      return readLocalDashboardMetrics();
    }
    if (!serverSummary || typeof serverSummary !== 'object') {
      return computeDashboardMetricsFromSources({});
    }
    if (
      serverSummary.weightDisplay ||
      serverSummary.sleepDisplay ||
      serverSummary.waterDisplay ||
      typeof serverSummary.weeklyDays === 'number'
    ) {
      const weeklyDays = Number(serverSummary.weeklyDays || 0);
      const rawConsistency =
        typeof serverSummary.rawConsistency === 'number' ? serverSummary.rawConsistency : 0;
      return {
        weightDisplay: serverSummary.weightDisplay || '-- kg',
        sleepDisplay: serverSummary.sleepDisplay || '-- hrs',
        waterDisplay: serverSummary.waterDisplay || '-- L',
        weeklyDays,
        rawConsistency,
        formattedConsistency:
          serverSummary.formattedConsistency || formatConsistencyPercentage(rawConsistency),
      };
    }
    return computeDashboardMetricsFromSources({
      bodyHistory: serverSummary.body_metrics_history || serverSummary.bodyHistory || [],
      sleepConsumed:
        serverSummary.sleep_consumed_today ?? serverSummary.sleepConsumed ?? null,
      waterConsumed:
        serverSummary.water_consumed_today ?? serverSummary.waterConsumed ?? null,
      muscleLogs: serverSummary.bip_muscle_logs || serverSummary.muscleLogs || {},
      customRoutines: serverSummary.bip_custom_routines || serverSummary.customRoutines || [],
    });
  }, [localMode, serverSummary]);

  if (user?.role === 'admin') {
    return <Navigate to="/notifications" replace />;
  }

  const rawName =
    user?.first_name ||
    user?.name ||
    user?.username ||
    (typeof window !== 'undefined' ? window.currentUserName : '') ||
    'User';
  const firstName = rawName && rawName !== 'User' ? rawName.split(' ')[0] : 'User';

  return (
    <div className="row justify-content-center mb-0">
      <div
        className="col-lg-10 col-md-11 px-3"
        style={{ width: '100%', maxWidth: '950px', margin: '0 auto' }}
      >
        <div
          className="card rounded-5 shadow-lg p-4 p-md-5 mb-4 position-relative overflow-hidden"
          style={cardStyle}
        >
          <div className="row align-items-center position-relative z-1">
            <div className="col-md-8 text-center text-md-start mb-4 mb-md-0">
              <span
                className="badge rounded-pill px-3 py-2 mb-3 fw-semibold text-uppercase tracking-wider"
                style={{
                  backgroundColor: 'rgba(130, 118, 79, 0.16)',
                  color: 'var(--accent-color, #82764f)',
                  border: '1px solid rgba(130, 118, 79, 0.35)',
                }}
              >
                <i className="bi bi-lightning-charge-fill me-1"></i> Active Command Center
              </span>

              <h1 className="fw-bold display-6 mb-2" style={primaryTextStyle}>
                Welcome back,{' '}
                <span style={{ color: 'var(--accent-color, #82764f)' }}>{firstName}</span>
              </h1>

              <p className="small mb-4" style={{ ...mutedTextStyle, maxWidth: '500px' }}>
                Your physical transformation blueprint is active. Monitor your daily recovery, push
                progressive overload, and build momentum.
              </p>

              <div className="d-flex justify-content-center justify-content-md-start gap-3 flex-wrap">
                <Link
                  to="/workout"
                  className="btn px-4 py-2 fw-bold rounded-pill shadow-sm d-inline-flex align-items-center"
                  style={{
                    backgroundColor: 'var(--accent-color, #82764f)',
                    color: '#111111',
                    border: 'none',
                  }}
                >
                  <i className="bi bi-play-fill fs-5 me-1"></i> Launch Workout
                </Link>
                <Link
                  to="/progress"
                  className="btn px-4 py-2 fw-bold rounded-pill shadow-sm d-inline-flex align-items-center"
                  style={outlineBtnStyle}
                >
                  <i
                    className="bi bi-bar-chart-line-fill me-2"
                    style={{ color: 'var(--accent-color, #82764f)' }}
                  ></i>{' '}
                  Analytics
                </Link>
              </div>
            </div>

            <div className="col-md-4 text-center">
              <div className="p-3 rounded-4 shadow-sm" style={streakBoxStyle}>
                <div
                  className="d-inline-flex align-items-center justify-content-center rounded-circle mb-2 shadow-sm"
                  style={{
                    width: '60px',
                    height: '60px',
                    backgroundColor: 'rgba(130, 118, 79, 0.16)',
                    border: '1.5px solid var(--accent-color, #82764f)',
                  }}
                >
                  <i
                    className="bi bi-fire fs-3"
                    style={{ color: 'var(--accent-color, #82764f)' }}
                  ></i>
                </div>
                <h6 className="fw-bold mb-1" style={primaryTextStyle}>
                  Daily Streak
                </h6>
                <div
                  className="display-6 fw-bold d-flex align-items-baseline justify-content-center gap-2 mt-1"
                  style={{ color: 'var(--accent-color, #82764f)' }}
                >
                  <span aria-hidden="true">🔥</span>
                  <span id="dashWorkoutDays">{metrics.weeklyDays}</span>
                  <small
                    id="dashWorkoutDaysLabel"
                    className="fs-6 fw-semibold"
                    style={primaryTextStyle}
                  >
                    {metrics.weeklyDays === 1 ? 'day' : 'days'}
                  </small>
                </div>
                <div
                  className="progress mt-3 rounded-pill"
                  style={{
                    height: '6px',
                    backgroundColor: isLight ? 'rgba(0, 0, 0, 0.12)' : 'rgba(255, 255, 255, 0.12)',
                  }}
                >
                  <div
                    id="dashConsistencyBar"
                    className="progress-bar rounded-pill"
                    role="progressbar"
                    style={{
                      width: `${metrics.rawConsistency}%`,
                      backgroundColor: 'var(--accent-color, #82764f)',
                    }}
                    aria-valuenow={Math.round(metrics.rawConsistency)}
                    aria-valuemin="0"
                    aria-valuemax="100"
                  ></div>
                </div>
                <small
                  id="dashConsistencyText"
                  className="d-block mt-2 fw-medium"
                  style={{
                    fontSize: '0.75rem',
                    color: isLight ? '#374151' : '#cccccc',
                  }}
                >
                  Consistency target: {metrics.formattedConsistency}% achieved
                </small>
              </div>
            </div>
          </div>
        </div>

        <div className="row g-3 mb-4">
          <div className="col-md-3 col-6">
            <Link to="/body" className="text-decoration-none">
              <div className="card rounded-4 shadow-sm p-3 h-100" style={cardStyle}>
                <div className="d-flex align-items-center justify-content-between mb-2">
                  <span className="small fw-semibold" style={mutedTextStyle}>
                    Body Weight
                  </span>
                  <div
                    className="icon-box rounded-circle p-2"
                    style={{ background: 'rgba(130, 118, 79, 0.14)' }}
                  >
                    <i
                      className="bi bi-rulers fs-6"
                      style={{ color: 'var(--accent-color, #82764f)' }}
                    ></i>
                  </div>
                </div>
                <h4 id="dashCardWeight" className="fw-bold mb-0" style={primaryTextStyle}>
                  {metrics.weightDisplay}
                </h4>
                <span className="text-success small fw-medium" style={{ fontSize: '0.72rem' }}>
                  <i className="bi bi-arrow-up-right"></i> Logged today
                </span>
              </div>
            </Link>
          </div>

          <div className="col-md-3 col-6">
            <Link to="/sleep" className="text-decoration-none">
              <div className="card rounded-4 shadow-sm p-3 h-100" style={cardStyle}>
                <div className="d-flex align-items-center justify-content-between mb-2">
                  <span className="small fw-semibold" style={mutedTextStyle}>
                    Sleep Recovery
                  </span>
                  <div
                    className="icon-box rounded-circle p-2"
                    style={{ background: 'rgba(13, 202, 240, 0.12)' }}
                  >
                    <i className="bi bi-moon-stars-fill fs-6 text-info"></i>
                  </div>
                </div>
                <h4 id="dashCardSleep" className="fw-bold mb-0" style={primaryTextStyle}>
                  {metrics.sleepDisplay}
                </h4>
                <span className="text-info small fw-medium" style={{ fontSize: '0.72rem' }}>
                  <i className="bi bi-check-circle"></i> Optimal rest
                </span>
              </div>
            </Link>
          </div>

          <div className="col-md-3 col-6">
            <Link to="/water" className="text-decoration-none">
              <div className="card rounded-4 shadow-sm p-3 h-100" style={cardStyle}>
                <div className="d-flex align-items-center justify-content-between mb-2">
                  <span className="small fw-semibold" style={mutedTextStyle}>
                    Hydration
                  </span>
                  <div
                    className="icon-box rounded-circle p-2"
                    style={{ background: 'rgba(13, 202, 240, 0.12)' }}
                  >
                    <i className="bi bi-droplet-fill fs-6 text-info"></i>
                  </div>
                </div>
                <h4 id="dashCardWater" className="fw-bold mb-0" style={primaryTextStyle}>
                  {metrics.waterDisplay}
                </h4>
                <span className="text-warning small fw-medium" style={{ fontSize: '0.72rem' }}>
                  <i className="bi bi-clock"></i> Daily target
                </span>
              </div>
            </Link>
          </div>

          <div className="col-md-3 col-6">
            <Link to="/bip" className="text-decoration-none">
              <div className="card rounded-4 shadow-sm p-3 h-100" style={cardStyle}>
                <div className="d-flex align-items-center justify-content-between mb-2">
                  <span className="small fw-semibold" style={mutedTextStyle}>
                    BIP Feed
                  </span>
                  <div
                    className="icon-box rounded-circle p-2"
                    style={{ background: 'rgba(255, 193, 7, 0.12)' }}
                  >
                    <i className="bi bi-people-fill fs-6 text-warning"></i>
                  </div>
                </div>
                <h4 className="fw-bold mb-0" style={primaryTextStyle}>
                  Active
                </h4>
                <span className="small fw-medium" style={{ fontSize: '0.72rem', ...mutedTextStyle }}>
                  <i className="bi bi-chat-heart"></i> Community posts
                </span>
              </div>
            </Link>
          </div>
        </div>

        <div className="d-flex align-items-center justify-content-between mb-3">
          <h5 className="fw-bold mb-0" style={primaryTextStyle}>
            <i
              className="bi bi-grid-fill me-2"
              style={{ color: 'var(--accent-color, #82764f)' }}
            ></i>
            Core Ecosystem Modules
          </h5>
          <span className="small" style={mutedTextStyle}>
            Select a module to manage
          </span>
        </div>

        <div className="row g-4">
          {CORE_MODULES.map((mod) => (
            <div key={mod.id} className="col-md-6">
              <div
                className="card rounded-4 shadow p-4 h-100 d-flex flex-column"
                style={cardStyle}
              >
                <div className="d-flex align-items-center gap-3 mb-3">
                  <div
                    className="rounded-circle p-3 d-flex align-items-center justify-content-center shadow-sm"
                    style={{
                      width: '55px',
                      height: '55px',
                      background: 'rgba(130, 118, 79, 0.16)',
                      border: '1px solid var(--accent-color, #82764f)',
                    }}
                  >
                    <i
                      className={`bi ${mod.icon} fs-4`}
                      style={{ color: 'var(--accent-color, #82764f)' }}
                    ></i>
                  </div>
                  <div>
                    <h5 className="fw-bold mb-0" style={primaryTextStyle}>
                      {mod.title}
                    </h5>
                    <span className="small" style={mutedTextStyle}>
                      {mod.subtitle}
                    </span>
                  </div>
                </div>
                <p className="small mb-4" style={mutedTextStyle}>
                  {mod.description}
                </p>
                <div className="mt-auto">
                  <Link
                    to={mod.to}
                    className="btn btn-sm w-100 fw-bold rounded-pill py-2 shadow-sm d-flex align-items-center justify-content-center gap-2"
                    style={moduleBtnStyle}
                  >
                    <span>{mod.cta}</span> <i className="bi bi-arrow-right"></i>
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}