import { useCallback, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  buildApiUrl,
  getAuthHeaders,
  isLocalRuntime,
} from '../api/client';

const SITE_ACCENT_COLOR = '#82764f';

const FEATURE_ICONS = [
  { label: 'Workouts & Routines', icon: 'bi-arrow-repeat' },
  { label: 'Progress', icon: 'bi-bar-chart-line-fill' },
  { label: 'Sleep Control', icon: 'bi-moon-stars-fill' },
  { label: 'Water Control', icon: 'bi-droplet-fill' },
  { label: 'Body Measurements', icon: 'bi-rulers' },
];

const FEATURE_CARDS = [
  {
    category: 'Workout Center',
    title: 'Custom Splits & Load Logs',
    description:
      'Build custom routines, manage body splits, log weights/reps with absolute precision, and use built-in rest timers with alarms to enforce progressive overload.',
    image: '/img/im1.jpg',
    alt: 'Workout Center',
  },
  {
    category: 'Sleep & Recovery',
    title: 'Recovery & Sleep Metrics',
    description:
      'Track nightly sleep duration, sleep quality scores, and recovery trends to guarantee your central nervous system is fully recharged for heavy lifting.',
    image: '/img/im2.jpg',
    alt: 'Sleep & Recovery',
  },
  {
    category: 'Hydration Fuel',
    title: 'Water Intake & Goals',
    description:
      'Keep cellular hydration at peak levels with quick-add volume buttons, custom daily targets, and historical water consumption logs.',
    image: '/img/im3.jpg',
    alt: 'Water Tracker',
  },
  {
    category: 'Analytics & Insights',
    title: 'Progress & Correlations Hub',
    description:
      'Visualize strength growth charts, body metrics evolution, and discover correlations between your sleep, hydration, and training performance.',
    image: '/img/im4.jpg',
    alt: 'Progress Analytics',
  },
  {
    category: 'Audio & Focus',
    title: 'Training Playlist & Audio Hub',
    description:
      'Organize your heavy lifting soundtrack, embed high-energy motivational tracks, and manage your custom gym audio queue seamlessly.',
    image: '/img/im5.jpg',
    alt: 'Audio Hub',
  },
  {
    category: 'Community & Feed',
    title: 'BIP Social Network',
    description:
      'Connect with fellow athletes in the community forum. Share workouts, post transformation updates, and draw motivation from a dedicated fitness network.',
    image: '/img/im6.jpg',
    alt: 'BIP Social Network',
  },
];

function readPersistenceValue(key) {
  try {
    if (isLocalRuntime()) {
      return localStorage.getItem(key) ?? sessionStorage.getItem(key);
    }
    return sessionStorage.getItem(key) ?? localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writePersistenceValue(key, value) {
  try {
    if (isLocalRuntime()) {
      localStorage.setItem(key, String(value));
    } else {
      sessionStorage.setItem(key, String(value));
      localStorage.setItem(key, String(value));
    }
  } catch {}
}

export default function HomePage() {
  const localMode = isLocalRuntime();

  const recordHomeInteraction = useCallback(
    (eventType, details = {}) => {
      const entry = {
        id: Date.now() + Math.random(),
        type: eventType,
        details,
        created_at: new Date().toISOString(),
      };
      if (localMode) {
        try {
          const prev = JSON.parse(readPersistenceValue('home_interactions') || '[]');
          const next = Array.isArray(prev) ? [entry, ...prev].slice(0, 500) : [entry];
          writePersistenceValue('home_interactions', JSON.stringify(next));
        } catch {}
        return;
      }

      fetch(buildApiUrl('/api/home/interactions'), {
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
    const handleClick = (e) => {
      const targetEl = e.target.closest('a, button, [role="button"], .theme-card');
      if (!targetEl) return;
      const label =
        targetEl.getAttribute('aria-label') ||
        targetEl.getAttribute('title') ||
        targetEl.id ||
        (targetEl.querySelector('h4, h5, span')?.textContent || targetEl.textContent || '')
          .trim()
          .slice(0, 60);
      const href = targetEl.getAttribute('href') || '';
      recordHomeInteraction('click', {
        element_id: targetEl.id || '',
        label,
        href,
      });
    };

    document.addEventListener('click', handleClick);
    return () => {
      document.removeEventListener('click', handleClick);
    };
  }, [recordHomeInteraction]);

  return (
    <div style={{ '--accent-color': SITE_ACCENT_COLOR }}>
      <div className="mb-3 text-center">
        <img
          src="/img/bodyinprogress.png"
          alt="Body in Progress - Your Workout App"
          className="img-fluid w-100 rounded-4 shadow-lg"
          style={{ maxHeight: '1020px', objectFit: 'contain' }}
        />
      </div>

      <div className="py-2 text-center">
        <div className="d-flex flex-nowrap align-items-start justify-content-between w-100 gap-1 gap-sm-3 mb-4">
          {FEATURE_ICONS.map((item) => (
            <div
              key={item.label}
              className="d-flex flex-column align-items-center justify-content-start"
              style={{ flex: '1 1 0', minWidth: 0 }}
            >
              <i
                className={`bi ${item.icon} mb-2`}
                style={{
                  color: SITE_ACCENT_COLOR,
                  fontSize: 'clamp(1.2rem, 3.5vw, 2.45rem)',
                  lineHeight: 1,
                }}
              ></i>
              <span
                className="text-light fw-semibold text-center w-100"
                style={{
                  color: '#ffffff',
                  fontSize: 'clamp(0.55rem, 1.45vw, 0.9rem)',
                  lineHeight: 1.2,
                  overflowWrap: 'anywhere',
                }}
              >
                {item.label}
              </span>
            </div>
          ))}
        </div>

        <div className="mt-2 mb-4 pt-2 pb-2">
          <Link
            to="/login"
            className="btn btn-lg px-5 py-3 fw-bold rounded-pill shadow-lg text-uppercase btn-get-started"
            style={{
              backgroundColor: SITE_ACCENT_COLOR,
              color: '#111',
              border: 'none',
              letterSpacing: '0.5px',
            }}
          >
            Get Started Free
          </Link>
        </div>

        <div className="pt-4 mt-2 border-top border-secondary">
          <h2
            className="fw-bold fst-italic text-light-adapt mb-3"
            style={{ fontSize: 'clamp(1.3rem, 3.5vw, 1.9rem)' }}
          >
            Customize Your Experience
          </h2>

          <div className="mb-3 d-flex justify-content-center">
            <img
              src="/img/customize.png"
              alt="Theme Options Preview"
              className="img-fluid rounded-4"
              style={{ maxWidth: '760px', width: '100%', objectFit: 'contain' }}
            />
          </div>
        </div>
      </div>

      <div className="row g-4 mt-3 pt-3 border-top border-secondary">
        <div className="col-12 text-center mb-3">
          <h2 className="fw-bold text-light-adapt">
            Master Every <span style={{ color: SITE_ACCENT_COLOR }}>Detail of Your Transformation</span>
          </h2>
          <p className="text-light-adapt" style={{ opacity: 0.75 }}>
            Integrated tools designed to cover training, recovery, nutrition, and social growth.
          </p>
        </div>

        {FEATURE_CARDS.map((card) => (
          <div key={card.title} className="col-lg-4 col-md-6">
            <div
              className="p-4 rounded-4 shadow-lg position-relative theme-card"
              style={{
                border: '1px solid rgba(255, 255, 255, 0.08)',
                borderTop: `4px solid ${SITE_ACCENT_COLOR}`,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                height: '100%',
              }}
            >
              <div>
                <div
                  className="mb-3 text-uppercase fw-bold small"
                  style={{ color: SITE_ACCENT_COLOR, letterSpacing: '1px' }}
                >
                  {card.category}
                </div>
                <h4 className="fw-bold text-light-adapt mb-3">{card.title}</h4>
                <p
                  className="text-light-adapt small mb-4"
                  style={{ opacity: 0.8, lineHeight: 1.6 }}
                >
                  {card.description}
                </p>
              </div>
              <div className="mt-3 text-center">
                <img src={card.image} alt={card.alt} className="img-fluid rounded-3" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}