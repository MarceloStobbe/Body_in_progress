import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from 'bootstrap';

const API_BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');

const TIME_OPTIONS_AM_PM = [
  '12:00 AM', '01:00 AM', '02:00 AM', '03:00 AM', '04:00 AM', '05:00 AM',
  '06:00 AM', '07:00 AM', '08:00 AM', '09:00 AM', '10:00 AM', '11:00 AM',
  '12:00 PM', '01:00 PM', '02:00 PM', '03:00 PM', '04:00 PM', '05:00 PM',
  '06:00 PM', '07:00 PM', '08:00 PM', '09:00 PM', '10:00 PM', '11:00 PM',
];

const WAKE_STATUS_OPTIONS = [
  { value: 'Energized & Disposed', label: 'Energized & Disposed (Excellent)', quality: 95 },
  { value: 'Rested & Good', label: 'Rested & Good (Good)', quality: 85 },
  { value: 'Slightly Fatigued', label: 'Slightly Fatigued (Fair)', quality: 65 },
  { value: 'Did Not Sleep Enough', label: 'Did Not Sleep Enough (Poor)', quality: 45 },
];

const SLEEP_HOUR_OPTIONS = Array.from({ length: 289 }, (_, i) => {
  const totalHours = i * (5 / 60);
  const hoursPart = Math.floor(totalHours);
  const minsPart = Math.round((totalHours - hoursPart) * 60);

  let label = '';
  if (hoursPart === 0) {
    label = `${minsPart} Minutes`;
  } else if (minsPart === 0) {
    label = `${hoursPart} ${hoursPart === 1 ? 'Hour' : 'Hours'}`;
  } else {
    label = `${hoursPart}h ${minsPart}m`;
  }

  return {
    value: totalHours,
    label,
  };
});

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

function formatHoursToDisplay(totalHours) {
  let hoursPart = Math.floor(totalHours);
  let minsPart = Math.round((totalHours - hoursPart) * 60);
  if (minsPart === 60) {
    hoursPart += 1;
    minsPart = 0;
  }
  if (hoursPart === 0) {
    return `${minsPart}m`;
  }
  if (minsPart === 0) {
    return `${hoursPart}h`;
  }
  return `${hoursPart}h ${minsPart < 10 ? '0' : ''}${minsPart}m`;
}

function getQualityScoreFromStatus(status) {
  const found = WAKE_STATUS_OPTIONS.find((opt) => opt.value === status);
  return found ? found.quality : 85;
}

function getLocalIsoDate(dateObj = new Date()) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function convertTo24Hour(timeStr) {
  if (!timeStr) return '';
  const parts = timeStr.split(' ');
  if (parts.length !== 2) return '';
  const [time, modifier] = parts;
  let [hours, minutes] = time.split(':');
  if (hours === '12') {
    hours = modifier === 'AM' ? '00' : '12';
  } else if (modifier === 'PM') {
    hours = String(parseInt(hours, 10) + 12);
  }
  return `${String(hours).padStart(2, '0')}:${minutes}`;
}

function readSleepHistory() {
  if (!isLocalTestMode()) return [];
  try {
    const parsed = JSON.parse(readPersistenceValue('sleep_metrics_history') || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function AccentOptionPicker({
  id,
  options,
  value,
  onChange,
  placeholder = '',
  isDate = false,
  compact = false,
}) {
  const [open, setOpen] = useState(false);
  const pickerRef = useRef(null);

  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (pickerRef.current && !pickerRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const selectedOption = options.find((opt) => opt.value === value);
  const displayLabel = selectedOption ? selectedOption.label : value || placeholder;

  const dateChoices = useMemo(() => {
    if (!isDate) return [];
    const base = value ? new Date(`${value}T12:00:00`) : new Date();
    const validBase = Number.isNaN(base.getTime()) ? new Date() : base;
    return Array.from({ length: 15 }, (_, idx) => {
      const d = new Date(validBase);
      d.setDate(validBase.getDate() + (idx - 7));
      const iso = getLocalIsoDate(d);
      return { value: iso, label: iso };
    });
  }, [isDate, value]);

  const listItems = isDate ? dateChoices : options;

  return (
    <div ref={pickerRef} className="position-relative flex-grow-1">
      <button
        id={id}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={`form-select border-secondary custom-select-dropdown text-start d-flex align-items-center justify-content-between w-100 ${
          compact ? 'form-select-sm' : ''
        }`}
        style={{
          borderColor: open ? 'var(--accent-color)' : undefined,
          boxShadow: open
            ? '0 0 0 0.2rem color-mix(in srgb, var(--accent-color) 30%, transparent)'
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
          {isDate && (
            <div className="p-2 border-bottom border-secondary">
              <input
                type="date"
                className="form-control form-control-sm custom-select-dropdown"
                value={value}
                onChange={(e) => {
                  onChange(e.target.value);
                  setOpen(false);
                }}
                style={{
                  borderColor: 'var(--accent-color)',
                }}
              />
            </div>
          )}

          {listItems.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={String(opt.value)}
                type="button"
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className="w-100 text-start border-0 d-flex align-items-center justify-content-between px-3 py-2"
                style={{
                  backgroundColor: isSelected ? 'var(--accent-color)' : 'transparent',
                  color: isSelected ? '#111111' : 'var(--text-color, #ffffff)',
                  fontWeight: isSelected ? 700 : 400,
                  fontSize: compact ? '0.85rem' : '0.92rem',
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
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function SleepPage() {
  const localMode = isLocalTestMode();
  const defaultHoursValue = SLEEP_HOUR_OPTIONS[96]?.value ?? 8;

  const [isConfigured, setIsConfigured] = useState(() =>
    localMode ? readPersistenceValue('sleep_configured') === 'true' : false
  );
  const [hubOptIn, setHubOptIn] = useState(() => {
    if (!localMode) return false;
    if (readPersistenceValue('sleep_configured') !== 'true') return false;
    return readPersistenceValue('sleep_hub_optin') !== 'false';
  });
  const [hubContentOpen, setHubContentOpen] = useState(false);

  const [targetGoal, setTargetGoal] = useState(() => {
    if (!localMode) return defaultHoursValue;
    const saved = readPersistenceValue('sleep_target_goal');
    return saved !== null && saved !== '' ? parseFloat(saved) : defaultHoursValue;
  });
  const [checkinTime, setCheckinTime] = useState(() =>
    localMode ? readPersistenceValue('sleep_checkin_time') || '' : ''
  );

  const [sleepLogHours, setSleepLogHours] = useState(defaultHoursValue);
  const [wakeStatusSelection, setWakeStatusSelection] = useState('Energized & Disposed');

  const [consumedToday, setConsumedToday] = useState(() =>
    localMode ? readPersistenceValue('sleep_consumed_today') : null
  );
  const [wakeStatusToday, setWakeStatusToday] = useState(() =>
    localMode ? readPersistenceValue('wake_status_today') || 'Rested & Good' : 'Rested & Good'
  );
  const [wakeQualityScore, setWakeQualityScore] = useState(() =>
    localMode ? parseInt(readPersistenceValue('wake_quality_score') || '85', 10) : 85
  );

  const [editingSleep, setEditingSleep] = useState(false);
  const [editSleepHours, setEditSleepHours] = useState(defaultHoursValue);
  const [editingStatus, setEditingStatus] = useState(false);
  const [editStatusSelection, setEditStatusSelection] = useState('Rested & Good');

  const [history, setHistory] = useState(() => readSleepHistory());
  const [logsListOpen, setLogsListOpen] = useState(false);
  const [addPastFormOpen, setAddPastFormOpen] = useState(false);
  const [pastDate, setPastDate] = useState(() => getLocalIsoDate());
  const [pastHours, setPastHours] = useState(defaultHoursValue);
  const [pastStatus, setPastStatus] = useState('Rested & Good');
  const [expandedLogDate, setExpandedLogDate] = useState(null);
  const [inlineHours, setInlineHours] = useState(defaultHoursValue);
  const [inlineStatus, setInlineStatus] = useState('Rested & Good');

  const [modalTitle, setModalTitle] = useState('Body in Progress');
  const [modalMessage, setModalMessage] = useState('');
  const [modalMode, setModalMode] = useState('alert');
  const [modalCheckHours, setModalCheckHours] = useState(defaultHoursValue);
  const [modalCheckStatus, setModalCheckStatus] = useState('Rested & Good');
  const [pendingDeleteDate, setPendingDeleteDate] = useState(null);

  const [sleepSvgWidth, setSleepSvgWidth] = useState(700);
  const [qualitySvgWidth, setQualitySvgWidth] = useState(700);

  const customModalRef = useRef(null);
  const sleepTrendSvgRef = useRef(null);
  const qualityTrendSvgRef = useRef(null);

  const checkinPickerOptions = useMemo(
    () => [
      { value: '', label: 'Select check-in time...' },
      ...TIME_OPTIONS_AM_PM.map((t) => ({ value: t, label: t })),
    ],
    []
  );

  const recordSleepInteraction = useCallback(
    (eventType, details = {}) => {
      const entry = {
        id: Date.now() + Math.random(),
        type: eventType,
        details,
        created_at: new Date().toISOString(),
      };
      if (localMode) {
        try {
          const prev = JSON.parse(readPersistenceValue('sleep_interactions') || '[]');
          const next = Array.isArray(prev) ? [entry, ...prev].slice(0, 500) : [entry];
          writePersistenceValue('sleep_interactions', JSON.stringify(next));
        } catch {
        }
        return;
      }

      fetch(buildApiUrl('/api/sleep/interactions'), {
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

  const syncSleepConfigToNeon = useCallback(
    (cfg) => {
      if (localMode) return;
      fetch(buildApiUrl('/api/sleep/config'), {
        method: 'PUT',
        credentials: 'include',
        headers: getAuthHeaders(true),
        body: JSON.stringify(cfg),
      }).catch(() => {});
    },
    [localMode]
  );

  const persistSleepEntryToNeon = useCallback(
    (dateStr, hoursVal, statusVal, qualityVal, method = 'POST') => {
      if (localMode) return;
      const endpoint =
        method === 'PUT'
          ? buildApiUrl(`/api/sleep/logs/${encodeURIComponent(dateStr)}`)
          : buildApiUrl('/api/sleep/logs');
      fetch(endpoint, {
        method,
        credentials: 'include',
        headers: getAuthHeaders(true),
        body: JSON.stringify({
          date: dateStr,
          hours: hoursVal,
          status: statusVal,
          quality: qualityVal,
        }),
      }).catch(() => {});
    },
    [localMode]
  );

  useEffect(() => {
    if (localMode) return;

    fetch(buildApiUrl('/api/sleep/config'), {
      method: 'GET',
      credentials: 'include',
      headers: getAuthHeaders(false),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data || typeof data !== 'object') return;
        const cfg = data.config || data;
        const configuredVal = Boolean(cfg.configured ?? cfg.sleep_configured);
        const optInVal = Boolean(cfg.hubOptIn ?? cfg.sleep_hub_optin ?? configuredVal);
        const goalVal = Number(cfg.targetGoal ?? cfg.sleep_target_goal);
        const timeVal = String(cfg.checkinTime ?? cfg.sleep_checkin_time ?? '');

        setIsConfigured(configuredVal);
        setHubOptIn(optInVal);
        if (!Number.isNaN(goalVal) && goalVal > 0) {
          setTargetGoal(goalVal);
        }
        setCheckinTime(timeVal);
      })
      .catch(() => {});

    fetch(buildApiUrl('/api/sleep/logs'), {
      method: 'GET',
      credentials: 'include',
      headers: getAuthHeaders(false),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        const list = Array.isArray(data)
          ? data
          : Array.isArray(data.logs)
          ? data.logs
          : Array.isArray(data.history)
          ? data.history
          : [];
        const sorted = [...list].sort((a, b) => new Date(a.date) - new Date(b.date));
        setHistory(sorted);

        const todayIso = getLocalIsoDate();
        const todayEntry = sorted.find((item) => item.date === todayIso);
        if (todayEntry) {
          setConsumedToday(String(todayEntry.hours));
          setWakeStatusToday(todayEntry.status || 'Rested & Good');
          setWakeQualityScore(
            todayEntry.quality ?? getQualityScoreFromStatus(todayEntry.status || 'Rested & Good')
          );
        }
      })
      .catch(() => {});
  }, [localMode]);

  const openAlertModal = useCallback((title, message) => {
    setModalMode('alert');
    setModalTitle(title);
    setModalMessage(message);
    if (customModalRef.current) {
      Modal.getOrCreateInstance(customModalRef.current).show();
    }
  }, []);

  const openCheckinModal = useCallback(() => {
    setModalMode('checkin');
    setModalTitle('Sleep & Recovery Check-in');
    setModalMessage('');
    setModalCheckHours(defaultHoursValue);
    setModalCheckStatus('Rested & Good');
    if (customModalRef.current) {
      Modal.getOrCreateInstance(customModalRef.current).show();
    }
  }, [defaultHoursValue]);

  const openDeleteConfirmModal = useCallback((dateStr) => {
    setPendingDeleteDate(dateStr);
    setModalMode('delete');
    setModalTitle('Confirm Deletion');
    setModalMessage('');
    if (customModalRef.current) {
      Modal.getOrCreateInstance(customModalRef.current).show();
    }
  }, []);

  const closeCustomModal = () => {
    if (customModalRef.current) {
      const inst = Modal.getInstance(customModalRef.current);
      if (inst) inst.hide();
    }
  };

  const upsertSleepHistoryEntry = useCallback(
    (dateStr, hoursVal, statusVal, qualityVal) => {
      setHistory((prev) => {
        const next = [...prev];
        const idx = next.findIndex((item) => item.date === dateStr);
        const entry = {
          date: dateStr,
          hours: hoursVal,
          status: statusVal,
          quality: qualityVal,
        };
        if (idx >= 0) {
          next[idx] = entry;
        } else {
          next.push(entry);
        }
        next.sort((a, b) => new Date(a.date) - new Date(b.date));
        if (localMode) {
          writePersistenceValue('sleep_metrics_history', JSON.stringify(next));
        }
        return next;
      });
    },
    [localMode]
  );

  const checkSleepReminders = useCallback(() => {
    const isCfg = localMode ? readPersistenceValue('sleep_configured') === 'true' : isConfigured;
    if (!isCfg) return;

    const savedCheckin = localMode
      ? readPersistenceValue('sleep_checkin_time')
      : checkinTime;
    const triggeredToday = localMode
      ? readPersistenceValue('sleep_checkin_triggered_today')
      : readPersistenceValue('sleep_checkin_triggered_today');

    if (savedCheckin && savedCheckin !== '' && triggeredToday !== 'true') {
      const now = new Date();
      const currentMinutesTotal = now.getHours() * 60 + now.getMinutes();

      const checkin24 = convertTo24Hour(savedCheckin);
      const [targetH, targetM] = checkin24.split(':').map(Number);
      if (!Number.isNaN(targetH) && !Number.isNaN(targetM)) {
        const targetMinutesTotal = targetH * 60 + targetM;
        if (currentMinutesTotal >= targetMinutesTotal) {
          writePersistenceValue('sleep_checkin_triggered_today', 'true');
          openCheckinModal();
        }
      }
    }
  }, [localMode, isConfigured, checkinTime, openCheckinModal]);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.Notification && Notification.permission !== 'granted') {
      Notification.requestPermission().catch(() => {});
    }

    const todayStr = new Date().toDateString();
    const lastLogDate = readPersistenceValue('sleep_last_log_date');
    if (lastLogDate && lastLogDate !== todayStr) {
      if (localMode) {
        removePersistenceValue('sleep_consumed_today');
        removePersistenceValue('wake_status_today');
        removePersistenceValue('wake_quality_score');
      }
      removePersistenceValue('sleep_checkin_triggered_today');
      setConsumedToday(null);
      recordSleepInteraction('new_day_reset', { date: todayStr });
    }
    writePersistenceValue('sleep_last_log_date', todayStr);

    if (localMode && readPersistenceValue('sleep_configured') !== 'true') {
      writePersistenceValue('sleep_hub_optin', 'false');
    }

    checkSleepReminders();
    const interval = setInterval(checkSleepReminders, 60000);

    const measureSvgs = () => {
      if (sleepTrendSvgRef.current && sleepTrendSvgRef.current.clientWidth > 0) {
        setSleepSvgWidth(sleepTrendSvgRef.current.clientWidth);
      }
      if (qualityTrendSvgRef.current && qualityTrendSvgRef.current.clientWidth > 0) {
        setQualitySvgWidth(qualityTrendSvgRef.current.clientWidth);
      }
    };

    const handleClick = (e) => {
      const targetEl = e.target.closest('button, a, [role="button"]');
      if (!targetEl) return;
      const label =
        targetEl.getAttribute('aria-label') ||
        targetEl.getAttribute('title') ||
        targetEl.id ||
        (targetEl.textContent || '').trim().slice(0, 60);
      recordSleepInteraction('click', {
        element_id: targetEl.id || '',
        label,
      });
    };

    measureSvgs();
    window.addEventListener('resize', measureSvgs);
    document.addEventListener('click', handleClick);

    return () => {
      clearInterval(interval);
      window.removeEventListener('resize', measureSvgs);
      document.removeEventListener('click', handleClick);
    };
  }, [checkSleepReminders, localMode, recordSleepInteraction]);

  useEffect(() => {
    if (sleepTrendSvgRef.current && sleepTrendSvgRef.current.clientWidth > 0) {
      setSleepSvgWidth(sleepTrendSvgRef.current.clientWidth);
    }
    if (qualityTrendSvgRef.current && qualityTrendSvgRef.current.clientWidth > 0) {
      setQualitySvgWidth(qualityTrendSvgRef.current.clientWidth);
    }
  }, [isConfigured, hubOptIn, hubContentOpen]);

  const handleToggleHubCheckbox = (checked) => {
    setHubOptIn(checked);
    writePersistenceValue('sleep_hub_optin', String(checked));
    setHubContentOpen(checked);
    syncSleepConfigToNeon({
      configured: isConfigured,
      hubOptIn: checked,
      targetGoal,
      checkinTime,
    });
    recordSleepInteraction('toggle_sleep_hub', { enabled: checked });
  };

  const handleOpenConfigurationHub = () => {
    setHubOptIn(true);
    writePersistenceValue('sleep_hub_optin', 'true');
    setHubContentOpen(true);
    recordSleepInteraction('open_sleep_configuration');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveConfiguration = () => {
    if (targetGoal === '' || targetGoal === null || Number.isNaN(Number(targetGoal))) {
      openAlertModal('Error', 'Please select a target sleep hours goal.');
      return;
    }

    const numericGoal = parseFloat(targetGoal);
    writePersistenceValue('sleep_target_goal', String(numericGoal));
    writePersistenceValue('sleep_checkin_time', checkinTime || '');
    writePersistenceValue('sleep_configured', 'true');
    writePersistenceValue('sleep_hub_optin', 'true');

    setTargetGoal(numericGoal);
    setIsConfigured(true);
    setHubOptIn(true);
    setHubContentOpen(false);

    syncSleepConfigToNeon({
      configured: true,
      hubOptIn: true,
      targetGoal: numericGoal,
      checkinTime: checkinTime || '',
    });
    recordSleepInteraction('save_sleep_configuration', {
      target_goal: numericGoal,
      checkin_time: checkinTime || '',
    });
  };

  const handleLogSleepIntake = () => {
    const hoursVal = parseFloat(sleepLogHours);
    if (Number.isNaN(hoursVal) || hoursVal < 0) {
      openAlertModal('Error', 'Please select valid sleep hours.');
      return;
    }

    const qualityScore = getQualityScoreFromStatus(wakeStatusSelection);
    const todayIso = getLocalIsoDate();

    upsertSleepHistoryEntry(todayIso, hoursVal, wakeStatusSelection, qualityScore);
    writePersistenceValue('sleep_consumed_today', String(hoursVal));
    writePersistenceValue('wake_status_today', wakeStatusSelection);
    writePersistenceValue('wake_quality_score', String(qualityScore));
    writePersistenceValue('sleep_last_log_date', new Date().toDateString());

    setConsumedToday(String(hoursVal));
    setWakeStatusToday(wakeStatusSelection);
    setWakeQualityScore(qualityScore);

    persistSleepEntryToNeon(todayIso, hoursVal, wakeStatusSelection, qualityScore, 'POST');
    recordSleepInteraction('log_sleep_intake', {
      date: todayIso,
      hours: hoursVal,
      status: wakeStatusSelection,
      quality: qualityScore,
    });
  };

  const handleEnableEditSleep = () => {
    const currentSlept =
      consumedToday !== null && consumedToday !== '' ? parseFloat(consumedToday) : 8.0;
    const match = SLEEP_HOUR_OPTIONS.find(
      (opt) => Math.abs(opt.value - currentSlept) < 0.01
    );
    setEditSleepHours(match ? match.value : currentSlept);
    setEditingSleep(true);
  };

  const handleSaveEditedSleep = () => {
    const newSlept = parseFloat(editSleepHours);
    if (Number.isNaN(newSlept) || newSlept < 0) {
      openAlertModal('Error', 'Please select valid sleep hours.');
      return;
    }

    const todayIso = getLocalIsoDate();
    writePersistenceValue('sleep_consumed_today', String(newSlept));
    setConsumedToday(String(newSlept));
    setEditingSleep(false);

    const existing = history.find((item) => item.date === todayIso);
    const statusToUse = existing ? existing.status : wakeStatusToday;
    const qualityToUse = existing ? existing.quality : wakeQualityScore;
    upsertSleepHistoryEntry(todayIso, newSlept, statusToUse, qualityToUse);

    persistSleepEntryToNeon(todayIso, newSlept, statusToUse, qualityToUse, 'PUT');
    recordSleepInteraction('edit_today_sleep', { date: todayIso, hours: newSlept });
  };

  const handleEnableEditStatus = () => {
    setEditStatusSelection(wakeStatusToday || 'Rested & Good');
    setEditingStatus(true);
  };

  const handleSaveEditedStatus = () => {
    const qualityScore = getQualityScoreFromStatus(editStatusSelection);
    const todayIso = getLocalIsoDate();

    writePersistenceValue('wake_status_today', editStatusSelection);
    writePersistenceValue('wake_quality_score', String(qualityScore));
    setWakeStatusToday(editStatusSelection);
    setWakeQualityScore(qualityScore);
    setEditingStatus(false);

    const existing = history.find((item) => item.date === todayIso);
    const hoursToUse = existing
      ? existing.hours
      : consumedToday !== null && consumedToday !== ''
      ? parseFloat(consumedToday)
      : 8.0;

    upsertSleepHistoryEntry(todayIso, hoursToUse, editStatusSelection, qualityScore);
    persistSleepEntryToNeon(todayIso, hoursToUse, editStatusSelection, qualityScore, 'PUT');
    recordSleepInteraction('edit_today_wake_status', {
      date: todayIso,
      status: editStatusSelection,
      quality: qualityScore,
    });
  };

  const handleSubmitModalCheckin = () => {
    const hoursVal = parseFloat(modalCheckHours);
    if (Number.isNaN(hoursVal) || hoursVal < 0) {
      openAlertModal('Error', 'Please select valid sleep hours.');
      return;
    }

    const qualityScore = getQualityScoreFromStatus(modalCheckStatus);
    const todayIso = getLocalIsoDate();

    upsertSleepHistoryEntry(todayIso, hoursVal, modalCheckStatus, qualityScore);
    writePersistenceValue('sleep_consumed_today', String(hoursVal));
    writePersistenceValue('wake_status_today', modalCheckStatus);
    writePersistenceValue('wake_quality_score', String(qualityScore));
    writePersistenceValue('sleep_last_log_date', new Date().toDateString());

    setConsumedToday(String(hoursVal));
    setWakeStatusToday(modalCheckStatus);
    setWakeQualityScore(qualityScore);
    closeCustomModal();

    persistSleepEntryToNeon(todayIso, hoursVal, modalCheckStatus, qualityScore, 'POST');
    recordSleepInteraction('submit_modal_checkin', {
      date: todayIso,
      hours: hoursVal,
      status: modalCheckStatus,
    });
  };

  const handleSaveNewPastSleepLog = () => {
    const hoursVal = parseFloat(pastHours);
    if (!pastDate) {
      openAlertModal('Error', 'Please select a valid date.');
      return;
    }
    if (Number.isNaN(hoursVal) || hoursVal < 0) {
      openAlertModal('Error', 'Please select valid sleep hours.');
      return;
    }

    if (history.some((item) => item.date === pastDate)) {
      openAlertModal(
        'Notice',
        'A sleep log for this date already exists. Please use View & Edit Past Logs to modify it.'
      );
      return;
    }

    const qualityScore = getQualityScoreFromStatus(pastStatus);
    upsertSleepHistoryEntry(pastDate, hoursVal, pastStatus, qualityScore);

    const todayIso = getLocalIsoDate();
    if (pastDate === todayIso) {
      writePersistenceValue('sleep_consumed_today', String(hoursVal));
      writePersistenceValue('wake_status_today', pastStatus);
      writePersistenceValue('wake_quality_score', String(qualityScore));
      setConsumedToday(String(hoursVal));
      setWakeStatusToday(pastStatus);
      setWakeQualityScore(qualityScore);
    }

    persistSleepEntryToNeon(pastDate, hoursVal, pastStatus, qualityScore, 'POST');
    recordSleepInteraction('add_past_sleep_log', {
      date: pastDate,
      hours: hoursVal,
      status: pastStatus,
    });

    setAddPastFormOpen(false);
  };

  const handleToggleInlineEdit = (entry) => {
    if (expandedLogDate === entry.date) {
      setExpandedLogDate(null);
      return;
    }
    const match = SLEEP_HOUR_OPTIONS.find(
      (opt) => Math.abs(opt.value - (entry.hours || 0)) < 0.01
    );
    setInlineHours(match ? match.value : entry.hours || 0);
    setInlineStatus(entry.status || 'Rested & Good');
    setExpandedLogDate(entry.date);
  };

  const handleSaveInlineLog = (dateStr) => {
    const newHours = parseFloat(inlineHours) || 0;
    const qualityScore = getQualityScoreFromStatus(inlineStatus);

    upsertSleepHistoryEntry(dateStr, newHours, inlineStatus, qualityScore);

    const todayIso = getLocalIsoDate();
    if (dateStr === todayIso) {
      writePersistenceValue('sleep_consumed_today', String(newHours));
      writePersistenceValue('wake_status_today', inlineStatus);
      writePersistenceValue('wake_quality_score', String(qualityScore));
      setConsumedToday(String(newHours));
      setWakeStatusToday(inlineStatus);
      setWakeQualityScore(qualityScore);
    }

    persistSleepEntryToNeon(dateStr, newHours, inlineStatus, qualityScore, 'PUT');
    recordSleepInteraction('edit_history_sleep_log', {
      date: dateStr,
      hours: newHours,
      status: inlineStatus,
    });

    setExpandedLogDate(null);
  };

  const handleConfirmDeleteLog = () => {
    if (!pendingDeleteDate) return;
    const targetDate = pendingDeleteDate;

    setHistory((prev) => {
      const next = prev.filter((item) => item.date !== targetDate);
      if (localMode) {
        writePersistenceValue('sleep_metrics_history', JSON.stringify(next));
      }
      return next;
    });

    const todayIso = getLocalIsoDate();
    if (targetDate === todayIso) {
      removePersistenceValue('sleep_consumed_today');
      removePersistenceValue('wake_status_today');
      removePersistenceValue('wake_quality_score');
      setConsumedToday(null);
    }

    if (!localMode) {
      fetch(buildApiUrl(`/api/sleep/logs/${encodeURIComponent(targetDate)}`), {
        method: 'DELETE',
        credentials: 'include',
        headers: getAuthHeaders(false),
      }).catch(() => {});
    }

    recordSleepInteraction('delete_sleep_log', { date: targetDate });

    if (expandedLogDate === targetDate) {
      setExpandedLogDate(null);
    }
    setPendingDeleteDate(null);
    closeCustomModal();
  };

  const showActiveDashboard = isConfigured && hubOptIn && !hubContentOpen;
  const hasTodayConsumed = consumedToday !== null && consumedToday !== '';
  const consumedNumeric = hasTodayConsumed ? parseFloat(consumedToday) : 0;
  const targetNumeric = parseFloat(targetGoal) || 8.0;
  const percentage = Math.min(100, Math.round((consumedNumeric / targetNumeric) * 100));

  const durationMotivation = useMemo(() => {
    if (consumedNumeric >= targetNumeric) {
      return {
        icon: 'bi-award-fill',
        text: 'Outstanding! You have fully achieved or exceeded your target sleep duration.',
      };
    }
    if (consumedNumeric >= 7.0) {
      return {
        icon: 'bi-moon-stars-fill',
        text: 'Good sleep duration! You are maintaining solid rest habits for recovery.',
      };
    }
    if (consumedNumeric >= 5.0) {
      return {
        icon: 'bi-exclamation-triangle-fill',
        text: 'Moderate sleep duration. Try to catch up on rest to avoid sleep debt accumulation.',
      };
    }
    return {
      icon: 'bi-shield-exclamation',
      text: 'Low sleep duration detected! Prioritize an early bedtime tonight for optimal recovery.',
    };
  }, [consumedNumeric, targetNumeric]);

  const qualityMotivation = useMemo(() => {
    const activeQuality = hasTodayConsumed ? wakeQualityScore : 0;
    if (activeQuality >= 90) {
      return {
        icon: 'bi-award-fill',
        text: 'Peak physical readiness! Excellent sleep quality and high recovery score.',
      };
    }
    if (activeQuality >= 80) {
      return {
        icon: 'bi-activity',
        text: 'Great recovery performance! You woke up refreshed and ready for the day.',
      };
    }
    if (activeQuality >= 60) {
      return {
        icon: 'bi-dash-circle-fill',
        text: 'Fair recovery level. Minor fatigue noted—focus on wind-down routines tonight.',
      };
    }
    return {
      icon: 'bi-exclamation-circle-fill',
      text: 'Low recovery score. Consider taking it easier today to support physical replenishment.',
    };
  }, [hasTodayConsumed, wakeQualityScore]);

  const sleepTrendData = useMemo(() => {
    const today = new Date();
    const svgWidth = 700;
    const actualWidth = sleepSvgWidth > 0 ? sleepSvgWidth : svgWidth;
    const scaleX = svgWidth / actualWidth;
    const isNarrow = actualWidth < 460;

    const points = [];
    const dayPoints = [];
    let totalSleep = 0;
    let countSleep = 0;

    for (let i = 0; i < 7; i += 1) {
      const d = new Date(today);
      d.setDate(today.getDate() - (6 - i));
      const dateStr = getLocalIsoDate(d);
      const dayLabel = i === 6 ? 'Today' : String(d.getDate());
      const xCoord = 50 + i * 100;
      const labelColor = i === 6 ? 'var(--accent-color)' : '#a0aec0';
      const showLabel = !isNarrow || i === 6 || i % 2 === 0;

      const entry = history.find((item) => item.date === dateStr);
      let marker = null;

      if (entry && entry.hours !== undefined && entry.hours !== null) {
        const hrs = parseFloat(entry.hours);
        totalSleep += hrs;
        countSleep += 1;

        const capHrs = Math.min(hrs, 12.0);
        const yCoord = Math.round(200 - (capHrs / 12.0) * 200);
        points.push(`${xCoord},${yCoord}`);

        let textYCoord = yCoord - 12;
        if (yCoord < 20) {
          textYCoord = yCoord + 18;
        }

        marker = {
          cx: xCoord,
          cy: yCoord,
          r: isNarrow ? 4.5 : 5,
          textX: xCoord,
          textY: textYCoord,
          textColor: i === 6 ? 'var(--accent-color)' : 'currentColor',
          fontSize: isNarrow ? '9.5' : '11',
          label: formatHoursToDisplay(hrs),
        };
      }

      dayPoints.push({
        index: i,
        dayLabel,
        xCoord,
        labelColor,
        showLabel,
        marker,
      });
    }

    const avgText = countSleep > 0 ? formatHoursToDisplay(totalSleep / countSleep) : '0h 00m';

    return {
      polylineStr: points.join(' '),
      dayPoints,
      avgText,
      scaleX,
      isNarrow,
    };
  }, [history, sleepSvgWidth]);

  const qualityTrendData = useMemo(() => {
    const today = new Date();
    const svgWidth = 700;
    const actualWidth = qualitySvgWidth > 0 ? qualitySvgWidth : svgWidth;
    const scaleX = svgWidth / actualWidth;
    const isNarrow = actualWidth < 460;

    const points = [];
    const dayPoints = [];
    let totalQual = 0;
    let countQual = 0;

    for (let i = 0; i < 7; i += 1) {
      const d = new Date(today);
      d.setDate(today.getDate() - (6 - i));
      const dateStr = getLocalIsoDate(d);
      const dayLabel = i === 6 ? 'Today' : String(d.getDate());
      const xCoord = 50 + i * 100;
      const labelColor = i === 6 ? 'var(--accent-color)' : '#a0aec0';
      const showLabel = !isNarrow || i === 6 || i % 2 === 0;

      const entry = history.find((item) => item.date === dateStr);
      let marker = null;

      if (entry && entry.quality !== undefined && entry.quality !== null) {
        const q = parseInt(entry.quality, 10);
        totalQual += q;
        countQual += 1;

        const yCoord = Math.round(200 - (q / 100.0) * 200);
        points.push(`${xCoord},${yCoord}`);

        let textYCoord = yCoord - 12;
        if (yCoord < 20) {
          textYCoord = yCoord + 18;
        }

        marker = {
          cx: xCoord,
          cy: yCoord,
          r: isNarrow ? 4.5 : 5,
          textX: xCoord,
          textY: textYCoord,
          textColor: i === 6 ? 'var(--accent-color)' : 'currentColor',
          fontSize: isNarrow ? '9.5' : '11',
          label: `${q}%`,
        };
      }

      dayPoints.push({
        index: i,
        dayLabel,
        xCoord,
        labelColor,
        showLabel,
        marker,
      });
    }

    const avgText = countQual > 0 ? `${Math.round(totalQual / countQual)}%` : '0%';

    return {
      polylineStr: points.join(' '),
      dayPoints,
      avgText,
      scaleX,
      isNarrow,
    };
  }, [history, qualitySvgWidth]);

  const sortedHistoryDesc = useMemo(
    () => [...history].sort((a, b) => new Date(b.date) - new Date(a.date)),
    [history]
  );

  return (
    <div className="row justify-content-center mb-0 pb-0">
      <div
        className="col-lg-08 col-md-10 px-3"
        style={{ width: '100%', maxWidth: '800px', margin: '0 auto' }}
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
            <i className="bi bi-moon-stars-fill fs-2" style={{ color: 'var(--accent-color)' }}></i>
          </div>
          <h3 className="fw-bold theme-text-title mb-1">Sleep &amp; Recovery Monitor</h3>
          <p className="small theme-text-sub">
            Configure your target sleep hours, check-in schedules, and track your weekly recovery
            performance.
          </p>
        </div>

        {(!isConfigured || !hubOptIn || hubContentOpen) && (
          <div
            id="sleepConfigContainer"
            className="card rounded-4 shadow-lg border-secondary theme-card p-4 mb-3"
          >
            <div className="d-flex align-items-center justify-content-between p-3 rounded-3 theme-box-toggle border border-secondary mb-3">
              <div>
                <h6 className="fw-bold mb-1 theme-text-title">
                  <i className="bi bi-sliders me-2" style={{ color: 'var(--accent-color)' }}></i>
                  Sleep Configuration Hub
                </h6>
                <span className="small theme-text-sub">
                  Set your target daily sleep hours, reminder schedule, and closing check-in time.
                </span>
              </div>
              <div className="form-check form-switch fs-4">
                <input
                  className="form-check-input custom-accent-switch"
                  type="checkbox"
                  role="switch"
                  id="sleepHubOptIn"
                  checked={hubOptIn}
                  onChange={(e) => handleToggleHubCheckbox(e.target.checked)}
                />
              </div>
            </div>

            {hubOptIn && (
              <div id="sleepHubContent" className="pt-2">
                <div className="mb-4" style={{ maxWidth: '300px' }}>
                  <label className="small fw-bold theme-text-title mb-1">
                    Target Daily Sleep Hours
                  </label>
                  <span className="small theme-text-sub d-block mb-1">
                    Select your desired hours of sleep for the day.
                  </span>
                  <AccentOptionPicker
                    id="dailySleepTargetSelect"
                    options={SLEEP_HOUR_OPTIONS}
                    value={targetGoal}
                    onChange={(val) => setTargetGoal(parseFloat(val))}
                  />
                </div>

                <div className="mb-4" style={{ maxWidth: '300px' }}>
                  <label className="small fw-bold theme-text-title mb-1">
                    Check-in Closing Time
                  </label>
                  <span className="small theme-text-sub d-block mb-1">
                    Set the time to log sleep hours and how you woke up (Optional).
                  </span>
                  <AccentOptionPicker
                    id="dailyCheckSelect"
                    options={checkinPickerOptions}
                    value={checkinTime}
                    onChange={setCheckinTime}
                    placeholder="Select check-in time..."
                  />
                </div>

                <div className="text-center mt-4">
                  <button
                    type="button"
                    className="btn px-5 py-2 fw-bold rounded-pill shadow"
                    style={{ backgroundColor: 'var(--accent-color)', color: '#111' }}
                    onClick={handleSaveConfiguration}
                  >
                    Save Configuration
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {showActiveDashboard && !hasTodayConsumed && (
          <div
            id="sleepIntakeContainer"
            className="card rounded-4 shadow-lg border-secondary theme-card p-4 mb-3"
          >
            <div className="d-flex align-items-center justify-content-between gap-2 mb-3">
              <h5 className="fw-bold theme-text-title mb-0">
                <i className="bi bi-plus-circle me-2" style={{ color: 'var(--accent-color)' }}></i>
                Log Sleep &amp; Morning Status
              </h5>
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary px-2 px-sm-3 rounded-pill d-inline-flex align-items-center justify-content-center flex-shrink-0"
                style={{
                  borderColor: 'rgba(255,255,255,0.2)',
                  color: 'var(--accent-color)',
                }}
                onClick={handleOpenConfigurationHub}
                title="Edit Configuration"
                aria-label="Edit Configuration"
              >
                <i className="bi bi-gear-fill"></i>
                <span className="d-none d-sm-inline ms-1">Edit Configuration</span>
              </button>
            </div>
            <div className="row g-3 align-items-center justify-content-center">
              <div className="col-md-6">
                <label className="small fw-bold theme-text-title mb-1">Hours Slept</label>
                <AccentOptionPicker
                  id="sleepLogInput"
                  options={SLEEP_HOUR_OPTIONS}
                  value={sleepLogHours}
                  onChange={(val) => setSleepLogHours(parseFloat(val))}
                />
              </div>
              <div className="col-md-6">
                <label className="small fw-bold theme-text-title mb-1">How did you wake up?</label>
                <AccentOptionPicker
                  id="wakeStatusSelect"
                  options={WAKE_STATUS_OPTIONS}
                  value={wakeStatusSelection}
                  onChange={setWakeStatusSelection}
                />
              </div>
              <div className="col-12 text-center mt-3">
                <button
                  className="btn fw-bold px-5 py-2 rounded-pill shadow"
                  type="button"
                  style={{ backgroundColor: 'var(--accent-color)', color: '#111' }}
                  onClick={handleLogSleepIntake}
                >
                  Save Sleep Record
                </button>
              </div>
            </div>
          </div>
        )}

        {showActiveDashboard && (
          <>
            <div
              id="sleepDashboardView"
              className="card rounded-4 shadow-lg border-secondary theme-card p-4 mb-3"
            >
              <div className="d-flex align-items-center justify-content-between gap-2 mb-3">
                <h5 className="fw-bold theme-text-title mb-0">
                  <i
                    className="bi bi-graph-up-arrow me-2"
                    style={{ color: 'var(--accent-color)' }}
                  ></i>
                  Today&apos;s Sleep Progress
                </h5>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary px-2 px-sm-3 rounded-pill d-inline-flex align-items-center justify-content-center flex-shrink-0"
                  style={{
                    borderColor: 'rgba(255,255,255,0.2)',
                    color: 'var(--accent-color)',
                  }}
                  onClick={handleOpenConfigurationHub}
                  title="Edit Configuration"
                  aria-label="Edit Configuration"
                >
                  <i className="bi bi-gear-fill"></i>
                  <span className="d-none d-sm-inline ms-1">Edit Configuration</span>
                </button>
              </div>

              <div className="mb-4 p-3 rounded-3 theme-box-toggle border border-secondary">
                <div className="d-flex flex-wrap justify-content-between align-items-center mb-2 gap-2">
                  <span className="small theme-text-sub fw-bold">
                    Slept:{' '}
                    <span id="sleepConsumedDisplay" className="theme-text-title">
                      {formatHoursToDisplay(consumedNumeric)}
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm btn-link text-decoration-underline p-0 ms-2"
                      style={{ color: 'var(--accent-color)', fontSize: '0.85rem' }}
                      onClick={handleEnableEditSleep}
                    >
                      Edit
                    </button>
                  </span>
                  <span className="small theme-text-sub fw-bold">
                    Status:{' '}
                    <span id="wakeStatusDisplay" style={{ color: 'var(--accent-color)' }}>
                      {hasTodayConsumed ? wakeStatusToday : 'Not logged'}
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm btn-link text-decoration-underline p-0 ms-2"
                      style={{ color: 'var(--accent-color)', fontSize: '0.85rem' }}
                      onClick={handleEnableEditStatus}
                    >
                      Edit
                    </button>
                  </span>
                  <span className="small theme-text-sub fw-bold">
                    Target Goal:{' '}
                    <span id="sleepTargetGoalDisplay" className="theme-text-title">
                      {formatHoursToDisplay(targetNumeric)}
                    </span>
                  </span>
                </div>

                {editingSleep && (
                  <div
                    id="editSleepContainer"
                    className="d-flex align-items-center gap-2 mb-3"
                    style={{ maxWidth: '250px' }}
                  >
                    <AccentOptionPicker
                      id="editSleepInput"
                      options={SLEEP_HOUR_OPTIONS}
                      value={editSleepHours}
                      onChange={(val) => setEditSleepHours(parseFloat(val))}
                      compact
                    />
                    <button
                      className="btn btn-sm fw-bold px-3 flex-shrink-0"
                      type="button"
                      style={{ backgroundColor: 'var(--accent-color)', color: '#111', height: '31px' }}
                      onClick={handleSaveEditedSleep}
                    >
                      Save
                    </button>
                  </div>
                )}

                {editingStatus && (
                  <div
                    id="editStatusContainer"
                    className="d-flex align-items-center gap-2 mb-3"
                    style={{ maxWidth: '320px' }}
                  >
                    <AccentOptionPicker
                      id="editStatusSelect"
                      options={WAKE_STATUS_OPTIONS}
                      value={editStatusSelection}
                      onChange={setEditStatusSelection}
                      compact
                    />
                    <button
                      className="btn btn-sm fw-bold px-3 flex-shrink-0"
                      type="button"
                      style={{ backgroundColor: 'var(--accent-color)', color: '#111', height: '31px' }}
                      onClick={handleSaveEditedStatus}
                    >
                      Save
                    </button>
                  </div>
                )}

                <div
                  className="progress"
                  style={{
                    height: '18px',
                    backgroundColor: 'rgba(255,255,255,0.1)',
                    borderRadius: '9px',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    id="sleepProgressBar"
                    className="progress-bar"
                    role="progressbar"
                    style={{
                      width: `${percentage}%`,
                      backgroundColor: 'var(--accent-color)',
                      transition: 'width 0.4s ease',
                    }}
                  ></div>
                </div>
                <div className="text-center mt-2">
                  <span
                    id="sleepPercentageText"
                    className="small fw-bold"
                    style={{ color: 'var(--accent-color)' }}
                  >
                    {percentage}% of target sleep reached
                  </span>
                </div>
              </div>
            </div>

            <div
              id="sleepHistoryView"
              className="card rounded-4 shadow-lg border-secondary theme-card p-4 mb-3"
            >
              <div className="d-flex align-items-center justify-content-between mb-3">
                <h5 className="fw-bold theme-text-title mb-0">
                  <i className="bi bi-moon-stars me-2" style={{ color: 'var(--accent-color)' }}></i>
                  7-Day Sleep Duration Trend
                </h5>
              </div>

              <div className="p-3 rounded-3 theme-box-toggle border border-secondary mb-3">
                <div className="d-flex" style={{ height: '240px' }}>
                  <div
                    className="d-flex flex-column justify-content-between text-end pe-2 theme-text-sub small fw-bold"
                    style={{
                      width: '40px',
                      fontSize: '0.75rem',
                      height: '200px',
                      borderRight: '1px solid rgba(255,255,255,0.2)',
                    }}
                  >
                    <span>12h</span>
                    <span>10h</span>
                    <span>8h</span>
                    <span>6h</span>
                    <span>4h</span>
                    <span>0h</span>
                  </div>

                  <div className="position-relative flex-grow-1" style={{ height: '240px' }}>
                    <div
                      className="position-absolute w-100 d-flex flex-column justify-content-between top-0 start-0"
                      style={{ height: '200px', pointerEvents: 'none', opacity: 0.15 }}
                    >
                      <div style={{ borderBottom: '1px dashed currentColor', width: '100%' }}></div>
                      <div style={{ borderBottom: '1px dashed currentColor', width: '100%' }}></div>
                      <div style={{ borderBottom: '1px dashed currentColor', width: '100%' }}></div>
                      <div style={{ borderBottom: '1px dashed currentColor', width: '100%' }}></div>
                      <div style={{ borderBottom: '1px dashed currentColor', width: '100%' }}></div>
                      <div style={{ borderBottom: '1px solid currentColor', width: '100%' }}></div>
                    </div>

                    <svg
                      ref={sleepTrendSvgRef}
                      id="sleepTrendSvgCanvas"
                      className="position-absolute w-100 h-100 top-0 start-0"
                      style={{ zIndex: 2 }}
                      viewBox="0 0 700 240"
                      preserveAspectRatio="none"
                    >
                      <polyline
                        id="sleepTrendPolyline"
                        fill="none"
                        stroke="var(--accent-color)"
                        strokeWidth="3"
                        points={sleepTrendData.polylineStr}
                      />
                      <g id="sleepDynamicElements">
                        {sleepTrendData.dayPoints.map((pt) => (
                          <g key={pt.index}>
                            {pt.showLabel && (
                              <text
                                x={pt.xCoord}
                                y="225"
                                fill={pt.labelColor}
                                fontSize={sleepTrendData.isNarrow ? '10' : '12'}
                                fontWeight="bold"
                                textAnchor="middle"
                                transform={`translate(${pt.xCoord}, 0) scale(${sleepTrendData.scaleX}, 1) translate(${-pt.xCoord}, 0)`}
                              >
                                {pt.dayLabel}
                              </text>
                            )}
                            {pt.marker && (
                              <>
                                <circle
                                  cx={pt.marker.cx}
                                  cy={pt.marker.cy}
                                  r={pt.marker.r}
                                  fill="var(--accent-color)"
                                />
                                <text
                                  x={pt.marker.textX}
                                  y={pt.marker.textY}
                                  fill={pt.marker.textColor}
                                  fontSize={pt.marker.fontSize}
                                  fontWeight="bold"
                                  textAnchor="middle"
                                  transform={`translate(${pt.marker.textX}, 0) scale(${sleepTrendData.scaleX}, 1) translate(${-pt.marker.textX}, 0)`}
                                >
                                  {pt.marker.label}
                                </text>
                              </>
                            )}
                          </g>
                        ))}
                      </g>
                    </svg>
                  </div>
                </div>

                <div className="mt-2 pt-2 border-top border-secondary">
                  <p className="mb-0 theme-chart-desc" style={{ fontSize: '0.75rem', lineHeight: 1.3 }}>
                    <strong>Duration Trend:</strong> This chart plots your recorded hours of sleep
                    over the past 7 days on a continuous timeline. Data points are populated directly
                    from your daily logs and check-ins, tracking consistency against a 12-hour
                    maximum scale to help monitor sleep debt and recovery trends.
                  </p>
                </div>

                <div className="mt-4 text-center">
                  <p className="small theme-text-sub mb-1">
                    7-day average sleep duration:{' '}
                    <strong className="theme-text-title" id="avgSleepText">
                      {sleepTrendData.avgText}
                    </strong>
                  </p>
                  <div
                    id="sleepDurationMotivationMessage"
                    className="small fw-bold px-3 py-2 rounded-3 mt-2"
                    style={{
                      backgroundColor: 'rgba(212, 175, 55, 0.12)',
                      color: 'var(--accent-color)',
                    }}
                  >
                    <i className={`bi ${durationMotivation.icon} me-1`}></i>{' '}
                    {durationMotivation.text}
                  </div>
                </div>
              </div>
            </div>

            <div
              id="sleepQualityHistoryView"
              className="card rounded-4 shadow-lg border-secondary theme-card p-4 mb-3"
            >
              <div className="d-flex align-items-center justify-content-between mb-3">
                <h5 className="fw-bold theme-text-title mb-0">
                  <i className="bi bi-activity me-2" style={{ color: 'var(--accent-color)' }}></i>
                  7-Day Sleep Quality &amp; Recovery Trend
                </h5>
              </div>

              <div className="p-3 rounded-3 theme-box-toggle border border-secondary mb-3">
                <div className="d-flex" style={{ height: '240px' }}>
                  <div
                    className="d-flex flex-column justify-content-between text-end pe-2 theme-text-sub small fw-bold"
                    style={{
                      width: '45px',
                      fontSize: '0.75rem',
                      height: '200px',
                      borderRight: '1px solid rgba(255,255,255,0.2)',
                    }}
                  >
                    <span>100%</span>
                    <span>80%</span>
                    <span>60%</span>
                    <span>40%</span>
                    <span>20%</span>
                    <span>0%</span>
                  </div>

                  <div className="position-relative flex-grow-1" style={{ height: '240px' }}>
                    <div
                      className="position-absolute w-100 d-flex flex-column justify-content-between top-0 start-0"
                      style={{ height: '200px', pointerEvents: 'none', opacity: 0.15 }}
                    >
                      <div style={{ borderBottom: '1px dashed currentColor', width: '100%' }}></div>
                      <div style={{ borderBottom: '1px dashed currentColor', width: '100%' }}></div>
                      <div style={{ borderBottom: '1px dashed currentColor', width: '100%' }}></div>
                      <div style={{ borderBottom: '1px dashed currentColor', width: '100%' }}></div>
                      <div style={{ borderBottom: '1px dashed currentColor', width: '100%' }}></div>
                      <div style={{ borderBottom: '1px solid currentColor', width: '100%' }}></div>
                    </div>

                    <svg
                      ref={qualityTrendSvgRef}
                      id="qualityTrendSvgCanvas"
                      className="position-absolute w-100 h-100 top-0 start-0"
                      style={{ zIndex: 2 }}
                      viewBox="0 0 700 240"
                      preserveAspectRatio="none"
                    >
                      <polyline
                        id="qualityTrendPolyline"
                        fill="none"
                        stroke="var(--accent-color)"
                        strokeWidth="3"
                        points={qualityTrendData.polylineStr}
                      />
                      <g id="qualityDynamicElements">
                        {qualityTrendData.dayPoints.map((pt) => (
                          <g key={pt.index}>
                            {pt.showLabel && (
                              <text
                                x={pt.xCoord}
                                y="225"
                                fill={pt.labelColor}
                                fontSize={qualityTrendData.isNarrow ? '10' : '12'}
                                fontWeight="bold"
                                textAnchor="middle"
                                transform={`translate(${pt.xCoord}, 0) scale(${qualityTrendData.scaleX}, 1) translate(${-pt.xCoord}, 0)`}
                              >
                                {pt.dayLabel}
                              </text>
                            )}
                            {pt.marker && (
                              <>
                                <circle
                                  cx={pt.marker.cx}
                                  cy={pt.marker.cy}
                                  r={pt.marker.r}
                                  fill="var(--accent-color)"
                                />
                                <text
                                  x={pt.marker.textX}
                                  y={pt.marker.textY}
                                  fill={pt.marker.textColor}
                                  fontSize={pt.marker.fontSize}
                                  fontWeight="bold"
                                  textAnchor="middle"
                                  transform={`translate(${pt.marker.textX}, 0) scale(${qualityTrendData.scaleX}, 1) translate(${-pt.marker.textX}, 0)`}
                                >
                                  {pt.marker.label}
                                </text>
                              </>
                            )}
                          </g>
                        ))}
                      </g>
                    </svg>
                  </div>
                </div>

                <div className="mt-2 pt-2 border-top border-secondary">
                  <p className="mb-0 theme-chart-desc" style={{ fontSize: '0.75rem', lineHeight: 1.3 }}>
                    <strong>Recovery Trend:</strong> This chart visualizes your daily recovery and
                    sleep quality percentage over the past 7 days. Scores are calculated automatically
                    from your morning wake-up status (ranging from 45% for poor sleep to 95% for
                    excellent rest) to evaluate overall physiological readiness.
                  </p>
                </div>

                <div className="mt-4 text-center">
                  <p className="small theme-text-sub mb-1">
                    7-day average recovery score:{' '}
                    <strong className="theme-text-title" id="avgQualityText">
                      {qualityTrendData.avgText}
                    </strong>
                  </p>
                  <div
                    id="sleepQualityMotivationMessage"
                    className="small fw-bold px-3 py-2 rounded-3 mt-2"
                    style={{
                      backgroundColor: 'rgba(212, 175, 55, 0.12)',
                      color: 'var(--accent-color)',
                    }}
                  >
                    <i className={`bi ${qualityMotivation.icon} me-1`}></i>{' '}
                    {qualityMotivation.text}
                  </div>
                </div>
              </div>
            </div>

            <div
              id="sleepHistoryManagementContainer"
              className="card rounded-4 shadow-lg border-secondary theme-card p-4 mb-0"
            >
              <div className="d-flex align-items-center justify-content-between mb-3">
                <h5 className="fw-bold theme-text-title mb-0">
                  <i
                    className="bi bi-calendar2-week me-2"
                    style={{ color: 'var(--accent-color)' }}
                  ></i>
                  Historical Sleep Logs &amp; Management
                </h5>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary px-3 rounded-pill"
                  style={{
                    borderColor: 'rgba(255,255,255,0.2)',
                    color: 'var(--accent-color)',
                  }}
                  onClick={() => {
                    setLogsListOpen((prev) => !prev);
                    setAddPastFormOpen(false);
                    setExpandedLogDate(null);
                  }}
                >
                  <i className="bi bi-list-check me-1"></i> View &amp; Edit Past Logs
                </button>
              </div>

              {logsListOpen && (
                <div id="sleepLogsListSection" className="pt-2">
                  <div className="mb-3">
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-secondary px-3 rounded-pill"
                      style={{
                        borderColor: 'rgba(255,255,255,0.2)',
                        color: 'var(--accent-color)',
                      }}
                      onClick={() => {
                        setAddPastFormOpen((prev) => {
                          const next = !prev;
                          if (next) setPastDate(getLocalIsoDate());
                          return next;
                        });
                        setExpandedLogDate(null);
                      }}
                    >
                      <i className="bi bi-plus-circle me-1"></i> Add Log
                    </button>
                  </div>

                  {addPastFormOpen && (
                    <div
                      id="sleepAddPastLogSection"
                      className="pt-2 pb-3 border-top border-secondary mb-3"
                    >
                      <h6 className="fw-bold mb-2 pt-2" style={{ color: 'var(--accent-color)' }}>
                        Add Missing Sleep Log
                      </h6>
                      <p className="small theme-text-sub mb-3">
                        Select a date and insert past sleep data (only one entry per day is allowed):
                      </p>
                      <div className="row g-3 mb-3">
                        <div className="col-md-4">
                          <label className="small theme-text-sub mb-1">Date</label>
                          <AccentOptionPicker
                            id="addPastSleepDate"
                            options={[]}
                            value={pastDate}
                            onChange={setPastDate}
                            isDate
                            compact
                          />
                        </div>
                        <div className="col-md-4">
                          <label className="small theme-text-sub mb-1">Hours Slept</label>
                          <AccentOptionPicker
                            id="addPastSleepHours"
                            options={SLEEP_HOUR_OPTIONS}
                            value={pastHours}
                            onChange={(val) => setPastHours(parseFloat(val))}
                            compact
                          />
                        </div>
                        <div className="col-md-4">
                          <label className="small theme-text-sub mb-1">Wake Status</label>
                          <AccentOptionPicker
                            id="addPastSleepStatus"
                            options={WAKE_STATUS_OPTIONS}
                            value={pastStatus}
                            onChange={setPastStatus}
                            compact
                          />
                        </div>
                      </div>
                      <div className="text-center d-flex justify-content-center gap-2">
                        <button
                          type="button"
                          className="btn btn-sm px-4 py-2 fw-bold rounded-pill shadow"
                          style={{ backgroundColor: 'var(--accent-color)', color: '#111' }}
                          onClick={handleSaveNewPastSleepLog}
                        >
                          Save Past Log
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm px-4 py-2 fw-bold rounded-pill shadow btn-outline-secondary"
                          style={{
                            borderColor: 'rgba(255,255,255,0.2)',
                            color: 'var(--text-color)',
                          }}
                          onClick={() => setAddPastFormOpen(false)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  <p className="small theme-text-sub mb-2">
                    Select a date below to load and edit the sleep metrics recorded on that specific
                    day:
                  </p>
                  <div id="sleepLoggedDatesContainer" className="d-flex flex-column gap-2 mb-3">
                    {sortedHistoryDesc.length === 0 ? (
                      <span className="small theme-text-sub">No history logs found.</span>
                    ) : (
                      sortedHistoryDesc.map((entry) => {
                        const isExpanded = expandedLogDate === entry.date;
                        return (
                          <div key={entry.date} className="d-flex flex-column gap-2">
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-secondary text-start d-flex justify-content-between align-items-center py-2 px-3 rounded-3"
                              style={{
                                borderColor: 'rgba(255,255,255,0.2)',
                                color: 'var(--text-color)',
                                backgroundColor: 'var(--bg-input, rgba(0,0,0,0.2))',
                              }}
                              onClick={() => handleToggleInlineEdit(entry)}
                            >
                              <span>
                                <i
                                  className="bi bi-calendar-event me-2"
                                  style={{ color: 'var(--accent-color)' }}
                                ></i>
                                {entry.date}
                              </span>
                              <span className="small theme-text-sub">
                                {formatHoursToDisplay(entry.hours)} ({entry.status})
                              </span>
                            </button>

                            {isExpanded && (
                              <div className="sleep-inline-edit-form pt-3 pb-2 px-3 border border-secondary rounded-3 theme-box-toggle mt-1 mb-2">
                                <div className="d-flex justify-content-between align-items-center mb-3">
                                  <h6
                                    className="fw-bold mb-0"
                                    style={{ color: 'var(--accent-color)' }}
                                  >
                                    Editing Sleep Log for:{' '}
                                    <span className="theme-text-title">{entry.date}</span>
                                  </h6>
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-outline-danger py-0 px-2"
                                    style={{ fontSize: '0.8rem' }}
                                    onClick={() => openDeleteConfirmModal(entry.date)}
                                  >
                                    Delete Log
                                  </button>
                                </div>

                                <div className="row g-3 mb-3">
                                  <div className="col-md-6">
                                    <label className="small theme-text-sub mb-1">
                                      Hours Slept
                                    </label>
                                    <AccentOptionPicker
                                      options={SLEEP_HOUR_OPTIONS}
                                      value={inlineHours}
                                      onChange={(val) => setInlineHours(parseFloat(val))}
                                      compact
                                    />
                                  </div>
                                  <div className="col-md-6">
                                    <label className="small theme-text-sub mb-1">
                                      Wake Status
                                    </label>
                                    <AccentOptionPicker
                                      options={WAKE_STATUS_OPTIONS}
                                      value={inlineStatus}
                                      onChange={setInlineStatus}
                                      compact
                                    />
                                  </div>
                                </div>

                                <div className="text-center">
                                  <button
                                    type="button"
                                    className="btn btn-sm px-4 py-2 fw-bold rounded-pill shadow"
                                    style={{
                                      backgroundColor: 'var(--accent-color)',
                                      color: '#111',
                                    }}
                                    onClick={() => handleSaveInlineLog(entry.date)}
                                  >
                                    Save Changes
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      <div
        ref={customModalRef}
        className="modal fade"
        id="bipCustomModal"
        tabIndex="-1"
        aria-hidden="true"
      >
        <div className="modal-dialog modal-dialog-centered">
          <div
            className="modal-content rounded-4 shadow-lg theme-card border border-secondary"
            style={{
              backgroundColor: 'var(--bg-card, #1e1e1e)',
              color: 'var(--text-color, #ffffff)',
            }}
          >
            <div className="modal-header border-bottom border-secondary">
              <h5
                className="modal-title fw-bold"
                id="bipModalTitle"
                style={{ color: 'var(--accent-color)' }}
              >
                {modalTitle}
              </h5>
              <button
                type="button"
                className="btn-close btn-close-white"
                data-bs-dismiss="modal"
                aria-label="Close"
              ></button>
            </div>
            <div className="modal-body" id="bipModalBody">
              {modalMode === 'checkin' && (
                <>
                  <p className="small theme-text-sub mb-3">
                    ⏰ <strong>Check-in Closing Time:</strong> Please log your sleep hours and
                    morning status for today:
                  </p>
                  <div className="mb-3">
                    <label className="small fw-bold theme-text-title mb-1">Hours Slept</label>
                    <AccentOptionPicker
                      id="modalCheckSleepHours"
                      options={SLEEP_HOUR_OPTIONS}
                      value={modalCheckHours}
                      onChange={(val) => setModalCheckHours(parseFloat(val))}
                      compact
                    />
                  </div>
                  <div className="mb-3">
                    <label className="small fw-bold theme-text-title mb-1">
                      How did you wake up?
                    </label>
                    <AccentOptionPicker
                      id="modalCheckSleepStatus"
                      options={WAKE_STATUS_OPTIONS}
                      value={modalCheckStatus}
                      onChange={setModalCheckStatus}
                      compact
                    />
                  </div>
                </>
              )}
              {modalMode === 'delete' && (
                <p className="small theme-text-sub mb-3">
                  Are you sure you want to delete the sleep log for{' '}
                  <strong>{pendingDeleteDate}</strong>?
                </p>
              )}
              {modalMode === 'alert' && (
                <p className="small theme-text-sub mb-0">{modalMessage}</p>
              )}
            </div>
            <div className="modal-footer border-top border-secondary" id="bipModalFooter">
              {modalMode === 'checkin' && (
                <>
                  <button
                    type="button"
                    className="btn btn-sm px-4 fw-bold rounded-pill shadow"
                    style={{ backgroundColor: 'var(--accent-color)', color: '#111' }}
                    onClick={handleSubmitModalCheckin}
                  >
                    Submit Check-in
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm px-4 fw-bold rounded-pill shadow btn-outline-secondary"
                    style={{ borderColor: 'rgba(255,255,255,0.2)', color: 'var(--text-color)' }}
                    data-bs-dismiss="modal"
                  >
                    Cancel
                  </button>
                </>
              )}
              {modalMode === 'delete' && (
                <>
                  <button
                    type="button"
                    className="btn btn-sm px-4 fw-bold rounded-pill shadow btn-danger"
                    onClick={handleConfirmDeleteLog}
                  >
                    Delete
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm px-4 fw-bold rounded-pill shadow btn-outline-secondary"
                    style={{ borderColor: 'rgba(255,255,255,0.2)', color: 'var(--text-color)' }}
                    data-bs-dismiss="modal"
                  >
                    Cancel
                  </button>
                </>
              )}
              {modalMode === 'alert' && (
                <button
                  type="button"
                  className="btn btn-sm px-4 fw-bold rounded-pill"
                  data-bs-dismiss="modal"
                  style={{ backgroundColor: 'var(--accent-color)', color: '#111' }}
                >
                  OK
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}