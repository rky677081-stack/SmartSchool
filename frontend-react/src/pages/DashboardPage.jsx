import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { ROLES } from '../config/navigation';
import { ChartCanvas } from '../components/ChartCanvas';
import { CalendarCard } from '../components/CalendarCard';
import { DataTable } from '../components/DataTable';

const SCHOOL_SCOPE_KEY = 'smartschool_superadmin_part10_school';
const SCHOOL_ID_REGEX = /^[A-Z0-9]{7}$/;

function fmtCurrency(amount) {
  return `₹${(Number(amount) || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

function fmtMonthLabel(ym) {
  const parts = String(ym || '').split('-');
  if (parts.length !== 2) return String(ym || '');
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, 1);
  if (Number.isNaN(d.getTime())) return String(ym);
  return d.toLocaleString('en-IN', { month: 'short', year: '2-digit' });
}

function fmtShortDay(dateKey) {
  const d = new Date(`${dateKey}T00:00:00`);
  if (Number.isNaN(d.getTime())) return String(dateKey || '');
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short' });
}

function fmtDate(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function statusBadgeClass(status) {
  switch (String(status || '').toLowerCase()) {
    case 'active':
    case 'enrolled':
      return 'success';
    case 'inactive':
    case 'pending':
      return 'warning';
    case 'suspended':
      return 'danger';
    default:
      return 'neutral';
  }
}

function readStoredSchoolId() {
  try {
    const val = (sessionStorage.getItem(SCHOOL_SCOPE_KEY) || '').trim().toUpperCase();
    if (val && !SCHOOL_ID_REGEX.test(val)) {
      sessionStorage.removeItem(SCHOOL_SCOPE_KEY);
      return '';
    }
    return val;
  } catch {
    return '';
  }
}

function getThemeColors() {
  const styles = window.getComputedStyle(document.documentElement);
  return {
    primary: styles.getPropertyValue('--t-chart-primary').trim() || '#2563eb',
    grid: styles.getPropertyValue('--t-chart-grid').trim() || '#e2e8f0',
    tick: styles.getPropertyValue('--t-chart-tick').trim() || '#475569',
  };
}

export function DashboardPage() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === ROLES.SUPER_ADMIN;
  const isAdmin = isSuperAdmin || user?.role === ROLES.SCHOOL_ADMIN;

  const [schoolCode, setSchoolCode] = useState(() => (isSuperAdmin ? readStoredSchoolId() : ''));
  const [schoolInput, setSchoolInput] = useState(() => (isSuperAdmin ? readStoredSchoolId() : ''));
  const [schools, setSchools] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const [summary, setSummary] = useState(null);
  const [pendingActions, setPendingActions] = useState({ registrationRequests: 0, overdueInvoices: 0, overdueAmount: 0, pendingLeaves: 0 });
  const [feesByMonth, setFeesByMonth] = useState([]);
  const [attendance7Days, setAttendance7Days] = useState([]);
  const [studentsByClass, setStudentsByClass] = useState([]);
  const [recentAdmissions, setRecentAdmissions] = useState([]);
  const [exams, setExams] = useState([]);
  const [notices, setNotices] = useState([]);
  const [scopeLabel, setScopeLabel] = useState('');
  const [colorTick, setColorTick] = useState(0);

  // Re-compute chart colors when user toggles Light/Dark mode or theme
  useEffect(() => {
    const observer = new MutationObserver(() => setColorTick((t) => t + 1));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-color-mode', 'data-theme'],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!isSuperAdmin) return;
    apiRequest('/schools').then((res) => {
      if (res.ok && Array.isArray(res.data?.data)) setSchools(res.data.data);
    });
  }, [isSuperAdmin]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    const qs = isSuperAdmin && schoolCode ? `?schoolId=${encodeURIComponent(schoolCode)}` : '';

    if (isAdmin) {
      const hasSchoolScope = !isSuperAdmin || SCHOOL_ID_REGEX.test(schoolCode);
      const [dashRes, notifRes] = await Promise.all([
        apiRequest(`/dashboard${qs}`),
        hasSchoolScope ? apiRequest(`/notifications${qs ? `${qs}&` : '?'}limit=30`) : Promise.resolve({ ok: false }),
      ]);

      if (!dashRes.ok) {
        setError((dashRes.data && dashRes.data.message) || 'Could not load dashboard metrics.');
        setSummary(null);
        setFeesByMonth([]);
        setAttendance7Days([]);
        setStudentsByClass([]);
        setRecentAdmissions([]);
        setLoading(false);
        return;
      }

      const d = dashRes.data;
      setSummary(d.summary || null);
      setPendingActions(d.pendingActions || { registrationRequests: 0, overdueInvoices: 0, overdueAmount: 0, pendingLeaves: 0 });
      setFeesByMonth((d.charts && d.charts.feesByMonth) || []);
      setAttendance7Days((d.charts && d.charts.attendanceLast7Days) || []);
      setStudentsByClass(Array.isArray(d.studentsByClass) ? d.studentsByClass : []);
      setRecentAdmissions(Array.isArray(d.recentAdmissions) ? d.recentAdmissions : []);
      setExams(Array.isArray(d.upcomingExams) ? d.upcomingExams : []);
      setNotices(notifRes.ok && Array.isArray(notifRes.data?.data) ? notifRes.data.data : []);
      setScopeLabel(d.scope && d.scope.schoolId ? `School ${d.scope.schoolId}` : 'All schools');
      setLoading(false);
      return;
    }

    // TEACHER view uses teacher-authorized endpoints (never calls /api/dashboard)
    const todayKey = new Date().toISOString().slice(0, 10);
    const [stuR, acadR, attTodayR, attWeekR, examsR, notifR] = await Promise.all([
      apiRequest('/students/stats'),
      apiRequest('/academic/stats'),
      apiRequest(`/student-attendance/report?period=daily&startDate=${todayKey}&endDate=${todayKey}`),
      apiRequest('/student-attendance/report?period=weekly'),
      apiRequest('/examinations?limit=20'),
      apiRequest('/notifications?limit=30'),
    ]);

    const stuStats = stuR.ok ? stuR.data?.stats : null;
    const todayAtt = attTodayR.ok ? attTodayR.data?.report?.summary : null;
    setSummary({
      totalStudents: stuStats?.totalStudents ?? 0,
      activeStudents: stuStats?.activeStudents ?? 0,
      totalTeachers: null,
      activeTeachers: null,
      todayAttendance: todayAtt || { totalRecords: 0, present: 0, attendancePercentage: 0 },
      feesCollected: null,
      totalBilled: 0,
      paidInvoices: 0,
    });
    setFeesByMonth([]);
    setAttendance7Days((attWeekR.ok && attWeekR.data?.report?.dailyTrend) || []);
    setStudentsByClass((acadR.ok && acadR.data?.stats?.enrollmentByClass) || []);
    setRecentAdmissions([]);
    setExams(examsR.ok && Array.isArray(examsR.data?.examinations) ? examsR.data.examinations : []);
    setNotices(notifR.ok && Array.isArray(notifR.data?.data) ? notifR.data.data : []);
    setScopeLabel(user?.schoolId ? `School ${user.schoolId}` : '');
    setLoading(false);
  }, [isAdmin, isSuperAdmin, schoolCode, user?.schoolId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const themeColors = useMemo(() => getThemeColors(), [colorTick]);

  const feesChartData = useMemo(() => {
    const palette = [
      '#38bdf8', '#818cf8', '#34d399', '#fbbf24', '#f472b6', '#a78bfa',
      '#fb7185', '#2dd4bf', '#60a5fa', '#f97316', '#4ade80', '#c084fc',
    ];
    return {
      labels: feesByMonth.length ? feesByMonth.map((r) => fmtMonthLabel(r.month)) : ['No payments'],
      datasets: [{
        label: 'Fees Collected (₹)',
        data: feesByMonth.length ? feesByMonth.map((r) => Number(r.amount) || 0) : [0],
        backgroundColor: feesByMonth.length
          ? feesByMonth.map((_, idx) => palette[idx % palette.length])
          : [themeColors.primary],
        borderRadius: 8,
        maxBarThickness: 44,
      }],
    };
  }, [feesByMonth, themeColors.primary]);

  const feesChartOptions = useMemo(() => ({
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: '#0f172a',
        padding: 10,
        cornerRadius: 8,
        callbacks: { label: (ctx) => ` ${fmtCurrency(ctx.parsed.y)}` },
      },
    },
    scales: {
      x: { grid: { display: false }, ticks: { color: themeColors.tick } },
      y: {
        beginAtZero: true,
        grid: { color: themeColors.grid },
        border: { display: false },
        ticks: { color: themeColors.tick, callback: (v) => fmtCurrency(v) },
      },
    },
  }), [themeColors]);

  const attTotalLogged = attendance7Days.reduce(
    (sum, d) => sum + (Number(d.present) || 0) + (Number(d.absent) || 0) + (Number(d.late) || 0) + (Number(d.leave) || 0),
    0
  );

  const attendanceChartData = useMemo(() => ({
    labels: attendance7Days.length ? attendance7Days.map((d) => fmtShortDay(d.date || d._id)) : ['No data'],
    datasets: [
      { label: 'Present', data: attendance7Days.length ? attendance7Days.map((d) => Number(d.present) || 0) : [0], backgroundColor: '#10b981', borderRadius: 6, barPercentage: 0.78 },
      { label: 'Absent', data: attendance7Days.length ? attendance7Days.map((d) => Number(d.absent) || 0) : [0], backgroundColor: '#ef4444', borderRadius: 6, barPercentage: 0.78 },
      { label: 'Late', data: attendance7Days.length ? attendance7Days.map((d) => Number(d.late) || 0) : [0], backgroundColor: '#f59e0b', borderRadius: 6, barPercentage: 0.78 },
    ],
  }), [attendance7Days]);

  const attendanceChartOptions = useMemo(() => ({
    plugins: {
      legend: { position: 'bottom', labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true, padding: 14, color: themeColors.tick } },
      tooltip: { backgroundColor: '#0f172a', padding: 10, cornerRadius: 8 },
    },
    scales: {
      x: { grid: { display: false }, ticks: { color: themeColors.tick } },
      y: { beginAtZero: true, ticks: { precision: 0, color: themeColors.tick }, grid: { color: themeColors.grid }, border: { display: false } },
    },
  }), [themeColors]);

  const classChartData = useMemo(() => {
    const palette = [
      '#38bdf8', '#818cf8', '#34d399', '#fbbf24', '#f472b6', '#a78bfa',
      '#fb7185', '#2dd4bf', '#60a5fa', '#f97316', '#4ade80', '#c084fc',
    ];
    return {
      labels: studentsByClass.length ? studentsByClass.map((c) => c.className || 'Unassigned') : ['No students'],
      datasets: [{
        label: 'Students',
        data: studentsByClass.length ? studentsByClass.map((c) => Number(c.count) || 0) : [0],
        backgroundColor: studentsByClass.length
          ? studentsByClass.map((_, idx) => palette[idx % palette.length])
          : [themeColors.primary],
        borderRadius: 8,
        maxBarThickness: 42,
      }],
    };
  }, [studentsByClass, themeColors.primary]);

  const classChartOptions = useMemo(() => ({
    plugins: { legend: { display: false }, tooltip: { backgroundColor: '#0f172a', padding: 10, cornerRadius: 8 } },
    scales: {
      x: { grid: { display: false }, ticks: { color: themeColors.tick } },
      y: { beginAtZero: true, ticks: { precision: 0, color: themeColors.tick }, grid: { color: themeColors.grid }, border: { display: false } },
    },
  }), [themeColors]);

  const filteredAdmissions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return recentAdmissions;
    return recentAdmissions.filter((s) => (
      String(s.fullName || '').toLowerCase().includes(q)
      || String(s.admissionNumber || '').toLowerCase().includes(q)
      || String(s.classId || '').toLowerCase().includes(q)
    ));
  }, [recentAdmissions, searchQuery]);

  const admissionColumns = [
    {
      key: 'student',
      label: 'Student',
      render: (s) => (
        <div>
          <strong style={{ display: 'block' }}>{s.fullName || 'Student'}</strong>
          <small className="text-muted">{s.admissionNumber || '—'}</small>
        </div>
      ),
    },
    {
      key: 'class',
      label: 'Class & Section',
      render: (s) => [s.classId, s.sectionId ? `Section ${s.sectionId}` : ''].filter(Boolean).join(' - ') || '—',
    },
    {
      key: 'date',
      label: 'Admission Date',
      render: (s) => fmtDate(s.admissionDate || s.createdAt),
    },
    {
      key: 'status',
      label: 'Status',
      render: (s) => <span className={`badge badge-${statusBadgeClass(s.status)}`}>{s.status || 'Active'}</span>,
    },
    {
      key: 'actions',
      label: 'Details',
      render: (s) => <Link to={`/students/${s.id}`} className="btn btn-ghost btn-sm">View</Link>,
    },
  ];

  const hour = new Date().getHours();
  const salutation = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const firstName = user?.fullName ? user.fullName.trim().split(/\s+/)[0] : 'User';

  const actionParts = [];
  if (isAdmin && !loading && !error) {
    if (pendingActions.registrationRequests > 0) {
      actionParts.push(`${pendingActions.registrationRequests} pending registration${pendingActions.registrationRequests === 1 ? '' : 's'}`);
    }
    if (pendingActions.overdueInvoices > 0) {
      actionParts.push(`${fmtCurrency(pendingActions.overdueAmount)} overdue (${pendingActions.overdueInvoices})`);
    }
    if (pendingActions.pendingLeaves > 0) {
      actionParts.push(`${pendingActions.pendingLeaves} pending leave${pendingActions.pendingLeaves === 1 ? '' : 's'}`);
    }
  }

  return (
    <div>
      {/* Greeting Banner */}
      <section className="greeting-banner">
        <div>
          <h1>{salutation}, {firstName}</h1>
          <p className="greeting-summary">
            {loading
              ? 'Loading live school metrics...'
              : error
                ? 'Unable to load summary right now.'
                : !isAdmin
                  ? 'Live academic overview for today.'
                  : actionParts.length
                    ? `${scopeLabel} • Action needed: ${actionParts.join(' • ')}.`
                    : `${scopeLabel} • No pending actions right now.`}
          </p>
        </div>
        <div className="greeting-actions">
          <button type="button" className="btn btn-primary btn-sm" onClick={() => window.print()}>
            Print Summary
          </button>
        </div>
      </section>

      {/* Super Admin School Scope Bar */}
      {isSuperAdmin ? (
        <div id="superAdminScopeMount">
          <div className="school-scope-bar">
            <strong>Super Admin School Scope:</strong>
            <input
              type="text"
              className="school-scope-input"
              maxLength={7}
              list="dashSchoolOptions"
              placeholder="All schools"
              value={schoolInput}
              onChange={(e) => setSchoolInput(e.target.value.toUpperCase())}
            />
            <datalist id="dashSchoolOptions">
              {schools.map((s) => (
                <option key={s.schoolId} value={s.schoolId}>{s.name} — {s.schoolId}</option>
              ))}
            </datalist>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                const next = schoolInput.trim().toUpperCase();
                try {
                  if (next) sessionStorage.setItem(SCHOOL_SCOPE_KEY, next);
                  else sessionStorage.removeItem(SCHOOL_SCOPE_KEY);
                } catch { /* ignore */ }
                setSchoolCode(next);
              }}
            >
              Apply
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setSchoolInput('');
                setSchoolCode('');
                try { sessionStorage.removeItem(SCHOOL_SCOPE_KEY); } catch { /* ignore */ }
              }}
            >
              All Schools
            </button>
            <span className="school-scope-hint">Enter a 7-character School Code to filter, or leave blank for system overview.</span>
          </div>
        </div>
      ) : null}

      {/* Error State */}
      {error ? (
        <div className="error-state-box" role="alert">
          <span><strong>Dashboard Error:</strong> {error}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={loadData}>Retry</button>
        </div>
      ) : null}

      {/* 4 Summary Cards */}
      <section className="stats-grid is-four-col" aria-label="Summary Statistics">
        <article className="stat-card">
          <div className="stat-card-top">
            <div>
              <span className="stat-label">Total Students</span>
              <p className="stat-value">
                {loading ? '...' : summary ? Number(summary.totalStudents || 0).toLocaleString('en-IN') : '—'}
              </p>
            </div>
          </div>
          <div className="stat-card-footer">
            <span className="stat-trend is-up">
              {loading ? 'Loading...' : summary ? `${Number(summary.activeStudents || 0).toLocaleString('en-IN')} active` : 'Unavailable'}
            </span>
          </div>
        </article>

        <article className="stat-card">
          <div className="stat-card-top">
            <div>
              <span className="stat-label">Total Teachers</span>
              <p className="stat-value">
                {loading ? '...' : !isAdmin ? '—' : summary ? Number(summary.totalTeachers || 0).toLocaleString('en-IN') : '—'}
              </p>
            </div>
          </div>
          <div className="stat-card-footer">
            <span className="stat-trend is-up">
              {loading ? 'Loading...' : !isAdmin ? 'Admin only' : summary ? `${Number(summary.activeTeachers || 0).toLocaleString('en-IN')} active staff` : 'Unavailable'}
            </span>
          </div>
        </article>

        <article className="stat-card">
          <div className="stat-card-top">
            <div>
              <span className="stat-label">Today&apos;s Attendance</span>
              <p className="stat-value">
                {loading ? '...' : summary?.todayAttendance?.totalRecords > 0 ? `${summary.todayAttendance.attendancePercentage}%` : '—'}
              </p>
            </div>
          </div>
          <div className="stat-card-footer">
            <span className="stat-trend is-up">
              {loading
                ? 'Loading...'
                : summary?.todayAttendance?.totalRecords > 0
                  ? `${summary.todayAttendance.present} present / ${summary.todayAttendance.totalRecords} marked`
                  : 'Not marked today'}
            </span>
          </div>
        </article>

        <article className="stat-card">
          <div className="stat-card-top">
            <div>
              <span className="stat-label">Fees Collected</span>
              <p className="stat-value">
                {loading ? '...' : !isAdmin ? '—' : summary ? fmtCurrency(summary.feesCollected) : '—'}
              </p>
            </div>
          </div>
          <div className="stat-card-footer">
            <span className="stat-trend is-neutral">
              {loading
                ? 'Loading...'
                : !isAdmin
                  ? 'Admin only'
                  : summary?.totalBilled > 0
                    ? `of ${fmtCurrency(summary.totalBilled)} billed • ${summary.paidInvoices || 0} paid`
                    : 'No invoices billed yet'}
            </span>
          </div>
        </article>
      </section>

      {/* Quick Actions */}
      <section className="quick-actions-row" aria-label="Quick Actions">
        {isAdmin ? (
          <>
            <Link to="/students/new" className="quick-action-card">
              <span className="quick-action-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                  <circle cx="8.5" cy="7" r="4" />
                  <line x1="20" y1="8" x2="20" y2="14" />
                  <line x1="23" y1="11" x2="17" y2="11" />
                </svg>
              </span>
              <div>
                <strong>Add Student</strong>
                <span>Open student admission form</span>
              </div>
            </Link>
            <Link to="/teachers/new" className="quick-action-card">
              <span className="quick-action-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
                  <line x1="12" y1="16" x2="12" y2="22" />
                  <line x1="9" y1="19" x2="15" y2="19" />
                </svg>
              </span>
              <div>
                <strong>Add Teacher</strong>
                <span>Register new faculty or staff</span>
              </div>
            </Link>
          </>
        ) : null}
        <Link to="/attendance" className="quick-action-card">
          <span className="quick-action-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 11l3 3L22 4" />
              <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
            </svg>
          </span>
          <div>
            <strong>Mark Attendance</strong>
            <span>Take daily class attendance</span>
          </div>
        </Link>
      </section>

      {/* Pending Actions (Admin Only) */}
      {isAdmin ? (
        <section className="pending-actions-grid" aria-label="Pending Actions">
          <Link
            to="/registration-requests"
            className={`pending-action-card ${pendingActions.registrationRequests > 0 ? 'has-items' : ''}`}
          >
            <div>
              <strong>Registration Requests</strong>
              <small>{pendingActions.registrationRequests > 0 ? 'Awaiting admin approval' : 'No pending registrations'}</small>
            </div>
            <span className="pending-action-count">{loading ? '...' : pendingActions.registrationRequests}</span>
          </Link>

          <Link
            to="/fees/invoices?status=Overdue"
            className={`pending-action-card is-overdue ${pendingActions.overdueInvoices > 0 ? 'has-items' : ''}`}
          >
            <div>
              <strong>Overdue Fees</strong>
              <small>{pendingActions.overdueInvoices > 0 ? `${pendingActions.overdueInvoices} overdue invoice${pendingActions.overdueInvoices === 1 ? '' : 's'}` : 'No overdue invoices'}</small>
            </div>
            <span className="pending-action-count">{loading ? '...' : fmtCurrency(pendingActions.overdueAmount)}</span>
          </Link>

          <Link
            to="/leaves"
            className={`pending-action-card ${pendingActions.pendingLeaves > 0 ? 'has-items' : ''}`}
          >
            <div>
              <strong>Pending Leave Requests</strong>
              <small>{pendingActions.pendingLeaves > 0 ? 'Awaiting review' : 'No pending leave requests'}</small>
            </div>
            <span className="pending-action-count">{loading ? '...' : pendingActions.pendingLeaves}</span>
          </Link>
        </section>
      ) : null}

      {/* Charts: Fees Collected by Month & Attendance Last 7 Days */}
      <section className="bento-grid" aria-label="Analytics Charts">
        <div className="panel-card col-span-6">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Fees Collected by Month</h2>
              <p className="panel-subtitle">Verified &amp; recorded payments (&#8377;, en-IN)</p>
            </div>
            {isAdmin ? <Link to="/fees/reports" className="btn btn-secondary btn-sm">Fee Reports</Link> : null}
          </div>
          <div className="panel-body">
            <ChartCanvas
              data={feesChartData}
              options={feesChartOptions}
              ariaLabel="Fees collected by month bar chart"
              emptyMessage={
                loading
                  ? 'Loading payment data...'
                  : !isAdmin
                    ? 'Fee charts are restricted to administrators.'
                    : feesByMonth.length === 0
                      ? 'No fee payments recorded yet.'
                      : ''
              }
            />
          </div>
        </div>

        <div className="panel-card col-span-6">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Attendance — Last 7 Days</h2>
              <p className="panel-subtitle">Daily present, absent &amp; late counts</p>
            </div>
            <Link to="/attendance/reports" className="btn btn-secondary btn-sm">Reports</Link>
          </div>
          <div className="panel-body">
            <ChartCanvas
              data={attendanceChartData}
              options={attendanceChartOptions}
              ariaLabel="Attendance for the last 7 days bar chart"
              emptyMessage={
                loading
                  ? 'Loading attendance data...'
                  : attTotalLogged === 0
                    ? 'No attendance records logged in the last 7 days.'
                    : ''
              }
            />
          </div>
        </div>
      </section>

      {/* Students by Class & Calendar */}
      <section className="bento-grid" aria-label="Class Enrollment and School Calendar">
        <div className="panel-card col-span-6">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Students by Class</h2>
              <p className="panel-subtitle">Active database counts grouped by class</p>
            </div>
            <Link to="/students" className="btn btn-secondary btn-sm">Students</Link>
          </div>
          <div className="panel-body">
            <ChartCanvas
              data={classChartData}
              options={classChartOptions}
              ariaLabel="Students by class bar chart"
              emptyMessage={
                loading
                  ? 'Loading class enrollment...'
                  : studentsByClass.length === 0
                    ? 'No students enrolled yet.'
                    : ''
              }
            />
          </div>
        </div>

        <CalendarCard exams={exams} notices={notices} />
      </section>

      {/* Recent Admissions Table */}
      <section className="bento-grid" aria-label="Recent Student Admissions">
        <div className="panel-card col-span-12">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Recent Student Admissions</h2>
              <p className="panel-subtitle">Latest student records from database</p>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                type="search"
                className="school-scope-input"
                style={{ textTransform: 'none', width: '210px', height: '34px' }}
                placeholder="Filter admissions..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Filter recent admissions"
              />
              <Link to="/students" className="btn btn-secondary btn-sm">View All Students</Link>
            </div>
          </div>
          <DataTable
            columns={admissionColumns}
            rows={filteredAdmissions}
            loading={loading}
            loadingMessage="Loading recent admissions..."
            emptyMessage={
              !isAdmin
                ? 'Admission feed is shown for administrators.'
                : searchQuery
                  ? `No admissions match "${searchQuery}".`
                  : 'No students enrolled yet.'
            }
          />
        </div>
      </section>
    </div>
  );
}
