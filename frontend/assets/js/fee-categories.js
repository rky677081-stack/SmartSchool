(function () {
  'use strict';
  const { config, escapeHtml, openModal, closeModal } = window.SmartSchool;
  const { initFeesPage } = window.FeesUI;

  document.addEventListener('DOMContentLoaded', async () => {
    const ctx = await initFeesPage('categories', { adminOnly: true });
    if (!ctx) return;
    const { user, apiRequest, withSchoolBody, mountSuperAdminSchoolBar, showAlert, showToast } = ctx;

    async function loadCategories() {
      showAlert('pageAlert', '', '');
      const res = await apiRequest(`${config.ENDPOINTS.FEE_CATEGORIES}?limit=100`);
      const tbody = document.getElementById('categoriesTableBody');
      if (!res.ok) {
        showAlert('pageAlert', 'warning', res.data.message || 'Unable to load categories.');
        tbody.innerHTML = '<tr><td colspan="4" class="empty-state">Enter a School ID above (for Super Admin) or retry.</td></tr>';
        return;
      }
      const items = res.data.categories || [];
      if (!items.length) {
        tbody.innerHTML = '<tr><td colspan="4" class="empty-state">No fee categories created yet.</td></tr>';
        return;
      }
      tbody.innerHTML = items.map((c) => `
        <tr>
          <td><strong>${escapeHtml(c.name)}</strong></td>
          <td>${escapeHtml(c.description || '—')}</td>
          <td><span class="badge badge-${c.isActive ? 'success' : 'neutral'}">${c.isActive ? 'Active' : 'Inactive'}</span></td>
          <td><div class="table-actions">
            <button type="button" class="btn btn-secondary btn-sm" data-edit="${escapeHtml(c.id)}" data-name="${escapeHtml(c.name)}" data-desc="${escapeHtml(c.description || '')}">Edit</button>
            <button type="button" class="btn btn-ghost btn-sm" data-toggle="${escapeHtml(c.id)}" data-active="${c.isActive}">${c.isActive ? 'Deactivate' : 'Activate'}</button>
          </div></td>
        </tr>
      `).join('');

      tbody.querySelectorAll('[data-edit]').forEach((btn) => btn.addEventListener('click', () => openCategoryModal({ id: btn.dataset.edit, name: btn.dataset.name, description: btn.dataset.desc })));
      tbody.querySelectorAll('[data-toggle]').forEach((btn) => btn.addEventListener('click', async () => {
        const r = await apiRequest(`${config.ENDPOINTS.FEE_CATEGORIES}/${encodeURIComponent(btn.dataset.toggle)}/status`, {
          method: 'PATCH',
          body: JSON.stringify(withSchoolBody({ isActive: btn.dataset.active !== 'true' })),
        });
        if (!r.ok) return showToast('Failed', r.data.message || 'Update failed.', 'danger');
        showToast('Updated', r.data.message, 'success');
        loadCategories();
      }));
    }

    function openCategoryModal(existing = null) {
      openModal({
        title: existing ? 'Edit Fee Category' : 'Add Fee Category',
        bodyHtml: `
          <div id="catFb"></div>
          <div class="field mb-2"><label for="catName">Category Name <span class="req">*</span></label><input type="text" id="catName" class="field-input" value="${escapeHtml(existing ? existing.name : '')}" placeholder="Tuition Fee" /></div>
          <div class="field"><label for="catDesc">Description</label><input type="text" id="catDesc" class="field-input" value="${escapeHtml(existing ? existing.description : '')}" /></div>
        `,
        actions: [
          { label: 'Cancel', variant: 'secondary' },
          {
            label: existing ? 'Save' : 'Create',
            variant: 'primary',
            onClick: async () => {
              const payload = withSchoolBody({ name: document.getElementById('catName').value.trim(), description: document.getElementById('catDesc').value.trim() });
              const url = existing ? `${config.ENDPOINTS.FEE_CATEGORIES}/${encodeURIComponent(existing.id)}` : config.ENDPOINTS.FEE_CATEGORIES;
              const r = await apiRequest(url, { method: existing ? 'PUT' : 'POST', body: JSON.stringify(payload) });
              if (!r.ok) {
                document.getElementById('catFb').innerHTML = `<div class="alert alert-danger mb-2">${escapeHtml(r.data.message || 'Failed')}</div>`;
                return;
              }
              closeModal();
              showToast('Saved', r.data.message, 'success');
              loadCategories();
            },
          },
        ],
      });
    }

    mountSuperAdminSchoolBar(user, loadCategories);
    document.getElementById('addCategoryBtn').addEventListener('click', () => openCategoryModal(null));
    loadCategories();
  });
})();
