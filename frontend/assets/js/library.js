(async function () {
  'use strict';
  const ui = await window.Part10UI.initPage('library', 'dashboard');
  if (!ui) return;
  const esc = ui.escapeHtml;
  let chartInst = null;

  if (ui.isAdmin) {
    document.getElementById('adminStatsGrid').classList.remove('hidden');
    document.getElementById('catChartCard').classList.remove('hidden');
    document.getElementById('libActions').innerHTML = '<a href="add-book.html" class="btn btn-primary btn-sm">+ Add Book</a> <a href="book-issue.html" class="btn btn-secondary btn-sm">Issue Book</a>';
  } else {
    document.getElementById('issuesHeading').textContent = 'My Borrowing History';
  }

  async function loadDashboard() {
    ui.showAlert('pageAlert', '', '');
    const reqs = [ui.apiRequest('/library/issues?limit=10')];
    if (ui.isAdmin) reqs.push(ui.apiRequest('/library/stats'));
    const [issRes, statRes] = await Promise.all(reqs);

    if (ui.isAdmin && statRes && statRes.ok) {
      const d = statRes.data.data;
      document.getElementById('lsTitles').textContent = d.totalTitles;
      document.getElementById('lsTotal').textContent = d.totalCopies;
      document.getElementById('lsAvail').textContent = d.availableCopies;
      document.getElementById('lsIssued').textContent = d.issuedCopies;
      document.getElementById('lsOverdue').textContent = d.overdueCount;
      document.getElementById('lsFinesPaid').textContent = ui.fmtMoney(d.totalFinesCollected);

      const canvas = document.getElementById('libCategoryChart');
      if (canvas && window.Chart && (d.byCategory || []).length) {
        if (chartInst) chartInst.destroy();
        chartInst = new Chart(canvas, {
          type: 'bar',
          data: {
            labels: d.byCategory.map((c) => c._id),
            datasets: [{ label: 'Copies', data: d.byCategory.map((c) => c.copies), backgroundColor: '#2563eb', borderRadius: 6 }],
          },
          options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } },
        });
      }
    } else if (ui.isAdmin && statRes && !statRes.ok) {
      ui.showAlert('pageAlert', 'warning', statRes.data.message || 'Select a schoolId to load library stats.');
    }

    const body = document.getElementById('recentIssuesBody');
    const issues = (issRes.data && issRes.data.data) || [];
    if (!issues.length) {
      body.innerHTML = '<tr><td colspan="4" class="empty-state">No borrowing records found.</td></tr>';
      return;
    }
    body.innerHTML = issues.map((i) => `
      <tr>
        <td><strong>${i.bookId ? esc(i.bookId.title) : 'Book'}</strong></td>
        <td>${i.borrowerId ? esc(`${i.borrowerId.firstName} ${i.borrowerId.lastName}`) : '—'} <span class="text-muted">(${esc(i.borrowerType)})</span></td>
        <td>${ui.fmtDate(i.dueDate)}</td>
        <td><span class="badge badge-${ui.statusBadge(i.isOverdue ? 'overdue' : i.status)}">${esc(i.isOverdue ? 'overdue' : i.status)}</span></td>
      </tr>
    `).join('');
  }

  ui.mountSuperAdminSchoolBar(ui.user, loadDashboard);
  await loadDashboard();
})();
