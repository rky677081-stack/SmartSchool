import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ROLES } from '../config/navigation';
import { DataTable } from '../components/DataTable';
import { Modal } from '../components/Modal';

const PAGE_LIMIT = 10;

function statusBadge(status) {
  switch (status) {
    case 'Active': return 'success';
    case 'On Leave': return 'info';
    case 'Inactive': return 'warning';
    default: return 'neutral';
  }
}

export function TeachersPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const canManage = user?.role === ROLES.SUPER_ADMIN || user?.role === ROLES.SCHOOL_ADMIN;

  const [stats, setStats] = useState(null);
  const [teachers, setTeachers] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [filters, setFilters] = useState({ q: '', designation: '', department: '', status: '' });
  const [page, setPage] = useState(1);
  const [archiveTarget, setArchiveTarget] = useState(null);
  const [archiving, setArchiving] = useState(false);

  const loadStats = useCallback(async () => {
    const res = await apiRequest('/teachers/stats');
    if (res.ok && res.data?.stats) setStats(res.data.stats);
  }, []);

  const loadTeachers = useCallback(async () => {
    setLoading(true);
    setError('');
    const params = new URLSearchParams({ page: String(page), limit: String(PAGE_LIMIT) });
    Object.entries(filters).forEach(([k, v]) => {
      if (String(v).trim()) params.set(k, String(v).trim());
    });
    if (filters.status === 'Archived') params.set('includeArchived', 'true');

    const res = await apiRequest(`/teachers?${params.toString()}`);
    setLoading(false);
    if (!res.ok) {
      setError(res.data?.message || 'Failed to load teachers.');
      setTeachers([]);
      return;
    }
    setTeachers(Array.isArray(res.data?.teachers) ? res.data.teachers : []);
    setPagination(res.data?.pagination || { page, totalPages: 1, total: 0 });
  }, [filters, page]);

  useEffect(() => { loadStats(); }, [loadStats]);
  useEffect(() => {
    const t = window.setTimeout(loadTeachers, 180);
    return () => window.clearTimeout(t);
  }, [loadTeachers]);

  const handleArchive = async () => {
    if (!archiveTarget) return;
    setArchiving(true);
    const res = await apiRequest(`/teachers/${encodeURIComponent(archiveTarget.id || archiveTarget._id)}`, {
      method: 'DELETE',
    });
    setArchiving(false);
    setArchiveTarget(null);
    if (res.ok) {
      showToast('Staff Archived', res.data?.message || 'Teacher archived successfully.', 'success');
      loadStats();
      loadTeachers();
    } else {
      showToast('Archive Failed', res.data?.message || 'Could not archive staff member.', 'error');
    }
  };

  const columns = [
    {
      key: 'staff',
      label: 'Staff Member',
      render: (t) => (
        <div>
          <strong style={{ display: 'block' }}>{t.fullName || [t.firstName, t.lastName].filter(Boolean).join(' ')}</strong>
          <small className="text-muted">{t.employeeId}</small>
        </div>
      ),
    },
    { key: 'designation', label: 'Designation', render: (t) => t.designation || '—' },
    { key: 'department', label: 'Department', render: (t) => t.department || '—' },
    { key: 'email', label: 'Contact', render: (t) => <span>{t.email}<br /><small className="text-muted">{t.phone}</small></span> },
    { key: 'status', label: 'Status', render: (t) => <span className={`badge badge-${statusBadge(t.status)}`}>{t.status || 'Active'}</span> },
    {
      key: 'actions',
      label: 'Actions',
      render: (t) => {
        const tid = t.id || t._id;
        return (
          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
            <Link to={`/teachers/${tid}`} className="btn btn-secondary btn-sm">View</Link>
            {canManage ? (
              <>
                <Link to={`/teachers/${tid}/edit`} className="btn btn-ghost btn-sm">Edit</Link>
                <button type="button" className="btn btn-ghost btn-sm text-danger" onClick={() => setArchiveTarget(t)}>
                  Archive
                </button>
              </>
            ) : null}
          </div>
        );
      },
    },
  ];

  return (
    <div className="teachers-scope students-scope">
      <section className="greeting-banner">
        <div>
          <h1>Teachers &amp; Staff</h1>
          <p className="greeting-summary">Manage faculty directory, designations, and assignments.</p>
        </div>
        <div className="greeting-actions">
          {canManage ? <Link to="/teachers/new" className="btn btn-primary btn-sm">+ Add Teacher</Link> : null}
        </div>
      </section>

      {error ? <div className="error-state-box" role="alert"><span>{error}</span><button type="button" className="btn btn-secondary btn-sm" onClick={loadTeachers}>Retry</button></div> : null}

      <section className="stats-grid is-four-col" aria-label="Teacher Statistics">
        <article className="stat-card"><span className="stat-label">Total Staff</span><p className="stat-value">{stats ? Number(stats.totalTeachers || 0).toLocaleString('en-IN') : '—'}</p></article>
        <article className="stat-card"><span className="stat-label">Active</span><p className="stat-value">{stats ? Number(stats.activeTeachers || 0).toLocaleString('en-IN') : '—'}</p></article>
        <article className="stat-card"><span className="stat-label">Inactive / On Leave</span><p className="stat-value">{stats ? Number((stats.inactiveTeachers || 0) + (stats.onLeaveTeachers || 0)).toLocaleString('en-IN') : '—'}</p></article>
        <article className="stat-card"><span className="stat-label">New (30d)</span><p className="stat-value">{stats ? Number(stats.newTeachers || 0).toLocaleString('en-IN') : '—'}</p></article>
      </section>

      <section className="panel-card">
        <div className="panel-header" style={{ flexWrap: 'wrap', gap: '0.65rem' }}>
          <input
            type="search"
            className="filter-input"
            placeholder="Search name, employee ID, email..."
            value={filters.q}
            onChange={(e) => { setPage(1); setFilters((p) => ({ ...p, q: e.target.value })); }}
          />
          <select
            className="filter-select"
            value={filters.designation}
            onChange={(e) => { setPage(1); setFilters((p) => ({ ...p, designation: e.target.value })); }}
          >
            <option value="">All Designations</option>
            <option value="Principal">Principal</option>
            <option value="Vice Principal">Vice Principal</option>
            <option value="Subject Teacher">Subject Teacher</option>
            <option value="Class Teacher">Class Teacher</option>
            <option value="Accountant">Accountant</option>
            <option value="Librarian">Librarian</option>
            <option value="Receptionist">Receptionist</option>
            <option value="Administrative Staff">Administrative Staff</option>
            <option value="Support Staff">Support Staff</option>
          </select>
          <input
            type="text"
            className="filter-input"
            style={{ maxWidth: '160px' }}
            placeholder="Department"
            value={filters.department}
            onChange={(e) => { setPage(1); setFilters((p) => ({ ...p, department: e.target.value })); }}
          />
          <select
            className="filter-select"
            value={filters.status}
            onChange={(e) => { setPage(1); setFilters((p) => ({ ...p, status: e.target.value })); }}
          >
            <option value="">All Statuses</option>
            <option value="Active">Active</option>
            <option value="On Leave">On Leave</option>
            <option value="Inactive">Inactive</option>
            <option value="Archived">Archived</option>
          </select>
        </div>

        <DataTable columns={columns} rows={teachers} loading={loading} loadingMessage="Loading teachers..." emptyMessage="No staff records found." />

        <div className="panel-body" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
          <span className="text-muted" style={{ fontSize: '0.84rem' }}>
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
          </span>
          <div style={{ display: 'flex', gap: '0.45rem' }}>
            <button type="button" className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</button>
            <button type="button" className="btn btn-secondary btn-sm" disabled={page >= (pagination.totalPages || 1)} onClick={() => setPage((p) => p + 1)}>Next</button>
          </div>
        </div>
      </section>

      <Modal
        isOpen={Boolean(archiveTarget)}
        title="Archive Staff Member"
        onClose={() => setArchiveTarget(null)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setArchiveTarget(null)}>Cancel</button>
            <button type="button" className="btn btn-danger" disabled={archiving} onClick={handleArchive}>
              {archiving ? 'Archiving...' : 'Confirm Archive'}
            </button>
          </>
        }
      >
        <p>Archive <strong>{archiveTarget?.fullName || archiveTarget?.employeeId}</strong>?</p>
      </Modal>
    </div>
  );
}
