/**
 * Examination Schedule Page (exam-schedule.js)
 */
(function () {
  'use strict';

  const { config, escapeHtml, formatShortDate, openModal, closeModal } = window.SmartSchool;
  const { initExamsPage } = window.ExamsUI;

  document.addEventListener('DOMContentLoaded', async () => {
    const ctx = await initExamsPage('schedule');
    if (!ctx) return;

    const { user, isAdmin, apiRequest, showAlert, showToast } = ctx;
    let examsCache = [];
    let classesCache = [];
    let sectionsCache = [];
    let subjectsCache = [];

    if (isAdmin) document.getElementById('addScheduleBtn').classList.remove('hidden');

    async function loadMeta() {
      const [eR, cR, secR, subR] = await Promise.all([
        apiRequest(`${config.ENDPOINTS.EXAMINATIONS}?limit=50`),
        apiRequest(`${config.ENDPOINTS.CLASSES}?limit=100`),
        apiRequest(`${config.ENDPOINTS.SECTIONS}?limit=100`),
        apiRequest(`${config.ENDPOINTS.SUBJECTS}?limit=100`),
      ]);
      examsCache = (eR.ok && eR.data.examinations) || [];
      classesCache = (cR.ok && cR.data.classes) || [];
      sectionsCache = (secR.ok && secR.data.sections) || [];
      subjectsCache = (subR.ok && subR.data.subjects) || [];

      document.getElementById('filterExam').innerHTML =
        `<option value="">All Examinations</option>` +
        examsCache.map((e) => `<option value="${escapeHtml(e.id || e._id)}">${escapeHtml(e.name)}</option>`).join('');
    }

    async function loadSchedules() {
      const tbody = document.getElementById('schedulesTableBody');
      const eid = document.getElementById('filterExam').value;
      const qs = eid ? `?examinationId=${encodeURIComponent(eid)}&limit=100` : '?limit=100';
      const res = await apiRequest(`${config.ENDPOINTS.EXAM_SCHEDULES}${qs}`);
      if (!res.ok) {
        showAlert('pageAlert', 'danger', res.data.message || 'Unable to load schedules.');
        return;
      }

      const items = res.data.schedules || [];
      if (!items.length) {
        tbody.innerHTML = '<tr><td colspan="7" class="empty-state">No exam schedules found.</td></tr>';
        return;
      }

      tbody.innerHTML = items
        .map((s) => {
          const id = s.id || s._id;
          return `
            <tr>
              <td><strong>${escapeHtml(formatShortDate(s.examDate))}</strong><span class="student-id">${escapeHtml(s.startTime)} – ${escapeHtml(s.endTime)}</span></td>
              <td>${escapeHtml((s.examinationId && s.examinationId.name) || '—')}</td>
              <td>${escapeHtml((s.classId && s.classId.name) || '—')}${s.sectionId ? ` - Sec ${escapeHtml(s.sectionId.name)}` : ''}</td>
              <td>${escapeHtml((s.subjectId && s.subjectId.name) || '—')} (${escapeHtml((s.subjectId && s.subjectId.code) || '')})</td>
              <td>${escapeHtml(s.passingMarks)} / ${escapeHtml(s.maximumMarks)}</td>
              <td>${escapeHtml(s.roomNumber || '—')}</td>
              <td>${isAdmin ? `<button type="button" class="btn btn-ghost btn-sm text-danger" data-del="${escapeHtml(id)}">Delete</button>` : '—'}</td>
            </tr>
          `;
        })
        .join('');

      tbody.querySelectorAll('[data-del]').forEach((btn) => {
        btn.addEventListener('click', () => {
          openModal({
            title: 'Delete Schedule?',
            bodyHtml: '<p>Remove this scheduled paper?</p>',
            actions: [
              { label: 'Cancel', variant: 'secondary' },
              {
                label: 'Delete',
                variant: 'danger',
                onClick: async () => {
                  const r = await apiRequest(`${config.ENDPOINTS.EXAM_SCHEDULES}/${encodeURIComponent(btn.dataset.del)}`, { method: 'DELETE' });
                  closeModal();
                  if (!r.ok) return showToast('Failed', r.data.message || 'Delete failed.', 'danger');
                  showToast('Deleted', r.data.message, 'success');
                  loadSchedules();
                },
              },
            ],
          });
        });
      });
    }

    document.getElementById('addScheduleBtn').addEventListener('click', () => {
      if (!examsCache.length || !classesCache.length || !subjectsCache.length) {
        return showToast('Setup Needed', 'Create at least one examination, class, and subject first.', 'warning');
      }
      openModal({
        title: 'Create Exam Schedule',
        bodyHtml: `
          <div id="scFeedback"></div>
          ${user.role === 'SUPER_ADMIN' ? '<div class="field mb-2"><label for="scSchoolId">School ID (7-character code)</label><input type="text" id="scSchoolId" class="field-input" maxlength="7" placeholder="e.g. A7K2M9Q" style="text-transform:uppercase;" /></div>' : ''}
          <div class="field mb-2"><label for="scExam">Examination</label><select id="scExam" class="field-select">${examsCache.filter((e) => e.status !== 'published').map((e) => `<option value="${escapeHtml(e.id || e._id)}">${escapeHtml(e.name)}</option>`).join('')}</select></div>
          <div class="form-grid-2 mb-2">
            <div class="field"><label for="scClass">Class</label><select id="scClass" class="field-select">${classesCache.map((c) => `<option value="${escapeHtml(c.id || c._id)}">${escapeHtml(c.name)}</option>`).join('')}</select></div>
            <div class="field"><label for="scSection">Section (optional)</label><select id="scSection" class="field-select"><option value="">All Sections</option>${sectionsCache.map((s) => `<option value="${escapeHtml(s.id || s._id)}">${escapeHtml(s.name)} (${escapeHtml((s.classId && s.classId.name) || '')})</option>`).join('')}</select></div>
          </div>
          <div class="field mb-2"><label for="scSubject">Subject</label><select id="scSubject" class="field-select">${subjectsCache.map((s) => `<option value="${escapeHtml(s.id || s._id)}">${escapeHtml(s.name)} (${escapeHtml(s.code)})</option>`).join('')}</select></div>
          <div class="form-grid-3 mb-2">
            <div class="field"><label for="scDate">Date</label><input type="date" id="scDate" class="field-input" /></div>
            <div class="field"><label for="scStart">Start</label><input type="time" id="scStart" class="field-input" value="09:00" /></div>
            <div class="field"><label for="scEnd">End</label><input type="time" id="scEnd" class="field-input" value="12:00" /></div>
          </div>
          <div class="form-grid-3">
            <div class="field"><label for="scMax">Max Marks</label><input type="number" id="scMax" class="field-input" value="100" /></div>
            <div class="field"><label for="scPass">Pass Marks</label><input type="number" id="scPass" class="field-input" value="33" /></div>
            <div class="field"><label for="scRoom">Room</label><input type="text" id="scRoom" class="field-input" placeholder="Hall A" /></div>
          </div>
        `,
        actions: [
          { label: 'Cancel', variant: 'secondary' },
          {
            label: 'Save Schedule',
            variant: 'primary',
            onClick: async () => {
              const payload = {
                examinationId: document.getElementById('scExam').value,
                classId: document.getElementById('scClass').value,
                sectionId: document.getElementById('scSection').value || null,
                subjectId: document.getElementById('scSubject').value,
                examDate: document.getElementById('scDate').value,
                startTime: document.getElementById('scStart').value,
                endTime: document.getElementById('scEnd').value,
                maximumMarks: Number(document.getElementById('scMax').value),
                passingMarks: Number(document.getElementById('scPass').value),
                roomNumber: document.getElementById('scRoom').value.trim(),
              };
              const sidEl = document.getElementById('scSchoolId');
              if (sidEl) payload.schoolId = sidEl.value.trim();
              const res = await apiRequest(config.ENDPOINTS.EXAM_SCHEDULES, { method: 'POST', body: JSON.stringify(payload) });
              if (!res.ok) {
                document.getElementById('scFeedback').innerHTML = `<div class="alert alert-danger mb-2">${escapeHtml(res.data.message || 'Failed')}</div>`;
                return;
              }
              closeModal();
              showToast('Scheduled', res.data.message, 'success');
              loadSchedules();
            },
          },
        ],
      });
    });

    document.getElementById('filterExam').addEventListener('change', loadSchedules);
    await loadMeta();
    await loadSchedules();
  });
})();
