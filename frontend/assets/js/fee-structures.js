(function () {
  'use strict';
  const { config, escapeHtml, formatShortDate, openModal, closeModal } = window.SmartSchool;
  const { initFeesPage } = window.FeesUI;

  document.addEventListener('DOMContentLoaded', async () => {
    const ctx = await initFeesPage('structures', { adminOnly: true });
    if (!ctx) return;
    const { user, apiRequest, withSchoolBody, mountSuperAdminSchoolBar, fmtMoney, showAlert, showToast } = ctx;
    let categories = [], sessions = [], classes = [];

    async function loadMeta() {
      const [cR, sR, clR] = await Promise.all([
        apiRequest(`${config.ENDPOINTS.FEE_CATEGORIES}?isActive=true&limit=100`),
        apiRequest(`${config.ENDPOINTS.ACADEMIC_SESSIONS}?limit=50`),
        apiRequest(`${config.ENDPOINTS.CLASSES}?limit=100`),
      ]);
      categories = (cR.ok && cR.data.categories) || [];
      sessions = (sR.ok && sR.data.sessions) || [];
      classes = (clR.ok && clR.data.classes) || [];
    }

    async function loadStructures() {
      showAlert('pageAlert', '', '');
      const res = await apiRequest(`${config.ENDPOINTS.FEE_STRUCTURES}?limit=100`);
      const tbody = document.getElementById('structuresTableBody');
      if (!res.ok) {
        showAlert('pageAlert', 'warning', res.data.message || 'Unable to load structures.');
        return;
      }
      const items = res.data.feeStructures || [];
      if (!items.length) {
        tbody.innerHTML = '<tr><td colspan="7" class="empty-state">No fee structures created yet.</td></tr>';
        return;
      }
      tbody.innerHTML = items.map((s) => {
        const total = (s.feeItems || []).reduce((acc, i) => acc + Number(i.amount || 0), 0);
        const lf = s.lateFeeSettings && s.lateFeeSettings.enabled ? `${s.lateFeeSettings.feeType === 'percentage' ? `${s.lateFeeSettings.value}%` : fmtMoney(s.lateFeeSettings.value)}` : 'Off';
        return `
          <tr>
            <td><strong>${escapeHtml(s.name)}</strong></td>
            <td>${escapeHtml((s.classId && s.classId.name) || '—')} • ${escapeHtml((s.academicSessionId && s.academicSessionId.name) || '')}</td>
            <td>${(s.feeItems || []).length} item(s) • <strong>${fmtMoney(total)}</strong></td>
            <td>${escapeHtml(formatShortDate(s.dueDate))}</td>
            <td>${escapeHtml(lf)}</td>
            <td><span class="badge badge-${s.status === 'active' ? 'success' : 'neutral'}">${escapeHtml(s.status)}</span></td>
            <td><button type="button" class="btn btn-ghost btn-sm" data-toggle="${escapeHtml(s.id)}">${s.status === 'active' ? 'Deactivate' : 'Activate'}</button></td>
          </tr>
        `;
      }).join('');

      tbody.querySelectorAll('[data-toggle]').forEach((btn) => btn.addEventListener('click', async () => {
        const r = await apiRequest(`${config.ENDPOINTS.FEE_STRUCTURES}/${encodeURIComponent(btn.dataset.toggle)}/status`, { method: 'PATCH', body: JSON.stringify(withSchoolBody({})) });
        if (!r.ok) return showToast('Failed', r.data.message || 'Failed.', 'danger');
        showToast('Updated', r.data.message, 'success');
        loadStructures();
      }));
    }

    function openCreateModal() {
      if (!categories.length || !sessions.length || !classes.length) {
        return showToast('Setup Needed', 'Create at least one active fee category, academic session, and class first.', 'warning');
      }
      const draftItems = [{ categoryId: categories[0].id, amount: '', frequency: 'Monthly' }];
      const renderRows = () => {
        const wrap = document.getElementById('fsItemsWrap');
        if (!wrap) return;
        wrap.innerHTML = draftItems.map((it, idx) => `
          <div class="fee-item-row">
            <select class="field-select" data-i="${idx}" data-f="categoryId">${categories.map((c) => `<option value="${escapeHtml(c.id)}" ${c.id === it.categoryId ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}</select>
            <input type="number" class="field-input" data-i="${idx}" data-f="amount" min="0.01" step="0.01" placeholder="Amount" value="${escapeHtml(it.amount)}" />
            <select class="field-select" data-i="${idx}" data-f="frequency">${['Monthly', 'Quarterly', 'Half-Yearly', 'Annually', 'One-Time'].map((f) => `<option value="${f}" ${f === it.frequency ? 'selected' : ''}>${f}</option>`).join('')}</select>
            <button type="button" class="btn btn-ghost btn-sm text-danger" data-del="${idx}">&times;</button>
          </div>
        `).join('');
        wrap.querySelectorAll('[data-i]').forEach((el) => el.addEventListener('change', () => { draftItems[Number(el.dataset.i)][el.dataset.f] = el.value; }));
        wrap.querySelectorAll('[data-del]').forEach((btn) => btn.addEventListener('click', () => { if (draftItems.length > 1) { draftItems.splice(Number(btn.dataset.del), 1); renderRows(); } }));
      };

      openModal({
        title: 'Create Fee Structure',
        bodyHtml: `
          <div id="fsFb"></div>
          <div class="field mb-2"><label for="fsName">Structure Name <span class="req">*</span></label><input type="text" id="fsName" class="field-input" placeholder="Grade 5 Standard Fees" /></div>
          <div class="form-grid-3 mb-2">
            <div class="field"><label for="fsSession">Session</label><select id="fsSession" class="field-select">${sessions.map((s) => `<option value="${escapeHtml(s.id || s._id)}">${escapeHtml(s.name)}</option>`).join('')}</select></div>
            <div class="field"><label for="fsClass">Class</label><select id="fsClass" class="field-select">${classes.map((c) => `<option value="${escapeHtml(c.id || c._id)}">${escapeHtml(c.name)}</option>`).join('')}</select></div>
            <div class="field"><label for="fsDue">Due Date</label><input type="date" id="fsDue" class="field-input" /></div>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin:0.75rem 0 0.4rem;"><strong>Fee Items</strong><button type="button" class="btn btn-secondary btn-sm" id="addFsItemBtn">+ Add Item</button></div>
          <div id="fsItemsWrap"></div>
          <div class="mt-3">
            <label class="checkbox-inline"><input type="checkbox" id="fsLfEnabled" /><strong>Enable Late Fee Policy</strong></label>
            <div class="form-grid-3 mt-2">
              <div class="field"><label for="fsLfType">Type</label><select id="fsLfType" class="field-select"><option value="fixed">Fixed</option><option value="percentage">Percentage</option></select></div>
              <div class="field"><label for="fsLfVal">Value</label><input type="number" id="fsLfVal" class="field-input" value="0" min="0" /></div>
              <div class="field"><label for="fsLfMax">Max Cap</label><input type="number" id="fsLfMax" class="field-input" value="0" min="0" /></div>
            </div>
          </div>
        `,
        actions: [
          { label: 'Cancel', variant: 'secondary' },
          {
            label: 'Create Structure',
            variant: 'primary',
            onClick: async () => {
              const payload = withSchoolBody({
                name: document.getElementById('fsName').value.trim(),
                academicSessionId: document.getElementById('fsSession').value,
                classId: document.getElementById('fsClass').value,
                dueDate: document.getElementById('fsDue').value,
                feeItems: draftItems.map((i) => ({ ...i, amount: Number(i.amount) })),
                lateFeeSettings: {
                  enabled: document.getElementById('fsLfEnabled').checked,
                  feeType: document.getElementById('fsLfType').value,
                  value: Number(document.getElementById('fsLfVal').value) || 0,
                  maxLateFee: Number(document.getElementById('fsLfMax').value) || 0,
                },
              });
              const r = await apiRequest(config.ENDPOINTS.FEE_STRUCTURES, { method: 'POST', body: JSON.stringify(payload) });
              if (!r.ok) {
                document.getElementById('fsFb').innerHTML = `<div class="alert alert-danger mb-2">${escapeHtml(r.data.message || 'Failed')}</div>`;
                return;
              }
              closeModal();
              showToast('Created', r.data.message, 'success');
              loadStructures();
            },
          },
        ],
      });

      document.getElementById('addFsItemBtn').addEventListener('click', () => {
        draftItems.push({ categoryId: categories[0].id, amount: '', frequency: 'Monthly' });
        renderRows();
      });
      renderRows();
    }

    mountSuperAdminSchoolBar(user, async () => { await loadMeta(); await loadStructures(); });
    document.getElementById('addStructureBtn').addEventListener('click', openCreateModal);
    await loadMeta();
    await loadStructures();
  });
})();
