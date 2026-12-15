import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from 'bootstrap';

const API_BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');

const EXERCISE_CATALOG = {
  Chest: [
    'Barbell Bench Press',
    'Incline Barbell Bench Press',
    'Decline Barbell Bench Press',
    'Dumbbell Bench Press',
    'Incline Dumbbell Press',
    'Chest Flyes',
    'Pec Deck',
    'Dumbbell Pullover',
    'Dips',
    'Push-ups',
    'Cable Crossover',
    'Chest Press Machine',
  ],
  Back: [
    'Lat Pulldowns',
    'Barbell Rows',
    'Seated Cable Rows',
    'Pull-ups',
    'Deadlifts',
    'Single-Arm Dumbbell Row',
    'T-Bar Row',
    'Straight-Arm Pulldown',
    'Chin-ups',
    'Open Grip Lat Pulldown',
    'Machine Row',
  ],
  Quadriceps: [
    'Barbell Back Squat',
    'Leg Press 45º',
    'Leg Extensions',
    'Front Squat',
    'Walking Lunges',
    'Bulgarian Split Squat',
    'Hack Squat',
    'GobletSquat',
  ],
  Hamstrings: [
    'Lying Leg Curls',
    'Romanian Deadlifts (Stiff)',
    'Seated Leg Curls',
    'Good Mornings',
    'Nordic Hamstring Curls',
    'Single-Leg Deadlift',
  ],
  Shoulders: [
    'Overhead Barbell Press',
    'Dumbbell Shoulder Press',
    'Dumbbell Lateral Raises',
    'Front Raises',
    'Face Pulls',
    'Dumbbell Rear Delt Flyes',
    'Upright Rows',
    'Military Press',
    'Machine Shoulder Press',
  ],
  Biceps: [
    'Barbell Bicep Curls',
    'Dumbbell Hammer Curls',
    'Preacher Curls',
    'Concentration Curls',
    'Cable Bicep Curls',
    'Incline Dumbbell Curls',
    'Alternating Dumbbell Curls',
    'Rosca Scott',
  ],
  Triceps: [
    'Tricep Rope Pushdowns',
    'Skullcrushers',
    'Close-Grip Bench Press',
    'Overhead Tricep Extension',
    'Tricep Dips on Bench',
    'Single-Arm Cable Kickbacks',
    'Tricep Cable Cord',
  ],
  Forearms: [
    'Barbell Wrist Curls',
    'Dumbbell Wrist Curls',
    'Reverse Barbell Curls',
    'Reverse Dumbbell Curls',
    'Reverse Cable Curls',
    'Behind-the-Back Barbell Wrist Curls',
    'Wrist Roller',
  ],
  Traps: ['Barbell Shrugs', 'Dumbbell Shrugs', 'Smith Machine Shrugs', "Farmer's Walk"],
  'Abs / Core': [
    'Plank',
    'Hanging Leg Raises',
    'Abdominal Crunches',
    'Russian Twists',
    'Cable Woodchoppers',
    'Decline Bench Crunches',
    'Cable Crunch',
    'Leg Raises',
  ],
  Calves: ['Standing Calf Raises', 'Seated Calf Raises'],
  Glutes: ['Hip Thrusts', 'Cable Glute Kickbacks', 'Abductor Machine'],
  Cardio: [
    'Treadmill Running',
    'Stationary Bike',
    'Elliptical Trainer',
    'Stair Climber',
    'Rowing Machine',
    'HIIT / Sprints',
  ],
};

const EXERCISE_MEDIA_VARIANTS = {
  'Barbell Wrist Curls': [
    { fileName: 'barbell wrist curl start.webp', maxH: '220px' },
    { fileName: 'barbell wrist curl peak.webp', maxH: '220px' },
  ],
  'Dumbbell Wrist Curls': [
    { fileName: 'dumbbell wrist curl start.webp', maxH: '220px' },
    { fileName: 'dumbbell wrist curl peak.webp', maxH: '220px' },
  ],
};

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

function getExerciseMediaFiles(exerciseName) {
  if (!exerciseName) return [];
  if (EXERCISE_MEDIA_VARIANTS[exerciseName]) {
    return EXERCISE_MEDIA_VARIANTS[exerciseName];
  }
  const base = exerciseName.toLowerCase();
  return [
    { fileName: `${base} main.webp`, maxH: '280px' },
    { fileName: `${base} start.webp`, maxH: '220px' },
    { fileName: `${base} peak.webp`, maxH: '220px' },
  ];
}

const MUSCLE_GROUPS = Object.keys(EXERCISE_CATALOG);
const DEFAULT_ROUTINE_NAMES = [
  'Workout A',
  'Workout B',
  'Workout C',
  'Workout D',
  'Workout E',
  'Workout F',
  'Workout G',
  'Workout H',
];

const PRESET_ROUTINES_DATA = {
  beginner: [
    {
      id: 1,
      name: 'Workout A',
      selections: [
        {
          muscleGroup: 'Chest',
          selectedExercises: [
            'Chest Press Machine',
            'Incline Dumbbell Press',
            'Chest Flyes',
            'Cable Crossover',
          ],
        },
        {
          muscleGroup: 'Triceps',
          selectedExercises: ['Tricep Rope Pushdowns', 'Overhead Tricep Extension'],
        },
      ],
    },
    {
      id: 2,
      name: 'Workout B',
      selections: [
        {
          muscleGroup: 'Back',
          selectedExercises: [
            'Lat Pulldowns',
            'Seated Cable Rows',
            'T-Bar Row',
            'Straight-Arm Pulldown',
          ],
        },
        {
          muscleGroup: 'Biceps',
          selectedExercises: ['Barbell Bicep Curls', 'Alternating Dumbbell Curls'],
        },
      ],
    },
    {
      id: 3,
      name: 'Workout C',
      selections: [
        {
          muscleGroup: 'Quadriceps',
          selectedExercises: ['Leg Press 45º', 'Leg Extensions'],
        },
        { muscleGroup: 'Hamstrings', selectedExercises: ['Lying Leg Curls'] },
        { muscleGroup: 'Glutes', selectedExercises: ['Abductor Machine'] },
        {
          muscleGroup: 'Shoulders',
          selectedExercises: ['Military Press', 'Dumbbell Lateral Raises'],
        },
        { muscleGroup: 'Abs / Core', selectedExercises: ['Abdominal Crunches'] },
      ],
    },
  ],
  intermediate: [
    {
      id: 1,
      name: 'Workout A',
      selections: [
        {
          muscleGroup: 'Chest',
          selectedExercises: [
            'Barbell Bench Press',
            'Incline Dumbbell Press',
            'Chest Flyes',
            'Cable Crossover',
          ],
        },
        {
          muscleGroup: 'Triceps',
          selectedExercises: [
            'Skullcrushers',
            'Tricep Rope Pushdowns',
            'Overhead Tricep Extension',
          ],
        },
      ],
    },
    {
      id: 2,
      name: 'Workout B',
      selections: [
        {
          muscleGroup: 'Back',
          selectedExercises: [
            'Pull-ups',
            'Lat Pulldowns',
            'Barbell Rows',
            'Single-Arm Dumbbell Row',
            'Straight-Arm Pulldown',
          ],
        },
        {
          muscleGroup: 'Biceps',
          selectedExercises: ['Barbell Bicep Curls', 'Rosca Scott', 'Dumbbell Hammer Curls'],
        },
      ],
    },
    {
      id: 3,
      name: 'Workout C',
      selections: [
        {
          muscleGroup: 'Quadriceps',
          selectedExercises: [
            'Barbell Back Squat',
            'Leg Press 45º',
            'Hack Squat',
            'Leg Extensions',
            'Walking Lunges',
          ],
        },
        {
          muscleGroup: 'Calves',
          selectedExercises: ['Standing Calf Raises', 'Seated Calf Raises'],
        },
      ],
    },
    {
      id: 4,
      name: 'Workout D',
      selections: [
        {
          muscleGroup: 'Shoulders',
          selectedExercises: [
            'Dumbbell Shoulder Press',
            'Dumbbell Lateral Raises',
            'Dumbbell Rear Delt Flyes',
          ],
        },
        {
          muscleGroup: 'Hamstrings',
          selectedExercises: [
            'Romanian Deadlifts (Stiff)',
            'Lying Leg Curls',
            'Seated Leg Curls',
          ],
        },
        { muscleGroup: 'Glutes', selectedExercises: ['Hip Thrusts', 'Abductor Machine'] },
      ],
    },
  ],
  advanced: [
    {
      id: 1,
      name: 'Workout A',
      selections: [
        {
          muscleGroup: 'Chest',
          selectedExercises: [
            'Barbell Bench Press',
            'Incline Dumbbell Press',
            'Decline Barbell Bench Press',
            'Chest Flyes',
            'Cable Crossover',
          ],
        },
        { muscleGroup: 'Abs / Core', selectedExercises: ['Plank', 'Hanging Leg Raises'] },
      ],
    },
    {
      id: 2,
      name: 'Workout B',
      selections: [
        {
          muscleGroup: 'Back',
          selectedExercises: [
            'Pull-ups',
            'Barbell Rows',
            'T-Bar Row',
            'Lat Pulldowns',
            'Single-Arm Dumbbell Row',
            'Straight-Arm Pulldown',
          ],
        },
        { muscleGroup: 'Traps', selectedExercises: ['Dumbbell Shrugs', 'Face Pulls'] },
      ],
    },
    {
      id: 3,
      name: 'Workout C',
      selections: [
        {
          muscleGroup: 'Quadriceps',
          selectedExercises: [
            'Barbell Back Squat',
            'Hack Squat',
            'Leg Press 45º',
            'Leg Extensions',
            'Walking Lunges',
            'Bulgarian Split Squat',
          ],
        },
        {
          muscleGroup: 'Calves',
          selectedExercises: ['Standing Calf Raises', 'Seated Calf Raises'],
        },
      ],
    },
    {
      id: 4,
      name: 'Workout D',
      selections: [
        {
          muscleGroup: 'Shoulders',
          selectedExercises: [
            'Overhead Barbell Press',
            'Dumbbell Lateral Raises',
            'Front Raises',
            'Dumbbell Rear Delt Flyes',
          ],
        },
        {
          muscleGroup: 'Biceps',
          selectedExercises: ['Barbell Bicep Curls', 'Rosca Scott', 'Dumbbell Hammer Curls'],
        },
        {
          muscleGroup: 'Triceps',
          selectedExercises: [
            'Skullcrushers',
            'Tricep Rope Pushdowns',
            'Overhead Tricep Extension',
          ],
        },
      ],
    },
    {
      id: 5,
      name: 'Workout E',
      selections: [
        {
          muscleGroup: 'Hamstrings',
          selectedExercises: [
            'Romanian Deadlifts (Stiff)',
            'Lying Leg Curls',
            'Seated Leg Curls',
          ],
        },
        { muscleGroup: 'Glutes', selectedExercises: ['Hip Thrusts', 'Abductor Machine'] },
        { muscleGroup: 'Calves', selectedExercises: ['Seated Calf Raises'] },
      ],
    },
  ],
};

function BipSelect({ id, value, onChange, options, className = '', style }) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const selectedOpt = options.find((o) => String(o.value) === String(value)) || options[0];
  const visibleCount = Math.min(options.length, 5);
  const menuMaxHeight = visibleCount * 36;

  return (
    <div
      ref={wrapperRef}
      className="bip-select-wrap position-relative"
      style={{ minWidth: 0, ...style }}
    >
      <button
        type="button"
        id={id}
        aria-expanded={open}
        className={`form-select bip-select-trigger w-100 text-start d-flex align-items-center justify-content-between ${className}`}
        style={{ minWidth: 0 }}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="text-truncate">{selectedOpt ? selectedOpt.label : ''}</span>
      </button>

      {open && options.length > 0 && (
        <div
          role="listbox"
          className="bip-select-menu position-absolute start-0 end-0 mt-1 rounded-3"
          style={{
            zIndex: 1050,
            maxHeight: `${menuMaxHeight}px`,
            overflowY: options.length >= 5 ? 'auto' : 'hidden',
          }}
        >
          {options.map((opt) => {
            const isSelected = String(opt.value) === String(value);
            return (
              <button
                key={String(opt.value)}
                type="button"
                role="option"
                aria-selected={isSelected}
                className={`bip-select-option w-100 text-start px-3 py-2 small border-0 d-block text-truncate ${
                  isSelected ? 'is-selected fw-bold' : ''
                }`}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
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

function formatWeightStep250(val) {
  if (val === undefined || val === null || val === '') return '';
  const num = parseFloat(val);
  if (Number.isNaN(num)) return '';
  const roundedQuarter = Math.round(num * 4) / 4;
  if (Number.isInteger(roundedQuarter)) {
    return String(roundedQuarter);
  }
  return roundedQuarter.toFixed(3);
}

function isCustomExercise(exerciseName) {
  return !MUSCLE_GROUPS.some((mg) => EXERCISE_CATALOG[mg].includes(exerciseName));
}

function buildCustomDraftRoutines(count, customRoutinesList) {
  const drafts = [];
  for (let i = 1; i <= count; i++) {
    const defaultName = DEFAULT_ROUTINE_NAMES[i - 1] || `Workout ${i}`;
    const foundSaved = customRoutinesList.find((r, idx) => (r.id || idx + 1) === i);
    const routineName =
      foundSaved && foundSaved.name && !foundSaved.name.toLowerCase().includes('advanced')
        ? foundSaved.name
        : defaultName;

    const areas =
      foundSaved && Array.isArray(foundSaved.selections) && foundSaved.selections.length > 0
        ? foundSaved.selections.map((sel, sIdx) => ({
            uid: `area_${i}_${sIdx}_${Math.random().toString(36).slice(2, 7)}`,
            muscleGroup: sel.muscleGroup,
            selectedExercises: [...(sel.selectedExercises || [])],
          }))
        : [
            {
              uid: `area_${i}_0_${Math.random().toString(36).slice(2, 7)}`,
              muscleGroup: 'Chest',
              selectedExercises: [],
            },
          ];

    drafts.push({
      id: i,
      name: routineName,
      areas,
    });
  }
  return drafts;
}

function getInitialCustomRoutines() {
  if (!isLocalTestMode()) return [];
  const savedCustom = safeParseJson('bip_custom_routines_store', null);
  if (Array.isArray(savedCustom)) {
    return savedCustom;
  }
  const legacy = safeParseJson('bip_custom_routines', []);
  return Array.isArray(legacy) ? legacy : [];
}

export default function WorkoutPage() {
  const localMode = isLocalTestMode();

  const [isConfigured, setIsConfigured] = useState(() =>
    localMode ? readPersistenceValue('workout_configured') === 'true' : false
  );
  const [hubOptIn, setHubOptIn] = useState(() =>
    localMode ? readPersistenceValue('workout_hub_optin') === 'true' : false
  );
  const [configOpen, setConfigOpen] = useState(() =>
    localMode ? readPersistenceValue('workout_hub_optin') === 'true' : false
  );

  const [configMode, setConfigMode] = useState('custom');
  const [customRoutinesStore, setCustomRoutinesStore] = useState(() =>
    getInitialCustomRoutines()
  );
  const [routineCount, setRoutineCount] = useState(() => {
    const initialList = getInitialCustomRoutines();
    return initialList.length > 0 ? Math.min(8, Math.max(1, initialList.length)) : 3;
  });
  const [presetLevel, setPresetLevel] = useState('beginner');
  const [customAddedExercises, setCustomAddedExercises] = useState({});

  const [draftRoutines, setDraftRoutines] = useState(() => {
    const initialList = getInitialCustomRoutines();
    const initialCount =
      initialList.length > 0 ? Math.min(8, Math.max(1, initialList.length)) : 3;
    return buildCustomDraftRoutines(initialCount, initialList);
  });

  const [savedRoutines, setSavedRoutines] = useState(() =>
    safeParseJson('bip_custom_routines', [])
  );
  const [muscleLogs, setMuscleLogs] = useState(() => safeParseJson('bip_muscle_logs', {}));
  const [prs, setPrs] = useState(() => safeParseJson('bip_workout_prs', {}));
  const [exerciseMedia, setExerciseMedia] = useState(() =>
    safeParseJson('bip_exercise_media', {})
  );

  const [showRoutinesList, setShowRoutinesList] = useState(false);

  const [sessionActive, setSessionActive] = useState(false);
  const [activeRoutineName, setActiveRoutineName] = useState('');
  const [activeSelections, setActiveSelections] = useState([]);
  const [sessionSetsState, setSessionSetsState] = useState({});
  const [savedExerciseKeys, setSavedExerciseKeys] = useState({});
  const [workoutSeconds, setWorkoutSeconds] = useState(0);

  const [restTargetSeconds, setRestTargetSeconds] = useState(60);
  const [restSeconds, setRestSeconds] = useState(60);
  const [isRestRunning, setIsRestRunning] = useState(false);

  const [liveMuscle, setLiveMuscle] = useState('Chest');
  const [liveExercise, setLiveExercise] = useState(EXERCISE_CATALOG.Chest[0]);

  const [chartSelectedEx, setChartSelectedEx] = useState({});
  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1024
  );

  const [historyListOpen, setHistoryListOpen] = useState(false);
  const [addLogFormOpen, setAddLogFormOpen] = useState(false);
  const [newLogDate, setNewLogDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [extraLogDates, setExtraLogDates] = useState([]);
  const [editingDate, setEditingDate] = useState(null);
  const [editDayExercises, setEditDayExercises] = useState([]);
  const [editAddMuscle, setEditAddMuscle] = useState('Chest');
  const [editAddExercise, setEditAddExercise] = useState(EXERCISE_CATALOG.Chest[0]);

  const [modalTitle, setModalTitle] = useState('Body in Progress');
  const [modalMessage, setModalMessage] = useState('');
  const [modalFinishConfirm, setModalFinishConfirm] = useState(false);

  const [customExRoutineIdx, setCustomExRoutineIdx] = useState('');
  const [customExAreaUid, setCustomExAreaUid] = useState('');
  const [customExMuscle, setCustomExMuscle] = useState('Chest');
  const [customExName, setCustomExName] = useState('');

  const [mediaTargetExercise, setMediaTargetExercise] = useState('');
  const [mediaEditMode, setMediaEditMode] = useState(false);
  const [mediaUrlInput, setMediaUrlInput] = useState('');
  const [mediaFileObj, setMediaFileObj] = useState(null);
  const [brokenFlatImgs, setBrokenFlatImgs] = useState({});

  const bipModalRef = useRef(null);
  const addCustomExModalRef = useRef(null);
  const exerciseMediaModalRef = useRef(null);
  const workoutIntervalRef = useRef(null);
  const restIntervalRef = useRef(null);

  const recordWorkoutInteraction = useCallback(
    (eventType, details = {}) => {
      const entry = {
        id: Date.now() + Math.random(),
        type: eventType,
        details,
        created_at: new Date().toISOString(),
      };
      if (localMode) {
        try {
          const prev = JSON.parse(readPersistenceValue('workout_interactions') || '[]');
          const next = Array.isArray(prev) ? [entry, ...prev].slice(0, 500) : [entry];
          writePersistenceValue('workout_interactions', JSON.stringify(next));
        } catch {
        }
        return;
      }

      fetch(buildApiUrl('/api/workout/interactions'), {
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

  const syncWorkoutConfigToNeon = useCallback(
    (payload) => {
      if (localMode) return;
      fetch(buildApiUrl('/api/workout/config'), {
        method: 'PUT',
        credentials: 'include',
        headers: getAuthHeaders(true),
        body: JSON.stringify(payload),
      }).catch(() => {});
    },
    [localMode]
  );

  const syncMuscleLogsToNeon = useCallback(
    (nextLogs, nextPrs = null) => {
      if (localMode) return;
      fetch(buildApiUrl('/api/workout/logs'), {
        method: 'PUT',
        credentials: 'include',
        headers: getAuthHeaders(true),
        body: JSON.stringify({
          muscleLogs: nextLogs,
          prs: nextPrs || undefined,
        }),
      }).catch(() => {});
    },
    [localMode]
  );

  useEffect(() => {
    if (localMode) return;

    fetch(buildApiUrl('/api/workout/config'), {
      method: 'GET',
      credentials: 'include',
      headers: getAuthHeaders(false),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data || typeof data !== 'object') return;
        const cfg = data.config || data;
        const configuredVal = Boolean(cfg.configured ?? cfg.workout_configured);
        const optInVal = Boolean(cfg.hubOptIn ?? cfg.workout_hub_optin ?? configuredVal);
        const routinesList = Array.isArray(cfg.routines ?? cfg.savedRoutines)
          ? cfg.routines ?? cfg.savedRoutines
          : [];
        const customStoreList = Array.isArray(cfg.customRoutinesStore ?? cfg.customRoutines)
          ? cfg.customRoutinesStore ?? cfg.customRoutines
          : routinesList;

        setIsConfigured(configuredVal);
        setHubOptIn(optInVal);
        setConfigOpen(optInVal && !configuredVal);
        setSavedRoutines(routinesList);
        if (customStoreList.length > 0) {
          setCustomRoutinesStore(customStoreList);
          const count = Math.min(8, Math.max(1, customStoreList.length));
          setRoutineCount(count);
          setDraftRoutines(buildCustomDraftRoutines(count, customStoreList));
        }
      })
      .catch(() => {});

    fetch(buildApiUrl('/api/workout/logs'), {
      method: 'GET',
      credentials: 'include',
      headers: getAuthHeaders(false),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data || typeof data !== 'object') return;
        const logsObj =
          data.muscleLogs && typeof data.muscleLogs === 'object' ? data.muscleLogs : {};
        const prsObj = data.prs && typeof data.prs === 'object' ? data.prs : {};
        setMuscleLogs(logsObj);
        setPrs(prsObj);
      })
      .catch(() => {});

    fetch(buildApiUrl('/api/workout/media'), {
      method: 'GET',
      credentials: 'include',
      headers: getAuthHeaders(false),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data || typeof data !== 'object') return;
        const mediaObj =
          data.exerciseMedia && typeof data.exerciseMedia === 'object'
            ? data.exerciseMedia
            : data;
        if (mediaObj && !Array.isArray(mediaObj)) {
          setExerciseMedia(mediaObj);
        }
      })
      .catch(() => {});
  }, [localMode]);

  useEffect(() => {
    if (!localMode) return;
    const onStorage = () => {
      const configured = readPersistenceValue('workout_configured') === 'true';
      const optedIn = readPersistenceValue('workout_hub_optin') === 'true';
      setIsConfigured(configured);
      setHubOptIn(optedIn);
      setConfigOpen(optedIn);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [localMode]);

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    const onDocClick = (e) => {
      const targetEl = e.target.closest('button, a, [role="button"]');
      if (!targetEl) return;
      const label =
        targetEl.getAttribute('aria-label') ||
        targetEl.getAttribute('title') ||
        targetEl.id ||
        (targetEl.textContent || '').trim().slice(0, 60);
      recordWorkoutInteraction('click', {
        element_id: targetEl.id || '',
        label,
      });
    };

    window.addEventListener('resize', onResize);
    document.addEventListener('click', onDocClick);
    return () => {
      window.removeEventListener('resize', onResize);
      document.removeEventListener('click', onDocClick);
    };
  }, [recordWorkoutInteraction]);

  useEffect(() => {
    return () => {
      if (workoutIntervalRef.current) clearInterval(workoutIntervalRef.current);
      if (restIntervalRef.current) clearInterval(restIntervalRef.current);
    };
  }, []);

  useEffect(() => {
    const list = EXERCISE_CATALOG[liveMuscle] || [];
    const extras = customAddedExercises[liveMuscle] || [];
    const combined = [...list, ...extras];
    if (!combined.includes(liveExercise)) {
      setLiveExercise(combined[0] || '');
    }
  }, [liveMuscle, customAddedExercises, liveExercise]);

  useEffect(() => {
    const list = EXERCISE_CATALOG[editAddMuscle] || [];
    const extras = customAddedExercises[editAddMuscle] || [];
    const combined = [...list, ...extras];
    if (!combined.includes(editAddExercise)) {
      setEditAddExercise(combined[0] || '');
    }
  }, [editAddMuscle, customAddedExercises, editAddExercise]);

  const showBipModal = useCallback((title, message, isFinishConfirm = false) => {
    setModalTitle(title);
    setModalMessage(message);
    setModalFinishConfirm(isFinishConfirm);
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

  const triggerRestAlarm = useCallback(() => {
    if (restIntervalRef.current) clearInterval(restIntervalRef.current);
    setIsRestRunning(false);
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const audioCtx = new AudioCtx();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.5, audioCtx.currentTime);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.5);
    } catch {}
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate([200, 100, 200, 100, 400]);
    }
    recordWorkoutInteraction('rest_timer_completed');
  }, [recordWorkoutInteraction]);

  useEffect(() => {
    if (!isRestRunning) {
      if (restIntervalRef.current) clearInterval(restIntervalRef.current);
      return;
    }
    restIntervalRef.current = setInterval(() => {
      setRestSeconds((prev) => {
        if (prev <= 1) {
          triggerRestAlarm();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => {
      if (restIntervalRef.current) clearInterval(restIntervalRef.current);
    };
  }, [isRestRunning, triggerRestAlarm]);

  const startWorkoutTimer = useCallback(() => {
    if (workoutIntervalRef.current) return;
    workoutIntervalRef.current = setInterval(() => {
      setWorkoutSeconds((prev) => prev + 1);
    }, 1000);
  }, []);

  const stopWorkoutTimer = useCallback(() => {
    if (workoutIntervalRef.current) {
      clearInterval(workoutIntervalRef.current);
      workoutIntervalRef.current = null;
    }
  }, []);

  const formatWorkoutClock = (totalSec) => {
    const hrs = String(Math.floor(totalSec / 3600)).padStart(2, '0');
    const mins = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
    const secs = String(totalSec % 60).padStart(2, '0');
    return `${hrs}:${mins}:${secs}`;
  };

  const formatRestClock = (totalSec) => {
    const mins = String(Math.floor(totalSec / 60)).padStart(2, '0');
    const secs = String(totalSec % 60).padStart(2, '0');
    return `${mins}:${secs}`;
  };

  const handleToggleHubOptIn = (checked) => {
    setHubOptIn(checked);
    writePersistenceValue('workout_hub_optin', String(checked));
    setConfigOpen(checked);
    if (!checked) {
      writePersistenceValue('workout_configured', 'false');
      setIsConfigured(false);
      setShowRoutinesList(false);
      setSessionActive(false);
      stopWorkoutTimer();
    }
    syncWorkoutConfigToNeon({
      configured: checked ? isConfigured : false,
      hubOptIn: checked,
      routines: savedRoutines,
      customRoutinesStore,
    });
    recordWorkoutInteraction('toggle_workout_hub', { enabled: checked });
  };

  const handleOpenConfigHub = () => {
    const currentCustom = localMode ? getInitialCustomRoutines() : customRoutinesStore;
    const count =
      currentCustom.length > 0 ? Math.min(8, Math.max(1, currentCustom.length)) : 3;
    setCustomRoutinesStore(currentCustom);
    setRoutineCount(count);
    setDraftRoutines(buildCustomDraftRoutines(count, currentCustom));
    setConfigMode('custom');
    setIsConfigured(false);
    setShowRoutinesList(false);
    setSessionActive(false);
    stopWorkoutTimer();
    setHubOptIn(true);
    setConfigOpen(true);
    writePersistenceValue('workout_hub_optin', 'true');
    writePersistenceValue('workout_configured', 'false');
    syncWorkoutConfigToNeon({
      configured: false,
      hubOptIn: true,
      routines: savedRoutines,
      customRoutinesStore: currentCustom,
    });
    recordWorkoutInteraction('open_workout_configuration');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectCustomMode = () => {
    const count =
      customRoutinesStore.length > 0
        ? Math.min(8, Math.max(1, customRoutinesStore.length))
        : routineCount;
    setConfigMode('custom');
    setRoutineCount(count);
    setDraftRoutines(buildCustomDraftRoutines(count, customRoutinesStore));
    recordWorkoutInteraction('select_custom_routine_mode');
  };

  const handleRoutineCountChange = (newCount) => {
    const count = parseInt(newCount, 10) || 3;
    setRoutineCount(count);
    setDraftRoutines(buildCustomDraftRoutines(count, customRoutinesStore));
    recordWorkoutInteraction('change_routine_count', { count });
  };

  const handleDraftRoutineNameChange = (routineIdx, value) => {
    setDraftRoutines((prev) =>
      prev.map((r, idx) => (idx === routineIdx ? { ...r, name: value } : r))
    );
  };

  const handleAddBodyArea = (routineIdx) => {
    setDraftRoutines((prev) =>
      prev.map((r, idx) => {
        if (idx !== routineIdx) return r;
        return {
          ...r,
          areas: [
            ...r.areas,
            {
              uid: `area_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
              muscleGroup: 'Chest',
              selectedExercises: [],
            },
          ],
        };
      })
    );
    recordWorkoutInteraction('add_body_area', { routine_index: routineIdx });
  };

  const handleRemoveBodyArea = (routineIdx, areaUid) => {
    setDraftRoutines((prev) =>
      prev.map((r, idx) => {
        if (idx !== routineIdx) return r;
        return {
          ...r,
          areas: r.areas.filter((a) => a.uid !== areaUid),
        };
      })
    );
    recordWorkoutInteraction('remove_body_area', { routine_index: routineIdx });
  };

  const handleAreaMuscleChange = (routineIdx, areaUid, newMuscle) => {
    setDraftRoutines((prev) =>
      prev.map((r, idx) => {
        if (idx !== routineIdx) return r;
        return {
          ...r,
          areas: r.areas.map((a) =>
            a.uid === areaUid ? { ...a, muscleGroup: newMuscle, selectedExercises: [] } : a
          ),
        };
      })
    );
  };

  const handleToggleAreaExercise = (routineIdx, areaUid, exName) => {
    setDraftRoutines((prev) =>
      prev.map((r, idx) => {
        if (idx !== routineIdx) return r;
        return {
          ...r,
          areas: r.areas.map((a) => {
            if (a.uid !== areaUid) return a;
            const exists = a.selectedExercises.includes(exName);
            return {
              ...a,
              selectedExercises: exists
                ? a.selectedExercises.filter((item) => item !== exName)
                : [...a.selectedExercises, exName],
            };
          }),
        };
      })
    );
  };

  const handleOpenCustomExerciseModal = (routineIdx, areaUid, muscleGroup) => {
    setCustomExRoutineIdx(routineIdx);
    setCustomExAreaUid(areaUid);
    setCustomExMuscle(muscleGroup);
    setCustomExName('');
    if (addCustomExModalRef.current) {
      Modal.getOrCreateInstance(addCustomExModalRef.current).show();
    }
  };

  const handleSaveCustomExercise = () => {
    const trimmed = customExName.trim();
    if (!trimmed) {
      showBipModal('Error', 'Please provide a valid exercise name.');
      return;
    }

    setCustomAddedExercises((prev) => {
      const existing = prev[customExMuscle] || [];
      if (existing.includes(trimmed) || (EXERCISE_CATALOG[customExMuscle] || []).includes(trimmed)) {
        return prev;
      }
      return {
        ...prev,
        [customExMuscle]: [...existing, trimmed],
      };
    });

    if (customExRoutineIdx !== '' && customExAreaUid) {
      setDraftRoutines((prev) =>
        prev.map((r, idx) => {
          if (idx !== Number(customExRoutineIdx)) return r;
          return {
            ...r,
            areas: r.areas.map((a) => {
              if (a.uid !== customExAreaUid) return a;
              if (a.selectedExercises.includes(trimmed)) return a;
              return { ...a, selectedExercises: [...a.selectedExercises, trimmed] };
            }),
          };
        })
      );
    }

    recordWorkoutInteraction('add_custom_exercise', {
      muscle_group: customExMuscle,
      exercise_name: trimmed,
    });

    if (addCustomExModalRef.current) {
      const inst = Modal.getInstance(addCustomExModalRef.current);
      if (inst) inst.hide();
    }
  };

  const handleOpenExerciseMedia = (exerciseName) => {
    setMediaTargetExercise(exerciseName);
    setMediaUrlInput('');
    setMediaFileObj(null);
    const custom = isCustomExercise(exerciseName);
    const hasPhoto = Boolean(exerciseMedia[exerciseName]?.photo);
    setMediaEditMode(custom && !hasPhoto);
    if (exerciseMediaModalRef.current) {
      Modal.getOrCreateInstance(exerciseMediaModalRef.current).show();
    }
  };

  const persistExercisePhoto = (exName, dataUrlOrUrl) => {
    setExerciseMedia((prev) => {
      const updated = {
        ...prev,
        [exName]: { ...(prev[exName] || {}), photo: dataUrlOrUrl },
      };
      writePersistenceValue('bip_exercise_media', JSON.stringify(updated));
      if (!localMode) {
        fetch(buildApiUrl('/api/workout/media'), {
          method: 'PUT',
          credentials: 'include',
          headers: getAuthHeaders(true),
          body: JSON.stringify({
            exerciseName: exName,
            photo: dataUrlOrUrl,
            exerciseMedia: updated,
          }),
        }).catch(() => {});
      }
      return updated;
    });
    recordWorkoutInteraction('save_exercise_photo', { exercise_name: exName });
    if (exerciseMediaModalRef.current) {
      const inst = Modal.getInstance(exerciseMediaModalRef.current);
      if (inst) inst.hide();
    }
    showBipModal('Success', `Photo saved successfully for ${exName}!`);
  };

  const handleSaveExercisePhoto = () => {
    if (mediaFileObj) {
      const reader = new FileReader();
      reader.onload = (e) => persistExercisePhoto(mediaTargetExercise, e.target.result);
      reader.readAsDataURL(mediaFileObj);
      return;
    }
    const trimmedUrl = mediaUrlInput.trim();
    if (trimmedUrl) {
      persistExercisePhoto(mediaTargetExercise, trimmedUrl);
      return;
    }
    showBipModal('Error', 'Please provide a valid image URL or select a file.');
  };

  const handleSaveWorkoutConfiguration = () => {
    let finalRoutines = [];
    let nextCustomStore = customRoutinesStore;
    if (configMode === 'custom') {
      finalRoutines = draftRoutines.map((r, i) => {
        const fallbackName = DEFAULT_ROUTINE_NAMES[i] || `Workout ${i + 1}`;
        const rawName = (r.name || '').trim();
        const name =
          rawName && !rawName.toLowerCase().includes('advanced') ? rawName : fallbackName;

        const selections = r.areas
          .filter((a) => Array.isArray(a.selectedExercises) && a.selectedExercises.length > 0)
          .map((a) => ({
            muscleGroup: a.muscleGroup,
            selectedExercises: [...a.selectedExercises],
          }));

        return { id: i + 1, name, selections };
      });

      nextCustomStore = finalRoutines;
      setCustomRoutinesStore(nextCustomStore);
      writePersistenceValue('bip_custom_routines_store', JSON.stringify(nextCustomStore));
    } else {
      finalRoutines = JSON.parse(JSON.stringify(PRESET_ROUTINES_DATA[presetLevel] || []));
    }

    writePersistenceValue('bip_custom_routines', JSON.stringify(finalRoutines));
    writePersistenceValue('workout_configured', 'true');
    writePersistenceValue('workout_hub_optin', 'true');

    setSavedRoutines(finalRoutines);
    setIsConfigured(true);
    setHubOptIn(true);
    setConfigOpen(false);
    setShowRoutinesList(false);

    syncWorkoutConfigToNeon({
      configured: true,
      hubOptIn: true,
      mode: configMode,
      presetLevel: configMode === 'preset' ? presetLevel : null,
      routines: finalRoutines,
      customRoutinesStore: nextCustomStore,
    });
    recordWorkoutInteraction('save_workout_configuration', {
      mode: configMode,
      routines_count: finalRoutines.length,
    });
  };

  const getExerciseWeightStats = useCallback(
    (muscleGroup, exerciseName) => {
      let lastRefLabel = null;
      let lastKgValue = '';
      let maxKgValue = null;

      const mgLogs = muscleLogs?.[muscleGroup] || [];
      for (let i = mgLogs.length - 1; i >= 0; i--) {
        const dayLog = mgLogs[i];
        const found = (dayLog.exercises || []).find((e) => e.name === exerciseName);
        if (found && Array.isArray(found.sets) && found.sets.length > 0) {
          if (!lastRefLabel) {
            lastKgValue = formatWeightStep250(found.sets[0].kg);
            lastRefLabel = `${formatWeightStep250(found.sets[0].kg)} kg × ${found.sets[0].reps} reps`;
          }
          found.sets.forEach((s) => {
            const k = parseFloat(s.kg);
            if (!Number.isNaN(k) && (maxKgValue === null || k > maxKgValue)) {
              maxKgValue = k;
            }
          });
        }
      }

      if (prs?.[exerciseName] && prs[exerciseName].maxKg !== undefined) {
        const prKg = parseFloat(prs[exerciseName].maxKg);
        if (!Number.isNaN(prKg) && (maxKgValue === null || prKg > maxKgValue)) {
          maxKgValue = prKg;
        }
      }

      const maxWeightLabel =
        maxKgValue !== null ? `${formatWeightStep250(maxKgValue)} kg` : null;

      return {
        lastRefLabel,
        lastKgValue,
        maxWeightLabel,
      };
    },
    [muscleLogs, prs]
  );

  const handlePerformRoutine = (routineName, selections) => {
    const cloned = JSON.parse(JSON.stringify(selections || []));
    const initialSetsMap = {};
    const initialSavedMap = {};

    let globalIdx = 0;
    cloned.forEach((sel) => {
      (sel.selectedExercises || []).forEach((ex) => {
        const stats = getExerciseWeightStats(sel.muscleGroup, ex);
        initialSetsMap[globalIdx] = [{ kg: stats.lastKgValue, reps: '' }];
        initialSavedMap[globalIdx] = false;
        globalIdx++;
      });
    });

    setActiveRoutineName(routineName);
    setActiveSelections(cloned);
    setSessionSetsState(initialSetsMap);
    setSavedExerciseKeys(initialSavedMap);
    setWorkoutSeconds(0);
    setSessionActive(true);
    setShowRoutinesList(false);
    startWorkoutTimer();
    recordWorkoutInteraction('start_workout_session', { routine_name: routineName });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAddSetRow = (globalIdx) => {
    setSessionSetsState((prev) => ({
      ...prev,
      [globalIdx]: [...(prev[globalIdx] || []), { kg: '', reps: '' }],
    }));
    recordWorkoutInteraction('add_session_set', { exercise_index: globalIdx });
  };

  const handleSetFieldChange = (globalIdx, setIdx, field, value) => {
    setSessionSetsState((prev) => {
      const currentRows = [...(prev[globalIdx] || [])];
      currentRows[setIdx] = { ...currentRows[setIdx], [field]: value };
      return { ...prev, [globalIdx]: currentRows };
    });
  };

  const handleSetKgBlur = (globalIdx, setIdx) => {
    setSessionSetsState((prev) => {
      const currentRows = [...(prev[globalIdx] || [])];
      if (!currentRows[setIdx]) return prev;
      const raw = currentRows[setIdx].kg;
      if (String(raw).trim() === '') {
        currentRows[setIdx] = { ...currentRows[setIdx], kg: '' };
      } else {
        currentRows[setIdx] = { ...currentRows[setIdx], kg: formatWeightStep250(raw) };
      }
      return { ...prev, [globalIdx]: currentRows };
    });
  };

  const handleAddExerciseToActiveSession = () => {
    if (!liveExercise) return;
    const updated = JSON.parse(JSON.stringify(activeSelections));
    const foundGroup = updated.find((s) => s.muscleGroup === liveMuscle);
    if (foundGroup) {
      if (!foundGroup.selectedExercises.includes(liveExercise)) {
        foundGroup.selectedExercises.push(liveExercise);
      }
    } else {
      updated.push({ muscleGroup: liveMuscle, selectedExercises: [liveExercise] });
    }
    setActiveSelections(updated);

    const nextSetsMap = {};
    const nextSavedMap = {};
    let idxCounter = 0;
    updated.forEach((sel) => {
      (sel.selectedExercises || []).forEach((ex) => {
        if (sessionSetsState[idxCounter]) {
          nextSetsMap[idxCounter] = sessionSetsState[idxCounter];
          nextSavedMap[idxCounter] = Boolean(savedExerciseKeys[idxCounter]);
        } else {
          nextSetsMap[idxCounter] = [{ kg: '', reps: '' }];
          nextSavedMap[idxCounter] = false;
        }
        idxCounter++;
      });
    });
    setSessionSetsState(nextSetsMap);
    setSavedExerciseKeys(nextSavedMap);
    recordWorkoutInteraction('add_live_session_exercise', {
      muscle_group: liveMuscle,
      exercise_name: liveExercise,
    });
  };

  const handleRemoveExerciseFromActiveSession = (sIdx, eIdx) => {
    const updated = JSON.parse(JSON.stringify(activeSelections));
    const removedEx = updated[sIdx]?.selectedExercises?.[eIdx];
    updated[sIdx].selectedExercises.splice(eIdx, 1);
    if (updated[sIdx].selectedExercises.length === 0) {
      updated.splice(sIdx, 1);
    }
    setActiveSelections(updated);
    recordWorkoutInteraction('remove_live_session_exercise', { exercise_name: removedEx || '' });
  };

  const persistWorkoutEntry = (dateStr, muscleGroup, exerciseName, setsData) => {
    let nextLogsSnapshot = muscleLogs;
    let nextPrsSnapshot = prs;

    setMuscleLogs((prev) => {
      const next = JSON.parse(JSON.stringify(prev || {}));
      if (!next[muscleGroup]) next[muscleGroup] = [];
      let dayLog = next[muscleGroup].find((l) => l.date === dateStr);
      if (!dayLog) {
        dayLog = { date: dateStr, exercises: [] };
        next[muscleGroup].push(dayLog);
      }
      const existingEx = dayLog.exercises.find((e) => e.name === exerciseName);
      if (existingEx) {
        existingEx.sets = setsData;
      } else {
        dayLog.exercises.push({ name: exerciseName, sets: setsData });
      }
      nextLogsSnapshot = next;
      writePersistenceValue('bip_muscle_logs', JSON.stringify(next));
      return next;
    });

    let maxKg = 0;
    let max1RM = 0;
    setsData.forEach((s) => {
      if (s.kg > maxKg) maxKg = s.kg;
      if (s.rm1 > max1RM) max1RM = s.rm1;
    });

    setPrs((prev) => {
      if (!prev[exerciseName] || maxKg > prev[exerciseName].maxKg) {
        const updatedPrs = {
          ...prev,
          [exerciseName]: { maxKg, max1RM, date: dateStr },
        };
        nextPrsSnapshot = updatedPrs;
        writePersistenceValue('bip_workout_prs', JSON.stringify(updatedPrs));
        return updatedPrs;
      }
      nextPrsSnapshot = prev;
      return prev;
    });

    syncMuscleLogsToNeon(nextLogsSnapshot, nextPrsSnapshot);
  };

  const handleSaveExerciseSets = (globalIdx, muscleGroup, exerciseName) => {
    const rows = sessionSetsState[globalIdx] || [];
    const hasData = rows.some(
      (r) => String(r.kg ?? '').trim() !== '' || String(r.reps ?? '').trim() !== ''
    );
    if (!hasData) {
      showBipModal('Notice', 'Please fill in at least one set with kg and reps before saving.');
      return;
    }

    const formattedRows = [];
    const setsData = rows.map((row, rIdx) => {
      const rawKg = parseFloat(row.kg) || 0;
      const kg = Math.round(rawKg * 4) / 4;
      formattedRows.push({ ...row, kg: formatWeightStep250(kg) });
      const reps = parseInt(row.reps, 10) || 0;
      const estimated1RM = reps > 0 ? Math.round((kg * (1 + reps / 30)) * 4) / 4 : kg;
      return { set: rIdx + 1, kg, reps, rm1: estimated1RM };
    });

    setSessionSetsState((prev) => ({ ...prev, [globalIdx]: formattedRows }));
    setSavedExerciseKeys((prev) => ({ ...prev, [globalIdx]: true }));

    const todayDate = new Date().toISOString().split('T')[0];
    persistWorkoutEntry(todayDate, muscleGroup, exerciseName, setsData);
    recordWorkoutInteraction('save_exercise_sets', {
      date: todayDate,
      muscle_group: muscleGroup,
      exercise_name: exerciseName,
      sets_count: setsData.length,
    });
  };

  const handleCancelWorkoutSession = () => {
    stopWorkoutTimer();
    setWorkoutSeconds(0);
    setSessionActive(false);
    setActiveSelections([]);
    setSessionSetsState({});
    setSavedExerciseKeys({});
    setIsRestRunning(false);
    setRestSeconds(restTargetSeconds);
    recordWorkoutInteraction('cancel_workout_session');
  };

  const handleFinalizeWorkoutLog = () => {
    hideBipModal();
    let updatedRoutines = savedRoutines;
    if (savedRoutines.length > 1 && activeRoutineName) {
      const index = savedRoutines.findIndex((r) => r.name === activeRoutineName);
      if (index >= 0) {
        const updated = [...savedRoutines];
        const [finished] = updated.splice(index, 1);
        updated.push(finished);
        updatedRoutines = updated;
        setSavedRoutines(updated);
        writePersistenceValue('bip_custom_routines', JSON.stringify(updated));
      }
    }
    syncWorkoutConfigToNeon({
      configured: true,
      hubOptIn: true,
      routines: updatedRoutines,
      customRoutinesStore,
    });
    recordWorkoutInteraction('finish_workout_session', {
      routine_name: activeRoutineName,
      duration_seconds: workoutSeconds,
    });
    handleCancelWorkoutSession();
    showBipModal(
      'Success',
      'Workout session saved successfully! Routine sequence updated for your next training day.'
    );
  };

  const allLoggedDates = useMemo(() => {
    const set = new Set(extraLogDates);
    Object.keys(muscleLogs || {}).forEach((mg) => {
      (muscleLogs[mg] || []).forEach((log) => {
        if (log?.date) set.add(log.date);
      });
    });
    return Array.from(set).sort((a, b) => new Date(b) - new Date(a));
  }, [muscleLogs, extraLogDates]);

  const handleLoadLogForEditing = (dateStr) => {
    setEditingDate(dateStr);
    const items = [];
    Object.keys(muscleLogs || {}).forEach((mg) => {
      const dayLog = (muscleLogs[mg] || []).find((l) => l.date === dateStr);
      if (dayLog) {
        (dayLog.exercises || []).forEach((ex, eIdx) => {
          items.push({
            uid: `${mg}_${ex.name}_${eIdx}_${Math.random().toString(36).slice(2, 6)}`,
            muscleGroup: mg,
            name: ex.name,
            sets: (ex.sets || []).map((s, sIdx) => ({
              set: s.set || sIdx + 1,
              kg: s.kg !== undefined && s.kg !== null && s.kg !== '' ? formatWeightStep250(s.kg) : '',
              reps: s.reps !== undefined && s.reps !== null && s.reps !== '' ? String(s.reps) : '',
            })),
          });
        });
      }
    });
    setEditDayExercises(items);
    recordWorkoutInteraction('view_history_workout_log', { date: dateStr });
  };

  const handleOpenNewLogDate = () => {
    if (!newLogDate) {
      showBipModal('Notice', 'Please select a valid date.');
      return;
    }
    setAddLogFormOpen(false);
    if (!allLoggedDates.includes(newLogDate)) {
      setExtraLogDates((prev) => [newLogDate, ...prev]);
    }
    handleLoadLogForEditing(newLogDate);
  };

  const handleAddEditSetRow = (exUid) => {
    setEditDayExercises((prev) =>
      prev.map((item) => {
        if (item.uid !== exUid) return item;
        return {
          ...item,
          sets: [...item.sets, { set: item.sets.length + 1, kg: '', reps: '' }],
        };
      })
    );
  };

  const handleEditSetChange = (exUid, setIdx, field, value) => {
    setEditDayExercises((prev) =>
      prev.map((item) => {
        if (item.uid !== exUid) return item;
        const nextSets = [...item.sets];
        nextSets[setIdx] = { ...nextSets[setIdx], [field]: value };
        return { ...item, sets: nextSets };
      })
    );
  };

  const handleEditSetKgBlur = (exUid, setIdx) => {
    setEditDayExercises((prev) =>
      prev.map((item) => {
        if (item.uid !== exUid) return item;
        const nextSets = [...item.sets];
        if (!nextSets[setIdx]) return item;
        const raw = nextSets[setIdx].kg;
        nextSets[setIdx] = {
          ...nextSets[setIdx],
          kg: String(raw).trim() === '' ? '' : formatWeightStep250(raw),
        };
        return { ...item, sets: nextSets };
      })
    );
  };

  const handleRemoveEditExercise = (exUid) => {
    setEditDayExercises((prev) => prev.filter((item) => item.uid !== exUid));
  };

  const handleAddExerciseToEditedDay = () => {
    if (!editAddExercise) return;
    setEditDayExercises((prev) => [
      ...prev,
      {
        uid: `added_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        muscleGroup: editAddMuscle,
        name: editAddExercise,
        sets: [{ set: 1, kg: '', reps: '' }],
      },
    ]);
  };

  const handleSaveEditedWorkoutLogDay = () => {
    if (!editingDate) return;
    const nextLogs = JSON.parse(JSON.stringify(muscleLogs || {}));
    Object.keys(nextLogs).forEach((mg) => {
      nextLogs[mg] = (nextLogs[mg] || []).filter((l) => l.date !== editingDate);
    });

    editDayExercises.forEach((exCard) => {
      const sets = exCard.sets.map((row, rIdx) => {
        const rawKg = parseFloat(row.kg) || 0;
        const kg = Math.round(rawKg * 4) / 4;
        const reps = parseInt(row.reps, 10) || 0;
        const estimated1RM = reps > 0 ? Math.round((kg * (1 + reps / 30)) * 4) / 4 : kg;
        return { set: rIdx + 1, kg, reps, rm1: estimated1RM };
      });

      if (!nextLogs[exCard.muscleGroup]) nextLogs[exCard.muscleGroup] = [];
      let dayLog = nextLogs[exCard.muscleGroup].find((l) => l.date === editingDate);
      if (!dayLog) {
        dayLog = { date: editingDate, exercises: [] };
        nextLogs[exCard.muscleGroup].push(dayLog);
      }
      dayLog.exercises.push({ name: exCard.name, sets });
    });

    setMuscleLogs(nextLogs);
    writePersistenceValue('bip_muscle_logs', JSON.stringify(nextLogs));
    syncMuscleLogsToNeon(nextLogs);
    recordWorkoutInteraction('save_edited_workout_log', { date: editingDate });
    setEditingDate(null);
    setEditDayExercises([]);
    showBipModal('Success', 'Workout log updated successfully!');
  };

  const handleDeleteEntireWorkoutDayLog = () => {
    if (!editingDate) return;
    const targetDate = editingDate;
    const nextLogs = JSON.parse(JSON.stringify(muscleLogs || {}));
    Object.keys(nextLogs).forEach((mg) => {
      nextLogs[mg] = (nextLogs[mg] || []).filter((l) => l.date !== targetDate);
    });
    setMuscleLogs(nextLogs);
    writePersistenceValue('bip_muscle_logs', JSON.stringify(nextLogs));
    if (!localMode) {
      fetch(buildApiUrl(`/api/workout/logs/${encodeURIComponent(targetDate)}`), {
        method: 'DELETE',
        credentials: 'include',
        headers: getAuthHeaders(false),
      }).catch(() => {});
    }
    recordWorkoutInteraction('delete_workout_log', { date: targetDate });
    setExtraLogDates((prev) => prev.filter((d) => d !== targetDate));
    setEditingDate(null);
    setEditDayExercises([]);
    showBipModal('Success', 'Workout log deleted successfully!');
  };

  const chartCardsData = useMemo(() => {
    const cards = [];
    Object.keys(muscleLogs || {}).forEach((mg) => {
      const logs = muscleLogs[mg] || [];
      if (logs.length === 0) return;

      const exSet = new Set();
      logs.forEach((log) => {
        (log.exercises || []).forEach((ex) => exSet.add(ex.name));
      });
      const availableExercises = Array.from(exSet);
      if (availableExercises.length === 0) return;

      const selectedEx =
        chartSelectedEx[mg] && availableExercises.includes(chartSelectedEx[mg])
          ? chartSelectedEx[mg]
          : availableExercises[0];

      const sortedLogs = [...logs].sort((a, b) => new Date(a.date) - new Date(b.date));
      const series = [];
      sortedLogs.forEach((log) => {
        const foundEx = (log.exercises || []).find((e) => e.name === selectedEx);
        if (foundEx && Array.isArray(foundEx.sets) && foundEx.sets.length > 0) {
          let totalKg = 0;
          let totalReps = 0;
          foundEx.sets.forEach((s) => {
            totalKg += (s.kg || 0) * (s.reps || 0);
            totalReps += s.reps || 0;
          });
          const avgWeight = totalReps > 0 ? Math.round((totalKg / totalReps) * 4) / 4 : 0;
          series.push({ date: log.date, value: avgWeight });
        }
      });

      const recentEntries = series.slice(-7);
      const isNarrow = viewportWidth < 460;

      let yLabels = ['--', '--', '--', '--'];
      let pointsString = '';
      let plotPoints = [];
      let descText = `No performance data logged yet for ${selectedEx}.`;

      if (recentEntries.length > 0) {
        const values = recentEntries.map((e) => e.value);
        let minVal = Math.floor(Math.min(...values) * 0.9);
        let maxVal = Math.ceil(Math.max(...values) * 1.1);
        if (minVal === maxVal) {
          minVal = 0;
          maxVal = maxVal * 1.2 || 100;
        }

        yLabels = [
          `${maxVal.toFixed(0)} kg`,
          `${(maxVal - (maxVal - minVal) * 0.33).toFixed(0)} kg`,
          `${(maxVal - (maxVal - minVal) * 0.66).toFixed(0)} kg`,
          `${minVal.toFixed(0)} kg`,
        ];

        const totalPoints = recentEntries.length;
        const xStep = totalPoints > 1 ? 600 / (totalPoints - 1) : 0;

        plotPoints = recentEntries.map((entry, idx) => {
          const x = totalPoints === 1 ? 350 : 50 + idx * xStep;
          const y = Math.round(180 - ((entry.value - minVal) / (maxVal - minVal)) * 180);
          pointsString += `${x},${y} `;
          const dParts = entry.date.split('-');
          const showDate = !isNarrow || idx === recentEntries.length - 1 || idx % 2 === 0;
          return {
            x,
            y,
            value: entry.value,
            dateLabel: `${dParts[1]}/${dParts[2]}`,
            showDate,
            isLast: idx === recentEntries.length - 1,
          };
        });

        descText = `Progressive overload tracking for ${selectedEx} across last ${recentEntries.length} sessions (weighted average reference).`;
      }

      const prRecord = prs[selectedEx];
      const prText = prRecord
        ? `Personal Record (PR): ${prRecord.maxKg} kg max load | Est. 1RM: ${prRecord.max1RM} kg (${prRecord.date})`
        : 'Personal Record (PR): No record yet.';

      cards.push({
        muscleGroup: mg,
        availableExercises,
        selectedEx,
        prText,
        yLabels,
        pointsString: pointsString.trim(),
        plotPoints,
        descText,
        isNarrow,
      });
    });
    return cards;
  }, [muscleLogs, chartSelectedEx, prs, viewportWidth]);

  const isWorkoutEnabled = isConfigured && hubOptIn;
  let flatActiveExerciseCounter = 0;
  const hideOverviewSections = !isWorkoutEnabled || sessionActive || showRoutinesList;

  return (
    <div className="row justify-content-center mb-0 pb-0">
      <style>{`
        .workout-page-root .form-check-input {
          accent-color: var(--accent-color) !important;
        }
        .workout-page-root .form-check-input:checked {
          background-color: var(--accent-color) !important;
          border-color: var(--accent-color) !important;
          background-image: url("data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20'%3e%3cpath fill='none' stroke='%23111111' stroke-linecap='round' stroke-linejoin='round' stroke-width='3' d='m6 10 3 3 6-6'/%3e%3c/svg%3e") !important;
        }
        .workout-page-root .form-check-input:focus {
          border-color: var(--accent-color) !important;
          box-shadow: 0 0 0 0.16rem color-mix(in srgb, var(--accent-color) 35%, transparent) !important;
        }
        .workout-page-root .bip-select-trigger,
        .workout-page-root select.form-select {
          border-color: var(--accent-color) !important;
        }
        .workout-page-root .bip-select-trigger:focus,
        .workout-page-root .bip-select-trigger[aria-expanded="true"],
        .workout-page-root select.form-select:focus {
          border-color: var(--accent-color) !important;
          box-shadow: 0 0 0 0.16rem color-mix(in srgb, var(--accent-color) 35%, transparent) !important;
          outline: none !important;
        }
        .workout-page-root .bip-select-menu {
          background-color: var(--bg-card, #18181b) !important;
          border: 1px solid var(--accent-color) !important;
          box-shadow: 0 10px 24px rgba(0, 0, 0, 0.35);
          scrollbar-color: var(--accent-color) transparent;
          scrollbar-width: thin;
        }
        .workout-page-root .bip-select-menu::-webkit-scrollbar {
          width: 6px;
        }
        .workout-page-root .bip-select-menu::-webkit-scrollbar-thumb {
          background: var(--accent-color);
          border-radius: 999px;
        }
        .workout-page-root .bip-select-option {
          background-color: transparent;
          color: var(--text-color, #ffffff);
          line-height: 1.25;
        }
        .workout-page-root .bip-select-option:hover,
        .workout-page-root .bip-select-option:focus-visible,
        .workout-page-root .bip-select-option.is-selected {
          background-color: var(--accent-color) !important;
          color: #111111 !important;
          outline: none;
        }
        .workout-page-root .bip-five-scroll {
          max-height: 195px !important;
          overflow-y: auto !important;
          scrollbar-color: var(--accent-color) transparent;
          scrollbar-width: thin;
        }
        .workout-page-root .bip-five-scroll::-webkit-scrollbar {
          width: 6px;
        }
        .workout-page-root .bip-five-scroll::-webkit-scrollbar-thumb {
          background: var(--accent-color);
          border-radius: 999px;
        }
        @media (max-width: 575.98px) {
          .workout-page-root .bip-edit-config-label {
            display: none !important;
          }
          .workout-page-root .bip-edit-config-btn {
            padding-left: 0.7rem !important;
            padding-right: 0.7rem !important;
          }
        }
      `}</style>

      <div
        className="col-lg-8 col-md-10 px-3 workout-page-root"
        style={{ width: '100%', maxWidth: '800px', margin: '0 auto' }}
      >
        <div className="text-center mb-4">
          <div
            className="d-inline-flex align-items-center justify-content-center rounded-circle p-3 mb-2 shadow-sm"
            style={{
              width: '70px',
              height: '70px',
              backgroundColor: 'color-mix(in srgb, var(--accent-color) 16%, transparent)',
              border: '1.5px solid var(--accent-color)',
            }}
          >
            <i className="bi bi-activity fs-2" style={{ color: 'var(--accent-color)' }}></i>
          </div>
          <h3 className="fw-bold theme-text-title mb-1">Workout Center</h3>
          <p className="small theme-text-sub">
            Build custom routines, manage body splits, and track progressive overload.
          </p>

          {isWorkoutEnabled && !sessionActive && (
            <div
              id="topActionButtonsWrapper"
              className="d-flex justify-content-center align-items-center gap-3 mt-3 flex-wrap"
            >
              <button
                type="button"
                className="btn px-4 py-2 fw-bold rounded-pill shadow"
                onClick={() => setShowRoutinesList((prev) => !prev)}
                style={{ backgroundColor: 'var(--accent-color)', color: '#111' }}
              >
                <i className="bi bi-play-fill me-1"></i> Start Training Session
              </button>
              <button
                type="button"
                className="btn px-4 py-2 fw-bold rounded-pill shadow btn-secondary bip-edit-config-btn"
                onClick={handleOpenConfigHub}
                title="Edit Configuration"
                aria-label="Edit Configuration"
              >
                <i className="bi bi-gear-fill"></i>
                <span className="bip-edit-config-label ms-1">Edit Configuration</span>
              </button>
            </div>
          )}
        </div>

        {!isWorkoutEnabled && (
          <div
            id="workoutConfigContainer"
            className="card rounded-4 shadow-lg border-secondary theme-card p-4 mb-0"
          >
            <div className="d-flex align-items-center justify-content-between p-3 rounded-3 theme-box-toggle border border-secondary mb-3">
              <div>
                <h6 className="fw-bold mb-1 theme-text-title">
                  <i className="bi bi-sliders me-2" style={{ color: 'var(--accent-color)' }}></i>
                  Workout Configuration Hub
                </h6>
                <span className="small theme-text-sub">
                  Configure custom workout routines or choose professional pre-made plans.
                </span>
              </div>
              <div className="form-check form-switch fs-4">
                <input
                  className="form-check-input custom-accent-switch"
                  type="checkbox"
                  role="switch"
                  id="workoutHubOptIn"
                  checked={hubOptIn}
                  onChange={(e) => handleToggleHubOptIn(e.target.checked)}
                />
              </div>
            </div>

            {configOpen && (
              <div id="workoutHubContent" className="pt-2">
                <div className="mb-4">
                  <label className="small fw-bold theme-text-title mb-2">Configuration Mode</label>
                  <div className="d-flex gap-2 flex-wrap">
                    <button
                      type="button"
                      id="modeCustomBtn"
                      className={`btn btn-sm px-4 py-2 rounded-pill fw-bold shadow-sm ${
                        configMode !== 'custom' ? 'btn-outline-secondary' : ''
                      }`}
                      onClick={handleSelectCustomMode}
                      style={
                        configMode === 'custom'
                          ? { backgroundColor: 'var(--accent-color)', color: '#111' }
                          : { backgroundColor: 'transparent', color: 'var(--text-color)' }
                      }
                    >
                      <i className="bi bi-tools me-1"></i> Create Custom Routines
                    </button>
                    <button
                      type="button"
                      id="modePresetBtn"
                      className={`btn btn-sm px-4 py-2 rounded-pill fw-bold shadow-sm ${
                        configMode !== 'preset' ? 'btn-outline-secondary' : ''
                      }`}
                      onClick={() => setConfigMode('preset')}
                      style={
                        configMode === 'preset'
                          ? { backgroundColor: 'var(--accent-color)', color: '#111' }
                          : { backgroundColor: 'transparent', color: 'var(--text-color)' }
                      }
                    >
                      <i className="bi bi-collection-fill me-1"></i> Select Ready-Made Routines
                    </button>
                  </div>
                </div>

                {configMode === 'custom' ? (
                  <div id="customConfigSection">
                    <div className="mb-4" style={{ maxWidth: '300px' }}>
                      <label className="small fw-bold theme-text-title mb-1">
                        Number of Routines
                      </label>
                      <span className="small theme-text-sub d-block mb-1">
                        Select how many custom workout routines to build.
                      </span>
                      <BipSelect
                        id="routineCountSelect"
                        className="border-secondary custom-select-dropdown"
                        value={routineCount}
                        onChange={handleRoutineCountChange}
                        options={[1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({
                          value: n,
                          label: `${n} ${n === 1 ? 'Routine' : 'Routines'}`,
                        }))}
                      />
                    </div>

                    <div
                      id="routineConfigBuildersContainer"
                      className="d-flex flex-column gap-3 mb-4"
                    >
                      {draftRoutines.map((routine, rIdx) => (
                        <div
                          key={routine.id}
                          className="p-3 rounded-3 theme-box-toggle border border-secondary"
                        >
                          <div className="mb-3">
                            <label
                              htmlFor={`routineName_${routine.id}`}
                              className="small fw-bold theme-text-title mb-1"
                            >
                              Routine {routine.id} Name
                            </label>
                            <input
                              type="text"
                              id={`routineName_${routine.id}`}
                              className="form-control theme-card theme-text-title"
                              value={routine.name}
                              onChange={(e) =>
                                handleDraftRoutineNameChange(rIdx, e.target.value)
                              }
                            />
                          </div>

                          <div className="d-flex flex-column gap-3 mb-3">
                            {routine.areas.map((area) => {
                              const baseList = EXERCISE_CATALOG[area.muscleGroup] || [];
                              const extraList = customAddedExercises[area.muscleGroup] || [];
                              const exercises = [...baseList, ...extraList];

                              return (
                                <div
                                  key={area.uid}
                                  className="p-3 rounded-3 border border-secondary theme-card body-area-block"
                                >
                                  <div className="d-flex justify-content-between align-items-center mb-2 gap-2">
                                    <BipSelect
                                      className="form-select-sm flex-grow-1 theme-card theme-text-title custom-select-dropdown"
                                      style={{ flex: '1 1 auto', minWidth: '160px' }}
                                      value={area.muscleGroup}
                                      onChange={(val) =>
                                        handleAreaMuscleChange(rIdx, area.uid, val)
                                      }
                                      options={MUSCLE_GROUPS.map((mg) => ({
                                        value: mg,
                                        label: mg,
                                      }))}
                                    />
                                    <button
                                      type="button"
                                      className="btn btn-sm btn-outline-danger py-0 px-2 flex-shrink-0"
                                      style={{ fontSize: '0.75rem' }}
                                      onClick={() => handleRemoveBodyArea(rIdx, area.uid)}
                                    >
                                      Remove
                                    </button>
                                  </div>

                                  <div className="mb-2 bip-five-scroll">
                                    {exercises.map((ex, eIdx) => {
                                      const chkId = `chk_${area.uid}_${eIdx}`;
                                      return (
                                        <div
                                          key={ex}
                                          className="form-check d-flex justify-content-between align-items-center pe-2"
                                        >
                                          <div>
                                            <input
                                              className="form-check-input"
                                              type="checkbox"
                                              id={chkId}
                                              checked={area.selectedExercises.includes(ex)}
                                              onChange={() =>
                                                handleToggleAreaExercise(rIdx, area.uid, ex)
                                              }
                                            />
                                            <label
                                              htmlFor={chkId}
                                              className="form-check-label small theme-text-title"
                                            >
                                              {ex}
                                            </label>
                                          </div>
                                          <div className="d-flex gap-1">
                                            <button
                                              type="button"
                                              className="btn btn-sm py-0 px-1 fw-bold shadow-sm"
                                              title="View Photo"
                                              style={{
                                                fontSize: '0.75rem',
                                                backgroundColor:
                                                  'color-mix(in srgb, var(--accent-color) 20%, transparent)',
                                                border: '1px solid var(--accent-color)',
                                                color: 'var(--accent-color)',
                                              }}
                                              onClick={() => handleOpenExerciseMedia(ex)}
                                            >
                                              <i className="bi bi-image"></i>
                                            </button>
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>

                                  <div className="text-end">
                                    <button
                                      type="button"
                                      className="btn btn-sm btn-link text-decoration-none p-0"
                                      style={{ fontSize: '0.8rem', color: 'var(--accent-color)' }}
                                      onClick={() =>
                                        handleOpenCustomExerciseModal(
                                          rIdx,
                                          area.uid,
                                          area.muscleGroup
                                        )
                                      }
                                    >
                                      <i className="bi bi-plus-circle me-1"></i> Add Custom Exercise
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>

                          <button
                            type="button"
                            className="btn btn-sm btn-outline-secondary px-3 rounded-pill fw-bold"
                            style={{
                              borderColor: 'rgba(255,255,255,0.2)',
                              color: 'var(--accent-color)',
                            }}
                            onClick={() => handleAddBodyArea(rIdx)}
                          >
                            <i className="bi bi-plus-circle me-1"></i> Add Body Area / Muscle Group
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div id="presetConfigSection">
                    <div className="mb-4" style={{ maxWidth: '390px' }}>
                      <label className="small fw-bold theme-text-title mb-1">
                        Select Professional Level
                      </label>
                      <span className="small theme-text-sub d-block mb-1">
                        Choose your experience level and execution style.
                      </span>
                      <BipSelect
                        id="presetLevelSelect"
                        className="border-secondary custom-select-dropdown"
                        value={presetLevel}
                        onChange={(val) => setPresetLevel(val)}
                        options={[
                          {
                            value: 'beginner',
                            label: 'Beginner (Foundational Split - 3 Days)',
                          },
                          {
                            value: 'intermediate',
                            label: 'Intermediate (Balanced Split - 4 Days)',
                          },
                          {
                            value: 'advanced',
                            label: 'Advanced (High-Performance Split - 5 Days)',
                          },
                        ]}
                      />
                    </div>

                    <div
                      id="presetRoutinePreviewContainer"
                      className="d-flex flex-column gap-3 mb-4"
                    >
                      {(PRESET_ROUTINES_DATA[presetLevel] || []).map((r) => (
                        <div
                          key={r.id}
                          className="p-3 rounded-3 theme-box-toggle border border-secondary"
                        >
                          <h6 className="fw-bold mb-2" style={{ color: 'var(--accent-color)' }}>
                            {r.name}
                          </h6>
                          <div className="mb-2">
                            {r.selections.map((sel) => (
                              <div key={sel.muscleGroup}>
                                <div className="small fw-bold theme-text-title mb-1">
                                  {sel.muscleGroup}:
                                </div>
                                <ul className="small theme-text-sub ps-3 mb-2">
                                  {sel.selectedExercises.map((ex) => (
                                    <li key={ex}>{ex}</li>
                                  ))}
                                </ul>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="text-center mt-4">
                  <button
                    type="button"
                    className="btn px-5 py-2 fw-bold rounded-pill shadow"
                    onClick={handleSaveWorkoutConfiguration}
                    style={{ backgroundColor: 'var(--accent-color)', color: '#111' }}
                  >
                    Save Configuration
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {isWorkoutEnabled && sessionActive && (
          <div
            id="workoutTimersBar"
            className="card rounded-4 shadow-lg border-secondary theme-card p-3 mb-3"
            style={{
              position: 'sticky',
              top: '1rem',
              zIndex: 1020,
              backdropFilter: 'blur(8px)',
            }}
          >
            <div className="row align-items-center text-center gy-3">
              <div className="col-md-4 col-sm-6 border-end-md border-secondary">
                <span className="text-uppercase small theme-text-sub d-block mb-1">
                  <i
                    className="bi bi-stopwatch me-1"
                    style={{ color: 'var(--accent-color)' }}
                  ></i>{' '}
                  Total Workout Time
                </span>
                <span
                  id="workoutSessionTimerDisplay"
                  className="fs-3 fw-bold font-monospace"
                  style={{ color: 'var(--accent-color)' }}
                >
                  {formatWorkoutClock(workoutSeconds)}
                </span>
              </div>

              <div className="col-md-4 col-sm-6 border-end-md border-secondary">
                <div className="d-flex justify-content-between align-items-center px-2 mb-1">
                  <span className="text-uppercase small theme-text-sub">
                    <i className="bi bi-hourglass-split me-1 text-info"></i> Rest Timer
                  </span>
                  <BipSelect
                    id="restTargetSelect"
                    className="form-select-sm w-auto py-1 ps-2 pe-4 custom-select-dropdown"
                    style={{ fontSize: '0.75rem', minWidth: '95px' }}
                    value={restTargetSeconds}
                    onChange={(val) => {
                      const target = parseInt(val, 10);
                      setRestTargetSeconds(target);
                      setRestSeconds(target);
                    }}
                    options={[
                      { value: 30, label: '30s' },
                      { value: 60, label: '1m 00s' },
                      { value: 90, label: '1m 30s' },
                      { value: 120, label: '2m 00s' },
                      { value: 180, label: '3m 00s' },
                    ]}
                  />
                </div>
                <div className="d-flex align-items-center justify-content-center gap-2">
                  <span
                    id="restTimerDisplay"
                    className="fs-3 fw-bold font-monospace text-info"
                  >
                    {formatRestClock(restSeconds)}
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-info rounded-circle p-0"
                    style={{ width: '32px', height: '32px' }}
                    onClick={() => setIsRestRunning((prev) => !prev)}
                    title="Start/Pause Rest"
                  >
                    <i className={`bi ${isRestRunning ? 'bi-pause-fill' : 'bi-play-fill'}`}></i>
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary rounded-circle p-0"
                    style={{ width: '32px', height: '32px' }}
                    onClick={() => {
                      setIsRestRunning(false);
                      setRestSeconds(restTargetSeconds);
                    }}
                    title="Reset Rest Timer"
                  >
                    <i className="bi bi-arrow-counterclockwise"></i>
                  </button>
                </div>
              </div>

              <div className="col-md-4 col-12 d-flex justify-content-center gap-2">
                <button
                  type="button"
                  className="btn btn-success fw-bold px-3 py-2 rounded-3"
                  onClick={() =>
                    showBipModal(
                      'Finish Workout',
                      `🏆 Great Job! Total workout time: ${formatWorkoutClock(
                        workoutSeconds
                      )}. Would you like to finish and save this workout session?`,
                      true
                    )
                  }
                >
                  <i className="bi bi-check-circle-fill me-1"></i> Finish Workout
                </button>
                <button
                  type="button"
                  className="btn btn-outline-danger fw-bold px-3 py-2 rounded-3"
                  onClick={handleCancelWorkoutSession}
                >
                  <i className="bi bi-x-circle me-1"></i> Cancel
                </button>
              </div>
            </div>
          </div>
        )}

        {isWorkoutEnabled && showRoutinesList && !sessionActive && (
          <div
            id="workoutDashboardView"
            className="card rounded-4 shadow-lg border-secondary theme-card p-4 mb-0"
          >
            <div className="d-flex align-items-center justify-content-between mb-3">
              <h5 className="fw-bold theme-text-title mb-0">
                <i
                  className="bi bi-journal-bookmark-fill me-2"
                  style={{ color: 'var(--accent-color)' }}
                ></i>
                Select Workout Routine
              </h5>
              <button
                type="button"
                className="btn btn-sm btn-secondary px-3 rounded-pill bip-edit-config-btn"
                onClick={handleOpenConfigHub}
                title="Edit Configuration"
              >
                <i className="bi bi-gear-fill"></i>
                <span className="bip-edit-config-label ms-1">Edit Configuration</span>
              </button>
            </div>

            <div id="routinesDropdownContainer" className="pt-2">
              <p className="small theme-text-sub mb-3">
                Choose one of your configured routines below to start training (Next upcoming routine
                is highlighted first):
              </p>

              <div id="workoutRoutinesContainer" className="row g-3 mb-4">
                {savedRoutines.length === 0 ? (
                  <span className="small theme-text-sub">No routines configured yet.</span>
                ) : (
                  savedRoutines.map((r, idx) => {
                    const isFirst = idx === 0;
                    return (
                      <div key={r.id || r.name} className="col-md-6">
                        <div
                          className={`card theme-card p-3 h-100 rounded-3 routine-card-box ${
                            isFirst ? 'border-warning shadow-sm' : 'border-secondary'
                          }`}
                        >
                          {isFirst && (
                            <>
                              <span className="badge bg-warning text-dark mb-2">
                                Up Next Today
                              </span>
                              <br />
                            </>
                          )}
                          <h6 className="fw-bold mb-2" style={{ color: 'var(--accent-color)' }}>
                            {r.name}
                          </h6>
                          <div className="mb-3 flex-grow-1">
                            {r.selections && r.selections.length > 0 ? (
                              r.selections.map((sel) => (
                                <div key={sel.muscleGroup}>
                                  <div className="small fw-bold theme-text-title mb-1">
                                    {sel.muscleGroup}:
                                  </div>
                                  <ul className="small theme-text-sub ps-3 mb-2">
                                    {(sel.selectedExercises || []).map((ex) => (
                                      <li key={ex}>{ex}</li>
                                    ))}
                                  </ul>
                                </div>
                              ))
                            ) : (
                              <span className="small theme-text-sub">
                                No exercises selected.
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-success fw-bold rounded-pill w-100"
                            onClick={() => handlePerformRoutine(r.name, r.selections || [])}
                          >
                            <i className="bi bi-play-fill me-1"></i> Perform Routine
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="text-center">
                <button
                  type="button"
                  className="btn btn-secondary px-5 py-2 fw-bold rounded-pill shadow"
                  onClick={() => setShowRoutinesList(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}

        {isWorkoutEnabled && sessionActive && (
          <div
            id="activeExecutionPanel"
            className="card rounded-4 shadow-lg border-secondary theme-card p-4 mb-0"
          >
            <div className="d-flex justify-content-between align-items-center mb-3">
              <h5 className="fw-bold theme-text-title mb-0">
                <i
                  className="bi bi-card-checklist me-2"
                  style={{ color: 'var(--accent-color)' }}
                ></i>
                Live Execution &amp; Weight Log
              </h5>
              <span
                id="activeRoutineTitleBadge"
                className="badge fs-6 px-3 py-1"
                style={{ backgroundColor: 'var(--accent-color)', color: '#111' }}
              >
                {activeRoutineName || 'Routine 1'}
              </span>
            </div>

            <div id="activeExercisesList" className="mb-3">
              {activeSelections.length === 0 ? (
                <span className="small theme-text-sub">No exercises in this routine.</span>
              ) : (
                activeSelections.map((sel, sIdx) => (
                  <div key={`${sel.muscleGroup}_${sIdx}`}>
                    <h6 className="fw-bold theme-text-title mt-3 mb-2">{sel.muscleGroup}</h6>
                    {(sel.selectedExercises || []).map((ex, eIdx) => {
                      const currentGlobalIdx = flatActiveExerciseCounter++;
                      const isSaved = Boolean(savedExerciseKeys[currentGlobalIdx]);
                      const rows = sessionSetsState[currentGlobalIdx] || [{ kg: '', reps: '' }];
                      const { lastRefLabel, maxWeightLabel } = getExerciseWeightStats(
                        sel.muscleGroup,
                        ex
                      );

                      return (
                        <div
                          key={`${sel.muscleGroup}_${ex}_${eIdx}`}
                          className="card theme-card border-secondary p-3 mb-3 rounded-3 exercise-log-card"
                          style={isSaved ? { borderColor: 'var(--accent-color)' } : undefined}
                        >
                          <div className="d-flex justify-content-between align-items-center mb-2">
                            <div className="d-flex align-items-center gap-2">
                              <strong className="theme-text-title fs-6">{ex}</strong>
                              <div className="d-flex gap-1">
                                <button
                                  type="button"
                                  className="btn btn-sm py-0 px-1 fw-bold shadow-sm"
                                  title="View Photo"
                                  style={{
                                    fontSize: '0.75rem',
                                    backgroundColor:
                                      'color-mix(in srgb, var(--accent-color) 20%, transparent)',
                                    border: '1px solid var(--accent-color)',
                                    color: 'var(--accent-color)',
                                  }}
                                  onClick={() => handleOpenExerciseMedia(ex)}
                                >
                                  <i className="bi bi-image"></i>
                                </button>
                              </div>
                            </div>
                            <div className="d-flex align-items-center gap-2">
                              {isSaved && <span className="badge bg-secondary">Saved</span>}
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-danger py-0 px-2"
                                style={{ fontSize: '0.75rem' }}
                                onClick={() =>
                                  handleRemoveExerciseFromActiveSession(sIdx, eIdx)
                                }
                              >
                                Delete
                              </button>
                            </div>
                          </div>

                          {(lastRefLabel || maxWeightLabel) && (
                            <div
                              className="small theme-text-sub mb-2 d-flex flex-wrap gap-3"
                              style={{ fontSize: '0.75rem' }}
                            >
                              <span>
                                <i
                                  className="bi bi-clock-history me-1"
                                  style={{ color: 'var(--accent-color)' }}
                                ></i>
                                Last weight: <strong>{lastRefLabel || '--'}</strong>
                              </span>
                              <span>
                                <i
                                  className="bi bi-trophy-fill me-1"
                                  style={{ color: 'var(--accent-color)' }}
                                ></i>
                                Max weight: <strong>{maxWeightLabel || '--'}</strong>
                              </span>
                            </div>
                          )}

                          <div className="d-flex flex-column gap-2 mb-3">
                            {rows.map((row, rIdx) => (
                              <div key={rIdx} className="row g-2 align-items-center set-row">
                                <div className="col-3">
                                  <span className="small theme-text-sub">Set {rIdx + 1}</span>
                                </div>
                                <div className="col-4">
                                  <div className="input-group input-group-sm">
                                    <input
                                      type="number"
                                      step="0.25"
                                      min="0"
                                      disabled={isSaved}
                                      className="form-control form-control-sm"
                                      value={row.kg}
                                      onChange={(e) =>
                                        handleSetFieldChange(
                                          currentGlobalIdx,
                                          rIdx,
                                          'kg',
                                          e.target.value
                                        )
                                      }
                                      onBlur={() => handleSetKgBlur(currentGlobalIdx, rIdx)}
                                    />
                                    <span className="input-group-text border-secondary small px-2">
                                      kg
                                    </span>
                                  </div>
                                </div>
                                <div className="col-4">
                                  <div className="input-group input-group-sm">
                                    <input
                                      type="number"
                                      step="1"
                                      min="0"
                                      disabled={isSaved}
                                      className="form-control form-control-sm"
                                      value={row.reps}
                                      onChange={(e) =>
                                        handleSetFieldChange(
                                          currentGlobalIdx,
                                          rIdx,
                                          'reps',
                                          e.target.value
                                        )
                                      }
                                    />
                                    <span className="input-group-text border-secondary small px-2">
                                      reps
                                    </span>
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>

                          <div className="d-flex justify-content-between align-items-center">
                            <button
                              type="button"
                              className="btn btn-sm btn-link text-decoration-none p-0"
                              style={{ fontSize: '0.8rem', color: 'var(--accent-color)' }}
                              onClick={() => handleAddSetRow(currentGlobalIdx)}
                            >
                              <i className="bi bi-plus-circle me-1"></i> Add Set
                            </button>
                            <button
                              type="button"
                              disabled={isSaved}
                              className={`btn btn-sm px-4 fw-bold rounded-pill shadow ${
                                isSaved ? 'btn-success' : ''
                              }`}
                              style={
                                isSaved
                                  ? { fontSize: '0.8rem' }
                                  : {
                                      backgroundColor: 'var(--accent-color)',
                                      color: '#111',
                                      fontSize: '0.8rem',
                                    }
                              }
                              onClick={() =>
                                handleSaveExerciseSets(currentGlobalIdx, sel.muscleGroup, ex)
                              }
                            >
                              {isSaved ? (
                                <>
                                  <i className="bi bi-check-circle-fill me-1"></i>Saved ✓
                                </>
                              ) : (
                                'Save Exercise'
                              )}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))
              )}
            </div>

            <div className="p-3 rounded-3 theme-box-toggle border border-secondary text-center">
              <h6 className="fw-bold small theme-text-title mb-2">
                Need to perform an extra exercise today?
              </h6>
              <div className="row g-2 justify-content-center align-items-center">
                <div className="col-md-4">
                  <BipSelect
                    id="liveAddMuscleSelect"
                    className="form-select-sm border-secondary custom-select-dropdown"
                    value={liveMuscle}
                    onChange={(val) => setLiveMuscle(val)}
                    options={MUSCLE_GROUPS.map((mg) => ({ value: mg, label: mg }))}
                  />
                </div>
                <div className="col-md-5">
                  <BipSelect
                    id="liveAddExerciseSelect"
                    className="form-select-sm border-secondary custom-select-dropdown"
                    value={liveExercise}
                    onChange={(val) => setLiveExercise(val)}
                    options={[
                      ...(EXERCISE_CATALOG[liveMuscle] || []),
                      ...(customAddedExercises[liveMuscle] || []),
                    ].map((ex) => ({ value: ex, label: ex }))}
                  />
                </div>
                <div className="col-md-3">
                  <button
                    type="button"
                    className="btn btn-sm w-100 fw-bold rounded-pill shadow"
                    onClick={handleAddExerciseToActiveSession}
                    style={{ backgroundColor: 'var(--accent-color)', color: '#111' }}
                  >
                    <i className="bi bi-plus-circle me-1"></i> Add Exercise
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {!hideOverviewSections && chartCardsData.length > 0 && (
          <div id="workoutChartsSection">
            <div id="dynamicExerciseChartsContainer">
              {chartCardsData.map((card) => (
                <div
                  key={card.muscleGroup}
                  className="card rounded-4 shadow-lg border-secondary theme-card p-4 mb-3"
                >
                  <div className="d-flex flex-wrap align-items-center justify-content-between mb-3 gap-2">
                    <h5 className="fw-bold theme-text-title mb-0">
                      <i
                        className="bi bi-graph-up me-2"
                        style={{ color: 'var(--accent-color)' }}
                      ></i>
                      {card.muscleGroup} Progression
                    </h5>
                    <div style={{ maxWidth: '240px' }}>
                      <BipSelect
                        className="form-select-sm border-secondary custom-select-dropdown"
                        value={card.selectedEx}
                        onChange={(val) =>
                          setChartSelectedEx((prev) => ({
                            ...prev,
                            [card.muscleGroup]: val,
                          }))
                        }
                        options={card.availableExercises.map((ex) => ({
                          value: ex,
                          label: ex,
                        }))}
                      />
                    </div>
                  </div>

                  <div
                    className="mb-3 p-2 rounded-3 theme-box-toggle border border-secondary text-center small fw-bold"
                    style={{ color: 'var(--accent-color)' }}
                  >
                    <i className="bi bi-trophy-fill me-1"></i> {card.prText}
                  </div>

                  <div className="p-3 rounded-3 theme-box-toggle border border-secondary mb-3">
                    <div className="d-flex" style={{ height: '220px' }}>
                      <div
                        className="d-flex flex-column justify-content-between text-end pe-2 theme-text-sub small fw-bold"
                        style={{
                          width: '55px',
                          fontSize: '0.75rem',
                          height: '180px',
                          borderRight: '1px solid rgba(255,255,255,0.2)',
                        }}
                      >
                        {card.yLabels.map((lbl, i) => (
                          <span key={i}>{lbl}</span>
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
                          className="position-absolute w-100 h-100 top-0 start-0"
                          style={{ zIndex: 2 }}
                          viewBox="0 0 700 220"
                          preserveAspectRatio="none"
                        >
                          <polyline
                            fill="none"
                            stroke="var(--accent-color)"
                            strokeWidth="3"
                            points={card.pointsString}
                          />
                          <g>
                            {card.plotPoints.map((pt, pIdx) => (
                              <g key={pIdx}>
                                <circle
                                  cx={pt.x}
                                  cy={pt.y}
                                  r={card.isNarrow ? '4.5' : '5'}
                                  fill="var(--accent-color)"
                                />
                                <text
                                  x={pt.x}
                                  y={pt.y < 20 ? pt.y + 16 : pt.y - 10}
                                  fill="currentColor"
                                  fontSize={card.isNarrow ? '9.5' : '11'}
                                  fontWeight="bold"
                                  textAnchor="middle"
                                >
                                  {pt.value} kg
                                </text>
                                {pt.showDate && (
                                  <text
                                    x={pt.x}
                                    y={205}
                                    fill={pt.isLast ? 'var(--accent-color)' : '#a0aec0'}
                                    fontSize={card.isNarrow ? '9.5' : '10'}
                                    fontWeight="bold"
                                    textAnchor="middle"
                                  >
                                    {pt.dateLabel}
                                  </text>
                                )}
                              </g>
                            ))}
                          </g>
                        </svg>
                      </div>
                    </div>
                    <div className="text-center mt-3">
                      <span className="small theme-text-sub">{card.descText}</span>
                    </div>
                  </div>

                  <div className="p-3 rounded-3 theme-box-toggle border border-secondary">
                    <h6 className="fw-bold small theme-text-title mb-1">
                      <i
                        className="bi bi-info-circle-fill me-1"
                        style={{ color: 'var(--accent-color)' }}
                      ></i>
                      Progression Tracking &amp; Analytics
                    </h6>
                    <p className="small theme-text-sub mb-0">
                      This chart evaluates your progressive overload for {card.muscleGroup} exercises by
                      calculating the weighted average load across recent training sessions.
                      Consistently increasing your working weight or repetition volume directly drives
                      muscle growth and strength adaptations.
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {!hideOverviewSections && (
          <div
            id="workoutHistoryManagementContainer"
            className="card rounded-4 shadow-lg border-secondary theme-card p-4 mb-0"
          >
            <div className="d-flex align-items-center justify-content-between mb-3">
              <h5 className="fw-bold theme-text-title mb-0">
                <i
                  className="bi bi-calendar2-week me-2"
                  style={{ color: 'var(--accent-color)' }}
                ></i>
                Historical Workout Logs &amp; Management
              </h5>
              <button
                type="button"
                className="btn btn-sm btn-secondary px-3 rounded-pill"
                onClick={() => {
                  setHistoryListOpen((prev) => !prev);
                  setEditingDate(null);
                  setAddLogFormOpen(false);
                }}
              >
                <i className="bi bi-list-check me-1"></i> View &amp; Edit Past Logs
              </button>
            </div>

            {historyListOpen && (
              <div id="workoutLogsListSection" className="pt-2">
                <p className="small theme-text-sub mb-2">
                  Select a date below to load, view and edit the detailed exercises, sets, weights
                  and sequences performed on that day:
                </p>
                <div className="mb-3">
                  <button
                    type="button"
                    className="btn btn-sm px-4 py-2 fw-bold rounded-pill shadow"
                    onClick={() => setAddLogFormOpen((prev) => !prev)}
                    style={{ backgroundColor: 'var(--accent-color)', color: '#111' }}
                  >
                    <i className="bi bi-plus-circle me-1"></i> Add Log
                  </button>
                </div>

                {addLogFormOpen && (
                  <div
                    id="addPastWorkoutLogFormSection"
                    className="p-3 rounded-3 theme-box-toggle border border-secondary mb-3"
                  >
                    <label
                      htmlFor="newWorkoutLogDateInput"
                      className="small fw-bold theme-text-title mb-1"
                    >
                      Select Log Date
                    </label>
                    <div className="d-flex gap-2 flex-wrap align-items-center">
                      <input
                        type="date"
                        id="newWorkoutLogDateInput"
                        className="form-control form-control-sm border-secondary"
                        style={{ maxWidth: '220px' }}
                        value={newLogDate}
                        onChange={(e) => setNewLogDate(e.target.value)}
                      />
                      <button
                        type="button"
                        className="btn btn-sm px-4 py-2 fw-bold rounded-pill shadow"
                        onClick={handleOpenNewLogDate}
                        style={{ backgroundColor: 'var(--accent-color)', color: '#111' }}
                      >
                        Continue
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm px-3 py-2 fw-bold rounded-pill btn-secondary"
                        onClick={() => setAddLogFormOpen(false)}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                <div
                  id="workoutLoggedDatesContainer"
                  className="d-flex flex-column gap-2 mb-3 bip-five-scroll"
                >
                  {allLoggedDates.length === 0 ? (
                    <span className="small theme-text-sub">No history logs found.</span>
                  ) : (
                    allLoggedDates.map((dateStr) => {
                      const isEditingThisDate = editingDate === dateStr;
                      return (
                        <div key={dateStr} className="d-flex flex-column gap-2">
                          <button
                            type="button"
                            className={`btn btn-sm text-start d-flex justify-content-between align-items-center py-2 px-3 rounded-3 ${
                              isEditingThisDate ? 'btn-outline-warning' : 'btn-outline-secondary'
                            }`}
                            onClick={() => handleLoadLogForEditing(dateStr)}
                          >
                            <span>
                              <i
                                className="bi bi-calendar-event me-2"
                                style={{ color: 'var(--accent-color)' }}
                              ></i>
                              {dateStr}
                            </span>
                            <span className="small theme-text-sub">View &amp; Edit</span>
                          </button>

                          {isEditingThisDate && (
                            <div
                              id="workoutDateEditFormSection"
                              className="pt-3 border-top border-secondary mt-2"
                            >
                              <div className="d-flex justify-content-between align-items-center mb-3">
                                <h6
                                  className="fw-bold mb-0"
                                  style={{ color: 'var(--accent-color)' }}
                                >
                                  Editing Workout Log for:{' '}
                                  <span className="theme-text-title">{editingDate}</span>
                                </h6>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-outline-danger py-0 px-2"
                                  style={{ fontSize: '0.8rem' }}
                                  onClick={handleDeleteEntireWorkoutDayLog}
                                >
                                  Delete Full Log
                                </button>
                              </div>

                              <div
                                id="editDayExercisesContainer"
                                className="d-flex flex-column gap-3 mb-3 bip-five-scroll"
                              >
                                {editDayExercises.length === 0 ? (
                                  <span className="small theme-text-sub">
                                    No exercises recorded for this date.
                                  </span>
                                ) : (
                                  editDayExercises.map((exCard) => (
                                    <div
                                      key={exCard.uid}
                                      className="p-3 rounded-3 border border-secondary theme-card edit-ex-card"
                                    >
                                      <div className="d-flex justify-content-between align-items-center mb-2">
                                        <div className="d-flex align-items-center gap-2">
                                          <strong className="theme-text-title small">
                                            {exCard.muscleGroup} — {exCard.name}
                                          </strong>
                                          <button
                                            type="button"
                                            className="btn btn-sm py-0 px-1 fw-bold shadow-sm"
                                            title="View Photo"
                                            style={{
                                              fontSize: '0.75rem',
                                              backgroundColor:
                                                'color-mix(in srgb, var(--accent-color) 20%, transparent)',
                                              border: '1px solid var(--accent-color)',
                                              color: 'var(--accent-color)',
                                            }}
                                            onClick={() => handleOpenExerciseMedia(exCard.name)}
                                          >
                                            <i className="bi bi-image"></i>
                                          </button>
                                        </div>
                                        <button
                                          type="button"
                                          className="btn btn-sm btn-outline-danger py-0 px-2"
                                          style={{ fontSize: '0.75rem' }}
                                          onClick={() => handleRemoveEditExercise(exCard.uid)}
                                        >
                                          Delete Exercise
                                        </button>
                                      </div>

                                      <div className="d-flex flex-column gap-1 mb-2">
                                        {exCard.sets.map((s, sIdx) => (
                                          <div
                                            key={sIdx}
                                            className="row g-2 align-items-center mb-1 edit-set-row"
                                          >
                                            <div className="col-3">
                                              <span className="small theme-text-sub">
                                                Set {sIdx + 1}
                                              </span>
                                            </div>
                                            <div className="col-4">
                                              <div className="input-group input-group-sm">
                                                <input
                                                  type="number"
                                                  step="0.25"
                                                  min="0"
                                                  className="form-control form-control-sm"
                                                  value={s.kg}
                                                  onChange={(e) =>
                                                    handleEditSetChange(
                                                      exCard.uid,
                                                      sIdx,
                                                      'kg',
                                                      e.target.value
                                                    )
                                                  }
                                                  onBlur={() => handleEditSetKgBlur(exCard.uid, sIdx)}
                                                />
                                                <span className="input-group-text border-secondary small px-2">
                                                  kg
                                                </span>
                                              </div>
                                            </div>
                                            <div className="col-4">
                                              <div className="input-group input-group-sm">
                                                <input
                                                  type="number"
                                                  step="1"
                                                  min="0"
                                                  className="form-control form-control-sm"
                                                  value={s.reps}
                                                  onChange={(e) =>
                                                    handleEditSetChange(
                                                      exCard.uid,
                                                      sIdx,
                                                      'reps',
                                                      e.target.value
                                                    )
                                                  }
                                                />
                                                <span className="input-group-text border-secondary small px-2">
                                                  reps
                                                </span>
                                              </div>
                                            </div>
                                          </div>
                                        ))}
                                      </div>

                                      <div>
                                        <button
                                          type="button"
                                          className="btn btn-sm btn-link text-decoration-none p-0"
                                          style={{ fontSize: '0.8rem', color: 'var(--accent-color)' }}
                                          onClick={() => handleAddEditSetRow(exCard.uid)}
                                        >
                                          <i className="bi bi-plus-circle me-1"></i> Add Set
                                        </button>
                                      </div>
                                    </div>
                                  ))
                                )}
                              </div>

                              <div className="mb-3 p-3 rounded-3 theme-box-toggle border border-secondary">
                                <h6 className="fw-bold small theme-text-title mb-2">
                                  Add Missing Exercise to this Date
                                </h6>
                                <div className="row g-2 align-items-center">
                                  <div className="col-md-4">
                                    <BipSelect
                                      id="editDayAddMuscle"
                                      className="form-select-sm border-secondary custom-select-dropdown"
                                      value={editAddMuscle}
                                      onChange={(val) => setEditAddMuscle(val)}
                                      options={MUSCLE_GROUPS.map((mg) => ({ value: mg, label: mg }))}
                                    />
                                  </div>
                                  <div className="col-md-5">
                                    <BipSelect
                                      id="editDayAddExercise"
                                      className="form-select-sm border-secondary custom-select-dropdown"
                                      value={editAddExercise}
                                      onChange={(val) => setEditAddExercise(val)}
                                      options={[
                                        ...(EXERCISE_CATALOG[editAddMuscle] || []),
                                        ...(customAddedExercises[editAddMuscle] || []),
                                      ].map((ex) => ({ value: ex, label: ex }))}
                                    />
                                  </div>
                                  <div className="col-md-3">
                                    <button
                                      type="button"
                                      className="btn btn-sm w-100 fw-bold rounded-pill shadow"
                                      onClick={handleAddExerciseToEditedDay}
                                      style={{ backgroundColor: 'var(--accent-color)', color: '#111' }}
                                    >
                                      Add
                                    </button>
                                  </div>
                                </div>
                              </div>

                              <div className="text-center">
                                <button
                                  type="button"
                                  className="btn btn-sm px-4 py-2 fw-bold rounded-pill shadow"
                                  onClick={handleSaveEditedWorkoutLogDay}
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
            <div className="modal-body theme-text-title">
              <div
                style={
                  viewportWidth < 460
                    ? { fontSize: '0.85rem', lineHeight: '1.35' }
                    : undefined
                }
              >
                <p className="mb-0">{modalMessage}</p>
              </div>
            </div>
            <div className="modal-footer border-top border-secondary">
              {modalFinishConfirm ? (
                <>
                  <button
                    type="button"
                    className="btn btn-sm px-4 py-2 fw-bold rounded-pill shadow"
                    onClick={handleFinalizeWorkoutLog}
                    style={{ backgroundColor: 'var(--accent-color)', color: '#111' }}
                  >
                    Confirm &amp; Save
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm px-4 py-2 fw-bold rounded-pill shadow btn-secondary"
                    data-bs-dismiss="modal"
                  >
                    Cancel (Keep Running)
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

      <div
        ref={addCustomExModalRef}
        className="modal fade"
        id="addCustomExerciseModal"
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
                <i className="bi bi-plus-circle me-2"></i>Add Custom Exercise
              </h5>
              <button
                type="button"
                className="btn-close btn-close-white"
                data-bs-dismiss="modal"
                aria-label="Close"
              ></button>
            </div>
            <div className="modal-body">
              <div className="mb-3">
                <label className="small fw-bold theme-text-title mb-1">Target Body Area</label>
                <input
                  type="text"
                  className="form-control form-control-sm border-secondary custom-select-dropdown"
                  value={customExMuscle}
                  disabled
                />
              </div>
              <div className="mb-3">
                <label
                  htmlFor="customExerciseNameInput"
                  className="small fw-bold theme-text-title mb-1"
                >
                  Exercise Name
                </label>
                <input
                  type="text"
                  id="customExerciseNameInput"
                  className="form-control form-control-sm border-secondary custom-select-dropdown"
                  placeholder="e.g., Cable Crossover Variation"
                  value={customExName}
                  onChange={(e) => setCustomExName(e.target.value)}
                />
              </div>
            </div>
            <div className="modal-footer border-top border-secondary">
              <button
                type="button"
                className="btn btn-sm px-4 py-2 fw-bold rounded-pill shadow btn-secondary"
                data-bs-dismiss="modal"
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-sm px-4 py-2 fw-bold rounded-pill shadow"
                onClick={handleSaveCustomExercise}
                style={{ backgroundColor: 'var(--accent-color)', color: '#111' }}
              >
                Add Exercise
              </button>
            </div>
          </div>
        </div>
      </div>

      <div
        ref={exerciseMediaModalRef}
        className="modal fade"
        id="exerciseMediaModal"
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
                {mediaTargetExercise || 'Exercise Media'}
              </h5>
              <button
                type="button"
                className="btn-close btn-close-white"
                data-bs-dismiss="modal"
                aria-label="Close"
              ></button>
            </div>
            <div className="modal-body">
              {!isCustomExercise(mediaTargetExercise) ? (
                <div className="text-center">
                  <div className="d-flex flex-column align-items-center gap-3">
                    {getExerciseMediaFiles(mediaTargetExercise).map((v) => {
                      const src = `/img/flat/${encodeURIComponent(v.fileName)}`;
                      if (brokenFlatImgs[src]) return null;
                      return (
                        <img
                          key={v.fileName}
                          src={src}
                          alt={`${mediaTargetExercise} - ${v.fileName.replace('.webp', '')}`}
                          className="img-fluid rounded-3 shadow"
                          style={{ maxHeight: v.maxH, objectFit: 'contain' }}
                          onError={() =>
                            setBrokenFlatImgs((prev) => ({ ...prev, [src]: true }))
                          }
                        />
                      );
                    })}
                  </div>
                </div>
              ) : mediaEditMode ? (
                <div className="mb-3">
                  <label
                    htmlFor="mediaUrlInputField"
                    className="small fw-bold theme-text-title mb-1"
                  >
                    Add Photo URL or File
                  </label>
                  <input
                    type="text"
                    id="mediaUrlInputField"
                    className="form-control form-control-sm theme-card theme-text-title mb-2"
                    placeholder="Paste image URL (e.g., https://...)"
                    value={mediaUrlInput}
                    onChange={(e) => setMediaUrlInput(e.target.value)}
                  />
                  <div className="text-center small theme-text-sub my-2">- OR upload file -</div>
                  <input
                    type="file"
                    id="mediaFileInputField"
                    className="form-control form-control-sm theme-card theme-text-title"
                    accept="image/*"
                    onChange={(e) => setMediaFileObj(e.target.files?.[0] || null)}
                  />
                </div>
              ) : (
                <div className="text-center">
                  <img
                    src={exerciseMedia[mediaTargetExercise]?.photo || ''}
                    alt={mediaTargetExercise}
                    className="img-fluid rounded-3 shadow mb-3"
                    style={{ maxHeight: '280px', objectFit: 'contain' }}
                  />
                  <div className="d-flex justify-content-center gap-2">
                    <button
                      type="button"
                      className="btn btn-sm px-4 fw-bold rounded-pill shadow"
                      style={{ backgroundColor: 'var(--accent-color)', color: '#111' }}
                      onClick={() => setMediaEditMode(true)}
                    >
                      Change Photo
                    </button>
                  </div>
                </div>
              )}
            </div>
            {isCustomExercise(mediaTargetExercise) && mediaEditMode && (
              <div className="modal-footer border-top border-secondary">
                <button
                  type="button"
                  className="btn btn-sm px-4 py-2 fw-bold rounded-pill shadow btn-secondary"
                  data-bs-dismiss="modal"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-sm px-4 py-2 fw-bold rounded-pill shadow"
                  onClick={handleSaveExercisePhoto}
                  style={{ backgroundColor: 'var(--accent-color)', color: '#111' }}
                >
                  Save Photo
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}