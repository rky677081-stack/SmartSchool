import { useAuth } from '../context/AuthContext';

export function StagePlaceholderPage({ title, stage, description }) {
  const { user } = useAuth();

  return (
    <section className="panel-card">
      <div className="panel-header">
        <div>
          <h1 className="panel-title">{title}</h1>
          <p className="panel-subtitle">{description}</p>
        </div>
        <span className="count-pill">Stage {stage}</span>
      </div>
      <div className="panel-body">
        <div className="alert alert-info mb-3">
          <div>
            <strong>Authenticated Session Active:</strong> Signed in as{' '}
            <strong>{user?.fullName || user?.email}</strong> ({user?.role})
            {user?.schoolId ? ` • School Code: ${user.schoolId}` : ' • System-wide access'}.
          </div>
        </div>
        <p className="text-muted">
          Stage 1 (Vite setup, API helper, AuthContext, ProtectedRoute, Login/Logout, reusable layout components) is ready for testing.
          This module will be migrated in Stage {stage}.
        </p>
      </div>
    </section>
  );
}
