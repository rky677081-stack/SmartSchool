import { Link } from 'react-router-dom';

const FEATURES = [
  {
    title: 'Students & Teachers',
    description: 'Centralized profiles, admissions records, guardian contacts, and faculty assignments.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    ),
  },
  {
    title: 'Attendance Tracking',
    description: 'Visual daily attendance overviews with present, absent, and late trends by class.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M9 11l3 3L22 4" />
        <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
      </svg>
    ),
  },
  {
    title: 'Examinations & Reports',
    description: 'Exam scheduling, grading workflows, academic performance charts, and printable summaries.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <path d="M14 2v6h6" />
        <path d="M16 13H8" />
        <path d="M16 17H8" />
      </svg>
    ),
  },
  {
    title: 'Fee Management',
    description: 'Clear breakdown of collected, pending, and overdue school fees in real-time charts.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="2" y="5" width="20" height="14" rx="2" />
        <line x1="2" y1="10" x2="22" y2="10" />
      </svg>
    ),
  },
  {
    title: 'Timetable & Assignments',
    description: 'Structured class schedules and homework tracking for students and faculty.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <line x1="16" y1="2" x2="16" y2="6" />
        <line x1="8" y1="2" x2="8" y2="6" />
        <line x1="3" y1="10" x2="21" y2="10" />
      </svg>
    ),
  },
  {
    title: 'Secure Authentication',
    description: 'HTTP-only JWT cookie authentication and role-based access powered by Express.js and MongoDB Atlas.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      </svg>
    ),
  },
];

export function LandingPage() {
  const todayLabel = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(new Date());

  return (
    <div>
      {/* Navigation */}
      <header className="landing-nav">
        <div className="landing-container landing-nav-inner">
          <Link to="/" className="brand" aria-label="SmartSchool Home">
            <img src="/assets/images/logo.svg" alt="" className="brand-logo" width="38" height="38" />
            <span className="brand-text">
              <span className="brand-name">SmartSchool</span>
              <span className="brand-sub">Management Suite</span>
            </span>
          </Link>

          <nav className="landing-nav-links" aria-label="Primary Navigation">
            <a href="#features">Features</a>
            <Link to="/dashboard">Dashboard</Link>
          </nav>

          <div className="landing-nav-actions">
            <Link to="/signup" className="btn btn-secondary btn-sm">Sign Up</Link>
            <Link to="/login" className="btn btn-primary btn-sm">Sign In</Link>
          </div>
        </div>
      </header>

      <main>
        {/* Hero Section */}
        <section className="landing-hero">
          <div className="landing-container hero-grid">
            <div>
              <div className="hero-eyebrow">
                <span className="badge badge-primary">SmartSchool Platform</span>
              </div>

              <h1 className="hero-title">
                Manage Your School with <span>Clarity &amp; Speed</span>
              </h1>

              <p className="hero-subtitle">
                A clean, modern, responsive SaaS interface for managing students, teachers, attendance,
                examinations, and fees—connected to your Node.js, Express, and MongoDB Atlas backend.
              </p>

              <div className="hero-actions">
                <Link to="/dashboard" className="btn btn-primary btn-lg">
                  Open Admin Dashboard
                </Link>
                <Link to="/login" className="btn btn-secondary btn-lg">Go to Login Page</Link>
              </div>

              <div className="hero-meta">
                <span>{todayLabel}</span>
              </div>
            </div>

            {/* Decorative Sample Preview Card */}
            <aside className="hero-preview-card" aria-label="Sample dashboard preview">
              <div className="preview-window-bar">
                <div className="window-dots" aria-hidden="true">
                  <span /><span /><span />
                </div>
                <span className="badge badge-warning">Sample Preview Data</span>
              </div>

              <div className="preview-stats-grid">
                <div className="preview-stat">
                  <div className="preview-stat-label">Total Students</div>
                  <div className="preview-stat-value">1,248</div>
                  <div className="preview-stat-trend">+6.4% this term</div>
                </div>
                <div className="preview-stat">
                  <div className="preview-stat-label">Attendance Today</div>
                  <div className="preview-stat-value">94.6%</div>
                  <div className="preview-stat-trend">1,181 present</div>
                </div>
                <div className="preview-stat">
                  <div className="preview-stat-label">Total Teachers</div>
                  <div className="preview-stat-value">76</div>
                  <div className="preview-stat-trend">Across 12 grades</div>
                </div>
                <div className="preview-stat">
                  <div className="preview-stat-label">Fees Collected</div>
                  <div className="preview-stat-value">&#8377;1,84,500</div>
                  <div className="preview-stat-trend">82.3% collected</div>
                </div>
              </div>

              <div className="preview-bars">
                <div className="preview-bars-header">
                  <span>Enrollment Trend (Sample)</span>
                  <span>2026</span>
                </div>
                <div className="mini-bar-chart" aria-hidden="true">
                  <span style={{ height: '46%' }} />
                  <span style={{ height: '58%' }} />
                  <span style={{ height: '64%' }} />
                  <span style={{ height: '75%' }} />
                  <span style={{ height: '86%' }} />
                  <span style={{ height: '100%' }} />
                </div>
              </div>
            </aside>
          </div>
        </section>

        {/* Modules Grid */}
        <section className="landing-section landing-section-white" id="features">
          <div className="landing-container">
            <div className="section-header">
              <h2>Built for Every School Workflow</h2>
              <p>
                Structured for all core academic and administrative modules across five role-based portals.
              </p>
            </div>

            <div className="features-grid">
              {FEATURES.map((f) => (
                <article key={f.title} className="feature-card">
                  <div className="feature-icon" aria-hidden="true">{f.icon}</div>
                  <h3>{f.title}</h3>
                  <p>{f.description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="landing-footer">
        <div className="landing-container landing-footer-inner">
          <div className="brand">
            <img src="/assets/images/logo.svg" alt="" className="brand-logo" width="32" height="32" />
            <span className="brand-text">
              <span className="brand-name">SmartSchool</span>
              <span className="brand-sub">Management Suite</span>
            </span>
          </div>

          <div className="footer-links">
            <Link to="/login">Login</Link>
            <Link to="/signup">Sign Up</Link>
            <Link to="/dashboard">Dashboard</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
