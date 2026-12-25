(function () {
  'use strict';
  const { config, escapeHtml, formatShortDate } = window.SmartSchool;
  const { initFeesPage } = window.FeesUI;
  let chart = null;

  document.addEventListener('DOMContentLoaded', async () => {
    const ctx = await initFeesPage('dashboard', { adminOnly: true });
    if (!ctx) return;
    const { apiRequest, fmtMoney, showAlert, mountSuperAdminSchoolBar, user } = ctx;

    async function loadDashboard() {
      showAlert('pageAlert', '', '');
      const res = await apiRequest(config.ENDPOINTS.FEES_DASHBOARD);
      if (!res.ok) return showAlert('pageAlert', 'warning', res.data.message || 'Unable to load dashboard.');

      const d = res.data.dashboard;
      document.getElementById('fdAssigned').textContent = d.totalFeesAssigned;
      document.getElementById('fdInvoices').textContent = d.totalInvoicesGenerated;
      document.getElementById('fdCollected').textContent = fmtMoney(d.totalAmountCollected);
      document.getElementById('fdOutstanding').textContent = fmtMoney(d.totalOutstandingAmount);
      document.getElementById('fdOverdue').textContent = fmtMoney(d.overdueAmount);
      document.getElementById('fdPartial').textContent = d.partiallyPaidInvoices;
      document.getElementById('fdPaid').textContent = d.fullyPaidInvoices;
      document.getElementById('fdConcLate').textContent = `${fmtMoney(d.totalConcessions)} / ${fmtMoney(d.totalLateFees)}`;

      if (typeof window.Chart !== 'undefined') {
        if (chart) chart.destroy();
        const rows = d.monthlyCollection || [];
        chart = new Chart(document.getElementById('feeCollectionChart').getContext('2d'), {
          type: 'bar',
          data: {
            labels: rows.length ? rows.map((r) => r.month) : ['No Payments'],
            datasets: [{ label: 'Collected ($)', data: rows.length ? rows.map((r) => r.amount) : [0], backgroundColor: '#10b981', borderRadius: 6 }],
          },
          options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true } } },
        });
      }

      const rp = d.recentPayments || [];
      document.getElementById('recentPaymentsBody').innerHTML = rp.length
        ? rp.map((p) => `<tr><td><a href="fee-receipt.html?id=${encodeURIComponent(p.id || p._id)}"><strong>${escapeHtml(p.receiptNumber)}</strong></a></td><td>${escapeHtml(p.studentId ? `${p.studentId.firstName} ${p.studentId.lastName}` : '—')}</td><td>${escapeHtml(p.paymentMethod)}</td><td class="money-positive">${fmtMoney(p.amount)}</td></tr>`).join('')
        : '<tr><td colspan="4" class="empty-state">No payments recorded yet.</td></tr>';

      const ud = d.upcomingDue || [];
      document.getElementById('upcomingDueBody').innerHTML = ud.length
        ? ud.map((i) => `<tr><td><strong>${escapeHtml(i.invoiceNumber)}</strong></td><td>${escapeHtml(i.studentId ? `${i.studentId.firstName} ${i.studentId.lastName}` : '—')}</td><td>${escapeHtml(formatShortDate(i.dueDate))}</td><td class="money-due">${fmtMoney(i.balanceAmount)}</td></tr>`).join('')
        : '<tr><td colspan="4" class="empty-state">No pending invoices.</td></tr>';
    }

    mountSuperAdminSchoolBar(user, loadDashboard);
    document.getElementById('refreshFeeDashBtn').addEventListener('click', loadDashboard);
    loadDashboard();
  });
})();
