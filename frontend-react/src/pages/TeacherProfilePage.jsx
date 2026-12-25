import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ROLES } from '../config/navigation';
import { Modal } from '../components/Modal';

function fmtDate(val) {
  if (!val) return '—';
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function TeacherProfilePage() {
  const { id } = useParams();
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const canManage = user?.role === ROLES.SUPER_ADMIN || user?.role === ROLES.SCHOOL_ADMIN;

  const [teacher, setTeacher] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [archiveOpen, setArchiveOpen] = useState(false);

  const loadTeacher = useCallback(async () => {
    setLoading(true);
    setError('');
    const res = await apiRequest(`/teachers/${encodeURIComponent(id)}`);
    setLoading(false);
    if (!res.ok || !res.data?.teacher) {
      setError(res.data?.message || 'Staff profile not found.');
      return;
    }
    setTeacher(res.data.teacher);
  }, [id]);

  useEffect(() => { loadTeacher(); }, [loadTeacher]);

  const handleStatusChange = async (newStatus) => {
    const res = await apiRequest(`/teachers/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: { status: newStatus },
    });
    if (res.ok) {
      showToast('Status Updated', `Staff status set to ${newStatus}.`, 'success');
      loadTeacher();
    } else {
      showToast('Update Failed', res.data?.message || 'Could not update status.', 'error');
    }
  };

  const handleArchive = async () => {
    setArchiveOpen(false);
    const res = await apiRequest(`/teachers/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) {
      showToast('Archived', 'Staff member archived.', 'success');
      navigate('/teachers');
    } else {
      showToast('Archive Failed', res.data?.message || 'Could not archive staff member.', 'error');
    }
  };

  if (loading) return <div className="panel-card"><div className="panel-body">Loading staff profile...</div></div>;
  if (error || !teacher) {
    return (
      <div className="error-state-box" role="alert">
        <span>{error || 'Staff profile not found.'}</span>
        <Link to="/teachers" className="btn btn-secondary btn-sm">Back to Teachers</Link>
      </div>
    );
  }

  const fullName = teacher.fullName || [teacher.firstName, teacher.middleName, teacher.lastName].filter(Boolean).join(' ');

  return (
    <div className="teachers-scope students-scope">
      <section className="greeting-banner">
        <div>
          <h1>{fullName}</h1>
          <p className="greeting-summary">
            Employee #{teacher.employeeId} &bull; {teacher.designation} &bull; {teacher.department}
          </p>
        </div>
        <div className="greeting-actions">
          <Link to="/teachers" className="btn btn-secondary btn-sm">&larr; Teachers</Link>
          {canManage ? (
            <>
              <Link to={`/teachers/${id}/edit`} className="btn btn-primary btn-sm">Edit</Link>
              <button type="button" className="btn btn-danger btn-sm" onClick={() => setArchiveOpen(true)}>Archive</button>
            </>
          ) : null}
        </div>
      </section>

      <div className="bento-grid">
        <div className="panel-card col-span-6">
          <div className="panel-header"><h2 className="panel-title">Contact &amp; Personal</h2></div>
          <div className="panel-body">
            <div className="detail-grid">
              <div className="detail-item"><span className="detail-label">Email</span><span className="detail-value">{teacher.email || '—'}</span></div>
              <div className="detail-item"><span className="detail-label">Phone</span><span className="detail-value">{teacher.phone || '—'}</span></div>
              <div className="detail-item"><span className="detail-label">Gender</span><span className="detail-value">{teacher.gender || '—'}</span></div>
              <div className="detail-item"><span className="detail-label">Date of Birth</span><span className="detail-value">{fmtDate(teacher.dateOfBirth)}</span></div>
              <div className="detail-item"><span className="detail-label">Address</span><span className="detail-value">{[teacher.address, teacher.city, teacher.state, teacher.postalCode].filter(Boolean).join(', ') || '—'}</span></div>
            </div>
          </div>
        </div>

        <div className="panel-card col-span-6">
          <div className="panel-header">
            <h2 className="panel-title">Employment &amp; Qualifications</h2>
            <span className="badge badge-primary">{teacher.status}</span>
          </div>
          <div className="panel-body">
            <div className="detail-grid">
              <div className="detail-item"><span className="detail-label">Qualification</span><span className="detail-value">{teacher.qualification || '—'}</span></div>
              <div className="detail-item"><span className="detail-label">Specialization</span><span className="detail-value">{teacher.specialization || '—'}</span></div>
              <div className="detail-item"><span className="detail-label">Experience</span><span className="detail-value">{teacher.experienceYears ? `${teacher.experienceYears} years` : '—'}</span></div>
              <div className="detail-item"><span className="detail-label">Joining Date</span><span className="detail-value">{fmtDate(teacher.joiningDate)}</span></div>
              <div className="detail-item"><span className="detail-label">Employment Type</span><span className="detail-value">{teacher.employmentType || '—'}</span></div>
              {teacher.salary && teacher.salary.amount !== undefined ? (
                <div className="detail-item">
                  <span className="detail-label">Salary</span>
                  <span className="detail-value">
                    {teacher.salary.currency === 'INR' ? '₹' : `${teacher.salary.currency || ''} `}
                    {Number(teacher.salary.amount).toLocaleString('en-IN')} / {teacher.salary.payFrequency || 'Monthly'}
                  </span>
                </div>
              ) : null}
            </div>

            {canManage ? (
              <div className="mt-4" style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                <label className="form-label" htmlFor="tchStatusSel" style={{ margin: 0 }}>Change Status:</label>
                <select id="tchStatusSel" className="filter-select" value={teacher.status} onChange={(e) => handleStatusChange(e.target.value)}>
                  <option value="Active">Active</option>
                  <option value="On Leave">On Leave</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <Modal
        isOpen={archiveOpen}
        title="Archive Staff Member"
        onClose={() => setArchiveOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setArchiveOpen(false)}>Cancel</button>
            <button type="button" className="btn btn-danger" onClick={handleArchive}>Confirm Archive</button>
          </>
        }
      >
        <p>Archive <strong>{fullName}</strong>?</p>
      </Modal>
    </div>
  );
}
