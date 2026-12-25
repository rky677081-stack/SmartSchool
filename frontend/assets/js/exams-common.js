/**
 * Shared Examination UI Helpers (exams-common.js)
 */
(function () {
  'use strict';

  const { config, escapeHtml, requireAuth, initAppShell, showToast } = window.SmartSchool;
  const apiBase = config.API_BASE_URL;

  const TABS = [
    { key: 'exams', label: 'Examinations', href: 'examinations.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'] },
    { key: 'schedule', label: 'Exam Schedule', href: 'exam-schedule.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER', 'STUDENT', 'PARENT'] },
    { key: 'marks', label: 'Marks Entry', href: 'marks-entry.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'] },
    { key: 'results', label: 'Results & Analytics', href: 'results.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER', 'STUDENT', 'PARENT'] },
    { key: 'report', label: 'Report Card', href: 'report-card.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER', 'STUDENT', 'PARENT'] },
  ];

  async function apiRequest(endpoint, options = {}) {
    const res = await fetch(`${apiBase}${endpoint}`, {
      credentials: 'include',
      ...options,
      headers: {
        Accept: 'application/json',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {}),
      },
    });
    if (res.status === 401) {
      window.location.replace('login.html?reason=auth');
      return { ok: false, status: 401, data: { message: 'Session expired.' } };
    }
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok && data.success !== false, status: res.status, data };
  }

  function examStatusBadge(status) {
    switch (String(status).toLowerCase()) {
      case 'published':
      case 'pass':
        return 'success';
      case 'scheduled':
      case 'ongoing':
        return 'info';
      case 'completed':
        return 'primary';
      case 'fail':
        return 'danger';
      case 'absent':
        return 'warning';
      default:
        return 'neutral';
    }
  }

  function renderNav(activeKey, role) {
    const visible = TABS.filter((t) => t.roles.includes(role));
    const nav = document.getElementById('examsSidebarNav');
    if (nav) {
      nav.innerHTML = `
        <div class="nav-section-label">Overview</div>
        <ul class="sidebar-menu">
          <li><a href="dashboard.html" class="sidebar-link"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/></svg><span class="sidebar-link-text">Dashboard</span></a></li>
        </ul>
        <div class="nav-section-label">Core</div>
        <ul class="sidebar-menu">
          <li><a href="students.html" class="sidebar-link"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg><span class="sidebar-link-text">Students</span></a></li>
          <li><a href="academic.html" class="sidebar-link"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg><span class="sidebar-link-text">Academic</span></a></li>
          <li><a href="attendance.html" class="sidebar-link"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg><span class="sidebar-link-text">Attendance</span></a></li>
        </ul>
        <div class="nav-section-label">Examinations</div>
        <ul class="sidebar-menu">
          ${visible
            .map(
              (t) => `<li><a href="${t.href}" class="sidebar-link ${t.key === activeKey ? 'is-active' : ''}" ${t.key === activeKey ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg><span class="sidebar-link-text">${escapeHtml(t.label)}</span></a></li>`
            )
            .join('')}
        </ul>
      `;
    }

    const sub = document.getElementById('examsSubnav');
    if (sub) {
      sub.innerHTML = visible
        .map((t) => `<a href="${t.href}" class="academic-tab ${t.key === activeKey ? 'is-active' : ''}">${escapeHtml(t.label)}</a>`)
        .join('');
    }
  }

  function showAlert(id, type, msg) {
    const el = document.getElementById(id);
    if (!el) return;
    el.innerHTML = msg ? `<div class="alert alert-${escapeHtml(type)} mb-3" role="alert"><div>${escapeHtml(msg)}</div></div>` : '';
  }

  async function initExamsPage(activeKey) {
    const user = await requireAuth();
    if (!user) return null;
    initAppShell(user);
    renderNav(activeKey, user.role);
    return {
      user,
      isAdmin: user.role === 'SUPER_ADMIN' || user.role === 'SCHOOL_ADMIN',
      canEnterMarks: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'].includes(user.role),
      apiRequest,
      examStatusBadge,
      showAlert,
      showToast,
    };
  }

  window.ExamsUI = { initExamsPage, apiRequest, examStatusBadge, showAlert };
})();
