/**
 * Shared Attendance Module UI Helpers (attendance-common.js)
 */
(function () {
  'use strict';

  const { config, escapeHtml, requireAuth, initAppShell, showToast } = window.SmartSchool;
  const apiBase = config.API_BASE_URL;

  const TABS = [
    { key: 'student-att', label: 'Student Attendance', href: 'attendance.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'] },
    { key: 'teacher-att', label: 'Teacher Attendance', href: 'teacher-attendance.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'] },
    { key: 'leaves', label: 'Leave Management', href: 'leave-management.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER', 'STUDENT', 'PARENT'] },
    { key: 'reports', label: 'Reports', href: 'attendance-reports.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER', 'STUDENT', 'PARENT'] },
  ];

  async function apiRequest(endpoint, options = {}) {
    const isFormData = options.body instanceof FormData;
    const headers = {
      Accept: 'application/json',
      ...(!isFormData && options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    };
    const res = await fetch(`${apiBase}${endpoint}`, {
      credentials: 'include',
      ...options,
      headers,
    });
    if (res.status === 401) {
      window.location.replace('login.html?reason=auth');
      return { ok: false, status: 401, data: { message: 'Session expired.' } };
    }
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok && data.success !== false, status: res.status, data };
  }

  function statusBadgeClass(status) {
    switch (String(status).toLowerCase()) {
      case 'present':
      case 'approved':
        return 'success';
      case 'absent':
      case 'rejected':
        return 'danger';
      case 'late':
      case 'pending':
        return 'warning';
      case 'leave':
        return 'info';
      default:
        return 'neutral';
    }
  }

  function todayISO() {
    return new Date().toISOString().split('T')[0];
  }

  function renderNav(activeKey, role) {
    const visibleTabs = TABS.filter((t) => t.roles.includes(role));
    const nav = document.getElementById('attendanceSidebarNav');
    if (nav) {
      nav.innerHTML = `
        <div class="nav-section-label">Overview</div>
        <ul class="sidebar-menu">
          <li><a href="dashboard.html" class="sidebar-link"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/></svg><span class="sidebar-link-text">Dashboard</span></a></li>
        </ul>
        <div class="nav-section-label">People &amp; Setup</div>
        <ul class="sidebar-menu">
          <li><a href="students.html" class="sidebar-link"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg><span class="sidebar-link-text">Students</span></a></li>
          <li><a href="teachers.html" class="sidebar-link"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg><span class="sidebar-link-text">Teachers</span></a></li>
          <li><a href="academic.html" class="sidebar-link"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg><span class="sidebar-link-text">Academic</span></a></li>
        </ul>
        <div class="nav-section-label">Attendance</div>
        <ul class="sidebar-menu">
          ${visibleTabs
            .map(
              (t) => `<li><a href="${t.href}" class="sidebar-link ${t.key === activeKey ? 'is-active' : ''}" ${t.key === activeKey ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg><span class="sidebar-link-text">${escapeHtml(t.label)}</span></a></li>`
            )
            .join('')}
        </ul>
      `;
    }

    const sub = document.getElementById('attendanceSubnav');
    if (sub) {
      sub.innerHTML = visibleTabs
        .map((t) => `<a href="${t.href}" class="academic-tab ${t.key === activeKey ? 'is-active' : ''}">${escapeHtml(t.label)}</a>`)
        .join('');
    }
  }

  function showAlert(id, type, message) {
    const el = document.getElementById(id);
    if (!el) return;
    el.innerHTML = message
      ? `<div class="alert alert-${escapeHtml(type)} mb-3" role="alert"><div>${escapeHtml(message)}</div></div>`
      : '';
  }

  async function initAttendancePage(activeKey) {
    const user = await requireAuth();
    if (!user) return null;
    initAppShell(user);
    renderNav(activeKey, user.role);
    return {
      user,
      isAdmin: user.role === 'SUPER_ADMIN' || user.role === 'SCHOOL_ADMIN',
      canMarkStudents: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'].includes(user.role),
      apiRequest,
      statusBadgeClass,
      todayISO,
      showAlert,
      showToast,
    };
  }

  window.AttendanceUI = { initAttendancePage, apiRequest, statusBadgeClass, todayISO, showAlert };
})();
