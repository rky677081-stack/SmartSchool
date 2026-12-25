(async function () {
  'use strict';
  const ui = await window.Part10UI.initPage('library', 'issue', {
    allowedRoles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'],
    redirectUrl: 'library-books.html',
  });
  if (!ui) return;
  const esc = ui.escapeHtml;
  const preselectBook = new URLSearchParams(window.location.search).get('bookId');

  // Default due date = +14 days
  const defDue = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
  document.getElementById('iDue').value = defDue.toISOString().slice(0, 10);

  let students = [];
  let teachers = [];

  function syncBorrowers() {
    const type = document.getElementById('iType').value;
    const sel = document.getElementById('iBorrower');
    if (type === 'teacher') {
      sel.innerHTML = teachers.map((t) => `<option value="${t._id || t.id}">${esc(t.firstName)} ${esc(t.lastName)} (${esc(t.employeeId)})</option>`).join('');
    } else {
      sel.innerHTML = students.map((s) => `<option value="${s._id || s.id}">${esc(s.firstName)} ${esc(s.lastName)} (${esc(s.admissionNumber)})</option>`).join('');
    }
  }

  async function loadOptions() {
    const [bRes, sRes, tRes] = await Promise.all([
      ui.apiRequest('/library/books?availableOnly=true&limit=200'),
      ui.apiRequest('/students?limit=200'),
      ui.apiRequest('/teachers?limit=200'),
    ]);
    const books = (bRes.data && bRes.data.data) || [];
    students = (sRes.data && sRes.data.data) || [];
    teachers = (tRes.data && tRes.data.data) || [];

    const bSel = document.getElementById('iBook');
    bSel.innerHTML = books.length
      ? books.map((b) => `<option value="${b._id || b.id}" ${preselectBook === String(b._id || b.id) ? 'selected' : ''}>${esc(b.title)} [${esc(b.accessionNumber)}] — ${b.availableCopies} avail</option>`).join('')
      : '<option value="">No available books</option>';
    syncBorrowers();
  }

  document.getElementById('iType').addEventListener('change', syncBorrowers);
  document.getElementById('issueForm').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    ui.showAlert('pageAlert', '', '');
    const payload = ui.withSchoolBody({
      bookId: document.getElementById('iBook').value,
      borrowerType: document.getElementById('iType').value,
      borrowerId: document.getElementById('iBorrower').value,
      dueDate: document.getElementById('iDue').value,
      dailyFineAmount: Number(document.getElementById('iDailyFine').value),
      maxFineAmount: Number(document.getElementById('iMaxFine').value),
      remarks: document.getElementById('iRemarks').value.trim(),
    });
    const res = await ui.apiRequest('/library/issues', { method: 'POST', body: JSON.stringify(payload) });
    if (!res.ok) return ui.showAlert('pageAlert', 'danger', res.data.message || 'Could not issue book.');
    ui.showToast('Book issued successfully!', 'success');
    await loadOptions();
  });

  ui.mountSuperAdminSchoolBar(ui.user, loadOptions);
  await loadOptions();
})();
