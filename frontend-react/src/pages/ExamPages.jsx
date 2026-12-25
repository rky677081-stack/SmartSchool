import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../api/client';
import { useToast } from '../context/ToastContext';
import { DataTable } from '../components/DataTable';
import { FormField } from '../components/FormField';
import { Modal } from '../components/Modal';
import { SchoolScopeBar, useSchoolScope } from '../components/SchoolScopeBar';
import { SubNavTabs } from '../components/SubNavTabs';

const EXAM_TABS = [
  { to: '/examinations', label: 'Examinations' },
  { to: '/examinations/schedules', label: 'Schedules' },
  { to: '/examinations/marks', label: 'Marks Entry' },
  { to: '/examinations/results', label: 'Results' },
  { to: '/examinations/report-card', label: 'Report Card' },
];

const fmtDate = (v) => (v ? new Date(v).toLocaleDateString('en-IN') : '—');

export function ExaminationsPage() {
  const { showToast } = useToast();
  const { isAdmin, schoolId, setSchoolId, withSchoolUrl, withSchoolBody } = useSchoolScope();
  const [exams, setExams] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ name: '', examType: 'unit test', academicSessionId: '', startDate: '', endDate: '', description: '' });

  const load = useCallback(async () => {
    setLoading(true);
    const [eR, sR] = await Promise.all([
      apiRequest(withSchoolUrl('/examinations?limit=100')),
      apiRequest(withSchoolUrl('/academic-sessions?limit=50')),
    ]);
    setLoading(false);
    setExams(eR.data?.examinations || []);
    setSessions(sR.data?.sessions || sR.data?.data || []);
  }, [withSchoolUrl]);

  useEffect(() => { load(); }, [load]);

  const handleCreate = async (e) => {
    e.preventDefault();
    const res = await apiRequest('/examinations', { method: 'POST', body: withSchoolBody(form) });
    if (res.ok) { showToast('Exam Created', res.data?.message || 'Saved.', 'success'); setModalOpen(false); load(); }
    else showToast('Error', res.data?.message || 'Could not create exam.', 'error');
  };

  const publish = async (id) => {
    const res = await apiRequest(withSchoolUrl(`/examinations/${encodeURIComponent(id)}/publish`), { method: 'PATCH' });
    if (res.ok) { showToast('Published', 'Examination results published.', 'success'); load(); }
    else showToast('Error', res.data?.message || 'Could not publish.', 'error');
  };

  return (
    <div className="exams-scope">
      <section className="greeting-banner">
        <div><h1>Examinations</h1><p className="greeting-summary">Create, schedule, and publish school examinations.</p></div>
        {isAdmin ? <button type="button" className="btn btn-primary btn-sm" onClick={() => setModalOpen(true)}>+ Create Exam</button> : null}
      </section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      <SubNavTabs tabs={EXAM_TABS} />
      <div className="panel-card">
        <DataTable
          loading={loading}
          rows={exams}
          emptyMessage="No examinations created yet."
          columns={[
            { key: 'name', label: 'Examination', render: (e) => <strong>{e.name}</strong> },
            { key: 'examType', label: 'Type' },
            { key: 'dates', label: 'Dates', render: (e) => `${fmtDate(e.startDate)} – ${fmtDate(e.endDate)}` },
            { key: 'status', label: 'Status', render: (e) => <span className={`badge badge-${e.status === 'published' ? 'success' : 'info'}`}>{e.status}</span> },
            { key: 'actions', label: 'Actions', render: (e) => (isAdmin && e.status !== 'published' ? <button type="button" className="btn btn-secondary btn-sm" onClick={() => publish(e.id || e._id)}>Publish</button> : '—') },
          ]}
        />
      </div>
      <Modal isOpen={modalOpen} title="Create Examination" onClose={() => setModalOpen(false)} footer={<><button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button><button type="submit" form="examForm" className="btn btn-primary">Create</button></>}>
        <form id="examForm" onSubmit={handleCreate}>
          <FormField id="exName" label="Name" value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} required />
          <FormField id="exType" label="Type" value={form.examType} onChange={(e) => setForm((p) => ({ ...p, examType: e.target.value }))} options={['unit test', 'midterm', 'final', 'practical', 'annual'].map((v) => ({ value: v, label: v }))} />
          <FormField id="exSes" label="Academic Session" value={form.academicSessionId} onChange={(e) => setForm((p) => ({ ...p, academicSessionId: e.target.value }))} required options={[{ value: '', label: 'Select...' }, ...sessions.map((s) => ({ value: s.id || s._id, label: s.name }))]} />
          <FormField id="exStart" label="Start Date" type="date" value={form.startDate} onChange={(e) => setForm((p) => ({ ...p, startDate: e.target.value }))} required />
          <FormField id="exEnd" label="End Date" type="date" value={form.endDate} onChange={(e) => setForm((p) => ({ ...p, endDate: e.target.value }))} required />
        </form>
      </Modal>
    </div>
  );
}

export function ExamSchedulesPage() {
  const { schoolId, setSchoolId, withSchoolUrl } = useSchoolScope();
  const [schedules, setSchedules] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiRequest(withSchoolUrl('/exam-schedules?limit=100')).then((r) => {
      setLoading(false);
      setSchedules(r.data?.schedules || r.data?.data || []);
    });
  }, [withSchoolUrl]);

  return (
    <div className="exams-scope">
      <section className="greeting-banner"><div><h1>Exam Schedules</h1><p className="greeting-summary">Subject-wise exam dates, timings, and max marks.</p></div></section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      <SubNavTabs tabs={EXAM_TABS} />
      <div className="panel-card">
        <DataTable
          loading={loading}
          rows={schedules}
          emptyMessage="No exam schedules created yet."
          columns={[
            { key: 'exam', label: 'Exam', render: (s) => s.examinationId?.name || '—' },
            { key: 'class', label: 'Class', render: (s) => s.classId?.name || '—' },
            { key: 'subject', label: 'Subject', render: (s) => s.subjectId?.name || '—' },
            { key: 'date', label: 'Date', render: (s) => fmtDate(s.examDate) },
            { key: 'time', label: 'Time', render: (s) => `${s.startTime} – ${s.endTime}` },
            { key: 'marks', label: 'Pass / Max', render: (s) => `${s.passingMarks} / ${s.maximumMarks}` },
          ]}
        />
      </div>
    </div>
  );
}

export function MarksEntryPage() {
  const { schoolId, setSchoolId, withSchoolUrl } = useSchoolScope();
  const [schedules, setSchedules] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiRequest(withSchoolUrl('/exam-schedules?limit=100')).then((r) => {
      setLoading(false);
      setSchedules(r.data?.schedules || r.data?.data || []);
    });
  }, [withSchoolUrl]);

  return (
    <div className="exams-scope">
      <section className="greeting-banner"><div><h1>Marks Entry</h1><p className="greeting-summary">Select a scheduled subject exam to enter theory, practical, and internal marks.</p></div></section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      <SubNavTabs tabs={EXAM_TABS} />
      <div className="panel-card">
        <DataTable
          loading={loading}
          rows={schedules}
          emptyMessage="Create an exam schedule first before entering marks."
          columns={[
            { key: 'exam', label: 'Exam', render: (s) => s.examinationId?.name || '—' },
            { key: 'subject', label: 'Subject', render: (s) => s.subjectId?.name || '—' },
            { key: 'class', label: 'Class', render: (s) => s.classId?.name || '—' },
            { key: 'maximumMarks', label: 'Max Marks' },
            { key: 'date', label: 'Date', render: (s) => fmtDate(s.examDate) },
          ]}
        />
      </div>
    </div>
  );
}

export function ExamResultsPage() {
  const { schoolId, setSchoolId, withSchoolUrl } = useSchoolScope();
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiRequest(withSchoolUrl('/exam-results?limit=100')).then((r) => {
      setLoading(false);
      setResults(r.data?.results || r.data?.data || []);
    });
  }, [withSchoolUrl]);

  return (
    <div className="exams-scope">
      <section className="greeting-banner"><div><h1>Examination Results</h1><p className="greeting-summary">Computed marks, grades, and pass/fail status.</p></div></section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      <SubNavTabs tabs={EXAM_TABS} />
      <div className="panel-card">
        <DataTable
          loading={loading}
          rows={results}
          emptyMessage="No exam results recorded yet."
          columns={[
            { key: 'student', label: 'Student', render: (r) => r.studentId ? `${r.studentId.firstName || ''} ${r.studentId.lastName || ''}`.trim() : '—' },
            { key: 'exam', label: 'Exam', render: (r) => r.examinationId?.name || '—' },
            { key: 'totalMarks', label: 'Total' },
            { key: 'percentage', label: 'Percentage', render: (r) => `${r.percentage ?? 0}%` },
            { key: 'grade', label: 'Grade' },
            { key: 'resultStatus', label: 'Result', render: (r) => <span className={`badge badge-${r.resultStatus === 'pass' ? 'success' : 'danger'}`}>{r.resultStatus}</span> },
          ]}
        />
      </div>
    </div>
  );
}

export function ReportCardPage() {
  const { schoolId, setSchoolId, withSchoolUrl } = useSchoolScope();
  const [students, setStudents] = useState([]);
  const [studentId, setStudentId] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    apiRequest(withSchoolUrl('/students?limit=100')).then((r) => {
      setStudents(r.data?.students || []);
    });
  }, [withSchoolUrl]);

  useEffect(() => {
    if (!studentId) return;
    setLoading(true);
    apiRequest(withSchoolUrl(`/exam-results?studentId=${encodeURIComponent(studentId)}&limit=100`)).then((r) => {
      setLoading(false);
      setResults(r.data?.results || r.data?.data || []);
    });
  }, [studentId, withSchoolUrl]);

  return (
    <div className="exams-scope">
      <section className="greeting-banner">
        <div><h1>Report Card</h1><p className="greeting-summary">Printable student academic report card.</p></div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => window.print()}>Print Report Card</button>
      </section>
      <SchoolScopeBar schoolId={schoolId} onApply={setSchoolId} />
      <SubNavTabs tabs={EXAM_TABS} />
      <div className="panel-card">
        <div className="panel-header">
          <select className="filter-select" value={studentId} onChange={(e) => setStudentId(e.target.value)}>
            <option value="">Select student...</option>
            {students.map((s) => <option key={s.id || s._id} value={s.id || s._id}>{s.fullName || `${s.firstName} ${s.lastName}`} ({s.admissionNumber})</option>)}
          </select>
        </div>
        <DataTable
          loading={loading}
          rows={results}
          emptyMessage="Select a student to view their published report card."
          columns={[
            { key: 'exam', label: 'Exam', render: (r) => r.examinationId?.name || '—' },
            { key: 'totalMarks', label: 'Marks Obtained' },
            { key: 'percentage', label: 'Percentage', render: (r) => `${r.percentage ?? 0}%` },
            { key: 'grade', label: 'Grade' },
            { key: 'resultStatus', label: 'Status' },
          ]}
        />
      </div>
    </div>
  );
}
