(function () {
  'use strict';
  const { config, escapeHtml, formatShortDate, openModal, closeModal } = window.SmartSchool;
  const { initFeesPage } = window.FeesUI;

  document.addEventListener('DOMContentLoaded', async () => {
    const ctx = await initFeesPage('invoices');
    if (!ctx) return;
    const { user, isAdmin, apiRequest, withSchoolBody, mountSuperAdminSchoolBar, fmtMoney, feeStatusBadge, showAlert, showToast } = ctx;
    if (isAdmin) document.getElementById('bulkGenerateBtn').classList.remove('hidden');

    async function loadInvoices() {
      showAlert('pageAlert', '', '');
      const status = document.getElementById('invStatusFilter').value;
      const qs = status ? `?status=${encodeURIComponent(status)}&limit=100` : '?limit=100';
      const res = await apiRequest(`${config.ENDPOINTS.FEE_INVOICES}${qs}`);
      const tbody = document.getElementById('invoicesTableBody');
      if (!res.ok) return showAlert('pageAlert', 'warning', res.data.message || 'Unable to load invoices.');
      const items = res.data.invoices || [];
      if (!items.length) {
        tbody.innerHTML = '<tr><td colspan="9" class="empty-state">No invoices found.</td></tr>';
        return;
      }

      tbody.innerHTML = items.map((inv) => {
        const stu = inv.studentId ? `${inv.studentId.firstName} ${inv.studentId.lastName}` : '—';
        const actions = isAdmin && inv.status !== 'Cancelled'
          ? `
            ${inv.status !== 'Paid' ? `<button type="button" class="btn btn-secondary btn-sm" data-late="${escapeHtml(inv.id)}">Late Fee</button>` : ''}
            ${inv.lateFeeAmount > 0 ? `<button type="button" class="btn btn-ghost btn-sm" data-waive="${escapeHtml(inv.id)}">Waive</button>` : ''}
            ${inv.amountPaid === 0 ? `<button type="button" class="btn btn-ghost btn-sm text-danger" data-cancel="${escapeHtml(inv.id)}">Cancel</button>` : ''}
          `
          : '—';
        return `
          <tr>
            <td><strong>${escapeHtml(inv.invoiceNumber)}</strong></td>
            <td>${escapeHtml(stu)}</td>
            <td>${escapeHtml(inv.billingPeriod)}</td>
            <td>${fmtMoney(inv.totalAmount)}</td>
            <td class="money-positive">${fmtMoney(inv.amountPaid)}</td>
            <td class="${inv.balanceAmount > 0 ? 'money-due' : ''}">${fmtMoney(inv.balanceAmount)}</td>
            <td>${escapeHtml(formatShortDate(inv.dueDate))}</td>
            <td><span class="badge badge-${feeStatusBadge(inv.status)}">${escapeHtml(inv.status)}</span></td>
            <td><div class="table-actions">${actions}</div></td>
          </tr>
        `;
      }).join('');

      tbody.querySelectorAll('[data-late]').forEach((btn) => btn.addEventListener('click', async () => {
        const r = await apiRequest(`${config.ENDPOINTS.FEE_INVOICES}/${encodeURIComponent(btn.dataset.late)}/apply-late-fee`, { method: 'PATCH', body: JSON.stringify(withSchoolBody({})) });
        if (!r.ok) return showToast('Not Applied', r.data.message || 'Failed.', 'warning');
        showToast('Applied', r.data.message, 'success');
        loadInvoices();
      }));

      tbody.querySelectorAll('[data-waive]').forEach((btn) => btn.addEventListener('click', () => {
        openModal({
          title: 'Waive Late Fee',
          bodyHtml: `<div class="field"><label for="wvReason">Reason <span class="req">*</span></label><input type="text" id="wvReason" class="field-input" placeholder="Approved waiver reason" /></div>`,
          actions: [
            { label: 'Cancel', variant: 'secondary' },
            {
              label: 'Waive Fee',
              variant: 'primary',
              onClick: async () => {
                const r = await apiRequest(`${config.ENDPOINTS.FEE_INVOICES}/${encodeURIComponent(btn.dataset.waive)}/waive-late-fee`, {
                  method: 'PATCH',
                  body: JSON.stringify(withSchoolBody({ reason: document.getElementById('wvReason').value.trim() })),
                });
                closeModal();
                if (!r.ok) return showToast('Failed', r.data.message || 'Failed.', 'danger');
                showToast('Waived', r.data.message, 'success');
                loadInvoices();
              },
            },
          ],
        });
      }));

      tbody.querySelectorAll('[data-cancel]').forEach((btn) => btn.addEventListener('click', () => {
        openModal({
          title: 'Cancel Invoice?',
          bodyHtml: `<p>Cancelled invoices are preserved in history.</p><div class="field"><label for="cnReason">Reason</label><input type="text" id="cnReason" class="field-input" /></div>`,
          actions: [
            { label: 'Keep', variant: 'secondary' },
            {
              label: 'Cancel Invoice',
              variant: 'danger',
              onClick: async () => {
                const r = await apiRequest(`${config.ENDPOINTS.FEE_INVOICES}/${encodeURIComponent(btn.dataset.cancel)}/cancel`, {
                  method: 'PATCH',
                  body: JSON.stringify(withSchoolBody({ reason: document.getElementById('cnReason').value.trim() })),
                });
                closeModal();
                if (!r.ok) return showToast('Failed', r.data.message || 'Failed.', 'danger');
                showToast('Cancelled', r.data.message, 'success');
                loadInvoices();
              },
            },
          ],
        });
      }));
    }

    document.getElementById('bulkGenerateBtn').addEventListener('click', async () => {
      const stR = await apiRequest(`${config.ENDPOINTS.FEE_STRUCTURES}?status=active&limit=100`);
      const structures = (stR.ok && stR.data.feeStructures) || [];
      if (!structures.length) return showToast('Setup Needed', 'No active fee structures found.', 'warning');
      const defPeriod = new Date().toISOString().slice(0, 7);

      openModal({
        title: 'Bulk Generate Invoices',
        bodyHtml: `
          <div id="bgFb"></div>
          <div class="field mb-2"><label for="bgStr">Fee Structure</label><select id="bgStr" class="field-select">${structures.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`).join('')}</select></div>
          <div class="field mb-2"><label for="bgPeriod">Billing Period <span class="req">*</span></label><input type="text" id="bgPeriod" class="field-input" value="${defPeriod}" /></div>
          <div class="field"><label for="bgDue">Due Date Override (optional)</label><input type="date" id="bgDue" class="field-input" /></div>
        `,
        actions: [
          { label: 'Cancel', variant: 'secondary' },
          {
            label: 'Generate Bulk',
            variant: 'primary',
            onClick: async () => {
              const r = await apiRequest(`${config.ENDPOINTS.FEE_INVOICES}/generate-bulk`, {
                method: 'POST',
                body: JSON.stringify(withSchoolBody({ feeStructureId: document.getElementById('bgStr').value, billingPeriod: document.getElementById('bgPeriod').value.trim(), dueDate: document.getElementById('bgDue').value || undefined })),
              });
              if (!r.ok) {
                document.getElementById('bgFb').innerHTML = `<div class="alert alert-danger mb-2">${escapeHtml(r.data.message || 'Failed')}</div>`;
                return;
              }
              closeModal();
              showToast('Done', r.data.message, 'success');
              loadInvoices();
            },
          },
        ],
      });
    });

    const urlStatus = new URLSearchParams(window.location.search).get('status');
    const statusFilterEl = document.getElementById('invStatusFilter');
    if (urlStatus && statusFilterEl && Array.from(statusFilterEl.options).some((o) => o.value === urlStatus)) {
      statusFilterEl.value = urlStatus;
    }

    mountSuperAdminSchoolBar(user, loadInvoices);
    statusFilterEl.addEventListener('change', loadInvoices);
    loadInvoices();
  });
})();
