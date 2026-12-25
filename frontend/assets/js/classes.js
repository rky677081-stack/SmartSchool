/**
 * Classes Management (classes.js)
 */
(function () {
  'use strict';

  const { config, escapeHtml, openModal, closeModal } = window.SmartSchool;
  const { initAcademicPage } = window.AcademicUI;

  document.addEventListener('DOMContentLoaded', async () => {
    const ctx = await initAcademicPage('classes');
    if (!ctx) return;

    const { user, canManage, apiRequest, showPageAlert, buildSchoolIdFieldHtml, renderSessionOptions, showToast } = ctx;
    let sessionsCache = [];
    if (canManage) document.getElementById('addClassBtn').classList.remove('hidden');

    async function loadSessions() {
      const res = await apiRequest(`${config.ENDPOINTS.ACADEMIC_SESSIONS}?limit=50`);
      if (!res.ok) return;
      sessionsCache = res.data.sessions || [];
      document.getElementById('filterSession').innerHTML = `<option value="">All Sessions</option>${renderSessionOptions(sessionsCache)}`;
    }

    async function loadClasses() {
      const tbody = document.getElementById('classesTableBody');
      const params = new URLSearchParams({ limit: '50' });
      const sid = document.getElementById('filterSession').value;
      const q = document.getElementById('searchClass').value.trim();
      if (sid) params.set('academicSessionId', sid);
      if (q) params.set('q', q);

      const res = await apiRequest(`${config.ENDPOINTS.CLASSES}?${params.toString()}`);
      if (!res.ok) {
        showPageAlert('pageAlert', 'danger', res.data.message || 'Unable to load classes.');
        tbody.innerHTML = '<tr><td colspan="7" class="empty-state">Unable to load classes.</td></tr>';
        return;
      }

      const items = res.data.classes || [];
      if (!items.length) {
        tbody.innerHTML = '<tr><td colspan="7" class="empty-state">No classes created yet.</td></tr>';
        return;
      }

      tbody.innerHTML = items
        .map((c) => {
          const id = c.id || c._id;
          const teacherName = c.classTeacherId
            ? `${c.classTeacherId.firstName} ${c.classTeacherId.lastName}`
            : 'Unassigned';
          return `
            <tr>
              <td><strong>${escapeHtml(c.name)}</strong></td>
              <td>${escapeHtml(c.numericLevel)}</td>
              <td>${escapeHtml((c.academicSessionId && c.academicSessionId.name) || '—')}</td>
              <td>${escapeHtml(teacherName)}</td>
              <td>${escapeHtml(c.capacity)}</td>
              <td><span class="badge badge-${c.status === 'active' ? 'success' : 'neutral'}">${escapeHtml(c.status)}</span></td>
              <td>
                ${canManage ? `<button type="button" class="btn btn-ghost btn-sm text-danger" data-del="${escapeHtml(id)}" data-name="${escapeHtml(c.name)}">Delete</button>` : '<span class="text-muted">View only</span>'}
              </td>
            </tr>
          `;
        })
        .join('');

      tbody.querySelectorAll('[data-del]').forEach((btn) => {
        btn.addEventListener('click', () => {
          openModal({
            title: 'Delete Class?',
            bodyHtml: `<p>Delete <strong>${escapeHtml(btn.dataset.name)}</strong>? (Classes with existing sections cannot be deleted.)</p>`,
            actions: [
              { label: 'Cancel', variant: 'secondary' },
              {
                label: 'Delete',
                variant: 'danger',
                onClick: async () => {
                  const r = await apiRequest(`${config.ENDPOINTS.CLASSES}/${encodeURIComponent(btn.dataset.del)}`, { method: 'DELETE' });
                  closeModal();
                  if (!r.ok) return showToast('Delete Failed', r.data.message || 'Could not delete class.', 'danger');
                  showToast('Deleted', r.data.message, 'success');
                  loadClasses();
                },
              },
            ],
          });
        });
      });
    }

    document.getElementById('addClassBtn').addEventListener('click', () => {
      if (!sessionsCache.length) {
        return showToast('Session Required', 'Create an academic session first.', 'warning');
      }
      openModal({
        title: 'Add Class',
        bodyHtml: `
          <div id="classFeedback"></div>
          ${buildSchoolIdFieldHtml(user)}
          <div class="field mb-2"><label for="clsSession">Academic Session <span class="req">*</span></label><select id="clsSession" class="field-select">${renderSessionOptions(sessionsCache)}</select></div>
          <div class="form-grid-2">
            <div class="field"><label for="clsName">Class Name <span class="req">*</span></label><input type="text" id="clsName" class="field-input" placeholder="Grade 1" /></div>
            <div class="field"><label for="clsLevel">Numeric Level <span class="req">*</span></label><input type="number" id="clsLevel" class="field-input" value="1" min="-5" max="20" /></div>
          </div>
          <div class="field mt-2"><label for="clsCap">Capacity</label><input type="number" id="clsCap" class="field-input" value="40" min="1" max="1000" /></div>
          <div class="field mt-2"><label for="clsDesc">Description</label><input type="text" id="clsDesc" class="field-input" /></div>
        `,
        actions: [
          { label: 'Cancel', variant: 'secondary' },
          {
            label: 'Create Class',
            variant: 'primary',
            onClick: async () => {
              const payload = {
                academicSessionId: document.getElementById('clsSession').value,
                name: document.getElementById('clsName').value.trim(),
                numericLevel: Number(document.getElementById('clsLevel').value),
                capacity: Number(document.getElementById('clsCap').value),
                description: document.getElementById('clsDesc').value.trim(),
              };
              const sidEl = document.getElementById('modalSchoolId');
              if (sidEl) payload.schoolId = sidEl.value.trim();

              const res = await apiRequest(config.ENDPOINTS.CLASSES, { method: 'POST', body: JSON.stringify(payload) });
              if (!res.ok) {
                document.getElementById('classFeedback').innerHTML = `<div class="alert alert-danger mb-2">${escapeHtml(res.data.message || 'Create failed.')}</div>`;
                return;
              }
              closeModal();
              showToast('Class Created', res.data.message, 'success');
              loadClasses();
            },
          },
        ],
      });
    });

    document.getElementById('filterSession').addEventListener('change', loadClasses);
    document.getElementById('searchClass').addEventListener('input', loadClasses);

    await loadSessions();
    await loadClasses();
  });
})();
