/**
 * Teacher Assignments / Allocation Page (teacher-assignments.js)
 */
(function () {
  'use strict';

  const { config, escapeHtml, openModal, closeModal } = window.SmartSchool;
  const { initAcademicPage } = window.AcademicUI;

  document.addEventListener('DOMContentLoaded', async () => {
    const ctx = await initAcademicPage('assignments');
    if (!ctx) return;

    const { user, canManage, apiRequest, showPageAlert, buildSchoolIdFieldHtml, renderSessionOptions, showToast } = ctx;
    let sessionsCache = [];
    let classesCache = [];
    let sectionsCache = [];
    let subjectsCache = [];
    let teachersCache = [];

    if (canManage) document.getElementById('addAssignmentBtn').classList.remove('hidden');

    async function loadMeta() {
      const [sessR, clsR, secR, subR, tchR] = await Promise.all([
        apiRequest(`${config.ENDPOINTS.ACADEMIC_SESSIONS}?limit=50`),
        apiRequest(`${config.ENDPOINTS.CLASSES}?limit=100`),
        apiRequest(`${config.ENDPOINTS.SECTIONS}?limit=100`),
        apiRequest(`${config.ENDPOINTS.SUBJECTS}?limit=100`),
        apiRequest(`${config.ENDPOINTS.TEACHERS}?limit=100`),
      ]);
      sessionsCache = (sessR.ok && sessR.data.sessions) || [];
      classesCache = (clsR.ok && clsR.data.classes) || [];
      sectionsCache = (secR.ok && secR.data.sections) || [];
      subjectsCache = (subR.ok && subR.data.subjects) || [];
      teachersCache = (tchR.ok && tchR.data.teachers) || [];
      document.getElementById('filterSession').innerHTML = `<option value="">All Sessions</option>${renderSessionOptions(sessionsCache)}`;
    }

    async function loadAssignments() {
      const tbody = document.getElementById('assignmentsTableBody');
      const params = new URLSearchParams({ limit: '100' });
      const sid = document.getElementById('filterSession').value;
      if (sid) params.set('academicSessionId', sid);

      const res = await apiRequest(`${config.ENDPOINTS.TEACHER_ASSIGNMENTS}?${params.toString()}`);
      if (!res.ok) {
        showPageAlert('pageAlert', 'danger', res.data.message || 'Unable to load teacher assignments.');
        tbody.innerHTML = '<tr><td colspan="7" class="empty-state">Unable to load assignments.</td></tr>';
        return;
      }

      const items = res.data.assignments || [];
      if (!items.length) {
        tbody.innerHTML = '<tr><td colspan="7" class="empty-state">No teacher assignments yet.</td></tr>';
        return;
      }

      tbody.innerHTML = items
        .map((a) => {
          const id = a.id || a._id;
          const teacher = a.teacherId ? `${a.teacherId.firstName} ${a.teacherId.lastName} (${a.teacherId.employeeId})` : '—';
          const cls = `${(a.classId && a.classId.name) || '—'}${a.sectionId ? ` — Sec ${a.sectionId.name}` : ''}`;
          const subj = a.subjectId ? `${a.subjectId.name} (${a.subjectId.code})` : 'General / Homeroom';
          return `
            <tr>
              <td><strong>${escapeHtml(teacher)}</strong></td>
              <td>${escapeHtml(cls)}</td>
              <td>${escapeHtml(subj)}</td>
              <td>${escapeHtml((a.academicSessionId && a.academicSessionId.name) || '—')}</td>
              <td>${a.isClassTeacher ? '<span class="badge badge-primary">Class Teacher</span>' : '<span class="badge badge-neutral">Subject Teacher</span>'}</td>
              <td><span class="badge badge-${a.status === 'active' ? 'success' : 'neutral'}">${escapeHtml(a.status)}</span></td>
              <td>${canManage ? `<button type="button" class="btn btn-ghost btn-sm text-danger" data-del="${escapeHtml(id)}">Remove</button>` : '<span class="text-muted">View only</span>'}</td>
            </tr>
          `;
        })
        .join('');

      tbody.querySelectorAll('[data-del]').forEach((btn) => {
        btn.addEventListener('click', () => {
          openModal({
            title: 'Remove Assignment?',
            bodyHtml: '<p>Remove this teacher allocation? Teacher and User assigned classes will be re-synced automatically.</p>',
            actions: [
              { label: 'Cancel', variant: 'secondary' },
              {
                label: 'Remove',
                variant: 'danger',
                onClick: async () => {
                  const r = await apiRequest(`${config.ENDPOINTS.TEACHER_ASSIGNMENTS}/${encodeURIComponent(btn.dataset.del)}`, { method: 'DELETE' });
                  closeModal();
                  if (!r.ok) return showToast('Failed', r.data.message || 'Unable to remove.', 'danger');
                  showToast('Removed', r.data.message, 'success');
                  loadAssignments();
                },
              },
            ],
          });
        });
      });
    }

    document.getElementById('addAssignmentBtn').addEventListener('click', () => {
      if (!sessionsCache.length || !classesCache.length || !teachersCache.length) {
        return showToast('Setup Needed', 'Create at least one session, class, and teacher first.', 'warning');
      }
      openModal({
        title: 'Assign Teacher',
        bodyHtml: `
          <div id="taFeedback"></div>
          ${buildSchoolIdFieldHtml(user)}
          <div class="field mb-2"><label for="taSession">Academic Session <span class="req">*</span></label><select id="taSession" class="field-select">${renderSessionOptions(sessionsCache)}</select></div>
          <div class="field mb-2">
            <label for="taTeacher">Teacher / Staff <span class="req">*</span></label>
            <select id="taTeacher" class="field-select">${teachersCache.map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.fullName)} (${escapeHtml(t.employeeId)})</option>`).join('')}</select>
          </div>
          <div class="form-grid-2">
            <div class="field"><label for="taClass">Class <span class="req">*</span></label><select id="taClass" class="field-select">${classesCache.map((c) => `<option value="${escapeHtml(c.id || c._id)}">${escapeHtml(c.name)}</option>`).join('')}</select></div>
            <div class="field"><label for="taSection">Section (optional)</label><select id="taSection" class="field-select"><option value="">All / Class-level</option>${sectionsCache.map((s) => `<option value="${escapeHtml(s.id || s._id)}">${escapeHtml(s.name)} (${escapeHtml((s.classId && s.classId.name) || '')})</option>`).join('')}</select></div>
          </div>
          <div class="field mt-2"><label for="taSubject">Subject (optional)</label><select id="taSubject" class="field-select"><option value="">None (Homeroom / Class Teacher)</option>${subjectsCache.map((s) => `<option value="${escapeHtml(s.id || s._id)}">${escapeHtml(s.name)} (${escapeHtml(s.code)})</option>`).join('')}</select></div>
          <label class="checkbox-label mt-3" for="taIsClassTeacher"><input type="checkbox" id="taIsClassTeacher" /><span>Designate as Class Teacher (only one active per class/section)</span></label>
        `,
        actions: [
          { label: 'Cancel', variant: 'secondary' },
          {
            label: 'Assign Teacher',
            variant: 'primary',
            onClick: async () => {
              const payload = {
                academicSessionId: document.getElementById('taSession').value,
                teacherId: document.getElementById('taTeacher').value,
                classId: document.getElementById('taClass').value,
                sectionId: document.getElementById('taSection').value || null,
                subjectId: document.getElementById('taSubject').value || null,
                isClassTeacher: document.getElementById('taIsClassTeacher').checked,
              };
              const sidEl = document.getElementById('modalSchoolId');
              if (sidEl) payload.schoolId = sidEl.value.trim();

              const res = await apiRequest(config.ENDPOINTS.TEACHER_ASSIGNMENTS, { method: 'POST', body: JSON.stringify(payload) });
              if (!res.ok) {
                document.getElementById('taFeedback').innerHTML = `<div class="alert alert-danger mb-2">${escapeHtml(res.data.message || 'Assignment failed.')}</div>`;
                return;
              }
              closeModal();
              showToast('Assigned', res.data.message, 'success');
              loadAssignments();
            },
          },
        ],
      });
    });

    document.getElementById('filterSession').addEventListener('change', loadAssignments);

    await loadMeta();
    await loadAssignments();
  });
})();
