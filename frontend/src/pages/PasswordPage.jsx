import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

const PASSWORD_INPUT_STYLE = {
  backgroundColor: '#000000',
  color: '#ffffff',
  borderColor: '#6c757d',
};

const EYE_BUTTON_STYLE = {
  backgroundColor: '#000000',
  borderColor: '#6c757d',
  color: '#ffffff',
};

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

  const newPasswordStrength = evaluatePasswordStrength(newPassword);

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
                    className="form-control bg-dark text-light border-secondary"
                    style={PASSWORD_INPUT_STYLE}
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
                    style={EYE_BUTTON_STYLE}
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
                    className="form-control bg-dark text-light border-secondary"
                    style={PASSWORD_INPUT_STYLE}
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
                    style={EYE_BUTTON_STYLE}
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
                  className="form-control bg-dark text-light border-secondary"
                  style={PASSWORD_INPUT_STYLE}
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