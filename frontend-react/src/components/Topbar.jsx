import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

function getInitials(name) {
  return String(name || 'U')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0] || '')
    .join('')
    .toUpperCase() || 'U';
}

export function Topbar({
  user,
  pageTitle = 'Dashboard',
  onOpenProfile,
  onOpenChangePassword,
  onLogout,
}) {
  const [profileOpen, setProfileOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    const onDocClick = (ev) => {
      if (menuRef.current && !menuRef.current.contains(ev.target)) {
        setProfileOpen(false);
      }
    };
    const onKey = (ev) => {
      if (ev.key === 'Escape') setProfileOpen(false);
    };
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const displayName = (user && (user.fullName || user.email)) || 'User';
  const roleLabel = (user && (user.roleLabel || user.role)) || '';

  return (
    <header className="topbar">
      <div className="topbar-left">
        <nav className="breadcrumb-nav" aria-label="Breadcrumb">
          <ol>
            <li><Link to="/">SmartSchool</Link></li>
            <li aria-hidden="true">/</li>
            <li className="is-current" aria-current="page">{pageTitle}</li>
          </ol>
        </nav>
      </div>

      <div className="topbar-right">
        <div className="dropdown" ref={menuRef}>
          <button
            type="button"
            className="profile-btn"
            aria-label="Open user profile menu"
            aria-haspopup="true"
            aria-expanded={profileOpen}
            onClick={() => setProfileOpen((v) => !v)}
          >
            <span className="avatar" aria-hidden="true">{getInitials(displayName)}</span>
            <span className="profile-meta">
              <span className="profile-name">{displayName}</span>
              <span className="profile-role">{roleLabel}</span>
            </span>
          </button>

          <div className={`dropdown-menu ${profileOpen ? 'is-open' : ''}`} role="menu" aria-label="User Menu">
            <div className="dropdown-header">
              <div>
                <strong>{displayName}</strong>
                <div className="text-muted" style={{ fontSize: '0.75rem' }}>{user?.email || ''}</div>
              </div>
            </div>
            <div className="dropdown-menu-list">
              <button
                type="button"
                className="dropdown-link"
                role="menuitem"
                onClick={() => { setProfileOpen(false); onOpenProfile(); }}
              >
                Profile Details
              </button>
              <button
                type="button"
                className="dropdown-link"
                role="menuitem"
                onClick={() => { setProfileOpen(false); onOpenChangePassword(); }}
              >
                Change Password
              </button>
              <div className="dropdown-divider" />
              <button
                type="button"
                className="dropdown-link is-danger"
                role="menuitem"
                onClick={() => { setProfileOpen(false); onLogout(); }}
              >
                Logout
              </button>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
