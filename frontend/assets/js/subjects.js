/**
 * Subjects Management (subjects.js)
 */
(function () {
  'use strict';

  const { config, escapeHtml, openModal, closeModal } = window.SmartSchool;
  const { initAcademicPage } = window.AcademicUI;

  document.addEventListener('DOMContentLoaded', async () => {
    const ctx = await initAcademicPage('subjects');
    if (!ctx) return;

    const { user, canManage, apiRequest, showPageAlert, buildSchoolIdFieldHtml, renderSessionOptions, showToast } = ctx;
    let sessionsCache = [];
    let classesCache = [];
    if (canManage) document.getElementById('addSubjectBtn').classList.remove('hidden');

    async function loadMeta() {
      const [sRes, cRes] = await Promise.all([
        apiRequest(`${config.ENDPOINTS.ACADEMIC_SESSIONS}?limit=50`),
        apiRequest(`${config.ENDPOINTS.CLASSES}?limit=100`),
      ]);
      sessionsCache = (sRes.ok && sRes.data.sessions) || [];
      classesCache = (cRes.ok && cRes.data.classes) || [];
    }

    async function loadSubjects() {
      const tbody = document.getElementById('subjectsTableBody');
      const params = new URLSearchParams({ limit: '100' });
      const type = document.getElementById('filterType').value;
      const q = document.getElementById('searchSubject').value.trim();
      if (type) params.set('subjectType', type);
      if (q) params.set('q', q);

      const res = await apiRequest(`${config.ENDPOINTS.SUBJECTS}?${params.toString()}`);
      if (!res.ok) {
        showPageAlert('pageAlert', 'danger', res.data.message || 'Unable to load subjects.');
        tbody.innerHTML = '<tr><td colspan="7" class="empty-state">Unable to load subjects.</td></tr>';
        return;
      }

      const items = res.data.subjects || [];
      if (!items.length) {
        tbody.innerHTML = '<tr><td colspan="7" class="empty-state">No subjects created yet.</td></tr>';
        return;
      }

      tbody.innerHTML = items
        .map((sub) => {
          const id = sub.id || sub._id;
          const classesText = Array.isArray(sub.classIds) && sub.classIds.length
            ? sub.classIds.map((c) => escapeHtml(c.name || '')).filter(Boolean).join(', ')
            : 'All / Unassigned';
          const badge = sub.subjectType === 'compulsory' ? 'primary' : sub.subjectType === 'elective' ? 'info' : 'neutral';
          return `
            <tr>
              <td><strong>${escapeHtml(sub.name)}</strong></td>
              <td>${escapeHtml(sub.code)}</td>
              <td><span class="badge badge-${badge}">${escapeHtml(sub.subjectType)}</span></td>
              <td>${escapeHtml(sub.passingMarks)} / ${escapeHtml(sub.maximumMarks)}</td>
              <td>${classesText}</td>
              <td><span class="badge badge-${sub.status === 'active' ? 'success' : 'neutral'}">${escapeHtml(sub.status)}</span></td>
              <td>
                ${canManage ? `<button type="button" class="btn btn-ghost btn-sm text-danger" data-del="${escapeHtml(id)}" data-name="${escapeHtml(sub.name)}">Delete</button>` : '<span class="text-muted">View only</span>'}
              </td>
            </tr>
          `;
        })
        .join('');

      tbody.querySelectorAll('[data-del]').forEach((btn) => {
        btn.addEventListener('click', () => {
          openModal({
            title: 'Delete Subject?',
            bodyHtml: `<p>Delete subject <strong>${escapeHtml(btn.dataset.name)}</strong>?</p>`,
            actions: [
              { label: 'Cancel', variant: 'secondary' },
              {
                label: 'Delete',
                variant: 'danger',
                onClick: async () => {
                  const r = await apiRequest(`${config.ENDPOINTS.SUBJECTS}/${encodeURIComponent(btn.dataset.del)}`, { method: 'DELETE' });
                  closeModal();
                  if (!r.ok) return showToast('Failed', r.data.message || 'Delete failed.', 'danger');
                  showToast('Deleted', r.data.message, 'success');
                  loadSubjects();
                },
              },
            ],
          });
        });
      });
    }

    document.getElementById('addSubjectBtn').addEventListener('click', () => {
      if (!sessionsCache.length) {
        return showToast('Session Required', 'Create an academic session first.', 'warning');
      }
      openModal({
        title: 'Add Subject',
        bodyHtml: `
          <div id="subFeedback"></div>
          ${buildSchoolIdFieldHtml(user)}
          <div class="field mb-2"><label for="subSession">Academic Session <span class="req">*</span></label><select id="subSession" class="field-select">${renderSessionOptions(sessionsCache)}</select></div>
          <div class="form-grid-2">
            <div class="field"><label for="subName">Subject Name <span class="req">*</span></label><input type="text" id="subName" class="field-input" placeholder="Mathematics" /></div>
            <div class="field"><label for="subCode">Subject Code <span class="req">*</span></label><input type="text" id="subCode" class="field-input" placeholder="MATH101" /></div>
          </div>
          <div class="form-grid-3 mt-2">
            <div class="field"><label for="subType">Type</label><select id="subType" class="field-select"><option value="compulsory">Compulsory</option><option value="optional">Optional</option><option value="elective">Elective</option></select></div>
            <div class="field"><label for="subMax">Max Marks</label><input type="number" id="subMax" class="field-input" value="100" min="1" max="1000" /></div>
            <div class="field"><label for="subPass">Pass Marks</label><input type="number" id="subPass" class="field-input" value="33" min="0" max="1000" /></div>
          </div>
          <div class="field mt-2">
            <label>Assign to Classes (optional)</label>
            <div class="multi-select-box">
              ${classesCache.length ? classesCache.map((c) => `<label class="multi-check-chip"><input type="checkbox" name="subClassIds" value="${escapeHtml(c.id || c._id)}" />${escapeHtml(c.name)}</label>`).join('') : '<span class="text-muted">No classes yet.</span>'}
            </div>
          </div>
        `,
        actions: [
          { label: 'Cancel', variant: 'secondary' },
          {
            label: 'Create Subject',
            variant: 'primary',
            onClick: async () => {
              const classIds = [...document.querySelectorAll('input[name="subClassIds"]:checked')].map((el) => el.value);
              const payload = {
                academicSessionId: document.getElementById('subSession').value,
                name: document.getElementById('subName').value.trim(),
                code: document.getElementById('subCode').value.trim(),
                subjectType: document.getElementById('subType').value,
                maximumMarks: Number(document.getElementById('subMax').value),
                passingMarks: Number(document.getElementById('subPass').value),
                classIds,
              };
              const sidEl = document.getElementById('modalSchoolId');
              if (sidEl) payload.schoolId = sidEl.value.trim();

              const res = await apiRequest(config.ENDPOINTS.SUBJECTS, { method: 'POST', body: JSON.stringify(payload) });
              if (!res.ok) {
                document.getElementById('subFeedback').innerHTML = `<div class="alert alert-danger mb-2">${escapeHtml(res.data.message || 'Create failed.')}</div>`;
                return;
              }
              closeModal();
              showToast('Subject Created', res.data.message, 'success');
              loadSubjects();
            },
          },
        ],
      });
    });

    document.getElementById('filterType').addEventListener('change', loadSubjects);
    document.getElementById('searchSubject').addEventListener('input', loadSubjects);

    await loadMeta();
    await loadSubjects();
  });
})();
