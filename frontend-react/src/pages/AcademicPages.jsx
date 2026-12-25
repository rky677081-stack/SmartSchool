import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../api/client';
import { useToast } from '../context/ToastContext';
import { DataTable } from '../components/DataTable';
import { FormField } from '../components/FormField';
import { Modal } from '../components/Modal';
import { SchoolScopeBar, useSchoolScope } from '../components/SchoolScopeBar';
import { SubNavTabs } from '../components/SubNavTabs';

const ACADEMIC_TABS = [
  { to: '/academic', label: 'Overview' },
  { to: '/academic/sessions', label: 'Sessions' },
  { to: '/academic/classes', label: 'Classes' },
  { to: '/academic/sections', label: 'Sections' },
  { to: '/academic/subjects', label: 'Subjects' },
  { to: '/academic/teacher-assignments', label: 'Teacher Assignments' },
];

function fmtDate(val) {
  if (!val) return '—';
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function AcademicOverviewPage() {
  const { isAdmin, schoolId, setSchoolId, withSchoolUrl } = useSchoolScope();
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const res = await apiRequest(withSchoolUrl('/academic/stats'));
    setLoading(false);
    if (!res.ok) {
      setError(res.data?.message || 'Failed to load academic statistics.');
      return;
    }
    setStats(res.data?.stats || null);
  }, [withSchoolUrl]);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="academic-scope">
      <section className="greeting-banner">
        <div>
          <h1>Academics</h1>
          <p className="greeting-summary">
            {stats?.currentSession ? `Current session: ${stats.currentSession.name}` : 'Manage academic sessions, classes, sections, subjects, and allocations.'}
          </p>
        </div>
      </section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      <SubNavTabs tabs={ACADEMIC_TABS} />
      {error ? <div className="error-state-box" role="alert"><span>{error}</span></div> : null}

      <section className="stats-grid is-four-col">
        <article className="stat-card"><span className="stat-label">Academic Sessions</span><p className="stat-value">{loading ? '...' : stats?.totalSessions ?? 0}</p></article>
        <article className="stat-card"><span className="stat-label">Classes</span><p className="stat-value">{loading ? '...' : stats?.totalClasses ?? 0}</p></article>
        <article className="stat-card"><span className="stat-label">Sections</span><p className="stat-value">{loading ? '...' : stats?.totalSections ?? 0}</p></article>
        <article className="stat-card"><span className="stat-label">Subjects</span><p className="stat-value">{loading ? '...' : stats?.totalSubjects ?? 0}</p></article>
      </section>

      <section className="panel-card">
        <div className="panel-header">
          <h2 className="panel-title">Enrollment by Class</h2>
          <span className="text-muted" style={{ fontSize: '0.82rem' }}>{isAdmin ? `${stats?.totalAssignments ?? 0} active teacher assignments` : ''}</span>
        </div>
        <DataTable
          columns={[
            { key: 'className', label: 'Class', render: (r) => r.className || 'Unassigned' },
            { key: 'count', label: 'Students' },
          ]}
          rows={stats?.enrollmentByClass || []}
          rowKey={(r, i) => r.className || i}
          loading={loading}
          emptyMessage="No student enrollment records yet."
        />
      </section>
    </div>
  );
}

export function AcademicSessionsPage() {
  const { showToast } = useToast();
  const { isAdmin, schoolId, setSchoolId, withSchoolUrl, withSchoolBody } = useSchoolScope();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ name: '', startDate: '', endDate: '', status: 'upcoming' });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const res = await apiRequest(withSchoolUrl('/academic-sessions?limit=100'));
    setLoading(false);
    if (!res.ok) { setError(res.data?.message || 'Failed to load sessions.'); return; }
    setRows(res.data?.sessions || res.data?.data || []);
  }, [withSchoolUrl]);

  useEffect(() => { load(); }, [load]);

  const handleCreate = async (e) => {
    e.preventDefault();
    const res = await apiRequest('/academic-sessions', { method: 'POST', body: withSchoolBody(form) });
    if (res.ok) {
      showToast('Session Created', res.data?.message || 'Academic session created.', 'success');
      setModalOpen(false);
      setForm({ name: '', startDate: '', endDate: '', status: 'upcoming' });
      load();
    } else {
      showToast('Error', res.data?.message || 'Failed to create session.', 'error');
    }
  };

  const handleAction = async (id, action) => {
    const res = await apiRequest(withSchoolUrl(`/academic-sessions/${encodeURIComponent(id)}/${action}`), { method: 'PATCH' });
    if (res.ok) { showToast('Updated', res.data?.message || `Session ${action}d.`, 'success'); load(); }
    else showToast('Error', res.data?.message || 'Action failed.', 'error');
  };

  return (
    <div className="academic-scope">
      <section className="greeting-banner">
        <div><h1>Academic Sessions</h1><p className="greeting-summary">Create, activate, and close academic years.</p></div>
        {isAdmin ? <button type="button" className="btn btn-primary btn-sm" onClick={() => setModalOpen(true)}>+ New Session</button> : null}
      </section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      <SubNavTabs tabs={ACADEMIC_TABS} />
      {error ? <div className="error-state-box" role="alert"><span>{error}</span></div> : null}
      <div className="panel-card">
        <DataTable
          loading={loading}
          rows={rows}
          emptyMessage="No academic sessions found."
          columns={[
            { key: 'name', label: 'Session', render: (r) => <strong>{r.name} {r.isCurrent ? <span className="badge badge-success">Current</span> : null}</strong> },
            { key: 'startDate', label: 'Start Date', render: (r) => fmtDate(r.startDate) },
            { key: 'endDate', label: 'End Date', render: (r) => fmtDate(r.endDate) },
            { key: 'status', label: 'Status', render: (r) => <span className="badge badge-neutral">{r.status}</span> },
            {
              key: 'actions',
              label: 'Actions',
              render: (r) => (isAdmin ? (
                <div style={{ display: 'flex', gap: '0.4rem' }}>
                  {r.status !== 'active' ? <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleAction(r.id || r._id, 'activate')}>Activate</button> : null}
                  {r.status !== 'completed' ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleAction(r.id || r._id, 'close')}>Close</button> : null}
                </div>
              ) : '—'),
            },
          ]}
        />
      </div>
      <Modal
        isOpen={modalOpen}
        title="New Academic Session"
        onClose={() => setModalOpen(false)}
        footer={<><button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button><button type="submit" form="newSessionForm" className="btn btn-primary">Create</button></>}
      >
        <form id="newSessionForm" onSubmit={handleCreate}>
          <FormField id="asName" label="Session Name" placeholder="2026-2027" value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} required />
          <FormField id="asStart" label="Start Date" type="date" value={form.startDate} onChange={(e) => setForm((p) => ({ ...p, startDate: e.target.value }))} required />
          <FormField id="asEnd" label="End Date" type="date" value={form.endDate} onChange={(e) => setForm((p) => ({ ...p, endDate: e.target.value }))} required />
        </form>
      </Modal>
    </div>
  );
}

export function ClassesPage() {
  const { showToast } = useToast();
  const { isAdmin, schoolId, setSchoolId, withSchoolUrl, withSchoolBody } = useSchoolScope();
  const [rows, setRows] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ name: '', numericLevel: '1', academicSessionId: '', capacity: '40' });

  const load = useCallback(async () => {
    setLoading(true);
    const [clsR, sesR] = await Promise.all([
      apiRequest(withSchoolUrl('/classes?limit=100')),
      apiRequest(withSchoolUrl('/academic-sessions?limit=100')),
    ]);
    setLoading(false);
    setRows(clsR.data?.classes || clsR.data?.data || []);
    setSessions(sesR.data?.sessions || sesR.data?.data || []);
  }, [withSchoolUrl]);

  useEffect(() => { load(); }, [load]);

  const handleCreate = async (e) => {
    e.preventDefault();
    const res = await apiRequest('/classes', {
      method: 'POST',
      body: withSchoolBody({ ...form, numericLevel: Number(form.numericLevel), capacity: Number(form.capacity) }),
    });
    if (res.ok) { showToast('Class Created', res.data?.message || 'Saved.', 'success'); setModalOpen(false); load(); }
    else showToast('Error', res.data?.message || 'Could not create class.', 'error');
  };

  return (
    <div className="academic-scope">
      <section className="greeting-banner">
        <div><h1>Classes</h1><p className="greeting-summary">Grade levels linked to academic sessions.</p></div>
        {isAdmin ? <button type="button" className="btn btn-primary btn-sm" onClick={() => setModalOpen(true)}>+ Add Class</button> : null}
      </section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      <SubNavTabs tabs={ACADEMIC_TABS} />
      <div className="panel-card">
        <DataTable
          loading={loading}
          rows={rows}
          emptyMessage="No classes created yet."
          columns={[
            { key: 'name', label: 'Class Name', render: (r) => <strong>{r.name}</strong> },
            { key: 'numericLevel', label: 'Level' },
            { key: 'capacity', label: 'Capacity' },
            { key: 'academicSessionId', label: 'Session', render: (r) => r.academicSessionId?.name || '—' },
            { key: 'status', label: 'Status', render: (r) => <span className="badge badge-success">{r.status || 'active'}</span> },
          ]}
        />
      </div>
      <Modal
        isOpen={modalOpen}
        title="Add Class"
        onClose={() => setModalOpen(false)}
        footer={<><button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button><button type="submit" form="newClassForm" className="btn btn-primary">Create</button></>}
      >
        <form id="newClassForm" onSubmit={handleCreate}>
          <FormField id="clName" label="Class Name" placeholder="Grade 1" value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} required />
          <FormField id="clLevel" label="Numeric Level" type="number" value={form.numericLevel} onChange={(e) => setForm((p) => ({ ...p, numericLevel: e.target.value }))} required />
          <FormField id="clCap" label="Capacity" type="number" value={form.capacity} onChange={(e) => setForm((p) => ({ ...p, capacity: e.target.value }))} required />
          <FormField
            id="clSes"
            label="Academic Session"
            value={form.academicSessionId}
            onChange={(e) => setForm((p) => ({ ...p, academicSessionId: e.target.value }))}
            required
            options={[{ value: '', label: 'Select session...' }, ...sessions.map((s) => ({ value: s.id || s._id, label: s.name }))]}
          />
        </form>
      </Modal>
    </div>
  );
}

export function SectionsPage() {
  const { showToast } = useToast();
  const { isAdmin, schoolId, setSchoolId, withSchoolUrl, withSchoolBody } = useSchoolScope();
  const [rows, setRows] = useState([]);
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ name: '', classId: '', capacity: '40' });

  const load = useCallback(async () => {
    setLoading(true);
    const [secR, clsR] = await Promise.all([
      apiRequest(withSchoolUrl('/sections?limit=100')),
      apiRequest(withSchoolUrl('/classes?limit=100')),
    ]);
    setLoading(false);
    setRows(secR.data?.sections || secR.data?.data || []);
    setClasses(clsR.data?.classes || clsR.data?.data || []);
  }, [withSchoolUrl]);

  useEffect(() => { load(); }, [load]);

  const handleCreate = async (e) => {
    e.preventDefault();
    const res = await apiRequest('/sections', { method: 'POST', body: withSchoolBody({ ...form, capacity: Number(form.capacity) }) });
    if (res.ok) { showToast('Section Created', res.data?.message || 'Saved.', 'success'); setModalOpen(false); load(); }
    else showToast('Error', res.data?.message || 'Failed to create section.', 'error');
  };

  return (
    <div className="academic-scope">
      <section className="greeting-banner">
        <div><h1>Sections</h1><p className="greeting-summary">Manage class sections (A, B, C, etc.).</p></div>
        {isAdmin ? <button type="button" className="btn btn-primary btn-sm" onClick={() => setModalOpen(true)}>+ Add Section</button> : null}
      </section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      <SubNavTabs tabs={ACADEMIC_TABS} />
      <div className="panel-card">
        <DataTable
          loading={loading}
          rows={rows}
          emptyMessage="No sections created yet."
          columns={[
            { key: 'name', label: 'Section', render: (r) => <strong>{r.name}</strong> },
            { key: 'classId', label: 'Class', render: (r) => r.classId?.name || '—' },
            { key: 'capacity', label: 'Capacity' },
            { key: 'status', label: 'Status', render: (r) => <span className="badge badge-success">{r.status || 'active'}</span> },
          ]}
        />
      </div>
      <Modal
        isOpen={modalOpen}
        title="Add Section"
        onClose={() => setModalOpen(false)}
        footer={<><button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button><button type="submit" form="newSecForm" className="btn btn-primary">Create</button></>}
      >
        <form id="newSecForm" onSubmit={handleCreate}>
          <FormField id="secName" label="Section Name" placeholder="A" value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} required />
          <FormField id="secClass" label="Class" value={form.classId} onChange={(e) => setForm((p) => ({ ...p, classId: e.target.value }))} required options={[{ value: '', label: 'Select class...' }, ...classes.map((c) => ({ value: c.id || c._id, label: c.name }))]} />
          <FormField id="secCap" label="Capacity" type="number" value={form.capacity} onChange={(e) => setForm((p) => ({ ...p, capacity: e.target.value }))} required />
        </form>
      </Modal>
    </div>
  );
}

export function SubjectsPage() {
  const { showToast } = useToast();
  const { isAdmin, schoolId, setSchoolId, withSchoolUrl, withSchoolBody } = useSchoolScope();
  const [rows, setRows] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ name: '', code: '', subjectType: 'compulsory', maximumMarks: '100', passingMarks: '33', academicSessionId: '' });

  const load = useCallback(async () => {
    setLoading(true);
    const [subR, sesR] = await Promise.all([
      apiRequest(withSchoolUrl('/subjects?limit=100')),
      apiRequest(withSchoolUrl('/academic-sessions?limit=100')),
    ]);
    setLoading(false);
    setRows(subR.data?.subjects || subR.data?.data || []);
    setSessions(sesR.data?.sessions || sesR.data?.data || []);
  }, [withSchoolUrl]);

  useEffect(() => { load(); }, [load]);

  const handleCreate = async (e) => {
    e.preventDefault();
    const res = await apiRequest('/subjects', {
      method: 'POST',
      body: withSchoolBody({ ...form, maximumMarks: Number(form.maximumMarks), passingMarks: Number(form.passingMarks) }),
    });
    if (res.ok) { showToast('Subject Created', res.data?.message || 'Saved.', 'success'); setModalOpen(false); load(); }
    else showToast('Error', res.data?.message || 'Could not create subject.', 'error');
  };

  return (
    <div className="academic-scope">
      <section className="greeting-banner">
        <div><h1>Subjects</h1><p className="greeting-summary">Compulsory, optional, and elective subjects.</p></div>
        {isAdmin ? <button type="button" className="btn btn-primary btn-sm" onClick={() => setModalOpen(true)}>+ Add Subject</button> : null}
      </section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      <SubNavTabs tabs={ACADEMIC_TABS} />
      <div className="panel-card">
        <DataTable
          loading={loading}
          rows={rows}
          emptyMessage="No subjects added yet."
          columns={[
            { key: 'name', label: 'Subject', render: (r) => <strong>{r.name}</strong> },
            { key: 'code', label: 'Code' },
            { key: 'subjectType', label: 'Type' },
            { key: 'marks', label: 'Marks (Pass / Max)', render: (r) => `${r.passingMarks} / ${r.maximumMarks}` },
            { key: 'status', label: 'Status', render: (r) => <span className="badge badge-success">{r.status || 'active'}</span> },
          ]}
        />
      </div>
      <Modal
        isOpen={modalOpen}
        title="Add Subject"
        onClose={() => setModalOpen(false)}
        footer={<><button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button><button type="submit" form="newSubForm" className="btn btn-primary">Create</button></>}
      >
        <form id="newSubForm" onSubmit={handleCreate}>
          <FormField id="sbName" label="Subject Name" value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} required />
          <FormField id="sbCode" label="Code" placeholder="MATH-101" value={form.code} onChange={(e) => setForm((p) => ({ ...p, code: e.target.value }))} required />
          <FormField id="sbType" label="Type" value={form.subjectType} onChange={(e) => setForm((p) => ({ ...p, subjectType: e.target.value }))} options={[{ value: 'compulsory', label: 'Compulsory' }, { value: 'optional', label: 'Optional' }, { value: 'elective', label: 'Elective' }]} />
          <FormField id="sbMax" label="Max Marks" type="number" value={form.maximumMarks} onChange={(e) => setForm((p) => ({ ...p, maximumMarks: e.target.value }))} required />
          <FormField id="sbPass" label="Passing Marks" type="number" value={form.passingMarks} onChange={(e) => setForm((p) => ({ ...p, passingMarks: e.target.value }))} required />
          <FormField id="sbSes" label="Academic Session" value={form.academicSessionId} onChange={(e) => setForm((p) => ({ ...p, academicSessionId: e.target.value }))} required options={[{ value: '', label: 'Select session...' }, ...sessions.map((s) => ({ value: s.id || s._id, label: s.name }))]} />
        </form>
      </Modal>
    </div>
  );
}

export function TeacherAssignmentsPage() {
  const { showToast } = useToast();
  const { isAdmin, schoolId, setSchoolId, withSchoolUrl } = useSchoolScope();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await apiRequest(withSchoolUrl('/teacher-assignments?limit=100'));
    setLoading(false);
    setRows(res.data?.assignments || res.data?.data || []);
  }, [withSchoolUrl]);

  useEffect(() => { load(); }, [load]);

  const handleDelete = async (id) => {
    const res = await apiRequest(withSchoolUrl(`/teacher-assignments/${encodeURIComponent(id)}`), { method: 'DELETE' });
    if (res.ok) { showToast('Removed', 'Assignment deleted.', 'success'); load(); }
    else showToast('Error', res.data?.message || 'Failed to remove.', 'error');
  };

  return (
    <div className="academic-scope">
      <section className="greeting-banner">
        <div><h1>Teacher Assignments</h1><p className="greeting-summary">View and manage subject/class teacher allocations.</p></div>
      </section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      <SubNavTabs tabs={ACADEMIC_TABS} />
      <div className="panel-card">
        <DataTable
          loading={loading}
          rows={rows}
          emptyMessage="No teacher assignments found."
          columns={[
            { key: 'teacher', label: 'Teacher', render: (r) => r.teacherId ? `${r.teacherId.firstName || ''} ${r.teacherId.lastName || ''}`.trim() : '—' },
            { key: 'class', label: 'Class', render: (r) => r.classId?.name || '—' },
            { key: 'section', label: 'Section', render: (r) => r.sectionId?.name || '—' },
            { key: 'subject', label: 'Subject', render: (r) => r.subjectId?.name || '—' },
            { key: 'role', label: 'Class Teacher', render: (r) => r.isClassTeacher ? <span className="badge badge-success">Yes</span> : 'No' },
            { key: 'actions', label: 'Actions', render: (r) => (isAdmin ? <button type="button" className="btn btn-ghost btn-sm text-danger" onClick={() => handleDelete(r.id || r._id)}>Remove</button> : '—') },
          ]}
        />
      </div>
    </div>
  );
}
