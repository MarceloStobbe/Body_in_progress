import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';

function getAuthHeaders() {
  const token =
    localStorage.getItem('bip_access_token') || localStorage.getItem('access_token');
  const headers = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export default function NotificationsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [notifications, setNotifications] = useState([]);
  const [reports, setReports] = useState([]);
  const [users, setUsers] = useState([]);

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
      const notifRes = await fetch('/api/notifications', { credentials: 'include', headers });
      if (notifRes.ok) {
        const data = await notifRes.json();
        setNotifications(Array.isArray(data) ? data : []);
      } else {
        setNotifications([]);
      }

      if (isAdmin) {
        const [repRes, usrRes] = await Promise.all([
          fetch('/api/admin/reports', { credentials: 'include', headers }),
          fetch('/api/admin/users', { credentials: 'include', headers }),
        ]);
        if (repRes.ok) {
          const repData = await repRes.json();
          setReports(Array.isArray(repData) ? repData : []);
        } else {
          setReports([]);
        }
        if (usrRes.ok) {
          const usrData = await usrRes.json();
          setUsers(Array.isArray(usrData) ? usrData : []);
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
    loadData();
  }, [loadData, user?.id, isAdmin]);

  const handleSendNotification = async (e) => {
    e.preventDefault();
    setFeedbackBanner('');
    setErrorBanner('');
    if (!message.trim()) return;

    try {
      const res = await fetch('/api/notifications', {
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

    const endpoint = isAdmin ? '/api/admin/notifications/reply' : '/api/notifications';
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
      const res = await fetch(`/api/notifications/${notifId}/read`, {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (res.ok) {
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
      const res = await fetch(`/api/admin/reports/${reportId}/resolve`, {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          decision,
          reason,
        }),
      });

      if (res.ok) {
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
      const res = await fetch(`/api/admin/users/${selectedUserId}/status`, {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          status: userActionStatus,
          reason: userActionReason.trim() || 'Improper use',
        }),
      });

      if (res.ok) {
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

  return (
    <div className="row justify-content-center">
      <div className="col-lg-10">
        <div className="d-flex align-items-center justify-content-between mb-4">
          <h2 className="fw-bold mb-0" style={{ color: 'var(--accent-color)' }}>
            {isAdmin ? 'Admin Board & Notifications' : 'Notifications & Messages'}
          </h2>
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

        <div className="card rounded-4 p-4 mb-4 border bg-dark text-light">
          <h5 className="fw-bold mb-3" style={{ color: 'var(--accent-color)' }}>
            Send Comment, Complaint or Suggestion
          </h5>
          <form onSubmit={handleSendNotification}>
            <div className="row g-2 mb-2">
              <div className="col-md-4">
                <select
                  className="form-select bg-black text-light border-secondary"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  <option value="feedback">Suggestion / Comment</option>
                  <option value="complaint">Complaint</option>
                </select>
              </div>
              <div className="col-md-8">
                <input
                  type="text"
                  className="form-control bg-black text-light border-secondary"
                  placeholder="Subject"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                />
              </div>
            </div>
            <div className="mb-3">
              <textarea
                className="form-control bg-black text-light border-secondary"
                rows="3"
                placeholder="Write your message..."
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              ></textarea>
            </div>
            <button
              type="submit"
              className="btn fw-bold rounded-pill px-4"
              style={{ backgroundColor: 'var(--accent-color)', color: '#111' }}
            >
              Send Message
            </button>
          </form>
        </div>

        <div className="card rounded-4 p-4 mb-4 border bg-dark text-light">
          <h5 className="fw-bold mb-3" style={{ color: 'var(--accent-color)' }}>
            Inbox & Notifications
          </h5>
          {notifications.length === 0 ? (
            <p className="small text-secondary mb-0">No notifications yet.</p>
          ) : (
            <div className="d-flex flex-column gap-3">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className="p-3 rounded-3 border border-secondary"
                  style={{ backgroundColor: '#141417' }}
                >
                  <div className="d-flex justify-content-between align-items-center mb-1">
                    <strong>{n.subject || n.category}</strong>
                    <div className="d-flex align-items-center gap-2">
                      <span className="small text-secondary">{n.created_at}</span>
                      {!n.is_read && n.recipient_id === user?.id && (
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-light py-0 px-2"
                          onClick={() => handleMarkRead(n.id)}
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="small mb-2">{n.message}</p>
                  <div className="input-group input-group-sm">
                    <input
                      type="text"
                      className="form-control bg-black text-light border-secondary"
                      placeholder="Write a reply..."
                      value={replyDrafts[n.id] || ''}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({ ...prev, [n.id]: e.target.value }))
                      }
                    />
                    <button
                      type="button"
                      className="btn btn-outline-warning"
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

        {isAdmin && (
          <>
            <div className="card rounded-4 p-4 mb-4 border bg-dark text-light">
              <h5 className="fw-bold mb-3" style={{ color: 'var(--accent-color)' }}>
                Reported Content Moderation
              </h5>
              {reports.length === 0 ? (
                <p className="small text-secondary mb-0">No reports submitted.</p>
              ) : (
                <div className="d-flex flex-column gap-3">
                  {reports.map((rep) => (
                    <div
                      key={rep.id}
                      className="p-3 rounded-3 border border-secondary"
                      style={{ backgroundColor: '#141417' }}
                    >
                      <div className="d-flex justify-content-between align-items-center mb-1">
                        <strong>
                          Report #{rep.id} - {rep.target_type} #{rep.target_id}
                        </strong>
                        <span className="badge bg-secondary">{rep.status}</span>
                      </div>
                      <p className="small mb-1">Reason: {rep.reason}</p>
                      {rep.details && <p className="small text-secondary mb-2">{rep.details}</p>}
                      {rep.target && (
                        <div className="p-2 mb-2 rounded bg-black small">
                          {rep.target.caption || rep.target.username || rep.target.email || 'Target item'}
                        </div>
                      )}
                      {rep.status === 'open' && (
                        <div className="d-flex flex-column flex-md-row gap-2">
                          <input
                            type="text"
                            className="form-control form-control-sm bg-black text-light border-secondary"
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
                            Delete Content & Notify
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-secondary"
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

            <div className="card rounded-4 p-4 border bg-dark text-light">
              <h5 className="fw-bold mb-3" style={{ color: 'var(--accent-color)' }}>
                User Account Management
              </h5>
              <form onSubmit={handleUserStatusUpdate} className="row g-2">
                <div className="col-md-4">
                  <select
                    className="form-select bg-black text-light border-secondary"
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
                    className="form-select bg-black text-light border-secondary"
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
                    className="form-control bg-black text-light border-secondary"
                    placeholder="Reason (improper use...)"
                    value={userActionReason}
                    onChange={(e) => setUserActionReason(e.target.value)}
                  />
                </div>
                <div className="col-md-2">
                  <button
                    type="submit"
                    className="btn w-100 fw-bold"
                    style={{ backgroundColor: 'var(--accent-color)', color: '#111' }}
                  >
                    Apply
                  </button>
                </div>
              </form>
            </div>
          </>
        )}
      </div>
    </div>
  );
}