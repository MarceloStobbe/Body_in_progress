import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const API_BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');
const DEFAULT_ACCENT_COLOR = '#82764f';
const MAX_LOGIN_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 60 * 1000;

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

function buildRequestHeaders(accessToken = null) {
  const csrfToken = readCsrfToken();
  const token =
    accessToken ||
    readPersistenceValue('bip_access_token') ||
    readPersistenceValue('access_token');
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

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function applyAccentValue(savedAccent) {
  if (savedAccent && savedAccent !== 'default') {
    document.body.setAttribute('data-accent', savedAccent);
    document.documentElement.style.removeProperty('--accent-color');
    document.body.style.removeProperty('--accent-color');
  } else {
    document.body.removeAttribute('data-accent');
    document.documentElement.style.setProperty('--accent-color', DEFAULT_ACCENT_COLOR);
    document.body.style.setProperty('--accent-color', DEFAULT_ACCENT_COLOR);
  }
}

function applySavedUserAccentOnLogin(userObj, remoteAccent = null) {
  const identifier = (userObj?.email || userObj?.id || '')
    .toString()
    .trim()
    .toLowerCase();
  const userKey = identifier ? `BIP_accent_user_${identifier}` : 'BIP_accent_user_default';

  if (isLocalTestMode()) {
    const savedAccent = readPersistenceValue(userKey) || 'default';
    applyAccentValue(savedAccent);
    return;
  }

  const resolvedAccent =
    remoteAccent ||
    userObj?.accent_color ||
    userObj?.accentColor ||
    readPersistenceValue(userKey) ||
    'default';
  writePersistenceValue(userKey, resolvedAccent);
  applyAccentValue(resolvedAccent);
}

export default function LoginPage() {
  const localMode = isLocalTestMode();
  const { login, logout } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const resetTokenFromUrl = searchParams.get('token') || '';

  const [activeTab, setActiveTab] = useState('login');
  const [loginView, setLoginView] = useState(resetTokenFromUrl ? 'reset' : 'login');

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [loginSuccess, setLoginSuccess] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutUntil, setLockoutUntil] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState(0);

  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotError, setForgotError] = useState('');
  const [forgotSuccess, setForgotSuccess] = useState('');
  const [isSendingResetLink, setIsSendingResetLink] = useState(false);

  const [resetToken, setResetToken] = useState(resetTokenFromUrl);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [resetError, setResetError] = useState('');
  const [isResettingPassword, setIsResettingPassword] = useState(false);

  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [termsAgreed, setTermsAgreed] = useState(false);
  const [termsFocused, setTermsFocused] = useState(false);
  const [registerError, setRegisterError] = useState('');
  const [isRegistering, setIsRegistering] = useState(false);

  const recordAuthInteraction = useCallback(
    (eventType, details = {}) => {
      const entry = {
        id: Date.now() + Math.random(),
        type: eventType,
        details,
        created_at: new Date().toISOString(),
      };
      if (localMode) {
        try {
          const prev = JSON.parse(readPersistenceValue('auth_interactions') || '[]');
          const next = Array.isArray(prev) ? [entry, ...prev].slice(0, 500) : [entry];
          writePersistenceValue('auth_interactions', JSON.stringify(next));
        } catch {
        }
        return;
      }

      fetch(buildApiUrl('/api/auth/interactions'), {
        method: 'POST',
        credentials: 'include',
        headers: buildRequestHeaders(),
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
    if (resetTokenFromUrl) {
      setResetToken(resetTokenFromUrl);
      setActiveTab('login');
      setLoginView('reset');
    }
  }, [resetTokenFromUrl]);

  useEffect(() => {
    document.body.removeAttribute('data-accent');
    document.documentElement.style.setProperty('--accent-color', DEFAULT_ACCENT_COLOR);
    document.body.style.setProperty('--accent-color', DEFAULT_ACCENT_COLOR);

    const handleClick = (e) => {
      const targetEl = e.target.closest('a, button, [role="button"]');
      if (!targetEl) return;
      const label =
        targetEl.getAttribute('aria-label') ||
        targetEl.getAttribute('title') ||
        targetEl.id ||
        (targetEl.textContent || '').trim().slice(0, 60);
      recordAuthInteraction('click', {
        element_id: targetEl.id || '',
        label,
      });
    };

    document.addEventListener('click', handleClick);

    return () => {
      document.removeEventListener('click', handleClick);
      document.documentElement.style.removeProperty('--accent-color');
      document.body.style.removeProperty('--accent-color');
    };
  }, [recordAuthInteraction]);

  useEffect(() => {
    if (!lockoutUntil) {
      setRemainingSeconds(0);
      return;
    }

    const updateTimer = () => {
      const diff = Math.ceil((lockoutUntil - Date.now()) / 1000);
      if (diff <= 0) {
        setLockoutUntil(0);
        setFailedAttempts(0);
        setRemainingSeconds(0);
        setLoginError('');
      } else {
        setRemainingSeconds(diff);
      }
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [lockoutUntil]);

  const finalizeSession = async (rawUser, accessToken, fallbackRedirect = '/dashboard') => {
    const normalizedEmail = String(rawUser?.email || '').trim().toLowerCase();
    let perEmailCache = {};

    if (localMode) {
      try {
        perEmailCache = JSON.parse(
          readPersistenceValue(`bip_profile_${normalizedEmail}`) || '{}'
        );
      } catch {
        perEmailCache = {};
      }
    } else if (normalizedEmail) {
      try {
        const profileRes = await fetch(
          buildApiUrl(`/api/auth/profile?email=${encodeURIComponent(normalizedEmail)}`),
          {
            method: 'GET',
            credentials: 'include',
            headers: buildRequestHeaders(accessToken),
          }
        );
        if (profileRes.ok) {
          const profileData = await profileRes.json().catch(() => ({}));
          perEmailCache = profileData.profile || profileData.user || profileData || {};
        }
      } catch {
        perEmailCache = {};
      }
    }

    const cachedPhoto = perEmailCache?.profile_photo || perEmailCache?.profilePhoto || '';
    const apiPhoto = rawUser?.profile_photo || rawUser?.profilePhoto || '';
    const resolvedPhoto = cachedPhoto.startsWith('data:') ? cachedPhoto : apiPhoto || cachedPhoto || '';

    const resolvedUser = {
      ...perEmailCache,
      ...(rawUser || {}),
      email: normalizedEmail,
      name: rawUser?.name || perEmailCache?.name || normalizedEmail.split('@')[0],
      bip_username:
        rawUser?.bip_username ||
        rawUser?.bipUsername ||
        perEmailCache?.bip_username ||
        '',
      profile_photo: resolvedPhoto,
      profilePhoto: resolvedPhoto,
    };

    if (accessToken) {
      writePersistenceValue('bip_access_token', accessToken);
      writePersistenceValue('access_token', accessToken);
    }

    if (normalizedEmail) {
      if (localMode) {
        writePersistenceValue(`bip_profile_${normalizedEmail}`, JSON.stringify(resolvedUser));
      } else {
        writePersistenceValue(`bip_profile_${normalizedEmail}`, JSON.stringify(resolvedUser));
        fetch(buildApiUrl('/api/auth/profile'), {
          method: 'PUT',
          credentials: 'include',
          headers: buildRequestHeaders(accessToken),
          body: JSON.stringify({ profile: resolvedUser }),
        }).catch(() => {});
      }
    }

    logout();
    login({
      user: resolvedUser,
      access_token: accessToken || null,
    });

    applySavedUserAccentOnLogin(
      resolvedUser,
      perEmailCache?.accent_color || perEmailCache?.accentColor || null
    );
    navigate(fallbackRedirect);
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setLoginError('');
    setLoginSuccess('');

    if (lockoutUntil && Date.now() < lockoutUntil) {
      setLoginError(`Too many attempts. Try again in ${remainingSeconds}s.`);
      return;
    }

    const normalizedEmail = loginEmail.trim().toLowerCase();
    if (!isValidEmail(normalizedEmail)) {
      setLoginError('Please enter a valid email address.');
      return;
    }

    if (!loginPassword) {
      setLoginError('Please enter your password.');
      return;
    }

    setIsLoggingIn(true);
    recordAuthInteraction('login_attempt', { email: normalizedEmail });

    try {
      const response = await fetch(buildApiUrl('/api/auth/login'), {
        method: 'POST',
        credentials: localMode ? 'same-origin' : 'include',
        headers: buildRequestHeaders(),
        body: JSON.stringify({
          email: normalizedEmail,
          password: loginPassword,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (
        response.ok &&
        (data.status === 'success' || data.authenticated || data.ok || Boolean(data.user))
      ) {
        setFailedAttempts(0);
        setLockoutUntil(0);
        setLoginPassword('');
        recordAuthInteraction('login_success', { email: normalizedEmail });

        const resolvedUser = {
          ...(data.user || {}),
          name: data.user?.name || data.user_name || normalizedEmail.split('@')[0],
          email: normalizedEmail,
          bip_username: data.user?.bip_username || data.bip_username || '',
          profile_photo: data.user?.profile_photo || data.user_profile_photo || '',
        };

        await finalizeSession(
          resolvedUser,
          data.access_token || data.token || null,
          '/dashboard'
        );
      } else {
        const nextAttempts = failedAttempts + 1;
        setFailedAttempts(nextAttempts);
        recordAuthInteraction('login_failed', {
          email: normalizedEmail,
          attempts: nextAttempts,
        });
        if (nextAttempts >= MAX_LOGIN_ATTEMPTS) {
          const until = Date.now() + LOCKOUT_DURATION_MS;
          setLockoutUntil(until);
          setLoginError('Too many failed attempts. Please wait 60 seconds before trying again.');
        } else {
          setLoginError(data.message || data.error || 'Invalid email or password.');
        }
      }
    } catch {
      setLoginError('Unable to sign in right now. Please try again.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleForgotPasswordSubmit = async (e) => {
    e.preventDefault();
    setForgotError('');
    setForgotSuccess('');

    const normalizedEmail = forgotEmail.trim().toLowerCase();
    if (!isValidEmail(normalizedEmail)) {
      setForgotError('Please enter a valid registered email address.');
      return;
    }

    setIsSendingResetLink(true);
    recordAuthInteraction('forgot_password_submit', { email: normalizedEmail });

    try {
      const response = await fetch(buildApiUrl('/api/auth/forgot-password'), {
        method: 'POST',
        credentials: localMode ? 'same-origin' : 'include',
        headers: buildRequestHeaders(),
        body: JSON.stringify({
          email: normalizedEmail,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (response.ok) {
        if (data.reset_token) {
          setResetToken(data.reset_token);
        }
        setForgotSuccess(
          data.message ||
            'If this email is registered, a password reset link has been sent to your inbox.'
        );
      } else {
        setForgotError(
          data.message || data.error || 'Unable to send reset link. Please check the email.'
        );
      }
    } catch {
      setForgotError('Unable to send password reset email right now. Please try again.');
    } finally {
      setIsSendingResetLink(false);
    }
  };

  const handleResetPasswordSubmit = async (e) => {
    e.preventDefault();
    setResetError('');

    if (!resetToken.trim()) {
      setResetError('Reset token is missing. Please open the link sent to your email.');
      return;
    }

    if (newPassword.length < 8) {
      setResetError('New password must be at least 8 characters long.');
      return;
    }

    if (newPassword !== confirmNewPassword) {
      setResetError('Passwords do not match.');
      return;
    }

    setIsResettingPassword(true);
    recordAuthInteraction('reset_password_submit');

    try {
      const response = await fetch(buildApiUrl('/api/auth/reset-password'), {
        method: 'POST',
        credentials: localMode ? 'same-origin' : 'include',
        headers: buildRequestHeaders(),
        body: JSON.stringify({
          token: resetToken.trim(),
          password: newPassword,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (response.ok) {
        setNewPassword('');
        setConfirmNewPassword('');
        setResetToken('');
        if (forgotEmail.trim()) {
          setLoginEmail(forgotEmail.trim().toLowerCase());
        }
        setLoginPassword('');
        setLoginError('');
        setLoginSuccess(
          data.message || 'Password updated successfully. Sign in with your new password.'
        );
        setLoginView('login');
        navigate('/login', { replace: true });
      } else {
        setResetError(
          data.message || data.error || 'Could not reset password. The link may have expired.'
        );
      }
    } catch {
      setResetError('Unable to reset password right now. Please try again.');
    } finally {
      setIsResettingPassword(false);
    }
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setRegisterError('');

    const normalizedName = regName.trim().replace(/\s+/g, ' ');
    const normalizedEmail = regEmail.trim().toLowerCase();

    if (normalizedName.length < 2) {
      setRegisterError('Please enter your full name.');
      return;
    }

    if (!isValidEmail(normalizedEmail)) {
      setRegisterError('Please enter a valid email address.');
      return;
    }

    if (regPassword.length < 8) {
      setRegisterError('Password must be at least 8 characters.');
      return;
    }

    if (!termsAgreed) {
      setRegisterError('Please agree to the Terms of Service and Privacy Policy.');
      return;
    }

    setIsRegistering(true);
    recordAuthInteraction('register_submit', { email: normalizedEmail });

    try {
      const response = await fetch(buildApiUrl('/api/auth/register'), {
        method: 'POST',
        credentials: localMode ? 'same-origin' : 'include',
        headers: buildRequestHeaders(),
        body: JSON.stringify({
          name: normalizedName,
          email: normalizedEmail,
          password: regPassword,
          terms_accepted: true,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (
        response.ok &&
        (data.status === 'success' ||
          data.registered ||
          data.created ||
          data.ok ||
          Boolean(data.user) ||
          response.status === 201)
      ) {
        setRegPassword('');
        recordAuthInteraction('register_success', { email: normalizedEmail });

        const resolvedUser = {
          ...(data.user || {}),
          name: data.user?.name || normalizedName,
          email: normalizedEmail,
          bip_username: data.user?.bip_username || '',
          profile_photo: data.user?.profile_photo || data.user_profile_photo || '',
        };

        await finalizeSession(
          resolvedUser,
          data.access_token || data.token || null,
          data.redirect_to || '/dashboard'
        );
      } else {
        setRegisterError(
          data.message ||
            data.error ||
            `Registration failed (${response.status}). Check your backend /api/auth/register route.`
        );
      }
    } catch {
      setRegisterError('Unable to reach /api/auth/register. Check if the backend server is running.');
    } finally {
      setIsRegistering(false);
    }
  };

  const passwordStrength = evaluatePasswordStrength(regPassword);
  const newPasswordStrength = evaluatePasswordStrength(newPassword);
  const isLockedOut = Boolean(lockoutUntil && Date.now() < lockoutUntil);

  const authScopeStyle = { '--accent-color': DEFAULT_ACCENT_COLOR };
  const inputStyle = { backgroundColor: '#ffffff', color: '#111111' };
  const eyeButtonStyle = {
    backgroundColor: '#ffffff',
    borderColor: '#6c757d',
    color: '#111111',
  };
  const plainActionLinkStyle = {
    background: 'transparent',
    backgroundColor: 'transparent',
    border: 'none',
    boxShadow: 'none',
    padding: 0,
    color: DEFAULT_ACCENT_COLOR,
    fontSize: '0.85rem',
    fontWeight: 600,
    textDecoration: 'underline',
    cursor: 'pointer',
  };
  const alertBoxStyle = {
    backgroundColor: 'rgba(130, 118, 79, 0.18)',
    border: `1px solid ${DEFAULT_ACCENT_COLOR}`,
    color: '#ffffff',
  };
  const successBoxStyle = {
    backgroundColor: 'rgba(130, 118, 79, 0.25)',
    border: `1px solid ${DEFAULT_ACCENT_COLOR}`,
    color: '#ffffff',
  };
  const tabButtonStyle = (isActive) => ({
    backgroundColor: isActive ? DEFAULT_ACCENT_COLOR : 'transparent',
    color: isActive ? '#111111' : 'var(--text-muted, #9ca3af)',
  });
  const submitButtonStyle = {
    backgroundColor: DEFAULT_ACCENT_COLOR,
    color: '#111111',
    border: 'none',
  };
  const termsCheckboxStyle = {
    backgroundColor: termsAgreed ? DEFAULT_ACCENT_COLOR : '#000000',
    borderColor: termsAgreed || termsFocused ? DEFAULT_ACCENT_COLOR : '#8a8f98',
    outline: termsFocused ? `2px solid ${DEFAULT_ACCENT_COLOR}` : 'none',
    outlineOffset: '2px',
    boxShadow: termsFocused
      ? `0 0 0 0.25rem color-mix(in srgb, ${DEFAULT_ACCENT_COLOR} 35%, transparent)`
      : 'none',
  };

  return (
    <div className="row justify-content-center align-items-center py-0" style={authScopeStyle}>
      <div className="col-md-6 col-lg-5">
        <div
          className="p-4 p-md-5 rounded-4 shadow-lg auth-card-container"
          style={{
            backgroundColor: '#262626',
            borderTop: `4px solid ${DEFAULT_ACCENT_COLOR}`,
          }}
        >
          <ul
            className="nav nav-pills nav-fill mb-4 p-1 rounded-pill auth-tabs-container"
            id="authTabs"
            role="tablist"
          >
            <li className="nav-item" role="presentation">
              <button
                className={`nav-link rounded-pill fw-bold text-uppercase small ${
                  activeTab === 'login' ? 'active' : ''
                }`}
                id="login-tab"
                type="button"
                role="tab"
                aria-selected={activeTab === 'login'}
                style={tabButtonStyle(activeTab === 'login')}
                onClick={() => {
                  setActiveTab('login');
                  setLoginView(resetTokenFromUrl ? 'reset' : 'login');
                  setLoginError('');
                  recordAuthInteraction('switch_tab', { tab: 'login' });
                }}
              >
                Sign In
              </button>
            </li>
            <li className="nav-item" role="presentation">
              <button
                className={`nav-link rounded-pill fw-bold text-uppercase small ${
                  activeTab === 'register' ? 'active' : ''
                }`}
                id="register-tab"
                type="button"
                role="tab"
                aria-selected={activeTab === 'register'}
                style={tabButtonStyle(activeTab === 'register')}
                onClick={() => {
                  setActiveTab('register');
                  setRegisterError('');
                  recordAuthInteraction('switch_tab', { tab: 'register' });
                }}
              >
                Register
              </button>
            </li>
          </ul>

          <div className="tab-content" id="authTabsContent">
            <div
              className={`tab-pane fade ${activeTab === 'login' ? 'show active' : ''}`}
              id="login-content"
              role="tabpanel"
              aria-labelledby="login-tab"
            >
              {loginView === 'login' && (
                <>
                  <h3 className="fw-bold text-light mb-4 text-center">Welcome Back</h3>

                  {loginSuccess && (
                    <div
                      className="py-2 px-3 mb-3 small rounded-3 fw-semibold"
                      role="status"
                      style={successBoxStyle}
                    >
                      {loginSuccess}
                    </div>
                  )}

                  {loginError && (
                    <div
                      className="py-2 px-3 mb-3 small rounded-3 fw-semibold"
                      role="alert"
                      style={alertBoxStyle}
                    >
                      {loginError}
                    </div>
                  )}

                  <form onSubmit={handleLoginSubmit} noValidate>
                    <div className="mb-3">
                      <label htmlFor="login-email" className="form-label text-light small fw-bold">
                        Email Address
                      </label>
                      <input
                        type="email"
                        className="form-control border-secondary"
                        style={inputStyle}
                        id="login-email"
                        name="email"
                        autoComplete="email"
                        maxLength={254}
                        required
                        placeholder="your@email.com"
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                      />
                    </div>

                    <div className="mb-2">
                      <label htmlFor="login-password" className="form-label text-light small fw-bold">
                        Password
                      </label>
                      <div className="input-group">
                        <input
                          type={showLoginPassword ? 'text' : 'password'}
                          className="form-control border-secondary"
                          style={inputStyle}
                          id="login-password"
                          name="password"
                          autoComplete="current-password"
                          maxLength={128}
                          required
                          placeholder="••••••••"
                          value={loginPassword}
                          onChange={(e) => setLoginPassword(e.target.value)}
                        />
                        <button
                          type="button"
                          className="btn btn-outline-secondary"
                          style={eyeButtonStyle}
                          aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                          onClick={() => setShowLoginPassword((prev) => !prev)}
                        >
                          <i className={`bi ${showLoginPassword ? 'bi-eye-slash' : 'bi-eye'}`}></i>
                        </button>
                      </div>
                    </div>

                    <div className="d-flex justify-content-end mb-4">
                      <button
                        type="button"
                        className="auth-link-btn"
                        style={plainActionLinkStyle}
                        onClick={() => {
                          setForgotEmail(loginEmail);
                          setForgotError('');
                          setForgotSuccess('');
                          setLoginError('');
                          setLoginSuccess('');
                          setLoginView('forgot');
                          recordAuthInteraction('open_forgot_password');
                        }}
                      >
                        Forgot Password?
                      </button>
                    </div>

                    <button
                      type="submit"
                      disabled={isLoggingIn || isLockedOut}
                      style={submitButtonStyle}
                      className="btn w-100 py-3 fw-bold rounded-pill shadow-sm text-uppercase auth-submit-btn"
                    >
                      {isLockedOut
                        ? `Locked (${remainingSeconds}s)`
                        : isLoggingIn
                        ? 'Signing In...'
                        : 'Access Account'}
                    </button>
                  </form>
                </>
              )}

              {loginView === 'forgot' && (
                <>
                  <h3 className="fw-bold text-light mb-2 text-center">Forgot Password</h3>
                  <p className="text-light small text-center mb-4" style={{ opacity: 0.85 }}>
                    Enter your registered email address and we will send a link to reset your password.
                  </p>

                  {forgotSuccess && (
                    <div
                      className="py-2 px-3 mb-3 small rounded-3 fw-semibold"
                      role="status"
                      style={successBoxStyle}
                    >
                      <div>{forgotSuccess}</div>
                      {resetToken && (
                        <button
                          type="button"
                          className="auth-link-btn mt-2 d-inline-block"
                          style={plainActionLinkStyle}
                          onClick={() => {
                            setResetError('');
                            setLoginView('reset');
                          }}
                        >
                          Create New Password Now
                        </button>
                      )}
                    </div>
                  )}

                  {forgotError && (
                    <div
                      className="py-2 px-3 mb-3 small rounded-3 fw-semibold"
                      role="alert"
                      style={alertBoxStyle}
                    >
                      {forgotError}
                    </div>
                  )}

                  <form onSubmit={handleForgotPasswordSubmit} noValidate>
                    <div className="mb-4">
                      <label htmlFor="forgot-email" className="form-label text-light small fw-bold">
                        Registered Email Address
                      </label>
                      <input
                        type="email"
                        className="form-control border-secondary"
                        style={inputStyle}
                        id="forgot-email"
                        name="email"
                        autoComplete="email"
                        maxLength={254}
                        required
                        placeholder="your@email.com"
                        value={forgotEmail}
                        onChange={(e) => setForgotEmail(e.target.value)}
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={isSendingResetLink}
                      style={submitButtonStyle}
                      className="btn w-100 py-3 fw-bold rounded-pill shadow-sm text-uppercase auth-submit-btn mb-3"
                    >
                      {isSendingResetLink ? 'Sending Link...' : 'Send Reset Link'}
                    </button>

                    <div className="text-center">
                      <button
                        type="button"
                        className="auth-link-btn"
                        style={plainActionLinkStyle}
                        onClick={() => {
                          setForgotError('');
                          setForgotSuccess('');
                          setLoginView('login');
                        }}
                      >
                        Back to Sign In
                      </button>
                    </div>
                  </form>
                </>
              )}

              {loginView === 'reset' && (
                <>
                  <h3 className="fw-bold text-light mb-2 text-center">Create New Password</h3>
                  <p className="text-light small text-center mb-4" style={{ opacity: 0.85 }}>
                    Choose a new password with at least 8 characters for your account.
                  </p>

                  {resetError && (
                    <div
                      className="py-2 px-3 mb-3 small rounded-3 fw-semibold"
                      role="alert"
                      style={alertBoxStyle}
                    >
                      {resetError}
                    </div>
                  )}

                  <form onSubmit={handleResetPasswordSubmit} noValidate>
                    {!resetTokenFromUrl && (
                      <div className="mb-3">
                        <label htmlFor="reset-token" className="form-label text-light small fw-bold">
                          Reset Token
                        </label>
                        <input
                          type="text"
                          className="form-control border-secondary"
                          style={inputStyle}
                          id="reset-token"
                          name="token"
                          required
                          placeholder="Paste token from email link"
                          value={resetToken}
                          onChange={(e) => setResetToken(e.target.value)}
                        />
                      </div>
                    )}

                    <div className="mb-3">
                      <label htmlFor="new-password" className="form-label text-light small fw-bold">
                        New Password (Min. 8 characters)
                      </label>
                      <div className="input-group">
                        <input
                          type={showNewPassword ? 'text' : 'password'}
                          className="form-control border-secondary"
                          style={inputStyle}
                          id="new-password"
                          name="password"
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

                    <div className="mb-4">
                      <label
                        htmlFor="confirm-new-password"
                        className="form-label text-light small fw-bold"
                      >
                        Confirm New Password
                      </label>
                      <input
                        type={showNewPassword ? 'text' : 'password'}
                        className="form-control border-secondary"
                        style={inputStyle}
                        id="confirm-new-password"
                        name="confirm_password"
                        autoComplete="new-password"
                        minLength={8}
                        maxLength={128}
                        required
                        placeholder="••••••••"
                        value={confirmNewPassword}
                        onChange={(e) => setConfirmNewPassword(e.target.value)}
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={isResettingPassword}
                      style={submitButtonStyle}
                      className="btn w-100 py-3 fw-bold rounded-pill shadow-sm text-uppercase auth-submit-btn mb-3"
                    >
                      {isResettingPassword ? 'Saving Password...' : 'Save New Password'}
                    </button>

                    <div className="text-center">
                      <button
                        type="button"
                        className="auth-link-btn"
                        style={plainActionLinkStyle}
                        onClick={() => {
                          setResetError('');
                          setLoginView('login');
                        }}
                      >
                        Back to Sign In
                      </button>
                    </div>
                  </form>
                </>
              )}
            </div>

            <div
              className={`tab-pane fade ${activeTab === 'register' ? 'show active' : ''}`}
              id="register-content"
              role="tabpanel"
              aria-labelledby="register-tab"
            >
              <h3 className="fw-bold text-light mb-4 text-center">Create Your Account</h3>

              {registerError && (
                <div
                  className="py-2 px-3 mb-3 small rounded-3 fw-semibold"
                  role="alert"
                  style={alertBoxStyle}
                >
                  {registerError}
                </div>
              )}

              <form onSubmit={handleRegisterSubmit} noValidate>
                <div className="mb-3">
                  <label htmlFor="reg-name" className="form-label text-light small fw-bold">
                    Full Name
                  </label>
                  <input
                    type="text"
                    className="form-control border-secondary"
                    style={inputStyle}
                    id="reg-name"
                    name="name"
                    autoComplete="name"
                    maxLength={120}
                    required
                    placeholder="Your Full Name"
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                  />
                </div>

                <div className="mb-3">
                  <label htmlFor="reg-email" className="form-label text-light small fw-bold">
                    Email Address
                  </label>
                  <input
                    type="email"
                    className="form-control border-secondary"
                    style={inputStyle}
                    id="reg-email"
                    name="email"
                    autoComplete="email"
                    maxLength={254}
                    required
                    placeholder="your@email.com"
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                  />
                </div>

                <div className="mb-3">
                  <label htmlFor="reg-password" className="form-label text-light small fw-bold">
                    Password (Min. 8 characters)
                  </label>
                  <div className="input-group">
                    <input
                      type={showRegPassword ? 'text' : 'password'}
                      className="form-control border-secondary"
                      style={inputStyle}
                      id="reg-password"
                      name="password"
                      autoComplete="new-password"
                      required
                      minLength={8}
                      maxLength={128}
                      placeholder="••••••••"
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn btn-outline-secondary"
                      style={eyeButtonStyle}
                      aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                      onClick={() => setShowRegPassword((prev) => !prev)}
                    >
                      <i className={`bi ${showRegPassword ? 'bi-eye-slash' : 'bi-eye'}`}></i>
                    </button>
                  </div>
                  {passwordStrength.label && (
                    <small className={`d-block mt-1 fw-semibold ${passwordStrength.tone}`}>
                      Password strength: {passwordStrength.label}
                    </small>
                  )}
                </div>

                <div className="mb-4 form-check">
                  <input
                    type="checkbox"
                    className="form-check-input border-secondary"
                    id="termsCheck"
                    required
                    style={termsCheckboxStyle}
                    checked={termsAgreed}
                    onFocus={() => setTermsFocused(true)}
                    onBlur={() => setTermsFocused(false)}
                    onChange={(e) => setTermsAgreed(e.target.checked)}
                  />
                  <label
                    className="form-check-label text-light small terms-label"
                    htmlFor="termsCheck"
                  >
                    I have read and agree to the{' '}
                    <Link
                      to="/terms"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="terms-link"
                      style={{ color: DEFAULT_ACCENT_COLOR }}
                    >
                      Terms of Service
                    </Link>{' '}
                    and{' '}
                    <Link
                      to="/privacy"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="terms-link"
                      style={{ color: DEFAULT_ACCENT_COLOR }}
                    >
                      Privacy Policy
                    </Link>
                    .
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={isRegistering}
                  style={submitButtonStyle}
                  className="btn w-100 py-3 fw-bold rounded-pill shadow-sm text-uppercase auth-submit-btn"
                >
                  {isRegistering ? 'Creating Account...' : 'Create Account & Setup Profile'}
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}