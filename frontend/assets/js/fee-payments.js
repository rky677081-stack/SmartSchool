(function () {
  'use strict';
  const { config, escapeHtml, formatShortDate, openModal, closeModal } = window.SmartSchool;
  const { initFeesPage } = window.FeesUI;

  document.addEventListener('DOMContentLoaded', async () => {
    const ctx = await initFeesPage('payments');
    if (!ctx) return;
    const { user, isAdmin, apiRequest, withSchoolBody, mountSuperAdminSchoolBar, fmtMoney, feeStatusBadge, showAlert, showToast } = ctx;
    if (isAdmin) document.getElementById('recordPaymentBtn').classList.remove('hidden');

    async function loadPayments() {
      showAlert('pageAlert', '', '');
      const res = await apiRequest(`${config.ENDPOINTS.FEE_PAYMENTS}?limit=100`);
      const tbody = document.getElementById('paymentsTableBody');
      if (!res.ok) return showAlert('pageAlert', 'warning', res.data.message || 'Unable to load payments.');
      const items = res.data.payments || [];
      if (!items.length) {
        tbody.innerHTML = '<tr><td colspan="8" class="empty-state">No payments recorded yet.</td></tr>';
        return;
      }

      tbody.innerHTML = items.map((p) => `
        <tr>
          <td><strong>${escapeHtml(p.receiptNumber)}</strong></td>
          <td>${escapeHtml(p.studentId ? `${p.studentId.firstName} ${p.studentId.lastName}` : '—')}</td>
          <td>${escapeHtml((p.invoiceId && p.invoiceId.invoiceNumber) || '—')}</td>
          <td>${escapeHtml(p.paymentMethod)}</td>
          <td class="money-positive">${fmtMoney(p.amount)}</td>
          <td>${escapeHtml(formatShortDate(p.paymentDate))}</td>
          <td><span class="badge badge-${feeStatusBadge(p.paymentStatus)}">${escapeHtml(p.paymentStatus)}</span></td>
          <td><div class="table-actions">
            <a href="fee-receipt.html?id=${encodeURIComponent(p.id)}" class="btn btn-secondary btn-sm">Receipt</a>
            ${isAdmin && p.paymentStatus === 'Recorded' ? `<button type="button" class="btn btn-ghost btn-sm" data-verify="${escapeHtml(p.id)}">Verify</button>` : ''}
            ${isAdmin && p.paymentStatus !== 'Reversed' ? `<button type="button" class="btn btn-ghost btn-sm text-danger" data-reverse="${escapeHtml(p.id)}">Reverse</button>` : ''}
          </div></td>
        </tr>
      `).join('');

      tbody.querySelectorAll('[data-verify]').forEach((btn) => btn.addEventListener('click', async () => {
        const r = await apiRequest(`${config.ENDPOINTS.FEE_PAYMENTS}/${encodeURIComponent(btn.dataset.verify)}/verify`, { method: 'PATCH', body: JSON.stringify(withSchoolBody({})) });
        if (!r.ok) return showToast('Failed', r.data.message || 'Failed.', 'danger');
        showToast('Verified', r.data.message, 'success');
        loadPayments();
      }));

      tbody.querySelectorAll('[data-reverse]').forEach((btn) => btn.addEventListener('click', () => {
        openModal({
          title: 'Reverse Payment?',
          bodyHtml: `<p>This restores the balance on the associated invoice and logs an audit entry.</p><div class="field"><label for="rvReason">Reason <span class="req">*</span></label><input type="text" id="rvReason" class="field-input" placeholder="e.g., Cheque bounced" /></div>`,
          actions: [
            { label: 'Cancel', variant: 'secondary' },
            {
              label: 'Confirm Reversal',
              variant: 'danger',
              onClick: async () => {
                const r = await apiRequest(`${config.ENDPOINTS.FEE_PAYMENTS}/${encodeURIComponent(btn.dataset.reverse)}/reverse`, {
                  method: 'PATCH',
                  body: JSON.stringify(withSchoolBody({ reason: document.getElementById('rvReason').value.trim() })),
                });
                closeModal();
                if (!r.ok) return showToast('Failed', r.data.message || 'Failed.', 'danger');
                showToast('Reversed', r.data.message, 'success');
                loadPayments();
              },
            },
          ],
        });
      }));
    }

    document.getElementById('recordPaymentBtn').addEventListener('click', async () => {
      const invR = await apiRequest(`${config.ENDPOINTS.FEE_INVOICES}?limit=100`);
      const openInvoices = ((invR.ok && invR.data.invoices) || []).filter((i) => i.balanceAmount > 0 && i.status !== 'Cancelled');
      if (!openInvoices.length) return showToast('No Open Invoices', 'All invoices are paid or none exist yet.', 'info');

      openModal({
        title: 'Record Fee Payment',
        bodyHtml: `
          <div id="payFb"></div>
          <div class="field mb-2"><label for="payInv">Invoice</label><select id="payInv" class="field-select">${openInvoices.map((i) => `<option value="${escapeHtml(i.id)}" data-bal="${i.balanceAmount}">${escapeHtml(i.invoiceNumber)} — ${escapeHtml(i.studentId ? `${i.studentId.firstName} ${i.studentId.lastName}` : '')} (Bal: ${fmtMoney(i.balanceAmount)})</option>`).join('')}</select></div>
          <div class="form-grid-2 mb-2">
            <div class="field"><label for="payAmt">Amount <span class="req">*</span></label><input type="number" id="payAmt" class="field-input" min="0.01" step="0.01" value="${openInvoices[0].balanceAmount}" /></div>
            <div class="field"><label for="payMethod">Method</label><select id="payMethod" class="field-select"><option value="Cash">Cash</option><option value="UPI">UPI</option><option value="Bank Transfer">Bank Transfer</option><option value="Card">Card</option><option value="Cheque">Cheque</option><option value="Other">Other</option></select></div>
          </div>
          <div class="field mb-2"><label for="payRef">Transaction Reference (optional)</label><input type="text" id="payRef" class="field-input" placeholder="Auto-generated if blank" /></div>
          <div class="field"><label for="payRemarks">Remarks</label><input type="text" id="payRemarks" class="field-input" /></div>
        `,
        actions: [
          { label: 'Cancel', variant: 'secondary' },
          {
            label: 'Record Payment',
            variant: 'primary',
            onClick: async () => {
              const payload = withSchoolBody({
                invoiceId: document.getElementById('payInv').value,
                amount: Number(document.getElementById('payAmt').value),
                paymentMethod: document.getElementById('payMethod').value,
                transactionReference: document.getElementById('payRef').value.trim() || undefined,
                remarks: document.getElementById('payRemarks').value.trim(),
              });
              const r = await apiRequest(config.ENDPOINTS.FEE_PAYMENTS, { method: 'POST', body: JSON.stringify(payload) });
              if (!r.ok) {
                document.getElementById('payFb').innerHTML = `<div class="alert alert-danger mb-2">${escapeHtml(r.data.message || 'Failed')}</div>`;
                return;
              }
              closeModal();
              showToast('Payment Recorded', r.data.message, 'success');
              loadPayments();
            },
          },
        ],
      });

      document.getElementById('payInv').addEventListener('change', (e) => {
        const opt = e.target.selectedOptions[0];
        if (opt && opt.dataset.bal) document.getElementById('payAmt').value = opt.dataset.bal;
      });
    });

    mountSuperAdminSchoolBar(user, loadPayments);
    loadPayments();
  });
})();
