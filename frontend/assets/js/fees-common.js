/**
 * Shared Fees Management UI Helpers (fees-common.js)
 */
(function () {
  'use strict';

  const { config, escapeHtml, requireAuth, initAppShell, showToast } = window.SmartSchool;
  const apiBase = config.API_BASE_URL;
  const SCHOOL_KEY = 'smartschool_superadmin_fee_school';

  const TABS = [
    { key: 'dashboard', label: 'Dashboard', href: 'fees.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'] },
    { key: 'categories', label: 'Categories', href: 'fee-categories.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'] },
    { key: 'structures', label: 'Structures', href: 'fee-structures.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'] },
    { key: 'assignments', label: 'Student Fees', href: 'student-fees.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'] },
    { key: 'invoices', label: 'Invoices', href: 'fee-invoices.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'STUDENT', 'PARENT'] },
    { key: 'payments', label: 'Payments', href: 'fee-payments.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'STUDENT', 'PARENT'] },
    { key: 'concessions', label: 'Concessions', href: 'fee-concessions.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'] },
    { key: 'reports', label: 'Reports', href: 'fee-reports.html', roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'] },
  ];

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

  function fmtMoney(value) {
    const n = Number(value) || 0;
    return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function feeStatusBadge(status) {
    switch (String(status).toLowerCase()) {
      case 'paid':
      case 'verified':
      case 'approved':
      case 'active':
        return 'success';
      case 'partially paid':
      case 'recorded':
      case 'pending':
        return 'warning';
      case 'overdue':
      case 'cancelled':
      case 'reversed':
      case 'rejected':
        return 'danger';
      case 'unpaid':
      case 'draft':
        return 'info';
      default:
        return 'neutral';
    }
  }

  function renderNav(activeKey, role) {
    const visible = TABS.filter((t) => t.roles.includes(role));
    const nav = document.getElementById('feesSidebarNav');
    if (nav) {
      nav.innerHTML = `
        <div class="nav-section-label">Overview</div>
        <ul class="sidebar-menu">
          <li><a href="dashboard.html" class="sidebar-link"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/></svg><span class="sidebar-link-text">Dashboard</span></a></li>
        </ul>
        <div class="nav-section-label">Fees Management</div>
        <ul class="sidebar-menu">
          ${visible
            .map(
              (t) => `<li><a href="${t.href}" class="sidebar-link ${t.key === activeKey ? 'is-active' : ''}" ${t.key === activeKey ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg><span class="sidebar-link-text">${escapeHtml(t.label)}</span></a></li>`
            )
            .join('')}
        </ul>
      `;
    }

    const sub = document.getElementById('feesSubnav');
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

  function mountSuperAdminSchoolBar(user, onChange) {
    if (user.role !== 'SUPER_ADMIN') return;
    const mount = document.getElementById('schoolScopeMount');
    if (!mount) return;
    mount.innerHTML = `
      <div class="school-scope-bar">
        <strong>Super Admin School Scope:</strong>
        <input type="text" id="saFeeSchoolInput" class="filter-input" maxlength="7" style="max-width:200px;height:34px;text-transform:uppercase;" placeholder="e.g. A7K2M9Q" value="${escapeHtml(getSelectedSchoolId())}" />
        <button type="button" class="btn btn-primary btn-sm" id="saApplySchoolBtn">Apply</button>
        <span class="text-muted" style="font-size:0.78rem;">7-character School Code is required for financial operations.</span>
      </div>
    `;
    document.getElementById('saApplySchoolBtn').addEventListener('click', () => {
      const normalized = document.getElementById('saFeeSchoolInput').value.trim().toUpperCase();
      document.getElementById('saFeeSchoolInput').value = normalized;
      setSelectedSchoolId(normalized);
      if (typeof onChange === 'function') onChange();
    });
  }

  async function initFeesPage(activeKey, { adminOnly = false } = {}) {
    const user = await requireAuth();
    if (!user) return null;

    if (user.role === 'TEACHER') {
      window.location.replace('dashboard.html');
      return null;
    }
    if (adminOnly && user.role !== 'SUPER_ADMIN' && user.role !== 'SCHOOL_ADMIN') {
      window.location.replace('fee-invoices.html');
      return null;
    }

    initAppShell(user);
    renderNav(activeKey, user.role);

    const apiRequest = async (endpoint, options = {}) => {
      const url = `${apiBase}${appendSchoolParam(endpoint, user)}`;
      const res = await fetch(url, {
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
    };

    const withSchoolBody = (payload) => {
      if (user.role === 'SUPER_ADMIN') {
        const sid = getSelectedSchoolId();
        if (sid) return { ...payload, schoolId: sid };
      }
      return payload;
    };

    return {
      user,
      isAdmin: user.role === 'SUPER_ADMIN' || user.role === 'SCHOOL_ADMIN',
      apiRequest,
      withSchoolBody,
      getSelectedSchoolId,
      mountSuperAdminSchoolBar,
      fmtMoney,
      feeStatusBadge,
      showAlert,
      showToast,
    };
  }

  window.FeesUI = { initFeesPage, fmtMoney, feeStatusBadge, showAlert, getSelectedSchoolId };
})();
