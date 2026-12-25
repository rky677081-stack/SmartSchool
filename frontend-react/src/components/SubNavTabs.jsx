import { NavLink } from 'react-router-dom';

export function SubNavTabs({ tabs }) {
  return (
    <nav className="academic-subnav mb-3" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }} aria-label="Section Navigation">
      {tabs.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          end={tab.end !== false}
          className={({ isActive }) => `btn btn-sm ${isActive ? 'btn-primary' : 'btn-secondary'}`}
        >
          {tab.label}
        </NavLink>
      ))}
    </nav>
  );
}
