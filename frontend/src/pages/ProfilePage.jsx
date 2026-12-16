import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const API_BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');
const API_ORIGIN = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:5000/api').replace(
  /\/api\/?$/,
  ''
);

const DARK_INPUT_STYLE = {
  backgroundColor: '#121212',
  color: '#ffffff',
  borderColor: '#6c757d',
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

function readAuthToken() {
  const fromMemoryOrLocal =
    readPersistenceValue('bip_access_token') || readPersistenceValue('access_token');
  if (fromMemoryOrLocal) return fromMemoryOrLocal;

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

function getAuthHeaders(includeJson = false) {
  const token = readAuthToken();
  const headers = { 'X-Requested-With': 'XMLHttpRequest' };
  if (includeJson) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

function normalizeBipUsername(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9._]/g, '');
}

function isValidBipUsername(handle) {
  return /^[a-z0-9._]{3,30}$/.test(handle);
}

function formatDateInput(value) {
  if (!value) return '';
  if (typeof value === 'string') {
    return value.slice(0, 10);
  }
  return '';
}

function resolvePhotoSrc(photo) {
  if (!photo) return '';
  const trimmed = String(photo).trim();
  if (!trimmed) return '';
  if (
    trimmed.startsWith('data:') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('/')
  ) {
    return trimmed;
  }
  return `${API_ORIGIN}/static/uploads/profile_photos/${trimmed}`;
}

function readUserScopedProfile(user) {
  const email = String(user?.email || '').trim().toLowerCase();
  const localMode = isLocalTestMode();
  let scoped = {};
  let globalProfile = {};

  if (localMode) {
    if (email) {
      try {
        scoped = JSON.parse(readPersistenceValue(`bip_profile_${email}`) || '{}');
      } catch {
        scoped = {};
      }
    }

    try {
      globalProfile = JSON.parse(readPersistenceValue('bip_user_profile') || '{}') || {};
    } catch {
      globalProfile = {};
    }
  }

  const initialName = user?.name || scoped?.name || globalProfile?.name || '';
  const initialBipUsername = normalizeBipUsername(
    user?.bip_username ||
      user?.bipUsername ||
      scoped?.bip_username ||
      scoped?.bipUsername ||
      globalProfile?.bip_username ||
      globalProfile?.bipUsername ||
      ''
  );
  const initialBirthDate = formatDateInput(
    user?.birth_date ||
      user?.birthDate ||
      scoped?.birth_date ||
      scoped?.birthDate ||
      globalProfile?.birth_date ||
      globalProfile?.birthDate ||
      ''
  );

  const candidates = [
    user?.profile_photo,
    user?.profilePhoto,
    scoped?.profile_photo,
    scoped?.profilePhoto,
    globalProfile?.profile_photo,
    globalProfile?.profilePhoto,
    localMode ? readPersistenceValue('bip_user_profile_photo') || '' : '',
    typeof window !== 'undefined' ? window?.userProfilePhotoUrl || '' : '',
  ].filter(Boolean);

  const dataUrlCandidate = candidates.find((p) => String(p).startsWith('data:'));
  const initialPhoto = dataUrlCandidate || candidates[0] || '';

  return {
    email,
    name: initialName,
    bipUsername: initialBipUsername,
    birthDate: initialBirthDate,
    profilePhoto: initialPhoto,
  };
}

export default function ProfilePage() {
  const localMode = isLocalTestMode();
  const { user, login } = useAuth();
  const navigate = useNavigate();

  const initialData = useMemo(() => readUserScopedProfile(user), [user]);

  const [name, setName] = useState(initialData.name);
  const [bipUsername, setBipUsername] = useState(initialData.bipUsername);
  const [savedBipUsername, setSavedBipUsername] = useState(initialData.bipUsername);
  const [birthDate, setBirthDate] = useState(initialData.birthDate);
  const [existingPhoto, setExistingPhoto] = useState(initialData.profilePhoto);
  const [isDarkMode, setIsDarkMode] = useState(() => {
    if (typeof document === 'undefined') return true;
    return (
      document.documentElement.getAttribute('data-theme') === 'dark' ||
      document.body.classList.contains('dark-mode') ||
      document.documentElement.classList.contains('dark')
    );
  });

  const [usernameStatus, setUsernameStatus] = useState('idle');
  const [usernameFeedback, setUsernameFeedback] = useState(
    'You must select a unique BIP username.'
  );

  const [hasNewImage, setHasNewImage] = useState(false);
  const [scale, setScale] = useState(1);
  const [minScale, setMinScale] = useState(1);
  const [maxScale, setMaxScale] = useState(3);
  const [zoomStep, setZoomStep] = useState(0.02);
  const [isDragging, setIsDragging] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [statusMessage, setStatusMessage] = useState('');
  const [statusType, setStatusType] = useState('info');

  const fileInputRef = useRef(null);
  const previewCircleRef = useRef(null);
  const canvasRef = useRef(null);

  const loadedImageRef = useRef(null);
  const scaleRef = useRef(1);
  const offsetXRef = useRef(0);
  const offsetYRef = useRef(0);
  const isDraggingRef = useRef(false);
  const dragStartXRef = useRef(0);
  const dragStartYRef = useRef(0);

  const recordProfileInteraction = useCallback(
    (eventType, details = {}) => {
      const entry = {
        id: Date.now() + Math.random(),
        type: eventType,
        details,
        created_at: new Date().toISOString(),
      };
      if (localMode) {
        try {
          const prev = JSON.parse(readPersistenceValue('profile_interactions') || '[]');
          const next = Array.isArray(prev) ? [entry, ...prev].slice(0, 500) : [entry];
          writePersistenceValue('profile_interactions', JSON.stringify(next));
        } catch {}
        return;
      }

      fetch(buildApiUrl('/api/profile/interactions'), {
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
    const detectTheme = () => {
      const rootTheme = document.documentElement.getAttribute('data-theme');
      const bodyTheme = document.body.getAttribute('data-theme');
      const hasLightClass =
        document.body.classList.contains('light-mode') ||
        document.documentElement.classList.contains('light');
      const hasDarkClass =
        document.body.classList.contains('dark-mode') ||
        document.documentElement.classList.contains('dark');

      if (hasLightClass || rootTheme === 'light' || bodyTheme === 'light') {
        setIsDarkMode(false);
        return;
      }
      if (hasDarkClass || rootTheme === 'dark' || bodyTheme === 'dark') {
        setIsDarkMode(true);
        return;
      }

      const cardEl = document.querySelector('.theme-card, .card');
      if (cardEl) {
        const bg = getComputedStyle(cardEl).backgroundColor;
        const match = bg.match(/\d+/g);
        if (match && match.length >= 3) {
          const avg = (Number(match[0]) + Number(match[1]) + Number(match[2])) / 3;
          setIsDarkMode(avg < 128);
          return;
        }
      }

      setIsDarkMode(true);
    };

    detectTheme();

    const observer = new MutationObserver(detectTheme);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'class'],
    });
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ['data-theme', 'class'],
    });

    const handleClick = (e) => {
      const targetEl = e.target.closest('button, a, [role="button"]');
      if (!targetEl) return;
      const label =
        targetEl.getAttribute('aria-label') ||
        targetEl.getAttribute('title') ||
        targetEl.id ||
        (targetEl.textContent || '').trim().slice(0, 60);
      recordProfileInteraction('click', {
        element_id: targetEl.id || '',
        label,
      });
    };

    document.addEventListener('click', handleClick);

    return () => {
      observer.disconnect();
      document.removeEventListener('click', handleClick);
    };
  }, [recordProfileInteraction]);

  useEffect(() => {
    if (initialData.name) setName(initialData.name);
    if (initialData.bipUsername) {
      setBipUsername(initialData.bipUsername);
      setSavedBipUsername(initialData.bipUsername);
    }
    if (initialData.birthDate) setBirthDate(initialData.birthDate);
    if (initialData.profilePhoto) {
      setExistingPhoto((prev) => initialData.profilePhoto || prev);
    }
    setHasNewImage(false);
  }, [initialData]);

  useEffect(() => {
    const emailParam = user?.email ? `?email=${encodeURIComponent(user.email)}` : '';
    fetch(buildApiUrl(`/api/profile${emailParam}`), {
      method: 'GET',
      credentials: 'include',
      headers: getAuthHeaders(false),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data || typeof data !== 'object') return;
        const p = data.profile || data.user || data;
        if (p.name) setName(p.name);
        const normalized = normalizeBipUsername(p.bip_username || p.bipUsername || '');
        if (normalized) {
          setBipUsername(normalized);
          setSavedBipUsername(normalized);
        }
        const formattedBirth = formatDateInput(p.birth_date || p.birthDate || '');
        if (formattedBirth) setBirthDate(formattedBirth);
        const photo = p.profile_photo || p.profilePhoto || '';
        if (photo) {
          setExistingPhoto(photo);
          writePersistenceValue('bip_user_profile_photo', photo);
          if (typeof window !== 'undefined') {
            window.userProfilePhotoUrl = photo;
          }
        }
      })
      .catch(() => {});
  }, [user?.email]);

  useEffect(() => {
    const normalized = normalizeBipUsername(bipUsername);
    const currentSaved = normalizeBipUsername(
      savedBipUsername || user?.bip_username || user?.bipUsername || ''
    );

    if (!normalized) {
      setUsernameStatus('idle');
      setUsernameFeedback('You must select a unique BIP username.');
      return;
    }

    if (!isValidBipUsername(normalized)) {
      setUsernameStatus('taken');
      setUsernameFeedback(
        'Username unavailable or invalid format (3-30 chars: a-z, 0-9, . or _). You must select a unique username.'
      );
      return;
    }

    if (currentSaved && normalized === currentSaved) {
      setUsernameStatus('available');
      setUsernameFeedback('This unique BIP username is available for your account.');
      return;
    }

    let cancelled = false;
    setUsernameStatus('checking');
    setUsernameFeedback('Checking username availability in the database...');

    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          buildApiUrl(`/api/profile/check-username?username=${encodeURIComponent(normalized)}`),
          {
            method: 'GET',
            credentials: 'include',
            headers: getAuthHeaders(false),
          }
        );

        if (cancelled) return;

        if (!res.ok) {
          if (res.status === 409) {
            setUsernameStatus('taken');
            setUsernameFeedback(
              'This username is already in use. You must select a unique username.'
            );
            return;
          }
          setUsernameStatus('idle');
          setUsernameFeedback(
            'Could not verify username availability right now. It will be checked on save.'
          );
          return;
        }

        const data = await res.json().catch(() => ({}));
        const isTaken =
          data?.taken === true ||
          data?.exists === true ||
          data?.available === false;

        if (isTaken) {
          setUsernameStatus('taken');
          setUsernameFeedback(
            'This username is already in use. You must select a unique username.'
          );
        } else {
          setUsernameStatus('available');
          setUsernameFeedback('Username is available. You must select a unique username.');
        }
      } catch {
        if (cancelled) return;
        setUsernameStatus('idle');
        setUsernameFeedback(
          'Could not verify username availability right now. It will be checked on save.'
        );
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [bipUsername, savedBipUsername, user]);

  const clampOffsets = (img, activeScale) => {
    const canvasEl = canvasRef.current;
    if (!img || !canvasEl) return;

    const size = canvasEl.width;
    const drawnW = img.width * activeScale;
    const drawnH = img.height * activeScale;

    if (offsetXRef.current > 0) offsetXRef.current = 0;
    if (offsetYRef.current > 0) offsetYRef.current = 0;
    if (offsetXRef.current < size - drawnW) offsetXRef.current = size - drawnW;
    if (offsetYRef.current < size - drawnH) offsetYRef.current = size - drawnH;
  };

  const drawPreview = (img = loadedImageRef.current, activeScale = scaleRef.current) => {
    const canvasEl = canvasRef.current;
    if (!img || !canvasEl) return;

    const ctx = canvasEl.getContext('2d');
    if (!ctx) return;

    const size = canvasEl.width;
    clampOffsets(img, activeScale);
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(
      img,
      offsetXRef.current,
      offsetYRef.current,
      img.width * activeScale,
      img.height * activeScale
    );
  };

  useEffect(() => {
    const handleMouseMove = (e) => {
      if (!isDraggingRef.current) return;
      offsetXRef.current = e.clientX - dragStartXRef.current;
      offsetYRef.current = e.clientY - dragStartYRef.current;
      drawPreview();
    };

    const handleMouseUp = () => {
      if (!isDraggingRef.current) return;
      isDraggingRef.current = false;
      setIsDragging(false);
    };

    const handleTouchMove = (e) => {
      if (!isDraggingRef.current || e.touches.length !== 1) return;
      offsetXRef.current = e.touches[0].clientX - dragStartXRef.current;
      offsetYRef.current = e.touches[0].clientY - dragStartYRef.current;
      drawPreview();
    };

    const handleTouchEnd = () => {
      if (!isDraggingRef.current) return;
      isDraggingRef.current = false;
      setIsDragging(false);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('touchend', handleTouchEnd);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
    };
  }, []);

  useEffect(() => {
    const circleEl = previewCircleRef.current;
    if (!circleEl) return;

    const handleWheel = (e) => {
      if (!hasNewImage || !loadedImageRef.current) return;
      e.preventDefault();

      const step = zoomStep * 3;
      const currentVal = scaleRef.current;
      const nextVal = Math.min(
        maxScale,
        Math.max(minScale, currentVal + (e.deltaY < 0 ? step : -step))
      );

      const canvasEl = canvasRef.current;
      if (canvasEl) {
        const size = canvasEl.width;
        const centerX = size / 2;
        const centerY = size / 2;
        offsetXRef.current = centerX - ((centerX - offsetXRef.current) / currentVal) * nextVal;
        offsetYRef.current = centerY - ((centerY - offsetYRef.current) / currentVal) * nextVal;
      }

      scaleRef.current = nextVal;
      setScale(nextVal);
      drawPreview(loadedImageRef.current, nextVal);
    };

    circleEl.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      circleEl.removeEventListener('wheel', handleWheel);
    };
  }, [hasNewImage, minScale, maxScale, zoomStep]);

  const handleFileChange = (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;

    recordProfileInteraction('select_profile_photo', {
      file_name: file.name,
      file_size: file.size,
    });

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvasEl = canvasRef.current;
        const size = canvasEl ? canvasEl.width : 160;

        const computedMin = Math.max(size / img.width, size / img.height);
        const computedMax = computedMin * 3;
        const computedStep = computedMin * 0.02;

        loadedImageRef.current = img;
        scaleRef.current = computedMin;
        offsetXRef.current = (size - img.width * computedMin) / 2;
        offsetYRef.current = (size - img.height * computedMin) / 2;

        setMinScale(computedMin);
        setMaxScale(computedMax);
        setZoomStep(computedStep);
        setScale(computedMin);
        setHasNewImage(true);
        setStatusMessage('');

        requestAnimationFrame(() => {
          drawPreview(img, computedMin);
        });
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  };

  const handleZoomChange = (e) => {
    const img = loadedImageRef.current;
    const canvasEl = canvasRef.current;
    if (!img || !canvasEl) return;

    const size = canvasEl.width;
    const prevScale = scaleRef.current;
    const nextScale = parseFloat(e.target.value);
    if (Number.isNaN(nextScale)) return;

    const centerX = size / 2;
    const centerY = size / 2;
    offsetXRef.current = centerX - ((centerX - offsetXRef.current) / prevScale) * nextScale;
    offsetYRef.current = centerY - ((centerY - offsetYRef.current) / prevScale) * nextScale;

    scaleRef.current = nextScale;
    setScale(nextScale);
    drawPreview(img, nextScale);
  };

  const handleMouseDown = (e) => {
    if (!hasNewImage) return;
    isDraggingRef.current = true;
    setIsDragging(true);
    dragStartXRef.current = e.clientX - offsetXRef.current;
    dragStartYRef.current = e.clientY - offsetYRef.current;
  };

  const handleTouchStart = (e) => {
    if (!hasNewImage || e.touches.length !== 1) return;
    isDraggingRef.current = true;
    setIsDragging(true);
    dragStartXRef.current = e.touches[0].clientX - offsetXRef.current;
    dragStartYRef.current = e.touches[0].clientY - offsetYRef.current;
  };

  const buildCroppedBlob = () =>
    new Promise((resolve) => {
      if (!hasNewImage || !loadedImageRef.current || !canvasRef.current) {
        resolve(null);
        return;
      }

      const exportSize = 400;
      const exportCanvas = document.createElement('canvas');
      exportCanvas.width = exportSize;
      exportCanvas.height = exportSize;
      const exportCtx = exportCanvas.getContext('2d');

      if (!exportCtx) {
        resolve(null);
        return;
      }

      const ratio = exportSize / canvasRef.current.width;
      exportCtx.drawImage(
        loadedImageRef.current,
        offsetXRef.current * ratio,
        offsetYRef.current * ratio,
        loadedImageRef.current.width * scaleRef.current * ratio,
        loadedImageRef.current.height * scaleRef.current * ratio
      );

      exportCanvas.toBlob((blob) => resolve(blob), 'image/png', 0.95);
    });

  const syncAuthProfile = (updatedFields, resolvedPhotoValue) => {
    const email = String(
      updatedFields?.email || user?.email || initialData.email || ''
    )
      .trim()
      .toLowerCase();
    const trimmedName = name.trim() || updatedFields?.name || user?.name || '';
    const normalizedHandle =
      normalizeBipUsername(bipUsername) ||
      normalizeBipUsername(updatedFields?.bip_username || updatedFields?.bipUsername || '');
    const fallbackPhoto =
      existingPhoto ||
      user?.profile_photo ||
      user?.profilePhoto ||
      readPersistenceValue('bip_user_profile_photo') ||
      '';
    const resolvedPhoto = resolvedPhotoValue || fallbackPhoto || '';

    const nextUser = {
      ...(user || {}),
      email,
      name: trimmedName,
      bip_username: normalizedHandle,
      birth_date: birthDate || '',
      birthDate: birthDate || '',
      profile_photo: resolvedPhoto,
      profilePhoto: resolvedPhoto,
    };

    if (typeof login === 'function') {
      login({ user: nextUser });
    } else {
      writePersistenceValue('bip_user_profile', JSON.stringify(nextUser));
    }

    if (email) {
      writePersistenceValue(`bip_profile_${email}`, JSON.stringify(nextUser));
    }

    if (resolvedPhoto) {
      writePersistenceValue('bip_user_profile_photo', resolvedPhoto);
      if (typeof window !== 'undefined') {
        window.userProfilePhotoUrl = resolvedPhoto;
      }
    }

    setSavedBipUsername(normalizedHandle);
    setExistingPhoto(resolvedPhoto);
    window.dispatchEvent(new CustomEvent('bipProfileUpdated', { detail: nextUser }));
  };

  const handleProfileSubmit = async (e) => {
    e.preventDefault();
    setStatusMessage('');

    const trimmedName = name.trim();
    const normalizedHandle = normalizeBipUsername(bipUsername);

    if (!trimmedName) {
      setStatusType('danger');
      setStatusMessage('Please enter your name.');
      return;
    }

    if (normalizedHandle && !isValidBipUsername(normalizedHandle)) {
      setStatusType('danger');
      setStatusMessage(
        'BIP username must have 3-30 characters using only lowercase letters, numbers, dots (.) or underscores (_).'
      );
      return;
    }

    if (usernameStatus === 'taken') {
      setStatusType('danger');
      setStatusMessage(
        'This username is already in use. Please choose a unique username.'
      );
      return;
    }

    setIsSaving(true);
    recordProfileInteraction('save_profile_attempt', {
      has_new_image: hasNewImage,
      bip_username: normalizedHandle,
    });

    try {
      const croppedBlob = await buildCroppedBlob();
      let croppedDataUrl = '';

      if (croppedBlob) {
        croppedDataUrl = await new Promise((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '');
          reader.readAsDataURL(croppedBlob);
        });
      }

      const currentSavedPhoto =
        existingPhoto ||
        user?.profile_photo ||
        user?.profilePhoto ||
        readPersistenceValue('bip_user_profile_photo') ||
        '';
      const formData = new FormData();
      formData.append('name', trimmedName);
      formData.append('bip_username', normalizedHandle);
      formData.append('birth_date', birthDate);

      if (croppedBlob) {
        formData.append('profile_photo', croppedBlob, 'profile_photo.png');
      } else if (hasNewImage && fileInputRef.current?.files?.[0]) {
        formData.append('profile_photo', fileInputRef.current.files[0]);
      } else if (currentSavedPhoto) {
        formData.append('existing_profile_photo', currentSavedPhoto);
        formData.append('keep_existing_photo', 'true');
        if (!currentSavedPhoto.startsWith('data:')) {
          formData.append('profile_photo_url', currentSavedPhoto);
          formData.append('profile_photo', currentSavedPhoto);
        }
      }

      const res = await fetch(buildApiUrl('/api/profile'), {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(false),
        body: formData,
      });

      const apiData = await res.json().catch(() => ({}));

      if (!res.ok) {
        recordProfileInteraction('save_profile_failed', { status: res.status });
        const serverMessage =
          apiData?.message ||
          apiData?.error ||
          `Could not save profile (HTTP ${res.status}).`;
        const isConflict =
          res.status === 409 || /username|taken|exists|unique/i.test(serverMessage);

        if (isConflict) {
          setUsernameStatus('taken');
          setUsernameFeedback(
            'This username is already in use. You must select a unique username.'
          );
        }

        setStatusType('danger');
        setStatusMessage(serverMessage);
        return;
      }

      const backendPhoto =
        apiData?.user?.profile_photo ||
        apiData?.user?.profilePhoto ||
        apiData?.profile_photo ||
        apiData?.profilePhoto ||
        '';

      const finalPhoto =
        croppedDataUrl ||
        (currentSavedPhoto.startsWith('data:')
          ? currentSavedPhoto
          : backendPhoto || currentSavedPhoto);

      syncAuthProfile(
        { ...(apiData?.user || apiData || {}), profile_photo: finalPhoto },
        finalPhoto
      );

      recordProfileInteraction('save_profile_success', {
        bip_username: normalizedHandle,
      });

      setHasNewImage(false);
      setStatusType('success');
      setStatusMessage(
        apiData?.message ||
          (croppedBlob ? 'Profile details and photo updated.' : 'Profile details updated.')
      );
      navigate('/dashboard');
    } catch {
      recordProfileInteraction('save_profile_error');
      setStatusType('danger');
      setStatusMessage('Unable to reach /api/profile right now.');
    } finally {
      setIsSaving(false);
    }
  };

  const resolvedExistingSrc = resolvePhotoSrc(existingPhoto);

  const usernameBorderColor =
    usernameStatus === 'available'
      ? '#198754'
      : usernameStatus === 'taken'
      ? '#dc3545'
      : '#6c757d';

  const usernameTextColor =
    usernameStatus === 'available'
      ? isDarkMode
        ? '#4ade80'
        : '#15803d'
      : usernameStatus === 'taken'
      ? isDarkMode
        ? '#f87171'
        : '#b91c1c'
      : isDarkMode
      ? '#ffffff'
      : '#111827';

  const usernameHelperColor =
    usernameStatus === 'available'
      ? isDarkMode
        ? '#4ade80'
        : '#15803d'
      : usernameStatus === 'taken'
      ? isDarkMode
        ? '#f87171'
        : '#b91c1c'
      : isDarkMode
      ? '#e2e8f0'
      : '#334155';

  const photoHelperColor = isDarkMode ? '#e2e8f0' : '#334155';

  return (
    <div className="row justify-content-center align-items-center py-2">
      <style>{`
        .bip-username-input-dark::placeholder {
          color: #cbd5e1 !important;
          opacity: 0.85;
        }
        .bip-username-input-light::placeholder {
          color: #64748b !important;
          opacity: 0.9;
        }
        #birth_date.bip-date-input-dark {
          color-scheme: dark;
          background-color: #121212 !important;
          background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' fill='%23ffffff' viewBox='0 0 16 16'%3E%3Cpath d='M3.5 0a.5.5 0 0 1 .5.5V1h8V.5a.5.5 0 0 1 1 0V1h1a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2h1V.5a.5.5 0 0 1 .5-.5zM1 4v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V4H1z'/%3E%3C/svg%3E") !important;
          background-repeat: no-repeat !important;
          background-position: right 0.75rem center !important;
          background-size: 1rem 1rem !important;
          padding-right: 2.25rem !important;
        }
        #birth_date.bip-date-input-dark::-webkit-calendar-picker-indicator {
          opacity: 0 !important;
          width: 1.75rem !important;
          height: 100% !important;
          cursor: pointer;
        }
        #birth_date.bip-date-input-light {
          color-scheme: light;
        }
        #birth_date.bip-date-input-light::-webkit-calendar-picker-indicator {
          filter: none !important;
          opacity: 0.9 !important;
          cursor: pointer;
        }
      `}</style>
      <div className="col-lg-8">
        <div
          className="p-4 p-md-5 rounded-4 shadow-lg"
          style={{
            backgroundColor: 'var(--bg-card)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderTop: '4px solid var(--accent-color)',
          }}
        >
          <div className="text-center mb-3">
            <h2 className="fw-bold text-light">
              Edit Your <span style={{ color: 'var(--accent-color)' }}>Profile</span>
            </h2>
            <p className="text-light small" style={{ opacity: 0.75 }}>
              Your email identifies your account. Your name can be shared, while your BIP
              username must be unique.
            </p>
          </div>

          {statusMessage && (
            <div className={`alert alert-${statusType} py-2 small mb-3`} role="alert">
              {statusMessage}
            </div>
          )}

          <form
            id="profileForm"
            method="POST"
            encType="multipart/form-data"
            onSubmit={handleProfileSubmit}
          >
            <div className="row g-3">
              <div className="col-md-12 mb-3">
                <label htmlFor="account_email" className="form-label text-light small fw-bold">
                  Account Email
                </label>
                <input
                  type="email"
                  className="form-control"
                  style={{ ...DARK_INPUT_STYLE, opacity: 0.75 }}
                  id="account_email"
                  value={user?.email || ''}
                  readOnly
                  disabled
                />
              </div>

              <div className="col-md-6 mb-3">
                <label htmlFor="name" className="form-label text-light small fw-bold">
                  First / Display Name
                </label>
                <input
                  type="text"
                  className="form-control"
                  style={DARK_INPUT_STYLE}
                  id="name"
                  name="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Jhon"
                />
              </div>

              <div className="col-md-6 mb-3">
                <label htmlFor="bip_username" className="form-label text-light small fw-bold">
                  BIP Username
                </label>
                <div className="input-group">
                  <span
                    className="input-group-text"
                    style={{
                      backgroundColor: isDarkMode ? '#1d1d1d' : '#f1f5f9',
                      color: isDarkMode ? 'var(--accent-color)' : '#111827',
                      borderColor: usernameBorderColor,
                    }}
                  >
                    @
                  </span>
                  <input
                    type="text"
                    className={`form-control ${
                      isDarkMode ? 'bip-username-input-dark' : 'bip-username-input-light'
                    }`}
                    style={{
                      backgroundColor: isDarkMode ? '#18181b' : '#ffffff',
                      color: usernameTextColor,
                      WebkitTextFillColor: usernameTextColor,
                      borderColor: usernameBorderColor,
                    }}
                    id="bip_username"
                    name="bip_username"
                    maxLength={30}
                    value={bipUsername}
                    onChange={(e) => setBipUsername(normalizeBipUsername(e.target.value))}
                    placeholder="jhon"
                  />
                </div>
                <div
                  className="small mt-1 fw-medium"
                  style={{ color: usernameHelperColor }}
                >
                  {usernameFeedback}
                </div>
              </div>

              <div className="col-md-12 mb-3">
                <label htmlFor="birth_date" className="form-label text-light small fw-bold">
                  Birth Date
                </label>
                <div className="position-relative">
                  <input
                    type="date"
                    className={`form-control ${
                      isDarkMode ? 'bip-date-input-dark' : 'bip-date-input-light'
                    }`}
                    style={{
                      ...DARK_INPUT_STYLE,
                      colorScheme: isDarkMode ? 'dark' : 'light',
                    }}
                    id="birth_date"
                    name="birth_date"
                    value={birthDate}
                    onChange={(e) => setBirthDate(e.target.value)}
                  />
                </div>
              </div>

              <div className="col-md-12 mb-4">
                <label className="form-label text-light small fw-bold d-block text-center mb-2">
                  Profile Photo
                </label>

                <div className="d-flex flex-column align-items-center">
                  <div
                    ref={previewCircleRef}
                    id="photoPreviewCircle"
                    className="rounded-circle overflow-hidden position-relative d-flex align-items-center justify-content-center shadow"
                    style={{
                      width: '160px',
                      height: '160px',
                      border: '3px solid var(--accent-color)',
                      backgroundColor: '#000000',
                      cursor: hasNewImage ? (isDragging ? 'grabbing' : 'grab') : 'default',
                      userSelect: 'none',
                    }}
                    onMouseDown={handleMouseDown}
                    onTouchStart={handleTouchStart}
                  >
                    {!hasNewImage && resolvedExistingSrc && (
                      <img
                        id="existingProfileImg"
                        src={resolvedExistingSrc}
                        alt=""
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                          pointerEvents: 'none',
                        }}
                      />
                    )}

                    <canvas
                      ref={canvasRef}
                      id="photoCropCanvas"
                      width={160}
                      height={160}
                      className={hasNewImage ? '' : 'd-none'}
                      style={{ width: '160px', height: '160px', display: 'block' }}
                    ></canvas>
                  </div>

                  {hasNewImage && (
                    <div id="photoZoomControls" className="w-100 mt-3" style={{ maxWidth: '260px' }}>
                      <div className="d-flex align-items-center justify-content-between gap-2">
                        <i className="bi bi-zoom-out small text-light"></i>
                        <input
                          type="range"
                          className="form-range"
                          id="photoZoomSlider"
                          min={minScale.toFixed(3)}
                          max={maxScale.toFixed(3)}
                          step={zoomStep.toFixed(4)}
                          value={scale}
                          onChange={handleZoomChange}
                        />
                        <i className="bi bi-zoom-in small text-light"></i>
                      </div>
                      <div className="text-center small text-light" style={{ fontSize: '0.72rem' }}>
                        Drag to reposition &amp; use slider to zoom
                      </div>
                    </div>
                  )}

                  <input
                    ref={fileInputRef}
                    type="file"
                    className="d-none"
                    id="profile_photo"
                    name="profile_photo"
                    accept="image/*"
                    onChange={handleFileChange}
                  />

                  <div className="mt-3">
                    <button
                      type="button"
                      id="triggerPhotoSelectBtn"
                      className="btn btn-sm px-4 py-2 fw-bold rounded-pill shadow-sm"
                      style={{
                        backgroundColor: 'rgba(212, 175, 55, 0.15)',
                        color: 'var(--accent-color)',
                        border: '1px solid var(--accent-color)',
                      }}
                      onClick={() => fileInputRef.current && fileInputRef.current.click()}
                    >
                      <i className="bi bi-camera-fill me-1"></i>
                      {hasNewImage ? 'Change Photo' : existingPhoto ? 'Edit Photo' : 'Choose Photo'}
                    </button>
                  </div>
                </div>

                <div className="small text-center mt-2 fw-medium" style={{ color: photoHelperColor }}>
                  Upload a clear portrait photo for your profile.
                </div>
              </div>
            </div>

            <div className="d-flex gap-3 justify-content-center mt-4">
              <button
                type="submit"
                disabled={isSaving || usernameStatus === 'taken'}
                className="btn px-4 py-2 fw-bold rounded-pill shadow-sm text-uppercase"
                style={{
                  backgroundColor: 'var(--accent-color)',
                  color: '#111',
                  letterSpacing: '0.5px',
                  fontSize: '0.85rem',
                }}
              >
                {isSaving ? 'Saving...' : 'Save Profile'}
              </button>
              <button
                type="button"
                className="btn px-4 py-2 fw-bold rounded-pill shadow-sm text-uppercase theme-outline-btn"
                style={{ fontSize: '0.85rem', letterSpacing: '0.5px' }}
                onClick={() => {
                  recordProfileInteraction('cancel_profile_edit');
                  navigate('/dashboard');
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}