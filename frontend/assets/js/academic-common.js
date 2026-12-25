/**
 * SmartSchool Academic Management Shared Helpers (academic-common.js)
 * Renders the shared sidebar/subnav and provides authenticated fetch helpers.
 */
(function () {
  'use strict';

  const { config, escapeHtml, requireAuth, initAppShell, showToast } = window.SmartSchool;
  const apiBase = config.API_BASE_URL;

  const ACADEMIC_TABS = [
    { key: 'overview', label: 'Overview', href: 'academic.html' },
    { key: 'sessions', label: 'Sessions', href: 'academic-sessions.html' },
    { key: 'classes', label: 'Classes', href: 'classes.html' },
    { key: 'sections', label: 'Sections', href: 'sections.html' },
    { key: 'subjects', label: 'Subjects', href: 'subjects.html' },
    { key: 'assignments', label: 'Teacher Assignments', href: 'teacher-assignments.html' },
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

  function renderAcademicLayout(activeKey) {
    const sidebarNav = document.getElementById('academicSidebarNav');
    if (sidebarNav) {
      sidebarNav.innerHTML = `
        <div class="nav-section-label">Overview</div>
        <ul class="sidebar-menu">
          <li><a href="dashboard.html" class="sidebar-link"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/></svg><span class="sidebar-link-text">Dashboard</span></a></li>
        </ul>
        <div class="nav-section-label">People</div>
        <ul class="sidebar-menu">
          <li><a href="students.html" class="sidebar-link"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg><span class="sidebar-link-text">Students</span></a></li>
          <li><a href="teachers.html" class="sidebar-link"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg><span class="sidebar-link-text">Teachers &amp; Staff</span></a></li>
        </ul>
        <div class="nav-section-label">Academic Setup</div>
        <ul class="sidebar-menu">
          ${ACADEMIC_TABS.map(
            (t) => `<li><a href="${t.href}" class="sidebar-link ${t.key === activeKey ? 'is-active' : ''}" ${t.key === activeKey ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg><span class="sidebar-link-text">${escapeHtml(t.label)}</span></a></li>`
          ).join('')}
        </ul>
      `;
    }

    const subnav = document.getElementById('academicSubnav');
    if (subnav) {
      subnav.innerHTML = ACADEMIC_TABS.map(
        (t) => `<a href="${t.href}" class="academic-tab ${t.key === activeKey ? 'is-active' : ''}">${escapeHtml(t.label)}</a>`
      ).join('');
    }
  }

  function showPageAlert(containerId, type, message) {
    const el = document.getElementById(containerId);
    if (!el) return;
    el.innerHTML = message
      ? `<div class="alert alert-${escapeHtml(type)} mb-3" role="alert"><div>${escapeHtml(message)}</div></div>`
      : '';
  }

  function buildSchoolIdFieldHtml(user, fieldId = 'modalSchoolId') {
    if (user.role !== 'SUPER_ADMIN') return '';
    return `
      <div class="field mb-2">
        <label for="${fieldId}">School ID (7-character code) <span class="req">*</span></label>
        <input type="text" id="${fieldId}" class="field-input" maxlength="7" placeholder="e.g. A7K2M9Q" style="text-transform:uppercase;" required />
      </div>
    `;
  }

  function renderSessionOptions(sessions, selectedId = '') {
    if (!sessions || !sessions.length) {
      return '<option value="">No sessions available</option>';
    }
    return sessions
      .map(
        (s) =>
          `<option value="${escapeHtml(s.id || s._id)}" ${(s.id || s._id) === selectedId ? 'selected' : ''}>${escapeHtml(s.name)}${s.isCurrent ? ' (Current)' : ''}</option>`
      )
      .join('');
  }

  async function initAcademicPage(activeKey) {
    const user = await requireAuth();
    if (!user) return null;
    initAppShell(user);
    renderAcademicLayout(activeKey);
    return {
      user,
      canManage: user.role === 'SUPER_ADMIN' || user.role === 'SCHOOL_ADMIN',
      apiRequest,
      showPageAlert,
      buildSchoolIdFieldHtml,
      renderSessionOptions,
      showToast,
    };
  }

  window.AcademicUI = {
    initAcademicPage,
    apiRequest,
    showPageAlert,
    buildSchoolIdFieldHtml,
    renderSessionOptions,
  };
})();
