(async function () {
  'use strict';
  const { config, escapeHtml, requireAuth, initAppShell, showToast } = window.SmartSchool;
  const apiBase = config.API_BASE_URL;
  const SCHOOL_KEY = 'smartschool_superadmin_part10_school';

  const user = await requireAuth();
  if (!user) return;
  if (!['SUPER_ADMIN', 'SCHOOL_ADMIN'].includes(user.role)) {
    window.location.replace('dashboard.html');
    return;
  }
  initAppShell(user);

  const getSid = () => { try { return (sessionStorage.getItem(SCHOOL_KEY) || '').trim(); } catch { return ''; } };
  const setSid = (v) => { try { sessionStorage.setItem(SCHOOL_KEY, String(v || '').trim()); } catch {} };
  const withSchoolUrl = (ep) => {
    if (user.role === 'SUPER_ADMIN' && getSid() && !ep.includes('schoolId=')) {
      return `${ep}${ep.includes('?') ? '&' : '?'}schoolId=${encodeURIComponent(getSid())}`;
    }
    return ep;
  };
  const withSchoolBody = (p) => (user.role === 'SUPER_ADMIN' && getSid() ? { ...p, schoolId: getSid() } : p);

  const api = async (ep, opts = {}) => {
    const res = await fetch(`${apiBase}${withSchoolUrl(ep)}`, {
      credentials: 'include',
      ...opts,
      headers: {
        Accept: 'application/json',
        ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
      },
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok && data.success !== false, data };
  };

  const alertBox = (type, msg) => {
    document.getElementById('pageAlert').innerHTML = msg
      ? `<div class="alert alert-${escapeHtml(type)} mb-3"><div>${escapeHtml(msg)}</div></div>` : '';
  };

  if (user.role === 'SUPER_ADMIN') {
    document.getElementById('schoolScopeMount').innerHTML = `
      <div class="school-scope-bar">
        <strong>Super Admin School Scope:</strong>
        <input type="text" id="saRegSchool" class="filter-input" maxlength="7" style="max-width:200px;height:34px;text-transform:uppercase;" placeholder="e.g. A7K2M9Q" value="${escapeHtml(getSid())}" />
        <button type="button" class="btn btn-primary btn-sm" id="saRegApply">Apply</button>
      </div>
    `;
    document.getElementById('saRegApply').onclick = () => {
      const normalized = document.getElementById('saRegSchool').value.trim().toUpperCase();
      document.getElementById('saRegSchool').value = normalized;
      setSid(normalized);
      loadAll();
    };
  }

  document.getElementById('gcType').addEventListener('change', (ev) => {
    document.getElementById('gcStudentWrap').classList.toggle('hidden', ev.target.value !== 'PARENT');
  });

  async function loadStudentsForInvite() {
    const res = await api('/students?limit=200');
    const list = (res.data && res.data.data) || [];
    document.getElementById('gcStudent').innerHTML = '<option value="">General Parent Code</option>' +
      list.map((s) => `<option value="${s.id || s._id}">${escapeHtml(s.firstName)} ${escapeHtml(s.lastName)} (${escapeHtml(s.admissionNumber)})</option>`).join('');
  }

  async function loadRequests() {
    const qs = new URLSearchParams({ limit: 50 });
    const q = document.getElementById('reqSearch').value.trim();
    const tp = document.getElementById('reqTypeFilter').value;
    const st = document.getElementById('reqStatusFilter').value;
    if (q) qs.set('search', q);
    if (tp) qs.set('registrationType', tp);
    if (st) qs.set('status', st);

    const res = await api(`/registration-requests?${qs.toString()}`);
    const body = document.getElementById('requestsBody');
    if (!res.ok) {
      alertBox('warning', res.data.message || 'Select a schoolId to load requests.');
      body.innerHTML = '<tr><td colspan="6" class="empty-state">Unable to load requests.</td></tr>';
      return;
    }
    const items = (res.data && res.data.data) || [];
    if (!items.length) {
      body.innerHTML = '<tr><td colspan="6" class="empty-state">No registration requests found.</td></tr>';
      return;
    }
    body.innerHTML = items.map((r) => {
      const id = escapeHtml(r._id || r.id);
      const u = r.userId || {};
      const m = r.metadata || {};
      const refLabel = r.registrationType === 'TEACHER'
        ? `EMP: ${m.employeeId || '—'}`
        : `ADM: ${m.admissionNumber || '—'}${m.relationship ? ` (${m.relationship})` : ''}`;
      const badge = r.status === 'APPROVED' ? 'success' : r.status === 'REJECTED' ? 'danger' : 'warning';
      return `
        <tr>
          <td><strong>${escapeHtml(u.fullName || '—')}</strong><div class="text-muted" style="font-size:0.75rem;">${escapeHtml(u.email || '')} • ${escapeHtml(m.mobileNumber || '')}</div></td>
          <td><span class="badge badge-info">${escapeHtml(r.registrationType)}</span></td>
          <td>${escapeHtml(refLabel)}${m.childInviteVerified ? ' <span class="badge badge-success">Invite Verified</span>' : ''}</td>
          <td>${new Date(r.createdAt).toLocaleDateString()}</td>
          <td><span class="badge badge-${badge}">${escapeHtml(r.status)}</span>${r.rejectionReason ? `<div class="text-muted" style="font-size:0.72rem;">${escapeHtml(r.rejectionReason)}</div>` : ''}</td>
          <td>
            ${r.status === 'PENDING'
              ? `<button type="button" class="btn btn-primary btn-sm" data-approve="${id}">Approve</button> <button type="button" class="btn btn-danger btn-sm" data-reject="${id}">Reject</button>`
              : '—'}
          </td>
        </tr>
      `;
    }).join('');

    body.querySelectorAll('[data-approve]').forEach((btn) => {
      btn.onclick = async () => {
        if (!confirm('Approve this registration request and activate the user account?')) return;
        const r = await api(`/registration-requests/${btn.dataset.approve}/approve`, { method: 'PATCH', body: JSON.stringify(withSchoolBody({})) });
        if (!r.ok) return alertBox('danger', r.data.message || 'Approval failed.');
        showToast('Registration approved!', 'success');
        await loadRequests();
      };
    });

    body.querySelectorAll('[data-reject]').forEach((btn) => {
      btn.onclick = async () => {
        const reason = prompt('Enter reason for rejecting this registration request:');
        if (!reason) return;
        const r = await api(`/registration-requests/${btn.dataset.reject}/reject`, {
          method: 'PATCH',
          body: JSON.stringify(withSchoolBody({ rejectionReason: reason })),
        });
        if (!r.ok) return alertBox('danger', r.data.message || 'Rejection failed.');
        showToast('Registration rejected.', 'warning');
        await loadRequests();
      };
    });
  }

  async function loadCodes() {
    const res = await api('/registration-codes');
    const body = document.getElementById('codesBody');
    const list = (res.data && res.data.data) || [];
    if (!list.length) {
      body.innerHTML = '<tr><td colspan="7" class="empty-state">No registration codes generated yet.</td></tr>';
      return;
    }
    body.innerHTML = list.map((c) => {
      const id = escapeHtml(c._id || c.id);
      const expired = new Date(c.expiresAt) < new Date();
      const bound = c.allowedStudentId ? `Bound: ${c.allowedStudentId.firstName} ${c.allowedStudentId.lastName} (${c.allowedStudentId.admissionNumber})` : (c.label || '—');
      return `
        <tr>
          <td><code>${escapeHtml(c.codePrefix)}</code></td>
          <td><span class="badge badge-neutral">${escapeHtml(c.registrationType)}</span></td>
          <td>${escapeHtml(bound)}</td>
          <td>${c.usedCount} / ${c.maxUses}</td>
          <td>${new Date(c.expiresAt).toLocaleDateString()}${expired ? ' <span class="badge badge-danger">Expired</span>' : ''}</td>
          <td><span class="badge badge-${c.isActive ? 'success' : 'danger'}">${c.isActive ? 'Active' : 'Inactive'}</span></td>
          <td><button type="button" class="btn btn-secondary btn-sm" data-toggle-code="${id}" data-next="${c.isActive ? '0' : '1'}">${c.isActive ? 'Deactivate' : 'Activate'}</button></td>
        </tr>
      `;
    }).join('');

    body.querySelectorAll('[data-toggle-code]').forEach((btn) => {
      btn.onclick = async () => {
        const next = btn.dataset.next === '1';
        const r = await api(`/registration-codes/${btn.dataset.toggleCode}/status`, {
          method: 'PATCH',
          body: JSON.stringify(withSchoolBody({ isActive: next })),
        });
        if (!r.ok) return alertBox('danger', r.data.message || 'Update failed.');
        await loadCodes();
      };
    });
  }

  async function loadAll() {
    alertBox('', '');
    await Promise.all([loadStudentsForInvite(), loadRequests(), loadCodes()]);
  }

  document.getElementById('genCodeForm').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const payload = withSchoolBody({
      registrationType: document.getElementById('gcType').value,
      label: document.getElementById('gcLabel').value.trim(),
      expiresInDays: Number(document.getElementById('gcDays').value),
      maxUses: Number(document.getElementById('gcMaxUses').value),
    });
    const stuId = document.getElementById('gcStudent').value;
    if (payload.registrationType === 'PARENT' && stuId) payload.allowedStudentId = stuId;

    const r = await api('/registration-codes', { method: 'POST', body: JSON.stringify(payload) });
    if (!r.ok) return alertBox('danger', r.data.message || 'Code generation failed.');
    const raw = r.data.data.code;
    document.getElementById('newCodeBox').innerHTML = `
      <div class="code-reveal-box">
        <span>${escapeHtml(raw)}</span>
        <button type="button" class="btn btn-secondary btn-sm" id="copyCodeBtn">Copy Code</button>
      </div>
      <div class="text-muted mt-1" style="font-size:0.78rem;">Shown only once! Save or share it securely. Only its SHA-256 hash is stored.</div>
    `;
    document.getElementById('copyCodeBtn').onclick = () => {
      navigator.clipboard?.writeText(raw);
      showToast('Registration code copied!', 'success');
    };
    await loadCodes();
  });

  document.getElementById('filterReqBtn').onclick = loadRequests;
  await loadAll();
})();
