import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarController,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
} from 'chart.js';
import { Bar, Line } from 'react-chartjs-2';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  LineController,
  BarController,
  Filler,
  Tooltip,
  Legend
);

const API_BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');

const TIMEFRAME_OPTIONS = [
  { value: 7, label: 'Last 7 Days' },
  { value: 14, label: 'Last 14 Days' },
  { value: 30, label: 'Last 30 Days' },
  { value: 60, label: 'Last 2 Months (60 Days)' },
  { value: 90, label: 'Last 3 Months (90 Days)' },
  { value: 120, label: 'Last 4 Months (120 Days)' },
  { value: 150, label: 'Last 5 Months (150 Days)' },
  { value: 180, label: 'Last 6 Months (180 Days)' },
  { value: 240, label: 'Last 8 Months (240 Days)' },
  { value: 270, label: 'Last 9 Months (270 Days)' },
  { value: 365, label: 'Last 1 Year (365 Days)' },
];

const MEASUREMENT_PALETTE = [
  '#0d6efd',
  '#20c997',
  '#d4af37',
  '#0dcaf0',
  '#a855f7',
  '#f97316',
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

function getLocalIsoDate(dateObj = new Date()) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getDatesRange(days) {
  const dates = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    dates.push(getLocalIsoDate(d));
  }
  return dates;
}

function formatCompactAxisNumber(val) {
  if (val === null || val === undefined || Number.isNaN(val)) return '';
  const abs = Math.abs(val);
  if (abs >= 1000000) return `${(val / 1000000).toFixed(1).replace(/\.0$/, '')}M`;
  if (abs >= 1000) return `${(val / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return Number.isInteger(val) ? String(val) : String(Number(val.toFixed(1)));
}

function formatCleanValue(val, decimals = 1) {
  if (val === null || val === undefined || Number.isNaN(val)) return '';
  const num = Number(val);
  if (Number.isInteger(num)) return String(num);
  return num.toFixed(decimals).replace(/\.?0+$/, '');
}

function safeParseJson(key, fallback) {
  if (!isLocalTestMode()) return fallback;
  try {
    const raw = readPersistenceValue(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function calculateDailyWorkoutVolume(workoutLogs, dateStr) {
  let vol = 0;
  if (!workoutLogs || typeof workoutLogs !== 'object') return 0;

  Object.keys(workoutLogs).forEach((mg) => {
    const mgLogs = Array.isArray(workoutLogs[mg]) ? workoutLogs[mg] : [];
    const dayLog = mgLogs.find((l) => l && l.date === dateStr);
    if (dayLog && Array.isArray(dayLog.exercises)) {
      dayLog.exercises.forEach((ex) => {
        if (ex && Array.isArray(ex.sets)) {
          ex.sets.forEach((s) => {
            const kg = Number(s?.kg) || 0;
            const reps = Number(s?.reps) || 0;
            vol += kg * reps;
          });
        }
      });
    }
  });
  return vol;
}

function getWorkoutDurationMinutesForDate(workoutLogs, dateStr, sessionHistory = []) {
  let minutes = 0;
  let hasSession = false;

  if (Array.isArray(sessionHistory)) {
    const foundSession = sessionHistory.find((s) => s && s.date === dateStr);
    if (foundSession) {
      const rawSec = Number(foundSession.durationSeconds ?? foundSession.seconds ?? 0);
      const rawMin = Number(foundSession.durationMinutes ?? foundSession.minutes ?? 0);
      if (rawSec > 0) {
        minutes += rawSec / 60;
        hasSession = true;
      } else if (rawMin > 0) {
        minutes += rawMin;
        hasSession = true;
      }
    }
  }

  if (workoutLogs && typeof workoutLogs === 'object') {
    Object.keys(workoutLogs).forEach((mg) => {
      const mgLogs = Array.isArray(workoutLogs[mg]) ? workoutLogs[mg] : [];
      const dayLog = mgLogs.find((l) => l && l.date === dateStr);
      if (dayLog) {
        if (typeof dayLog.durationMinutes === 'number' && dayLog.durationMinutes > 0) {
          minutes = Math.max(minutes, dayLog.durationMinutes);
          hasSession = true;
        } else if (typeof dayLog.durationSeconds === 'number' && dayLog.durationSeconds > 0) {
          minutes = Math.max(minutes, dayLog.durationSeconds / 60);
          hasSession = true;
        } else if (!hasSession) {
          let totalSets = 0;
          (dayLog.exercises || []).forEach((ex) => {
            totalSets += (ex?.sets || []).length;
          });
          if (totalSets > 0) {
            minutes += totalSets * 2.5;
          }
        }
      }
    });
  }

  return Number(minutes.toFixed(1));
}

function getBodyMetricForDate(bodyLogs, dateStr) {
  if (!Array.isArray(bodyLogs)) return null;
  const entry = bodyLogs.find((b) => b && b.date === dateStr);
  if (!entry || entry.Weight === undefined || entry.Weight === null || entry.Weight === '') {
    return null;
  }
  const parsed = parseFloat(entry.Weight);
  return Number.isNaN(parsed) ? null : parsed;
}

function getSleepHoursForDate(sleepLogs, dateStr) {
  if (!Array.isArray(sleepLogs)) return null;
  const entry = sleepLogs.find((s) => s && s.date === dateStr);
  if (!entry || entry.hours === undefined || entry.hours === null || entry.hours === '') {
    return null;
  }
  const parsed = parseFloat(entry.hours);
  return Number.isNaN(parsed) ? null : parsed;
}

function getWaterVolumeForDate(waterLogs, dateStr) {
  if (Array.isArray(waterLogs)) {
    const entry = waterLogs.find((w) => w && w.date === dateStr);
    if (!entry || entry.volume === undefined || entry.volume === null) return 0;
    const parsed = parseFloat(entry.volume);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (waterLogs && typeof waterLogs === 'object') {
    const ml = Number(waterLogs[dateStr] || 0);
    return ml / 1000;
  }
  return 0;
}

function extractMeasurementRegions(bodyLogs) {
  const regions = new Set();
  const ignoredKeys = new Set([
    'date',
    'Weight',
    'weight',
    'Height',
    'height',
    'bodyFat',
    'body_fat',
  ]);

  (bodyLogs || []).forEach((entry) => {
    if (!entry || typeof entry !== 'object') return;
    if (entry.measurements && typeof entry.measurements === 'object') {
      Object.keys(entry.measurements).forEach((k) => {
        if (
          !ignoredKeys.has(k) &&
          entry.measurements[k] !== null &&
          entry.measurements[k] !== '' &&
          !Number.isNaN(parseFloat(entry.measurements[k]))
        ) {
          regions.add(k);
        }
      });
    }
    Object.keys(entry).forEach((k) => {
      if (
        !ignoredKeys.has(k) &&
        entry[k] !== null &&
        entry[k] !== '' &&
        !Number.isNaN(parseFloat(entry[k]))
      ) {
        regions.add(k);
      }
    });
  });

  return Array.from(regions);
}

function getMeasurementValueForDate(bodyLogs, dateStr, regionKey) {
  const entry = (bodyLogs || []).find((b) => b && b.date === dateStr);
  if (!entry) return null;
  if (
    entry.measurements &&
    entry.measurements[regionKey] !== undefined &&
    entry.measurements[regionKey] !== ''
  ) {
    const val = parseFloat(entry.measurements[regionKey]);
    return Number.isNaN(val) ? null : val;
  }
  if (entry[regionKey] !== undefined && entry[regionKey] !== '') {
    const val = parseFloat(entry[regionKey]);
    return Number.isNaN(val) ? null : val;
  }
  return null;
}

function buildChartOptions({
  unitSuffix = '',
  showLegend = false,
  beginAtZero = true,
  isNarrow = false,
  customYScales = null,
  customTooltipLabel = null,
}) {
  const defaultY = {
    beginAtZero,
    grid: {
      color: 'rgba(148, 163, 184, 0.12)',
    },
    ticks: {
      color: '#94a3b8',
      maxTicksLimit: isNarrow ? 4 : 5,
      font: {
        size: isNarrow ? 9.5 : 10.5,
      },
      callback(value) {
        const compact = formatCompactAxisNumber(value);
        return unitSuffix ? `${compact} ${unitSuffix}` : compact;
      },
    },
  };

  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    interaction: {
      mode: 'index',
      intersect: false,
    },
    plugins: {
      legend: {
        display: showLegend,
        position: 'top',
        labels: {
          boxWidth: isNarrow ? 10 : 12,
          padding: isNarrow ? 8 : 12,
          color: '#cbd5e1',
          font: {
            size: isNarrow ? 10 : 11,
            weight: '600',
          },
        },
      },
      tooltip: {
        enabled: true,
        padding: 8,
        titleFont: { size: isNarrow ? 11 : 12 },
        bodyFont: { size: isNarrow ? 11 : 12 },
        callbacks: {
          label(context) {
            if (customTooltipLabel) {
              return customTooltipLabel(context);
            }
            const raw = context.parsed.y;
            if (raw === null || raw === undefined) return `${context.dataset.label}: --`;
            const formatted = formatCleanValue(raw, 2);
            const suffix = unitSuffix ? ` ${unitSuffix}` : '';
            return `${context.dataset.label}: ${formatted}${suffix}`;
          },
        },
      },
    },
    scales: {
      x: {
        grid: {
          display: false,
        },
        ticks: {
          color: '#94a3b8',
          maxRotation: 0,
          autoSkip: true,
          maxTicksLimit: isNarrow ? 5 : 7,
          font: {
            size: isNarrow ? 9.5 : 10.5,
          },
        },
      },
      ...(customYScales || { y: defaultY }),
    },
  };
}

function loadScriptOnce(src, checkFn) {
  return new Promise((resolve, reject) => {
    if (checkFn()) {
      resolve();
      return;
    }
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)));
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(script);
  });
}

async function ensureExportLibs() {
  await loadScriptOnce(
    'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js',
    () => typeof window.html2canvas === 'function'
  );
  await loadScriptOnce(
    'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
    () => Boolean(window.jspdf && window.jspdf.jsPDF)
  );
}

function getBlockBreakPoints(targetEl, scale) {
  const wrapperRect = targetEl.getBoundingClientRect();
  if (!wrapperRect || wrapperRect.height <= 0) return [];

  const selectors = [
    '.col-md-6 > .card',
    '.card.rounded-4',
    '.p-3.rounded-4',
    '.row.g-3',
  ];

  const candidates = Array.from(targetEl.querySelectorAll(selectors.join(',')));
  const leafCards = candidates.filter((el) => {
    if (el.classList.contains('row')) return false;
    const rect = el.getBoundingClientRect();
    return rect.height > 0 && rect.height < wrapperRect.height * 0.85;
  });

  const edgesSet = new Set();
  leafCards.forEach((el) => {
    const rect = el.getBoundingClientRect();
    const topPx = Math.round((rect.top - wrapperRect.top) * scale);
    const bottomPx = Math.round((rect.bottom - wrapperRect.top) * scale);
    if (topPx > 0) edgesSet.add(topPx);
    if (bottomPx > 0) edgesSet.add(bottomPx);
  });

  return Array.from(edgesSet).sort((a, b) => a - b);
}

function chooseSafeBreakY(breakPoints, currentY, maxSliceHeightPx, minAdvancePx) {
  const hardLimitY = currentY + maxSliceHeightPx;
  const minY = currentY + minAdvancePx;

  const validBreaks = breakPoints.filter((y) => y > minY && y <= hardLimitY);
  if (validBreaks.length > 0) {
    return validBreaks[validBreaks.length - 1];
  }

  const fallbackBreaks = breakPoints.filter(
    (y) => y > currentY + 40 && y <= hardLimitY + Math.round(maxSliceHeightPx * 0.15)
  );
  if (fallbackBreaks.length > 0) {
    return fallbackBreaks[fallbackBreaks.length - 1];
  }

  return hardLimitY;
}

function AccentOptionPicker({ id, options, value, onChange, minWidth = '210px' }) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const selectedOption = options.find((opt) => String(opt.value) === String(value));
  const displayLabel = selectedOption ? selectedOption.label : String(value ?? '');

  return (
    <div ref={containerRef} className="position-relative" style={{ minWidth }}>
      <button
        id={id}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="form-select form-select-sm custom-select-dropdown text-start d-flex align-items-center justify-content-between w-100"
        style={{
          borderColor: open ? 'var(--accent-color)' : 'rgba(148, 163, 184, 0.35)',
          boxShadow: open
            ? '0 0 0 0.2rem color-mix(in srgb, var(--accent-color) 28%, transparent)'
            : undefined,
        }}
      >
        <span className="text-truncate">{displayLabel}</span>
      </button>

      {open && (
        <div
          className="position-absolute start-0 end-0 mt-1 rounded-3 border shadow-lg"
          style={{
            zIndex: 1060,
            backgroundColor: 'var(--bg-card, #1e1e1e)',
            borderColor: 'var(--accent-color)',
            maxHeight: '190px',
            overflowY: 'auto',
          }}
        >
          {options.map((opt) => {
            const isSelected = String(opt.value) === String(value);
            return (
              <button
                key={String(opt.value)}
                type="button"
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className="w-100 text-start border-0 d-flex align-items-center justify-content-between px-3"
                style={{
                  height: '38px',
                  backgroundColor: isSelected ? 'var(--accent-color)' : 'transparent',
                  color: isSelected ? '#111111' : 'var(--text-color, #ffffff)',
                  fontWeight: isSelected ? 700 : 400,
                  fontSize: '0.84rem',
                }}
                onMouseEnter={(e) => {
                  if (!isSelected) {
                    e.currentTarget.style.backgroundColor =
                      'color-mix(in srgb, var(--accent-color) 22%, transparent)';
                    e.currentTarget.style.color = 'var(--accent-color)';
                  }
                }}
                onMouseLeave={(e) => {
                  if (!isSelected) {
                    e.currentTarget.style.backgroundColor = 'transparent';
                    e.currentTarget.style.color = 'var(--text-color, #ffffff)';
                  }
                }}
              >
                <span className="text-truncate">{opt.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function ProgressPage() {
  const localMode = isLocalTestMode();

  const [isConfigured, setIsConfigured] = useState(() =>
    localMode ? readPersistenceValue('progress_configured') === 'true' : false
  );
  const [hubOptIn, setHubOptIn] = useState(() =>
    localMode ? readPersistenceValue('progress_hub_optin') === 'true' : false
  );
  const [configCardOpen, setConfigCardOpen] = useState(() => {
    if (!localMode) return true;
    const configured = readPersistenceValue('progress_configured') === 'true';
    return !configured;
  });

  const [timeframeDays, setTimeframeDays] = useState(30);
  const [selectedMeasurementRegion, setSelectedMeasurementRegion] = useState('All');
  const [isNarrow, setIsNarrow] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 576 : false
  );
  const [isExporting, setIsExporting] = useState(false);
  const [remoteLogs, setRemoteLogs] = useState({
    workoutLogs: {},
    bodyLogs: [],
    sleepLogs: [],
    waterLogs: {},
    sessionHistory: [],
  });

  const exportableReportRef = useRef(null);
  const analyticsContentRef = useRef(null);

  const recordProgressInteraction = useCallback(
    (eventType, details = {}) => {
      const entry = {
        id: Date.now() + Math.random(),
        type: eventType,
        details,
        created_at: new Date().toISOString(),
      };
      if (localMode) {
        try {
          const prev = JSON.parse(readPersistenceValue('progress_interactions') || '[]');
          const next = Array.isArray(prev) ? [entry, ...prev].slice(0, 500) : [entry];
          writePersistenceValue('progress_interactions', JSON.stringify(next));
        } catch {     
        }
        return;
      }

      fetch(buildApiUrl('/api/progress/interactions'), {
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

  const persistProgressStateToNeon = useCallback(
    (nextState) => {
      if (localMode) return;
      fetch(buildApiUrl('/api/progress/state'), {
        method: 'PUT',
        credentials: 'include',
        headers: getAuthHeaders(true),
        body: JSON.stringify(nextState),
      }).catch(() => {});
    },
    [localMode]
  );

  useEffect(() => {
    if (localMode) return;

    fetch(buildApiUrl('/api/progress/state'), {
      method: 'GET',
      credentials: 'include',
      headers: getAuthHeaders(false),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data || typeof data !== 'object') return;
        const resolved = data.state || data;
        const configuredVal = Boolean(
          resolved.configured ?? resolved.progress_configured ?? data.configured
        );
        const optInVal = Boolean(
          resolved.hubOptIn ?? resolved.progress_hub_optin ?? data.hubOptIn
        );
        setIsConfigured(configuredVal);
        setHubOptIn(optInVal);
        setConfigCardOpen(!configuredVal);
        if (resolved.timeframeDays || resolved.timeframe_days) {
          setTimeframeDays(Number(resolved.timeframeDays || resolved.timeframe_days) || 30);
        }
      })
      .catch(() => {});
  }, [localMode]);

  useEffect(() => {
    if (localMode) return;

    fetch(buildApiUrl(`/api/progress/analytics?days=${encodeURIComponent(timeframeDays)}`), {
      method: 'GET',
      credentials: 'include',
      headers: getAuthHeaders(false),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data || typeof data !== 'object') return;
        const payload = data.analytics || data;
        setRemoteLogs({
          workoutLogs:
            payload.workoutLogs && typeof payload.workoutLogs === 'object'
              ? payload.workoutLogs
              : payload.bip_muscle_logs && typeof payload.bip_muscle_logs === 'object'
              ? payload.bip_muscle_logs
              : {},
          bodyLogs: Array.isArray(payload.bodyLogs)
            ? payload.bodyLogs
            : Array.isArray(payload.body_metrics_history)
            ? payload.body_metrics_history
            : [],
          sleepLogs: Array.isArray(payload.sleepLogs)
            ? payload.sleepLogs
            : Array.isArray(payload.sleep_metrics_history)
            ? payload.sleep_metrics_history
            : [],
          waterLogs:
            payload.waterLogs && typeof payload.waterLogs === 'object'
              ? payload.waterLogs
              : Array.isArray(payload.water_metrics_history)
              ? payload.water_metrics_history
              : payload.water_metrics_history && typeof payload.water_metrics_history === 'object'
              ? payload.water_metrics_history
              : {},
          sessionHistory: Array.isArray(payload.sessionHistory)
            ? payload.sessionHistory
            : Array.isArray(payload.bip_workout_sessions)
            ? payload.bip_workout_sessions
            : [],
        });
      })
      .catch(() => {});
  }, [localMode, timeframeDays]);

  useEffect(() => {
    const handleResize = () => {
      setIsNarrow(window.innerWidth < 576);
    };
    const handleClick = (e) => {
      const targetEl = e.target.closest('button, a, [role="button"]');
      if (!targetEl) return;
      const label =
        targetEl.getAttribute('aria-label') ||
        targetEl.getAttribute('title') ||
        targetEl.id ||
        (targetEl.textContent || '').trim().slice(0, 60);
      recordProgressInteraction('click', {
        element_id: targetEl.id || '',
        label,
      });
    };

    window.addEventListener('resize', handleResize);
    document.addEventListener('click', handleClick);
    return () => {
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('click', handleClick);
    };
  }, [recordProgressInteraction]);

  const showAnalyticsContent = isConfigured && hubOptIn && !configCardOpen;

  const handleToggleHubCheckbox = (checked) => {
    setHubOptIn(checked);
    writePersistenceValue('progress_hub_optin', String(checked));
    let nextConfigured = isConfigured;
    if (!checked) {
      writePersistenceValue('progress_configured', 'false');
      nextConfigured = false;
      setIsConfigured(false);
    }
    persistProgressStateToNeon({
      configured: nextConfigured,
      hubOptIn: checked,
      timeframeDays,
    });
    recordProgressInteraction('toggle_progress_hub', { enabled: checked });
  };

  const handleSaveConfiguration = () => {
    writePersistenceValue('progress_configured', 'true');
    writePersistenceValue('progress_hub_optin', 'true');
    setIsConfigured(true);
    setHubOptIn(true);
    setConfigCardOpen(false);
    persistProgressStateToNeon({
      configured: true,
      hubOptIn: true,
      timeframeDays,
    });
    recordProgressInteraction('save_progress_configuration', { timeframe_days: timeframeDays });
  };

  const handleOpenConfigurationHub = () => {
    setConfigCardOpen(true);
    setHubOptIn(true);
    writePersistenceValue('progress_hub_optin', 'true');
    persistProgressStateToNeon({
      configured: isConfigured,
      hubOptIn: true,
      timeframeDays,
    });
    recordProgressInteraction('open_progress_configuration');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const analyticsBundle = useMemo(() => {
    const dates = getDatesRange(timeframeDays);
    const shortLabels = dates.map((d) => d.slice(5));

    const workoutLogs = localMode ? safeParseJson('bip_muscle_logs', {}) : remoteLogs.workoutLogs;
    const bodyLogsRaw = localMode
      ? safeParseJson('body_metrics_history', [])
      : remoteLogs.bodyLogs;
    const bodyLogs = Array.isArray(bodyLogsRaw) ? bodyLogsRaw : [];
    const sleepLogsRaw = localMode
      ? safeParseJson('sleep_metrics_history', [])
      : remoteLogs.sleepLogs;
    const sleepLogs = Array.isArray(sleepLogsRaw) ? sleepLogsRaw : [];
    const waterLogs = localMode
      ? safeParseJson('water_metrics_history', {})
      : remoteLogs.waterLogs;
    const sessionHistory = localMode
      ? safeParseJson('bip_workout_sessions', [])
      : remoteLogs.sessionHistory;

    const workoutData = dates.map((d) => calculateDailyWorkoutVolume(workoutLogs, d));
    const durationData = dates.map((d) =>
      getWorkoutDurationMinutesForDate(workoutLogs, d, sessionHistory)
    );
    const bodyData = dates.map((d) => getBodyMetricForDate(bodyLogs, d));
    const sleepData = dates.map((d) => getSleepHoursForDate(sleepLogs, d));
    const waterData = dates.map((d) => getWaterVolumeForDate(waterLogs, d));

    const totalVol = workoutData.reduce((a, b) => a + b, 0);
    const workoutActiveDays = workoutData.filter((v) => v > 0).length;
    const workoutBadge =
      totalVol > 0 ? `${formatCompactAxisNumber(Math.round(totalVol))} kg` : 'No logs';
    const workoutAnalysisText =
      workoutActiveDays > 0
        ? `Shows daily training volume (kg × reps) across the selected period: ${workoutActiveDays} active workout days with an average of ${formatCompactAxisNumber(
            Math.round(totalVol / workoutActiveDays)
          )} kg per session and ${formatCompactAxisNumber(Math.round(totalVol))} kg total volume.`
        : 'Shows daily training volume (kg × reps) across the selected period. No training volume logged yet; recording workout sets will reveal session frequency, average load per session, and progressive overload consistency.';

    const totalMin = durationData.reduce((a, b) => a + b, 0);
    const durationActiveDays = durationData.filter((v) => v > 0).length;
    const durationBadge =
      durationActiveDays > 0 ? `${Math.round(totalMin / durationActiveDays)}m avg` : 'No logs';
    const durationAnalysisText =
      durationActiveDays > 0
        ? `Shows time spent training (in minutes) per session day: ${durationActiveDays} active days with an average of ${Math.round(
            totalMin / durationActiveDays
          )} min/session and ${formatCleanValue(Math.round(totalMin), 0)} min (${formatCleanValue(
            totalMin / 60,
            1
          )}h) total time.`
        : 'Shows time spent training (in minutes) per session day across the selected period. No workout duration logged yet; completing sessions will show training time consistency and average session length.';

    const validBody = bodyData.filter((v) => v !== null);
    let bodyBadge = 'No logs';
    let bodyAnalysisText =
      'Tracks body weight measurements over time and compares current weight against height for BMI reference. No weight measurements recorded yet in this period.';
    if (validBody.length > 0) {
      const firstW = validBody[0];
      const lastW = validBody[validBody.length - 1];
      const diff = Number((lastW - firstW).toFixed(1));
      const latestEntry = bodyLogs[bodyLogs.length - 1];
      let bmiStr = '';
      if (latestEntry && Number(latestEntry.Height) > 0) {
        const bmi = lastW / (Number(latestEntry.Height) * Number(latestEntry.Height));
        bmiStr = ` Current BMI is ${bmi.toFixed(1)}.`;
      }
      if (diff > 0) {
        bodyBadge = `+${formatCleanValue(diff, 1)} kg`;
        bodyAnalysisText = `Tracks body weight over time: gained +${formatCleanValue(
          diff,
          1
        )} kg across the period, reaching ${formatCleanValue(lastW, 1)} kg.${bmiStr}`;
      } else if (diff < 0) {
        bodyBadge = `${formatCleanValue(diff, 1)} kg`;
        bodyAnalysisText = `Tracks body weight over time: changed by ${formatCleanValue(
          diff,
          1
        )} kg across the period, currently at ${formatCleanValue(lastW, 1)} kg.${bmiStr}`;
      } else {
        bodyBadge = `${formatCleanValue(lastW, 1)} kg`;
        bodyAnalysisText = `Tracks body weight over time: weight remained steady at ${formatCleanValue(
          lastW,
          1
        )} kg across the period.${bmiStr}`;
      }
    }

    const regions = extractMeasurementRegions(bodyLogs);
    const regionTabOptions = regions.length > 0 ? ['All', ...regions] : [];
    const activeRegionFilter =
      regionTabOptions.includes(selectedMeasurementRegion) ? selectedMeasurementRegion : 'All';
    const activeRegions =
      activeRegionFilter === 'All' ? regions.slice(0, 4) : [activeRegionFilter];

    let hasAnyMeasurement = false;
    const summaryParts = [];
    const measurementDatasets = activeRegions.map((reg, idx) => {
      const series = dates.map((d) => getMeasurementValueForDate(bodyLogs, d, reg));
      const valid = series.filter((v) => v !== null);
      if (valid.length > 0) {
        hasAnyMeasurement = true;
        const firstVal = valid[0];
        const lastVal = valid[valid.length - 1];
        const diff = Number((lastVal - firstVal).toFixed(1));
        const sign = diff > 0 ? '+' : '';
        summaryParts.push(
          `${reg}: ${formatCleanValue(lastVal, 1)} cm (${sign}${formatCleanValue(diff, 1)})`
        );
      }

      const color = MEASUREMENT_PALETTE[idx % MEASUREMENT_PALETTE.length];
      return {
        label: reg,
        data: series,
        borderColor: color,
        backgroundColor: 'transparent',
        tension: 0.25,
        pointRadius: isNarrow ? 2 : 2.5,
        spanGaps: true,
      };
    });

    let measurementsBadge = 'No logs';
    let measurementsAnalysisText =
      'Tracks body circumference changes (in cm) across recorded body regions. No body measurements logged yet; adding regional measurements will display area-by-area progress.';

    if (hasAnyMeasurement) {
      if (activeRegionFilter === 'All') {
        measurementsBadge = `${activeRegions.length} areas`;
        measurementsAnalysisText = `Tracks body circumference changes (in cm) across recorded regions (${summaryParts.join(
          ' · '
        )}). Use the filter buttons above to inspect a single region.`;
      } else {
        const firstMatch = summaryParts[0] || activeRegionFilter;
        const series = dates
          .map((d) => getMeasurementValueForDate(bodyLogs, d, activeRegionFilter))
          .filter((v) => v !== null);
        const diff =
          series.length > 1 ? Number((series[series.length - 1] - series[0]).toFixed(1)) : 0;
        measurementsBadge = `${diff > 0 ? '+' : ''}${formatCleanValue(diff, 1)} cm`;
        measurementsAnalysisText = `Focused view for ${firstMatch} over the selected period, showing exact circumference progression in centimeters.`;
      }
    }

    const validSleep = sleepData.filter((v) => v !== null);
    let sleepBadge = 'No logs';
    let sleepAnalysisText =
      'Monitors nightly sleep hours to evaluate recovery readiness. No sleep records logged yet for this timeframe.';
    const avgSleep =
      validSleep.length > 0 ? validSleep.reduce((a, b) => a + b, 0) / validSleep.length : 0;

    if (validSleep.length > 0) {
      const cleanAvgSleep = formatCleanValue(avgSleep, 1);
      sleepBadge = `${cleanAvgSleep}h avg`;
      sleepAnalysisText =
        avgSleep < 7.0
          ? `Monitors nightly sleep hours across ${validSleep.length} logged days: average is ${cleanAvgSleep}h/day, which is below the 7h–9h target for full recovery.`
          : `Monitors nightly sleep hours across ${validSleep.length} logged days: average is ${cleanAvgSleep}h/day, supporting consistent recovery and energy.`;
    }

    const totalWater = waterData.reduce((a, b) => a + b, 0);
    const waterActiveDays = waterData.filter((v) => v > 0).length;
    let waterBadge = 'No logs';
    let waterAnalysisText =
      'Tracks daily water intake in liters to show hydration consistency. No hydration records logged yet in this period.';
    const avgWater = waterData.length > 0 ? totalWater / waterData.length : 0;

    if (waterActiveDays > 0) {
      const cleanAvgWater = formatCleanValue(totalWater / waterActiveDays, 1);
      waterBadge = `${cleanAvgWater}L avg`;
      waterAnalysisText =
        totalWater / waterActiveDays < 2.0
          ? `Tracks daily water intake in liters across ${waterActiveDays} logged days: average is ${cleanAvgWater}L/day (${formatCleanValue(
              totalWater,
              1
            )}L total), below the 2L daily reference.`
          : `Tracks daily water intake in liters across ${waterActiveDays} logged days: average is ${cleanAvgWater}L/day (${formatCleanValue(
              totalWater,
              1
            )}L total), supporting steady hydration.`;
    }

    let overlayAnalysisText =
      'Compares workout volume (kg), sleep (h), and water (L) side by side over time to see how rest and hydration align with training output.';
    if (validSleep.length > 0 && avgSleep < 6.5 && totalVol > 5000) {
      overlayAnalysisText =
        'Compares workout volume (kg), sleep (h), and water (L) over time: higher training volume combined with lower sleep average can signal recovery strain.';
    } else if (validSleep.length > 0 && avgSleep >= 7.5) {
      overlayAnalysisText =
        'Compares workout volume (kg), sleep (h), and water (L) over time: solid sleep duration supports training output and daily hydration habits.';
    }

    const insights = [];
    if (validSleep.length > 0 && avgSleep < 6.5 && workoutActiveDays >= 3) {
      insights.push({
        type: 'warning',
        title: 'Sleep Deficit vs Training Load',
        desc: `Avg ${formatCleanValue(
          avgSleep,
          1
        )}h sleep across ${workoutActiveDays} workout days may limit recovery.`,
      });
    } else if (validSleep.length > 0 && avgSleep >= 7.5) {
      insights.push({
        type: 'success',
        title: 'Strong Sleep Recovery',
        desc: `Avg ${formatCleanValue(
          avgSleep,
          1
        )}h sleep supports consistent recovery and performance.`,
      });
    }

    if (avgWater > 0 && avgWater < 2.0) {
      insights.push({
        type: 'warning',
        title: 'Hydration Below 2L Average',
        desc: `Avg ${formatCleanValue(
          avgWater,
          1
        )}L/day — increasing intake may help training stamina.`,
      });
    } else if (avgWater >= 2.0) {
      insights.push({
        type: 'success',
        title: 'Hydration On Track',
        desc: `Avg ${formatCleanValue(avgWater, 1)}L/day supports steady daily hydration.`,
      });
    }

    if (insights.length === 0) {
      insights.push({
        type: 'info',
        title: 'Baseline in Progress',
        desc: 'Log workouts, sleep, body metrics, and water to see correlation summaries.',
      });
    }

    return {
      shortLabels,
      workoutData,
      durationData,
      bodyData,
      sleepData,
      waterData,
      workoutBadge,
      workoutAnalysisText,
      durationBadge,
      durationAnalysisText,
      bodyBadge,
      bodyAnalysisText,
      regionTabOptions,
      activeRegionFilter,
      measurementDatasets,
      measurementsBadge,
      measurementsAnalysisText,
      sleepBadge,
      sleepAnalysisText,
      waterBadge,
      waterAnalysisText,
      overlayAnalysisText,
      insights,
    };
  }, [timeframeDays, selectedMeasurementRegion, isNarrow, localMode, remoteLogs]);

  const createExportClone = useCallback((sourceEl) => {
    const clone = sourceEl.cloneNode(true);
    clone.classList.remove('d-none');
    clone.querySelectorAll('.no-export').forEach((el) => el.remove());

    const sourceCanvases = sourceEl.querySelectorAll('canvas');
    const cloneCanvases = clone.querySelectorAll('canvas');

    sourceCanvases.forEach((srcCanvas, idx) => {
      const dstCanvas = cloneCanvases[idx];
      if (!dstCanvas) return;
      try {
        const img = document.createElement('img');
        img.src = srcCanvas.toDataURL('image/png', 1.0);
        img.style.width = '100%';
        img.style.height = '100%';
        img.style.objectFit = 'contain';
        img.style.display = 'block';
        dstCanvas.parentNode.replaceChild(img, dstCanvas);
      } catch (err) {
        console.error('Canvas snapshot error:', err);
      }
    });

    const wrapper = document.createElement('div');
    wrapper.style.position = 'fixed';
    wrapper.style.left = '-99999px';
    wrapper.style.top = '0';
    wrapper.style.width = '780px';
    wrapper.style.backgroundColor = '#14181f';
    wrapper.style.color = '#f8fafc';
    wrapper.style.padding = '16px';
    wrapper.style.zIndex = '-1';
    wrapper.appendChild(clone);
    document.body.appendChild(wrapper);

    return { wrapper, target: clone };
  }, []);

  const handleExportReportPDF = async () => {
    const sourceEl = showAnalyticsContent
      ? analyticsContentRef.current
      : exportableReportRef.current;
    if (!sourceEl || isExporting) return;

    setIsExporting(true);
    recordProgressInteraction('export_report_pdf', { timeframe_days: timeframeDays });
    let wrapper = null;
    try {
      await ensureExportLibs();
      const built = createExportClone(sourceEl);
      wrapper = built.wrapper;
      const target = built.target;

      const scale = 2;
      const breakPoints = getBlockBreakPoints(target, scale);

      const canvas = await window.html2canvas(target, {
        scale,
        useCORS: true,
        allowTaint: true,
        backgroundColor: '#14181f',
        logging: false,
      });

      const { jsPDF } = window.jspdf;
      const pdf = new jsPDF('p', 'pt', 'a4');
      const marginPt = 18;
      const pageWidthPt = pdf.internal.pageSize.getWidth() - marginPt * 2;
      const pageHeightPt = pdf.internal.pageSize.getHeight() - marginPt * 2;

      const pxPerPt = canvas.width / pageWidthPt;
      const maxSliceHeightPx = Math.floor(pageHeightPt * pxPerPt);
      const minAdvancePx = Math.floor(maxSliceHeightPx * 0.35);

      let currentY = 0;
      let pageIndex = 0;

      while (currentY < canvas.height) {
        const remainingPx = canvas.height - currentY;
        let nextY =
          remainingPx <= maxSliceHeightPx
            ? canvas.height
            : chooseSafeBreakY(breakPoints, currentY, maxSliceHeightPx, minAdvancePx);

        if (nextY <= currentY) {
          nextY = Math.min(canvas.height, currentY + maxSliceHeightPx);
        }

        const sliceHeightPx = nextY - currentY;
        const sliceCanvas = document.createElement('canvas');
        sliceCanvas.width = canvas.width;
        sliceCanvas.height = sliceHeightPx;

        const sliceCtx = sliceCanvas.getContext('2d');
        sliceCtx.fillStyle = '#14181f';
        sliceCtx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
        sliceCtx.drawImage(
          canvas,
          0,
          currentY,
          canvas.width,
          sliceHeightPx,
          0,
          0,
          canvas.width,
          sliceHeightPx
        );

        if (pageIndex > 0) {
          pdf.addPage();
        }

        const sliceHeightPt = sliceHeightPx / pxPerPt;
        const sliceImgData = sliceCanvas.toDataURL('image/jpeg', 0.96);
        pdf.addImage(sliceImgData, 'JPEG', marginPt, marginPt, pageWidthPt, sliceHeightPt);

        currentY = nextY;
        pageIndex += 1;
      }

      const filename = `BIP_Progress_Report_${getLocalIsoDate()}.pdf`;
      pdf.save(filename);
    } catch (err) {
      console.error('PDF export failed:', err);
    } finally {
      if (wrapper && wrapper.parentNode) {
        wrapper.parentNode.removeChild(wrapper);
      }
      setIsExporting(false);
    }
  };

  const handleExportReportImage = async () => {
    const sourceEl = showAnalyticsContent
      ? analyticsContentRef.current
      : exportableReportRef.current;
    if (!sourceEl || isExporting) return;

    setIsExporting(true);
    recordProgressInteraction('export_report_image', { timeframe_days: timeframeDays });
    let wrapper = null;
    try {
      await ensureExportLibs();
      const built = createExportClone(sourceEl);
      wrapper = built.wrapper;
      const target = built.target;

      const canvas = await window.html2canvas(target, {
        scale: 2,
        useCORS: true,
        allowTaint: true,
        backgroundColor: '#14181f',
        logging: false,
      });

      const link = document.createElement('a');
      link.download = `BIP_Progress_Report_${getLocalIsoDate()}.png`;
      link.href = canvas.toDataURL('image/png', 1.0);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      console.error('Image export failed:', err);
    } finally {
      if (wrapper && wrapper.parentNode) {
        wrapper.parentNode.removeChild(wrapper);
      }
      setIsExporting(false);
    }
  };

  const workoutChartData = useMemo(
    () => ({
      labels: analyticsBundle.shortLabels,
      datasets: [
        {
          label: 'Volume',
          data: analyticsBundle.workoutData,
          backgroundColor: 'rgba(212, 175, 55, 0.72)',
          borderColor: 'var(--accent-color)',
          borderWidth: 1.5,
          borderRadius: 4,
          maxBarThickness: isNarrow ? 14 : 22,
        },
      ],
    }),
    [analyticsBundle, isNarrow]
  );

  const durationChartData = useMemo(
    () => ({
      labels: analyticsBundle.shortLabels,
      datasets: [
        {
          label: 'Duration',
          data: analyticsBundle.durationData,
          backgroundColor: 'rgba(212, 175, 55, 0.55)',
          borderColor: '#d4af37',
          borderWidth: 1.5,
          borderRadius: 4,
          maxBarThickness: isNarrow ? 14 : 22,
        },
      ],
    }),
    [analyticsBundle, isNarrow]
  );

  const bodyChartData = useMemo(
    () => ({
      labels: analyticsBundle.shortLabels,
      datasets: [
        {
          label: 'Weight',
          data: analyticsBundle.bodyData,
          borderColor: '#0d6efd',
          backgroundColor: 'rgba(13, 110, 253, 0.15)',
          fill: true,
          tension: 0.3,
          pointRadius: isNarrow ? 2 : 3,
          spanGaps: true,
        },
      ],
    }),
    [analyticsBundle, isNarrow]
  );

  const measurementsChartData = useMemo(
    () => ({
      labels: analyticsBundle.shortLabels,
      datasets: analyticsBundle.measurementDatasets,
    }),
    [analyticsBundle]
  );

  const sleepChartData = useMemo(
    () => ({
      labels: analyticsBundle.shortLabels,
      datasets: [
        {
          label: 'Sleep',
          data: analyticsBundle.sleepData,
          borderColor: '#0dcaf0',
          backgroundColor: 'rgba(13, 202, 240, 0.18)',
          fill: true,
          tension: 0.25,
          pointRadius: isNarrow ? 2 : 3,
          spanGaps: true,
        },
      ],
    }),
    [analyticsBundle, isNarrow]
  );

  const waterChartData = useMemo(
    () => ({
      labels: analyticsBundle.shortLabels,
      datasets: [
        {
          label: 'Water',
          data: analyticsBundle.waterData,
          backgroundColor: 'rgba(13, 202, 240, 0.65)',
          borderColor: '#0dcaf0',
          borderWidth: 1.5,
          borderRadius: 4,
          maxBarThickness: isNarrow ? 14 : 22,
        },
      ],
    }),
    [analyticsBundle, isNarrow]
  );

  const overlayChartData = useMemo(
    () => ({
      labels: analyticsBundle.shortLabels,
      datasets: [
        {
          label: 'Volume (kg)',
          data: analyticsBundle.workoutData,
          borderColor: '#d4af37',
          backgroundColor: 'rgba(212, 175, 55, 0.1)',
          yAxisID: 'yWorkout',
          tension: 0.25,
          pointRadius: isNarrow ? 1.5 : 2.5,
        },
        {
          label: 'Sleep (h)',
          data: analyticsBundle.sleepData,
          borderColor: '#0dcaf0',
          backgroundColor: 'rgba(13, 202, 240, 0.1)',
          yAxisID: 'ySleep',
          tension: 0.25,
          pointRadius: isNarrow ? 1.5 : 2.5,
          spanGaps: true,
        },
        {
          label: 'Water (L)',
          data: analyticsBundle.waterData,
          borderColor: '#20c997',
          backgroundColor: 'rgba(32, 201, 151, 0.1)',
          yAxisID: 'yWater',
          tension: 0.25,
          pointRadius: isNarrow ? 1.5 : 2.5,
        },
      ],
    }),
    [analyticsBundle, isNarrow]
  );

  const overlayOptions = useMemo(
    () =>
      buildChartOptions({
        showLegend: true,
        beginAtZero: true,
        isNarrow,
        customTooltipLabel(context) {
          const raw = context.parsed.y;
          if (raw === null || raw === undefined) return `${context.dataset.label}: --`;
          return `${context.dataset.label}: ${formatCleanValue(raw, 1)}`;
        },
        customYScales: {
          yWorkout: {
            type: 'linear',
            position: 'left',
            beginAtZero: true,
            grid: { color: 'rgba(148, 163, 184, 0.12)' },
            ticks: {
              color: '#d4af37',
              maxTicksLimit: 4,
              font: { size: isNarrow ? 9 : 10 },
              callback: (v) => `${formatCompactAxisNumber(v)}kg`,
            },
          },
          ySleep: {
            type: 'linear',
            position: 'right',
            beginAtZero: true,
            display: !isNarrow,
            grid: { drawOnChartArea: false },
            ticks: {
              color: '#0dcaf0',
              maxTicksLimit: 4,
              font: { size: 10 },
              callback: (v) => `${formatCompactAxisNumber(v)}h`,
            },
          },
          yWater: {
            type: 'linear',
            position: 'right',
            beginAtZero: true,
            display: false,
            grid: { drawOnChartArea: false },
          },
        },
      }),
    [isNarrow]
  );

  return (
    <div className="row justify-content-center mb-0 pb-0">
      <div
        ref={exportableReportRef}
        className="col-lg-8 col-md-10 px-3"
        style={{ width: '100%', maxWidth: '800px', margin: '0 auto' }}
        id="exportableProgressReport"
      >
        <div className="text-center mb-4">
          <div
            className="d-inline-flex align-items-center justify-content-center rounded-circle p-3 mb-2 shadow-sm"
            style={{
              width: '70px',
              height: '70px',
              backgroundColor: 'rgba(212, 175, 55, 0.15)',
              border: '1.5px solid var(--accent-color)',
            }}
          >
            <i
              className="bi bi-graph-up-arrow fs-2"
              style={{ color: 'var(--accent-color)' }}
            ></i>
          </div>
          <h3 className="fw-bold theme-text-title mb-1 text-light-adapt">
            Integrated Progress &amp; Analytics
          </h3>
          <p className="small theme-text-sub text-light-adapt">
            Holistic correlations between Workouts, Body Metrics, Sleep, Recovery, and Hydration.
          </p>
        </div>

        {configCardOpen && (
          <div
            id="progressConfigContainer"
            className="card rounded-4 shadow-lg border-secondary theme-card p-4 mb-3"
          >
            <div className="d-flex align-items-center justify-content-between p-3 rounded-3 theme-box-toggle border border-secondary mb-3">
              <div>
                <h6 className="fw-bold mb-1 theme-text-title text-light-adapt">
                  <i className="bi bi-sliders me-2" style={{ color: 'var(--accent-color)' }}></i>
                  Progress Settings Hub
                </h6>
                <span className="small theme-text-sub text-light-adapt">
                  Manage activation status for analytics tracking and correlation reports.
                </span>
              </div>
              <div className="form-check form-switch fs-4">
                <input
                  className="form-check-input custom-accent-switch"
                  type="checkbox"
                  role="switch"
                  id="progressHubOptIn"
                  checked={hubOptIn}
                  onChange={(e) => handleToggleHubCheckbox(e.target.checked)}
                />
              </div>
            </div>
            {hubOptIn && (
              <div id="progressHubContent" className="pt-2 text-center">
                <button
                  type="button"
                  className="btn px-5 py-2 fw-bold rounded-pill shadow"
                  style={{ backgroundColor: 'var(--accent-color)', color: '#111' }}
                  onClick={handleSaveConfiguration}
                >
                  Save Configuration
                </button>
              </div>
            )}
          </div>
        )}

        {showAnalyticsContent && (
          <div ref={analyticsContentRef} id="progressAnalyticsContent">
            <div className="card rounded-4 shadow-lg border-secondary theme-card p-3 mb-3">
              <div className="d-flex flex-wrap justify-content-between align-items-center gap-3">
                <div className="d-flex align-items-center gap-2">
                  <label
                    htmlFor="analyticsTimeframe"
                    className="small fw-bold theme-text-title text-light-adapt mb-0"
                  >
                    <i
                      className="bi bi-calendar3 me-1"
                      style={{ color: 'var(--accent-color)' }}
                    ></i>{' '}
                    Timeframe:
                  </label>
                  <AccentOptionPicker
                    id="analyticsTimeframe"
                    options={TIMEFRAME_OPTIONS}
                    value={timeframeDays}
                    onChange={(val) => {
                      const parsedDays = parseInt(val, 10);
                      setTimeframeDays(parsedDays);
                      persistProgressStateToNeon({
                        configured: isConfigured,
                        hubOptIn,
                        timeframeDays: parsedDays,
                      });
                      recordProgressInteraction('change_timeframe', { timeframe_days: parsedDays });
                    }}
                    minWidth="215px"
                  />
                </div>
                <div className="d-flex align-items-center gap-2 flex-wrap no-export">
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-warning fw-bold rounded-pill px-3 d-inline-flex align-items-center justify-content-center"
                    disabled={isExporting}
                    onClick={handleExportReportPDF}
                    title="Export PDF"
                    aria-label="Export PDF"
                  >
                    <i className="bi bi-file-earmark-pdf-fill"></i>
                    <span className="d-none d-sm-inline ms-1">Export PDF</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-info fw-bold rounded-pill px-3 d-inline-flex align-items-center justify-content-center"
                    disabled={isExporting}
                    onClick={handleExportReportImage}
                    title="Save Image"
                    aria-label="Save Image"
                  >
                    <i className="bi bi-image"></i>
                    <span className="d-none d-sm-inline ms-1">Save Image</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary px-3 rounded-pill d-inline-flex align-items-center justify-content-center"
                    style={{
                      borderColor: 'rgba(255,255,255,0.2)',
                      color: 'var(--accent-color)',
                    }}
                    onClick={handleOpenConfigurationHub}
                    title="Edit Configurations"
                    aria-label="Edit Configurations"
                  >
                    <i className="bi bi-gear-fill"></i>
                    <span className="d-none d-sm-inline ms-1">Edit Configuration</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="card rounded-4 shadow-lg border-secondary theme-card p-4 mb-3">
              <h5 className="fw-bold theme-text-title mb-3 text-light-adapt">
                <i className="bi bi-cpu-fill me-2" style={{ color: 'var(--accent-color)' }}></i>
                Performance &amp; Recovery Correlation Index
              </h5>
              <div id="insightsContainer" className="d-flex flex-column gap-2">
                {analyticsBundle.insights.map((item, idx) => {
                  const alertClass =
                    item.type === 'warning'
                      ? 'border-warning text-warning'
                      : item.type === 'success'
                      ? 'border-success text-success'
                      : 'border-info text-info';
                  const iconClass =
                    item.type === 'warning'
                      ? 'bi-exclamation-triangle-fill'
                      : item.type === 'success'
                      ? 'bi-check-circle-fill'
                      : 'bi-info-circle-fill';

                  return (
                    <div
                      key={idx}
                      className={`p-3 rounded-3 theme-box-toggle border ${alertClass} d-flex align-items-center gap-3`}
                    >
                      <i className={`bi ${iconClass} fs-5 flex-shrink-0`}></i>
                      <div style={{ minWidth: 0 }}>
                        <h6
                          className="fw-bold mb-0 theme-text-title text-light-adapt"
                          style={{ fontSize: '0.9rem' }}
                        >
                          {item.title}
                        </h6>
                        <p
                          className="small theme-text-sub text-light-adapt mb-0 mt-1"
                          style={{ fontSize: '0.78rem', lineHeight: 1.35 }}
                        >
                          {item.desc}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="row g-3 mb-3">
              <div className="col-md-6">
                <div className="card rounded-4 shadow-lg border-secondary theme-card p-3 h-100 d-flex flex-column">
                  <div className="d-flex justify-content-between align-items-center gap-2 mb-2">
                    <h6 className="fw-bold theme-text-title mb-0 text-light-adapt">
                      <i className="bi bi-lightning-charge-fill me-2 text-warning"></i>Workout
                      Volume
                    </h6>
                    <span
                      className="badge bg-warning text-dark font-monospace flex-shrink-0"
                      id="workoutTrendBadge"
                    >
                      {analyticsBundle.workoutBadge}
                    </span>
                  </div>
                  <div
                    className="chart-container position-relative mb-2"
                    style={{ height: '170px', minWidth: 0 }}
                  >
                    <Bar
                      data={workoutChartData}
                      options={buildChartOptions({
                        unitSuffix: 'kg',
                        showLegend: false,
                        beginAtZero: true,
                        isNarrow,
                      })}
                    />
                  </div>
                  <div className="p-2 rounded-3 theme-box-toggle border border-secondary mt-auto">
                    <p
                      className="small theme-text-title text-light-adapt mb-0"
                      id="workoutAnalysisText"
                      style={{ fontSize: '0.78rem', lineHeight: 1.4 }}
                    >
                      {analyticsBundle.workoutAnalysisText}
                    </p>
                  </div>
                </div>
              </div>

              <div className="col-md-6">
                <div className="card rounded-4 shadow-lg border-secondary theme-card p-3 h-100 d-flex flex-column">
                  <div className="d-flex justify-content-between align-items-center gap-2 mb-2">
                    <h6 className="fw-bold theme-text-title mb-0 text-light-adapt">
                      <i className="bi bi-stopwatch-fill me-2 text-warning"></i>Workout Duration
                    </h6>
                    <span
                      className="badge bg-warning text-dark font-monospace flex-shrink-0"
                      id="durationTrendBadge"
                    >
                      {analyticsBundle.durationBadge}
                    </span>
                  </div>
                  <div
                    className="chart-container position-relative mb-2"
                    style={{ height: '170px', minWidth: 0 }}
                  >
                    <Bar
                      data={durationChartData}
                      options={buildChartOptions({
                        unitSuffix: 'min',
                        showLegend: false,
                        beginAtZero: true,
                        isNarrow,
                      })}
                    />
                  </div>
                  <div className="p-2 rounded-3 theme-box-toggle border border-secondary mt-auto">
                    <p
                      className="small theme-text-title text-light-adapt mb-0"
                      id="durationAnalysisText"
                      style={{ fontSize: '0.78rem', lineHeight: 1.4 }}
                    >
                      {analyticsBundle.durationAnalysisText}
                    </p>
                  </div>
                </div>
              </div>

              <div className="col-md-6">
                <div className="card rounded-4 shadow-lg border-secondary theme-card p-3 h-100 d-flex flex-column">
                  <div className="d-flex justify-content-between align-items-center gap-2 mb-2">
                    <h6 className="fw-bold theme-text-title mb-0 text-light-adapt">
                      <i className="bi bi-person-badge-fill me-2 text-primary"></i>Body
                      Composition
                    </h6>
                    <span
                      className="badge bg-primary font-monospace flex-shrink-0"
                      id="bodyTrendBadge"
                    >
                      {analyticsBundle.bodyBadge}
                    </span>
                  </div>
                  <div
                    className="chart-container position-relative mb-2"
                    style={{ height: '170px', minWidth: 0 }}
                  >
                    <Line
                      data={bodyChartData}
                      options={buildChartOptions({
                        unitSuffix: 'kg',
                        showLegend: false,
                        beginAtZero: false,
                        isNarrow,
                      })}
                    />
                  </div>
                  <div className="p-2 rounded-3 theme-box-toggle border border-secondary mt-auto">
                    <p
                      className="small theme-text-title text-light-adapt mb-0"
                      id="bodyAnalysisText"
                      style={{ fontSize: '0.78rem', lineHeight: 1.4 }}
                    >
                      {analyticsBundle.bodyAnalysisText}
                    </p>
                  </div>
                </div>
              </div>

              <div className="col-md-6">
                <div className="card rounded-4 shadow-lg border-secondary theme-card p-3 h-100 d-flex flex-column">
                  <div className="d-flex justify-content-between align-items-center gap-2 mb-2">
                    <h6 className="fw-bold theme-text-title mb-0 text-light-adapt">
                      <i className="bi bi-rulers me-2 text-primary"></i>Body Measurements
                    </h6>
                    <span
                      className="badge bg-primary font-monospace flex-shrink-0"
                      id="measurementsTrendBadge"
                    >
                      {analyticsBundle.measurementsBadge}
                    </span>
                  </div>
                  <div
                    className="d-flex flex-wrap gap-1 mb-2 no-export"
                    id="measurementRegionTabs"
                  >
                    {analyticsBundle.regionTabOptions.map((reg) => {
                      const isActive = analyticsBundle.activeRegionFilter === reg;
                      return (
                        <button
                          key={reg}
                          type="button"
                          className={`btn btn-sm py-0 px-2 rounded-pill fw-bold ${
                            isActive ? 'btn-primary' : 'btn-outline-secondary'
                          }`}
                          style={{
                            fontSize: '0.7rem',
                            ...(isActive
                              ? {}
                              : {
                                  color: '#cbd5e1',
                                  borderColor: 'rgba(148, 163, 184, 0.3)',
                                }),
                          }}
                          onClick={() => {
                            setSelectedMeasurementRegion(reg);
                            recordProgressInteraction('select_measurement_region', { region: reg });
                          }}
                        >
                          {reg === 'All' ? 'All Regions' : reg}
                        </button>
                      );
                    })}
                  </div>
                  <div
                    className="chart-container position-relative mb-2"
                    style={{ height: '155px', minWidth: 0 }}
                  >
                    <Line
                      data={measurementsChartData}
                      options={buildChartOptions({
                        unitSuffix: 'cm',
                        showLegend: analyticsBundle.measurementDatasets.length > 1,
                        beginAtZero: false,
                        isNarrow,
                      })}
                    />
                  </div>
                  <div className="p-2 rounded-3 theme-box-toggle border border-secondary mt-auto">
                    <p
                      className="small theme-text-title text-light-adapt mb-0"
                      id="measurementsAnalysisText"
                      style={{ fontSize: '0.78rem', lineHeight: 1.4 }}
                    >
                      {analyticsBundle.measurementsAnalysisText}
                    </p>
                  </div>
                </div>
              </div>

              <div className="col-md-6">
                <div className="card rounded-4 shadow-lg border-secondary theme-card p-3 h-100 d-flex flex-column">
                  <div className="d-flex justify-content-between align-items-center gap-2 mb-2">
                    <h6 className="fw-bold theme-text-title mb-0 text-light-adapt">
                      <i className="bi bi-moon-stars-fill me-2 text-info"></i>Sleep &amp; Recovery
                    </h6>
                    <span
                      className="badge bg-info text-dark font-monospace flex-shrink-0"
                      id="sleepTrendBadge"
                    >
                      {analyticsBundle.sleepBadge}
                    </span>
                  </div>
                  <div
                    className="chart-container position-relative mb-2"
                    style={{ height: '170px', minWidth: 0 }}
                  >
                    <Line
                      data={sleepChartData}
                      options={buildChartOptions({
                        unitSuffix: 'h',
                        showLegend: false,
                        beginAtZero: true,
                        isNarrow,
                      })}
                    />
                  </div>
                  <div className="p-2 rounded-3 theme-box-toggle border border-secondary mt-auto">
                    <p
                      className="small theme-text-title text-light-adapt mb-0"
                      id="sleepAnalysisText"
                      style={{ fontSize: '0.78rem', lineHeight: 1.4 }}
                    >
                      {analyticsBundle.sleepAnalysisText}
                    </p>
                  </div>
                </div>
              </div>

              <div className="col-md-6">
                <div className="card rounded-4 shadow-lg border-secondary theme-card p-3 h-100 d-flex flex-column">
                  <div className="d-flex justify-content-between align-items-center gap-2 mb-2">
                    <h6 className="fw-bold theme-text-title mb-0 text-light-adapt">
                      <i className="bi bi-droplet-fill me-2" style={{ color: '#0dcaf0' }}></i>
                      Hydration
                    </h6>
                    <span
                      className="badge text-dark font-monospace flex-shrink-0"
                      id="waterTrendBadge"
                      style={{ backgroundColor: '#0dcaf0' }}
                    >
                      {analyticsBundle.waterBadge}
                    </span>
                  </div>
                  <div
                    className="chart-container position-relative mb-2"
                    style={{ height: '170px', minWidth: 0 }}
                  >
                    <Bar
                      data={waterChartData}
                      options={buildChartOptions({
                        unitSuffix: 'L',
                        showLegend: false,
                        beginAtZero: true,
                        isNarrow,
                      })}
                    />
                  </div>
                  <div className="p-2 rounded-3 theme-box-toggle border border-secondary mt-auto">
                    <p
                      className="small theme-text-title text-light-adapt mb-0"
                      id="waterAnalysisText"
                      style={{ fontSize: '0.78rem', lineHeight: 1.4 }}
                    >
                      {analyticsBundle.waterAnalysisText}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="card rounded-4 shadow-lg border-secondary theme-card p-4 mb-3">
              <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                <h5 className="fw-bold theme-text-title mb-0 text-light-adapt">
                  <i className="bi bi-layers-half me-2" style={{ color: 'var(--accent-color)' }}></i>
                  Holistic Correlation Overlay
                </h5>
              </div>
              <p className="small theme-text-sub text-light-adapt mb-3">
                Comparing workout volume, sleep, and water trends across the selected period.
              </p>
              <div
                className="chart-container position-relative mb-3"
                style={{ height: '220px', minWidth: 0 }}
              >
                <Line data={overlayChartData} options={overlayOptions} />
              </div>
              <div className="p-2 rounded-3 theme-box-toggle border border-secondary">
                <p
                  className="small theme-text-title text-light-adapt mb-0"
                  id="overlayAnalysisText"
                  style={{ fontSize: '0.78rem', lineHeight: 1.4 }}
                >
                  {analyticsBundle.overlayAnalysisText}
                </p>
              </div>
            </div>

            <div
              className="p-3 rounded-4 theme-box-toggle border border-secondary text-center small theme-text-sub mb-0"
              style={{ fontSize: '0.78rem', lineHeight: 1.4 }}
            >
              <i className="bi bi-shield-exclamation text-warning me-1"></i>
              <strong>Important Health Notice:</strong> Generated automatically from user-logged
              metrics for personal tracking only; does not replace professional medical advice or
              diagnosis.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}