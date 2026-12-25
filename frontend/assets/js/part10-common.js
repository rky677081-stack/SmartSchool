/**
 * Shared Part 10 UI Helpers (Timetable, Assignments, Library, Notifications)
 */
(function () {
  'use strict';

  const { config, escapeHtml, requireAuth, initAppShell, showToast } = window.SmartSchool;
  const apiBase = config.API_BASE_URL;
  const SCHOOL_KEY = 'smartschool_superadmin_part10_school';

  const MODULE_TABS = {
    timetable: {
      title: 'Timetable',
      tabs: [
        { key: 'view', label: 'Class Timetable', href: 'timetable.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER', 'STUDENT', 'PARENT'] },
        { key: 'teacher', label: 'Teacher Timetable', href: 'teacher-timetable.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'] },
        { key: 'manage', label: 'Manage Timetable', href: 'manage-timetable.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'] },
        { key: 'periods', label: 'Periods & Days', href: 'periods.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'] },
      ],
    },
    assignments: {
      title: 'Assignments',
      tabs: [
        { key: 'list', label: 'Assignments', href: 'assignments.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER', 'STUDENT', 'PARENT'] },
        { key: 'create', label: 'Create Assignment', href: 'create-assignment.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'] },
      ],
    },
    library: {
      title: 'Library',
      tabs: [
        { key: 'dashboard', label: 'Dashboard', href: 'library.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER', 'STUDENT', 'PARENT'] },
        { key: 'books', label: 'Books Catalog', href: 'library-books.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER', 'STUDENT', 'PARENT'] },
        { key: 'add-book', label: 'Add Book', href: 'add-book.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'] },
        { key: 'issue', label: 'Issue Book', href: 'book-issue.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'] },
        { key: 'return', label: 'Return & Renew', href: 'book-return.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'] },
        { key: 'reports', label: 'Overdue & Reports', href: 'library-reports.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'] },
      ],
    },
    notifications: {
      title: 'Notifications',
      tabs: [
        { key: 'inbox', label: 'My Notifications', href: 'notifications.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER', 'STUDENT', 'PARENT'] },
        { key: 'announcements', label: 'Announcements', href: 'announcements.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'] },
        { key: 'create', label: 'New Announcement', href: 'create-announcement.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'] },
      ],
    },
  };

  function getSelectedSchoolId() {
    try { return (sessionStorage.getItem(SCHOOL_KEY) || '').trim(); } catch { return ''; }
  }

  function setSelectedSchoolId(val) {
    try { sessionStorage.setItem(SCHOOL_KEY, String(val || '').trim()); } catch {}
  }

  function appendSchoolParam(endpoint, user) {
    if (user && user.role === 'SUPER_ADMIN') {
      const sid = getSelectedSchoolId();
      if (sid && !endpoint.includes('schoolId=')) {
        return `${endpoint}${endpoint.includes('?') ? '&' : '?'}schoolId=${encodeURIComponent(sid)}`;
      }
    }
    return endpoint;
  }

  function fmtDate(val) {
    if (!val) return '—';
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  }

  function fmtMoney(val) {
    const n = Number(val) || 0;
    return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function statusBadge(status) {
    switch (String(status || '').toLowerCase()) {
      case 'published':
      case 'active':
      case 'reviewed':
      case 'returned':
        return 'success';
      case 'submitted':
      case 'issued':
      case 'pending':
        return 'info';
      case 'late':
      case 'returned for correction':
      case 'draft':
        return 'warning';
      case 'overdue':
      case 'closed':
      case 'inactive':
        return 'danger';
      default:
        return 'neutral';
    }
  }

  function renderNav(moduleName, activeKey, role) {
    const mod = MODULE_TABS[moduleName];
    if (!mod) return;
    const visible = mod.tabs.filter((t) => t.roles.includes(role));

    const nav = document.getElementById('p10SidebarNav');
    if (nav) {
      nav.innerHTML = `
        <div class="nav-section-label">Overview</div>
        <ul class="sidebar-menu">
          <li><a href="dashboard.html" class="sidebar-link"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/></svg><span class="sidebar-link-text">Dashboard</span></a></li>
        </ul>
        <div class="nav-section-label">${escapeHtml(mod.title)}</div>
        <ul class="sidebar-menu">
          ${visible.map((t) => `<li><a href="${t.href}" class="sidebar-link ${t.key === activeKey ? 'is-active' : ''}" ${t.key === activeKey ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg><span class="sidebar-link-text">${escapeHtml(t.label)}</span></a></li>`).join('')}
        </ul>
        <div class="nav-section-label">Campus Modules</div>
        <ul class="sidebar-menu">
          <li><a href="timetable.html" class="sidebar-link"><span class="sidebar-link-text">Timetable</span></a></li>
          <li><a href="assignments.html" class="sidebar-link"><span class="sidebar-link-text">Assignments</span></a></li>
          <li><a href="library.html" class="sidebar-link"><span class="sidebar-link-text">Library</span></a></li>
          <li><a href="notifications.html" class="sidebar-link"><span class="sidebar-link-text">Notifications</span></a></li>
        </ul>
      `;
    }

    const sub = document.getElementById('p10Subnav');
    if (sub) {
      sub.innerHTML = visible
        .map((t) => `<a href="${t.href}" class="academic-tab ${t.key === activeKey ? 'is-active' : ''}">${escapeHtml(t.label)}</a>`)
        .join('');
    }
  }

  function showAlert(id, type, msg) {
    const el = document.getElementById(id);
    if (!el) return;
    el.innerHTML = msg
      ? `<div class="alert alert-${escapeHtml(type)} mb-3" role="alert"><div>${escapeHtml(msg)}</div></div>`
      : '';
  }

  function mountSuperAdminSchoolBar(user, onChange) {
    if (user.role !== 'SUPER_ADMIN') return;
    const mount = document.getElementById('schoolScopeMount');
    if (!mount) return;
    mount.innerHTML = `
      <div class="school-scope-bar">
        <strong>Super Admin School Scope:</strong>
        <input type="text" id="saP10SchoolInput" class="filter-input" maxlength="7" style="max-width:200px;height:34px;text-transform:uppercase;" placeholder="e.g. A7K2M9Q" value="${escapeHtml(getSelectedSchoolId())}" />
        <button type="button" class="btn btn-primary btn-sm" id="saP10ApplyBtn">Apply</button>
        <span class="text-muted" style="font-size:0.78rem;">7-character School Code is required for Super Admin queries.</span>
      </div>
    `;
    document.getElementById('saP10ApplyBtn').addEventListener('click', () => {
      const normalized = document.getElementById('saP10SchoolInput').value.trim().toUpperCase();
      document.getElementById('saP10SchoolInput').value = normalized;
      setSelectedSchoolId(normalized);
      if (typeof onChange === 'function') onChange();
    });
  }

  async function initPage(moduleName, activeKey, { allowedRoles = null, redirectUrl = 'dashboard.html' } = {}) {
    const user = await requireAuth();
    if (!user) return null;

    if (Array.isArray(allowedRoles) && !allowedRoles.includes(user.role)) {
      window.location.replace(redirectUrl);
      return null;
    }

    initAppShell(user);
    renderNav(moduleName, activeKey, user.role);

    const apiRequest = async (endpoint, options = {}) => {
      const url = `${apiBase}${appendSchoolParam(endpoint, user)}`;
      const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
      const res = await fetch(url, {
        credentials: 'include',
        ...options,
        headers: {
          Accept: 'application/json',
          ...(!isFormData && options.body ? { 'Content-Type': 'application/json' } : {}),
          ...(options.headers || {}),
        },
      });
      if (res.status === 401) {
        window.location.replace('login.html?reason=auth');
        return { ok: false, status: 401, data: { message: 'Session expired.' } };
      }
      const data = await res.json().catch(() => ({}));
      return { ok: res.ok && data.success !== false, status: res.status, data };
    };

    const withSchoolBody = (payload) => {
      if (user.role === 'SUPER_ADMIN') {
        const sid = getSelectedSchoolId();
        if (sid) return { ...payload, schoolId: sid };
      }
      return payload;
    };

    const downloadFile = async (relativeApiPath, fallbackName) => {
      const cleanPath = relativeApiPath.startsWith('/api/')
        ? relativeApiPath.slice(4)
        : relativeApiPath;
      const url = `${apiBase}${appendSchoolParam(cleanPath, user)}`;
      const res = await fetch(url, { credentials: 'include' });
      if (!res.ok) {
        showToast('Could not download file (unauthorized or missing).', 'error');
        return;
      }
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = fallbackName || 'download';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objUrl);
    };

    return {
      user,
      isAdmin: user.role === 'SUPER_ADMIN' || user.role === 'SCHOOL_ADMIN',
      isTeacher: user.role === 'TEACHER',
      isStudent: user.role === 'STUDENT',
      isParent: user.role === 'PARENT',
      apiRequest,
      withSchoolBody,
      downloadFile,
      getSelectedSchoolId,
      mountSuperAdminSchoolBar,
      fmtDate,
      fmtMoney,
      statusBadge,
      showAlert,
      showToast,
      escapeHtml,
      toDownloadUrl: (p) => `${apiBase}${p.startsWith('/api/') ? p.slice(4) : p}`,
    };
  }

  window.Part10UI = {
    initPage,
    fmtDate,
    fmtMoney,
    statusBadge,
    showAlert,
    DAYS: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
  };
})();
