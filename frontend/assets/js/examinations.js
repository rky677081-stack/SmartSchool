/**
 * Examinations & Grade Scales Management (examinations.js)
 */
(function () {
  'use strict';

  const { config, escapeHtml, formatShortDate, openModal, closeModal } = window.SmartSchool;
  const { initExamsPage } = window.ExamsUI;

  document.addEventListener('DOMContentLoaded', async () => {
    const ctx = await initExamsPage('exams');
    if (!ctx) return;

    if (!ctx.canEnterMarks) {
      window.location.replace('results.html');
      return;
    }

    const { user, isAdmin, apiRequest, examStatusBadge, showAlert, showToast } = ctx;
    let sessionsCache = [];

    if (isAdmin) {
      document.getElementById('addExamBtn').classList.remove('hidden');
      document.getElementById('manageGradesBtn').classList.remove('hidden');
    }

    async function loadSessions() {
      const r = await apiRequest(`${config.ENDPOINTS.ACADEMIC_SESSIONS}?limit=50`);
      sessionsCache = (r.ok && r.data.sessions) || [];
    }

    async function loadExams() {
      const tbody = document.getElementById('examsTableBody');
      const res = await apiRequest(`${config.ENDPOINTS.EXAMINATIONS}?limit=50`);
      if (!res.ok) {
        showAlert('pageAlert', 'danger', res.data.message || 'Unable to load examinations.');
        tbody.innerHTML = '<tr><td colspan="7" class="empty-state">Unable to load examinations.</td></tr>';
        return;
      }

      const items = res.data.examinations || [];
      if (!items.length) {
        tbody.innerHTML = '<tr><td colspan="7" class="empty-state">No examinations created yet.</td></tr>';
        return;
      }

      tbody.innerHTML = items
        .map((e) => {
          const id = e.id || e._id;
          const actions = isAdmin && e.status !== 'published'
            ? `<button type="button" class="btn btn-secondary btn-sm" data-status-id="${escapeHtml(id)}" data-cur="${escapeHtml(e.status)}">Status</button>
               <button type="button" class="btn btn-primary btn-sm" data-publish-id="${escapeHtml(id)}" data-name="${escapeHtml(e.name)}">Publish</button>`
            : `<a href="results.html?examinationId=${encodeURIComponent(id)}" class="btn btn-ghost btn-sm">Results</a>`;
          return `
            <tr>
              <td><strong>${escapeHtml(e.name)}</strong></td>
              <td>${escapeHtml(e.examType)}</td>
              <td>${escapeHtml((e.academicSessionId && e.academicSessionId.name) || '—')}</td>
              <td>${escapeHtml(formatShortDate(e.startDate))} – ${escapeHtml(formatShortDate(e.endDate))}</td>
              <td><span class="badge badge-${examStatusBadge(e.status)}">${escapeHtml(e.status)}</span></td>
              <td>${e.publishedAt ? escapeHtml(formatShortDate(e.publishedAt)) : '—'}</td>
              <td><div class="table-actions">${actions}</div></td>
            </tr>
          `;
        })
        .join('');

      tbody.querySelectorAll('[data-publish-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          openModal({
            title: 'Publish Examination Results?',
            bodyHtml: `<p>Publish <strong>${escapeHtml(btn.dataset.name)}</strong>? Once published, students and parents can view results and download PDF report cards. Published marks require audited admin corrections.</p>`,
            actions: [
              { label: 'Cancel', variant: 'secondary' },
              {
                label: 'Confirm Publish',
                variant: 'primary',
                onClick: async () => {
                  const r = await apiRequest(`${config.ENDPOINTS.EXAMINATIONS}/${encodeURIComponent(btn.dataset.publishId)}/publish`, { method: 'PATCH' });
                  closeModal();
                  if (!r.ok) return showToast('Publish Failed', r.data.message || 'Unable to publish.', 'danger');
                  showToast('Published', r.data.message, 'success');
                  loadExams();
                },
              },
            ],
          });
        });
      });

      tbody.querySelectorAll('[data-status-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          openModal({
            title: 'Update Examination Status',
            bodyHtml: `<div class="field"><label for="exStatusSel">Status</label><select id="exStatusSel" class="field-select">${['draft', 'scheduled', 'ongoing', 'completed'].map((s) => `<option value="${s}" ${s === btn.dataset.cur ? 'selected' : ''}>${s}</option>`).join('')}</select></div>`,
            actions: [
              { label: 'Cancel', variant: 'secondary' },
              {
                label: 'Update',
                variant: 'primary',
                onClick: async () => {
                  const r = await apiRequest(`${config.ENDPOINTS.EXAMINATIONS}/${encodeURIComponent(btn.dataset.statusId)}/status`, {
                    method: 'PATCH',
                    body: JSON.stringify({ status: document.getElementById('exStatusSel').value }),
                  });
                  closeModal();
                  if (!r.ok) return showToast('Failed', r.data.message || 'Unable to update.', 'danger');
                  showToast('Updated', r.data.message, 'success');
                  loadExams();
                },
              },
            ],
          });
        });
      });
    }

    function openAddExamModal() {
      if (!sessionsCache.length) return showToast('Session Required', 'Create an academic session first.', 'warning');
      openModal({
        title: 'Create Examination',
        bodyHtml: `
          <div id="exFeedback"></div>
          ${user.role === 'SUPER_ADMIN' ? '<div class="field mb-2"><label for="exSchoolId">School ID (7-character code)</label><input type="text" id="exSchoolId" class="field-input" maxlength="7" placeholder="e.g. A7K2M9Q" style="text-transform:uppercase;" /></div>' : ''}
          <div class="field mb-2"><label for="exSession">Academic Session <span class="req">*</span></label><select id="exSession" class="field-select">${sessionsCache.map((s) => `<option value="${escapeHtml(s.id || s._id)}" ${s.isCurrent ? 'selected' : ''}>${escapeHtml(s.name)}</option>`).join('')}</select></div>
          <div class="form-grid-2 mb-2">
            <div class="field"><label for="exName">Exam Name <span class="req">*</span></label><input type="text" id="exName" class="field-input" placeholder="Midterm Examination" /></div>
            <div class="field"><label for="exType">Type</label><select id="exType" class="field-select"><option value="unit test">Unit Test</option><option value="midterm" selected>Midterm</option><option value="final">Final</option><option value="practical">Practical</option><option value="annual">Annual</option></select></div>
          </div>
          <div class="form-grid-2 mb-2">
            <div class="field"><label for="exStart">Start Date <span class="req">*</span></label><input type="date" id="exStart" class="field-input" /></div>
            <div class="field"><label for="exEnd">End Date <span class="req">*</span></label><input type="date" id="exEnd" class="field-input" /></div>
          </div>
          <div class="field"><label for="exDesc">Description</label><input type="text" id="exDesc" class="field-input" /></div>
        `,
        actions: [
          { label: 'Cancel', variant: 'secondary' },
          {
            label: 'Create Exam',
            variant: 'primary',
            onClick: async () => {
              const payload = {
                academicSessionId: document.getElementById('exSession').value,
                name: document.getElementById('exName').value.trim(),
                examType: document.getElementById('exType').value,
                startDate: document.getElementById('exStart').value,
                endDate: document.getElementById('exEnd').value,
                description: document.getElementById('exDesc').value.trim(),
              };
              const sidEl = document.getElementById('exSchoolId');
              if (sidEl) payload.schoolId = sidEl.value.trim();

              const res = await apiRequest(config.ENDPOINTS.EXAMINATIONS, { method: 'POST', body: JSON.stringify(payload) });
              if (!res.ok) {
                document.getElementById('exFeedback').innerHTML = `<div class="alert alert-danger mb-2">${escapeHtml(res.data.message || 'Create failed.')}</div>`;
                return;
              }
              closeModal();
              showToast('Created', res.data.message, 'success');
              loadExams();
            },
          },
        ],
      });
    }

    async function openGradeScalesModal() {
      const r = await apiRequest(config.ENDPOINTS.GRADE_SCALES);
      const list = (r.ok && r.data.gradeScales) || [];
      const defaults = (r.ok && r.data.defaultScale) || [];

      openModal({
        title: 'Grading Scales',
        bodyHtml: `
          <div id="gsFeedback"></div>
          <p class="text-muted">${list.length ? 'Configured school grade scales:' : 'No custom scales yet—showing built-in default scale:'}</p>
          <div class="mb-3" style="max-height:180px;overflow-y:auto;">
            ${(list.length ? list : defaults)
              .map((g) => `<div class="assignment-item" style="margin-bottom:0.35rem;"><strong>${escapeHtml(g.gradeName)}</strong><span>${g.minimumPercentage}% – ${g.maximumPercentage}%</span><span>${escapeHtml(g.remarks || '')}</span></div>`)
              .join('')}
          </div>
          ${user.role === 'SUPER_ADMIN' ? '<div class="field mb-2"><label for="gsSchoolId">School ID (7-character code)</label><input type="text" id="gsSchoolId" class="field-input" maxlength="7" placeholder="e.g. A7K2M9Q" style="text-transform:uppercase;" /></div>' : ''}
          <div class="form-grid-3">
            <div class="field"><label for="gsName">Grade</label><input type="text" id="gsName" class="field-input" placeholder="A+" /></div>
            <div class="field"><label for="gsMin">Min %</label><input type="number" id="gsMin" class="field-input" min="0" max="100" /></div>
            <div class="field"><label for="gsMax">Max %</label><input type="number" id="gsMax" class="field-input" min="0" max="100" /></div>
          </div>
          <div class="field mt-2"><label for="gsRemarks">Remarks</label><input type="text" id="gsRemarks" class="field-input" placeholder="Outstanding" /></div>
        `,
        actions: [
          { label: 'Close', variant: 'secondary' },
          {
            label: 'Add Grade Rule',
            variant: 'primary',
            onClick: async () => {
              const payload = {
                gradeName: document.getElementById('gsName').value.trim(),
                minimumPercentage: Number(document.getElementById('gsMin').value),
                maximumPercentage: Number(document.getElementById('gsMax').value),
                remarks: document.getElementById('gsRemarks').value.trim(),
              };
              const sidEl = document.getElementById('gsSchoolId');
              if (sidEl && sidEl.value.trim()) payload.schoolId = sidEl.value.trim();
              const res = await apiRequest(config.ENDPOINTS.GRADE_SCALES, { method: 'POST', body: JSON.stringify(payload) });
              if (!res.ok) {
                document.getElementById('gsFeedback').innerHTML = `<div class="alert alert-danger mb-2">${escapeHtml(res.data.message || 'Failed')}</div>`;
                return;
              }
              closeModal();
              showToast('Added', res.data.message, 'success');
            },
          },
        ],
      });
    }

    document.getElementById('addExamBtn').addEventListener('click', openAddExamModal);
    document.getElementById('manageGradesBtn').addEventListener('click', openGradeScalesModal);

    await loadSessions();
    await loadExams();
  });
})();
