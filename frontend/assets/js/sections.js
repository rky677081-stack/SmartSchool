/**
 * Sections Management (sections.js)
 */
(function () {
  'use strict';

  const { config, escapeHtml, openModal, closeModal } = window.SmartSchool;
  const { initAcademicPage } = window.AcademicUI;

  document.addEventListener('DOMContentLoaded', async () => {
    const ctx = await initAcademicPage('sections');
    if (!ctx) return;

    const { user, canManage, apiRequest, showPageAlert, buildSchoolIdFieldHtml, showToast } = ctx;
    let classesCache = [];
    if (canManage) document.getElementById('addSectionBtn').classList.remove('hidden');

    async function loadClasses() {
      const res = await apiRequest(`${config.ENDPOINTS.CLASSES}?limit=100`);
      if (!res.ok) return;
      classesCache = res.data.classes || [];
      document.getElementById('filterClass').innerHTML =
        `<option value="">All Classes</option>` +
        classesCache.map((c) => `<option value="${escapeHtml(c.id || c._id)}">${escapeHtml(c.name)}</option>`).join('');
    }

    async function loadSections() {
      const tbody = document.getElementById('sectionsTableBody');
      const params = new URLSearchParams({ limit: '100' });
      const cid = document.getElementById('filterClass').value;
      if (cid) params.set('classId', cid);

      const res = await apiRequest(`${config.ENDPOINTS.SECTIONS}?${params.toString()}`);
      if (!res.ok) {
        showPageAlert('pageAlert', 'danger', res.data.message || 'Unable to load sections.');
        tbody.innerHTML = '<tr><td colspan="6" class="empty-state">Unable to load sections.</td></tr>';
        return;
      }

      const items = res.data.sections || [];
      if (!items.length) {
        tbody.innerHTML = '<tr><td colspan="6" class="empty-state">No sections created yet.</td></tr>';
        return;
      }

      tbody.innerHTML = items
        .map((s) => {
          const id = s.id || s._id;
          return `
            <tr>
              <td><strong>Section ${escapeHtml(s.name)}</strong></td>
              <td>${escapeHtml((s.classId && s.classId.name) || '—')}</td>
              <td>${escapeHtml((s.academicSessionId && s.academicSessionId.name) || '—')}</td>
              <td>${escapeHtml(s.capacity)}</td>
              <td><span class="badge badge-${s.status === 'active' ? 'success' : 'neutral'}">${escapeHtml(s.status)}</span></td>
              <td>
                ${canManage ? `<button type="button" class="btn btn-ghost btn-sm text-danger" data-del="${escapeHtml(id)}" data-name="${escapeHtml(s.name)}">Delete</button>` : '<span class="text-muted">View only</span>'}
              </td>
            </tr>
          `;
        })
        .join('');

      tbody.querySelectorAll('[data-del]').forEach((btn) => {
        btn.addEventListener('click', () => {
          openModal({
            title: 'Delete Section?',
            bodyHtml: `<p>Delete Section <strong>${escapeHtml(btn.dataset.name)}</strong>?</p>`,
            actions: [
              { label: 'Cancel', variant: 'secondary' },
              {
                label: 'Delete',
                variant: 'danger',
                onClick: async () => {
                  const r = await apiRequest(`${config.ENDPOINTS.SECTIONS}/${encodeURIComponent(btn.dataset.del)}`, { method: 'DELETE' });
                  closeModal();
                  if (!r.ok) return showToast('Failed', r.data.message || 'Delete failed.', 'danger');
                  showToast('Deleted', r.data.message, 'success');
                  loadSections();
                },
              },
            ],
          });
        });
      });
    }

    document.getElementById('addSectionBtn').addEventListener('click', () => {
      if (!classesCache.length) {
        return showToast('Class Required', 'Create a class first.', 'warning');
      }
      openModal({
        title: 'Add Section',
        bodyHtml: `
          <div id="secFeedback"></div>
          ${buildSchoolIdFieldHtml(user)}
          <div class="field mb-2">
            <label for="secClass">Class <span class="req">*</span></label>
            <select id="secClass" class="field-select">
              ${classesCache.map((c) => `<option value="${escapeHtml(c.id || c._id)}">${escapeHtml(c.name)} (${escapeHtml((c.academicSessionId && c.academicSessionId.name) || '')})</option>`).join('')}
            </select>
          </div>
          <div class="form-grid-2">
            <div class="field"><label for="secName">Section Name <span class="req">*</span></label><input type="text" id="secName" class="field-input" placeholder="A" maxlength="20" /></div>
            <div class="field"><label for="secCap">Capacity</label><input type="number" id="secCap" class="field-input" value="40" min="1" max="300" /></div>
          </div>
        `,
        actions: [
          { label: 'Cancel', variant: 'secondary' },
          {
            label: 'Create Section',
            variant: 'primary',
            onClick: async () => {
              const payload = {
                classId: document.getElementById('secClass').value,
                name: document.getElementById('secName').value.trim(),
                capacity: Number(document.getElementById('secCap').value),
              };
              const sidEl = document.getElementById('modalSchoolId');
              if (sidEl) payload.schoolId = sidEl.value.trim();

              const res = await apiRequest(config.ENDPOINTS.SECTIONS, { method: 'POST', body: JSON.stringify(payload) });
              if (!res.ok) {
                document.getElementById('secFeedback').innerHTML = `<div class="alert alert-danger mb-2">${escapeHtml(res.data.message || 'Create failed.')}</div>`;
                return;
              }
              closeModal();
              showToast('Section Created', res.data.message, 'success');
              loadSections();
            },
          },
        ],
      });
    });

    document.getElementById('filterClass').addEventListener('change', loadSections);

    await loadClasses();
    await loadSections();
  });
})();
