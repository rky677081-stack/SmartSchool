import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { DataTable } from '../components/DataTable';
import { FormField } from '../components/FormField';
import { SchoolScopeBar, useSchoolScope } from '../components/SchoolScopeBar';

function fmtDate(val) {
  if (!val) return '—';
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function AssignmentsPage() {
  const { user } = useAuth();
  const canCreate = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'].includes(user?.role);
  const { schoolId, setSchoolId, withSchoolUrl } = useSchoolScope();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await apiRequest(withSchoolUrl('/assignments?limit=100'));
    setLoading(false);
    setRows(res.data?.data || res.data?.assignments || []);
  }, [withSchoolUrl]);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="part10-scope">
      <section className="greeting-banner">
        <div><h1>Assignments</h1><p className="greeting-summary">Homework and coursework tasks.</p></div>
        {canCreate ? <Link to="/assignments/new" className="btn btn-primary btn-sm">+ Create Assignment</Link> : null}
      </section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      <div className="panel-card">
        <DataTable
          loading={loading}
          rows={rows}
          emptyMessage="No assignments found."
          columns={[
            { key: 'title', label: 'Title', render: (r) => <strong>{r.title}</strong> },
            { key: 'subject', label: 'Subject', render: (r) => r.subjectId?.name || '—' },
            { key: 'class', label: 'Class', render: (r) => r.classId?.name || '—' },
            { key: 'dueDate', label: 'Due Date', render: (r) => fmtDate(r.dueDate) },
            { key: 'status', label: 'Status', render: (r) => <span className="badge badge-info">{r.status || 'published'}</span> },
            {
              key: 'actions',
              label: 'Actions',
              render: (r) => {
                const aid = r.id || r._id;
                return (
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    <Link to={`/assignments/${aid}`} className="btn btn-secondary btn-sm">Open</Link>
                    {canCreate ? <Link to={`/assignments/${aid}/submissions`} className="btn btn-ghost btn-sm">Submissions</Link> : null}
                  </div>
                );
              },
            },
          ]}
        />
      </div>
    </div>
  );
}

export function CreateAssignmentPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { schoolId, setSchoolId, withSchoolUrl, withSchoolBody } = useSchoolScope();
  const [sessions, setSessions] = useState([]);
  const [classes, setClasses] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [form, setForm] = useState({ title: '', description: '', academicSessionId: '', classId: '', subjectId: '', teacherId: '', dueDate: '', maximumMarks: '20' });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([
      apiRequest(withSchoolUrl('/academic-sessions?limit=50')),
      apiRequest(withSchoolUrl('/classes?limit=50')),
      apiRequest(withSchoolUrl('/subjects?limit=50')),
      apiRequest(withSchoolUrl('/teachers?limit=50')),
    ]).then(([ses, cls, sub, tch]) => {
      setSessions(ses.data?.sessions || ses.data?.data || []);
      setClasses(cls.data?.classes || cls.data?.data || []);
      setSubjects(sub.data?.subjects || sub.data?.data || []);
      setTeachers(tch.data?.teachers || tch.data?.data || []);
    });
  }, [withSchoolUrl]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    const res = await apiRequest('/assignments', {
      method: 'POST',
      body: withSchoolBody({ ...form, maximumMarks: Number(form.maximumMarks) }),
    });
    setSaving(false);
    if (res.ok) {
      showToast('Assignment Created', 'Published successfully.', 'success');
      navigate('/assignments');
    } else {
      showToast('Error', res.data?.message || 'Failed to create assignment.', 'error');
    }
  };

  return (
    <div className="part10-scope">
      <section className="greeting-banner">
        <div><h1>Create Assignment</h1><p className="greeting-summary">Assign homework to a class and subject.</p></div>
        <Link to="/assignments" className="btn btn-secondary btn-sm">&larr; Back</Link>
      </section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      <form onSubmit={handleSubmit} className="panel-card">
        <div className="panel-body">
          <div className="bento-grid">
            <div className="col-span-6"><FormField id="asgTitle" label="Title" value={form.title} onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))} required /></div>
            <div className="col-span-3"><FormField id="asgDue" label="Due Date" type="date" value={form.dueDate} onChange={(e) => setForm((p) => ({ ...p, dueDate: e.target.value }))} required /></div>
            <div className="col-span-3"><FormField id="asgMarks" label="Max Marks" type="number" value={form.maximumMarks} onChange={(e) => setForm((p) => ({ ...p, maximumMarks: e.target.value }))} required /></div>
            <div className="col-span-3"><FormField id="asgSes" label="Session" value={form.academicSessionId} onChange={(e) => setForm((p) => ({ ...p, academicSessionId: e.target.value }))} required options={[{ value: '', label: 'Select...' }, ...sessions.map((s) => ({ value: s.id || s._id, label: s.name }))]} /></div>
            <div className="col-span-3"><FormField id="asgCls" label="Class" value={form.classId} onChange={(e) => setForm((p) => ({ ...p, classId: e.target.value }))} required options={[{ value: '', label: 'Select...' }, ...classes.map((c) => ({ value: c.id || c._id, label: c.name }))]} /></div>
            <div className="col-span-3"><FormField id="asgSub" label="Subject" value={form.subjectId} onChange={(e) => setForm((p) => ({ ...p, subjectId: e.target.value }))} required options={[{ value: '', label: 'Select...' }, ...subjects.map((s) => ({ value: s.id || s._id, label: s.name }))]} /></div>
            <div className="col-span-3"><FormField id="asgTch" label="Teacher" value={form.teacherId} onChange={(e) => setForm((p) => ({ ...p, teacherId: e.target.value }))} required options={[{ value: '', label: 'Select...' }, ...teachers.map((t) => ({ value: t.id || t._id, label: t.fullName || `${t.firstName} ${t.lastName}` }))]} /></div>
            <div className="col-span-12">
              <label className="form-label" htmlFor="asgDesc">Description *</label>
              <textarea id="asgDesc" className="form-control" rows={4} value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} required />
            </div>
          </div>
          <div className="mt-3"><button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Creating...' : 'Create Assignment'}</button></div>
        </div>
      </form>
    </div>
  );
}

export function AssignmentDetailsPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const { showToast } = useToast();
  const { withSchoolUrl } = useSchoolScope();
  const [item, setItem] = useState(null);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest(withSchoolUrl(`/assignments/${encodeURIComponent(id)}`)).then((r) => {
      setLoading(false);
      setItem(r.data?.data || r.data?.assignment || null);
    });
  }, [id, withSchoolUrl]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const res = await apiRequest(`/assignments/${encodeURIComponent(id)}/submit`, {
      method: 'POST',
      body: { submissionText: text },
    });
    if (res.ok) { showToast('Submitted', 'Your homework was submitted.', 'success'); setText(''); }
    else showToast('Error', res.data?.message || 'Submission failed.', 'error');
  };

  if (loading) return <div className="panel-card"><div className="panel-body">Loading assignment...</div></div>;
  if (!item) return <div className="error-state-box">Assignment not found.</div>;

  return (
    <div className="part10-scope">
      <section className="greeting-banner">
        <div><h1>{item.title}</h1><p className="greeting-summary">Due {fmtDate(item.dueDate)} &bull; Max Marks: {item.maximumMarks}</p></div>
        <Link to="/assignments" className="btn btn-secondary btn-sm">&larr; Back</Link>
      </section>
      <div className="panel-card mb-3">
        <div className="panel-body"><p>{item.description}</p></div>
      </div>
      {user?.role === 'STUDENT' ? (
        <form onSubmit={handleSubmit} className="panel-card">
          <div className="panel-header"><h2 className="panel-title">Submit Homework</h2></div>
          <div className="panel-body">
            <textarea className="form-control mb-3" rows={4} placeholder="Write your answer or notes..." value={text} onChange={(e) => setText(e.target.value)} required />
            <button type="submit" className="btn btn-primary">Submit</button>
          </div>
        </form>
      ) : null}
    </div>
  );
}

export function AssignmentSubmissionsPage() {
  const { id } = useParams();
  const { showToast } = useToast();
  const { withSchoolUrl } = useSchoolScope();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await apiRequest(withSchoolUrl(`/assignments/${encodeURIComponent(id)}/submissions`));
    setLoading(false);
    setRows(res.data?.data || res.data?.submissions || []);
  }, [id, withSchoolUrl]);

  useEffect(() => { load(); }, [load]);

  const handleReview = async (subId, action) => {
    const res = await apiRequest(withSchoolUrl(`/assignment-submissions/${encodeURIComponent(subId)}/${action}`), {
      method: 'PUT',
      body: { feedback: action === 'review' ? 'Reviewed' : 'Please revise and resubmit.' },
    });
    if (res.ok) { showToast('Updated', `Submission ${action}ed.`, 'success'); load(); }
    else showToast('Error', res.data?.message || 'Action failed.', 'error');
  };

  return (
    <div className="part10-scope">
      <section className="greeting-banner">
        <div><h1>Assignment Submissions</h1><p className="greeting-summary">Review student submissions and return feedback.</p></div>
        <Link to="/assignments" className="btn btn-secondary btn-sm">&larr; Assignments</Link>
      </section>
      <div className="panel-card">
        <DataTable
          loading={loading}
          rows={rows}
          emptyMessage="No student submissions yet."
          columns={[
            { key: 'student', label: 'Student', render: (r) => r.studentId ? `${r.studentId.firstName || ''} ${r.studentId.lastName || ''}`.trim() : '—' },
            { key: 'submittedAt', label: 'Submitted', render: (r) => fmtDate(r.submittedAt) },
            { key: 'status', label: 'Status', render: (r) => <span className="badge badge-info">{r.status}</span> },
            { key: 'marks', label: 'Marks', render: (r) => r.marks ?? '—' },
            {
              key: 'actions',
              label: 'Actions',
              render: (r) => (
                <div style={{ display: 'flex', gap: '0.35rem' }}>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => handleReview(r.id || r._id, 'review')}>Mark Reviewed</button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleReview(r.id || r._id, 'return')}>Return</button>
                </div>
              ),
            },
          ]}
        />
      </div>
    </div>
  );
}
