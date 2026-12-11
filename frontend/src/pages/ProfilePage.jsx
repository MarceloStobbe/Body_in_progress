import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const API_ORIGIN = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:5000/api').replace(
  /\/api\/?$/,
  ''
);

const DARK_INPUT_STYLE = {
  backgroundColor: '#121212',
  color: '#ffffff',
  borderColor: '#6c757d',
};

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

function readUserScopedProfile(user) {
  const email = String(user?.email || '').trim().toLowerCase();
  let scoped = {};

  if (email) {
    try {
      scoped = JSON.parse(localStorage.getItem(`bip_profile_${email}`) || '{}');
    } catch {
      scoped = {};
    }
  }

  const initialName = user?.name ?? scoped?.name ?? '';
  const initialBipUsername = normalizeBipUsername(
    user?.bip_username ?? user?.bipUsername ?? scoped?.bip_username ?? ''
  );
  const initialBirthDate = formatDateInput(
    user?.birth_date ?? user?.birthDate ?? scoped?.birth_date ?? ''
  );
  const initialPhoto =
    user?.profile_photo ?? user?.profilePhoto ?? scoped?.profile_photo ?? '';

  return {
    email,
    name: initialName,
    bipUsername: initialBipUsername,
    birthDate: initialBirthDate,
    profilePhoto: initialPhoto,
  };
}

export default function ProfilePage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();

  const initialData = readUserScopedProfile(user);

  const [name, setName] = useState(initialData.name);
  const [bipUsername, setBipUsername] = useState(initialData.bipUsername);
  const [birthDate, setBirthDate] = useState(initialData.birthDate);
  const [existingPhoto, setExistingPhoto] = useState(initialData.profilePhoto);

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

  useEffect(() => {
    const synced = readUserScopedProfile(user);
    setName(synced.name);
    setBipUsername(synced.bipUsername);
    setBirthDate(synced.birthDate);
    setExistingPhoto(synced.profilePhoto);
    setHasNewImage(false);
  }, [user]);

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

  const syncAuthProfile = (updatedFields, croppedDataUrl) => {
    const email = String(user?.email || '').trim().toLowerCase();
    const trimmedName = name.trim();
    const normalizedHandle = normalizeBipUsername(bipUsername);
    const resolvedPhoto =
      croppedDataUrl ||
      updatedFields?.profile_photo ||
      updatedFields?.profilePhoto ||
      existingPhoto ||
      '';

    const nextUser = {
      ...(user || {}),
      email,
      name: trimmedName || user?.name || '',
      bip_username: normalizedHandle,
      birth_date: birthDate || '',
      birthDate: birthDate || '',
      profile_photo: resolvedPhoto,
      profilePhoto: resolvedPhoto,
    };

    if (typeof login === 'function') {
      login({ user: nextUser });
    } else {
      localStorage.setItem('bip_user_profile', JSON.stringify(nextUser));
    }

    if (email) {
      localStorage.setItem(`bip_profile_${email}`, JSON.stringify(nextUser));
    }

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

    setIsSaving(true);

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

      const token =
        localStorage.getItem('bip_access_token') || localStorage.getItem('access_token');
      const formData = new FormData();
      formData.append('name', trimmedName);
      formData.append('bip_username', normalizedHandle);
      formData.append('birth_date', birthDate);
      if (croppedBlob) {
        formData.append('profile_photo', croppedBlob, 'profile_photo.png');
      } else if (fileInputRef.current?.files?.[0]) {
        formData.append('profile_photo', fileInputRef.current.files[0]);
      }

      const headers = { 'X-Requested-With': 'XMLHttpRequest' };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      const res = await fetch('/api/profile', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: formData,
      });

      const apiData = await res.json().catch(() => ({}));

      if (!res.ok) {
        setStatusType('danger');
        setStatusMessage(
          apiData?.message ||
            apiData?.error ||
            'Could not save profile. Check if this BIP username is already taken.'
        );
        return;
      }

      const backendPhoto = apiData?.user?.profile_photo || apiData?.profile_photo || '';
      const finalPhoto = croppedDataUrl || backendPhoto || existingPhoto;
      syncAuthProfile({ ...(apiData?.user || apiData || {}), profile_photo: finalPhoto }, finalPhoto);

      setHasNewImage(false);
      setStatusType('success');
      setStatusMessage(
        apiData?.message ||
          (croppedBlob ? 'Profile details and photo updated.' : 'Profile details updated.')
      );
      navigate('/dashboard');
    } catch {
      setStatusType('danger');
      setStatusMessage('Unable to reach /api/profile right now.');
    } finally {
      setIsSaving(false);
    }
  };

  const resolvedExistingSrc = existingPhoto
    ? existingPhoto.startsWith('data:') ||
      existingPhoto.startsWith('http') ||
      existingPhoto.startsWith('/')
      ? existingPhoto
      : `${API_ORIGIN}/static/uploads/profile_photos/${existingPhoto}`
    : '';

  return (
    <div className="row justify-content-center align-items-center py-2">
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
                  placeholder="e.g. Marcelo"
                />
              </div>

              <div className="col-md-6 mb-3">
                <label htmlFor="bip_username" className="form-label text-light small fw-bold">
                  BIP Username (Unique)
                </label>
                <div className="input-group">
                  <span
                    className="input-group-text"
                    style={{
                      backgroundColor: '#1d1d1d',
                      color: 'var(--accent-color)',
                      borderColor: '#6c757d',
                    }}
                  >
                    @
                  </span>
                  <input
                    type="text"
                    className="form-control"
                    style={DARK_INPUT_STYLE}
                    id="bip_username"
                    name="bip_username"
                    maxLength={30}
                    value={bipUsername}
                    onChange={(e) => setBipUsername(normalizeBipUsername(e.target.value))}
                    placeholder="marcelo.bip"
                  />
                </div>
                <div className="form-text text-muted small">
                  Must be unique on BIP (like Instagram).
                </div>
              </div>

              <div className="col-md-12 mb-3">
                <label htmlFor="birth_date" className="form-label text-light small fw-bold">
                  Birth Date
                </label>
                <input
                  type="date"
                  className="form-control"
                  style={DARK_INPUT_STYLE}
                  id="birth_date"
                  name="birth_date"
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                />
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
                        alt="Profile Photo"
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                          pointerEvents: 'none',
                        }}
                      />
                    )}

                    {!hasNewImage && !resolvedExistingSrc && (
                      <div
                        id="photoPlaceholderIcon"
                        className="text-center"
                        style={{ color: 'var(--text-muted)', pointerEvents: 'none' }}
                      >
                        <i
                          className="bi bi-person-circle"
                          style={{
                            fontSize: '4.5rem',
                            color: 'var(--accent-color)',
                            opacity: 0.7,
                          }}
                        ></i>
                      </div>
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
                      <div className="text-center small text-muted" style={{ fontSize: '0.72rem' }}>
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

                <div className="form-text text-muted small text-center mt-2">
                  Upload a clear portrait photo for your profile.
                </div>
              </div>
            </div>

            <div className="d-flex gap-3 justify-content-center mt-4">
              <button
                type="submit"
                disabled={isSaving}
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
                onClick={() => navigate('/dashboard')}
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