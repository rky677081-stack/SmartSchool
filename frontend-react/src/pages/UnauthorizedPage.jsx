import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getHomeRouteForRole } from '../config/navigation';

export function UnauthorizedPage() {
  const { user } = useAuth();
  const home = user ? getHomeRouteForRole(user.role) : '/login';

  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1.5rem',
      }}
    >
      <div className="panel-card" style={{ maxWidth: '440px', width: '100%', padding: '2rem', textAlign: 'center' }}>
        <h1 style={{ margin: '0 0 0.5rem', fontSize: '1.45rem' }}>Access Denied</h1>
        <p className="text-muted" style={{ marginBottom: '1.25rem' }}>
          Your account role ({user?.role || 'Guest'}) does not have permission to open this page.
        </p>
        <Link to={home} className="btn btn-primary">
          Back to Your Workspace
        </Link>
      </div>
    </main>
  );
}
