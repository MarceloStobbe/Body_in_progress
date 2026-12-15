import { useCallback, useEffect } from 'react';

const API_BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');

const PRIVACY_SECTIONS = [
  {
    id: 'account-profile-data',
    icon: 'bi-person-vcard-fill',
    title: '1. Account, Profile & Identity Information',
    paragraphs: [
      <>
        When you create and use an account on Body in Progress (BIP), your account and profile
        data—such as your name, email address, unique{' '}
        <code className="text-warning">@bip_username</code> handle, profile photo, birth date,
        height, and visual theme preferences—are stored in the platform&apos;s cloud database on{' '}
        <strong style={{ color: 'var(--accent-color)' }}>Neon</strong>.
      </>,
      <>
        Your password is stored using cryptographic hashing rather than plain text, and password
        recovery relies on time-limited, single-use reset tokens. Your{' '}
        <code className="text-warning">@bip_username</code> and profile avatar may be visible to
        other users when you interact or publish content within BIP.
      </>,
    ],
  },
  {
    id: 'neon-cloud-storage',
    icon: 'bi-database-fill-check',
    title: '2. Cloud Database Storage (Neon) & Session State',
    paragraphs: [
      <>
        Body in Progress (BIP) does not rely on browser <code className="text-warning">localStorage</code>{' '}
        as a storage system. All persistent platform storage—including user accounts, profile
        configurations, posts, stories, blocks, reports, notifications, and administrative audit
        logs—is managed through <strong style={{ color: 'var(--accent-color)' }}>Neon</strong>.
      </>,
      <>
        Your browser only handles temporary session/authentication state (such as access tokens and
        active view state in memory) so you can remain authenticated and navigate smoothly across
        pages while communicating with the backend and Neon database.
      </>,
    ],
  },
  {
    id: 'posts-stories-lifecycle',
    icon: 'bi-images',
    title: '3. Posts, Stories (24h Lifecycle) & Interactions',
    paragraphs: [
      <>
        Publications (posts) and stories created in BIP may include square-formatted (1:1) photos
        or videos, captions, selected music metadata, and interaction records such as likes,
        comments, follow states, and activity records stored in Neon.
      </>,
      <>
        Stories are designed to remain active for up to 24 hours before expiring from active
        viewing feeds. When a post or story is deleted by you or removed during moderation, it is
        marked as deleted and hidden from active feeds rather than shown publicly.
      </>,
    ],
  },
  {
    id: 'blocking-safety-moderation',
    icon: 'bi-shield-exclamation',
    title: '4. Bilateral Blocking, Reports & Moderation Records',
    paragraphs: [
      <>
        To protect user safety and boundaries, BIP supports bilateral user blocking: when a block
        is active between two accounts, content from the blocked or blocking account is filtered out
        in both directions across posts and stories.
      </>,
      <>
        When you submit a content report, send feedback or complaints, or receive administrative
        notifications, BIP records relevant context (such as target type, target identifier, reason,
        details, message history, and moderation status) in Neon so administrators can review
        reports, communicate resolutions, and maintain audit logs of administrative actions.
      </>,
    ],
  },
  {
    id: 'third-party-services',
    icon: 'bi-broadcast',
    title: '5. Third-Party Media, Music Search & External Streams',
    paragraphs: [
      <>
        When searching for songs or artists to attach to a post or story, BIP queries external
        music catalog search endpoints and may load audio preview streams or radio/media feeds
        hosted by third-party providers and content delivery networks (CDNs).
      </>,
      <>
        Requests made directly to external media or music endpoints are governed by those
        third parties&apos; own technical delivery and privacy practices.
      </>,
    ],
  },
  {
    id: 'security-user-control',
    icon: 'bi-shield-check',
    title: '6. Security Measures & Your Controls',
    paragraphs: [
      <>
        BIP applies authentication checks, role-based access controls for administrative
        endpoints, and input validation to help safeguard accounts, Neon database records, and
        platform integrity. No online service can guarantee absolute security, so you should use a
        strong password and keep your credentials private.
      </>,
      <>
        You can update your profile details and password, edit captions, delete your own posts or
        stories, manage notifications, block users when needed, and sign out at any time.
      </>,
    ],
  },
];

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

export default function PrivacyPage() {
  const localMode = isLocalTestMode();

  const recordPrivacyInteraction = useCallback(
    (eventType, details = {}) => {
      const entry = {
        id: Date.now() + Math.random(),
        type: eventType,
        details,
        created_at: new Date().toISOString(),
      };
      if (localMode) {
        try {
          const prev = JSON.parse(readPersistenceValue('privacy_interactions') || '[]');
          const next = Array.isArray(prev) ? [entry, ...prev].slice(0, 500) : [entry];
          writePersistenceValue('privacy_interactions', JSON.stringify(next));
        } catch {
        }
        return;
      }

      fetch(buildApiUrl('/api/privacy/interactions'), {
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
    const handleClick = (e) => {
      const targetEl = e.target.closest('button, a, [role="button"], h5');
      if (!targetEl) return;
      const label =
        targetEl.getAttribute('aria-label') ||
        targetEl.getAttribute('title') ||
        targetEl.id ||
        (targetEl.textContent || '').trim().slice(0, 60);
      recordPrivacyInteraction('click', {
        element_id: targetEl.id || '',
        label,
      });
    };

    document.addEventListener('click', handleClick);
    return () => {
      document.removeEventListener('click', handleClick);
    };
  }, [recordPrivacyInteraction]);

  return (
    <div className="row justify-content-center mb-0 pb-0">
      <div
        className="col-lg-8 col-md-10 px-3"
        style={{ width: '100%', maxWidth: '800px', margin: '0 auto' }}
      >
        <div className="text-center mb-0">
          <div
            className="d-inline-flex align-items-center justify-content-center rounded-circle p-3 mb-2 shadow-sm"
            style={{
              width: '70px',
              height: '70px',
              backgroundColor: 'rgba(212, 175, 55, 0.15)',
              border: '1.5px solid var(--accent-color)',
            }}
          >
            <i
              className="bi bi-shield-lock-fill fs-2"
              style={{ color: 'var(--accent-color)' }}
            ></i>
          </div>
          <h3 className="fw-bold theme-text-title mb-1 text-light-adapt">Privacy Policy</h3>
          <p className="small theme-text-sub text-light-adapt">
            Last updated: December 13, 2026 — How your account, Neon cloud storage, posts,
            stories, and safety controls work in Body in Progress.
          </p>
        </div>

        <div className="card rounded-4 shadow-lg border-secondary theme-card p-4 mb-0">
          {PRIVACY_SECTIONS.map((section, index) => {
            const isLast = index === PRIVACY_SECTIONS.length - 1;
            return (
              <div key={section.id} className={isLast ? 'mb-3' : 'mb-4'}>
                <h5
                  className="fw-bold mb-2 text-light-adapt"
                  style={{ color: 'var(--accent-color)' }}
                >
                  <i className={`bi ${section.icon} me-2`}></i>
                  {section.title}
                </h5>
                {section.paragraphs.map((content, pIndex) => (
                  <p
                    key={pIndex}
                    className={`small theme-text-sub text-light-adapt lh-base ${
                      isLast && pIndex === section.paragraphs.length - 1 ? 'mb-0' : 'mb-2'
                    }`}
                  >
                    {content}
                  </p>
                ))}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}