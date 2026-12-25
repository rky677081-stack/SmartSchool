(async function () {
  'use strict';
  const ui = await window.Part10UI.initPage('library', 'reports', {
    allowedRoles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'],
    redirectUrl: 'library-books.html',
  });
  if (!ui) return;
  const esc = ui.escapeHtml;
  let overdueRows = [];

  async function loadReports() {
    ui.showAlert('pageAlert', '', '');
    const [statRes, odRes] = await Promise.all([
      ui.apiRequest('/library/stats'),
      ui.apiRequest('/library/overdue'),
    ]);
    if (statRes.ok) {
      const s = statRes.data.data;
      document.getElementById('lrOverdue').textContent = s.overdueCount;
      document.getElementById('lrUnpaid').textContent = ui.fmtMoney(s.totalFinesUnpaid);
      document.getElementById('lrCollected').textContent = ui.fmtMoney(s.totalFinesCollected);
      document.getElementById('lrCats').textContent = s.categoryCount;
    }
    const body = document.getElementById('overdueBody');
    overdueRows = (odRes.data && odRes.data.data) || [];
    if (!overdueRows.length) {
      body.innerHTML = '<tr><td colspan="6" class="empty-state">Zero overdue books!</td></tr>';
      return;
    }
    body.innerHTML = overdueRows.map((o) => `
      <tr>
        <td><strong>${o.bookId ? esc(o.bookId.title) : '—'}</strong></td>
        <td>${o.borrowerId ? esc(`${o.borrowerId.firstName} ${o.borrowerId.lastName}`) : '—'} (${esc(o.borrowerType)})</td>
        <td>${ui.fmtDate(o.dueDate)}</td>
        <td class="text-danger"><strong>${o.overdueDays} day(s)</strong></td>
        <td>${ui.fmtMoney(o.calculatedFine)}</td>
        <td>${ui.fmtMoney(o.unpaidFine)}</td>
      </tr>
    `).join('');
  }

  document.getElementById('exportOverdueBtn').addEventListener('click', () => {
    if (!overdueRows.length) return ui.showToast('No overdue rows to export.', 'warning');
    const rows = [['Book', 'Borrower', 'Type', 'Due Date', 'Overdue Days', 'Calculated Fine', 'Unpaid Fine']];
    overdueRows.forEach((o) => rows.push([
      o.bookId ? o.bookId.title : '',
      o.borrowerId ? `${o.borrowerId.firstName} ${o.borrowerId.lastName}` : '',
      o.borrowerType,
      ui.fmtDate(o.dueDate),
      o.overdueDays,
      o.calculatedFine,
      o.unpaidFine,
    ]));
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    a.download = 'smartschool_overdue_books.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  });

  ui.mountSuperAdminSchoolBar(ui.user, loadReports);
  await loadReports();
})();
