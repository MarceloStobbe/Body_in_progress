const PRIVACY_SECTIONS = [
  {
    id: 'local-storage',
    icon: 'bi-server',
    title: '1. Local Data Storage & Session State',
    paragraphs: [
      <>
        Body in Progress (BIP) operates securely on your browser. All your custom workout logs,
        profile parameters, configuration states, and media preferences are maintained locally using{' '}
        <code className="text-warning">localStorage</code>. Your active session state is seamlessly
        preserved across all page transitions.
      </>,
    ],
  },
  {
    id: 'preferences-themes',
    icon: 'bi-sliders',
    title: '2. User Preferences & Themes',
    paragraphs: [
      <>
        Your visual preferences (such as Light/Dark theme settings, accent colors, and module opt-in
        toggles like the Training Playlist &amp; Audio Hub configuration) are saved locally to ensure a
        consistent UI/UX experience without tracking your identity.
      </>,
    ],
  },
  {
    id: 'third-party-media',
    icon: 'bi-broadcast',
    title: '3. Third-Party Media & Audio Streams',
    paragraphs: [
      <>
        When utilizing the Training Playlist &amp; Audio Hub feature, direct audio streams (radio
        feeds) are loaded via HTML5 audio elements directly from their respective public
        broadcasters, utilizing standard network requests handled by third-party content delivery
        networks (CDNs).
      </>,
    ],
  },
  {
    id: 'data-security',
    icon: 'bi-shield-check',
    title: '4. Data Security & Control',
    paragraphs: [
      <>
        You retain total ownership and control over your data. You can clear or reset your stored
        application configurations or sign out at any time directly through the application interface
        or your browser settings.
      </>,
    ],
  },
];

export default function PrivacyPage() {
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
            How your training data, preferences, and local information are secured.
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
                      isLast && pIndex === section.paragraphs.length - 1 ? 'mb-0' : ''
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