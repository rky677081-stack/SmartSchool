import { useEffect, useState } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { Modal } from './Modal';
import { FormField } from './FormField';

const PREFS_KEY = 'smartschool_dashboard_prefs';

function readPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function AppLayout({ pageTitle = 'Dashboard', children = null }) {
  const { user, logout, changePassword } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const initialPrefs = readPrefs();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(Boolean(initialPrefs.sidebarCollapsed));
  const [mobileOpen, setMobileOpen] = useState(false);

  const [logoutOpen, setLogoutOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [pwdOpen, setPwdOpen] = useState(false);
  const [pwdForm, setPwdForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [pwdError, setPwdError] = useState('');
  const [pwdSaving, setPwdSaving] = useState(false);

  useEffect(() => {
    document.body.classList.add('dashboard-page');
    return () => document.body.classList.remove('dashboard-page');
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-color-mode', 'dark');
    const next = { ...readPrefs(), colorMode: 'dark', sidebarCollapsed };
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage error
    }
  }, [sidebarCollapsed]);

  const handleToggleSidebar = () => {
    if (window.matchMedia('(max-width: 992px)').matches) {
      setMobileOpen((v) => !v);
    } else {
      setSidebarCollapsed((v) => !v);
    }
  };

  const handleConfirmLogout = async () => {
    setLogoutOpen(false);
    await logout();
    navigate('/login?reason=logout', { replace: true });
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setPwdError('');
    if (pwdForm.newPassword !== pwdForm.confirmPassword) {
      setPwdError('New passwords do not match.');
      return;
    }
    setPwdSaving(true);
    const res = await changePassword(pwdForm);
    setPwdSaving(false);
    if (res.ok) {
      setPwdOpen(false);
      setPwdForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      showToast('Password Updated', res.data.message || 'Password changed successfully.', 'success');
    } else {
      setPwdError((res.data && res.data.message) || 'Could not update password.');
    }
  };

  return (
    <div className={`app-shell ${sidebarCollapsed ? 'is-sidebar-collapsed' : ''}`} data-menu-style="sidebar">
      <Sidebar
        role={user?.role}
        collapsed={sidebarCollapsed}
        mobileOpen={mobileOpen}
        onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
        onCloseMobile={() => setMobileOpen(false)}
        onLogout={() => setLogoutOpen(true)}
      />

      <div className="main-wrapper">
        <Topbar
          user={user}
          pageTitle={pageTitle}
          onToggleSidebar={handleToggleSidebar}
          onOpenProfile={() => setProfileOpen(true)}
          onOpenChangePassword={() => { setPwdError(''); setPwdOpen(true); }}
          onLogout={() => setLogoutOpen(true)}
        />

        <main className="content">{children || <Outlet />}</main>

        <footer className="dashboard-footer">
          <span>&copy; 2026 SmartSchool Management System</span>
          <span>React + Vite &bull; SmartSchool</span>
        </footer>
      </div>

      <Modal
        isOpen={logoutOpen}
        title="Sign Out of SmartSchool"
        onClose={() => setLogoutOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setLogoutOpen(false)}>Cancel</button>
            <button type="button" className="btn btn-danger" onClick={handleConfirmLogout}>Logout</button>
          </>
        }
      >
        <p>Are you sure you want to end your current session?</p>
      </Modal>

      <Modal
        isOpen={profileOpen}
        title="Account Profile"
        onClose={() => setProfileOpen(false)}
        footer={
          <button type="button" className="btn btn-primary" onClick={() => setProfileOpen(false)}>Close</button>
        }
      >
        <div className="detail-grid">
          <div className="detail-item">
            <span className="detail-label">Name</span>
            <span className="detail-value">{user?.fullName || '—'}</span>
          </div>
          <div className="detail-item">
            <span className="detail-label">Role</span>
            <span className="detail-value">{user?.roleLabel || user?.role || '—'}</span>
          </div>
          <div className="detail-item">
            <span className="detail-label">Email</span>
            <span className="detail-value">{user?.email || '—'}</span>
          </div>
          <div className="detail-item">
            <span className="detail-label">School Code</span>
            <span className="detail-value">{user?.schoolId || 'System-wide'}</span>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={pwdOpen}
        title="Change Password"
        onClose={() => setPwdOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setPwdOpen(false)}>Cancel</button>
            <button type="submit" form="changePasswordForm" className="btn btn-primary" disabled={pwdSaving}>
              {pwdSaving ? 'Updating...' : 'Update Password'}
            </button>
          </>
        }
      >
        <form id="changePasswordForm" onSubmit={handlePasswordSubmit}>
          {pwdError ? <div className="alert alert-danger mb-3" role="alert">{pwdError}</div> : null}
          <FormField
            id="cpCurrent"
            label="Current Password"
            type="password"
            value={pwdForm.currentPassword}
            onChange={(e) => setPwdForm((p) => ({ ...p, currentPassword: e.target.value }))}
            required
          />
          <FormField
            id="cpNew"
            label="New Password"
            type="password"
            value={pwdForm.newPassword}
            onChange={(e) => setPwdForm((p) => ({ ...p, newPassword: e.target.value }))}
            required
          />
          <FormField
            id="cpConfirm"
            label="Confirm New Password"
            type="password"
            value={pwdForm.confirmPassword}
            onChange={(e) => setPwdForm((p) => ({ ...p, confirmPassword: e.target.value }))}
            required
          />
        </form>
      </Modal>
    </div>
  );
}
