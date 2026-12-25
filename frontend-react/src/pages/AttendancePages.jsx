import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../api/client';
import { useToast } from '../context/ToastContext';
import { DataTable } from '../components/DataTable';
import { FormField } from '../components/FormField';
import { Modal } from '../components/Modal';
import { SchoolScopeBar, useSchoolScope } from '../components/SchoolScopeBar';
import { SubNavTabs } from '../components/SubNavTabs';

const ATT_TABS = [
  { to: '/attendance', label: 'Student Attendance' },
  { to: '/attendance/teachers', label: 'Teacher Attendance' },
  { to: '/leaves', label: 'Leave Management' },
  { to: '/attendance/reports', label: 'Reports' },
];

const fmtDate = (v) => (v ? new Date(v).toLocaleDateString('en-IN') : '—');
const todayIso = () => new Date().toISOString().slice(0, 10);

export function StudentAttendancePage() {
  const { showToast } = useToast();
  const { schoolId, setSchoolId, withSchoolUrl, withSchoolBody } = useSchoolScope();
  const [sessions, setSessions] = useState([]);
  const [classes, setClasses] = useState([]);
  const [sections, setSections] = useState([]);
  const [academicSessionId, setAcademicSessionId] = useState('');
  const [classId, setClassId] = useState('');
  const [sectionId, setSectionId] = useState('');
  const [date, setDate] = useState(todayIso());
  const [students, setStudents] = useState([]);
  const [marks, setMarks] = useState({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([
      apiRequest(withSchoolUrl('/academic-sessions?limit=50')),
      apiRequest(withSchoolUrl('/classes?limit=50')),
    ]).then(([sR, cR]) => {
      const sesList = sR.data?.sessions || sR.data?.data || [];
      const clsList = cR.data?.classes || cR.data?.data || [];
      setSessions(sesList);
      setClasses(clsList);
      const cur = sesList.find((s) => s.isCurrent) || sesList[0];
      if (cur && !academicSessionId) setAcademicSessionId(cur.id || cur._id);
    });
  }, [withSchoolUrl, academicSessionId]);

  useEffect(() => {
    if (!classId) { setSections([]); return; }
    apiRequest(withSchoolUrl(`/sections?classId=${encodeURIComponent(classId)}&limit=50`)).then((r) => {
      setSections(r.data?.sections || r.data?.data || []);
    });
  }, [classId, withSchoolUrl]);

  const loadRoster = async () => {
    if (!classId) { showToast('Select class', 'Choose a class first.', 'warning'); return; }
    setLoading(true);
    const res = await apiRequest(withSchoolUrl(`/students?classRef=${encodeURIComponent(classId)}&limit=100`));
    setLoading(false);
    const list = res.data?.students || [];
    setStudents(list);
    const init = {};
    list.forEach((s) => { init[s.id || s._id] = 'present'; });
    setMarks(init);
  };

  const markAllPresent = () => {
    const next = {};
    students.forEach((s) => { next[s.id || s._id] = 'present'; });
    setMarks(next);
  };

  const handleSubmit = async () => {
    if (!students.length || !academicSessionId || !classId || !sectionId) {
      showToast('Incomplete', 'Select session, class, section, and load students first.', 'warning');
      return;
    }
    setSaving(true);
    const records = students.map((s) => ({
      studentId: s.id || s._id,
      status: marks[s.id || s._id] || 'present',
    }));
    const res = await apiRequest('/student-attendance/bulk', {
      method: 'POST',
      body: withSchoolBody({ academicSessionId, classId, sectionId, date, records }),
    });
    setSaving(false);
    if (res.ok) showToast('Saved', res.data?.message || 'Attendance marked.', 'success');
    else showToast('Error', res.data?.message || 'Could not save attendance.', 'error');
  };

  return (
    <div className="attendance-scope">
      <section className="greeting-banner"><div><h1>Student Attendance</h1><p className="greeting-summary">Mark daily attendance by class and section.</p></div></section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      <SubNavTabs tabs={ATT_TABS} />
      <div className="panel-card mb-3">
        <div className="panel-body" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', alignItems: 'end' }}>
          <div style={{ minWidth: '150px' }}><FormField id="saSes" label="Session" value={academicSessionId} onChange={(e) => setAcademicSessionId(e.target.value)} options={[{ value: '', label: 'Select...' }, ...sessions.map((s) => ({ value: s.id || s._id, label: s.name }))]} /></div>
          <div style={{ minWidth: '150px' }}><FormField id="saCls" label="Class" value={classId} onChange={(e) => setClassId(e.target.value)} options={[{ value: '', label: 'Select...' }, ...classes.map((c) => ({ value: c.id || c._id, label: c.name }))]} /></div>
          <div style={{ minWidth: '130px' }}><FormField id="saSec" label="Section" value={sectionId} onChange={(e) => setSectionId(e.target.value)} options={[{ value: '', label: 'Select...' }, ...sections.map((s) => ({ value: s.id || s._id, label: s.name }))]} /></div>
          <div style={{ minWidth: '150px' }}><FormField id="saDate" label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div className="form-group"><button type="button" className="btn btn-primary" onClick={loadRoster}>Load Students</button></div>
        </div>
      </div>

      <div className="panel-card">
        <div className="panel-header">
          <h2 className="panel-title">Roster ({students.length})</h2>
          <div style={{ display: 'flex', gap: '0.45rem' }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={markAllPresent} disabled={!students.length}>Mark All Present</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={handleSubmit} disabled={!students.length || saving}>{saving ? 'Saving...' : 'Submit Attendance'}</button>
          </div>
        </div>
        <DataTable
          loading={loading}
          rows={students}
          emptyMessage="Choose class and click Load Students."
          columns={[
            { key: 'name', label: 'Student', render: (s) => <strong>{s.fullName || `${s.firstName} ${s.lastName}`}</strong> },
            { key: 'admissionNumber', label: 'Admission #' },
            {
              key: 'status',
              label: 'Attendance',
              render: (s) => {
                const sid = s.id || s._id;
                return (
                  <select className="filter-select" value={marks[sid] || 'present'} onChange={(e) => setMarks((p) => ({ ...p, [sid]: e.target.value }))}>
                    <option value="present">Present</option>
                    <option value="absent">Absent</option>
                    <option value="late">Late</option>
                    <option value="leave">Leave</option>
                  </select>
                );
              },
            },
          ]}
        />
      </div>
    </div>
  );
}

export function TeacherAttendancePage() {
  const { showToast } = useToast();
  const { schoolId, setSchoolId, withSchoolUrl, withSchoolBody } = useSchoolScope();
  const [date, setDate] = useState(todayIso());
  const [teachers, setTeachers] = useState([]);
  const [marks, setMarks] = useState({});
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await apiRequest(withSchoolUrl('/teachers?limit=100'));
    setLoading(false);
    const list = res.data?.teachers || [];
    setTeachers(list);
    const next = {};
    list.forEach((t) => { next[t.id || t._id] = 'present'; });
    setMarks(next);
  }, [withSchoolUrl]);

  useEffect(() => { load(); }, [load]);

  const submit = async () => {
    const records = teachers.map((t) => ({ teacherId: t.id || t._id, status: marks[t.id || t._id] || 'present' }));
    const res = await apiRequest('/teacher-attendance/bulk', { method: 'POST', body: withSchoolBody({ date, records }) });
    if (res.ok) showToast('Saved', res.data?.message || 'Teacher attendance saved.', 'success');
    else showToast('Error', res.data?.message || 'Failed to save.', 'error');
  };

  return (
    <div className="attendance-scope">
      <section className="greeting-banner"><div><h1>Teacher Attendance</h1><p className="greeting-summary">Record daily faculty attendance.</p></div></section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      <SubNavTabs tabs={ATT_TABS} />
      <div className="panel-card">
        <div className="panel-header">
          <input type="date" className="filter-input" style={{ maxWidth: '180px' }} value={date} onChange={(e) => setDate(e.target.value)} />
          <button type="button" className="btn btn-primary btn-sm" onClick={submit} disabled={!teachers.length}>Submit Attendance</button>
        </div>
        <DataTable
          loading={loading}
          rows={teachers}
          emptyMessage="No teachers found."
          columns={[
            { key: 'name', label: 'Staff Member', render: (t) => <strong>{t.fullName || `${t.firstName} ${t.lastName}`}</strong> },
            { key: 'employeeId', label: 'Employee ID' },
            { key: 'designation', label: 'Designation' },
            {
              key: 'status',
              label: 'Status',
              render: (t) => {
                const tid = t.id || t._id;
                return (
                  <select className="filter-select" value={marks[tid] || 'present'} onChange={(e) => setMarks((p) => ({ ...p, [tid]: e.target.value }))}>
                    <option value="present">Present</option>
                    <option value="absent">Absent</option>
                    <option value="late">Late</option>
                    <option value="leave">Leave</option>
                  </select>
                );
              },
            },
          ]}
        />
      </div>
    </div>
  );
}

export function LeaveManagementPage() {
  const { showToast } = useToast();
  const { isAdmin, schoolId, setSchoolId, withSchoolUrl, withSchoolBody } = useSchoolScope();
  const [leaves, setLeaves] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ applicantType: 'student', applicantId: '', leaveType: 'sick', startDate: todayIso(), endDate: todayIso(), reason: '' });

  const load = useCallback(async () => {
    setLoading(true);
    const res = await apiRequest(withSchoolUrl('/leaves?limit=100'));
    setLoading(false);
    setLeaves(res.data?.leaves || []);
  }, [withSchoolUrl]);

  useEffect(() => { load(); }, [load]);

  const act = async (id, action) => {
    const res = await apiRequest(withSchoolUrl(`/leaves/${encodeURIComponent(id)}/${action}`), {
      method: 'PATCH',
      body: { reviewRemarks: action === 'approve' ? 'Approved' : 'Declined' },
    });
    if (res.ok) { showToast('Updated', `Leave ${action}d.`, 'success'); load(); }
    else showToast('Error', res.data?.message || 'Action failed.', 'error');
  };

  const applyLeave = async (e) => {
    e.preventDefault();
    const res = await apiRequest('/leaves', { method: 'POST', body: withSchoolBody(form) });
    if (res.ok) { showToast('Submitted', 'Leave request submitted.', 'success'); setModalOpen(false); load(); }
    else showToast('Error', res.data?.message || 'Could not submit leave.', 'error');
  };

  return (
    <div className="attendance-scope">
      <section className="greeting-banner">
        <div><h1>Leave Management</h1><p className="greeting-summary">Review and submit student/teacher leave requests.</p></div>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setModalOpen(true)}>+ Apply Leave</button>
      </section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      <SubNavTabs tabs={ATT_TABS} />
      <div className="panel-card">
        <DataTable
          loading={loading}
          rows={leaves}
          emptyMessage="No leave requests found."
          columns={[
            { key: 'applicant', label: 'Applicant', render: (l) => l.applicantId ? `${l.applicantId.firstName || ''} ${l.applicantId.lastName || ''}`.trim() : l.applicantType },
            { key: 'leaveType', label: 'Type' },
            { key: 'dates', label: 'Dates', render: (l) => `${fmtDate(l.startDate)} – ${fmtDate(l.endDate)}` },
            { key: 'reason', label: 'Reason', render: (l) => String(l.reason || '').slice(0, 60) },
            { key: 'status', label: 'Status', render: (l) => <span className={`badge badge-${l.status === 'approved' ? 'success' : l.status === 'rejected' ? 'danger' : 'warning'}`}>{l.status}</span> },
            {
              key: 'actions',
              label: 'Actions',
              render: (l) => (isAdmin && l.status === 'pending' ? (
                <div style={{ display: 'flex', gap: '0.35rem' }}>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => act(l.id || l._id, 'approve')}>Approve</button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => act(l.id || l._id, 'reject')}>Reject</button>
                </div>
              ) : '—'),
            },
          ]}
        />
      </div>
      <Modal isOpen={modalOpen} title="Apply for Leave" onClose={() => setModalOpen(false)} footer={<><button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button><button type="submit" form="leaveForm" className="btn btn-primary">Submit</button></>}>
        <form id="leaveForm" onSubmit={applyLeave}>
          <FormField id="lvType" label="Applicant Type" value={form.applicantType} onChange={(e) => setForm((p) => ({ ...p, applicantType: e.target.value }))} options={[{ value: 'student', label: 'Student' }, { value: 'teacher', label: 'Teacher' }]} />
          <FormField id="lvCat" label="Leave Type" value={form.leaveType} onChange={(e) => setForm((p) => ({ ...p, leaveType: e.target.value }))} options={['sick', 'casual', 'emergency', 'personal', 'other'].map((v) => ({ value: v, label: v }))} />
          <FormField id="lvStart" label="Start Date" type="date" value={form.startDate} onChange={(e) => setForm((p) => ({ ...p, startDate: e.target.value }))} required />
          <FormField id="lvEnd" label="End Date" type="date" value={form.endDate} onChange={(e) => setForm((p) => ({ ...p, endDate: e.target.value }))} required />
          <FormField id="lvReason" label="Reason" value={form.reason} onChange={(e) => setForm((p) => ({ ...p, reason: e.target.value }))} required />
        </form>
      </Modal>
    </div>
  );
}

export function AttendanceReportsPage() {
  const { schoolId, setSchoolId, withSchoolUrl } = useSchoolScope();
  const [period, setPeriod] = useState('weekly');
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiRequest(withSchoolUrl(`/student-attendance/report?period=${encodeURIComponent(period)}`)).then((r) => {
      setLoading(false);
      setReport(r.ok ? r.data?.report : null);
    });
  }, [period, withSchoolUrl]);

  const s = report?.summary || {};
  return (
    <div className="attendance-scope">
      <section className="greeting-banner">
        <div><h1>Attendance Reports</h1><p className="greeting-summary">Summary and daily trend from MongoDB.</p></div>
        <select className="filter-select" value={period} onChange={(e) => setPeriod(e.target.value)}>
          <option value="daily">Today</option>
          <option value="weekly">Last 7 Days</option>
          <option value="monthly">Last 30 Days</option>
        </select>
      </section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      <SubNavTabs tabs={ATT_TABS} />
      <section className="stats-grid is-four-col">
        <article className="stat-card"><span className="stat-label">Attendance %</span><p className="stat-value">{loading ? '...' : `${s.attendancePercentage ?? 0}%`}</p></article>
        <article className="stat-card"><span className="stat-label">Present</span><p className="stat-value">{loading ? '...' : s.present ?? 0}</p></article>
        <article className="stat-card"><span className="stat-label">Absent</span><p className="stat-value">{loading ? '...' : s.absent ?? 0}</p></article>
        <article className="stat-card"><span className="stat-label">Late</span><p className="stat-value">{loading ? '...' : s.late ?? 0}</p></article>
      </section>
      <div className="panel-card">
        <DataTable
          loading={loading}
          rows={report?.dailyTrend || []}
          rowKey={(r, i) => r.date || r._id || i}
          emptyMessage="No attendance records for this period."
          columns={[
            { key: 'date', label: 'Date', render: (r) => r.date || r._id },
            { key: 'present', label: 'Present' },
            { key: 'absent', label: 'Absent' },
            { key: 'late', label: 'Late' },
            { key: 'leave', label: 'Leave' },
          ]}
        />
      </div>
    </div>
  );
}
