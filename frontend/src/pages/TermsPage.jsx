import { useCallback, useEffect } from 'react';

const API_BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');

const TERMS_SECTIONS = [
  {
    id: 'acceptance-of-terms',
    icon: 'bi-check-circle-fill',
    title: '1. Acceptance of Terms & Eligibility',
    paragraphs: [
      <>
        By accessing, registering for, or using Body in Progress (BIP), you agree to comply with
        these Terms of Service and all applicable laws. If you do not agree with any part of these
        terms, you must not use the platform.
      </>,
      <>
        You agree to provide accurate registration and profile information and to use BIP only for
        lawful, personal fitness, wellness, and community purposes.
      </>,
    ],
  },
  {
    id: 'account-security-handles',
    icon: 'bi-person-badge-fill',
    title: '2. Account Security & Unique Handles',
    paragraphs: [
      <>
        You are responsible for safeguarding your login credentials, active session tokens, and
        account settings. Any activity occurring under your authenticated account is your
        responsibility, so notify support or administrators promptly if you suspect unauthorized
        access.
      </>,
      <>
        Unique <code className="text-warning">@bip_username</code> handles must follow formatting
        rules and must not impersonate others, infringe rights, or use abusive or misleading
        names.
      </>,
    ],
  },
  {
    id: 'user-content-stories-media',
    icon: 'bi-card-image',
    title: '3. User Content, Square Media & 24-Hour Stories',
    paragraphs: [
      <>
        You retain ownership of the photos, videos, captions, and comments you submit to BIP, and
        you grant BIP the right to host, format (including 1:1 square framing and cropping), and
        display that content within the platform so its social features can function.
      </>,
      <>
        Stories are temporary and expire automatically after 24 hours. You must only upload media
        and captions that you have the right to share, and you must not post illegal, defamatory,
        non-consensual, sexually explicit, hateful, harassing, or infringing content.
      </>,
    ],
  },
  {
    id: 'blocking-reporting-moderation',
    icon: 'bi-shield-fill-check',
    title: '4. Blocking, Reporting & Account Enforcement',
    paragraphs: [
      <>
        Users may report posts or stories that violate community standards and may use blocking
        controls (including bilateral blocking) to prevent unwanted visibility and interaction
        between blocked and blocking users. Submitting false, malicious, or repetitive abuse
        reports is prohibited.
      </>,
      <>
        Administrators may review reported items, remove violating posts or stories, send
        moderation notifications, log administrative actions, and temporarily deactivate, ban, or
        delete accounts involved in improper use or policy violations.
      </>,
    ],
  },
  {
    id: 'health-fitness-disclaimer',
    icon: 'bi-heart-pulse-fill',
    title: '5. Health, Nutrition & Fitness Disclaimer',
    paragraphs: [
      <>
        Body in Progress provides workout tracking, body metric logs, sleep insights, hydration
        logging, and general wellness tools for informational and organizational purposes only. BIP
        does not provide medical, clinical, diagnostic, or nutritional advice.
      </>,
      <>
        Always consult a qualified physician or healthcare professional before beginning or
        changing any exercise program, hydration routine, or diet, and stop immediately if you
        experience pain, dizziness, or adverse symptoms.
      </>,
    ],
  },
  {
    id: 'third-party-media-streams',
    icon: 'bi-music-note-list',
    title: '6. Third-Party Media, Music & Audio Streams',
    paragraphs: [
      <>
        Features such as song search/previews and training audio or radio streams rely on
        third-party catalogs, broadcasters, and streaming networks. All underlying tracks,
        broadcasts, and trademarks belong to their respective rights holders.
      </>,
      <>
        BIP does not warrant continuous availability or uninterrupted playback of third-party audio
        streams or external media sources.
      </>,
    ],
  },
  {
    id: 'modifications-availability-liability',
    icon: 'bi-gear-wide-connected',
    title: '7. Service Changes, Availability & Limitation of Liability',
    paragraphs: [
      <>
        We may modify, update, suspend, or discontinue any part of Body in Progress—including
        feed mechanics, story expiration rules, storage behavior, or moderation workflows—at any
        time without prior notice.
      </>,
      <>
        To the maximum extent permitted by law, BIP is provided on an &ldquo;as is&rdquo; and
        &ldquo;as available&rdquo; basis without warranties of any kind, and we are not liable for
        indirect, incidental, or consequential damages or data loss arising from your use of the
        platform.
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

function getAuthHeaders(includeJson = true) {
  const token =
    readPersistenceValue('bip_access_token') || readPersistenceValue('access_token');
  const headers = { 'X-Requested-With': 'XMLHttpRequest' };
  if (includeJson) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export default function TermsPage() {
  const localMode = isLocalTestMode();

  const recordTermsInteraction = useCallback(
    (eventType, details = {}) => {
      const entry = {
        id: Date.now() + Math.random(),
        type: eventType,
        details,
        created_at: new Date().toISOString(),
      };
      if (localMode) {
        try {
          const prev = JSON.parse(readPersistenceValue('terms_interactions') || '[]');
          const next = Array.isArray(prev) ? [entry, ...prev].slice(0, 500) : [entry];
          writePersistenceValue('terms_interactions', JSON.stringify(next));
        } catch {
        }
        return;
      }

      fetch(buildApiUrl('/api/terms/interactions'), {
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
    recordTermsInteraction('view_terms_page', { sections_count: TERMS_SECTIONS.length });

    const handleClick = (e) => {
      const targetEl = e.target.closest('button, a, [role="button"], h5');
      if (!targetEl) return;
      const sectionEl = targetEl.closest('[id]');
      const label =
        targetEl.getAttribute('aria-label') ||
        targetEl.getAttribute('title') ||
        targetEl.id ||
        (targetEl.textContent || '').trim().slice(0, 80);
      recordTermsInteraction('click', {
        element_id: targetEl.id || '',
        section_id: sectionEl ? sectionEl.id : '',
        label,
      });
    };

    document.addEventListener('click', handleClick);
    return () => {
      document.removeEventListener('click', handleClick);
    };
  }, [recordTermsInteraction]);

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
              className="bi bi-file-earmark-text-fill fs-2"
              style={{ color: 'var(--accent-color)' }}
            ></i>
          </div>
          <h3 className="fw-bold theme-text-title mb-1 text-light-adapt">Terms of Service</h3>
          <p className="small theme-text-sub text-light-adapt">
            Last updated: December 13, 2026 — Please read these rules and guidelines carefully
            before using Body in Progress.
          </p>
        </div>

        <div className="card rounded-4 shadow-lg border-secondary theme-card p-4 mb-0">
          {TERMS_SECTIONS.map((section, index) => {
            const isLast = index === TERMS_SECTIONS.length - 1;
            return (
              <div key={section.id} id={section.id} className={isLast ? 'mb-3' : 'mb-4'}>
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