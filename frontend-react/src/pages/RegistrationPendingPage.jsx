import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { apiRequest } from '../api/client';

export function RegistrationPendingPage() {
  const [searchParams] = useSearchParams();
  const [email, setEmail] = useState(searchParams.get('email') || '');
  const [statusResult, setStatusResult] = useState(null);
  const [loading, setLoading] = useState(false);

  const checkStatus = useCallback(async (targetEmail) => {
    const trimmed = String(targetEmail || '').trim().toLowerCase();
    if (!trimmed) return;
    setLoading(true);
    setStatusResult({ type: 'info', title: 'Checking', message: 'Checking registration status...' });
    const res = await apiRequest(`/auth/registration-status?email=${encodeURIComponent(trimmed)}`);
    setLoading(false);

    if (!res.ok) {
      setStatusResult({
        type: 'danger',
        title: 'Error',
        message: (res.data && res.data.message) || 'Unable to check status.',
      });
      return;
    }

    const d = res.data.data || {};
    const type = d.status === 'APPROVED' || d.status === 'ACTIVE'
      ? 'success'
      : d.status === 'REJECTED' || d.status === 'SUSPENDED'
        ? 'danger'
        : 'warning';

    setStatusResult({
      type,
      title: `Status: ${d.status || 'UNKNOWN'}${d.registrationType ? ` (${d.registrationType})` : ''}`,
      message: d.message || 'Please check back after administrator review.',
    });
  }, []);

  useEffect(() => {
    const initialEmail = searchParams.get('email');
    if (initialEmail) checkStatus(initialEmail);
  }, [searchParams, checkStatus]);

  return (
    <div className="auth-signup-scope">
      <main className="signup-shell">
        <div className="signup-container" style={{ maxWidth: '540px', margin: '0 auto', textAlign: 'center' }}>
          <div className="signup-header">
            <Link to="/" className="brand">
              <img src="/assets/images/logo.svg" alt="" width="38" height="38" />
              <span className="brand-text">
                <span className="brand-name">SmartSchool</span>
              </span>
            </Link>
            <h1>Registration Status</h1>
            <p>Your account request is awaiting review by your school administrator.</p>
          </div>

          {statusResult ? (
            <div className={`alert alert-${statusResult.type} mb-3`} style={{ textAlign: 'left' }} role="alert">
              <div>
                <strong>{statusResult.title}</strong>
                <br />
                {statusResult.message}
              </div>
            </div>
          ) : null}

          <form
            style={{ textAlign: 'left' }}
            onSubmit={(e) => {
              e.preventDefault();
              checkStatus(email);
            }}
          >
            <div className="form-group">
              <label className="form-label" htmlFor="statusEmail">Check status by registered email</label>
              <input
                type="email"
                id="statusEmail"
                className="form-control"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <button type="submit" className="btn btn-primary btn-block mt-2" disabled={loading}>
              {loading ? 'Checking...' : 'Check Registration Status'}
            </button>
          </form>

          <div className="signup-footer-link">
            <Link to="/login">Back to Login</Link> &nbsp;&bull;&nbsp;{' '}
            <Link to="/signup">Submit New Registration</Link>
          </div>
        </div>
      </main>
    </div>
  );
}
