(async function () {
  'use strict';
  const ui = await window.Part10UI.initPage('library', 'return', {
    allowedRoles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'],
    redirectUrl: 'library-books.html',
  });
  if (!ui) return;
  const esc = ui.escapeHtml;

  async function loadIssues() {
    ui.showAlert('pageAlert', '', '');
    const st = document.getElementById('issueStatusFilter').value;
    const res = await ui.apiRequest(`/library/issues?limit=100${st ? `&status=${st}` : ''}`);
    const body = document.getElementById('returnsBody');
    if (!res.ok) {
      ui.showAlert('pageAlert', 'danger', res.data.message || 'Failed to load issues.');
      return;
    }
    const items = (res.data && res.data.data) || [];
    if (!items.length) {
      body.innerHTML = '<tr><td colspan="6" class="empty-state">No book issue records found.</td></tr>';
      return;
    }
    body.innerHTML = items.map((i) => {
      const id = i._id || i.id;
      const isActive = i.status !== 'returned';
      const unpaid = Number(i.unpaidFine || 0);
      return `
        <tr>
          <td><strong>${i.bookId ? esc(i.bookId.title) : '—'}</strong><div class="text-muted" style="font-size:0.75rem;">${i.bookId ? esc(i.bookId.accessionNumber) : ''}</div></td>
          <td>${i.borrowerId ? esc(`${i.borrowerId.firstName} ${i.borrowerId.lastName}`) : '—'} (${esc(i.borrowerType)})</td>
          <td>${ui.fmtDate(i.issueDate)} → <strong>${ui.fmtDate(i.dueDate)}</strong></td>
          <td><span class="badge badge-${ui.statusBadge(i.isOverdue ? 'overdue' : i.status)}">${esc(i.isOverdue ? `overdue (${i.overdueDays}d)` : i.status)}</span></td>
          <td>${i.fineWaived ? '<span class="badge badge-info">Waived</span>' : ui.fmtMoney(unpaid)}</td>
          <td>
            ${isActive ? `<button type="button" class="btn btn-primary btn-sm" data-ret="${id}">Return</button> <button type="button" class="btn btn-secondary btn-sm" data-ren="${id}">Renew +14d</button>` : ''}
            ${unpaid > 0 && !i.fineWaived ? `<button type="button" class="btn btn-success btn-sm" data-pay="${id}" data-amt="${unpaid}">Pay Fine</button> <button type="button" class="btn btn-warning btn-sm" data-waive="${id}">Waive</button>` : ''}
          </td>
        </tr>
      `;
    }).join('');

    body.querySelectorAll('[data-ret]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Mark this book as returned?')) return;
        const r = await ui.apiRequest(`/library/issues/${btn.dataset.ret}/return`, { method: 'PATCH', body: JSON.stringify(ui.withSchoolBody({})) });
        if (!r.ok) return ui.showAlert('pageAlert', 'danger', r.data.message || 'Return failed.');
        ui.showToast(r.data.message || 'Returned!', 'success');
        await loadIssues();
      });
    });

    body.querySelectorAll('[data-ren]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const r = await ui.apiRequest(`/library/issues/${btn.dataset.ren}/renew`, { method: 'PATCH', body: JSON.stringify(ui.withSchoolBody({ days: 14 })) });
        if (!r.ok) return ui.showAlert('pageAlert', 'danger', r.data.message || 'Renewal failed.');
        ui.showToast(r.data.message || 'Renewed!', 'success');
        await loadIssues();
      });
    });

    body.querySelectorAll('[data-pay]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const input = prompt(`Record manual fine payment (max ₹${btn.dataset.amt}):`, btn.dataset.amt);
        if (input === null) return;
        const r = await ui.apiRequest(`/library/issues/${btn.dataset.pay}/pay-fine`, {
          method: 'PATCH',
          body: JSON.stringify(ui.withSchoolBody({ amount: Number(input) })),
        });
        if (!r.ok) return ui.showAlert('pageAlert', 'danger', r.data.message || 'Fine payment failed.');
        ui.showToast('Fine payment recorded!', 'success');
        await loadIssues();
      });
    });

    body.querySelectorAll('[data-waive]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const reason = prompt('Enter mandatory reason for waiving this library fine:');
        if (!reason) return;
        const r = await ui.apiRequest(`/library/issues/${btn.dataset.waive}/waive-fine`, {
          method: 'PATCH',
          body: JSON.stringify(ui.withSchoolBody({ reason })),
        });
        if (!r.ok) return ui.showAlert('pageAlert', 'danger', r.data.message || 'Waiver failed.');
        ui.showToast('Fine waived and logged.', 'warning');
        await loadIssues();
      });
    });
  }

  document.getElementById('issueStatusFilter').addEventListener('change', loadIssues);
  ui.mountSuperAdminSchoolBar(ui.user, loadIssues);
  await loadIssues();
})();
