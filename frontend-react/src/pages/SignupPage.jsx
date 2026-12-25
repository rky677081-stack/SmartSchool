import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { apiRequest } from '../api/client';

function passwordScore(pw) {
  let score = 0;
  if (!pw) return { pct: 0, color: '#e2e8f0', label: '' };
  if (pw.length >= 8) score += 25;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score += 25;
  if (/[0-9]/.test(pw)) score += 25;
  if (/[^A-Za-z0-9]/.test(pw)) score += 25;
  if (score <= 25) return { pct: 25, color: '#ef4444', label: 'Weak — add upper/lowercase, numbers & symbols' };
  if (score <= 50) return { pct: 50, color: '#f59e0b', label: 'Fair — keep strengthening' };
  if (score <= 75) return { pct: 75, color: '#3b82f6', label: 'Good — almost strong' };
  return { pct: 100, color: '#10b981', label: 'Strong password' };
}

const ROLE_META = {
  STUDENT: {
    heading: 'Student Registration',
    sub: 'Link your student account using your admission number and school-issued code.',
    endpoint: '/auth/register/student',
    submitLabel: 'Submit Student Registration',
    codePlaceholder: 'SM-ST-XXXX-XXXX-XXXX',
  },
  PARENT: {
    heading: 'Parent Registration',
    sub: "Register using your child's admission number and parent registration code.",
    endpoint: '/auth/register/parent',
    submitLabel: 'Submit Parent Registration',
    codePlaceholder: 'SM-PR-XXXX-XXXX-XXXX',
  },
  TEACHER: {
    heading: 'Teacher Registration',
    sub: 'Verify your employee ID with a school-issued registration code.',
    endpoint: '/auth/register/teacher',
    submitLabel: 'Submit Teacher Registration',
    codePlaceholder: 'SM-TC-XXXX-XXXX-XXXX',
  },
};

function PasswordField({ id, label, value, onChange, showStrength = false }) {
  const [visible, setVisible] = useState(false);
  const strength = showStrength ? passwordScore(value) : null;

  return (
    <div className="form-group">
      <label className="form-label" htmlFor={id}>{label}</label>
      <div className="pw-wrap">
        <input
          type={visible ? 'text' : 'password'}
          id={id}
          className="form-control"
          value={value}
          onChange={onChange}
          required
        />
        <button
          type="button"
          className="pw-toggle"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Hide password' : 'Show password'}
        >
          {visible ? 'Hide' : 'Show'}
        </button>
      </div>
      {strength ? (
        <>
          <div className="strength-meter">
            <div className="strength-bar" style={{ width: `${strength.pct}%`, backgroundColor: strength.color }} />
          </div>
          {strength.label ? <div className="strength-label">{strength.label}</div> : null}
        </>
      ) : null}
    </div>
  );
}

export function SignupPage({ fixedRole = null }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialParam = (searchParams.get('role') || 'STUDENT').toUpperCase();
  const defaultRole = fixedRole || (['STUDENT', 'PARENT', 'TEACHER'].includes(initialParam) ? initialParam : 'STUDENT');

  const [role, setRole] = useState(defaultRole);
  const [alert, setAlert] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    mobileNumber: '',
    admissionNumber: '',
    relationship: 'Father',
    employeeId: '',
    qualification: '',
    department: '',
    registrationCode: '',
    password: '',
    confirmPassword: '',
    termsAccepted: false,
  });

  const activeRole = fixedRole || role;
  const meta = ROLE_META[activeRole];

  const update = (field) => (e) => {
    const val = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm((prev) => ({ ...prev, [field]: val }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setAlert(null);

    if (form.password !== form.confirmPassword) {
      setAlert({ type: 'danger', message: 'Password and confirm password do not match.' });
      return;
    }
    if (!form.termsAccepted) {
      setAlert({ type: 'danger', message: 'Please accept the Terms and Conditions to continue.' });
      return;
    }

    const basePayload = {
      fullName: form.fullName.trim(),
      email: form.email.trim().toLowerCase(),
      mobileNumber: form.mobileNumber.trim(),
      registrationCode: form.registrationCode.trim(),
      password: form.password,
      confirmPassword: form.confirmPassword,
      termsAccepted: form.termsAccepted,
    };

    const payload = activeRole === 'STUDENT'
      ? { ...basePayload, admissionNumber: form.admissionNumber.trim().toUpperCase() }
      : activeRole === 'PARENT'
        ? {
            ...basePayload,
            relationship: form.relationship,
            admissionNumber: form.admissionNumber.trim().toUpperCase(),
          }
        : {
            ...basePayload,
            employeeId: form.employeeId.trim().toUpperCase(),
            qualification: form.qualification.trim(),
            department: form.department.trim(),
          };

    setSubmitting(true);
    const res = await apiRequest(meta.endpoint, { method: 'POST', body: payload });
    setSubmitting(false);

    if (!res.ok) {
      setAlert({
        type: 'danger',
        message: (res.data && res.data.message) || 'Registration failed. Please check your details.',
      });
      return;
    }

    setAlert({ type: 'success', message: res.data.message || 'Registration submitted! Redirecting...' });
    const regType = res.data.data ? res.data.data.registrationType : activeRole;
    window.setTimeout(() => {
      navigate(`/registration-pending?email=${encodeURIComponent(payload.email)}&type=${encodeURIComponent(regType)}`);
    }, 600);
  };

  return (
    <div className="auth-signup-scope">
      <main className="signup-shell">
        <div className="signup-layout">
          <aside className="signup-art-panel" aria-hidden="true">
            <img src="/assets/images/signup-school.svg" alt="" className="signup-art-img" />
          </aside>

          <div className="signup-container">
            <div className="signup-header">
              <Link to="/" className="brand">
                <img src="/assets/images/logo.svg" alt="" width="38" height="38" />
                <span className="brand-text">
                  <span className="brand-name">SmartSchool</span>
                </span>
              </Link>
              <h1>{fixedRole ? meta.heading : 'Create Your Smart School Account'}</h1>
              <p>
                {fixedRole
                  ? meta.sub
                  : 'Select your role below and enter your school-issued registration code. Accounts require administrator approval before sign-in.'}
              </p>
            </div>

            {!fixedRole ? (
              <div className="role-selector-grid" role="tablist" aria-label="Select Account Type">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeRole === 'STUDENT'}
                  className={`role-card-btn ${activeRole === 'STUDENT' ? 'is-active' : ''}`}
                  onClick={() => { setRole('STUDENT'); setAlert(null); }}
                >
                  <strong>Student Sign Up</strong>
                  <span>Link using Admission # &amp; Code</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeRole === 'PARENT'}
                  className={`role-card-btn ${activeRole === 'PARENT' ? 'is-active' : ''}`}
                  onClick={() => { setRole('PARENT'); setAlert(null); }}
                >
                  <strong>Parent Sign Up</strong>
                  <span>Track children with Parent Code</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeRole === 'TEACHER'}
                  className={`role-card-btn ${activeRole === 'TEACHER' ? 'is-active' : ''}`}
                  onClick={() => { setRole('TEACHER'); setAlert(null); }}
                >
                  <strong>Teacher Sign Up</strong>
                  <span>Link using Employee ID &amp; Code</span>
                </button>
              </div>
            ) : null}

            <div aria-live="polite">
              {alert ? (
                <div className={`alert alert-${alert.type} mb-3`} role="alert">
                  <div>{alert.message}</div>
                </div>
              ) : null}
            </div>

            <form onSubmit={handleSubmit}>
              <div className="signup-grid">
                <div className="form-group">
                  <label className="form-label" htmlFor="sgFullName">
                    {activeRole === 'PARENT' ? 'Parent Full Name *' : 'Full Name *'}
                  </label>
                  <input id="sgFullName" type="text" className="form-control" value={form.fullName} onChange={update('fullName')} required />
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="sgEmail">Email Address *</label>
                  <input id="sgEmail" type="email" className="form-control" value={form.email} onChange={update('email')} required />
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="sgMobile">Mobile Number *</label>
                  <input id="sgMobile" type="tel" className="form-control" placeholder="+91 9876543210" value={form.mobileNumber} onChange={update('mobileNumber')} required />
                </div>

                {activeRole === 'STUDENT' ? (
                  <>
                    <div className="form-group">
                      <label className="form-label" htmlFor="sgAdmission">Admission Number *</label>
                      <input id="sgAdmission" type="text" className="form-control" placeholder="ADM-2026-001" value={form.admissionNumber} onChange={update('admissionNumber')} required />
                    </div>
                    <div className="form-group span-2">
                      <label className="form-label" htmlFor="sgCode">School Registration Code *</label>
                      <input id="sgCode" type="text" className="form-control" placeholder={meta.codePlaceholder} value={form.registrationCode} onChange={update('registrationCode')} required />
                    </div>
                  </>
                ) : null}

                {activeRole === 'PARENT' ? (
                  <>
                    <div className="form-group">
                      <label className="form-label" htmlFor="sgRelationship">Relationship with Student *</label>
                      <select id="sgRelationship" className="form-control" value={form.relationship} onChange={update('relationship')} required>
                        <option value="Father">Father</option>
                        <option value="Mother">Mother</option>
                        <option value="Guardian">Guardian</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="sgAdmission">Child&apos;s Admission Number *</label>
                      <input id="sgAdmission" type="text" className="form-control" value={form.admissionNumber} onChange={update('admissionNumber')} required />
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="sgCode">Parent Registration Code *</label>
                      <input id="sgCode" type="text" className="form-control" placeholder={meta.codePlaceholder} value={form.registrationCode} onChange={update('registrationCode')} required />
                    </div>
                  </>
                ) : null}

                {activeRole === 'TEACHER' ? (
                  <>
                    <div className="form-group">
                      <label className="form-label" htmlFor="sgEmployeeId">Employee ID *</label>
                      <input id="sgEmployeeId" type="text" className="form-control" placeholder="EMP-2026-001" value={form.employeeId} onChange={update('employeeId')} required />
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="sgQualification">Qualification</label>
                      <input id="sgQualification" type="text" className="form-control" placeholder="e.g. M.Sc., B.Ed." value={form.qualification} onChange={update('qualification')} />
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="sgDepartment">Department</label>
                      <input id="sgDepartment" type="text" className="form-control" placeholder="e.g. Mathematics" value={form.department} onChange={update('department')} />
                    </div>
                    <div className="form-group span-2">
                      <label className="form-label" htmlFor="sgCode">School Registration Code *</label>
                      <input id="sgCode" type="text" className="form-control" placeholder={meta.codePlaceholder} value={form.registrationCode} onChange={update('registrationCode')} required />
                    </div>
                  </>
                ) : null}

                <PasswordField
                  id="sgPassword"
                  label="Password *"
                  value={form.password}
                  onChange={update('password')}
                  showStrength
                />
                <PasswordField
                  id="sgConfirmPassword"
                  label="Confirm Password *"
                  value={form.confirmPassword}
                  onChange={update('confirmPassword')}
                />
              </div>

              {activeRole === 'PARENT' ? (
                <p className="text-muted mt-2" style={{ fontSize: '0.78rem' }}>
                  You can securely link additional children after approval inside the Parent Portal using administrator-issued child-link codes.
                </p>
              ) : null}

              <div className="form-group mt-2">
                <label className="checkbox-label">
                  <input type="checkbox" checked={form.termsAccepted} onChange={update('termsAccepted')} required />
                  <span>I agree to the SmartSchool Terms &amp; Conditions and understand my account awaits school approval.</span>
                </label>
              </div>

              <button type="submit" className="btn btn-primary btn-lg btn-block mt-2" disabled={submitting}>
                {submitting ? 'Submitting...' : meta.submitLabel}
              </button>
            </form>

            <div className="signup-footer-link">
              {fixedRole ? <><Link to="/signup">All Signup Options</Link> &nbsp;&bull;&nbsp; </> : null}
              Already have an account? <Link to="/login">Login</Link> &nbsp;&bull;&nbsp;{' '}
              <Link to="/registration-pending">Check Registration Status</Link>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
