import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ROLES } from '../config/navigation';
import { DataTable } from '../components/DataTable';
import { Modal } from '../components/Modal';

const PAGE_LIMIT = 10;

function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function statusVariant(status) {
  switch (String(status || '').toLowerCase()) {
    case 'active': return 'success';
    case 'inactive': return 'warning';
    case 'suspended':
    case 'dropped': return 'danger';
    default: return 'neutral';
  }
}

export function StudentsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const canManage = user?.role === ROLES.SUPER_ADMIN || user?.role === ROLES.SCHOOL_ADMIN;

  const [stats, setStats] = useState(null);
  const [students, setStudents] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [filters, setFilters] = useState({ q: '', classId: '', sectionId: '', status: '', academicSession: '' });
  const [page, setPage] = useState(1);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadStats = useCallback(async () => {
    const res = await apiRequest('/students/stats');
    if (res.ok && res.data?.stats) setStats(res.data.stats);
  }, []);

  const loadStudents = useCallback(async () => {
    setLoading(true);
    setError('');
    const params = new URLSearchParams({ page: String(page), limit: String(PAGE_LIMIT) });
    Object.entries(filters).forEach(([k, v]) => {
      if (String(v).trim()) params.set(k, String(v).trim());
    });
    const res = await apiRequest(`/students?${params.toString()}`);
    setLoading(false);
    if (!res.ok) {
      setError((res.data && res.data.message) || 'Failed to load students.');
      setStudents([]);
      return;
    }
    setStudents(Array.isArray(res.data?.students) ? res.data.students : []);
    setPagination(res.data?.pagination || { page, totalPages: 1, total: 0 });
  }, [filters, page]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  useEffect(() => {
    const timer = window.setTimeout(loadStudents, 180);
    return () => window.clearTimeout(timer);
  }, [loadStudents]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const res = await apiRequest(`/students/${encodeURIComponent(deleteTarget.id || deleteTarget._id)}`, {
      method: 'DELETE',
    });
    setDeleting(false);
    setDeleteTarget(null);
    if (res.ok) {
      showToast('Student Archived', res.data?.message || 'Student soft-deleted successfully.', 'success');
      loadStats();
      loadStudents();
    } else {
      showToast('Delete Failed', res.data?.message || 'Could not remove student.', 'error');
    }
  };

  const columns = [
    {
      key: 'student',
      label: 'Student',
      render: (s) => (
        <div>
          <strong style={{ display: 'block' }}>{s.fullName || [s.firstName, s.lastName].filter(Boolean).join(' ')}</strong>
          <small className="text-muted">{s.admissionNumber}</small>
        </div>
      ),
    },
    {
      key: 'class',
      label: 'Class & Section',
      render: (s) => [s.classId, s.sectionId ? `Sec ${s.sectionId}` : ''].filter(Boolean).join(' - ') || '—',
    },
    {
      key: 'parent',
      label: 'Parent / Guardian',
      render: (s) => (
        <div>
          <span style={{ display: 'block' }}>{s.parentName || '—'}</span>
          <small className="text-muted">{s.parentPhone || s.parentEmail || ''}</small>
        </div>
      ),
    },
    { key: 'admissionDate', label: 'Admitted', render: (s) => formatDate(s.admissionDate || s.createdAt) },
    {
      key: 'status',
      label: 'Status',
      render: (s) => <span className={`badge badge-${statusVariant(s.status)}`}>{s.status || 'Active'}</span>,
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (s) => {
        const sid = s.id || s._id;
        return (
          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
            <Link to={`/students/${sid}`} className="btn btn-secondary btn-sm">View</Link>
            {canManage ? (
              <>
                <Link to={`/students/${sid}/edit`} className="btn btn-ghost btn-sm">Edit</Link>
                <button type="button" className="btn btn-ghost btn-sm text-danger" onClick={() => setDeleteTarget(s)}>
                  Delete
                </button>
              </>
            ) : null}
          </div>
        );
      },
    },
  ];

  return (
    <div className="students-scope">
      <section className="greeting-banner">
        <div>
          <h1>Students</h1>
          <p className="greeting-summary">Manage admissions, class rosters, and student profiles.</p>
        </div>
        <div className="greeting-actions">
          {canManage ? <Link to="/students/new" className="btn btn-primary btn-sm">+ Add Student</Link> : null}
        </div>
      </section>

      {error ? <div className="error-state-box" role="alert"><span>{error}</span><button type="button" className="btn btn-secondary btn-sm" onClick={loadStudents}>Retry</button></div> : null}

      <section className="stats-grid is-four-col" aria-label="Student Statistics">
        <article className="stat-card">
          <span className="stat-label">Total Students</span>
          <p className="stat-value">{stats ? Number(stats.totalStudents || 0).toLocaleString('en-IN') : '—'}</p>
        </article>
        <article className="stat-card">
          <span className="stat-label">Active</span>
          <p className="stat-value">{stats ? Number(stats.activeStudents || 0).toLocaleString('en-IN') : '—'}</p>
        </article>
        <article className="stat-card">
          <span className="stat-label">Inactive</span>
          <p className="stat-value">{stats ? Number(stats.inactiveStudents || 0).toLocaleString('en-IN') : '—'}</p>
        </article>
        <article className="stat-card">
          <span className="stat-label">New (30d)</span>
          <p className="stat-value">{stats ? Number(stats.newAdmissions || 0).toLocaleString('en-IN') : '—'}</p>
        </article>
      </section>

      <section className="panel-card">
        <div className="panel-header" style={{ flexWrap: 'wrap', gap: '0.65rem' }}>
          <input
            type="search"
            className="filter-input"
            placeholder="Search name, admission #, email..."
            value={filters.q}
            onChange={(e) => { setPage(1); setFilters((p) => ({ ...p, q: e.target.value })); }}
          />
          <input
            type="text"
            className="filter-input"
            style={{ maxWidth: '140px' }}
            placeholder="Class"
            value={filters.classId}
            onChange={(e) => { setPage(1); setFilters((p) => ({ ...p, classId: e.target.value })); }}
          />
          <input
            type="text"
            className="filter-input"
            style={{ maxWidth: '110px' }}
            placeholder="Section"
            value={filters.sectionId}
            onChange={(e) => { setPage(1); setFilters((p) => ({ ...p, sectionId: e.target.value })); }}
          />
          <select
            className="filter-select"
            value={filters.status}
            onChange={(e) => { setPage(1); setFilters((p) => ({ ...p, status: e.target.value })); }}
          >
            <option value="">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
            <option value="Transferred">Transferred</option>
            <option value="Graduated">Graduated</option>
            <option value="Suspended">Suspended</option>
          </select>
          <input
            type="text"
            className="filter-input"
            style={{ maxWidth: '130px' }}
            placeholder="Session (2026-2027)"
            value={filters.academicSession}
            onChange={(e) => { setPage(1); setFilters((p) => ({ ...p, academicSession: e.target.value })); }}
          />
        </div>

        <DataTable
          columns={columns}
          rows={students}
          loading={loading}
          loadingMessage="Loading students..."
          emptyMessage="No students found matching your filters."
        />

        <div className="panel-body" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
          <span className="text-muted" style={{ fontSize: '0.84rem' }}>
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
          </span>
          <div style={{ display: 'flex', gap: '0.45rem' }}>
            <button type="button" className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
              Previous
            </button>
            <button type="button" className="btn btn-secondary btn-sm" disabled={page >= (pagination.totalPages || 1)} onClick={() => setPage((p) => p + 1)}>
              Next
            </button>
          </div>
        </div>
      </section>

      <Modal
        isOpen={Boolean(deleteTarget)}
        title="Soft-Delete Student"
        onClose={() => setDeleteTarget(null)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setDeleteTarget(null)}>Cancel</button>
            <button type="button" className="btn btn-danger" disabled={deleting} onClick={handleConfirmDelete}>
              {deleting ? 'Removing...' : 'Confirm Delete'}
            </button>
          </>
        }
      >
        <p>
          Archive student <strong>{deleteTarget?.fullName || deleteTarget?.admissionNumber}</strong>? Records can be restored by an administrator if needed.
        </p>
      </Modal>
    </div>
  );
}
