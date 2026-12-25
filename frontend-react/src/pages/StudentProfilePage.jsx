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

export function StudentProfilePage() {
  const { id } = useParams();
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const canManage = user?.role === ROLES.SUPER_ADMIN || user?.role === ROLES.SCHOOL_ADMIN;

  const [student, setStudent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);

  const loadStudent = useCallback(async () => {
    setLoading(true);
    setError('');
    const res = await apiRequest(`/students/${encodeURIComponent(id)}`);
    setLoading(false);
    if (!res.ok || !res.data?.student) {
      setError(res.data?.message || 'Student profile not found.');
      return;
    }
    setStudent(res.data.student);
  }, [id]);

  useEffect(() => {
    loadStudent();
  }, [loadStudent]);

  const handleStatusChange = async (newStatus) => {
    const res = await apiRequest(`/students/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: { status: newStatus },
    });
    if (res.ok) {
      showToast('Status Updated', `Student status set to ${newStatus}.`, 'success');
      loadStudent();
    } else {
      showToast('Update Failed', res.data?.message || 'Could not update status.', 'error');
    }
  };

  const handleDelete = async () => {
    setDeleteOpen(false);
    const res = await apiRequest(`/students/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) {
      showToast('Student Archived', 'Student record soft-deleted.', 'success');
      navigate('/students');
    } else {
      showToast('Delete Failed', res.data?.message || 'Could not delete student.', 'error');
    }
  };

  if (loading) return <div className="panel-card"><div className="panel-body">Loading student profile...</div></div>;
  if (error || !student) {
    return (
      <div className="error-state-box" role="alert">
        <span>{error || 'Student not found.'}</span>
        <Link to="/students" className="btn btn-secondary btn-sm">Back to Students</Link>
      </div>
    );
  }

  const fullName = student.fullName || [student.firstName, student.middleName, student.lastName].filter(Boolean).join(' ');

  return (
    <div className="students-scope">
      <section className="greeting-banner">
        <div>
          <h1>{fullName}</h1>
          <p className="greeting-summary">
            Admission #{student.admissionNumber} &bull; {student.classId} {student.sectionId ? `Section ${student.sectionId}` : ''} &bull; {student.academicSession}
          </p>
        </div>
        <div className="greeting-actions">
          <Link to="/students" className="btn btn-secondary btn-sm">&larr; Students</Link>
          {canManage ? (
            <>
              <Link to={`/students/${id}/edit`} className="btn btn-primary btn-sm">Edit</Link>
              <button type="button" className="btn btn-danger btn-sm" onClick={() => setDeleteOpen(true)}>Delete</button>
            </>
          ) : null}
        </div>
      </section>

      <div className="bento-grid">
        <div className="panel-card col-span-6">
          <div className="panel-header"><h2 className="panel-title">Personal Details</h2></div>
          <div className="panel-body">
            <div className="detail-grid">
              <div className="detail-item"><span className="detail-label">Date of Birth</span><span className="detail-value">{fmtDate(student.dateOfBirth)}</span></div>
              <div className="detail-item"><span className="detail-label">Gender</span><span className="detail-value">{student.gender || '—'}</span></div>
              <div className="detail-item"><span className="detail-label">Blood Group</span><span className="detail-value">{student.bloodGroup || '—'}</span></div>
              <div className="detail-item"><span className="detail-label">Email</span><span className="detail-value">{student.email || '—'}</span></div>
              <div className="detail-item"><span className="detail-label">Phone</span><span className="detail-value">{student.phone || '—'}</span></div>
              <div className="detail-item"><span className="detail-label">Address</span><span className="detail-value">{[student.address, student.city, student.state, student.postalCode].filter(Boolean).join(', ') || '—'}</span></div>
            </div>
          </div>
        </div>

        <div className="panel-card col-span-6">
          <div className="panel-header">
            <h2 className="panel-title">Academic &amp; Guardian</h2>
            <span className="badge badge-primary">{student.status}</span>
          </div>
          <div className="panel-body">
            <div className="detail-grid">
              <div className="detail-item"><span className="detail-label">Parent / Guardian</span><span className="detail-value">{student.parentName || '—'}</span></div>
              <div className="detail-item"><span className="detail-label">Relationship</span><span className="detail-value">{student.guardianRelationship || '—'}</span></div>
              <div className="detail-item"><span className="detail-label">Parent Email</span><span className="detail-value">{student.parentEmail || '—'}</span></div>
              <div className="detail-item"><span className="detail-label">Parent Phone</span><span className="detail-value">{student.parentPhone || '—'}</span></div>
              <div className="detail-item"><span className="detail-label">Roll Number</span><span className="detail-value">{student.rollNumber || '—'}</span></div>
              <div className="detail-item"><span className="detail-label">Admission Date</span><span className="detail-value">{fmtDate(student.admissionDate)}</span></div>
            </div>

            {canManage ? (
              <div className="mt-4" style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                <label className="form-label" htmlFor="stuStatusSel" style={{ margin: 0 }}>Change Status:</label>
                <select
                  id="stuStatusSel"
                  className="filter-select"
                  value={student.status}
                  onChange={(e) => handleStatusChange(e.target.value)}
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                  <option value="Transferred">Transferred</option>
                  <option value="Graduated">Graduated</option>
                  <option value="Suspended">Suspended</option>
                </select>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <Modal
        isOpen={deleteOpen}
        title="Soft-Delete Student"
        onClose={() => setDeleteOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setDeleteOpen(false)}>Cancel</button>
            <button type="button" className="btn btn-danger" onClick={handleDelete}>Confirm Delete</button>
          </>
        }
      >
        <p>Archive student <strong>{fullName}</strong>?</p>
      </Modal>
    </div>
  );
}
