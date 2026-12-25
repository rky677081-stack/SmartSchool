/**
 * SmartSchool Shared Utilities (main.js)
 * Reusable helpers used across index.html, login.html, and dashboard.html.
 */
(function () {
  'use strict';

  const config = window.SMARTSCHOOL_CONFIG || {
    APP_NAME: 'SmartSchool',
    API_BASE_URL: 'http://localhost:5000/api',
    ENDPOINTS: { HEALTH: '/health' },
    HEALTH_CHECK_TIMEOUT_MS: 4000,
  };

  /**
   * Escapes special HTML characters to safely render dynamic text.
   */
  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Formats today's date in a clean, readable format.
   */
  function formatCurrentDate(date = new Date()) {
    return new Intl.DateTimeFormat('en-US', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(date);
  }

  /**
   * Checks the real Part 1 backend endpoint: GET /api/health
   * Handles offline / unreachable backend states gracefully.
   */
  async function checkBackendHealth() {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), config.HEALTH_CHECK_TIMEOUT_MS);

    try {
      const response = await fetch(`${config.API_BASE_URL}${config.ENDPOINTS.HEALTH}`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });

      const data = await response.json().catch(() => null);

      if (response.ok && data && data.success) {
        return {
          state: 'online',
          label: 'API Online • DB Connected',
          shortLabel: 'API Online',
          message: data.message || 'Backend API is running and database is connected.',
          database: data.database || 'Connected',
          statusCode: response.status,
        };
      }

      return {
        state: 'degraded',
        label: `API Running • DB ${(data && data.database) || 'Unavailable'}`,
        shortLabel: 'DB Disconnected',
        message: (data && data.message) || 'Backend responded, but MongoDB is unavailable.',
        database: (data && data.database) || 'Disconnected',
        statusCode: response.status,
      };
    } catch (error) {
      return {
        state: 'offline',
        label: 'Backend Offline (Preview Mode)',
        shortLabel: 'API Offline',
        message:
          error && error.name === 'AbortError'
            ? 'Health check timed out. Start the backend server on port 5000.'
            : `Could not reach ${config.API_BASE_URL}${config.ENDPOINTS.HEALTH}. Start the backend server in a separate terminal.`,
        database: 'Unreachable',
        statusCode: 0,
      };
    } finally {
      window.clearTimeout(timer);
    }
  }

  /**
   * Updates all [data-health-badge] elements on the current page.
   */
  async function updateHealthIndicators() {
    const badges = document.querySelectorAll('[data-health-badge]');
    if (!badges.length) {
      return null;
    }

    const result = await checkBackendHealth();

    badges.forEach((badge) => {
      const useShort = badge.dataset.healthFormat === 'short';
      badge.classList.remove('is-online', 'is-degraded', 'is-offline');
      badge.classList.add(`is-${result.state}`);
      badge.title = result.message;

      const labelEl = badge.querySelector('[data-health-label]');
      if (labelEl) {
        labelEl.textContent = useShort ? result.shortLabel : result.label;
      }
    });

    return result;
  }

  /**
   * Ensures a single toast container exists in the DOM.
   */
  function getToastContainer() {
    let container = document.getElementById('ssToastContainer');
    if (!container) {
      container = document.createElement('div');
      container.id = 'ssToastContainer';
      container.className = 'toast-container';
      container.setAttribute('aria-live', 'polite');
      container.setAttribute('aria-atomic', 'true');
      document.body.appendChild(container);
    }
    return container;
  }

  /**
   * Displays a temporary toast notification.
   */
  function showToast(title, message, type = 'info', durationMs = 4200) {
    const container = getToastContainer();
    const toast = document.createElement('div');
    toast.className = `toast is-${type}`;
    toast.setAttribute('role', 'status');

    toast.innerHTML = `
      <div class="toast-content">
        <span class="toast-title">${escapeHtml(title)}</span>
        <span class="toast-message">${escapeHtml(message)}</span>
      </div>
      <button type="button" class="toast-dismiss" aria-label="Dismiss notification">&times;</button>
    `;

    const removeToast = () => {
      if (toast.parentNode) {
        toast.remove();
      }
    };

    toast.querySelector('.toast-dismiss').addEventListener('click', removeToast);
    container.appendChild(toast);

    if (durationMs > 0) {
      window.setTimeout(removeToast, durationMs);
    }
  }

  /**
   * Reusable accessible modal component.
   */
  let activeModalBackdrop = null;

  function ensureModalElement() {
    if (activeModalBackdrop) {
      return activeModalBackdrop;
    }

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.id = 'ssModal';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'ssModalTitle');

    backdrop.innerHTML = `
      <div class="modal-card">
        <div class="modal-header">
          <h2 class="modal-title" id="ssModalTitle"></h2>
          <button type="button" class="modal-close" id="ssModalClose" aria-label="Close dialog">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
              <path d="M18 6L6 18M6 6l12 12"/>
            </svg>
          </button>
        </div>
        <div class="modal-body" id="ssModalBody"></div>
        <div class="modal-footer" id="ssModalFooter"></div>
      </div>
    `;

    backdrop.addEventListener('click', (event) => {
      if (event.target === backdrop) {
        closeModal();
      }
    });

    backdrop.querySelector('#ssModalClose').addEventListener('click', closeModal);

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && backdrop.classList.contains('is-open')) {
        closeModal();
      }
    });

    document.body.appendChild(backdrop);
    activeModalBackdrop = backdrop;
    return backdrop;
  }

  function closeModal() {
    if (activeModalBackdrop) {
      activeModalBackdrop.classList.remove('is-open');
    }
  }

  /**
   * Opens the shared modal dialog.
   * @param {Object} options
   * @param {string} options.title
   * @param {string} options.bodyHtml - Sanitized HTML string for modal body
   * @param {Array<{label: string, variant?: string, onClick?: Function, href?: string}>} [options.actions]
   */
  function openModal({ title, bodyHtml, actions = [] }) {
    const backdrop = ensureModalElement();
    const titleEl = backdrop.querySelector('#ssModalTitle');
    const bodyEl = backdrop.querySelector('#ssModalBody');
    const footerEl = backdrop.querySelector('#ssModalFooter');

    titleEl.textContent = title;
    bodyEl.innerHTML = bodyHtml;
    footerEl.innerHTML = '';

    const finalActions = actions.length
      ? actions
      : [{ label: 'Close', variant: 'primary', onClick: closeModal }];

    finalActions.forEach((action) => {
      const variant = action.variant || 'secondary';

      if (action.href) {
        const link = document.createElement('a');
        link.className = `btn btn-${variant} btn-sm`;
        link.href = action.href;
        link.textContent = action.label;
        footerEl.appendChild(link);
        return;
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `btn btn-${variant} btn-sm`;
      btn.textContent = action.label;
      btn.addEventListener('click', () => {
        if (typeof action.onClick === 'function') {
          action.onClick();
        } else {
          closeModal();
        }
      });
      footerEl.appendChild(btn);
    });

    backdrop.classList.add('is-open');
    const firstBtn = footerEl.querySelector('button, a');
    if (firstBtn) {
      window.setTimeout(() => firstBtn.focus(), 60);
    }
  }

  /**
   * Initializes shared date displays and live backend health status on page load.
   */
  document.addEventListener('DOMContentLoaded', () => {
    const dateNodes = document.querySelectorAll('[data-current-date]');
    const formattedDate = formatCurrentDate();
    dateNodes.forEach((node) => {
      node.textContent = formattedDate;
    });

    document.querySelectorAll('[data-api-base-label]').forEach((node) => {
      node.textContent = config.API_BASE_URL;
    });

    updateHealthIndicators();

    document.querySelectorAll('[data-refresh-health]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const originalText = btn.textContent;
        btn.disabled = true;
        btn.textContent = 'Checking...';
        const status = await updateHealthIndicators();
        btn.disabled = false;
        btn.textContent = originalText;

        if (status) {
          const toastType =
            status.state === 'online' ? 'success' : status.state === 'degraded' ? 'warning' : 'info';
          showToast(status.shortLabel, status.message, toastType);
        }
      });
    });
  });

  /**
   * Computes up to 2 uppercase initials from a full name.
   */
  function getInitials(name) {
    if (!name) return 'SS';
    return String(name)
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('');
  }

  /**
   * Resolves a full backend URL from an API-relative path (e.g. "/api/students/...").
   */
  function toBackendUrl(relativePath) {
    const origin = config.API_BASE_URL.replace(/\/api\/?$/, '');
    return `${origin}${relativePath}`;
  }

  function formatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  }

  function formatShortDate(dateValue) {
    if (!dateValue) return '—';
    const d = new Date(dateValue);
    if (Number.isNaN(d.getTime())) return '—';
    return new Intl.DateTimeFormat('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(d);
  }

  function statusBadgeVariant(status) {
    switch (status) {
      case 'Active': return 'success';
      case 'Inactive': return 'warning';
      case 'Suspended': return 'danger';
      case 'Graduated': return 'info';
      case 'Transferred': return 'neutral';
      default: return 'neutral';
    }
  }

  /**
   * Verifies the authenticated HTTP-only cookie session via GET /api/auth/me.
   * Redirects unauthenticated or expired sessions to login.html.
   */
  async function requireAuth() {
    try {
      const response = await fetch(`${config.API_BASE_URL}${config.ENDPOINTS.ME}`, {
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

  /**
   * Logs out via POST /api/auth/logout and redirects to login.html.
   */
  async function logoutUser() {
    try {
      await fetch(`${config.API_BASE_URL}${config.ENDPOINTS.LOGOUT}`, {
        method: 'POST',
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
    } catch {
      // Redirect even if network request fails
    }
    window.location.replace('login.html?reason=logout');
  }

  const PREFS_KEY = 'smartschool_dashboard_prefs';
  const MODULE_SUBMENUS = {
    'students.html': [
      { label: 'All Students', href: 'students.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'] },
      { label: 'Add Student', href: 'add-student.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'] },
    ],
    'teachers.html': [
      { label: 'All Teachers', href: 'teachers.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'] },
      { label: 'Add Teacher', href: 'add-teacher.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'] },
    ],
    'academic.html': [
      { label: 'Overview', href: 'academic.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'] },
      { label: 'Sessions', href: 'academic-sessions.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'] },
      { label: 'Classes', href: 'classes.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'] },
      { label: 'Sections', href: 'sections.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'] },
      { label: 'Subjects', href: 'subjects.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'] },
      { label: 'Teacher Assignments', href: 'teacher-assignments.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'] },
    ],
    'attendance.html': [
      { label: 'Student Attendance', href: 'attendance.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'] },
      { label: 'Teacher Attendance', href: 'teacher-attendance.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'] },
      { label: 'Leave Management', href: 'leave-management.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'] },
      { label: 'Attendance Reports', href: 'attendance-reports.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'] },
    ],
    'examinations.html': [
      { label: 'Examinations', href: 'examinations.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'] },
      { label: 'Exam Schedules', href: 'exam-schedule.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'] },
      { label: 'Marks Entry', href: 'marks-entry.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'] },
      { label: 'Results', href: 'results.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'] },
      { label: 'Report Card', href: 'report-card.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'] },
    ],
    'timetable.html': [
      { label: 'Class Timetable', href: 'timetable.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER', 'STUDENT', 'PARENT'] },
      { label: 'Teacher Timetable', href: 'teacher-timetable.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'] },
      { label: 'Periods', href: 'periods.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'] },
      { label: 'Manage Timetable', href: 'manage-timetable.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'] },
    ],
    'assignments.html': [
      { label: 'All Assignments', href: 'assignments.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER', 'STUDENT', 'PARENT'] },
      { label: 'Create Assignment', href: 'create-assignment.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'] },
    ],
    'library.html': [
      { label: 'Overview', href: 'library.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'] },
      { label: 'Books Catalog', href: 'library-books.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'] },
      { label: 'Add Book', href: 'add-book.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'] },
      { label: 'Issue Book', href: 'book-issue.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'] },
      { label: 'Return & Fines', href: 'book-return.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'] },
      { label: 'Reports', href: 'library-reports.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'] },
    ],
    'fees.html': [
      { label: 'Fees Overview', href: 'fees.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'] },
      { label: 'Categories', href: 'fee-categories.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'] },
      { label: 'Structures', href: 'fee-structures.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'] },
      { label: 'Assignments', href: 'student-fees.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'] },
      { label: 'Invoices', href: 'fee-invoices.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'] },
      { label: 'Payments', href: 'fee-payments.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'] },
      { label: 'Concessions', href: 'fee-concessions.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'] },
    ],
    'notifications.html': [
      { label: 'My Notifications', href: 'notifications.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER', 'STUDENT', 'PARENT'] },
      { label: 'Announcements', href: 'announcements.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'] },
      { label: 'New Announcement', href: 'create-announcement.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'] },
    ],
  };

  function enhanceSidebarSubmenus(user) {
    const role = user && user.role;
    if (!role) return;
    const currentFile = window.location.pathname.split('/').pop() || '';
    document.querySelectorAll('.sidebar-nav a.sidebar-link[href]').forEach((link) => {
      const href = (link.getAttribute('href') || '').split('?')[0];
      const items = MODULE_SUBMENUS[href];
      const li = link.closest('li');
      if (!items || !li || li.querySelector('.sidebar-submenu')) return;
      const visible = items.filter((it) => it.roles.includes(role));
      if (!visible.length) return;
      li.classList.add('has-submenu');
      const ul = document.createElement('ul');
      ul.className = 'sidebar-submenu';
      ul.setAttribute('aria-label', `${link.textContent.trim()} shortcuts`);
      ul.innerHTML = visible
        .map((it) => `<li><a class="sidebar-sublink${currentFile === it.href ? ' is-active' : ''}" href="${escapeHtml(it.href)}">${escapeHtml(it.label)}</a></li>`)
        .join('');
      li.appendChild(ul);
    });
  }

  /**
   * Populates shared topbar user chip and sidebar toggle/logout bindings for sub-pages.
   */
  function initAppShell(user) {
    const shell = document.getElementById('appShell');
    if (shell) shell.classList.remove('hidden');

    try {
      const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
      if (shell && saved && saved.sidebarCollapsed) {
        shell.classList.add('is-sidebar-collapsed');
      }
    } catch {
      // Ignore storage error
    }

    enhanceSidebarSubmenus(user);

    const avatarEl = document.getElementById('userAvatar');
    const nameEl = document.getElementById('userDisplayName');
    const roleEl = document.getElementById('userRoleLabel');
    if (avatarEl) avatarEl.textContent = getInitials(user.fullName);
    if (nameEl) nameEl.textContent = user.fullName;
    if (roleEl) roleEl.textContent = user.roleLabel || user.role;

    const toggleBtn = document.getElementById('sidebarToggleBtn');
    const closeBtn = document.getElementById('sidebarCloseBtn');
    const backdrop = document.getElementById('sidebarBackdrop');

    const closeMobile = () => {
      if (shell) shell.classList.remove('is-mobile-open');
      if (backdrop) backdrop.classList.remove('is-open');
      if (toggleBtn) toggleBtn.setAttribute('aria-expanded', 'false');
    };

    if (toggleBtn && shell) {
      toggleBtn.addEventListener('click', () => {
        if (window.matchMedia('(max-width: 960px)').matches) {
          const open = !shell.classList.contains('is-mobile-open');
          shell.classList.toggle('is-mobile-open', open);
          if (backdrop) backdrop.classList.toggle('is-open', open);
          toggleBtn.setAttribute('aria-expanded', String(open));
        } else {
          const collapsed = shell.classList.toggle('is-sidebar-collapsed');
          toggleBtn.setAttribute('aria-expanded', String(!collapsed));
          try {
            const cur = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
            cur.sidebarCollapsed = collapsed;
            localStorage.setItem(PREFS_KEY, JSON.stringify(cur));
          } catch {
            // Ignore storage error
          }
        }
      });
    }

    if (closeBtn) closeBtn.addEventListener('click', closeMobile);
    if (backdrop) backdrop.addEventListener('click', closeMobile);

    const logoutBtn = document.getElementById('sidebarLogoutBtn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', () => {
        openModal({
          title: 'Sign Out of SmartSchool?',
          bodyHtml: '<p>Your secure HTTP-only session cookie will be cleared and you will return to the login page.</p>',
          actions: [
            { label: 'Cancel', variant: 'secondary' },
            { label: 'Sign Out', variant: 'danger', onClick: logoutUser },
          ],
        });
      });
    }
  }

  window.SmartSchool = {
    config,
    escapeHtml,
    formatCurrentDate,
    formatShortDate,
    formatBytes,
    getInitials,
    toBackendUrl,
    statusBadgeVariant,
    requireAuth,
    logoutUser,
    initAppShell,
    checkBackendHealth,
    updateHealthIndicators,
    showToast,
    openModal,
    closeModal,
  };
})();
