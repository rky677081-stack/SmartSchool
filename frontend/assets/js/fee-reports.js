(function () {
  'use strict';
  const { config, escapeHtml, formatShortDate } = window.SmartSchool;
  const { initFeesPage, getSelectedSchoolId } = window.FeesUI;

  document.addEventListener('DOMContentLoaded', async () => {
    const ctx = await initFeesPage('reports', { adminOnly: true });
    if (!ctx) return;
    const { user, apiRequest, mountSuperAdminSchoolBar, fmtMoney, feeStatusBadge, showAlert } = ctx;

    async function loadReport() {
      showAlert('pageAlert', '', '');
      const type = document.getElementById('repType').value;
      const csvBtn = document.getElementById('exportCsvBtn');
      const sid = user.role === 'SUPER_ADMIN' ? getSelectedSchoolId() : '';
      const csvEndpoint = type === 'overdue' ? 'outstanding' : type;
      csvBtn.href = `${config.API_BASE_URL}${config.ENDPOINTS.FEES_REPORTS}/${csvEndpoint}?format=csv${sid ? `&schoolId=${encodeURIComponent(sid)}` : ''}`;

      const res = await apiRequest(`${config.ENDPOINTS.FEES_REPORTS}/${type}`);
      if (!res.ok) return showAlert('pageAlert', 'warning', res.data.message || 'Unable to generate report.');

      const head = document.getElementById('reportHead');
      const body = document.getElementById('reportBody');

      if (type === 'collection') {
        document.getElementById('reportSummaryLine').textContent = `Total Collected: ${fmtMoney(res.data.totalCollected)} • ${res.data.count} payment(s)`;
        head.innerHTML = '<tr><th>Receipt #</th><th>Date</th><th>Student</th><th>Method</th><th>Amount</th><th>Status</th></tr>';
        const rows = res.data.payments || [];
        body.innerHTML = rows.length
          ? rows.map((p) => `<tr><td><strong>${escapeHtml(p.receiptNumber)}</strong></td><td>${escapeHtml(formatShortDate(p.paymentDate))}</td><td>${escapeHtml(p.studentId ? `${p.studentId.firstName} ${p.studentId.lastName}` : '—')}</td><td>${escapeHtml(p.paymentMethod)}</td><td class="money-positive">${fmtMoney(p.amount)}</td><td><span class="badge badge-${feeStatusBadge(p.paymentStatus)}">${escapeHtml(p.paymentStatus)}</span></td></tr>`).join('')
          : '<tr><td colspan="6" class="empty-state">No collection records found.</td></tr>';
      } else {
        const total = type === 'overdue' ? res.data.totalOverdue : res.data.totalOutstanding;
        document.getElementById('reportSummaryLine').textContent = `Total ${type === 'overdue' ? 'Overdue' : 'Outstanding'}: ${fmtMoney(total)} • ${res.data.count} invoice(s)`;
        head.innerHTML = '<tr><th>Invoice #</th><th>Student</th><th>Class</th><th>Due Date</th><th>Total</th><th>Paid</th><th>Balance</th><th>Status</th></tr>';
        const rows = res.data.invoices || [];
        body.innerHTML = rows.length
          ? rows.map((i) => `<tr><td><strong>${escapeHtml(i.invoiceNumber)}</strong></td><td>${escapeHtml(i.studentId ? `${i.studentId.firstName} ${i.studentId.lastName}` : '—')}</td><td>${escapeHtml((i.classId && i.classId.name) || '—')}</td><td>${escapeHtml(formatShortDate(i.dueDate))}</td><td>${fmtMoney(i.totalAmount)}</td><td>${fmtMoney(i.amountPaid)}</td><td class="money-due">${fmtMoney(i.balanceAmount)}</td><td><span class="badge badge-${feeStatusBadge(i.status)}">${escapeHtml(i.status)}</span></td></tr>`).join('')
          : '<tr><td colspan="8" class="empty-state">No matching invoices found.</td></tr>';
      }
    }

    mountSuperAdminSchoolBar(user, loadReport);
    document.getElementById('runRepBtn').addEventListener('click', loadReport);
    document.getElementById('repType').addEventListener('change', loadReport);
    loadReport();
  });
})();
