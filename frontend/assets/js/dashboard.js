/**
 * SmartSchool Admin Dashboard (dashboard.js)
 *
 * Plain HTML, CSS, and Vanilla JS — zero frameworks, zero sample data.
 * Uses GET /api/dashboard for SUPER_ADMIN and SCHOOL_ADMIN (school-scoped).
 * Preserves TEACHER dashboard view using teacher-authorized endpoints.
 * Persists UI preferences only (theme, sidebarCollapsed, menuStyle) in localStorage.
 * Auth stays strictly in HTTP-only cookies (credentials: "include").
 */
(function () {
  'use strict';

  const {
    config,
    escapeHtml,
    formatShortDate,
    getInitials,
    openModal,
    closeModal,
    showToast,
  } = window.SmartSchool;

  const apiBase = config.API_BASE_URL;
  const endpoints = config.ENDPOINTS;
  const SUPER_ADMIN_SCHOOL_KEY = 'smartschool_superadmin_part10_school';
  const PREFS_KEY = 'smartschool_dashboard_prefs';
  const ALLOWED_THEMES = ['blue', 'green', 'pink', 'orange', 'purple'];

  // UI-level sidebar visibility by role (backend middleware enforces real permissions)
  const ROLE_VISIBLE_MENUS = {
    SUPER_ADMIN: [
      'dashboard', 'students', 'teachers', 'classes', 'attendance', 'examinations',
      'timetable', 'assignments', 'library', 'fees', 'notifications', 'reports', 'settings', 'logout',
    ],
    SCHOOL_ADMIN: [
      'dashboard', 'students', 'teachers', 'classes', 'attendance', 'examinations',
      'timetable', 'assignments', 'library', 'fees', 'notifications', 'reports', 'settings', 'logout',
    ],
    TEACHER: [
      'dashboard', 'students', 'classes', 'attendance', 'examinations',
      'timetable', 'assignments', 'library', 'notifications', 'logout',
    ],
    STUDENT: [
      'dashboard', 'attendance', 'examinations', 'timetable', 'assignments', 'library', 'notifications', 'logout',
    ],
    PARENT: [
      'dashboard', 'attendance', 'examinations', 'fees', 'notifications', 'logout',
    ],
  };

  const NAV_ROUTES = {
    students: 'students.html',
    teachers: 'teachers.html',
    classes: 'academic.html',
    attendance: 'attendance.html',
    examinations: 'examinations.html',
    fees: 'fees.html',
    timetable: 'timetable.html',
    assignments: 'assignments.html',
    library: 'library.html',
    notifications: 'notifications.html',
    reports: 'fee-reports.html',
    settings: 'registration-requests.html',
  };

  /* ------------------------------------------------------------------------
   * State
   * ------------------------------------------------------------------------ */
  let currentUser = null;
  let feesByMonthChart = null;
  let attendanceChart = null;
  let enrollmentChart = null;

  let admissionsState = [];
  let examsState = [];
  let notificationsState = [];
  let calendarEventsMap = {};
  let calendarCursor = new Date();
  let selectedDateKey = toLocalDateKey(new Date());

  // Cached real chart series so theme / dark-mode toggles re-color charts without refetching
  let lastFeesByMonth = [];
  let lastAttendance7Days = [];
  let lastEnrollmentByClass = [];

  /* ------------------------------------------------------------------------
   * UI Preferences (localStorage — never stores auth tokens)
   * ------------------------------------------------------------------------ */
  function loadPrefs() {
    const defaults = {
      theme: 'blue',
      sidebarCollapsed: false,
      menuStyle: 'sidebar',
    };
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      return {
        theme: ALLOWED_THEMES.includes(parsed.theme) ? parsed.theme : 'blue',
        sidebarCollapsed: Boolean(parsed.sidebarCollapsed),
        menuStyle: parsed.menuStyle === 'dock' ? 'dock' : 'sidebar',
      };
    } catch {
      return defaults;
    }
  }

  let prefs = loadPrefs();

  function savePrefs() {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage errors
    }
  }

  function getThemeVar(name, fallback) {
    return window.getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
  }

  function rerenderAllCharts() {
    if (!currentUser) return;
    renderFeesByMonthChart(lastFeesByMonth);
    renderAttendance7DaysChart(lastAttendance7Days);
    renderEnrollmentChart(lastEnrollmentByClass);
  }

  function applyTheme(theme, rerender = true) {
    const next = ALLOWED_THEMES.includes(theme) ? theme : 'blue';
    prefs.theme = next;
    document.documentElement.setAttribute('data-theme', next);
    savePrefs();

    document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
      const active = btn.dataset.themeChoice === next;
      btn.classList.toggle('is-selected', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    if (rerender) rerenderAllCharts();
  }

  function applyColorMode() {
    document.documentElement.setAttribute('data-color-mode', 'dark');
  }

  function applyMenuStyle(style) {
    const next = style === 'dock' ? 'dock' : 'sidebar';
    prefs.menuStyle = next;
    const shell = document.getElementById('appShell');
    if (shell) shell.setAttribute('data-menu-style', next);
    savePrefs();

    document.querySelectorAll('[data-menu-choice]').forEach((btn) => {
      const active = btn.dataset.menuChoice === next;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    const toggleBtn = document.getElementById('sidebarToggleBtn');
    if (toggleBtn) {
      toggleBtn.title = next === 'dock' ? 'Switch back to Sidebar' : 'Collapse/Expand sidebar';
    }
  }

  function applySidebarCollapsed(collapsed) {
    prefs.sidebarCollapsed = Boolean(collapsed);
    const shell = document.getElementById('appShell');
    const toggleBtn = document.getElementById('sidebarToggleBtn');
    if (shell) shell.classList.toggle('is-sidebar-collapsed', prefs.sidebarCollapsed);
    if (toggleBtn) toggleBtn.setAttribute('aria-expanded', String(!prefs.sidebarCollapsed));
    savePrefs();
  }

  /* ------------------------------------------------------------------------
   * Helpers
   * ------------------------------------------------------------------------ */
  function toLocalDateKey(value) {
    const d = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function fmtCurrency(amount) {
    const num = Number(amount) || 0;
    return `₹${num.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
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

  function getSelectedSchoolId() {
    try {
      const val = (sessionStorage.getItem(SUPER_ADMIN_SCHOOL_KEY) || '').trim().toUpperCase();
      if (val && !/^[A-Z0-9]{7}$/.test(val)) {
        sessionStorage.removeItem(SUPER_ADMIN_SCHOOL_KEY);
        return '';
      }
      return val;
    } catch {
      return '';
    }
  }

  function setSelectedSchoolId(val) {
    try { sessionStorage.setItem(SUPER_ADMIN_SCHOOL_KEY, String(val || '').trim().toUpperCase()); } catch {}
  }

  function withSchoolQuery(path) {
    if (currentUser && currentUser.role === 'SUPER_ADMIN') {
      const sid = getSelectedSchoolId();
      if (sid && !path.includes('schoolId=')) {
        return `${path}${path.includes('?') ? '&' : '?'}schoolId=${encodeURIComponent(sid)}`;
      }
    }
    return path;
  }

  function statusBadgeClass(status) {
    switch (String(status || '').toLowerCase()) {
      case 'active':
      case 'enrolled':
      case 'published':
      case 'completed':
      case 'paid':
        return 'success';
      case 'scheduled':
      case 'ongoing':
      case 'verified':
        return 'info';
      case 'inactive':
      case 'draft':
      case 'partially paid':
      case 'pending':
        return 'warning';
      case 'suspended':
      case 'overdue':
      case 'cancelled':
      case 'rejected':
        return 'danger';
      default:
        return 'neutral';
    }
  }

  function navigateForKey(key) {
    if (key === 'logout') {
      confirmLogout();
      return;
    }
    if (key === 'dashboard') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (key === 'timetable' && currentUser && currentUser.role === 'TEACHER') {
      window.location.href = 'teacher-timetable.html';
      return;
    }
    if (NAV_ROUTES[key]) window.location.href = NAV_ROUTES[key];
  }

  async function apiGet(path) {
    const res = await fetch(`${apiBase}${withSchoolQuery(path)}`, {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      window.location.replace('login.html?reason=auth');
      return { ok: false, status: 401, data };
    }
    return { ok: res.ok && data.success !== false, status: res.status, data };
  }

  function showDashboardError(message) {
    const box = document.getElementById('dashboardAlertArea');
    if (!box) return;
    if (!message) {
      box.innerHTML = '';
      return;
    }
    box.innerHTML = `
      <div class="error-state-box" role="alert">
        <span><strong>Dashboard Error:</strong> ${escapeHtml(message)}</span>
        <button type="button" class="btn btn-secondary btn-sm" id="retryDashboardBtn">Retry</button>
      </div>
    `;
    document.getElementById('retryDashboardBtn')?.addEventListener('click', () => loadDashboardData());
  }

  function setCard(valueId, subId, valueText, subText) {
    const v = document.getElementById(valueId);
    const s = document.getElementById(subId);
    if (v) v.textContent = valueText;
    if (s) s.textContent = subText;
  }

  function setLoadingState() {
    setCard('statStudentsValue', 'statStudentsSub', '...', 'Loading...');
    setCard('statTeachersValue', 'statTeachersSub', '...', 'Loading...');
    setCard('statAttendanceValue', 'statAttendanceSub', '...', 'Loading...');
    setCard('statFeesCollectedValue', 'statFeesCollectedSub', '...', 'Loading...');
    document.getElementById('admissionsTableBody').innerHTML = '<tr><td colspan="5" class="empty-state">Loading recent admissions...</td></tr>';
  }

  function updateGreeting(pendingActions, { isAdmin, scopeSchoolId }) {
    const heading = document.getElementById('greetingHeading');
    const summary = document.getElementById('greetingSummary');
    const hour = new Date().getHours();
    const salutation = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    const firstName = currentUser && currentUser.fullName
      ? String(currentUser.fullName).trim().split(/\s+/)[0]
      : 'User';

    if (heading) heading.textContent = `${salutation}, ${firstName}`;
    if (!summary) return;

    if (!isAdmin) {
      summary.textContent = 'Here is your live academic overview for today.';
      return;
    }

    const parts = [];
    if (pendingActions.registrationRequests > 0) {
      parts.push(`<strong>${pendingActions.registrationRequests}</strong> pending registration${pendingActions.registrationRequests === 1 ? '' : 's'}`);
    }
    if (pendingActions.overdueInvoices > 0) {
      parts.push(`<strong>${escapeHtml(fmtCurrency(pendingActions.overdueAmount))}</strong> overdue (${pendingActions.overdueInvoices} invoice${pendingActions.overdueInvoices === 1 ? '' : 's'})`);
    }
    if (pendingActions.pendingLeaves > 0) {
      parts.push(`<strong>${pendingActions.pendingLeaves}</strong> pending leave${pendingActions.pendingLeaves === 1 ? '' : 's'}`);
    }

    const scopeLabel = scopeSchoolId ? `School ${escapeHtml(scopeSchoolId)}` : 'All schools';
    if (!parts.length) {
      summary.innerHTML = `${scopeLabel} &bull; No pending actions right now.`;
    } else {
      summary.innerHTML = `${scopeLabel} &bull; Action needed: ${parts.join(' &bull; ')}.`;
    }
  }

  function mountSuperAdminScopeBar() {
    if (!currentUser || currentUser.role !== 'SUPER_ADMIN') return;
    const mount = document.getElementById('superAdminScopeMount');
    if (!mount) return;
    mount.innerHTML = `
      <div class="school-scope-bar">
        <strong>Super Admin School Scope:</strong>
        <input type="text" id="dashSchoolIdInput" class="school-scope-input" maxlength="7" list="dashSchoolOptions" placeholder="All schools" value="${escapeHtml(getSelectedSchoolId())}" />
        <datalist id="dashSchoolOptions"></datalist>
        <button type="button" class="btn btn-primary btn-sm" id="dashApplySchoolBtn">Apply</button>
        <button type="button" class="btn btn-secondary btn-sm" id="dashClearSchoolBtn">All Schools</button>
        <span class="school-scope-hint">Enter a 7-character School Code to filter, or leave blank for system overview.</span>
      </div>
    `;
    apiGet(endpoints.SCHOOLS).then((r) => {
      if (!r.ok || !Array.isArray(r.data.data)) return;
      const dl = document.getElementById('dashSchoolOptions');
      if (dl) {
        dl.innerHTML = r.data.data
          .map((s) => `<option value="${escapeHtml(s.schoolId)}">${escapeHtml(s.name)} — ${escapeHtml(s.schoolId)}</option>`)
          .join('');
      }
    }).catch(() => {});
    document.getElementById('dashApplySchoolBtn').addEventListener('click', () => {
      const normalized = document.getElementById('dashSchoolIdInput').value.trim().toUpperCase();
      document.getElementById('dashSchoolIdInput').value = normalized;
      setSelectedSchoolId(normalized);
      loadDashboardData();
    });
    document.getElementById('dashClearSchoolBtn').addEventListener('click', () => {
      document.getElementById('dashSchoolIdInput').value = '';
      setSelectedSchoolId('');
      loadDashboardData();
    });
  }

  /* ------------------------------------------------------------------------
   * Floating Bottom Dock
   * ------------------------------------------------------------------------ */
  function buildFloatingDock(allowedKeys) {
    const dock = document.getElementById('floatingDock');
    if (!dock) return;

    const buttons = [];
    document.querySelectorAll('.sidebar-link[data-nav-key]').forEach((srcBtn) => {
      const key = srcBtn.dataset.navKey;
      if (!allowedKeys.includes(key) || key === 'logout') return;
      const svg = srcBtn.querySelector('svg');
      const label = srcBtn.getAttribute('title') || key;
      const isActive = key === 'dashboard';
      const badgeHtml = key === 'notifications'
        ? '<span class="dock-badge hidden" id="dockNotifCount">0</span>'
        : '';
      buttons.push(
        `<button type="button" class="dock-item ${isActive ? 'is-active' : ''}" data-dock-key="${escapeHtml(key)}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}" ${isActive ? 'aria-current="page"' : ''}>${svg ? svg.outerHTML : ''}${badgeHtml}</button>`
      );
    });

    dock.innerHTML = `
      ${buttons.join('')}
      <span class="dock-divider" aria-hidden="true"></span>
      <button type="button" class="dock-item" id="dockSwitchSidebarBtn" title="Switch back to Sidebar" aria-label="Switch back to Sidebar">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="3" />
          <line x1="9" y1="3" x2="9" y2="21" />
        </svg>
      </button>
      <button type="button" class="dock-item is-danger" data-dock-key="logout" title="Logout" aria-label="Logout">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
          <polyline points="16 17 21 12 16 7" />
          <line x1="21" y1="12" x2="9" y2="12" />
        </svg>
      </button>
    `;

    dock.querySelectorAll('[data-dock-key]').forEach((btn) => {
      btn.addEventListener('click', () => navigateForKey(btn.dataset.dockKey));
    });
    document.getElementById('dockSwitchSidebarBtn')?.addEventListener('click', () => applyMenuStyle('sidebar'));
  }

  /* ------------------------------------------------------------------------
   * Charts (100% real data, theme/dark-mode aware, clear empty states)
   * ------------------------------------------------------------------------ */
  function setChartEmptyNote(id, message) {
    const el = document.getElementById(id);
    if (!el) return;
    if (!message) {
      el.textContent = '';
      el.classList.add('hidden');
    } else {
      el.textContent = message;
      el.classList.remove('hidden');
    }
  }

  function renderFeesByMonthChart(feesByMonth = []) {
    lastFeesByMonth = Array.isArray(feesByMonth) ? feesByMonth : [];
    const canvas = document.getElementById('feesByMonthChart');
    if (!canvas || typeof window.Chart === 'undefined') {
      setChartEmptyNote('feesChartEmpty', 'Chart library could not load.');
      return;
    }
    if (feesByMonthChart) feesByMonthChart.destroy();

    const hasData = lastFeesByMonth.length > 0;
    setChartEmptyNote('feesChartEmpty', hasData ? '' : 'No fee payments recorded yet.');

    const labels = hasData ? lastFeesByMonth.map((row) => fmtMonthLabel(row.month)) : ['No payments'];
    const values = hasData ? lastFeesByMonth.map((row) => Number(row.amount) || 0) : [0];
    const palette = [
      '#38bdf8', '#818cf8', '#34d399', '#fbbf24', '#f472b6', '#a78bfa',
      '#fb7185', '#2dd4bf', '#60a5fa', '#f97316', '#4ade80', '#c084fc',
    ];
    const barColors = hasData
      ? values.map((_, idx) => palette[idx % palette.length])
      : [getThemeVar('--t-chart-primary', '#2563eb')];
    const grid = getThemeVar('--t-chart-grid', '#e2e8f0');
    const tick = getThemeVar('--t-chart-tick', '#475569');

    feesByMonthChart = new Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'Fees Collected (₹)',
            data: values,
            backgroundColor: barColors,
            borderRadius: 8,
            maxBarThickness: 44,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#0f172a',
            padding: 10,
            cornerRadius: 8,
            callbacks: {
              label: (ctx) => ` ${fmtCurrency(ctx.parsed.y)}`,
            },
          },
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: tick } },
          y: {
            beginAtZero: true,
            grid: { color: grid },
            border: { display: false },
            ticks: {
              color: tick,
              callback: (v) => fmtCurrency(v),
            },
          },
        },
      },
    });
  }

  function renderAttendance7DaysChart(dailyRows = []) {
    lastAttendance7Days = Array.isArray(dailyRows) ? dailyRows : [];
    const canvas = document.getElementById('attendanceChart');
    if (!canvas || typeof window.Chart === 'undefined') {
      setChartEmptyNote('attendanceChartEmpty', 'Chart library could not load.');
      return;
    }
    if (attendanceChart) attendanceChart.destroy();

    const totalLogged = lastAttendance7Days.reduce(
      (sum, d) => sum + (Number(d.present) || 0) + (Number(d.absent) || 0) + (Number(d.late) || 0) + (Number(d.leave) || 0),
      0
    );
    setChartEmptyNote(
      'attendanceChartEmpty',
      totalLogged > 0 ? '' : 'No attendance records logged in the last 7 days.'
    );

    const labels = lastAttendance7Days.length
      ? lastAttendance7Days.map((d) => fmtShortDay(d.date || d._id))
      : ['No data'];
    const present = lastAttendance7Days.length ? lastAttendance7Days.map((d) => Number(d.present) || 0) : [0];
    const absent = lastAttendance7Days.length ? lastAttendance7Days.map((d) => Number(d.absent) || 0) : [0];
    const late = lastAttendance7Days.length ? lastAttendance7Days.map((d) => Number(d.late) || 0) : [0];
    const grid = getThemeVar('--t-chart-grid', '#e2e8f0');
    const tick = getThemeVar('--t-chart-tick', '#475569');

    attendanceChart = new Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels,
        datasets: [
          { label: 'Present', data: present, backgroundColor: '#10b981', borderRadius: 6, barPercentage: 0.78 },
          { label: 'Absent', data: absent, backgroundColor: '#ef4444', borderRadius: 6, barPercentage: 0.78 },
          { label: 'Late', data: late, backgroundColor: '#f59e0b', borderRadius: 6, barPercentage: 0.78 },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'bottom', labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true, padding: 14, color: tick } },
          tooltip: { backgroundColor: '#0f172a', padding: 10, cornerRadius: 8 },
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: tick } },
          y: { beginAtZero: true, ticks: { precision: 0, color: tick }, grid: { color: grid }, border: { display: false } },
        },
      },
    });
  }

  function renderEnrollmentChart(enrollmentByClass = []) {
    lastEnrollmentByClass = Array.isArray(enrollmentByClass) ? enrollmentByClass : [];
    const canvas = document.getElementById('enrollmentChart');
    if (!canvas || typeof window.Chart === 'undefined') {
      setChartEmptyNote('enrollmentChartEmpty', 'Chart library could not load.');
      return;
    }
    if (enrollmentChart) enrollmentChart.destroy();

    const hasData = lastEnrollmentByClass.length > 0;
    setChartEmptyNote('enrollmentChartEmpty', hasData ? '' : 'No students enrolled yet.');

    const labels = hasData ? lastEnrollmentByClass.map((c) => c.className || 'Unassigned') : ['No students'];
    const values = hasData ? lastEnrollmentByClass.map((c) => Number(c.count) || 0) : [0];
    const palette = [
      '#38bdf8', '#818cf8', '#34d399', '#fbbf24', '#f472b6', '#a78bfa',
      '#fb7185', '#2dd4bf', '#60a5fa', '#f97316', '#4ade80', '#c084fc',
    ];
    const barColors = hasData
      ? values.map((_, idx) => palette[idx % palette.length])
      : [getThemeVar('--t-chart-primary', '#2563eb')];
    const grid = getThemeVar('--t-chart-grid', '#e2e8f0');
    const tick = getThemeVar('--t-chart-tick', '#475569');

    enrollmentChart = new Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'Students',
            data: values,
            backgroundColor: barColors,
            borderRadius: 8,
            maxBarThickness: 42,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { backgroundColor: '#0f172a', padding: 10, cornerRadius: 8 } },
        scales: {
          x: { grid: { display: false }, ticks: { color: tick } },
          y: { beginAtZero: true, ticks: { precision: 0, color: tick }, grid: { color: grid }, border: { display: false } },
        },
      },
    });
  }

  /* ------------------------------------------------------------------------
   * Pending Actions, Calendar, Admissions, Notifications
   * ------------------------------------------------------------------------ */
  function renderPendingActions(pendingActions) {
    const regCount = Number(pendingActions.registrationRequests || 0);
    const overdueCount = Number(pendingActions.overdueInvoices || 0);
    const overdueAmount = Number(pendingActions.overdueAmount || 0);
    const leaveCount = Number(pendingActions.pendingLeaves || 0);

    const regEl = document.getElementById('pendingRegCount');
    const regSub = document.getElementById('pendingRegSub');
    const regCard = document.getElementById('pendingRegCard');
    if (regEl) regEl.textContent = String(regCount);
    if (regSub) regSub.textContent = regCount > 0 ? 'Awaiting admin approval' : 'No pending registrations';
    if (regCard) regCard.classList.toggle('has-items', regCount > 0);

    const ovEl = document.getElementById('pendingOverdueCount');
    const ovSub = document.getElementById('pendingOverdueSub');
    const ovCard = document.getElementById('pendingOverdueCard');
    if (ovEl) ovEl.textContent = fmtCurrency(overdueAmount);
    if (ovSub) ovSub.textContent = overdueCount > 0 ? `${overdueCount} overdue invoice${overdueCount === 1 ? '' : 's'}` : 'No overdue invoices';
    if (ovCard) ovCard.classList.toggle('has-items', overdueCount > 0);

    const lvEl = document.getElementById('pendingLeavesCount');
    const lvSub = document.getElementById('pendingLeavesSub');
    const lvCard = document.getElementById('pendingLeavesCard');
    if (lvEl) lvEl.textContent = String(leaveCount);
    if (lvSub) lvSub.textContent = leaveCount > 0 ? 'Awaiting review' : 'No pending leave requests';
    if (lvCard) lvCard.classList.toggle('has-items', leaveCount > 0);
  }

  function addCalendarItem(dateKey, item) {
    if (!dateKey) return;
    if (!calendarEventsMap[dateKey]) calendarEventsMap[dateKey] = [];
    calendarEventsMap[dateKey].push(item);
  }

  function buildCalendarEvents(exams = [], notices = []) {
    calendarEventsMap = {};
    exams.forEach((ex) => {
      const startKey = toLocalDateKey(ex.startDate);
      const endKey = toLocalDateKey(ex.endDate);
      addCalendarItem(startKey, {
        kind: 'exam',
        title: `${ex.name} (starts)`,
        subtitle: `${ex.examType || 'Exam'} • ${ex.status || 'scheduled'}`,
      });
      if (endKey && endKey !== startKey) {
        addCalendarItem(endKey, {
          kind: 'exam',
          title: `${ex.name} (ends)`,
          subtitle: `${ex.examType || 'Exam'} • ${ex.status || 'scheduled'}`,
        });
      }
    });
    notices.forEach((n) => {
      addCalendarItem(toLocalDateKey(n.publishedAt || n.createdAt), {
        kind: 'event',
        title: n.title || 'School Notice',
        subtitle: n.notificationType || 'Announcement',
      });
    });
  }

  function renderCalendarDayEvents(dateKey) {
    const box = document.getElementById('calendarDayEvents');
    if (!box) return;
    const items = calendarEventsMap[dateKey] || [];
    const formatted = formatShortDate(dateKey);

    if (!items.length) {
      box.innerHTML = `<div class="empty-state" style="padding:0.55rem;">No exams or notices on ${escapeHtml(formatted)}.</div>`;
      return;
    }

    box.innerHTML = items
      .map(
        (ev) => `
          <div class="cal-event-row">
            <i class="cal-dot is-${escapeHtml(ev.kind)}" style="margin-top:6px;flex-shrink:0;" aria-hidden="true"></i>
            <div>
              <strong>${escapeHtml(ev.title)}</strong>
              <small>${escapeHtml(ev.subtitle)} &bull; ${escapeHtml(formatted)}</small>
            </div>
          </div>
        `
      )
      .join('');
  }

  function renderCalendar() {
    const grid = document.getElementById('calendarGrid');
    const monthLabel = document.getElementById('calMonthLabel');
    if (!grid) return;

    const year = calendarCursor.getFullYear();
    const month = calendarCursor.getMonth();
    const firstDay = new Date(year, month, 1);
    const startWeekday = firstDay.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const prevMonthDays = new Date(year, month, 0).getDate();
    const todayKey = toLocalDateKey(new Date());

    if (monthLabel) {
      monthLabel.textContent = firstDay.toLocaleString('en-US', { month: 'long', year: 'numeric' });
    }

    const cells = [];
    for (let i = startWeekday - 1; i >= 0; i -= 1) {
      cells.push({ date: new Date(year, month - 1, prevMonthDays - i), outside: true });
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      cells.push({ date: new Date(year, month, day), outside: false });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ date: new Date(year, month + 1, cells.length - startWeekday - daysInMonth + 1), outside: true });
    }

    grid.innerHTML = cells
      .map(({ date, outside }) => {
        const key = toLocalDateKey(date);
        const events = calendarEventsMap[key] || [];
        const kinds = [...new Set(events.map((e) => e.kind))].slice(0, 2);
        const cls = ['cal-day'];
        if (outside) cls.push('is-outside');
        if (key === todayKey) cls.push('is-today');
        if (key === selectedDateKey) cls.push('is-selected');
        const aria = `${date.toDateString()}${events.length ? `, ${events.length} scheduled item${events.length === 1 ? '' : 's'}` : ''}`;
        return `
          <button type="button" class="${cls.join(' ')}" data-cal-key="${escapeHtml(key)}" aria-label="${escapeHtml(aria)}" aria-pressed="${key === selectedDateKey}">
            <span>${date.getDate()}</span>
            <span class="cal-dots" aria-hidden="true">${kinds.map((k) => `<i class="cal-dot is-${escapeHtml(k)}"></i>`).join('')}</span>
          </button>
        `;
      })
      .join('');

    grid.querySelectorAll('[data-cal-key]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedDateKey = btn.dataset.calKey;
        renderCalendar();
        renderCalendarDayEvents(selectedDateKey);
      });
    });

    renderCalendarDayEvents(selectedDateKey);
  }

  function renderAdmissions(query = '') {
    const tbody = document.getElementById('admissionsTableBody');
    if (!tbody) return 0;

    const term = query.trim().toLowerCase();
    const filtered = admissionsState.filter(
      (s) =>
        !term ||
        String(s.fullName || '').toLowerCase().includes(term) ||
        String(s.admissionNumber || '').toLowerCase().includes(term) ||
        String(s.classId || '').toLowerCase().includes(term) ||
        String(s.status || '').toLowerCase().includes(term)
    );

    if (!filtered.length) {
      tbody.innerHTML = `<tr><td colspan="5" class="empty-state">${
        term ? `No admissions match "${escapeHtml(query)}".` : 'No students enrolled yet.'
      }</td></tr>`;
      return 0;
    }

    tbody.innerHTML = filtered
      .map((student) => {
        const name = student.fullName || [student.firstName, student.lastName].filter(Boolean).join(' ') || 'Student';
        const classLabel = [student.classId, student.sectionId ? `Section ${student.sectionId}` : ''].filter(Boolean).join(' - ') || '—';
        return `
          <tr>
            <td>
              <div class="student-cell">
                <span class="student-avatar" aria-hidden="true">${escapeHtml(getInitials(name))}</span>
                <div>
                  <span class="student-name">${escapeHtml(name)}</span>
                  <span class="student-id">${escapeHtml(student.admissionNumber || '—')}</span>
                </div>
              </div>
            </td>
            <td>${escapeHtml(classLabel)}</td>
            <td>${escapeHtml(formatShortDate(student.admissionDate || student.createdAt))}</td>
            <td><span class="badge badge-${escapeHtml(statusBadgeClass(student.status))}"><span class="badge-dot"></span>${escapeHtml(student.status || 'Active')}</span></td>
            <td>
              <a href="student-profile.html?id=${encodeURIComponent(student.id || student._id || '')}" class="btn btn-ghost btn-sm">View</a>
            </td>
          </tr>
        `;
      })
      .join('');

    return filtered.length;
  }

  function renderNotifications(unreadCountOverride = null) {
    const list = document.getElementById('notifList');
    const countBadge = document.getElementById('notifCountBadge');
    const sidebarCount = document.getElementById('sidebarNotifCount');
    const dockCount = document.getElementById('dockNotifCount');
    if (!list) return;

    const unreadCount = unreadCountOverride !== null
      ? Number(unreadCountOverride) || 0
      : notificationsState.filter((n) => !n.isRead).length;

    [countBadge, sidebarCount, dockCount].forEach((badge) => {
      if (!badge) return;
      badge.textContent = String(unreadCount);
      badge.classList.toggle('hidden', unreadCount === 0);
    });

    if (!notificationsState.length) {
      list.innerHTML = '<div class="empty-state" style="padding:1rem;">No notifications available.</div>';
      return;
    }

    list.innerHTML = notificationsState
      .slice(0, 6)
      .map(
        (item) => `
          <button type="button" class="notif-item ${item.isRead ? '' : 'is-unread'}" data-notif-id="${escapeHtml(item.id || item._id)}">
            <span class="notif-dot" aria-hidden="true"></span>
            <span class="notif-body">
              <strong>${escapeHtml(item.title)}</strong>
              <p>${escapeHtml(String(item.message || '').slice(0, 120))}</p>
              <time>${escapeHtml(formatShortDate(item.publishedAt || item.createdAt))}</time>
            </span>
          </button>
        `
      )
      .join('');

    list.querySelectorAll('[data-notif-id]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nid = btn.dataset.notifId;
        const r = await fetch(`${apiBase}${withSchoolQuery(`/notifications/${encodeURIComponent(nid)}/read`)}`, {
          method: 'PATCH',
          credentials: 'include',
          headers: { Accept: 'application/json' },
        });
        if (r.ok) {
          const target = notificationsState.find((n) => String(n.id || n._id) === nid);
          if (target) target.isRead = true;
          renderNotifications();
        }
      });
    });
  }

  /* ------------------------------------------------------------------------
   * Live Data Loader (GET /api/dashboard for admins, safe fallback for TEACHER)
   * ------------------------------------------------------------------------ */
  async function loadAdminDashboard() {
    const isSuperAdmin = currentUser.role === 'SUPER_ADMIN';
    const hasSchoolScope = !isSuperAdmin || /^[A-Z0-9]{7}$/.test(getSelectedSchoolId());

    const [dashRes, notifRes, unreadRes] = await Promise.all([
      apiGet(endpoints.DASHBOARD),
      hasSchoolScope ? apiGet(`${endpoints.NOTIFICATIONS}?limit=30`) : Promise.resolve({ ok: false, skipped: true }),
      hasSchoolScope ? apiGet(`${endpoints.NOTIFICATIONS}/unread-count`) : Promise.resolve({ ok: false, skipped: true }),
    ]);

    if (!dashRes.ok) {
      showDashboardError((dashRes.data && dashRes.data.message) || 'Could not load dashboard metrics from GET /api/dashboard.');
      setCard('statStudentsValue', 'statStudentsSub', '—', 'Unavailable');
      setCard('statTeachersValue', 'statTeachersSub', '—', 'Unavailable');
      setCard('statAttendanceValue', 'statAttendanceSub', '—', 'Unavailable');
      setCard('statFeesCollectedValue', 'statFeesCollectedSub', '—', 'Unavailable');
      renderFeesByMonthChart([]);
      renderAttendance7DaysChart([]);
      renderEnrollmentChart([]);
      admissionsState = [];
      renderAdmissions();
      return;
    }

    const d = dashRes.data;
    const s = d.summary || {};
    const att = s.todayAttendance || {};

    setCard(
      'statStudentsValue',
      'statStudentsSub',
      Number(s.totalStudents || 0).toLocaleString('en-IN'),
      `${Number(s.activeStudents || 0).toLocaleString('en-IN')} active`
    );
    setCard(
      'statTeachersValue',
      'statTeachersSub',
      Number(s.totalTeachers || 0).toLocaleString('en-IN'),
      `${Number(s.activeTeachers || 0).toLocaleString('en-IN')} active staff`
    );
    setCard(
      'statAttendanceValue',
      'statAttendanceSub',
      att.totalRecords > 0 ? `${att.attendancePercentage || 0}%` : '—',
      att.totalRecords > 0 ? `${att.present || 0} present / ${att.totalRecords} marked` : 'Not marked today'
    );
    setCard(
      'statFeesCollectedValue',
      'statFeesCollectedSub',
      fmtCurrency(s.feesCollected || 0),
      s.totalBilled > 0
        ? `of ${fmtCurrency(s.totalBilled)} billed • ${s.paidInvoices || 0} paid`
        : 'No invoices billed yet'
    );

    renderPendingActions(d.pendingActions || {});
    renderFeesByMonthChart((d.charts && d.charts.feesByMonth) || []);
    renderAttendance7DaysChart((d.charts && d.charts.attendanceLast7Days) || []);
    renderEnrollmentChart(d.studentsByClass || []);

    admissionsState = Array.isArray(d.recentAdmissions) ? d.recentAdmissions : [];
    renderAdmissions();

    examsState = Array.isArray(d.upcomingExams) ? d.upcomingExams : [];
    notificationsState = notifRes.ok && Array.isArray(notifRes.data.data) ? notifRes.data.data : [];
    const unreadCount = unreadRes.ok && unreadRes.data && unreadRes.data.data
      ? Number(unreadRes.data.data.unreadCount || 0)
      : null;
    renderNotifications(unreadCount);

    buildCalendarEvents(examsState, notificationsState);
    renderCalendar();
    updateGreeting(d.pendingActions || {}, {
      isAdmin: true,
      scopeSchoolId: d.scope && d.scope.schoolId ? d.scope.schoolId : null,
    });
  }

  async function loadTeacherDashboard() {
    const todayStr = toLocalDateKey(new Date());
    const [stuR, acadR, attTodayR, attWeekR, examsR, notifR] = await Promise.all([
      apiGet(endpoints.STUDENT_STATS),
      apiGet(endpoints.ACADEMIC_STATS),
      apiGet(`${endpoints.STUDENT_ATTENDANCE_REPORT}?period=daily&startDate=${todayStr}&endDate=${todayStr}`),
      apiGet(`${endpoints.STUDENT_ATTENDANCE_REPORT}?period=weekly`),
      apiGet(`${endpoints.EXAMINATIONS}?limit=20`),
      apiGet(`${endpoints.NOTIFICATIONS}?limit=30`),
    ]);

    const stuStats = stuR.ok && stuR.data.stats ? stuR.data.stats : null;
    setCard(
      'statStudentsValue',
      'statStudentsSub',
      stuStats ? Number(stuStats.totalStudents || 0).toLocaleString('en-IN') : '—',
      stuStats ? `${stuStats.activeStudents || 0} active` : 'Unavailable'
    );
    setCard('statTeachersValue', 'statTeachersSub', '—', 'Admin only');
    setCard('statFeesCollectedValue', 'statFeesCollectedSub', '—', 'Admin only');

    const attToday = attTodayR.ok && attTodayR.data.report ? attTodayR.data.report.summary : null;
    setCard(
      'statAttendanceValue',
      'statAttendanceSub',
      attToday && attToday.totalRecords > 0 ? `${attToday.attendancePercentage || 0}%` : '—',
      attToday && attToday.totalRecords > 0 ? `${attToday.present || 0} present today` : 'Not marked today'
    );

    renderFeesByMonthChart([]);
    setChartEmptyNote('feesChartEmpty', 'Fee charts are restricted to administrators.');
    renderAttendance7DaysChart((attWeekR.ok && attWeekR.data.report && attWeekR.data.report.dailyTrend) || []);
    renderEnrollmentChart((acadR.ok && acadR.data.stats && acadR.data.stats.enrollmentByClass) || []);

    admissionsState = [];
    renderAdmissions();

    examsState = examsR.ok && Array.isArray(examsR.data.examinations) ? examsR.data.examinations : [];
    notificationsState = notifR.ok && Array.isArray(notifR.data.data) ? notifR.data.data : [];
    renderNotifications();

    buildCalendarEvents(examsState, notificationsState);
    renderCalendar();
    updateGreeting({}, { isAdmin: false, scopeSchoolId: currentUser.schoolId || null });
  }

  async function loadDashboardData() {
    showDashboardError('');
    setLoadingState();

    const isAdmin = currentUser && (currentUser.role === 'SUPER_ADMIN' || currentUser.role === 'SCHOOL_ADMIN');
    if (isAdmin) {
      await loadAdminDashboard();
    } else {
      await loadTeacherDashboard();
    }
  }

  /* ------------------------------------------------------------------------
   * Auth & Shell Controls
   * ------------------------------------------------------------------------ */
  async function verifySessionOrRedirect() {
    try {
      const response = await fetch(`${apiBase}${endpoints.ME}`, {
        method: 'GET',
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) {
        window.location.replace('login.html?reason=auth');
        return null;
      }
      const data = await response.json().catch(() => null);
      if (!data || !data.success || !data.user) {
        window.location.replace('login.html?reason=auth');
        return null;
      }
      return data.user;
    } catch {
      window.location.replace('login.html?reason=auth');
      return null;
    }
  }

  function applyUserProfileToUI(user) {
    const displayName = user.fullName || user.email || 'User';
    const roleLabel = user.roleLabel || user.role || 'Member';
    const set = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
    set('userAvatar', getInitials(displayName));
    set('userDisplayName', displayName);
    set('userRoleLabel', roleLabel);
    set('dropdownUserName', displayName);
    set('dropdownUserEmail', user.email || '');

    const allowedKeys = ROLE_VISIBLE_MENUS[user.role] || ['dashboard', 'logout'];
    document.querySelectorAll('.sidebar-link[data-nav-key]').forEach((btn) => {
      const li = btn.closest('li');
      if (li) li.classList.toggle('hidden', !allowedKeys.includes(btn.dataset.navKey));
    });

    buildFloatingDock(allowedKeys);

    const isAdmin = user.role === 'SUPER_ADMIN' || user.role === 'SCHOOL_ADMIN';
    if (!isAdmin) {
      document.getElementById('qaAddStudent')?.classList.add('hidden');
      document.getElementById('qaAddTeacher')?.classList.add('hidden');
      document.getElementById('pendingActionsSection')?.classList.add('hidden');
      document.getElementById('feeReportsLink')?.classList.add('hidden');
      document.querySelectorAll('[data-admin-only="true"]').forEach((el) => el.classList.add('hidden'));
    }
  }

  function confirmLogout() {
    openModal({
      title: 'Sign Out of SmartSchool',
      bodyHtml: '<p>Are you sure you want to end your current session?</p>',
      actions: [
        { label: 'Cancel', variant: 'secondary' },
        {
          label: 'Logout',
          variant: 'danger',
          onClick: async () => {
            closeModal();
            try {
              await fetch(`${apiBase}${endpoints.LOGOUT}`, { method: 'POST', credentials: 'include' });
            } catch {
              // Proceed with redirect
            }
            window.location.replace('login.html?reason=logout');
          },
        },
      ],
    });
  }

  function openChangePasswordModal() {
    openModal({
      title: 'Change Password',
      bodyHtml: `
        <div id="changePwdFeedback"></div>
        <div class="form-group mt-3"><label class="form-label" for="cpCurrent">Current Password</label><input type="password" id="cpCurrent" class="form-control" /></div>
        <div class="form-group"><label class="form-label" for="cpNew">New Password</label><input type="password" id="cpNew" class="form-control" /></div>
        <div class="form-group mb-0"><label class="form-label" for="cpConfirm">Confirm New Password</label><input type="password" id="cpConfirm" class="form-control" /></div>
      `,
      actions: [
        { label: 'Cancel', variant: 'secondary' },
        {
          label: 'Update Password',
          variant: 'primary',
          onClick: async () => {
            const feedback = document.getElementById('changePwdFeedback');
            const currentPassword = document.getElementById('cpCurrent').value;
            const newPassword = document.getElementById('cpNew').value;
            const confirmPassword = document.getElementById('cpConfirm').value;
            const res = await fetch(`${apiBase}${endpoints.CHANGE_PASSWORD}`, {
              method: 'POST',
              credentials: 'include',
              headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
              body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data.success) {
              closeModal();
              showToast('Password Updated', data.message || 'Password changed.', 'success');
            } else if (feedback) {
              feedback.innerHTML = `<div class="alert alert-danger">${escapeHtml(data.message || 'Update failed.')}</div>`;
            }
          },
        },
      ],
    });
  }

  function bindSidebar() {
    const sidebar = document.getElementById('sidebar');
    const backdrop = document.getElementById('sidebarBackdrop');
    const toggleBtn = document.getElementById('sidebarToggleBtn');
    const collapseBtn = document.getElementById('sidebarCollapseBtn');
    const closeBtn = document.getElementById('sidebarCloseBtn');
    const isMobile = () => window.matchMedia('(max-width: 992px)').matches;

    const closeMobile = () => {
      sidebar?.classList.remove('is-mobile-open');
      backdrop?.classList.remove('is-visible');
      document.body.style.overflow = '';
    };

    toggleBtn?.addEventListener('click', () => {
      if (prefs.menuStyle === 'dock') {
        applyMenuStyle('sidebar');
        return;
      }
      if (isMobile()) {
        const open = sidebar.classList.toggle('is-mobile-open');
        backdrop.classList.toggle('is-visible', open);
        document.body.style.overflow = open ? 'hidden' : '';
      } else {
        applySidebarCollapsed(!prefs.sidebarCollapsed);
      }
    });

    collapseBtn?.addEventListener('click', () => applySidebarCollapsed(!prefs.sidebarCollapsed));
    closeBtn?.addEventListener('click', closeMobile);
    backdrop?.addEventListener('click', closeMobile);
    document.getElementById('switchToDockBtn')?.addEventListener('click', () => {
      closeMobile();
      applyMenuStyle('dock');
    });

    document.querySelectorAll('.sidebar-link[data-nav-key]').forEach((btn) => {
      btn.addEventListener('click', () => {
        closeMobile();
        navigateForKey(btn.dataset.navKey);
      });
    });
  }

  function bindDropdowns() {
    const pairs = [
      ['themeToggleBtn', 'themeDropdown'],
      ['notifToggleBtn', 'notifDropdown'],
      ['profileToggleBtn', 'profileDropdown'],
    ];
    const closeAll = () => pairs.forEach(([b, m]) => {
      document.getElementById(b)?.setAttribute('aria-expanded', 'false');
      document.getElementById(m)?.classList.remove('is-open');
    });

    pairs.forEach(([bId, mId]) => {
      const btn = document.getElementById(bId);
      const menu = document.getElementById(mId);
      if (!btn || !menu) return;
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const willOpen = !menu.classList.contains('is-open');
        closeAll();
        if (willOpen) {
          menu.classList.add('is-open');
          btn.setAttribute('aria-expanded', 'true');
        }
      });
      menu.addEventListener('click', (ev) => ev.stopPropagation());
    });

    document.addEventListener('click', closeAll);
    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') closeAll();
    });

    document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
      btn.addEventListener('click', () => applyTheme(btn.dataset.themeChoice));
    });
    document.querySelectorAll('[data-menu-choice]').forEach((btn) => {
      btn.addEventListener('click', () => applyMenuStyle(btn.dataset.menuChoice));
    });

    document.getElementById('markAllReadBtn')?.addEventListener('click', async () => {
      await fetch(`${apiBase}${withSchoolQuery('/notifications/read-all')}`, { method: 'PATCH', credentials: 'include' });
      notificationsState.forEach((n) => { n.isRead = true; });
      renderNotifications(0);
    });
    document.getElementById('viewAllNotifBtn')?.addEventListener('click', () => {
      window.location.href = 'notifications.html';
    });
    document.getElementById('menuProfileInfo')?.addEventListener('click', () => {
      closeAll();
      if (!currentUser) return;
      openModal({
        title: 'Account Profile',
        bodyHtml: `<div class="detail-grid"><div class="detail-item"><span class="detail-label">Name</span><span class="detail-value">${escapeHtml(currentUser.fullName)}</span></div><div class="detail-item"><span class="detail-label">Role</span><span class="detail-value">${escapeHtml(currentUser.roleLabel || currentUser.role)}</span></div><div class="detail-item" style="grid-column:1/-1;"><span class="detail-label">Email</span><span class="detail-value">${escapeHtml(currentUser.email)}</span></div></div>`,
        actions: [{ label: 'Close', variant: 'primary' }],
      });
    });
    document.getElementById('menuChangePasswordBtn')?.addEventListener('click', () => { closeAll(); openChangePasswordModal(); });
    document.getElementById('menuSettingsBtn')?.addEventListener('click', () => { window.location.href = 'registration-requests.html'; });
    document.getElementById('menuLogoutBtn')?.addEventListener('click', () => { closeAll(); confirmLogout(); });
  }

  function bindControls() {
    const input = document.getElementById('dashboardSearch');
    const clearBtn = document.getElementById('searchClearBtn');
    const banner = document.getElementById('searchBanner');
    const bannerText = document.getElementById('searchBannerText');
    const resetBtn = document.getElementById('searchBannerReset');

    const applyFilter = () => {
      const q = input ? input.value : '';
      const count = renderAdmissions(q);
      clearBtn?.classList.toggle('is-visible', Boolean(q));
      if (banner && bannerText) {
        if (q.trim()) {
          banner.classList.remove('hidden');
          bannerText.textContent = `Filtered by "${q.trim()}": ${count} matching admission${count === 1 ? '' : 's'}.`;
        } else {
          banner.classList.add('hidden');
        }
      }
    };

    input?.addEventListener('input', applyFilter);
    clearBtn?.addEventListener('click', () => { if (input) input.value = ''; applyFilter(); });
    resetBtn?.addEventListener('click', () => { if (input) input.value = ''; applyFilter(); });

    document.getElementById('calPrevBtn')?.addEventListener('click', () => {
      calendarCursor = new Date(calendarCursor.getFullYear(), calendarCursor.getMonth() - 1, 1);
      renderCalendar();
    });
    document.getElementById('calNextBtn')?.addEventListener('click', () => {
      calendarCursor = new Date(calendarCursor.getFullYear(), calendarCursor.getMonth() + 1, 1);
      renderCalendar();
    });
    document.getElementById('calTodayBtn')?.addEventListener('click', () => {
      calendarCursor = new Date();
      selectedDateKey = toLocalDateKey(new Date());
      renderCalendar();
    });

    document.getElementById('printSummaryBtn')?.addEventListener('click', () => window.print());
  }

  /* ------------------------------------------------------------------------
   * Initialize
   * ------------------------------------------------------------------------ */
  document.addEventListener('DOMContentLoaded', async () => {
    currentUser = await verifySessionOrRedirect();
    if (!currentUser) return;

    if (currentUser.role === 'STUDENT') {
      window.location.replace('student-portal.html');
      return;
    }
    if (currentUser.role === 'PARENT') {
      window.location.replace('parent-portal.html');
      return;
    }

    document.getElementById('appShell')?.classList.remove('hidden');
    applyTheme(prefs.theme, false);
    applyColorMode();
    applySidebarCollapsed(prefs.sidebarCollapsed);
    applyMenuStyle(prefs.menuStyle);
    applyUserProfileToUI(currentUser);
    mountSuperAdminScopeBar();
    bindSidebar();
    bindDropdowns();
    bindControls();
    await loadDashboardData();
  });
})();
