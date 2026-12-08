const TERMS_SECTIONS = [
  {
    id: 'acceptance-of-terms',
    icon: 'bi-check-circle-fill',
    title: '1. Acceptance of Terms',
    paragraphs: [
      <>
        By accessing and using Body in Progress (BIP), you agree to comply with and be bound by
        these Terms of Service. If you do not agree to these terms, you should refrain from using
        the platform and its features.
      </>,
    ],
  },
  {
    id: 'user-responsibilities',
    icon: 'bi-person-badge-fill',
    title: '2. User Responsibilities & Account Security',
    paragraphs: [
      <>
        You are responsible for maintaining the confidentiality of your account settings, saved
        parameters, and local data. You agree to use the application solely for personal tracking,
        fitness management, and authorized activities.
      </>,
    ],
  },
  {
    id: 'health-fitness-disclaimer',
    icon: 'bi-heart-pulse-fill',
    title: '3. Health & Fitness Disclaimer',
    paragraphs: [
      <>
        Body in Progress provides fitness tracking, sleep insights, body metric logs, and hydration
        monitoring tools for informational purposes only. The platform does not offer medical
        advice. Always consult a qualified healthcare professional before starting any physical workout
        or dietary regimen.
      </>,
    ],
  },
  {
    id: 'media-streams',
    icon: 'bi-music-note-list',
    title: '4. Media Streams & Audio Content',
    paragraphs: [
      <>
        The Training Playlist &amp; Audio Hub aggregates third-party streaming channels for training
        purposes. All audio broadcasts belong to their respective rights holders and public streaming
        networks.
      </>,
    ],
  },
  {
    id: 'modifications-availability',
    icon: 'bi-gear-wide-connected',
    title: '5. Modifications & Availability',
    paragraphs: [
      <>
        We reserve the right to modify, update, or discontinue features of Body in Progress at any
        time. Continued use of the platform following updates constitutes acceptance of the revised
        Terms of Service.
      </>,
    ],
  },
];

export default function TermsPage() {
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
            Please read these rules and guidelines carefully before using Body in Progress.
          </p>
        </div>

        <div className="card rounded-4 shadow-lg border-secondary theme-card p-4 mb-0">
          {TERMS_SECTIONS.map((section, index) => {
            const isLast = index === TERMS_SECTIONS.length - 1;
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