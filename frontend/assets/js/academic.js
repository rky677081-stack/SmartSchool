/**
 * Academic Management Overview Dashboard (academic.js)
 */
(function () {
  'use strict';

  const { config, escapeHtml, openModal, closeModal } = window.SmartSchool;
  const { initAcademicPage } = window.AcademicUI;

  document.addEventListener('DOMContentLoaded', async () => {
    const ctx = await initAcademicPage('overview');
    if (!ctx) return;

    const { canManage, apiRequest, showPageAlert, showToast, renderSessionOptions } = ctx;
    const sessionSelector = document.getElementById('sessionSelector');
    let sessionsCache = [];

    if (canManage) {
      document.getElementById('enrollStudentBtn').classList.remove('hidden');
    }

    async function loadSessions() {
      const res = await apiRequest(`${config.ENDPOINTS.ACADEMIC_SESSIONS}?limit=50`);
      if (!res.ok) return;
      sessionsCache = res.data.sessions || [];
      sessionSelector.innerHTML = `<option value="">All Academic Sessions</option>${renderSessionOptions(sessionsCache)}`;
    }

    async function loadStats() {
      const sid = sessionSelector.value;
      const query = sid ? `?academicSessionId=${encodeURIComponent(sid)}` : '';
      const res = await apiRequest(`${config.ENDPOINTS.ACADEMIC_STATS}${query}`);
      if (!res.ok) {
        showPageAlert('pageAlert', 'danger', res.data.message || 'Unable to load academic statistics.');
        return;
      }

      const s = res.data.stats;
      document.getElementById('statSessions').textContent = s.totalSessions;
      document.getElementById('statCurrentSession').textContent = s.currentSession ? s.currentSession.name : 'None active';
      document.getElementById('statClasses').textContent = s.totalClasses;
      document.getElementById('statSections').textContent = s.totalSections;
      document.getElementById('statSubjects').textContent = s.totalSubjects;
      document.getElementById('statAssignments').textContent = s.totalAssignments;

      const barsEl = document.getElementById('enrollmentBars');
      if (!s.enrollmentByClass || !s.enrollmentByClass.length) {
        barsEl.innerHTML = `<p class="text-muted mb-0">No active student records yet. Enroll students to see live class distribution.</p>`;
        return;
      }

      const maxCount = Math.max(...s.enrollmentByClass.map((item) => item.count), 1);
      barsEl.innerHTML = s.enrollmentByClass
        .map(
          (item) => `
            <div>
              <div class="progress-meta"><strong>${escapeHtml(item.className)}</strong><span>${item.count} student${item.count === 1 ? '' : 's'}</span></div>
              <div class="progress-track"><div class="progress-fill is-info" style="width:${Math.max(4, Math.round((item.count / maxCount) * 100))}%;"></div></div>
            </div>
          `
        )
        .join('');
    }

    async function openEnrollModal() {
      const [studentsRes, classesRes, sectionsRes] = await Promise.all([
        apiRequest(`${config.ENDPOINTS.STUDENTS}?limit=100`),
        apiRequest(`${config.ENDPOINTS.CLASSES}?limit=100`),
        apiRequest(`${config.ENDPOINTS.SECTIONS}?limit=100`),
      ]);

      const students = (studentsRes.ok && studentsRes.data.students) || [];
      const classes = (classesRes.ok && classesRes.data.classes) || [];
      const sections = (sectionsRes.ok && sectionsRes.data.sections) || [];

      if (!students.length || !sessionsCache.length || !classes.length || !sections.length) {
        showToast('Setup Needed', 'Create at least one session, class, section, and student before enrolling.', 'warning');
        return;
      }

      openModal({
        title: 'Enroll Student in Class & Section',
        bodyHtml: `
          <div id="enrollFeedback"></div>
          <div class="field mb-2">
            <label for="enrollStudentId">Student</label>
            <select id="enrollStudentId" class="field-select">
              ${students.map((st) => `<option value="${escapeHtml(st.id)}">${escapeHtml(st.fullName)} (${escapeHtml(st.admissionNumber)})</option>`).join('')}
            </select>
          </div>
          <div class="field mb-2">
            <label for="enrollSessionId">Academic Session</label>
            <select id="enrollSessionId" class="field-select">${renderSessionOptions(sessionsCache)}</select>
          </div>
          <div class="form-grid-2">
            <div class="field">
              <label for="enrollClassId">Class</label>
              <select id="enrollClassId" class="field-select">
                ${classes.map((c) => `<option value="${escapeHtml(c.id || c._id)}">${escapeHtml(c.name)}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label for="enrollSectionId">Section</label>
              <select id="enrollSectionId" class="field-select">
                ${sections.map((sec) => `<option value="${escapeHtml(sec.id || sec._id)}">${escapeHtml(sec.name)} (${escapeHtml((sec.classId && sec.classId.name) || '')})</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="field mt-2">
            <label for="enrollRoll">Roll Number (optional)</label>
            <input type="text" id="enrollRoll" class="field-input" />
          </div>
        `,
        actions: [
          { label: 'Cancel', variant: 'secondary' },
          {
            label: 'Confirm Enrollment',
            variant: 'primary',
            onClick: async () => {
              const res = await apiRequest(config.ENDPOINTS.ENROLL_STUDENT, {
                method: 'POST',
                body: JSON.stringify({
                  studentId: document.getElementById('enrollStudentId').value,
                  academicSessionId: document.getElementById('enrollSessionId').value,
                  classId: document.getElementById('enrollClassId').value,
                  sectionId: document.getElementById('enrollSectionId').value,
                  rollNumber: document.getElementById('enrollRoll').value.trim(),
                }),
              });
              if (!res.ok) {
                document.getElementById('enrollFeedback').innerHTML = `<div class="alert alert-danger mb-2">${escapeHtml(res.data.message || 'Enrollment failed.')}</div>`;
                return;
              }
              closeModal();
              showToast('Enrolled', res.data.message, 'success');
              loadStats();
            },
          },
        ],
      });
    }

    sessionSelector.addEventListener('change', loadStats);
    document.getElementById('enrollStudentBtn').addEventListener('click', openEnrollModal);

    await loadSessions();
    await loadStats();
  });
})();
