import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from 'bootstrap';

const API_BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');

const BODY_METRICS_KEYS = [
  'Weight',
  'Height',
  'Neck',
  'Shoulders',
  'Chest',
  'Abdomen',
  'RightBicep',
  'LeftBicep',
  'RightForearm',
  'LeftForearm',
  'Glutes',
  'RightThigh',
  'LeftThigh',
  'RightCalf',
  'LeftCalf',
];

const TRUNK_OPTIONS = [
  { value: 'Abdomen', label: 'Abdomen' },
  { value: 'Chest', label: 'Chest' },
  { value: 'Shoulders', label: 'Shoulders' },
  { value: 'Neck', label: 'Neck' },
];

const ARMS_OPTIONS = [
  { value: 'RightBicep', label: 'Right Bicep' },
  { value: 'LeftBicep', label: 'Left Bicep' },
  { value: 'RightForearm', label: 'Right Forearm' },
  { value: 'LeftForearm', label: 'Left Forearm' },
];

const LEGS_OPTIONS = [
  { value: 'Glutes', label: 'Glutes' },
  { value: 'RightThigh', label: 'Right Thigh' },
  { value: 'LeftThigh', label: 'Left Thigh' },
  { value: 'RightCalf', label: 'Right Calf' },
  { value: 'LeftCalf', label: 'Left Calf' },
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

function createEmptyFormState(latestWeight = '', latestHeight = '') {
  return {
    Weight: latestWeight !== '' && latestWeight > 0 ? String(latestWeight) : '',
    Height: latestHeight !== '' && latestHeight > 0 ? String(latestHeight) : '',
    Neck: '',
    Shoulders: '',
    Chest: '',
    Abdomen: '',
    RightBicep: '',
    LeftBicep: '',
    RightForearm: '',
    LeftForearm: '',
    Glutes: '',
    RightThigh: '',
    LeftThigh: '',
    RightCalf: '',
    LeftCalf: '',
  };
}

function safeParseJson(key, fallback) {
  if (!isLocalTestMode()) return fallback;
  try {
    const raw = readPersistenceValue(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function getLatestWeightAndHeight(history) {
  if (!Array.isArray(history) || history.length === 0) {
    return { weight: '', height: '' };
  }
  let weight = '';
  let height = '';

  for (let i = history.length - 1; i >= 0; i -= 1) {
    const item = history[i];
    if (weight === '' && Number(item.Weight) > 0) {
      weight = Number(item.Weight);
    }
    if (height === '' && Number(item.Height) > 0) {
      height = Number(item.Height);
    }
    if (weight !== '' && height !== '') break;
  }

  return { weight, height };
}

function buildChartData(history, metricKey, unit, viewportWidth) {
  const validEntries = (history || []).filter(
    (item) => item[metricKey] && Number(item[metricKey]) > 0
  );

  if (validEntries.length === 0) {
    return {
      hasData: false,
      yLabels: ['--', '--', '--', '--'],
      pointsString: '',
      plotPoints: [],
      isNarrow: viewportWidth < 460,
    };
  }

  const svgWidth = 700;
  const actualWidth = viewportWidth > 0 ? Math.min(viewportWidth - 64, svgWidth) : svgWidth;
  const xScaleFactor = svgWidth / Math.max(200, actualWidth);
  const isNarrow = actualWidth < 460;

  const values = validEntries.map((e) => Number(e[metricKey]));
  let minVal = Math.floor(Math.min(...values) * 0.9);
  let maxVal = Math.ceil(Math.max(...values) * 1.1);
  if (minVal === maxVal) {
    minVal = 0;
    maxVal = maxVal * 1.2 || 100;
  }

  const yLabels = [
    maxVal.toFixed(0),
    (maxVal - (maxVal - minVal) * 0.33).toFixed(0),
    (maxVal - (maxVal - minVal) * 0.66).toFixed(0),
    minVal.toFixed(0),
  ];

  const padX = isNarrow ? 36 * xScaleFactor : 50;
  const usableWidth = Math.max(100, svgWidth - padX * 2);
  const totalPoints = validEntries.length;
  const xStep = totalPoints > 1 ? usableWidth / (totalPoints - 1) : 0;
  let pointsString = '';

  const plotPoints = validEntries.map((entry, idx) => {
    const x = totalPoints === 1 ? svgWidth / 2 : padX + idx * xStep;
    const val = Number(entry[metricKey]);
    const y = Math.round(180 - ((val - minVal) / (maxVal - minVal)) * 180);
    pointsString += `${x},${y} `;

    const showDate =
      !isNarrow || totalPoints <= 4 || idx === 0 || idx === totalPoints - 1 || idx % 2 === 0;
    const dParts = String(entry.date || '').split('-');
    const dateLabel = dParts.length >= 3 ? `${dParts[1]}/${dParts[2]}` : entry.date;

    return {
      x,
      y: Math.max(14, y - 10),
      rawY: y,
      label: `${val}${unit}`,
      dateLabel,
      showDate,
      isLast: idx === validEntries.length - 1,
      xScaleFactor,
    };
  });

  return {
    hasData: true,
    yLabels,
    pointsString: pointsString.trim(),
    plotPoints,
    isNarrow,
  };
}

function AccentOptionPicker({
  id,
  options,
  value,
  onChange,
  placeholder = '',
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

  const selectedOption = options.find((opt) => String(opt.value) === String(value));
  const displayLabel = selectedOption ? selectedOption.label : value || placeholder;

  return (
    <div ref={pickerRef} className="position-relative flex-grow-1">
      <button
        id={id}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={`form-select border-secondary text-start d-flex align-items-center justify-content-between w-100 ${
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

export default function BodyPage() {
  const localMode = isLocalTestMode();
  const initialHistory = useMemo(() => safeParseJson('body_metrics_history', []), []);
  const initialWH = useMemo(() => getLatestWeightAndHeight(initialHistory), [initialHistory]);

  const [isConfigured, setIsConfigured] = useState(() =>
    localMode ? readPersistenceValue('body_configured') === 'true' : false
  );
  const [hubOptIn, setHubOptIn] = useState(() => {
    if (!localMode) return false;
    if (readPersistenceValue('body_configured') !== 'true') return false;
    return readPersistenceValue('body_hub_optin') !== 'false';
  });
  const [configOpen, setConfigOpen] = useState(false);

  const [history, setHistory] = useState(initialHistory);
  const [configForm, setConfigForm] = useState(() =>
    createEmptyFormState(initialWH.weight, initialWH.height)
  );

  const [trunkMetric, setTrunkMetric] = useState('Abdomen');
  const [armsMetric, setArmsMetric] = useState('RightBicep');
  const [legsMetric, setLegsMetric] = useState('Glutes');

  const [historyListOpen, setHistoryListOpen] = useState(false);
  const [addLogFormOpen, setAddLogFormOpen] = useState(false);
  const [newLogDate, setNewLogDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [newLogForm, setNewLogForm] = useState(() =>
    createEmptyFormState(initialWH.weight, initialWH.height)
  );

  const [editingDate, setEditingDate] = useState(null);
  const [editForm, setEditForm] = useState(() => createEmptyFormState());

  const [modalTitle, setModalTitle] = useState('Body in Progress');
  const [modalMessage, setModalMessage] = useState('');
  const [pendingDeleteDate, setPendingDeleteDate] = useState(null);

  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1024
  );

  const bipModalRef = useRef(null);

  const recordBodyInteraction = useCallback(
    (eventType, details = {}) => {
      const entry = {
        id: Date.now() + Math.random(),
        type: eventType,
        details,
        created_at: new Date().toISOString(),
      };
      if (localMode) {
        try {
          const prev = JSON.parse(readPersistenceValue('body_interactions') || '[]');
          const next = Array.isArray(prev) ? [entry, ...prev].slice(0, 500) : [entry];
          writePersistenceValue('body_interactions', JSON.stringify(next));
        } catch {
        }
        return;
      }

      fetch(buildApiUrl('/api/body/interactions'), {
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

  const persistBodyStateToNeon = useCallback(
    (payload) => {
      if (localMode) return;
      fetch(buildApiUrl('/api/body/state'), {
        method: 'PUT',
        credentials: 'include',
        headers: getAuthHeaders(true),
        body: JSON.stringify(payload),
      }).catch(() => {});
    },
    [localMode]
  );

  useEffect(() => {
    if (localMode) {
      const configured = readPersistenceValue('body_configured') === 'true';
      const optedIn = readPersistenceValue('body_hub_optin') === 'true';
      if (!configured && !optedIn) {
        writePersistenceValue('body_hub_optin', 'false');
      }
      return;
    }

    fetch(buildApiUrl('/api/body/state'), {
      method: 'GET',
      credentials: 'include',
      headers: getAuthHeaders(false),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data || typeof data !== 'object') return;
        const resolved = data.state || data;
        const serverHistory = Array.isArray(resolved.history)
          ? resolved.history
          : Array.isArray(data.history)
          ? data.history
          : null;
        if (serverHistory) {
          const sorted = [...serverHistory].sort(
            (a, b) => new Date(a.date) - new Date(b.date)
          );
          setHistory(sorted);
        }
        if (typeof resolved.isConfigured === 'boolean') {
          setIsConfigured(resolved.isConfigured);
        }
        if (typeof resolved.hubOptIn === 'boolean') {
          setHubOptIn(resolved.hubOptIn);
        }
        if (resolved.trunkMetric) setTrunkMetric(resolved.trunkMetric);
        if (resolved.armsMetric) setArmsMetric(resolved.armsMetric);
        if (resolved.legsMetric) setLegsMetric(resolved.legsMetric);
      })
      .catch(() => {});
  }, [localMode]);

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);

    const onClick = (e) => {
      const targetEl = e.target.closest('button, a, [role="button"], input[type="checkbox"]');
      if (!targetEl) return;
      const label =
        targetEl.getAttribute('aria-label') ||
        targetEl.getAttribute('title') ||
        targetEl.id ||
        (targetEl.textContent || '').trim().slice(0, 60);
      recordBodyInteraction('click', {
        element_id: targetEl.id || '',
        label,
      });
    };

    document.addEventListener('click', onClick);
    return () => {
      window.removeEventListener('resize', onResize);
      document.removeEventListener('click', onClick);
    };
  }, [recordBodyInteraction]);

  const showBipModal = useCallback((title, message, deleteDate = null) => {
    setModalTitle(title);
    setModalMessage(message);
    setPendingDeleteDate(deleteDate);
    if (bipModalRef.current) {
      Modal.getOrCreateInstance(bipModalRef.current).show();
    }
  }, []);

  const hideBipModal = useCallback(() => {
    if (bipModalRef.current) {
      const inst = Modal.getInstance(bipModalRef.current);
      if (inst) inst.hide();
    }
  }, []);

  const handleToggleHubOptIn = (checked) => {
    setHubOptIn(checked);
    setConfigOpen(checked);
    recordBodyInteraction('toggle_hub_opt_in', { enabled: checked });

    if (!checked) {
      setIsConfigured(false);
      setHistoryListOpen(false);
      setAddLogFormOpen(false);
      setEditingDate(null);
      if (localMode) {
        writePersistenceValue('body_hub_optin', 'false');
        writePersistenceValue('body_configured', 'false');
      } else {
        persistBodyStateToNeon({
          hubOptIn: false,
          isConfigured: false,
          history,
        });
      }
    } else {
      const { weight, height } = getLatestWeightAndHeight(history);
      setConfigForm((prev) => ({
        ...prev,
        Weight: prev.Weight || (weight !== '' ? String(weight) : ''),
        Height: prev.Height || (height !== '' ? String(height) : ''),
      }));
      if (localMode) {
        writePersistenceValue('body_hub_optin', 'true');
      } else {
        persistBodyStateToNeon({
          hubOptIn: true,
          isConfigured,
          history,
        });
      }
    }
  };

  const handleOpenConfigurationHub = () => {
    const { weight, height } = getLatestWeightAndHeight(history);
    const nextForm = createEmptyFormState(weight, height);
    if (history.length > 0) {
      const latest = history[history.length - 1];
      BODY_METRICS_KEYS.forEach((key) => {
        if (key === 'Weight' || key === 'Height') {
          if (latest[key] && Number(latest[key]) > 0) {
            nextForm[key] = String(latest[key]);
          }
        } else {
          nextForm[key] = latest[key] ? String(latest[key]) : '';
        }
      });
    }
    setConfigForm(nextForm);
    setIsConfigured(false);
    setHubOptIn(true);
    setConfigOpen(true);
    recordBodyInteraction('open_configuration_hub');
    if (localMode) {
      writePersistenceValue('body_hub_optin', 'true');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveConfiguration = () => {
    const todayDate = new Date().toISOString().split('T')[0];
    const nextHistory = [...history];
    const { weight: previousWeight, height: previousHeight } =
      getLatestWeightAndHeight(nextHistory);

    const inputWeight = parseFloat(configForm.Weight);
    const inputHeight = parseFloat(configForm.Height);

    const finalWeight =
      !Number.isNaN(inputWeight) && inputWeight > 0
        ? inputWeight
        : previousWeight !== ''
        ? previousWeight
        : 0;
    const finalHeight =
      !Number.isNaN(inputHeight) && inputHeight > 0
        ? inputHeight
        : previousHeight !== ''
        ? previousHeight
        : 0;

    const entry = {
      date: todayDate,
      Weight: finalWeight,
      Height: finalHeight,
      Neck: parseFloat(configForm.Neck) || 0,
      Shoulders: parseFloat(configForm.Shoulders) || 0,
      Chest: parseFloat(configForm.Chest) || 0,
      Abdomen: parseFloat(configForm.Abdomen) || 0,
      RightBicep: parseFloat(configForm.RightBicep) || 0,
      LeftBicep: parseFloat(configForm.LeftBicep) || 0,
      RightForearm: parseFloat(configForm.RightForearm) || 0,
      LeftForearm: parseFloat(configForm.LeftForearm) || 0,
      Glutes: parseFloat(configForm.Glutes) || 0,
      RightThigh: parseFloat(configForm.RightThigh) || 0,
      LeftThigh: parseFloat(configForm.LeftThigh) || 0,
      RightCalf: parseFloat(configForm.RightCalf) || 0,
      LeftCalf: parseFloat(configForm.LeftCalf) || 0,
    };

    const existingIndex = nextHistory.findIndex((item) => item.date === todayDate);
    if (existingIndex >= 0) {
      const existing = nextHistory[existingIndex];
      Object.keys(entry).forEach((key) => {
        if (entry[key] === 0 && existing[key] && key !== 'Weight' && key !== 'Height') {
          entry[key] = existing[key];
        }
      });
      nextHistory[existingIndex] = entry;
    } else {
      nextHistory.push(entry);
    }

    nextHistory.sort((a, b) => new Date(a.date) - new Date(b.date));

    if (localMode) {
      writePersistenceValue('body_metrics_history', JSON.stringify(nextHistory));
      writePersistenceValue('body_configured', 'true');
      writePersistenceValue('body_hub_optin', 'true');
    } else {
      persistBodyStateToNeon({
        history: nextHistory,
        isConfigured: true,
        hubOptIn: true,
        trunkMetric,
        armsMetric,
        legsMetric,
      });
      fetch(buildApiUrl('/api/body/logs'), {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(true),
        body: JSON.stringify(entry),
      }).catch(() => {});
    }

    recordBodyInteraction('save_body_configuration', { date: todayDate, weight: finalWeight });
    setHistory(nextHistory);
    setIsConfigured(true);
    setHubOptIn(true);
    setConfigOpen(false);
  };

  const handleToggleAddPastLogForm = () => {
    setAddLogFormOpen((prev) => {
      const next = !prev;
      if (next) {
        const { weight, height } = getLatestWeightAndHeight(history);
        setNewLogDate(new Date().toISOString().split('T')[0]);
        setNewLogForm(createEmptyFormState(weight, height));
      }
      recordBodyInteraction('toggle_add_past_log', { open: next });
      return next;
    });
    setEditingDate(null);
  };

  const handleSaveNewPastBodyLog = () => {
    if (!newLogDate) {
      showBipModal('Error', 'Please select a valid date.');
      return;
    }

    const exists = history.some((item) => item.date === newLogDate);
    if (exists) {
      showBipModal(
        'Notice',
        'A body log for this date already exists. Please use View & Edit Past Logs to modify it.'
      );
      return;
    }

    const { weight: previousWeight, height: previousHeight } = getLatestWeightAndHeight(history);

    const inputWeight = parseFloat(newLogForm.Weight);
    const inputHeight = parseFloat(newLogForm.Height);

    const finalWeight =
      !Number.isNaN(inputWeight) && inputWeight > 0
        ? inputWeight
        : previousWeight !== ''
        ? previousWeight
        : 0;
    const finalHeight =
      !Number.isNaN(inputHeight) && inputHeight > 0
        ? inputHeight
        : previousHeight !== ''
        ? previousHeight
        : 0;

    const entry = {
      date: newLogDate,
      Weight: finalWeight,
      Height: finalHeight,
      Neck: parseFloat(newLogForm.Neck) || 0,
      Shoulders: parseFloat(newLogForm.Shoulders) || 0,
      Chest: parseFloat(newLogForm.Chest) || 0,
      Abdomen: parseFloat(newLogForm.Abdomen) || 0,
      RightBicep: parseFloat(newLogForm.RightBicep) || 0,
      LeftBicep: parseFloat(newLogForm.LeftBicep) || 0,
      RightForearm: parseFloat(newLogForm.RightForearm) || 0,
      LeftForearm: parseFloat(newLogForm.LeftForearm) || 0,
      Glutes: parseFloat(newLogForm.Glutes) || 0,
      RightThigh: parseFloat(newLogForm.RightThigh) || 0,
      LeftThigh: parseFloat(newLogForm.LeftThigh) || 0,
      RightCalf: parseFloat(newLogForm.RightCalf) || 0,
      LeftCalf: parseFloat(newLogForm.LeftCalf) || 0,
    };

    const nextHistory = [...history, entry].sort(
      (a, b) => new Date(a.date) - new Date(b.date)
    );

    if (localMode) {
      writePersistenceValue('body_metrics_history', JSON.stringify(nextHistory));
    } else {
      persistBodyStateToNeon({
        history: nextHistory,
        isConfigured: true,
        hubOptIn: true,
        trunkMetric,
        armsMetric,
        legsMetric,
      });
      fetch(buildApiUrl('/api/body/logs'), {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(true),
        body: JSON.stringify(entry),
      }).catch(() => {});
    }

    recordBodyInteraction('create_body_log', { date: newLogDate, weight: finalWeight });
    setHistory(nextHistory);
    setAddLogFormOpen(false);
  };

  const handleToggleInlineEdit = (dateStr) => {
    if (editingDate === dateStr) {
      setEditingDate(null);
      return;
    }
    const found = history.find((item) => item.date === dateStr);
    if (!found) return;

    const { weight, height } = getLatestWeightAndHeight(history);
    const nextEditForm = createEmptyFormState(weight, height);
    BODY_METRICS_KEYS.forEach((key) => {
      if (key === 'Weight' || key === 'Height') {
        nextEditForm[key] = found[key]
          ? String(found[key])
          : nextEditForm[key];
      } else {
        nextEditForm[key] = found[key] ? String(found[key]) : '';
      }
    });
    setEditForm(nextEditForm);
    setEditingDate(dateStr);
    recordBodyInteraction('open_edit_body_log', { date: dateStr });
  };

  const handleSaveInlineLogEntry = (dateStr) => {
    const idx = history.findIndex((item) => item.date === dateStr);
    if (idx < 0) return;

    const updatedEntry = {
      date: dateStr,
      Weight: parseFloat(editForm.Weight) || 0,
      Height: parseFloat(editForm.Height) || 0,
      Neck: parseFloat(editForm.Neck) || 0,
      Shoulders: parseFloat(editForm.Shoulders) || 0,
      Chest: parseFloat(editForm.Chest) || 0,
      Abdomen: parseFloat(editForm.Abdomen) || 0,
      RightBicep: parseFloat(editForm.RightBicep) || 0,
      LeftBicep: parseFloat(editForm.LeftBicep) || 0,
      RightForearm: parseFloat(editForm.RightForearm) || 0,
      LeftForearm: parseFloat(editForm.LeftForearm) || 0,
      Glutes: parseFloat(editForm.Glutes) || 0,
      RightThigh: parseFloat(editForm.RightThigh) || 0,
      LeftThigh: parseFloat(editForm.LeftThigh) || 0,
      RightCalf: parseFloat(editForm.RightCalf) || 0,
      LeftCalf: parseFloat(editForm.LeftCalf) || 0,
    };

    const nextHistory = [...history];
    nextHistory[idx] = updatedEntry;

    if (localMode) {
      writePersistenceValue('body_metrics_history', JSON.stringify(nextHistory));
    } else {
      persistBodyStateToNeon({
        history: nextHistory,
        isConfigured: true,
        hubOptIn: true,
        trunkMetric,
        armsMetric,
        legsMetric,
      });
      fetch(buildApiUrl(`/api/body/logs/${encodeURIComponent(dateStr)}`), {
        method: 'PATCH',
        credentials: 'include',
        headers: getAuthHeaders(true),
        body: JSON.stringify(updatedEntry),
      }).catch(() => {});
    }

    recordBodyInteraction('update_body_log', { date: dateStr });
    setHistory(nextHistory);
    setEditingDate(null);
  };

  const handleConfirmDeleteLog = () => {
    if (!pendingDeleteDate) return;
    const targetDate = pendingDeleteDate;
    const nextHistory = history.filter((item) => item.date !== targetDate);

    if (localMode) {
      writePersistenceValue('body_metrics_history', JSON.stringify(nextHistory));
    } else {
      persistBodyStateToNeon({
        history: nextHistory,
        isConfigured: true,
        hubOptIn: true,
        trunkMetric,
        armsMetric,
        legsMetric,
      });
      fetch(buildApiUrl(`/api/body/logs/${encodeURIComponent(targetDate)}`), {
        method: 'DELETE',
        credentials: 'include',
        headers: getAuthHeaders(true),
      }).catch(() => {});
    }

    recordBodyInteraction('delete_body_log', { date: targetDate });
    setHistory(nextHistory);
    if (editingDate === targetDate) {
      setEditingDate(null);
    }
    setPendingDeleteDate(null);
    hideBipModal();
  };

  const hasOverviewData = isConfigured && hubOptIn && !configOpen && history.length > 0;

  const bmiSummary = useMemo(() => {
    const { weight, height } = getLatestWeightAndHeight(history);
    if (history.length === 0 || (!weight && !height)) {
      return {
        currentWeightText: '0 kg',
        idealWeightRangeText: '--',
        progressPct: 0,
        statusText: 'BMI Status: --',
      };
    }

    const currentW = weight || 0;
    const currentH = height || 0;

    if (currentH > 0 && currentW > 0) {
      const bmi = currentW / (currentH * currentH);
      const minIdealW = (18.5 * currentH * currentH).toFixed(1);
      const maxIdealW = (24.9 * currentH * currentH).toFixed(1);

      let progressPct = Math.round((currentW / parseFloat(maxIdealW)) * 100);
      if (progressPct > 100) progressPct = 100;

      let status = 'Normal Weight';
      if (bmi < 18.5) status = 'Underweight';
      else if (bmi >= 25 && bmi < 30) status = 'Overweight';
      else if (bmi >= 30) status = 'Obese';

      return {
        currentWeightText: `${currentW} kg`,
        idealWeightRangeText: `${minIdealW} kg - ${maxIdealW} kg`,
        progressPct,
        statusText: `BMI: ${bmi.toFixed(1)} (${status}) - Ideal target range calculated`,
      };
    }

    return {
      currentWeightText: `${currentW} kg`,
      idealWeightRangeText: 'Set height to calculate',
      progressPct: 0,
      statusText: 'Please provide height to compute BMI & ideal weight range.',
    };
  }, [history]);

  const weightChart = useMemo(
    () => buildChartData(history, 'Weight', 'kg', viewportWidth),
    [history, viewportWidth]
  );
  const trunkChart = useMemo(
    () => buildChartData(history, trunkMetric, 'cm', viewportWidth),
    [history, trunkMetric, viewportWidth]
  );
  const armsChart = useMemo(
    () => buildChartData(history, armsMetric, 'cm', viewportWidth),
    [history, armsMetric, viewportWidth]
  );
  const legsChart = useMemo(
    () => buildChartData(history, legsMetric, 'cm', viewportWidth),
    [history, legsMetric, viewportWidth]
  );

  const reversedHistory = useMemo(
    () => [...history].sort((a, b) => new Date(b.date) - new Date(a.date)),
    [history]
  );

  const renderSvgChart = (chartData, svgId) => (
    <div className="d-flex" style={{ height: '220px' }}>
      <div
        className="d-flex flex-column justify-content-between text-end pe-2 theme-text-sub small fw-bold text-light-adapt"
        style={{
          width: '50px',
          fontSize: '0.75rem',
          height: '180px',
          borderRight: '1px solid rgba(255,255,255,0.2)',
        }}
      >
        {chartData.yLabels.map((lbl, idx) => (
          <span key={idx}>{lbl}</span>
        ))}
      </div>
      <div className="position-relative flex-grow-1" style={{ height: '220px' }}>
        <div
          className="position-absolute w-100 d-flex flex-column justify-content-between top-0 start-0"
          style={{ height: '180px', pointerEvents: 'none', opacity: 0.15 }}
        >
          <div style={{ borderBottom: '1px dashed currentColor', width: '100%' }}></div>
          <div style={{ borderBottom: '1px dashed currentColor', width: '100%' }}></div>
          <div style={{ borderBottom: '1px dashed currentColor', width: '100%' }}></div>
          <div style={{ borderBottom: '1px dashed currentColor', width: '100%' }}></div>
          <div style={{ borderBottom: '1px solid currentColor', width: '100%' }}></div>
        </div>
        <svg
          id={svgId}
          className="position-absolute w-100 h-100 top-0 start-0"
          style={{ zIndex: 2 }}
          viewBox="0 0 700 220"
          preserveAspectRatio="none"
        >
          {chartData.hasData && (
            <>
              <polyline
                fill="none"
                stroke="var(--accent-color)"
                strokeWidth="3"
                points={chartData.pointsString}
              />
              <g>
                {chartData.plotPoints.map((pt, idx) => (
                  <g key={idx}>
                    <circle
                      cx={pt.x}
                      cy={pt.rawY}
                      r={chartData.isNarrow ? '4.5' : '5'}
                      fill="var(--accent-color)"
                    />
                    <text
                      x={pt.x}
                      y={pt.y}
                      fill="currentColor"
                      fontSize={chartData.isNarrow ? '10' : '11'}
                      fontWeight="bold"
                      textAnchor="middle"
                      transform={`translate(${pt.x}, 0) scale(${pt.xScaleFactor}, 1) translate(${-pt.x}, 0)`}
                    >
                      {pt.label}
                    </text>
                    {pt.showDate && (
                      <text
                        x={pt.x}
                        y={205}
                        fill={pt.isLast ? 'var(--accent-color)' : '#a0aec0'}
                        fontSize={chartData.isNarrow ? '9.5' : '10'}
                        fontWeight="bold"
                        textAnchor="middle"
                        transform={`translate(${pt.x}, 0) scale(${pt.xScaleFactor}, 1) translate(${-pt.x}, 0)`}
                      >
                        {pt.dateLabel}
                      </text>
                    )}
                  </g>
                ))}
              </g>
            </>
          )}
        </svg>
      </div>
    </div>
  );

  const renderMetricField = (
    label,
    value,
    onChange,
    unit,
    placeholder = '0.0',
    step = '0.1',
    sizeClass = '',
    labelClass = 'small theme-text-sub mb-1 text-light-adapt'
  ) => (
    <div>
      <label className={labelClass}>{label}</label>
      <div className={`input-group ${sizeClass}`}>
        <input
          type="number"
          className="form-control theme-input"
          placeholder={placeholder}
          step={step}
          min="0"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <span className="input-group-text fw-bold theme-addon">{unit}</span>
      </div>
    </div>
  );

  const renderMetricInputsGrid = (formState, setFormState, includeWeightHeight = true) => (
    <>
      <style>{`
        .theme-input {
          background-color: #ffffff;
          color: #111827;
          border-color: #cbd5e1;
          font-weight: 500;
        }
        .theme-input::placeholder {
          color: #64748b;
          opacity: 1;
        }
        .theme-addon {
          background-color: #e2e8f0;
          color: #111827;
          border-color: #cbd5e1;
        }
        [data-bs-theme="dark"] .theme-input,
        .dark-mode .theme-input,
        body.dark .theme-input {
          background-color: #f8fafc;
          color: #0f172a;
          border-color: #64748b;
        }
        [data-bs-theme="dark"] .theme-input::placeholder,
        .dark-mode .theme-input::placeholder,
        body.dark .theme-input::placeholder {
          color: #475569;
          opacity: 1;
        }
        [data-bs-theme="dark"] .theme-addon,
        .dark-mode .theme-addon,
        body.dark .theme-addon {
          background-color: #334155;
          color: #f8fafc;
          border-color: #64748b;
        }
      `}</style>

      {includeWeightHeight && (
        <div className="row g-3 mb-4">
          <div className="col-md-6">
            {renderMetricField(
              'Body Weight',
              formState.Weight,
              (val) => setFormState((prev) => ({ ...prev, Weight: val })),
              'kg',
              '0.0',
              '0.1',
              '',
              'small fw-bold theme-text-title mb-1 text-light-adapt'
            )}
          </div>
          <div className="col-md-6">
            {renderMetricField(
              'Height',
              formState.Height,
              (val) => setFormState((prev) => ({ ...prev, Height: val })),
              'm',
              '1.75',
              '0.01',
              '',
              'small fw-bold theme-text-title mb-1 text-light-adapt'
            )}
          </div>
        </div>
      )}

      <div className="card border-secondary theme-card p-3 mb-3 rounded-3 theme-box-toggle">
        <div className="d-flex justify-content-between align-items-center mb-2">
          <h6 className="fw-bold mb-0" style={{ color: 'var(--accent-color)' }}>
            <i className="bi bi-shield-fill me-2"></i>Trunk &amp; Abdomen
          </h6>
        </div>
        <div className="row g-3">
          {[
            { key: 'Neck', label: 'Neck' },
            { key: 'Shoulders', label: 'Shoulders' },
            { key: 'Chest', label: 'Chest' },
            { key: 'Abdomen', label: 'Abdomen' },
          ].map((item) => (
            <div key={item.key} className="col-md-6">
              {renderMetricField(
                item.label,
                formState[item.key],
                (val) => setFormState((prev) => ({ ...prev, [item.key]: val })),
                'cm',
                '0.0',
                '0.1',
                'input-group-sm'
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="card border-secondary theme-card p-3 mb-3 rounded-3 theme-box-toggle">
        <div className="d-flex justify-content-between align-items-center mb-2">
          <h6 className="fw-bold mb-0" style={{ color: 'var(--accent-color)' }}>
            <i className="bi bi-activity me-2"></i>Upper Limbs (Arms)
          </h6>
        </div>
        <div className="row g-3">
          {[
            { key: 'RightBicep', label: 'Right Bicep' },
            { key: 'LeftBicep', label: 'Left Bicep' },
            { key: 'RightForearm', label: 'Right Forearm' },
            { key: 'LeftForearm', label: 'Left Forearm' },
          ].map((item) => (
            <div key={item.key} className="col-md-6">
              {renderMetricField(
                item.label,
                formState[item.key],
                (val) => setFormState((prev) => ({ ...prev, [item.key]: val })),
                'cm',
                '0.0',
                '0.1',
                'input-group-sm'
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="card border-secondary theme-card p-3 mb-3 rounded-3 theme-box-toggle">
        <div className="d-flex justify-content-between align-items-center mb-2">
          <h6 className="fw-bold mb-0" style={{ color: 'var(--accent-color)' }}>
            <i className="bi bi-lightning-charge-fill me-2"></i>Lower Limbs (Legs &amp; Glutes)
          </h6>
        </div>
        <div className="row g-3">
          {[
            { key: 'Glutes', label: 'Glutes' },
            { key: 'RightThigh', label: 'Right Thigh' },
            { key: 'LeftThigh', label: 'Left Thigh' },
            { key: 'RightCalf', label: 'Right Calf' },
            { key: 'LeftCalf', label: 'Left Calf' },
          ].map((item) => (
            <div key={item.key} className="col-md-6">
              {renderMetricField(
                item.label,
                formState[item.key],
                (val) => setFormState((prev) => ({ ...prev, [item.key]: val })),
                'cm',
                '0.0',
                '0.1',
                'input-group-sm'
              )}
            </div>
          ))}
        </div>
      </div>
    </>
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
            <i className="bi bi-rulers fs-2" style={{ color: 'var(--accent-color)' }}></i>
          </div>
          <h3 className="fw-bold theme-text-title mb-1 text-light-adapt">
            Body Metrics &amp; Measurements
          </h3>
          <p className="small theme-text-sub text-light-adapt">
            Track your physical transformation over time by recording detailed body circumferences,
            height, and weight progression.
          </p>
        </div>

        {(!isConfigured || !hubOptIn || configOpen) && (
          <div
            id="bodyConfigContainer"
            className="card rounded-4 shadow-lg border-secondary theme-card p-4 mb-4"
          >
            <div className="d-flex align-items-center justify-content-between p-3 rounded-3 theme-box-toggle border border-secondary mb-3">
              <div>
                <h6 className="fw-bold mb-1 theme-text-title text-light-adapt">
                  <i className="bi bi-sliders me-2" style={{ color: 'var(--accent-color)' }}></i>
                  Body Metrics Tracking Hub
                </h6>
                <span className="small theme-text-sub text-light-adapt">
                  Enable body measurement logging and historical progression charts.
                </span>
              </div>
              <div className="form-check form-switch fs-4">
                <input
                  className="form-check-input custom-accent-switch"
                  type="checkbox"
                  role="switch"
                  id="bodyHubOptIn"
                  checked={hubOptIn}
                  onChange={(e) => handleToggleHubOptIn(e.target.checked)}
                />
              </div>
            </div>

            {hubOptIn && configOpen && (
              <div id="bodyHubContent" className="pt-2">
                {renderMetricInputsGrid(configForm, setConfigForm, true)}
                <div className="text-center mt-4">
                  <button
                    type="button"
                    className="btn px-5 py-2 fw-bold rounded-pill shadow"
                    onClick={handleSaveConfiguration}
                    style={{ backgroundColor: 'var(--accent-color)', color: '#111' }}
                  >
                    Save Configuration
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {hasOverviewData && (
          <>
            <div
              id="bodyDashboardView"
              className="card rounded-4 shadow-lg border-secondary theme-card p-4 mb-4"
            >
              <div className="d-flex align-items-center justify-content-between gap-2 mb-3">
                <h5 className="fw-bold theme-text-title mb-0 text-light-adapt">
                  <i
                    className="bi bi-speedometer2 me-2"
                    style={{ color: 'var(--accent-color)' }}
                  ></i>
                  BMI &amp; Body Weight Progress
                </h5>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary px-2 px-sm-3 rounded-pill d-inline-flex align-items-center justify-content-center flex-shrink-0"
                  onClick={handleOpenConfigurationHub}
                  style={{
                    borderColor: 'rgba(255,255,255,0.2)',
                    color: 'var(--accent-color)',
                  }}
                  title="Edit Configuration"
                  aria-label="Edit Configuration"
                >
                  <i className="bi bi-gear-fill"></i>
                  <span className="d-none d-sm-inline ms-1">Edit Configuration</span>
                </button>
              </div>

              <div className="mb-0 p-3 rounded-3 theme-box-toggle border border-secondary">
                <div className="d-flex justify-content-between align-items-center mb-2">
                  <span className="small theme-text-sub fw-bold text-light-adapt">
                    Current Weight:{' '}
                    <span id="dashCurrentWeight" className="theme-text-title text-light-adapt">
                      {bmiSummary.currentWeightText}
                    </span>
                  </span>
                  <span className="small theme-text-sub fw-bold text-light-adapt">
                    Ideal Weight Range:{' '}
                    <span id="dashIdealWeightRange" className="theme-text-title text-light-adapt">
                      {bmiSummary.idealWeightRangeText}
                    </span>
                  </span>
                </div>

                <div
                  className="progress mb-3"
                  style={{
                    height: '18px',
                    backgroundColor: 'rgba(255,255,255,0.1)',
                    borderRadius: '9px',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    id="bmiProgressBar"
                    className="progress-bar"
                    role="progressbar"
                    style={{
                      width: `${bmiSummary.progressPct}%`,
                      backgroundColor: 'var(--accent-color)',
                      transition: 'width 0.4s ease',
                    }}
                  ></div>
                </div>
                <div className="text-center mb-3">
                  <span
                    id="bmiStatusText"
                    className="small fw-bold"
                    style={{ color: 'var(--accent-color)' }}
                  >
                    {bmiSummary.statusText}
                  </span>
                </div>

                <div className="mt-2 pt-2 border-top border-secondary mb-3">
                  <p
                    className="mb-0 theme-chart-desc text-light-adapt"
                    style={{ fontSize: '0.75rem', lineHeight: 1.3 }}
                  >
                    <strong>BMI Calculation &amp; Reference:</strong> Body Mass Index (BMI) is
                    calculated as your weight in kilograms divided by the square of your height in
                    meters. It serves as a standard screening tool to categorize body weight status
                    (Underweight, Normal, Overweight, Obese) based on general population metrics.
                  </p>
                </div>

                <div
                  className="small fw-bold px-3 py-2 rounded-3 text-center"
                  style={{
                    backgroundColor: 'rgba(212, 175, 55, 0.12)',
                    color: 'var(--accent-color)',
                  }}
                >
                  <i className="bi bi-info-circle-fill me-1"></i> Note: BMI is a general reference
                  standard. Your ideal body composition depends heavily on muscle mass gains, strength
                  training regimen, and individual body structure.
                </div>
              </div>
            </div>

            <div
              id="weightHistoryView"
              className="card rounded-4 shadow-lg border-secondary theme-card p-4 mb-4"
            >
              <div className="d-flex align-items-center justify-content-between mb-3">
                <h5 className="fw-bold theme-text-title mb-0 text-light-adapt">
                  <i className="bi bi-graph-up me-2" style={{ color: 'var(--accent-color)' }}></i>
                  Weight History Chart (kg)
                </h5>
              </div>
              <div className="p-3 rounded-3 theme-box-toggle border border-secondary">
                {renderSvgChart(weightChart, 'weightSvgCanvas')}
                <div className="mt-3 pt-2 border-top border-secondary">
                  <p
                    className="mb-0 theme-chart-desc text-light-adapt"
                    style={{ fontSize: '0.75rem', lineHeight: 1.3 }}
                  >
                    <strong>Weight Trend Explanation:</strong> This chart illustrates your body weight
                    fluctuations over time. Consistent tracking helps monitor progress toward your
                    fitness goals, accounting for natural daily variations.
                  </p>
                </div>
                <div className="mt-3 text-center">
                  <div
                    className="small fw-bold px-3 py-2 rounded-3 mt-2"
                    style={{
                      backgroundColor: 'rgba(212, 175, 55, 0.12)',
                      color: 'var(--accent-color)',
                    }}
                  >
                    <i className="bi bi-award-fill me-1"></i> Every kilogram tracked brings you
                    closer to mastering your ideal body weight!
                  </div>
                </div>
              </div>
            </div>

            <div
              id="trunkHistoryView"
              className="card rounded-4 shadow-lg border-secondary theme-card p-4 mb-4"
            >
              <div className="d-flex flex-wrap align-items-center justify-content-between mb-3 gap-2">
                <h5 className="fw-bold theme-text-title mb-0 text-light-adapt">
                  <i
                    className="bi bi-shield-fill me-2"
                    style={{ color: 'var(--accent-color)' }}
                  ></i>
                  Trunk &amp; Abdomen Progression
                </h5>
                <div style={{ minWidth: '170px', maxWidth: '200px' }}>
                  <AccentOptionPicker
                    id="trunkFilterSelect"
                    options={TRUNK_OPTIONS}
                    value={trunkMetric}
                    onChange={(val) => {
                      setTrunkMetric(val);
                      recordBodyInteraction('change_trunk_metric', { metric: val });
                      if (!localMode) {
                        persistBodyStateToNeon({
                          history,
                          isConfigured,
                          hubOptIn,
                          trunkMetric: val,
                          armsMetric,
                          legsMetric,
                        });
                      }
                    }}
                    compact
                  />
                </div>
              </div>

              <div className="p-3 rounded-3 theme-box-toggle border border-secondary mb-3">
                {renderSvgChart(trunkChart, 'trunkSvgCanvas')}
                <div className="mt-3 pt-2 border-top border-secondary">
                  <p
                    className="mb-0 theme-chart-desc text-light-adapt"
                    style={{ fontSize: '0.75rem', lineHeight: 1.3 }}
                  >
                    <strong>Trunk Progression Explanation:</strong> This chart tracks circumferences
                    around your core body areas (Abdomen, Chest, Shoulders, and Neck). It highlights
                    changes in fat distribution and upper body muscle development.
                  </p>
                </div>
                <div className="mt-3 text-center">
                  <div
                    className="small fw-bold px-3 py-2 rounded-3 mt-2"
                    style={{
                      backgroundColor: 'rgba(212, 175, 55, 0.12)',
                      color: 'var(--accent-color)',
                    }}
                  >
                    <i className="bi bi-award-fill me-1"></i> Strengthening your core builds the
                    foundation for total body balance and power!
                  </div>
                </div>
              </div>
            </div>

            <div
              id="armsHistoryView"
              className="card rounded-4 shadow-lg border-secondary theme-card p-4 mb-4"
            >
              <div className="d-flex flex-wrap align-items-center justify-content-between mb-3 gap-2">
                <h5 className="fw-bold theme-text-title mb-0 text-light-adapt">
                  <i className="bi bi-activity me-2" style={{ color: 'var(--accent-color)' }}></i>
                  Upper Limbs Progression
                </h5>
                <div style={{ minWidth: '180px', maxWidth: '220px' }}>
                  <AccentOptionPicker
                    id="armsFilterSelect"
                    options={ARMS_OPTIONS}
                    value={armsMetric}
                    onChange={(val) => {
                      setArmsMetric(val);
                      recordBodyInteraction('change_arms_metric', { metric: val });
                      if (!localMode) {
                        persistBodyStateToNeon({
                          history,
                          isConfigured,
                          hubOptIn,
                          trunkMetric,
                          armsMetric: val,
                          legsMetric,
                        });
                      }
                    }}
                    compact
                  />
                </div>
              </div>

              <div className="p-3 rounded-3 theme-box-toggle border border-secondary mb-3">
                {renderSvgChart(armsChart, 'armsSvgCanvas')}
                <div className="mt-3 pt-2 border-top border-secondary">
                  <p
                    className="mb-0 theme-chart-desc text-light-adapt"
                    style={{ fontSize: '0.75rem', lineHeight: 1.3 }}
                  >
                    <strong>Upper Limbs Explanation:</strong> This chart records measurements for your
                    biceps and forearms, assisting in evaluating muscle hypertrophy and strength
                    training effectiveness in your arms.
                  </p>
                </div>
                <div className="mt-3 text-center">
                  <div
                    className="small fw-bold px-3 py-2 rounded-3 mt-2"
                    style={{
                      backgroundColor: 'rgba(212, 175, 55, 0.12)',
                      color: 'var(--accent-color)',
                    }}
                  >
                    <i className="bi bi-award-fill me-1"></i> Consistent upper body training unlocks
                    incredible arm definition and strength!
                  </div>
                </div>
              </div>
            </div>

            <div
              id="legsHistoryView"
              className="card rounded-4 shadow-lg border-secondary theme-card p-4 mb-4"
            >
              <div className="d-flex flex-wrap align-items-center justify-content-between mb-3 gap-2">
                <h5 className="fw-bold theme-text-title mb-0 text-light-adapt">
                  <i
                    className="bi bi-lightning-charge-fill me-2"
                    style={{ color: 'var(--accent-color)' }}
                  ></i>
                  Lower Limbs Progression
                </h5>
                <div style={{ minWidth: '180px', maxWidth: '220px' }}>
                  <AccentOptionPicker
                    id="legsFilterSelect"
                    options={LEGS_OPTIONS}
                    value={legsMetric}
                    onChange={(val) => {
                      setLegsMetric(val);
                      recordBodyInteraction('change_legs_metric', { metric: val });
                      if (!localMode) {
                        persistBodyStateToNeon({
                          history,
                          isConfigured,
                          hubOptIn,
                          trunkMetric,
                          armsMetric,
                          legsMetric: val,
                        });
                      }
                    }}
                    compact
                  />
                </div>
              </div>

              <div className="p-3 rounded-3 theme-box-toggle border border-secondary mb-3">
                {renderSvgChart(legsChart, 'legsSvgCanvas')}
                <div className="mt-3 pt-2 border-top border-secondary">
                  <p
                    className="mb-0 theme-chart-desc text-light-adapt"
                    style={{ fontSize: '0.75rem', lineHeight: 1.3 }}
                  >
                    <strong>Lower Limbs Explanation:</strong> This chart plots circumference
                    measurements for your glutes, thighs, and calves, helping monitor lower body
                    development and muscle tone.
                  </p>
                </div>
                <div className="mt-3 text-center">
                  <div
                    id="bodyMotivationMessage"
                    className="small fw-bold px-3 py-2 rounded-3 mt-2"
                    style={{
                      backgroundColor: 'rgba(212, 175, 55, 0.12)',
                      color: 'var(--accent-color)',
                    }}
                  >
                    <i className="bi bi-award-fill me-1"></i> Consistent tracking is key to measuring
                    true physical transformation!
                  </div>
                </div>
              </div>
            </div>

            <div
              id="historyManagementContainer"
              className="card rounded-4 shadow-lg border-secondary theme-card p-4 mb-0"
            >
              <div className="d-flex align-items-center justify-content-between mb-3">
                <h5 className="fw-bold theme-text-title mb-0 text-light-adapt">
                  <i
                    className="bi bi-calendar2-week me-2"
                    style={{ color: 'var(--accent-color)' }}
                  ></i>
                  Historical Data Logs &amp; Management
                </h5>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary px-3 rounded-pill"
                  onClick={() => {
                    const nextOpen = !historyListOpen;
                    setHistoryListOpen(nextOpen);
                    setEditingDate(null);
                    setAddLogFormOpen(false);
                    recordBodyInteraction('toggle_history_logs', { open: nextOpen });
                  }}
                  style={{
                    borderColor: 'rgba(255,255,255,0.2)',
                    color: 'var(--accent-color)',
                  }}
                >
                  <i className="bi bi-list-check me-1"></i> View &amp; Edit Past Logs
                </button>
              </div>

              {historyListOpen && (
                <div id="logsListSection" className="pt-2">
                  <div className="mb-3">
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-secondary px-3 rounded-pill"
                      onClick={handleToggleAddPastLogForm}
                      style={{
                        borderColor: 'rgba(255,255,255,0.2)',
                        color: 'var(--accent-color)',
                      }}
                    >
                      <i className="bi bi-plus-circle me-1"></i> Add Log
                    </button>
                  </div>

                  {addLogFormOpen && (
                    <div
                      id="bodyAddPastLogSection"
                      className="pt-2 pb-3 border-top border-secondary mb-3"
                    >
                      <h6 className="fw-bold mb-2 pt-2" style={{ color: 'var(--accent-color)' }}>
                        Add Missing Body Log
                      </h6>
                      <p className="small theme-text-sub mb-3 text-light-adapt">
                        Select a date and insert past body metrics and circumferences (only one entry
                        per day is allowed):
                      </p>

                      <div className="row g-3 mb-3">
                        <div className="col-md-4">
                          <label className="small theme-text-sub mb-1 text-light-adapt">
                            Date
                          </label>
                          <input
                            type="date"
                            className="form-control form-control-sm theme-input"
                            value={newLogDate}
                            onChange={(e) => setNewLogDate(e.target.value)}
                          />
                        </div>
                        <div className="col-md-4">
                          {renderMetricField(
                            'Weight (kg)',
                            newLogForm.Weight,
                            (val) => setNewLogForm((prev) => ({ ...prev, Weight: val })),
                            'kg',
                            '0.0',
                            '0.1',
                            'input-group-sm'
                          )}
                        </div>
                        <div className="col-md-4">
                          {renderMetricField(
                            'Height (m)',
                            newLogForm.Height,
                            (val) => setNewLogForm((prev) => ({ ...prev, Height: val })),
                            'm',
                            '1.75',
                            '0.01',
                            'input-group-sm'
                          )}
                        </div>
                      </div>

                      {renderMetricInputsGrid(newLogForm, setNewLogForm, false)}

                      <div className="text-center d-flex justify-content-center gap-2">
                        <button
                          type="button"
                          className="btn btn-sm px-4 py-2 fw-bold rounded-pill shadow"
                          onClick={handleSaveNewPastBodyLog}
                          style={{ backgroundColor: 'var(--accent-color)', color: '#111' }}
                        >
                          Save Past Log
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm px-4 py-2 fw-bold rounded-pill shadow btn-outline-secondary"
                          onClick={handleToggleAddPastLogForm}
                          style={{
                            borderColor: 'rgba(255,255,255,0.2)',
                            color: 'var(--text-color)',
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  <p className="small theme-text-sub mb-2 text-light-adapt">
                    Select a date below to load and edit the metrics recorded on that specific day:
                  </p>
                  <div id="loggedDatesContainer" className="d-flex flex-column gap-2 mb-3">
                    {reversedHistory.length === 0 ? (
                      <span className="small theme-text-sub">No history logs found.</span>
                    ) : (
                      reversedHistory.map((entry) => {
                        const isEditingThis = editingDate === entry.date;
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
                              onClick={() => handleToggleInlineEdit(entry.date)}
                            >
                              <span>
                                <i
                                  className="bi bi-calendar-event me-2"
                                  style={{ color: 'var(--accent-color)' }}
                                ></i>
                                {entry.date}
                              </span>
                              <span className="small theme-text-sub">
                                Weight: {entry.Weight || 0}kg
                              </span>
                            </button>

                            {isEditingThis && (
                              <div className="body-inline-edit-form pt-3 pb-2 px-3 border border-secondary rounded-3 theme-box-toggle mt-1 mb-2">
                                <div className="d-flex justify-content-between align-items-center mb-3">
                                  <h6
                                    className="fw-bold mb-0"
                                    style={{ color: 'var(--accent-color)' }}
                                  >
                                    Editing Log for:{' '}
                                    <span className="theme-text-title text-light-adapt">
                                      {entry.date}
                                    </span>
                                  </h6>
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-outline-danger py-0 px-2"
                                    style={{ fontSize: '0.8rem' }}
                                    onClick={() =>
                                      showBipModal(
                                        'Confirm Deletion',
                                        `Are you sure you want to delete the log for ${entry.date}?`,
                                        entry.date
                                      )
                                    }
                                  >
                                    Delete Log
                                  </button>
                                </div>

                                <div className="row g-3 mb-3">
                                  <div className="col-md-6">
                                    {renderMetricField(
                                      'Weight (kg)',
                                      editForm.Weight,
                                      (val) => setEditForm((prev) => ({ ...prev, Weight: val })),
                                      'kg',
                                      '0.0',
                                      '0.1',
                                      'input-group-sm'
                                    )}
                                  </div>
                                  <div className="col-md-6">
                                    {renderMetricField(
                                      'Height (m)',
                                      editForm.Height,
                                      (val) => setEditForm((prev) => ({ ...prev, Height: val })),
                                      'm',
                                      '1.75',
                                      '0.01',
                                      'input-group-sm'
                                    )}
                                  </div>
                                  {[
                                    { key: 'Neck', label: 'Neck' },
                                    { key: 'Shoulders', label: 'Shoulders' },
                                    { key: 'Chest', label: 'Chest' },
                                    { key: 'Abdomen', label: 'Abdomen' },
                                    { key: 'RightBicep', label: 'Right Bicep' },
                                    { key: 'LeftBicep', label: 'Left Bicep' },
                                    { key: 'RightForearm', label: 'Right Forearm' },
                                    { key: 'LeftForearm', label: 'Left Forearm' },
                                    { key: 'Glutes', label: 'Glutes' },
                                    { key: 'RightThigh', label: 'Right Thigh' },
                                    { key: 'LeftThigh', label: 'Left Thigh' },
                                    { key: 'RightCalf', label: 'Right Calf' },
                                    { key: 'LeftCalf', label: 'Left Calf' },
                                  ].map((item) => (
                                    <div key={item.key} className="col-md-3">
                                      {renderMetricField(
                                        item.label,
                                        editForm[item.key],
                                        (val) =>
                                          setEditForm((prev) => ({ ...prev, [item.key]: val })),
                                        'cm',
                                        '0.0',
                                        '0.1',
                                        'input-group-sm'
                                      )}
                                    </div>
                                  ))}
                                </div>

                                <div className="text-center">
                                  <button
                                    type="button"
                                    className="btn btn-sm px-4 py-2 fw-bold rounded-pill shadow"
                                    onClick={() => handleSaveInlineLogEntry(entry.date)}
                                    style={{ backgroundColor: 'var(--accent-color)', color: '#111' }}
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
        ref={bipModalRef}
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
              <h5 className="modal-title fw-bold" style={{ color: 'var(--accent-color)' }}>
                {modalTitle}
              </h5>
              <button
                type="button"
                className="btn-close btn-close-white"
                data-bs-dismiss="modal"
                aria-label="Close"
              ></button>
            </div>
            <div className="modal-body text-light-adapt">
              <p className="mb-0">{modalMessage}</p>
            </div>
            <div className="modal-footer border-top border-secondary">
              {pendingDeleteDate ? (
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
                    data-bs-dismiss="modal"
                    style={{
                      borderColor: 'rgba(255,255,255,0.2)',
                      color: 'var(--text-color)',
                    }}
                  >
                    Cancel
                  </button>
                </>
              ) : (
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