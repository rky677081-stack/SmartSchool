(function () {
  'use strict';
  const { config, escapeHtml, formatShortDate } = window.SmartSchool;
  const { initFeesPage, getSelectedSchoolId } = window.FeesUI;

  document.addEventListener('DOMContentLoaded', async () => {
    const ctx = await initFeesPage('payments');
    if (!ctx) return;
    const { user, apiRequest, mountSuperAdminSchoolBar, fmtMoney } = ctx;
    const paymentId = new URLSearchParams(window.location.search).get('id');
    const mount = document.getElementById('receiptMount');
    const pdfBtn = document.getElementById('downloadReceiptPdfBtn');

    if (!paymentId) {
      mount.innerHTML = '<div class="card state-panel"><h3>Missing receipt ID</h3><a href="fee-payments.html" class="btn btn-primary btn-sm mt-2">Go to Payments</a></div>';
      return;
    }

    async function loadReceipt() {
      const res = await apiRequest(`${config.ENDPOINTS.FEE_PAYMENTS}/${encodeURIComponent(paymentId)}/receipt`);
      if (!res.ok) {
        mount.innerHTML = `<div class="card state-panel"><h3>Receipt unavailable</h3><p>${escapeHtml(res.data.message || 'Access denied or not found.')}</p></div>`;
        return;
      }
      const r = res.data.receipt;
      const sid = user.role === 'SUPER_ADMIN' ? getSelectedSchoolId() : '';
      pdfBtn.href = `${config.API_BASE_URL}${config.ENDPOINTS.FEE_PAYMENTS}/${encodeURIComponent(paymentId)}/receipt/pdf${sid ? `?schoolId=${encodeURIComponent(sid)}` : ''}`;
      pdfBtn.classList.remove('hidden');

      mount.innerHTML = `
        <article class="receipt-sheet">
          <div class="receipt-header">
            <div class="rc-brand">
              <img src="assets/images/logo.svg" alt="SmartSchool Logo" />
              <div><h1>SmartSchool Management System</h1><p>Official Fee Payment Receipt</p></div>
            </div>
            <span class="badge badge-success">${escapeHtml(r.paymentStatus)}</span>
          </div>
          <div class="receipt-body">
            <dl class="rc-meta-grid">
              <div class="rc-meta-item"><dt>Receipt Number</dt><dd>${escapeHtml(r.receiptNumber)}</dd></div>
              <div class="rc-meta-item"><dt>Payment Reference</dt><dd>${escapeHtml(r.transactionReference)}</dd></div>
              <div class="rc-meta-item"><dt>Invoice Number</dt><dd>${escapeHtml(r.invoiceNumber)}</dd></div>
              <div class="rc-meta-item"><dt>Student Name</dt><dd>${escapeHtml(r.studentName)}</dd></div>
              <div class="rc-meta-item"><dt>Admission Number</dt><dd>${escapeHtml(r.admissionNumber)}</dd></div>
              <div class="rc-meta-item"><dt>Class &amp; Section</dt><dd>${escapeHtml(r.className)} — ${escapeHtml(r.sectionName)}</dd></div>
              <div class="rc-meta-item"><dt>Payment Date</dt><dd>${escapeHtml(formatShortDate(r.paymentDate))}</dd></div>
              <div class="rc-meta-item"><dt>Payment Method</dt><dd>${escapeHtml(r.paymentMethod)}</dd></div>
            </dl>
            <div class="receipt-totals">
              <div><span>Previous Balance</span><strong>${fmtMoney(r.previousBalance)}</strong></div>
              <div><span>Amount Received</span><strong class="text-success">${fmtMoney(r.amount)}</strong></div>
              <div><span>Remaining Balance</span><strong>${fmtMoney(r.remainingBalance)}</strong></div>
            </div>
            ${r.remarks ? `<p class="mt-3 text-muted"><strong>Remarks:</strong> ${escapeHtml(r.remarks)}</p>` : ''}
            <div class="rc-signatures">
              <div class="rc-sig-line">Authorized Signature</div>
              <div class="rc-sig-line">Accounts Officer</div>
              <div class="rc-sig-line">Parent / Guardian</div>
            </div>
          </div>
        </article>
      `;
    }

    document.getElementById('printReceiptBtn').addEventListener('click', () => window.print());
    mountSuperAdminSchoolBar(user, loadReceipt);
    loadReceipt();
  });
})();
