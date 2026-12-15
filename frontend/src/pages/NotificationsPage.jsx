import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';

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

function getAuthHeaders() {
  const token =
    readPersistenceValue('bip_access_token') || readPersistenceValue('access_token');
  const headers = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

function isLightThemeActive() {
  if (typeof document === 'undefined') return false;
  const bodyTheme = (document.body.getAttribute('data-theme') || '').toLowerCase();
  if (bodyTheme === 'light') return true;
  if (bodyTheme === 'dark') return false;

  if (!isLocalTestMode()) {
    return document.body.classList.contains('light-mode');
  }

  const storedTheme = (
    readPersistenceValue('BIP_theme') ||
    readPersistenceValue('bip_theme') ||
    readPersistenceValue('theme') ||
    'dark'
  ).toLowerCase();

  return storedTheme.includes('light') || document.body.classList.contains('light-mode');
}

export default function NotificationsPage() {
  const localMode = isLocalTestMode();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [isLightMode, setIsLightMode] = useState(isLightThemeActive);
  const [notifications, setNotifications] = useState([]);
  const [reports, setReports] = useState([]);
  const [users, setUsers] = useState([]);

  const [mailFolder, setMailFolder] = useState('received');
  const [showCompose, setShowCompose] = useState(!isAdmin);
  const [showAccountManagement, setShowAccountManagement] = useState(false);

  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('feedback');
  const [message, setMessage] = useState('');
  const [replyDrafts, setReplyDrafts] = useState({});
  const [moderationReasons, setModerationReasons] = useState({});
  const [selectedUserId, setSelectedUserId] = useState('');
  const [userActionStatus, setUserActionStatus] = useState('banned');
  const [userActionReason, setUserActionReason] = useState('');
  const [feedbackBanner, setFeedbackBanner] = useState('');
  const [errorBanner, setErrorBanner] = useState('');

  const recordNotificationInteraction = useCallback(
    (eventType, details = {}) => {
      const entry = {
        id: Date.now() + Math.random(),
        type: eventType,
        details,
        created_at: new Date().toISOString(),
      };
      if (localMode) {
        try {
          const prev = JSON.parse(readPersistenceValue('notifications_interactions') || '[]');
          const next = Array.isArray(prev) ? [entry, ...prev].slice(0, 500) : [entry];
          writePersistenceValue('notifications_interactions', JSON.stringify(next));
        } catch {
        }
        return;
      }

      fetch(buildApiUrl('/api/notifications/interactions'), {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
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
    const syncTheme = () => setIsLightMode(isLightThemeActive());
    syncTheme();

    const observer = new MutationObserver(syncTheme);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'class'],
    });
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ['data-theme', 'class'],
    });

    const handleStorage = (event) => {
      if (!localMode) return;
      if (
        event.key === 'BIP_theme' ||
        event.key === 'bip_theme' ||
        event.key === 'theme'
      ) {
        syncTheme();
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
      recordNotificationInteraction('click', {
        element_id: targetEl.id || '',
        label,
      });
    };

    window.addEventListener('storage', handleStorage);
    document.addEventListener('click', handleClick);

    return () => {
      observer.disconnect();
      window.removeEventListener('storage', handleStorage);
      document.removeEventListener('click', handleClick);
    };
  }, [localMode, recordNotificationInteraction]);

  const palette = useMemo(() => {
    if (isLightMode) {
      return {
        cardBg: '#ffffff',
        cardBorder: '#d0d7de',
        itemBg: '#f6f8fa',
        itemBorder: '#d8dee4',
        inputBg: '#ffffff',
        inputColor: '#111827',
        placeholderColor: '#6b7280',
        inputBorder: '#6b7280',
        textPrimary: '#111827',
        textMuted: '#4b5563',
        navActiveBg: 'var(--accent-color)',
        navActiveText: '#111111',
      };
    }
    return {
      cardBg: '#18181b',
      cardBorder: '#2e2e36',
      itemBg: '#121215',
      itemBorder: '#2c2c35',
      inputBg: '#141417',
      inputColor: '#ffffff',
      placeholderColor: '#cbd5e1',
      inputBorder: '#71717a',
      textPrimary: '#ffffff',
      textMuted: '#d4d4d8',
      navActiveBg: 'var(--accent-color)',
      navActiveText: '#111111',
    };
  }, [isLightMode]);

  const loadData = useCallback(async () => {
    setErrorBanner('');
    if (!user?.id) {
      setNotifications([]);
      setReports([]);
      setUsers([]);
      return;
    }

    const headers = getAuthHeaders();
    try {
      const notifRes = await fetch(buildApiUrl('/api/notifications'), {
        credentials: 'include',
        headers,
      });
      if (notifRes.ok) {
        const data = await notifRes.json();
        const list = Array.isArray(data)
          ? data
          : Array.isArray(data?.notifications)
          ? data.notifications
          : [];
        setNotifications(list);
      } else {
        setNotifications([]);
      }

      if (isAdmin) {
        const [repRes, usrRes] = await Promise.all([
          fetch(buildApiUrl('/api/admin/reports'), { credentials: 'include', headers }),
          fetch(buildApiUrl('/api/admin/users'), { credentials: 'include', headers }),
        ]);
        if (repRes.ok) {
          const repData = await repRes.json();
          const repList = Array.isArray(repData)
            ? repData
            : Array.isArray(repData?.reports)
            ? repData.reports
            : [];
          setReports(repList);
        } else {
          setReports([]);
        }
        if (usrRes.ok) {
          const usrData = await usrRes.json();
          const usrList = Array.isArray(usrData)
            ? usrData
            : Array.isArray(usrData?.users)
            ? usrData.users
            : [];
          setUsers(usrList);
        } else {
          setUsers([]);
        }
      } else {
        setReports([]);
        setUsers([]);
      }
    } catch {
      setErrorBanner('Unable to load notifications.');
    }
  }, [isAdmin, user?.id]);

  useEffect(() => {
    setNotifications([]);
    setReports([]);
    setUsers([]);
    setReplyDrafts({});
    setModerationReasons({});
    setSelectedUserId('');
    setShowCompose(!isAdmin);
    setShowAccountManagement(false);
    loadData();
  }, [loadData, user?.id, isAdmin]);

  const receivedNotifications = useMemo(() => {
    if (!user?.id) return [];
    return notifications.filter((n) => {
      if (isAdmin) {
        return n.recipient_id === user.id || (n.recipient_id === null && n.sender_id !== user.id);
      }
      return n.recipient_id === user.id || n.sender_id !== user.id;
    });
  }, [notifications, user?.id, isAdmin]);

  const sentNotifications = useMemo(() => {
    if (!user?.id) return [];
    return notifications.filter((n) => n.sender_id === user.id);
  }, [notifications, user?.id]);

  const visibleNotifications = isAdmin
    ? mailFolder === 'sent'
      ? sentNotifications
      : receivedNotifications
    : notifications;

  const handleSendNotification = async (e) => {
    e.preventDefault();
    setFeedbackBanner('');
    setErrorBanner('');
    if (!message.trim()) return;

    try {
      const res = await fetch(buildApiUrl('/api/notifications'), {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          subject: subject.trim(),
          category,
          message: message.trim(),
        }),
      });

      if (res.ok) {
        recordNotificationInteraction('send_notification', { category });
        setSubject('');
        setMessage('');
        setFeedbackBanner('Message sent.');
        loadData();
      } else {
        setErrorBanner('Could not send message.');
      }
    } catch {
      setErrorBanner('Could not send message.');
    }
  };

  const handleReply = async (notif) => {
    const text = (replyDrafts[notif.id] || '').trim();
    if (!text) return;
    setFeedbackBanner('');
    setErrorBanner('');

    const targetRecipientId =
      notif.sender_id && notif.sender_id !== user?.id
        ? notif.sender_id
        : notif.recipient_id && notif.recipient_id !== user?.id
        ? notif.recipient_id
        : notif.sender_id;

    const endpoint = isAdmin
      ? buildApiUrl('/api/admin/notifications/reply')
      : buildApiUrl('/api/notifications');
    const payload = isAdmin
      ? {
          recipient_id: targetRecipientId,
          parent_id: notif.id,
          subject: notif.subject ? `Re: ${notif.subject}` : 'Admin reply',
          message: text,
        }
      : {
          parent_id: notif.id,
          category: 'reply',
          subject: notif.subject ? `Re: ${notif.subject}` : 'Reply',
          message: text,
        };

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        recordNotificationInteraction('reply_notification', { notification_id: notif.id });
        setReplyDrafts((prev) => ({ ...prev, [notif.id]: '' }));
        setFeedbackBanner('Reply sent.');
        loadData();
      } else {
        setErrorBanner('Could not send reply.');
      }
    } catch {
      setErrorBanner('Could not send reply.');
    }
  };

  const handleMarkRead = async (notifId) => {
    try {
      const res = await fetch(buildApiUrl(`/api/notifications/${notifId}/read`), {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        recordNotificationInteraction('mark_notification_read', { notification_id: notifId });
        loadData();
      }
    } catch {
      setErrorBanner('Could not update notification.');
    }
  };

  const handleResolveReport = async (reportId, decision, defaultReason) => {
    setFeedbackBanner('');
    setErrorBanner('');
    const reason = (moderationReasons[reportId] || defaultReason || 'Improper content').trim();

    try {
      const res = await fetch(buildApiUrl(`/api/admin/reports/${reportId}/resolve`), {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          decision,
          reason,
        }),
      });

      if (res.ok) {
        recordNotificationInteraction('resolve_report', { report_id: reportId, decision });
        setFeedbackBanner(
          decision === 'delete_content'
            ? 'Content removed and notifications sent.'
            : 'Report dismissed.'
        );
        loadData();
      } else {
        setErrorBanner('Could not process report.');
      }
    } catch {
      setErrorBanner('Could not process report.');
    }
  };

  const handleUserStatusUpdate = async (e) => {
    e.preventDefault();
    if (!selectedUserId) return;
    setFeedbackBanner('');
    setErrorBanner('');

    try {
      const res = await fetch(buildApiUrl(`/api/admin/users/${selectedUserId}/status`), {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          status: userActionStatus,
          reason: userActionReason.trim() || 'Improper use',
        }),
      });

      if (res.ok) {
        recordNotificationInteraction('update_user_status', {
          target_user_id: selectedUserId,
          status: userActionStatus,
        });
        setUserActionReason('');
        setFeedbackBanner('Account status updated and notification sent.');
        loadData();
      } else {
        setErrorBanner('Could not update account status.');
      }
    } catch {
      setErrorBanner('Could not update account status.');
    }
  };

  const scopedFieldStyle = {
    backgroundColor: palette.inputBg,
    color: palette.inputColor,
    borderColor: palette.inputBorder,
    caretColor: palette.inputColor,
  };

  return (
    <div
      className="row justify-content-center bip-notif-scope"
      style={{ color: palette.textPrimary }}
    >
      <style>{`
        .bip-notif-scope .bip-field,
        .bip-notif-scope .bip-field:focus,
        .bip-notif-scope .bip-field option {
          background-color: ${palette.inputBg} !important;
          color: ${palette.inputColor} !important;
          border-color: ${palette.inputBorder} !important;
          caret-color: ${palette.inputColor} !important;
        }
        .bip-notif-scope .bip-field::placeholder {
          color: ${palette.placeholderColor} !important;
          opacity: 1 !important;
        }
      `}</style>

      <div className="col-lg-10">
        <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-4">
          <h2 className="fw-bold mb-0" style={{ color: 'var(--accent-color)' }}>
            {isAdmin ? 'Admin Mailbox & Notifications' : 'Notifications & Messages'}
          </h2>

          {isAdmin && (
            <div className="d-flex flex-wrap gap-2">
              <button
                type="button"
                className="btn fw-bold rounded-pill px-3 py-2 small"
                style={{
                  backgroundColor: 'var(--accent-color)',
                  color: '#111111',
                  border: '1px solid var(--accent-color)',
                }}
                onClick={() => setShowCompose(true)}
              >
                + New Notification
              </button>

              <button
                type="button"
                className="btn fw-bold rounded-pill px-3 py-2 small"
                style={{
                  backgroundColor: showAccountManagement ? 'var(--accent-color)' : 'transparent',
                  color: showAccountManagement ? '#111111' : palette.textPrimary,
                  border: `1px solid ${palette.cardBorder}`,
                }}
                onClick={() => setShowAccountManagement((prev) => !prev)}
              >
                User Account Management
              </button>
            </div>
          )}
        </div>

        {feedbackBanner && (
          <div className="alert alert-success py-2 small" role="status">
            {feedbackBanner}
          </div>
        )}
        {errorBanner && (
          <div className="alert alert-danger py-2 small" role="alert">
            {errorBanner}
          </div>
        )}

        {showCompose && (
          <div
            className="card rounded-4 p-4 mb-4"
            style={{
              backgroundColor: palette.cardBg,
              borderColor: palette.cardBorder,
              color: palette.textPrimary,
            }}
          >
            <h5 className="fw-bold mb-3" style={{ color: 'var(--accent-color)' }}>
              {isAdmin ? 'Write Notification / Comment' : 'Send Comment, Complaint or Suggestion'}
            </h5>
            <form onSubmit={handleSendNotification}>
              <div className="row g-2 mb-2">
                <div className="col-md-4">
                  <select
                    className="form-select bip-field"
                    style={scopedFieldStyle}
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    <option value="feedback">Suggestion / Comment</option>
                    <option value="complaint">Complaint</option>
                    {isAdmin && <option value="announcement">Notification</option>}
                  </select>
                </div>
                <div className="col-md-8">
                  <input
                    type="text"
                    className="form-control bip-field"
                    style={scopedFieldStyle}
                    placeholder="Subject"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                  />
                </div>
              </div>
              <div className="mb-3">
                <textarea
                  className="form-control bip-field"
                  style={scopedFieldStyle}
                  rows="3"
                  placeholder="Write your message..."
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                ></textarea>
              </div>
              <button
                type="submit"
                className="btn fw-bold rounded-pill px-4"
                style={{ backgroundColor: 'var(--accent-color)', color: '#111111' }}
              >
                Send Message
              </button>
            </form>
          </div>
        )}

        <div
          className="card rounded-4 p-4 mb-4"
          style={{
            backgroundColor: palette.cardBg,
            borderColor: palette.cardBorder,
            color: palette.textPrimary,
          }}
        >
          <div className="row g-3">
            {isAdmin && (
              <div className="col-md-3">
                <div className="d-flex flex-md-column gap-2">
                  <button
                    type="button"
                    className="btn text-start fw-semibold rounded-3 px-3 py-2"
                    style={{
                      backgroundColor:
                        mailFolder === 'received' ? palette.navActiveBg : palette.itemBg,
                      color: mailFolder === 'received' ? palette.navActiveText : palette.textPrimary,
                      border: `1px solid ${palette.itemBorder}`,
                    }}
                    onClick={() => setMailFolder('received')}
                  >
                    Receive Emails ({receivedNotifications.length})
                  </button>
                  <button
                    type="button"
                    className="btn text-start fw-semibold rounded-3 px-3 py-2"
                    style={{
                      backgroundColor:
                        mailFolder === 'sent' ? palette.navActiveBg : palette.itemBg,
                      color: mailFolder === 'sent' ? palette.navActiveText : palette.textPrimary,
                      border: `1px solid ${palette.itemBorder}`,
                    }}
                    onClick={() => setMailFolder('sent')}
                  >
                    Send Emails ({sentNotifications.length})
                  </button>
                </div>
              </div>
            )}

            <div className={isAdmin ? 'col-md-9' : 'col-12'}>
              <h5 className="fw-bold mb-3" style={{ color: 'var(--accent-color)' }}>
                {isAdmin
                  ? mailFolder === 'sent'
                    ? 'Sent Emails'
                    : 'Received Emails'
                  : 'Inbox & Notifications'}
              </h5>

              {visibleNotifications.length === 0 ? (
                <p className="small mb-0" style={{ color: palette.textMuted }}>
                  {isAdmin && mailFolder === 'sent'
                    ? 'No sent emails yet.'
                    : 'No notifications yet.'}
                </p>
              ) : (
                <div className="d-flex flex-column gap-3">
                  {visibleNotifications.map((n) => (
                    <div
                      key={n.id}
                      className="p-3 rounded-3"
                      style={{
                        backgroundColor: palette.itemBg,
                        border: `1px solid ${palette.itemBorder}`,
                        color: palette.textPrimary,
                      }}
                    >
                      <div className="d-flex justify-content-between align-items-center mb-1 gap-2">
                        <strong style={{ color: palette.textPrimary }}>
                          {n.subject || n.category}
                        </strong>
                        <div className="d-flex align-items-center gap-2">
                          <span className="small" style={{ color: palette.textMuted }}>
                            {n.created_at}
                          </span>
                          {!n.is_read && n.recipient_id === user?.id && (
                            <button
                              type="button"
                              className="btn btn-sm py-0 px-2"
                              style={{
                                color: palette.textPrimary,
                                border: `1px solid ${palette.inputBorder}`,
                              }}
                              onClick={() => handleMarkRead(n.id)}
                            >
                              Mark read
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="small mb-2" style={{ color: palette.textPrimary }}>
                        {n.message}
                      </p>
                      <div className="input-group input-group-sm">
                        <input
                          type="text"
                          className="form-control bip-field"
                          style={scopedFieldStyle}
                          placeholder="Write a reply..."
                          value={replyDrafts[n.id] || ''}
                          onChange={(e) =>
                            setReplyDrafts((prev) => ({ ...prev, [n.id]: e.target.value }))
                          }
                        />
                        <button
                          type="button"
                          className="btn fw-semibold"
                          style={{
                            backgroundColor: 'var(--accent-color)',
                            color: '#111111',
                          }}
                          onClick={() => handleReply(n)}
                        >
                          Reply
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {isAdmin && (
          <>
            <div
              className="card rounded-4 p-4 mb-4"
              style={{
                backgroundColor: palette.cardBg,
                borderColor: palette.cardBorder,
                color: palette.textPrimary,
              }}
            >
              <h5 className="fw-bold mb-3" style={{ color: 'var(--accent-color)' }}>
                Reported Content Moderation
              </h5>
              {reports.length === 0 ? (
                <p className="small mb-0" style={{ color: palette.textMuted }}>
                  No reports submitted.
                </p>
              ) : (
                <div className="d-flex flex-column gap-3">
                  {reports.map((rep) => (
                    <div
                      key={rep.id}
                      className="p-3 rounded-3"
                      style={{
                        backgroundColor: palette.itemBg,
                        border: `1px solid ${palette.itemBorder}`,
                        color: palette.textPrimary,
                      }}
                    >
                      <div className="d-flex justify-content-between align-items-center mb-1">
                        <strong style={{ color: palette.textPrimary }}>
                          Report #{rep.id} - {rep.target_type} #{rep.target_id}
                        </strong>
                        <span className="badge bg-secondary">{rep.status}</span>
                      </div>
                      <p className="small mb-1" style={{ color: palette.textPrimary }}>
                        Reason: {rep.reason}
                      </p>
                      {rep.details && (
                        <p className="small mb-2" style={{ color: palette.textMuted }}>
                          {rep.details}
                        </p>
                      )}
                      {rep.target && (
                        <div
                          className="p-2 mb-2 rounded small"
                          style={{
                            backgroundColor: palette.cardBg,
                            color: palette.textPrimary,
                            border: `1px solid ${palette.cardBorder}`,
                          }}
                        >
                          {rep.target.caption ||
                            rep.target.username ||
                            rep.target.email ||
                            'Target item'}
                        </div>
                      )}
                      {rep.status === 'open' && (
                        <div className="d-flex flex-column flex-md-row gap-2">
                          <input
                            type="text"
                            className="form-control form-control-sm bip-field"
                            style={scopedFieldStyle}
                            placeholder="Notification reason for user..."
                            value={moderationReasons[rep.id] || ''}
                            onChange={(e) =>
                              setModerationReasons((prev) => ({
                                ...prev,
                                [rep.id]: e.target.value,
                              }))
                            }
                          />
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            onClick={() =>
                              handleResolveReport(rep.id, 'delete_content', rep.reason)
                            }
                          >
                            Delete Content &amp; Notify
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{
                              color: palette.textPrimary,
                              border: `1px solid ${palette.inputBorder}`,
                            }}
                            onClick={() => handleResolveReport(rep.id, 'dismiss', rep.reason)}
                          >
                            Dismiss
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {showAccountManagement && (
              <div
                className="card rounded-4 p-4"
                style={{
                  backgroundColor: palette.cardBg,
                  borderColor: palette.cardBorder,
                  color: palette.textPrimary,
                }}
              >
                <h5 className="fw-bold mb-3" style={{ color: 'var(--accent-color)' }}>
                  User Account Management
                </h5>
                <form onSubmit={handleUserStatusUpdate} className="row g-2">
                  <div className="col-md-4">
                    <select
                      className="form-select bip-field"
                      style={scopedFieldStyle}
                      value={selectedUserId}
                      onChange={(e) => setSelectedUserId(e.target.value)}
                    >
                      <option value="">Select user account...</option>
                      {users.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.username} ({u.email}) - {u.account_status}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-md-3">
                    <select
                      className="form-select bip-field"
                      style={scopedFieldStyle}
                      value={userActionStatus}
                      onChange={(e) => setUserActionStatus(e.target.value)}
                    >
                      <option value="deactivated">Deactivate</option>
                      <option value="banned">Ban</option>
                      <option value="deleted">Delete</option>
                      <option value="active">Reactivate</option>
                    </select>
                  </div>
                  <div className="col-md-3">
                    <input
                      type="text"
                      className="form-control bip-field"
                      style={scopedFieldStyle}
                      placeholder="Reason (improper use...)"
                      value={userActionReason}
                      onChange={(e) => setUserActionReason(e.target.value)}
                    />
                  </div>
                  <div className="col-md-2">
                    <button
                      type="submit"
                      className="btn w-100 fw-bold"
                      style={{ backgroundColor: 'var(--accent-color)', color: '#111111' }}
                    >
                      Apply
                    </button>
                  </div>
                </form>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}