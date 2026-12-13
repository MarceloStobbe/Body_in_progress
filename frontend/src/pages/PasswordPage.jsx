import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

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

    return () => observer.disconnect();
  }, []);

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

    try {
      const token =
        localStorage.getItem('bip_access_token') || localStorage.getItem('access_token');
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

      const response = await fetch('/api/profile/password', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
          confirm_password: confirmPassword,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (response.ok) {
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setStatusType('success');
        setStatusMessage(data.message || 'Password updated successfully.');
      } else {
        setStatusType('danger');
        setStatusMessage(data.message || data.error || 'Could not update password.');
      }
    } catch {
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
                    onClick={() => setShowCurrentPassword((prev) => !prev)}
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
                    onClick={() => setShowNewPassword((prev) => !prev)}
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