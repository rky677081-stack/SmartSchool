import { useEffect, useState } from 'react';
import { apiRequest } from '../api/client';
import { useToast } from '../context/ToastContext';
import { DataTable } from '../components/DataTable';
import { SubNavTabs } from '../components/SubNavTabs';

const STUDENT_TABS = [
  { to: '/student', label: 'Dashboard' },
  { to: '/student/attendance', label: 'Attendance' },
  { to: '/student/results', label: 'Results' },
  { to: '/student/assignments', label: 'Assignments' },
  { to: '/student/fees', label: 'Fees' },
  { to: '/student/timetable', label: 'Timetable' },
  { to: '/student/library', label: 'Library' },
  { to: '/student/notifications', label: 'Notices' },
];

const fmtDate = (v) => (v ? new Date(v).toLocaleDateString('en-IN') : '—');
const fmtMoney = (v) => `₹${(Number(v) || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

function usePortalData(endpoint) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    apiRequest(endpoint).then((res) => {
      setLoading(false);
      if (!res.ok) { setError(res.data?.message || 'Unable to load portal data.'); return; }
      setData(res.data?.data ?? null);
    });
  }, [endpoint]);

  return { data, loading, error };
}

export function StudentDashboardPage() {
  const { data, loading, error } = usePortalData('/student-portal/dashboard');
  return (
    <div className="portals-scope">
      <section className="greeting-banner"><div><h1>Student Portal</h1><p className="greeting-summary">Your academic summary, attendance, fees, and notices.</p></div></section>
      <SubNavTabs tabs={STUDENT_TABS} />
      {error ? <div className="error-state-box" role="alert"><span>{error}</span></div> : null}
      <section className="stats-grid is-four-col">
        <article className="stat-card"><span className="stat-label">Attendance</span><p className="stat-value">{loading ? '...' : `${data?.attendanceSummary?.attendancePercentage ?? 0}%`}</p></article>
        <article className="stat-card"><span className="stat-label">Pending Assignments</span><p className="stat-value">{loading ? '...' : data?.pendingAssignmentsCount ?? 0}</p></article>
        <article className="stat-card"><span className="stat-label">Fee Balance</span><p className="stat-value">{loading ? '...' : fmtMoney(data?.feeSummary?.outstandingBalance ?? 0)}</p></article>
        <article className="stat-card"><span className="stat-label">Issued Books</span><p className="stat-value">{loading ? '...' : data?.issuedBooksCount ?? 0}</p></article>
      </section>
    </div>
  );
}

export function StudentAttendancePage() {
  const { data, loading } = usePortalData('/student-portal/attendance');
  return (
    <div className="portals-scope">
      <section className="greeting-banner"><div><h1>My Attendance</h1></div></section>
      <SubNavTabs tabs={STUDENT_TABS} />
      <div className="panel-card">
        <DataTable loading={loading} rows={data?.records || []} emptyMessage="No attendance records yet." columns={[{ key: 'date', label: 'Date', render: (r) => fmtDate(r.date) }, { key: 'status', label: 'Status' }, { key: 'remarks', label: 'Remarks', render: (r) => r.remarks || '—' }]} />
      </div>
    </div>
  );
}

export function StudentResultsPage() {
  const { data, loading } = usePortalData('/student-portal/results');
  return (
    <div className="portals-scope">
      <section className="greeting-banner"><div><h1>My Results</h1><p className="greeting-summary">Published examination results.</p></div></section>
      <SubNavTabs tabs={STUDENT_TABS} />
      <div className="panel-card">
        <DataTable loading={loading} rows={data?.results || data || []} emptyMessage="No published results yet." columns={[{ key: 'exam', label: 'Exam', render: (r) => r.examinationId?.name || '—' }, { key: 'totalMarks', label: 'Total' }, { key: 'percentage', label: 'Percentage', render: (r) => `${r.percentage ?? 0}%` }, { key: 'grade', label: 'Grade' }, { key: 'resultStatus', label: 'Status' }]} />
      </div>
    </div>
  );
}

export function StudentAssignmentsPage() {
  const { data, loading } = usePortalData('/student-portal/assignments');
  return (
    <div className="portals-scope">
      <section className="greeting-banner"><div><h1>My Assignments</h1></div></section>
      <SubNavTabs tabs={STUDENT_TABS} />
      <div className="panel-card">
        <DataTable loading={loading} rows={data?.assignments || data || []} emptyMessage="No assignments assigned yet." columns={[{ key: 'title', label: 'Title' }, { key: 'dueDate', label: 'Due', render: (r) => fmtDate(r.dueDate) }, { key: 'submissionStatus', label: 'Status', render: (r) => r.submission?.status || 'Pending' }]} />
      </div>
    </div>
  );
}

export function StudentFeesPage() {
  const { data, loading } = usePortalData('/student-portal/fees');
  return (
    <div className="portals-scope">
      <section className="greeting-banner"><div><h1>My Fees</h1></div></section>
      <SubNavTabs tabs={STUDENT_TABS} />
      <div className="panel-card">
        <DataTable loading={loading} rows={data?.invoices || []} emptyMessage="No fee invoices yet." columns={[{ key: 'invoiceNumber', label: 'Invoice #' }, { key: 'totalAmount', label: 'Total', render: (i) => fmtMoney(i.totalAmount) }, { key: 'amountPaid', label: 'Paid', render: (i) => fmtMoney(i.amountPaid) }, { key: 'balanceAmount', label: 'Balance', render: (i) => fmtMoney(i.balanceAmount) }, { key: 'status', label: 'Status' }]} />
      </div>
    </div>
  );
}

export function StudentTimetablePage() {
  const { data, loading } = usePortalData('/student-portal/timetable');
  return (
    <div className="portals-scope">
      <section className="greeting-banner"><div><h1>My Timetable</h1></div></section>
      <SubNavTabs tabs={STUDENT_TABS} />
      <div className="panel-card">
        <DataTable loading={loading} rows={data?.entries || data || []} emptyMessage="No timetable available yet." columns={[{ key: 'dayOfWeek', label: 'Day' }, { key: 'period', label: 'Period', render: (e) => e.periodId?.name || '—' }, { key: 'subject', label: 'Subject', render: (e) => e.subjectId?.name || '—' }, { key: 'roomNumber', label: 'Room', render: (e) => e.roomNumber || '—' }]} />
      </div>
    </div>
  );
}

export function StudentLibraryPage() {
  const { data, loading } = usePortalData('/student-portal/library');
  return (
    <div className="portals-scope">
      <section className="greeting-banner"><div><h1>My Library</h1></div></section>
      <SubNavTabs tabs={STUDENT_TABS} />
      <div className="panel-card">
        <DataTable loading={loading} rows={data?.issues || data || []} emptyMessage="No library books issued." columns={[{ key: 'book', label: 'Book', render: (i) => i.bookId?.title || 'Book' }, { key: 'dueDate', label: 'Due', render: (i) => fmtDate(i.dueDate) }, { key: 'status', label: 'Status' }, { key: 'fineAmount', label: 'Fine', render: (i) => fmtMoney(i.fineAmount) }]} />
      </div>
    </div>
  );
}

export function StudentNotificationsPage() {
  const { showToast } = useToast();
  const { data, loading } = usePortalData('/student-portal/notifications');
  const markAll = async () => {
    const r = await apiRequest('/notifications/read-all', { method: 'PATCH' });
    if (r.ok) showToast('Updated', 'Marked all read.', 'success');
  };
  return (
    <div className="portals-scope">
      <section className="greeting-banner"><div><h1>My Notifications</h1></div><button type="button" className="btn btn-secondary btn-sm" onClick={markAll}>Mark All Read</button></section>
      <SubNavTabs tabs={STUDENT_TABS} />
      <div className="panel-card">
        <DataTable loading={loading} rows={data?.notifications || data || []} emptyMessage="No notices yet." columns={[{ key: 'title', label: 'Title' }, { key: 'message', label: 'Message', render: (n) => String(n.message || '').slice(0, 120) }, { key: 'publishedAt', label: 'Date', render: (n) => fmtDate(n.publishedAt || n.createdAt) }]} />
      </div>
    </div>
  );
}
