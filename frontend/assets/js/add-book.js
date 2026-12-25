(async function () {
  'use strict';
  const ui = await window.Part10UI.initPage('library', 'add-book', {
    allowedRoles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'],
    redirectUrl: 'library-books.html',
  });
  if (!ui) return;
  const esc = ui.escapeHtml;

  async function loadCategories() {
    const res = await ui.apiRequest('/library/categories');
    const cats = (res.data && res.data.data) || [];
    document.getElementById('catDatalist').innerHTML = cats.map((c) => `<option value="${esc(c.name)}"></option>`).join('');
    document.getElementById('catListWrap').innerHTML = cats.length
      ? cats.map((c) => `<span class="badge badge-info" style="margin:0.2rem;">${esc(c.name)}</span>`).join('')
      : '<p class="text-muted">No categories created yet.</p>';
  }

  document.getElementById('catForm').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const res = await ui.apiRequest('/library/categories', {
      method: 'POST',
      body: JSON.stringify(ui.withSchoolBody({
        name: document.getElementById('cName').value.trim(),
        description: document.getElementById('cDesc').value.trim(),
      })),
    });
    if (!res.ok) return ui.showAlert('pageAlert', 'danger', res.data.message || 'Failed to add category.');
    ui.showToast('Category added!', 'success');
    ev.target.reset();
    await loadCategories();
  });

  document.getElementById('bookForm').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    ui.showAlert('pageAlert', '', '');
    const payload = ui.withSchoolBody({
      title: document.getElementById('bTitle').value.trim(),
      author: document.getElementById('bAuthor').value.trim(),
      accessionNumber: document.getElementById('bAccession').value.trim(),
      category: document.getElementById('bCategory').value.trim(),
      isbn: document.getElementById('bIsbn').value.trim(),
      publisher: document.getElementById('bPublisher').value.trim(),
      edition: document.getElementById('bEdition').value.trim(),
      publicationYear: document.getElementById('bYear').value || null,
      language: document.getElementById('bLang').value.trim() || 'English',
      totalCopies: Number(document.getElementById('bCopies').value),
      shelfLocation: document.getElementById('bShelf').value.trim(),
      description: document.getElementById('bDesc').value.trim(),
    });
    const res = await ui.apiRequest('/library/books', { method: 'POST', body: JSON.stringify(payload) });
    if (!res.ok) return ui.showAlert('pageAlert', 'danger', res.data.message || 'Failed to add book.');
    ui.showToast('Book added to catalog!', 'success');
    ev.target.reset();
  });

  ui.mountSuperAdminSchoolBar(ui.user, loadCategories);
  await loadCategories();
})();
