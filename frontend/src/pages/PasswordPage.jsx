import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

const API_BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');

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

function readCsrfToken() {
  const metaToken = document
    .querySelector('meta[name="csrf-token"]')
    ?.getAttribute('content');
  if (metaToken) return metaToken;

  const cookieMatch = document.cookie
    .split('; ')
    .find((row) => row.startsWith('csrf_token=') || row.startsWith('XSRF-TOKEN='));
  return cookieMatch ? decodeURIComponent(cookieMatch.split('=').slice(1).join('=')) : '';
}

function getRequestHeaders() {
  const token =
    readPersistenceValue('bip_access_token') || readPersistenceValue('access_token');
  const csrfToken = readCsrfToken();
  const headers = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (csrfToken) {
    headers['X-CSRF-Token'] = csrfToken;
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

function evaluatePasswordStrength(password) {
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;

  if (!password) return { score: 0, label: '', tone: '' };
  if (score <= 2) return { score, label: 'Weak', tone: 'text-danger' };
  if (score <= 3) return { score, label: 'Fair', tone: 'text-warning' };
  return { score, label: 'Strong', tone: 'text-success' };
}

export default function PasswordPage() {
  const localMode = isLocalTestMode();
  const navigate = useNavigate();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [statusType, setStatusType] = useState('info');

  const [isDarkMode, setIsDarkMode] = useState(() => {
    if (typeof document === 'undefined') return true;
    return (
      document.documentElement.getAttribute('data-theme') === 'dark' ||
      document.body.classList.contains('dark-mode') ||
      document.documentElement.classList.contains('dark')
    );
  });

  const recordPasswordInteraction = useCallback(
    (eventType, details = {}) => {
      const entry = {
        id: Date.now() + Math.random(),
        type: eventType,
        details,
        created_at: new Date().toISOString(),
      };
      if (localMode) {
        try {
          const prev = JSON.parse(readPersistenceValue('password_interactions') || '[]');
          const next = Array.isArray(prev) ? [entry, ...prev].slice(0, 500) : [entry];
          writePersistenceValue('password_interactions', JSON.stringify(next));
        } catch {
        }
        return;
      }

      fetch(buildApiUrl('/api/password/interactions'), {
        method: 'POST',
        credentials: 'include',
        headers: getRequestHeaders(),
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
      recordPasswordInteraction('click', {
        element_id: targetEl.id || '',
        label,
      });
    };

    document.addEventListener('click', handleClick);

    return () => {
      observer.disconnect();
      document.removeEventListener('click', handleClick);
    };
  }, [recordPasswordInteraction]);

  const newPasswordStrength = evaluatePasswordStrength(newPassword);

  const inputStyle = isDarkMode
    ? {
        backgroundColor: '#18181b',
        color: '#ffffff',
        WebkitTextFillColor: '#ffffff',
        borderColor: '#6c757d',
      }
    : undefined;

  const eyeButtonStyle = isDarkMode
    ? {
        backgroundColor: '#18181b',
        borderColor: '#6c757d',
        color: '#ffffff',
      }
    : undefined;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setStatusMessage('');

    if (!currentPassword || !newPassword || !confirmPassword) {
      setStatusType('warning');
      setStatusMessage('Please fill in all password fields.');
      return;
    }

    if (newPassword.length < 8) {
      setStatusType('warning');
      setStatusMessage('New password must be at least 8 characters long.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setStatusType('danger');
      setStatusMessage('New password and confirmation do not match.');
      return;
    }

    setIsSaving(true);
    recordPasswordInteraction('password_change_attempt');

    try {
      const response = await fetch(buildApiUrl('/api/profile/password'), {
        method: 'POST',
        credentials: 'include',
        headers: getRequestHeaders(),
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
          confirm_password: confirmPassword,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (response.ok) {
        if (data.access_token || data.token) {
          const nextToken = data.access_token || data.token;
          writePersistenceValue('bip_access_token', nextToken);
          writePersistenceValue('access_token', nextToken);
        }
        recordPasswordInteraction('password_change_success');
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setStatusType('success');
        setStatusMessage(data.message || 'Password updated successfully.');
      } else {
        recordPasswordInteraction('password_change_failed', { status: response.status });
        setStatusType('danger');
        setStatusMessage(data.message || data.error || 'Could not update password.');
      }
    } catch {
      recordPasswordInteraction('password_change_error');
      setStatusType('danger');
      setStatusMessage('Unable to update password right now. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="row justify-content-center align-items-center py-2">
      <style>{`
        .bip-password-input-dark::placeholder {
          color: #cbd5e1 !important;
          opacity: 0.85;
        }
        .bip-password-input-light::placeholder {
          color: #64748b !important;
          opacity: 0.9;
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
          <div className="text-center mb-4">
            <h2 className="fw-bold text-light">
              Edit <span style={{ color: 'var(--accent-color)' }}>Password</span>
            </h2>
            <p className="text-light small" style={{ opacity: 0.75 }}>
              Ensure your account is using a secure password to protect your profile data.
            </p>
          </div>

          {statusMessage && (
            <div className={`alert alert-${statusType} py-2 small mb-3`} role="alert">
              {statusMessage}
            </div>
          )}

          <form method="POST" onSubmit={handleSubmit} noValidate>
            <div className="row g-3">
              <div className="col-md-12 mb-2">
                <label htmlFor="current_password" className="form-label text-light small fw-bold">
                  Current Password
                </label>
                <div className="input-group">
                  <input
                    type={showCurrentPassword ? 'text' : 'password'}
                    className={`form-control border-secondary ${
                      isDarkMode ? 'bip-password-input-dark' : 'bip-password-input-light'
                    }`}
                    style={inputStyle}
                    id="current_password"
                    name="current_password"
                    autoComplete="current-password"
                    maxLength={128}
                    required
                    placeholder="••••••••"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-outline-secondary"
                    style={eyeButtonStyle}
                    aria-label={showCurrentPassword ? 'Hide password' : 'Show password'}
                    onClick={() => {
                      const next = !showCurrentPassword;
                      setShowCurrentPassword(next);
                      recordPasswordInteraction('toggle_current_password', { visible: next });
                    }}
                  >
                    <i className={`bi ${showCurrentPassword ? 'bi-eye-slash' : 'bi-eye'}`}></i>
                  </button>
                </div>
              </div>

              <div className="col-md-6 mb-2">
                <label htmlFor="new_password" className="form-label text-light small fw-bold">
                  New Password (Min. 8 characters)
                </label>
                <div className="input-group">
                  <input
                    type={showNewPassword ? 'text' : 'password'}
                    className={`form-control border-secondary ${
                      isDarkMode ? 'bip-password-input-dark' : 'bip-password-input-light'
                    }`}
                    style={inputStyle}
                    id="new_password"
                    name="new_password"
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={128}
                    required
                    placeholder="••••••••"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-outline-secondary"
                    style={eyeButtonStyle}
                    aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                    onClick={() => {
                      const next = !showNewPassword;
                      setShowNewPassword(next);
                      recordPasswordInteraction('toggle_new_password', { visible: next });
                    }}
                  >
                    <i className={`bi ${showNewPassword ? 'bi-eye-slash' : 'bi-eye'}`}></i>
                  </button>
                </div>
                {newPasswordStrength.label && (
                  <small className={`d-block mt-1 fw-semibold ${newPasswordStrength.tone}`}>
                    Password strength: {newPasswordStrength.label}
                  </small>
                )}
              </div>

              <div className="col-md-6 mb-3">
                <label htmlFor="confirm_password" className="form-label text-light small fw-bold">
                  Confirm New Password
                </label>
                <input
                  type={showNewPassword ? 'text' : 'password'}
                  className={`form-control border-secondary ${
                    isDarkMode ? 'bip-password-input-dark' : 'bip-password-input-light'
                  }`}
                  style={inputStyle}
                  id="confirm_password"
                  name="confirm_password"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  required
                  placeholder="••••••••"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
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
                {isSaving ? 'Saving...' : 'Save Password'}
              </button>
              <button
                type="button"
                className="btn px-4 py-2 fw-bold rounded-pill shadow-sm text-uppercase theme-outline-btn"
                style={{ fontSize: '0.85rem', letterSpacing: '0.5px' }}
                onClick={() => {
                  recordPasswordInteraction('cancel_password_edit');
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