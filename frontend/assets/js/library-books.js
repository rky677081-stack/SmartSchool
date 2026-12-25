(async function () {
  'use strict';
  const ui = await window.Part10UI.initPage('library', 'books');
  if (!ui) return;
  const esc = ui.escapeHtml;
  let page = 1;

  if (ui.isAdmin) {
    document.getElementById('catalogActions').innerHTML = '<a href="add-book.html" class="btn btn-primary btn-sm">+ Add Book</a>';
  }

  async function loadCategories() {
    const res = await ui.apiRequest('/library/categories');
    const cats = (res.data && res.data.data) || [];
    document.getElementById('catFilter').innerHTML = '<option value="">All Categories</option>' + cats.map((c) => `<option value="${esc(c.name)}">${esc(c.name)}</option>`).join('');
  }

  async function loadBooks() {
    ui.showAlert('pageAlert', '', '');
    const qs = new URLSearchParams({ page, limit: 20 });
    const q = document.getElementById('bookSearch').value.trim();
    const cat = document.getElementById('catFilter').value;
    if (q) qs.set('search', q);
    if (cat) qs.set('category', cat);
    if (document.getElementById('availOnly').checked) qs.set('availableOnly', 'true');

    const res = await ui.apiRequest(`/library/books?${qs.toString()}`);
    const body = document.getElementById('booksBody');
    if (!res.ok) {
      ui.showAlert('pageAlert', 'danger', res.data.message || 'Failed to load books.');
      body.innerHTML = '<tr><td colspan="8" class="empty-state">Unable to load books.</td></tr>';
      return;
    }

    const books = (res.data && res.data.data) || [];
    const pg = (res.data && res.data.pagination) || { page: 1, totalPages: 1, total: 0 };
    if (!books.length) {
      body.innerHTML = '<tr><td colspan="8" class="empty-state">No books found matching your filters.</td></tr>';
      document.getElementById('booksPagination').innerHTML = '';
      return;
    }

    body.innerHTML = books.map((b) => {
      const id = b._id || b.id;
      return `
        <tr>
          <td><code>${esc(b.accessionNumber)}</code></td>
          <td><strong>${esc(b.title)}</strong><div class="text-muted" style="font-size:0.76rem;">${esc(b.author)}</div></td>
          <td>${esc(b.isbn || '—')}</td>
          <td>${esc(b.category)}</td>
          <td><strong class="${b.availableCopies > 0 ? 'text-success' : 'text-danger'}">${b.availableCopies}</strong> / ${b.totalCopies}</td>
          <td>${esc(b.shelfLocation || '—')}</td>
          <td><span class="badge badge-${ui.statusBadge(b.status)}">${esc(b.status)}</span></td>
          <td>${ui.isAdmin ? `<a href="book-issue.html?bookId=${id}" class="btn btn-primary btn-sm" ${b.availableCopies < 1 ? 'style="pointer-events:none;opacity:0.5;"' : ''}>Issue</a> <button type="button" class="btn btn-danger btn-sm" data-deact="${id}">Archive</button>` : '—'}</td>
        </tr>
      `;
    }).join('');

    body.querySelectorAll('[data-deact]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Deactivate this book? Borrowing history will be preserved.')) return;
        const r = await ui.apiRequest(`/library/books/${btn.dataset.deact}`, { method: 'DELETE' });
        if (!r.ok) return ui.showAlert('pageAlert', 'danger', r.data.message || 'Failed.');
        ui.showToast('Book deactivated.', 'success');
        await loadBooks();
      });
    });

    document.getElementById('booksPagination').innerHTML = `
      <span>Total: ${pg.total} • Page ${pg.page} of ${pg.totalPages}</span>
      <div>
        <button type="button" class="btn btn-secondary btn-sm" id="bpPrev" ${pg.page <= 1 ? 'disabled' : ''}>Prev</button>
        <button type="button" class="btn btn-secondary btn-sm" id="bpNext" ${pg.page >= pg.totalPages ? 'disabled' : ''}>Next</button>
      </div>
    `;
    const pr = document.getElementById('bpPrev');
    const nx = document.getElementById('bpNext');
    if (pr) pr.onclick = () => { if (page > 1) { page -= 1; loadBooks(); } };
    if (nx) nx.onclick = () => { if (page < pg.totalPages) { page += 1; loadBooks(); } };
  }

  document.getElementById('searchBooksBtn').addEventListener('click', () => { page = 1; loadBooks(); });
  ui.mountSuperAdminSchoolBar(ui.user, () => { page = 1; loadCategories(); loadBooks(); });
  await loadCategories();
  await loadBooks();
})();
