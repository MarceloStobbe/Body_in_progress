import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from 'bootstrap';

const API_BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');

const TIME_OPTIONS_AM_PM = [
  '12:00 AM', '01:00 AM', '02:00 AM', '03:00 AM', '04:00 AM', '05:00 AM',
  '06:00 AM', '07:00 AM', '08:00 AM', '09:00 AM', '10:00 AM', '11:00 AM',
  '12:00 PM', '01:00 PM', '02:00 PM', '03:00 PM', '04:00 PM', '05:00 PM',
  '06:00 PM', '07:00 PM', '08:00 PM', '09:00 PM', '10:00 PM', '11:00 PM',
];

const VOLUME_OPTIONS = Array.from({ length: 50 }, (_, idx) => {
  const num = (idx + 1) / 10;
  const valStr = num.toFixed(1);
  return {
    value: `${valStr} L`,
    numValue: num,
    label: `${valStr} ${valStr === '1.0' ? 'Liter' : 'Liters'}`,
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

function readWaterHistory() {
  if (!isLocalTestMode()) return [];
  try {
    const parsed = JSON.parse(readPersistenceValue('water_metrics_history') || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function readScheduledTimes() {
  if (!isLocalTestMode()) return [];
  try {
    const parsed = JSON.parse(readPersistenceValue('water_scheduled_times') || '[]');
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
          boxShadow: open ? '0 0 0 0.2rem color-mix(in srgb, var(--accent-color) 30%, transparent)' : undefined,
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
                key={opt.value}
                type="button"
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className="w-100 text-start border-0 d-flex align-items-center justify-content-between px-3 py-2"
                style={{
                  backgroundColor: isSelected
                    ? 'var(--accent-color)'
                    : 'transparent',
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

export default function WaterPage() {
  const localMode = isLocalTestMode();

  const [isConfigured, setIsConfigured] = useState(() =>
    localMode ? readPersistenceValue('water_configured') === 'true' : false
  );
  const [hubOptIn, setHubOptIn] = useState(() => {
    if (!localMode) return false;
    if (readPersistenceValue('water_configured') !== 'true') return false;
    return readPersistenceValue('water_hub_optin') !== 'false';
  });
  const [hubContentOpen, setHubContentOpen] = useState(false);

  const [targetGoal, setTargetGoal] = useState(() =>
    localMode ? readPersistenceValue('water_target_goal') || '2.5 L' : '2.5 L'
  );
  const [scheduledTimes, setScheduledTimes] = useState(() => readScheduledTimes());
  const [selectedTimeToAdd, setSelectedTimeToAdd] = useState('12:00 AM');
  const [checkinTime, setCheckinTime] = useState(() =>
    localMode ? readPersistenceValue('water_checkin_time') || '' : ''
  );

  const [waterLogSelection, setWaterLogSelection] = useState('2.0 L');
  const [consumedToday, setConsumedToday] = useState(() =>
    localMode ? readPersistenceValue('water_consumed_today') : null
  );
  const [editingConsumed, setEditingConsumed] = useState(false);
  const [editConsumedSelection, setEditConsumedSelection] = useState('2.0 L');

  const [history, setHistory] = useState(() => readWaterHistory());
  const [logsListOpen, setLogsListOpen] = useState(false);
  const [addPastFormOpen, setAddPastFormOpen] = useState(false);
  const [pastDate, setPastDate] = useState(() => getLocalIsoDate());
  const [pastVolumeSelection, setPastVolumeSelection] = useState('2.0 L');
  const [expandedLogDate, setExpandedLogDate] = useState(null);
  const [inlineVolumeSelection, setInlineVolumeSelection] = useState('2.0 L');

  const [modalTitle, setModalTitle] = useState('Body in Progress');
  const [modalMessage, setModalMessage] = useState('');
  const [modalMode, setModalMode] = useState('alert');
  const [modalCheckVolume, setModalCheckVolume] = useState('2.0 L');
  const [pendingDeleteDate, setPendingDeleteDate] = useState(null);

  const [svgWidthPx, setSvgWidthPx] = useState(700);

  const customModalRef = useRef(null);
  const trendSvgRef = useRef(null);

  const timePickerOptions = useMemo(
    () => TIME_OPTIONS_AM_PM.map((t) => ({ value: t, label: t })),
    []
  );

  const checkinPickerOptions = useMemo(
    () => [
      { value: '', label: 'Select closing time...' },
      ...TIME_OPTIONS_AM_PM.map((t) => ({ value: t, label: t })),
    ],
    []
  );

  const recordWaterInteraction = useCallback(
    (eventType, details = {}) => {
      const entry = {
        id: Date.now() + Math.random(),
        type: eventType,
        details,
        created_at: new Date().toISOString(),
      };
      if (localMode) {
        try {
          const prev = JSON.parse(readPersistenceValue('water_interactions') || '[]');
          const next = Array.isArray(prev) ? [entry, ...prev].slice(0, 500) : [entry];
          writePersistenceValue('water_interactions', JSON.stringify(next));
        } catch {
        }
        return;
      }

      fetch(buildApiUrl('/api/water/interactions'), {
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

  const syncWaterConfigToNeon = useCallback(
    (cfg) => {
      if (localMode) return;
      fetch(buildApiUrl('/api/water/config'), {
        method: 'PUT',
        credentials: 'include',
        headers: getAuthHeaders(true),
        body: JSON.stringify(cfg),
      }).catch(() => {});
    },
    [localMode]
  );

  const persistWaterEntryToNeon = useCallback(
    (dateStr, volumeVal, method = 'POST') => {
      if (localMode) return;
      const endpoint =
        method === 'PUT'
          ? buildApiUrl(`/api/water/logs/${encodeURIComponent(dateStr)}`)
          : buildApiUrl('/api/water/logs');
      fetch(endpoint, {
        method,
        credentials: 'include',
        headers: getAuthHeaders(true),
        body: JSON.stringify({
          date: dateStr,
          volume: volumeVal,
        }),
      }).catch(() => {});
    },
    [localMode]
  );

  useEffect(() => {
    if (localMode) return;

    fetch(buildApiUrl('/api/water/config'), {
      method: 'GET',
      credentials: 'include',
      headers: getAuthHeaders(false),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data || typeof data !== 'object') return;
        const cfg = data.config || data;
        const configuredVal = Boolean(cfg.configured ?? cfg.water_configured);
        const optInVal = Boolean(cfg.hubOptIn ?? cfg.water_hub_optin ?? configuredVal);
        const goalVal = String(cfg.targetGoal ?? cfg.water_target_goal ?? '2.5 L');
        const timesVal = Array.isArray(cfg.scheduledTimes ?? cfg.water_scheduled_times)
          ? cfg.scheduledTimes ?? cfg.water_scheduled_times
          : [];
        const timeVal = String(cfg.checkinTime ?? cfg.water_checkin_time ?? '');

        setIsConfigured(configuredVal);
        setHubOptIn(optInVal);
        setTargetGoal(goalVal);
        setScheduledTimes(timesVal);
        setCheckinTime(timeVal);
      })
      .catch(() => {});

    fetch(buildApiUrl('/api/water/logs'), {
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
        if (todayEntry && todayEntry.volume !== undefined && todayEntry.volume !== null) {
          setConsumedToday(parseFloat(todayEntry.volume).toFixed(1));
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
    setModalTitle('Hydration Check-in');
    setModalMessage('');
    setModalCheckVolume('2.0 L');
    if (customModalRef.current) {
      Modal.getOrCreateInstance(customModalRef.current).show();
    }
  }, []);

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

  const upsertHistoryEntry = useCallback(
    (dateStr, volumeVal) => {
      setHistory((prev) => {
        const next = [...prev];
        const idx = next.findIndex((item) => item.date === dateStr);
        const entry = { date: dateStr, volume: volumeVal };
        if (idx >= 0) {
          next[idx] = entry;
        } else {
          next.push(entry);
        }
        next.sort((a, b) => new Date(a.date) - new Date(b.date));
        if (localMode) {
          writePersistenceValue('water_metrics_history', JSON.stringify(next));
        }
        return next;
      });
    },
    [localMode]
  );

  const checkHydrationReminders = useCallback(() => {
    const isCfg = localMode ? readPersistenceValue('water_configured') === 'true' : isConfigured;
    if (!isCfg) return;

    const now = new Date();
    const currentHours = String(now.getHours()).padStart(2, '0');
    const currentMinutes = String(now.getMinutes()).padStart(2, '0');
    const currentTimeFormatted = `${currentHours}:${currentMinutes}`;
    const currentMinutesTotal = now.getHours() * 60 + now.getMinutes();

    const savedTimes = localMode ? readScheduledTimes() : scheduledTimes;
    if (savedTimes.length > 0) {
      savedTimes.forEach((tStr, index) => {
        const t24 = convertTo24Hour(tStr);
        const triggerKey = `water_reminder_triggered_${t24}`;
        if (t24 === currentTimeFormatted && readPersistenceValue(triggerKey) !== 'true') {
          writePersistenceValue(triggerKey, 'true');
          const targetGoalStr = localMode
            ? readPersistenceValue('water_target_goal') || '2.5 L'
            : targetGoal || '2.5 L';
          const totalTarget = parseFloat(targetGoalStr);
          const intervalCount = savedTimes.length;
          const portion = (totalTarget / intervalCount).toFixed(1);

          const message = `💧 Hydration Reminder (${index + 1}/${intervalCount}): Time to drink water! Recommended target for this interval: ${portion} L.`;

          if (typeof window !== 'undefined' && window.Notification && Notification.permission === 'granted') {
            new Notification('Body in Progress | Water & Hydration Tracker', {
              body: message,
              icon: '/static/favicon.ico',
            });
          }
          recordWaterInteraction('hydration_reminder_triggered', {
            time: tStr,
            portion_liters: portion,
          });
          openAlertModal('Hydration Reminder', message);
        }
      });
    }

    const savedCheckin = localMode ? readPersistenceValue('water_checkin_time') : checkinTime;
    const triggeredToday = readPersistenceValue('water_checkin_triggered_today');

    if (savedCheckin && savedCheckin !== '' && triggeredToday !== 'true') {
      const checkin24 = convertTo24Hour(savedCheckin);
      const [targetH, targetM] = checkin24.split(':').map(Number);
      if (!Number.isNaN(targetH) && !Number.isNaN(targetM)) {
        const targetMinutesTotal = targetH * 60 + targetM;
        if (currentMinutesTotal >= targetMinutesTotal) {
          writePersistenceValue('water_checkin_triggered_today', 'true');
          openCheckinModal();
        }
      }
    }
  }, [
    localMode,
    isConfigured,
    scheduledTimes,
    targetGoal,
    checkinTime,
    recordWaterInteraction,
    openAlertModal,
    openCheckinModal,
  ]);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.Notification && Notification.permission !== 'granted') {
      Notification.requestPermission().catch(() => {});
    }

    const todayStr = new Date().toDateString();
    const lastLogDate = readPersistenceValue('water_last_log_date');
    if (lastLogDate && lastLogDate !== todayStr) {
      if (localMode) {
        removePersistenceValue('water_consumed_today');
        try {
          Object.keys(localStorage).forEach((key) => {
            if (key.startsWith('water_reminder_triggered_')) {
              localStorage.removeItem(key);
            }
          });
        } catch {
          // ignore local storage key scan errors
        }
      }
      removePersistenceValue('water_checkin_triggered_today');
      setConsumedToday(null);
      recordWaterInteraction('new_day_reset', { date: todayStr });
    }
    writePersistenceValue('water_last_log_date', todayStr);

    if (localMode && readPersistenceValue('water_configured') !== 'true') {
      writePersistenceValue('water_hub_optin', 'false');
    }

    checkHydrationReminders();
    const interval = setInterval(checkHydrationReminders, 60000);

    const handleResize = () => {
      if (trendSvgRef.current && trendSvgRef.current.clientWidth > 0) {
        setSvgWidthPx(trendSvgRef.current.clientWidth);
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
      recordWaterInteraction('click', {
        element_id: targetEl.id || '',
        label,
      });
    };

    handleResize();
    window.addEventListener('resize', handleResize);
    document.addEventListener('click', handleClick);

    return () => {
      clearInterval(interval);
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('click', handleClick);
    };
  }, [checkHydrationReminders, localMode, recordWaterInteraction]);

  useEffect(() => {
    if (trendSvgRef.current && trendSvgRef.current.clientWidth > 0) {
      setSvgWidthPx(trendSvgRef.current.clientWidth);
    }
  }, [isConfigured, hubOptIn]);

  const handleToggleHubCheckbox = (checked) => {
    setHubOptIn(checked);
    writePersistenceValue('water_hub_optin', String(checked));
    setHubContentOpen(checked);
    syncWaterConfigToNeon({
      configured: isConfigured,
      hubOptIn: checked,
      targetGoal,
      scheduledTimes,
      checkinTime,
    });
    recordWaterInteraction('toggle_hydration_hub', { enabled: checked });
  };

  const handleOpenConfigurationHub = () => {
    setHubOptIn(true);
    writePersistenceValue('water_hub_optin', 'true');
    setHubContentOpen(true);
    recordWaterInteraction('open_hydration_configuration');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAddReminderTime = () => {
    if (!selectedTimeToAdd || scheduledTimes.includes(selectedTimeToAdd)) return;
    const next = [...scheduledTimes, selectedTimeToAdd].sort((a, b) =>
      convertTo24Hour(a).localeCompare(convertTo24Hour(b))
    );
    setScheduledTimes(next);
    recordWaterInteraction('add_reminder_time', { time: selectedTimeToAdd, total_times: next.length });
  };

  const handleRemoveReminderTime = (index) => {
    const removed = scheduledTimes[index];
    const next = scheduledTimes.filter((_, idx) => idx !== index);
    setScheduledTimes(next);
    recordWaterInteraction('remove_reminder_time', { time: removed, total_times: next.length });
  };

  const handleSaveConfiguration = () => {
    if (!targetGoal) {
      openAlertModal('Error', 'Please select a target daily water volume.');
      return;
    }

    if (localMode) {
      try {
        Object.keys(localStorage).forEach((key) => {
          if (key.startsWith('water_reminder_triggered_')) {
            localStorage.removeItem(key);
          }
        });
      } catch {
        // ignore local storage key scan errors
      }
      writePersistenceValue('water_target_goal', targetGoal);
      writePersistenceValue('water_checkin_time', checkinTime || '');
      writePersistenceValue('water_scheduled_times', JSON.stringify(scheduledTimes));
      writePersistenceValue('water_configured', 'true');
      writePersistenceValue('water_hub_optin', 'true');
    }
    removePersistenceValue('water_checkin_triggered_today');

    setIsConfigured(true);
    setHubOptIn(true);
    setHubContentOpen(false);

    syncWaterConfigToNeon({
      configured: true,
      hubOptIn: true,
      targetGoal,
      scheduledTimes,
      checkinTime: checkinTime || '',
    });
    recordWaterInteraction('save_hydration_configuration', {
      target_goal: targetGoal,
      scheduled_times: scheduledTimes,
      checkin_time: checkinTime || '',
    });

    checkHydrationReminders();
  };

  const handleLogWaterIntake = () => {
    const inputVal = parseFloat(waterLogSelection);
    if (Number.isNaN(inputVal) || inputVal < 0) {
      openAlertModal('Error', 'Please select a valid water volume.');
      return;
    }

    const todayIso = getLocalIsoDate();
    upsertHistoryEntry(todayIso, inputVal);
    const formatted = inputVal.toFixed(1);
    writePersistenceValue('water_consumed_today', formatted);
    writePersistenceValue('water_last_log_date', new Date().toDateString());
    setConsumedToday(formatted);

    persistWaterEntryToNeon(todayIso, inputVal, 'POST');
    recordWaterInteraction('log_water_intake', { date: todayIso, volume: inputVal });
  };

  const handleEnableEditConsumed = () => {
    const currentVal = consumedToday !== null && consumedToday !== '' ? parseFloat(consumedToday) : 2.0;
    const match = VOLUME_OPTIONS.find((opt) => opt.numValue === currentVal);
    setEditConsumedSelection(match ? match.value : '2.0 L');
    setEditingConsumed(true);
  };

  const handleSaveEditedConsumed = () => {
    const newVal = parseFloat(editConsumedSelection);
    if (Number.isNaN(newVal) || newVal < 0) {
      openAlertModal('Error', 'Please select a valid water volume.');
      return;
    }

    const todayIso = getLocalIsoDate();
    const formatted = newVal.toFixed(1);
    writePersistenceValue('water_consumed_today', formatted);
    setConsumedToday(formatted);
    setEditingConsumed(false);
    upsertHistoryEntry(todayIso, newVal);

    persistWaterEntryToNeon(todayIso, newVal, 'PUT');
    recordWaterInteraction('edit_today_water_intake', { date: todayIso, volume: newVal });
  };

  const handleSubmitModalCheckin = () => {
    const volumeVal = parseFloat(modalCheckVolume);
    if (Number.isNaN(volumeVal) || volumeVal < 0) {
      openAlertModal('Error', 'Please select a valid water volume.');
      return;
    }

    const todayIso = getLocalIsoDate();
    const formatted = volumeVal.toFixed(1);
    upsertHistoryEntry(todayIso, volumeVal);
    writePersistenceValue('water_consumed_today', formatted);
    writePersistenceValue('water_last_log_date', new Date().toDateString());
    setConsumedToday(formatted);
    closeCustomModal();

    persistWaterEntryToNeon(todayIso, volumeVal, 'POST');
    recordWaterInteraction('submit_modal_checkin', { date: todayIso, volume: volumeVal });
  };

  const handleSaveNewPastWaterLog = () => {
    const volumeVal = parseFloat(pastVolumeSelection);
    if (!pastDate) {
      openAlertModal('Error', 'Please select a valid date.');
      return;
    }
    if (Number.isNaN(volumeVal) || volumeVal < 0) {
      openAlertModal('Error', 'Please select a valid water volume.');
      return;
    }

    if (history.some((item) => item.date === pastDate)) {
      openAlertModal(
        'Notice',
        'A hydration log for this date already exists. Please use View & Edit Past Logs to modify it.'
      );
      return;
    }

    upsertHistoryEntry(pastDate, volumeVal);
    const todayIso = getLocalIsoDate();
    if (pastDate === todayIso) {
      const formatted = volumeVal.toFixed(1);
      writePersistenceValue('water_consumed_today', formatted);
      setConsumedToday(formatted);
    }

    persistWaterEntryToNeon(pastDate, volumeVal, 'POST');
    recordWaterInteraction('add_past_water_log', { date: pastDate, volume: volumeVal });
    setAddPastFormOpen(false);
  };

  const handleToggleInlineEdit = (entry) => {
    if (expandedLogDate === entry.date) {
      setExpandedLogDate(null);
      return;
    }
    const match = VOLUME_OPTIONS.find((opt) => opt.numValue === (entry.volume || 0));
    setInlineVolumeSelection(match ? match.value : '0.1 L');
    setExpandedLogDate(entry.date);
  };

  const handleSaveInlineLog = (dateStr) => {
    const newVolume = parseFloat(inlineVolumeSelection) || 0;
    upsertHistoryEntry(dateStr, newVolume);
    const todayIso = getLocalIsoDate();
    if (dateStr === todayIso) {
      const formatted = newVolume.toFixed(1);
      writePersistenceValue('water_consumed_today', formatted);
      setConsumedToday(formatted);
    }

    persistWaterEntryToNeon(dateStr, newVolume, 'PUT');
    recordWaterInteraction('edit_history_water_log', { date: dateStr, volume: newVolume });
    setExpandedLogDate(null);
  };

  const handleConfirmDeleteLog = () => {
    if (!pendingDeleteDate) return;
    const targetDate = pendingDeleteDate;
    setHistory((prev) => {
      const next = prev.filter((item) => item.date !== targetDate);
      if (localMode) {
        writePersistenceValue('water_metrics_history', JSON.stringify(next));
      }
      return next;
    });

    const todayIso = getLocalIsoDate();
    if (targetDate === todayIso) {
      removePersistenceValue('water_consumed_today');
      setConsumedToday(null);
    }

    if (!localMode) {
      fetch(buildApiUrl(`/api/water/logs/${encodeURIComponent(targetDate)}`), {
        method: 'DELETE',
        credentials: 'include',
        headers: getAuthHeaders(false),
      }).catch(() => {});
    }

    recordWaterInteraction('delete_water_log', { date: targetDate });

    if (expandedLogDate === targetDate) {
      setExpandedLogDate(null);
    }
    setPendingDeleteDate(null);
    closeCustomModal();
  };

  const showActiveDashboard = isConfigured && hubOptIn && !hubContentOpen;
  const hasTodayConsumed = consumedToday !== null && consumedToday !== '';
  const consumedNumeric = hasTodayConsumed ? parseFloat(consumedToday) : 0;
  const targetNumeric = parseFloat(targetGoal) || 2.5;
  const percentage = Math.min(100, Math.round((consumedNumeric / targetNumeric) * 100));

  const motivationInfo = useMemo(() => {
    if (consumedNumeric >= targetNumeric) {
      return {
        icon: 'bi-award-fill',
        text: 'Outstanding! You have fully achieved or exceeded your daily hydration goal.',
      };
    }
    if (consumedNumeric >= targetNumeric * 0.75) {
      return {
        icon: 'bi-droplet-fill',
        text: 'Great progress! You are very close to completing your daily hydration target.',
      };
    }
    if (consumedNumeric >= targetNumeric * 0.4) {
      return {
        icon: 'bi-droplet-half',
        text: 'Keep going with your hydration to reach your daily goal!',
      };
    }
    return {
      icon: 'bi-shield-exclamation',
      text: 'Low water intake detected! Drink more fluids to stay properly hydrated today.',
    };
  }, [consumedNumeric, targetNumeric]);

  const trendData = useMemo(() => {
    const today = new Date();
    const svgWidth = 700;
    const actualTrendWidth = svgWidthPx > 0 ? svgWidthPx : svgWidth;
    const trendScaleX = svgWidth / actualTrendWidth;
    const isTrendNarrow = actualTrendWidth < 460;

    const points = [];
    const dayPoints = [];
    let totalSum = 0;
    let countEntries = 0;

    for (let i = 0; i < 7; i += 1) {
      const d = new Date(today);
      d.setDate(today.getDate() - (6 - i));
      const dateStr = getLocalIsoDate(d);
      const dayLabel = i === 6 ? 'Today' : String(d.getDate());
      const xCoord = 50 + i * 100;
      const labelColor = i === 6 ? 'var(--accent-color)' : '#a0aec0';
      const showLabel = !isTrendNarrow || i === 6 || i % 2 === 0;

      const logEntry = history.find((item) => item.date === dateStr);
      let marker = null;

      if (logEntry && logEntry.volume !== undefined && logEntry.volume !== null) {
        const vol = parseFloat(logEntry.volume);
        totalSum += vol;
        countEntries += 1;

        const capVol = Math.min(vol, 5.0);
        const yCoord = Math.round(200 - (capVol / 5.0) * 200);
        points.push(`${xCoord},${yCoord}`);

        let textYCoord = yCoord - 12;
        if (yCoord < 20) {
          textYCoord = yCoord + 18;
        }

        marker = {
          cx: xCoord,
          cy: yCoord,
          r: isTrendNarrow ? 4.5 : 5,
          textX: xCoord,
          textY: textYCoord,
          textColor: i === 6 ? 'var(--accent-color)' : 'currentColor',
          fontSize: isTrendNarrow ? '9.5' : '11',
          label: `${vol.toFixed(1)}L`,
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

    const avg = countEntries > 0 ? (totalSum / countEntries).toFixed(1) : '0.0';

    return {
      polylineStr: points.join(' '),
      dayPoints,
      avg,
      trendScaleX,
      isTrendNarrow,
    };
  }, [history, svgWidthPx]);

  const sortedHistoryDesc = useMemo(
    () => [...history].sort((a, b) => new Date(b.date) - new Date(a.date)),
    [history]
  );

  return (
    <div className="row justify-content-center mb-0 pb-0">
      <div
        className="col-lg-8 col-md-10 px-3"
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
            <i className="bi bi-droplet-fill fs-2" style={{ color: 'var(--accent-color)' }}></i>
          </div>
          <h3 className="fw-bold theme-text-title mb-1">Hydration &amp; Water Reminders</h3>
          <p className="small theme-text-sub">
            Configure your custom hydration schedule and daily intake targets to stay at your peak
            performance.
          </p>
        </div>

        {(!isConfigured || !hubOptIn || hubContentOpen) && (
          <div
            id="hydrationConfigContainer"
            className="card rounded-4 shadow-lg border-secondary theme-card p-4 mb-3"
          >
            <div className="d-flex align-items-center justify-content-between p-3 rounded-3 theme-box-toggle border border-secondary mb-3">
              <div>
                <h6 className="fw-bold mb-1 theme-text-title">
                  <i className="bi bi-sliders me-2" style={{ color: 'var(--accent-color)' }}></i>
                  Hydration Configuration Hub
                </h6>
                <span className="small theme-text-sub">
                  Set your daily target volume, reminder schedules, and closing check-in time.
                </span>
              </div>
              <div className="form-check form-switch fs-4">
                <input
                  className="form-check-input custom-accent-switch"
                  type="checkbox"
                  role="switch"
                  id="hydrationHubOptIn"
                  checked={hubOptIn}
                  onChange={(e) => handleToggleHubCheckbox(e.target.checked)}
                />
              </div>
            </div>

            {hubOptIn && (
              <div id="hydrationHubContent" className="pt-2">
                <div className="mb-4" style={{ maxWidth: '300px' }}>
                  <label className="small fw-bold theme-text-title mb-1">
                    Target Daily Water Volume
                  </label>
                  <span className="small theme-text-sub d-block mb-1">
                    Select your desired water intake volume for the day.
                  </span>
                  <AccentOptionPicker
                    id="dailyWaterTargetSelect"
                    options={VOLUME_OPTIONS}
                    value={targetGoal}
                    onChange={setTargetGoal}
                  />
                </div>

                <div className="mb-4">
                  <label className="small fw-bold theme-text-title mb-1">
                    Reminder Schedules (AM / PM)
                  </label>
                  <span className="small theme-text-sub d-block mb-2">
                    Receive automated screen notifications throughout the day (Optional).
                  </span>

                  <div
                    id="scheduleList"
                    className="d-flex flex-wrap gap-2 mb-3 align-items-center"
                  >
                    {scheduledTimes.map((t, index) => (
                      <div
                        key={t}
                        className="badge theme-badge border d-flex align-items-center gap-2 px-3 py-2 rounded-pill shadow-sm"
                      >
                        <i className="bi bi-alarm" style={{ color: 'var(--accent-color)' }}></i>
                        <span>{t}</span>
                        <button
                          type="button"
                          className="btn btn-sm btn-link text-danger p-0 ms-1"
                          onClick={() => handleRemoveReminderTime(index)}
                        >
                          <i className="bi bi-x-circle-fill"></i>
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="d-flex align-items-center gap-2" style={{ maxWidth: '300px' }}>
                    <AccentOptionPicker
                      id="timeSelectAMPM"
                      options={timePickerOptions}
                      value={selectedTimeToAdd}
                      onChange={setSelectedTimeToAdd}
                    />
                    <button
                      className="btn btn-outline-secondary px-3 py-1 align-self-start d-flex align-items-center justify-content-center flex-shrink-0"
                      type="button"
                      style={{
                        borderColor: 'rgba(255,255,255,0.2)',
                        color: 'var(--accent-color)',
                        fontWeight: 'bold',
                        height: '38px',
                      }}
                      onClick={handleAddReminderTime}
                    >
                      Add
                    </button>
                  </div>
                </div>

                <div className="mb-4" style={{ maxWidth: '300px' }}>
                  <label className="small fw-bold theme-text-title mb-1">
                    Check-in Closing Time
                  </label>
                  <span className="small theme-text-sub d-block mb-1">
                    Set the final time of the day to log your total water intake (Optional).
                  </span>
                  <AccentOptionPicker
                    id="dailyCheckSelect"
                    options={checkinPickerOptions}
                    value={checkinTime}
                    onChange={setCheckinTime}
                    placeholder="Select closing time..."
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
            id="hydrationIntakeContainer"
            className="card rounded-4 shadow-lg border-secondary theme-card p-4 mb-3"
          >
            <div className="d-flex align-items-center justify-content-between gap-2 mb-3">
              <h5 className="fw-bold theme-text-title mb-0">
                <i className="bi bi-plus-circle me-2" style={{ color: 'var(--accent-color)' }}></i>
                Log Daily Water Intake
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
            <div className="row g-2 align-items-center justify-content-center">
              <div className="col-md-8">
                <label className="small fw-bold theme-text-title mb-1">Daily water amount</label>
                <div className="d-flex align-items-center gap-2">
                  <AccentOptionPicker
                    id="waterLogInput"
                    options={VOLUME_OPTIONS}
                    value={waterLogSelection}
                    onChange={setWaterLogSelection}
                  />
                  <button
                    className="btn fw-bold px-4 flex-shrink-0"
                    type="button"
                    style={{ backgroundColor: 'var(--accent-color)', color: '#111', height: '38px' }}
                    onClick={handleLogWaterIntake}
                  >
                    Save
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {showActiveDashboard && (
          <>
            <div
              id="hydrationDashboardView"
              className="card rounded-4 shadow-lg border-secondary theme-card p-4 mb-3"
            >
              <div className="d-flex align-items-center justify-content-between gap-2 mb-3">
                <h5 className="fw-bold theme-text-title mb-0">
                  <i
                    className="bi bi-graph-up-arrow me-2"
                    style={{ color: 'var(--accent-color)' }}
                  ></i>
                  Today&apos;s Hydration Progress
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
                <div className="d-flex justify-content-between align-items-center mb-2">
                  <span className="small theme-text-sub fw-bold">
                    Consumed:{' '}
                    <span id="consumedDisplay" className="theme-text-title">
                      {consumedNumeric.toFixed(1)} L
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm btn-link text-decoration-underline p-0 ms-2"
                      style={{ color: 'var(--accent-color)', fontSize: '0.85rem' }}
                      onClick={handleEnableEditConsumed}
                    >
                      Edit
                    </button>
                  </span>
                  <span className="small theme-text-sub fw-bold">
                    Target Goal:{' '}
                    <span id="targetGoalDisplay" className="theme-text-title">
                      {targetGoal}
                    </span>
                  </span>
                </div>

                {editingConsumed && (
                  <div
                    id="editConsumedContainer"
                    className="d-flex align-items-center gap-2 mb-3"
                    style={{ maxWidth: '280px' }}
                  >
                    <AccentOptionPicker
                      id="editConsumedInput"
                      options={VOLUME_OPTIONS}
                      value={editConsumedSelection}
                      onChange={setEditConsumedSelection}
                      compact
                    />
                    <button
                      className="btn btn-sm fw-bold px-3 flex-shrink-0"
                      type="button"
                      style={{ backgroundColor: 'var(--accent-color)', color: '#111', height: '31px' }}
                      onClick={handleSaveEditedConsumed}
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
                    id="hydrationProgressBar"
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
                    id="hydrationPercentageText"
                    className="small fw-bold"
                    style={{ color: 'var(--accent-color)' }}
                  >
                    {percentage}% of daily goal reached
                  </span>
                </div>
              </div>
            </div>

            <div
              id="hydrationHistoryView"
              className="card rounded-4 shadow-lg border-secondary theme-card p-4 mb-3"
            >
              <div className="d-flex align-items-center justify-content-between mb-3">
                <h5 className="fw-bold theme-text-title mb-0">
                  <i className="bi bi-graph-up me-2" style={{ color: 'var(--accent-color)' }}></i>
                  7-Day Hydration Trend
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
                    <span>5L</span>
                    <span>4L</span>
                    <span>3L</span>
                    <span>2L</span>
                    <span>1L</span>
                    <span>0L</span>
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
                      ref={trendSvgRef}
                      id="trendSvgCanvas"
                      className="position-absolute w-100 h-100 top-0 start-0"
                      style={{ zIndex: 2 }}
                      viewBox="0 0 700 240"
                      preserveAspectRatio="none"
                    >
                      <polyline
                        id="trendPolyline"
                        fill="none"
                        stroke="var(--accent-color)"
                        strokeWidth="3"
                        points={trendData.polylineStr}
                      />
                      <g id="trendDynamicElements">
                        {trendData.dayPoints.map((pt) => (
                          <g key={pt.index}>
                            {pt.showLabel && (
                              <text
                                x={pt.xCoord}
                                y="225"
                                fill={pt.labelColor}
                                fontSize={trendData.isTrendNarrow ? '10' : '12'}
                                fontWeight="bold"
                                textAnchor="middle"
                                transform={`translate(${pt.xCoord}, 0) scale(${trendData.trendScaleX}, 1) translate(${-pt.xCoord}, 0)`}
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
                                  transform={`translate(${pt.marker.textX}, 0) scale(${trendData.trendScaleX}, 1) translate(${-pt.marker.textX}, 0)`}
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
                    <strong>Hydration Trend:</strong> This chart plots your recorded water intake
                    volume over the past 7 days on a continuous timeline. Data points are populated
                    directly from your daily logs and check-ins, tracking consistency against a
                    5-liter maximum scale to help monitor daily fluid goals.
                  </p>
                </div>

                <div className="mt-4 text-center">
                  <p className="small theme-text-sub mb-1">
                    7-day average consumption:{' '}
                    <strong className="theme-text-title" id="avgConsumptionText">
                      {trendData.avg} L
                    </strong>
                  </p>
                  <div
                    id="motivationMessage"
                    className="small fw-bold px-3 py-2 rounded-3 mt-2"
                    style={{
                      backgroundColor: 'rgba(212, 175, 55, 0.12)',
                      color: 'var(--accent-color)',
                    }}
                  >
                    <i className={`bi ${motivationInfo.icon} me-1`}></i> {motivationInfo.text}
                  </div>
                </div>
              </div>
            </div>

            <div
              id="waterHistoryManagementContainer"
              className="card rounded-4 shadow-lg border-secondary theme-card p-4 mb-0"
            >
              <div className="d-flex align-items-center justify-content-between mb-3">
                <h5 className="fw-bold theme-text-title mb-0">
                  <i
                    className="bi bi-calendar2-week me-2"
                    style={{ color: 'var(--accent-color)' }}
                  ></i>
                  Historical Hydration Logs &amp; Management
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
                <div id="waterLogsListSection" className="pt-2">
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
                      id="waterAddPastLogSection"
                      className="pt-2 pb-3 border-top border-secondary mb-3"
                    >
                      <h6 className="fw-bold mb-2 pt-2" style={{ color: 'var(--accent-color)' }}>
                        Add Missing Hydration Log
                      </h6>
                      <p className="small theme-text-sub mb-3">
                        Select a date and insert past water data (only one entry per day is allowed):
                      </p>
                      <div className="row g-3 mb-3">
                        <div className="col-md-6">
                          <label className="small theme-text-sub mb-1">Date</label>
                          <AccentOptionPicker
                            id="addPastWaterDate"
                            options={[]}
                            value={pastDate}
                            onChange={setPastDate}
                            isDate
                            compact
                          />
                        </div>
                        <div className="col-md-6">
                          <label className="small theme-text-sub mb-1">Water Volume</label>
                          <AccentOptionPicker
                            id="addPastWaterVolume"
                            options={VOLUME_OPTIONS}
                            value={pastVolumeSelection}
                            onChange={setPastVolumeSelection}
                            compact
                          />
                        </div>
                      </div>
                      <div className="text-center d-flex justify-content-center gap-2">
                        <button
                          type="button"
                          className="btn btn-sm px-4 py-2 fw-bold rounded-pill shadow"
                          style={{ backgroundColor: 'var(--accent-color)', color: '#111' }}
                          onClick={handleSaveNewPastWaterLog}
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
                    Select a date below to load and edit the hydration metrics recorded on that
                    specific day:
                  </p>
                  <div id="waterLoggedDatesContainer" className="d-flex flex-column gap-2 mb-3">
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
                                {Number(entry.volume || 0).toFixed(1)} L
                              </span>
                            </button>

                            {isExpanded && (
                              <div className="water-inline-edit-form pt-3 pb-2 px-3 border border-secondary rounded-3 theme-box-toggle mt-1 mb-2">
                                <div className="d-flex justify-content-between align-items-center mb-3">
                                  <h6
                                    className="fw-bold mb-0"
                                    style={{ color: 'var(--accent-color)' }}
                                  >
                                    Editing Hydration Log for:{' '}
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
                                  <div className="col-12">
                                    <label className="small theme-text-sub mb-1">
                                      Water Volume
                                    </label>
                                    <AccentOptionPicker
                                      options={VOLUME_OPTIONS}
                                      value={inlineVolumeSelection}
                                      onChange={setInlineVolumeSelection}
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
                    ⏰ <strong>Check-in Closing Time:</strong> Your hydration tracking for today is
                    closing. Please log your final total water consumption:
                  </p>
                  <div className="mb-3">
                    <label className="small fw-bold theme-text-title mb-1">
                      Total Water Consumed
                    </label>
                    <AccentOptionPicker
                      id="modalCheckWaterVolume"
                      options={VOLUME_OPTIONS}
                      value={modalCheckVolume}
                      onChange={setModalCheckVolume}
                      compact
                    />
                  </div>
                </>
              )}
              {modalMode === 'delete' && (
                <p className="small theme-text-sub mb-3">
                  Are you sure you want to delete the hydration log for{' '}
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