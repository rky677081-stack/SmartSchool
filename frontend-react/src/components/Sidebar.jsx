import { NavLink } from 'react-router-dom';
import { getMenuSectionsForRole } from '../config/navigation';
import { NavIcon } from './Icons';

export function Sidebar({
  role,
  collapsed,
  mobileOpen,
  onToggleCollapse,
  onCloseMobile,
  onLogout,
}) {
  const sections = getMenuSectionsForRole(role);

  return (
    <>
      <div
        className={`sidebar-backdrop ${mobileOpen ? 'is-visible' : ''}`}
        aria-hidden="true"
        onClick={onCloseMobile}
      />
      <aside
        className={`sidebar ${mobileOpen ? 'is-mobile-open' : ''}`}
        id="sidebar"
        aria-label="Dashboard Navigation"
      >
        <div className="sidebar-header">
          <NavLink to="/" className="brand" aria-label="SmartSchool Home">
            <img src="/assets/images/logo.svg" alt="" className="brand-logo" width="34" height="34" />
            <span className="brand-text">
              <span className="brand-name">SmartSchool</span>
              <span className="brand-sub">Management Suite</span>
            </span>
          </NavLink>
          <button
            type="button"
            className="sidebar-collapse-btn"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar to icons'}
            onClick={onToggleCollapse}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>
          <button
            type="button"
            className="sidebar-close-btn"
            aria-label="Close navigation menu"
            onClick={onCloseMobile}
          >
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Main Menu">
          {sections.map((section) => (
            <div key={section.label}>
              <div className="nav-section-label">{section.label}</div>
              <ul className="sidebar-menu">
                {section.items.map((item) => {
                  const hasSub = item.subItems && item.subItems.length > 0;
                  return (
                    <li key={item.key} className={hasSub ? 'has-submenu' : ''}>
                      <NavLink
                        to={item.to}
                        end={item.to === '/dashboard' || item.to === '/student' || item.to === '/parent'}
                        className={({ isActive }) => `sidebar-link ${isActive ? 'is-active' : ''}`}
                        title={item.label}
                        onClick={onCloseMobile}
                      >
                        <NavIcon name={item.key} />
                        <span className="sidebar-link-text">{item.label}</span>
                      </NavLink>
                      {hasSub ? (
                        <ul className="sidebar-submenu" aria-label={`${item.label} shortcuts`}>
                          {item.subItems.map((sub) => (
                            <li key={sub.to}>
                              <NavLink
                                to={sub.to}
                                end
                                className={({ isActive }) => `sidebar-sublink ${isActive ? 'is-active' : ''}`}
                                onClick={onCloseMobile}
                              >
                                {sub.label}
                              </NavLink>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="sidebar-footer">
          <button
            type="button"
            className="sidebar-link is-logout"
            title="Logout"
            onClick={onLogout}
          >
            <NavIcon name="logout" />
            <span className="sidebar-link-text">Logout</span>
          </button>
        </div>
      </aside>
    </>
  );
}
