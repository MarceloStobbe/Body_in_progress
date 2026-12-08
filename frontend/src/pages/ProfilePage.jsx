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

function formatDateInput(value) {
  if (!value) return '';
  if (typeof value === 'string') {
    return value.slice(0, 10);
  }
  return '';
}

function readInitialProfileData(user) {
  let savedProfile = {};
  try {
    savedProfile = JSON.parse(localStorage.getItem('bip_user_profile') || '{}');
  } catch {
    savedProfile = {};
  }

  const initialName =
    user?.name ||
    user?.username ||
    savedProfile.name ||
    localStorage.getItem('bip_user_name') ||
    localStorage.getItem('user_name') ||
    '';

  const initialBirthDate = formatDateInput(
    user?.birth_date ||
      user?.birthDate ||
      savedProfile.birthDate ||
      savedProfile.birth_date ||
      localStorage.getItem('bip_user_birth_date') ||
      localStorage.getItem('user_birth_date') ||
      ''
  );

  const initialPhoto =
    user?.profile_photo ||
    user?.profilePhoto ||
    savedProfile.profilePhoto ||
    savedProfile.profile_photo ||
    localStorage.getItem('bip_user_profile_photo') ||
    localStorage.getItem('user_profile_photo') ||
    '';

  return {
    name: initialName,
    birthDate: initialBirthDate,
    profilePhoto: initialPhoto,
  };
}

export default function ProfilePage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();

  const initialData = readInitialProfileData(user);

  const [name, setName] = useState(initialData.name);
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
    const synced = readInitialProfileData(user);
    setName(synced.name);
    setBirthDate(synced.birthDate);
    setExistingPhoto(synced.profilePhoto);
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
    const trimmedName = name.trim();
    const resolvedPhoto =
      croppedDataUrl ||
      updatedFields?.profile_photo ||
      updatedFields?.profilePhoto ||
      existingPhoto ||
      '';

    const nextUser = {
      ...(user || {}),
      name: trimmedName || user?.name || '',
      username: trimmedName || user?.username || '',
      birth_date: birthDate || user?.birth_date || '',
      birthDate: birthDate || user?.birthDate || '',
      profile_photo: resolvedPhoto,
      profilePhoto: resolvedPhoto,
    };

    if (typeof login === 'function') {
      login({ user: nextUser });
    } else {
      localStorage.setItem('bip_user_profile', JSON.stringify(nextUser));
    }

    localStorage.setItem('bip_user_name', nextUser.name);
    localStorage.setItem('bip_user_birth_date', nextUser.birth_date);
    if (resolvedPhoto) {
      localStorage.setItem('bip_user_profile_photo', resolvedPhoto);
      setExistingPhoto(resolvedPhoto);
      window.userProfilePhotoUrl = resolvedPhoto;
    }
    if (nextUser.name) {
      window.currentUserName = nextUser.name;
    }

    window.dispatchEvent(new CustomEvent('bipProfileUpdated', { detail: nextUser }));
  };

  const handleProfileSubmit = async (e) => {
    e.preventDefault();
    setIsSaving(true);
    setStatusMessage('');

    try {
      const croppedBlob = await buildCroppedBlob();
      let croppedDataUrl = '';

      if (croppedBlob) {
        croppedDataUrl = await new Promise((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '');
          reader.readAsDataURL(croppedBlob);
        });

        if (fileInputRef.current) {
          const croppedFile = new File([croppedBlob], 'profile_photo.png', { type: 'image/png' });
          const dataTransfer = new DataTransfer();
          dataTransfer.items.add(croppedFile);
          fileInputRef.current.files = dataTransfer.files;
        }
      }

      const token = localStorage.getItem('bip_access_token') || localStorage.getItem('access_token');
      const formData = new FormData();
      formData.append('name', name.trim());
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

      let apiData = null;
      try {
        const res = await fetch('/api/profile', {
          method: 'POST',
          credentials: 'include',
          headers,
          body: formData,
        });
        if (res.ok) {
          apiData = await res.json().catch(() => null);
        }
      } catch {
        // mantém atualização local se o endpoint ainda não estiver ativo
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
              Update your name, birth date, and profile photo to keep your personal profile details
              up to date.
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
                <label htmlFor="name" className="form-label text-light small fw-bold">
                  Full Name
                </label>
                <input
                  type="text"
                  className="form-control"
                  style={DARK_INPUT_STYLE}
                  id="name"
                  name="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your Full Name"
                />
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
                  Upload a clear portrait photo for your transformation archive.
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
                {isSaving ? 'Saving...' : 'Save Profile & Start Tracking'}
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