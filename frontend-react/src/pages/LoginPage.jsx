import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { getHomeRouteForRole } from '../config/navigation';
import { Modal } from '../components/Modal';

const STORAGE_KEY_EMAIL = 'smartschool_remembered_email';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function LoginPage() {
  const { user, loading: authLoading, login } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({ email: '', password: '' });
  const [alert, setAlert] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  // Forgot Password modal
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotStatus, setForgotStatus] = useState(null);
  const [forgotLoading, setForgotLoading] = useState(false);

  // Reset Password modal (?resetToken=...)
  const [resetToken, setResetToken] = useState('');
  const [resetForm, setResetForm] = useState({ newPassword: '', confirmPassword: '' });
  const [resetStatus, setResetStatus] = useState(null);
  const [resetLoading, setResetLoading] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_EMAIL);
      if (saved) {
        setEmail(saved);
        setRememberMe(true);
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const reason = params.get('reason');
    if (reason === 'logout') {
      setAlert({ type: 'success', message: 'You have been signed out safely.' });
    } else if (reason === 'auth') {
      setAlert({ type: 'info', message: 'Please sign in to access that page.' });
    }
    const token = params.get('resetToken');
    if (token) setResetToken(token);
  }, [location.search]);

  if (!authLoading && user) {
    return <Navigate to={getHomeRouteForRole(user.role)} replace />;
  }

  const todayLabel = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(new Date());

  const validate = () => {
    const next = { email: '', password: '' };
    const trimmed = email.trim();
    if (!trimmed) next.email = 'Please enter your email address.';
    else if (!EMAIL_REGEX.test(trimmed)) next.email = 'Please enter a valid email address.';
    if (!password) next.password = 'Please enter your password.';
    setFieldErrors(next);
    return !next.email && !next.password;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setAlert(null);
    if (!validate()) return;

    setSubmitting(true);
    const trimmedEmail = email.trim();
    const res = await login({ email: trimmedEmail, password });
    setSubmitting(false);

    if (!res.ok) {
      setAlert({
        type: 'danger',
        message: (res.data && res.data.message) || 'Invalid email or password.',
      });
      return;
    }

    try {
      if (rememberMe) localStorage.setItem(STORAGE_KEY_EMAIL, trimmedEmail);
      else localStorage.removeItem(STORAGE_KEY_EMAIL);
    } catch {
      // Ignore storage errors
    }

    const dest = getHomeRouteForRole(res.data.user.role);
    showToast('Welcome back', `Signed in as ${res.data.user.fullName || res.data.user.email}.`, 'success');
    navigate(dest, { replace: true });
  };

  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    const trimmed = forgotEmail.trim();
    if (!EMAIL_REGEX.test(trimmed)) {
      setForgotStatus({ type: 'danger', message: 'Please enter a valid email address.' });
      return;
    }
    setForgotLoading(true);
    setForgotStatus({ type: 'info', message: 'Sending request...' });
    const res = await apiRequest('/auth/forgot-password', {
      method: 'POST',
      body: { email: trimmed },
    });
    setForgotLoading(false);
    if (res.ok) {
      setForgotStatus({ type: 'success', message: res.data.message || 'If your account exists, a reset link was sent.' });
    } else {
      const missing = Array.isArray(res.data.missingConfig) && res.data.missingConfig.length
        ? ` Missing env vars: ${res.data.missingConfig.join(', ')}.`
        : '';
      setForgotStatus({
        type: 'warning',
        message: `${(res.data && res.data.message) || 'Unable to process request.'}${missing}`,
      });
    }
  };

  const handleResetSubmit = async (e) => {
    e.preventDefault();
    if (!resetForm.newPassword || resetForm.newPassword !== resetForm.confirmPassword) {
      setResetStatus({ type: 'danger', message: 'Passwords do not match.' });
      return;
    }
    setResetLoading(true);
    const res = await apiRequest('/auth/reset-password', {
      method: 'POST',
      body: {
        token: resetToken,
        newPassword: resetForm.newPassword,
        confirmPassword: resetForm.confirmPassword,
      },
    });
    setResetLoading(false);
    if (res.ok) {
      setResetToken('');
      setResetForm({ newPassword: '', confirmPassword: '' });
      navigate('/login', { replace: true });
      setAlert({ type: 'success', message: res.data.message || 'Password reset successful. Please sign in.' });
      showToast('Password Updated', 'Sign in with your new password.', 'success');
    } else {
      setResetStatus({ type: 'danger', message: (res.data && res.data.message) || 'Reset failed.' });
    }
  };

  return (
    <div className="auth-login-scope">
      <main className="login-page">
        {/* Left Branding Panel */}
        <section className="login-brand-panel" aria-label="SmartSchool Overview">
          <div>
            <Link to="/" className="brand" aria-label="Back to SmartSchool Home">
              <img src="/assets/images/logo.svg" alt="" className="brand-logo" width="40" height="40" />
              <span className="brand-text">
                <span className="brand-name">SmartSchool</span>
                <span className="brand-sub">Management Suite</span>
              </span>
            </Link>
          </div>
          <div className="login-hero-content">
            <h2 className="login-hero-title">Everything your school needs in one calm workspace.</h2>
            <p className="login-hero-copy">
              Streamline daily attendance, student admissions, examinations, fee tracking, and academic
              reporting from one secure administrative portal.
            </p>
            <ul className="login-highlights">
              <li>
                <span className="highlight-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  </svg>
                </span>
                <div>
                  <strong>Security-First Architecture</strong>
                  <span>HTTP-only cookie authentication with role-based Express routes.</span>
                </div>
              </li>
              <li>
                <span className="highlight-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 3v18h18" />
                    <path d="m19 9-5 5-4-4-3 3" />
                  </svg>
                </span>
                <div>
                  <strong>Real-Time Insights Ready</strong>
                  <span>Live dashboards connected directly to MongoDB Atlas data.</span>
                </div>
              </li>
              <li>
                <span className="highlight-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="2" y="3" width="20" height="14" rx="2" />
                    <line x1="8" y1="21" x2="16" y2="21" />
                    <line x1="12" y1="17" x2="12" y2="21" />
                  </svg>
                </span>
                <div>
                  <strong>Responsive on Every Device</strong>
                  <span>Optimized layout for desktops, tablets, and mobile phones.</span>
                </div>
              </li>
            </ul>
          </div>
          <div className="login-brand-footer">
            <span>{todayLabel}</span>
            <span>&copy; 2026 SmartSchool</span>
          </div>
        </section>

        {/* Right Form Panel */}
        <section className="login-form-panel" aria-label="Sign In Form">
          <div className="login-card">
            <div className="login-mobile-brand">
              <Link to="/" className="brand">
                <img src="/assets/images/logo.svg" alt="" className="brand-logo" width="38" height="38" />
                <span className="brand-text">
                  <span className="brand-name">SmartSchool</span>
                  <span className="brand-sub">Management Suite</span>
                </span>
              </Link>
            </div>

            <div className="login-card-header">
              <h1>Welcome back</h1>
              <p>Sign in to access your SmartSchool dashboard.</p>
            </div>

            <div className="login-alert-area" aria-live="polite">
              {alert ? (
                <div className={`alert alert-${alert.type}`} role="alert">
                  <div>{alert.message}</div>
                </div>
              ) : null}
            </div>

            <form onSubmit={handleSubmit} noValidate>
              <div className="form-group">
                <label htmlFor="loginEmail" className="form-label">Email address</label>
                <div className="input-wrapper">
                  <svg className="input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="2" y="4" width="20" height="16" rx="2" />
                    <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                  </svg>
                  <input
                    type="email"
                    id="loginEmail"
                    name="email"
                    className={`form-control ${fieldErrors.email ? 'is-invalid' : ''}`}
                    placeholder="admin@smartschool.edu"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    aria-invalid={Boolean(fieldErrors.email)}
                    required
                  />
                </div>
                {fieldErrors.email ? (
                  <span className="field-error is-visible" role="alert">{fieldErrors.email}</span>
                ) : null}
              </div>

              <div className="form-group">
                <label htmlFor="loginPassword" className="form-label">Password</label>
                <div className="input-wrapper">
                  <svg className="input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="3" y="11" width="18" height="11" rx="2" />
                    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                  </svg>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    id="loginPassword"
                    name="password"
                    className={`form-control has-toggle ${fieldErrors.password ? 'is-invalid' : ''}`}
                    placeholder="Enter your password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    aria-invalid={Boolean(fieldErrors.password)}
                    required
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((v) => !v)}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  </button>
                </div>
                {fieldErrors.password ? (
                  <span className="field-error is-visible" role="alert">{fieldErrors.password}</span>
                ) : null}
              </div>

              <div className="form-row-between">
                <label className="checkbox-label" htmlFor="rememberMe">
                  <input
                    type="checkbox"
                    id="rememberMe"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                  />
                  <span>Remember me</span>
                </label>

                <button
                  type="button"
                  className="forgot-link"
                  onClick={() => {
                    setForgotEmail(email.trim());
                    setForgotStatus(null);
                    setForgotOpen(true);
                  }}
                >
                  Forgot password?
                </button>
              </div>

              <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={submitting}>
                {submitting ? <span className="spinner" aria-hidden="true" /> : null}
                <span>{submitting ? 'Signing in...' : 'Sign In'}</span>
              </button>
            </form>

            <div className="alert alert-info mt-4 mb-0">
              <div>
                <strong>New Student, Parent, or Teacher?</strong>{' '}
                <Link to="/signup" style={{ fontWeight: 700, color: '#1d4ed8' }}>
                  Create Your SmartSchool Account
                </Link>{' '}
                using your school-issued registration code. Admin accounts are managed separately.
              </div>
            </div>
          </div>

          <div className="login-meta-bar">
            <Link to="/">&larr; Back to Home</Link>
          </div>
        </section>
      </main>

      {/* Forgot Password Modal */}
      <Modal
        isOpen={forgotOpen}
        title="Reset Your Password"
        onClose={() => setForgotOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setForgotOpen(false)}>Cancel</button>
            <button type="submit" form="forgotPasswordForm" className="btn btn-primary" disabled={forgotLoading}>
              {forgotLoading ? 'Sending...' : 'Send Reset Link'}
            </button>
          </>
        }
      >
        <p>Enter your registered email address. If your account exists and email delivery is configured, you will receive a single-use reset link.</p>
        {forgotStatus ? (
          <div className={`alert alert-${forgotStatus.type} mt-3`} role="alert">
            <div>{forgotStatus.message}</div>
          </div>
        ) : null}
        <form id="forgotPasswordForm" onSubmit={handleForgotSubmit} className="mt-3">
          <div className="form-group mb-0">
            <label htmlFor="forgotEmailInput" className="form-label">Email address</label>
            <input
              type="email"
              id="forgotEmailInput"
              className="form-control"
              placeholder="you@school.edu"
              value={forgotEmail}
              onChange={(e) => setForgotEmail(e.target.value)}
              required
            />
          </div>
        </form>
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        isOpen={Boolean(resetToken)}
        title="Choose a New Password"
        onClose={() => setResetToken('')}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setResetToken('')}>Cancel</button>
            <button type="submit" form="resetPasswordForm" className="btn btn-primary" disabled={resetLoading}>
              {resetLoading ? 'Resetting...' : 'Reset Password'}
            </button>
          </>
        }
      >
        <p>Use at least 8 characters with uppercase, lowercase, number, and special character.</p>
        {resetStatus ? (
          <div className={`alert alert-${resetStatus.type} mt-3`} role="alert">
            <div>{resetStatus.message}</div>
          </div>
        ) : null}
        <form id="resetPasswordForm" onSubmit={handleResetSubmit} className="mt-3">
          <div className="form-group">
            <label htmlFor="resetNewPassword" className="form-label">New Password</label>
            <input
              type="password"
              id="resetNewPassword"
              className="form-control"
              autoComplete="new-password"
              value={resetForm.newPassword}
              onChange={(e) => setResetForm((p) => ({ ...p, newPassword: e.target.value }))}
              required
            />
          </div>
          <div className="form-group mb-0">
            <label htmlFor="resetConfirmPassword" className="form-label">Confirm New Password</label>
            <input
              type="password"
              id="resetConfirmPassword"
              className="form-control"
              autoComplete="new-password"
              value={resetForm.confirmPassword}
              onChange={(e) => setResetForm((p) => ({ ...p, confirmPassword: e.target.value }))}
              required
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
