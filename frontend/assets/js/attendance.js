/**
 * Student Daily Attendance Marking Page (attendance.js)
 * Loads real enrolled students from MongoDB, supports bulk Present,
 * duplicate prevention, and audited corrections with mandatory reason.
 */
(function () {
  'use strict';

  const { config, escapeHtml, getInitials, openModal, closeModal } = window.SmartSchool;
  const { initAttendancePage, todayISO } = window.AttendanceUI;

  document.addEventListener('DOMContentLoaded', async () => {
    const ctx = await initAttendancePage('student-att');
    if (!ctx) return;

    if (!ctx.canMarkStudents) {
      window.location.replace('attendance-reports.html');
      return;
    }

    const { user, apiRequest, showAlert, showToast, statusBadgeClass } = ctx;
    const sessionSel = document.getElementById('attSession');
    const classSel = document.getElementById('attClass');
    const sectionSel = document.getElementById('attSection');
    const dateInput = document.getElementById('attDate');
    dateInput.value = todayISO();

    let classesCache = [];
    let sectionsCache = [];
    let rosterState = []; // [{ student, status, arrivalTime, remarks, existingRecord }]

    async function loadDropdowns() {
      const [sRes, cRes, secRes] = await Promise.all([
        apiRequest(`${config.ENDPOINTS.ACADEMIC_SESSIONS}?limit=50`),
        apiRequest(`${config.ENDPOINTS.CLASSES}?limit=100`),
        apiRequest(`${config.ENDPOINTS.SECTIONS}?limit=100`),
      ]);
      const sessions = (sRes.ok && sRes.data.sessions) || [];
      classesCache = (cRes.ok && cRes.data.classes) || [];
      sectionsCache = (secRes.ok && secRes.data.sections) || [];

      sessionSel.innerHTML = `<option value="">Select session</option>` +
        sessions.map((s) => `<option value="${escapeHtml(s.id || s._id)}" ${s.isCurrent ? 'selected' : ''}>${escapeHtml(s.name)}${s.isCurrent ? ' (Current)' : ''}</option>`).join('');
      populateClasses();
    }

    function populateClasses() {
      const sid = sessionSel.value;
      const filtered = sid ? classesCache.filter((c) => ((c.academicSessionId && (c.academicSessionId._id || c.academicSessionId.id)) || c.academicSessionId) === sid) : classesCache;
      classSel.innerHTML = `<option value="">Select class</option>` +
        filtered.map((c) => `<option value="${escapeHtml(c.id || c._id)}">${escapeHtml(c.name)}</option>`).join('');
      populateSections();
    }

    function populateSections() {
      const cid = classSel.value;
      const filtered = cid ? sectionsCache.filter((s) => ((s.classId && (s.classId._id || s.classId.id)) || s.classId) === cid) : sectionsCache;
      sectionSel.innerHTML = `<option value="">Select section</option>` +
        filtered.map((s) => `<option value="${escapeHtml(s.id || s._id)}">${escapeHtml(s.name)}</option>`).join('');
    }

    function updateSummaryChips() {
      const counts = { present: 0, absent: 0, late: 0, leave: 0 };
      rosterState.forEach((r) => {
        if (counts[r.status] !== undefined) counts[r.status] += 1;
      });
      document.getElementById('liveSummaryChips').innerHTML = `
        <span class="badge badge-success">Present: ${counts.present}</span>
        <span class="badge badge-danger">Absent: ${counts.absent}</span>
        <span class="badge badge-warning">Late: ${counts.late}</span>
        <span class="badge badge-info">Leave: ${counts.leave}</span>
      `;
    }

    function renderRoster() {
      const tbody = document.getElementById('rosterTableBody');
      tbody.innerHTML = rosterState
        .map((row, idx) => {
          const isSaved = Boolean(row.existingRecord);
          return `
            <tr>
              <td>
                <div class="student-cell">
                  <span class="student-avatar">${escapeHtml(getInitials(row.student.fullName))}</span>
                  <div><span class="student-name">${escapeHtml(row.student.fullName)}</span></div>
                </div>
              </td>
              <td><strong>${escapeHtml(row.student.admissionNumber)}</strong></td>
              <td>
                ${isSaved
                  ? `<span class="badge badge-${statusBadgeClass(row.existingRecord.status)}">${escapeHtml(row.existingRecord.status)}</span>`
                  : `<div class="status-pills">
                      ${['present', 'absent', 'late', 'leave']
                        .map((st) => `<button type="button" class="status-pill-btn ${row.status === st ? 'is-active' : ''}" data-idx="${idx}" data-status="${st}">${st[0].toUpperCase() + st.slice(1)}</button>`)
                        .join('')}
                    </div>`}
              </td>
              <td>${isSaved ? escapeHtml(row.existingRecord.arrivalTime || '—') : `<input type="time" class="time-input" data-time-idx="${idx}" value="${escapeHtml(row.arrivalTime)}" />`}</td>
              <td>${isSaved ? escapeHtml(row.existingRecord.remarks || '—') : `<input type="text" class="remarks-input" data-rem-idx="${idx}" value="${escapeHtml(row.remarks)}" placeholder="Optional remarks" />`}</td>
              <td>
                ${isSaved
                  ? `<button type="button" class="btn btn-secondary btn-sm" data-correct-idx="${idx}">Correct</button>`
                  : '<span class="badge badge-neutral">Unsaved</span>'}
              </td>
            </tr>
          `;
        })
        .join('');

      tbody.querySelectorAll('.status-pill-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const idx = Number(btn.dataset.idx);
          rosterState[idx].status = btn.dataset.status;
          renderRoster();
        });
      });
      tbody.querySelectorAll('[data-time-idx]').forEach((inp) => {
        inp.addEventListener('change', () => { rosterState[Number(inp.dataset.timeIdx)].arrivalTime = inp.value; });
      });
      tbody.querySelectorAll('[data-rem-idx]').forEach((inp) => {
        inp.addEventListener('input', () => { rosterState[Number(inp.dataset.remIdx)].remarks = inp.value; });
      });
      tbody.querySelectorAll('[data-correct-idx]').forEach((btn) => {
        btn.addEventListener('click', () => openCorrectionModal(rosterState[Number(btn.dataset.correctIdx)]));
      });

      const hasUnsaved = rosterState.some((r) => !r.existingRecord);
      document.getElementById('submitAttendanceBtn').disabled = !hasUnsaved;
      document.getElementById('markAllPresentBtn').disabled = !hasUnsaved;
      updateSummaryChips();
    }

    function openCorrectionModal(row) {
      const rec = row.existingRecord;
      const recId = rec.id || rec._id;
      openModal({
        title: `Correct Attendance — ${row.student.fullName}`,
        bodyHtml: `
          <div id="corrFeedback"></div>
          <p class="text-muted">Previous status: <strong>${escapeHtml(rec.status)}</strong>. Corrections are stored in the audit history.</p>
          <div class="field mb-2">
            <label for="corrStatus">New Status</label>
            <select id="corrStatus" class="field-select">
              ${['present', 'absent', 'late', 'leave'].map((s) => `<option value="${s}" ${s === rec.status ? 'selected' : ''}>${s[0].toUpperCase() + s.slice(1)}</option>`).join('')}
            </select>
          </div>
          <div class="field mb-2">
            <label for="corrReason">Correction Reason <span class="req">*</span></label>
            <input type="text" id="corrReason" class="field-input" placeholder="e.g., Approved medical note received" />
          </div>
          <div class="field"><label for="corrRemarks">Remarks</label><input type="text" id="corrRemarks" class="field-input" value="${escapeHtml(rec.remarks || '')}" /></div>
        `,
        actions: [
          { label: 'Cancel', variant: 'secondary' },
          {
            label: 'Save Correction',
            variant: 'primary',
            onClick: async () => {
              const res = await apiRequest(`${config.ENDPOINTS.STUDENT_ATTENDANCE}/${encodeURIComponent(recId)}`, {
                method: 'PUT',
                body: JSON.stringify({
                  status: document.getElementById('corrStatus').value,
                  correctionReason: document.getElementById('corrReason').value.trim(),
                  remarks: document.getElementById('corrRemarks').value.trim(),
                }),
              });
              if (!res.ok) {
                document.getElementById('corrFeedback').innerHTML = `<div class="alert alert-danger mb-2">${escapeHtml(res.data.message || 'Correction failed.')}</div>`;
                return;
              }
              closeModal();
              showToast('Updated', res.data.message, 'success');
              loadRoster();
            },
          },
        ],
      });
    }

    async function loadRoster() {
      showAlert('pageAlert', '', '');
      const academicSessionId = sessionSel.value;
      const classId = classSel.value;
      const sectionId = sectionSel.value;
      const date = dateInput.value;

      if (!academicSessionId || !classId || !sectionId || !date) {
        return showAlert('pageAlert', 'warning', 'Please select session, class, section, and date.');
      }

      const clsObj = classesCache.find((c) => (c.id || c._id) === classId);
      const secObj = sectionsCache.find((s) => (s.id || s._id) === sectionId);
      if (!clsObj || !secObj) return;

      const statePanel = document.getElementById('attendanceStatePanel');
      const wrap = document.getElementById('rosterTableWrap');
      const toolbar = document.getElementById('markingToolbar');
      statePanel.classList.remove('hidden');
      statePanel.innerHTML = '<div class="state-spinner"></div><p>Loading students...</p>';
      wrap.classList.add('hidden');
      toolbar.classList.add('hidden');

      const [studentsRes, existingRes] = await Promise.all([
        apiRequest(`${config.ENDPOINTS.STUDENTS}?classId=${encodeURIComponent(clsObj.name)}&sectionId=${encodeURIComponent(secObj.name)}&status=Active&limit=100`),
        apiRequest(`${config.ENDPOINTS.STUDENT_ATTENDANCE}?academicSessionId=${encodeURIComponent(academicSessionId)}&classId=${encodeURIComponent(classId)}&sectionId=${encodeURIComponent(sectionId)}&date=${encodeURIComponent(date)}&limit=100`),
      ]);

      if (!studentsRes.ok) {
        statePanel.innerHTML = `<h3>Unable to load students</h3><p>${escapeHtml(studentsRes.data.message || '')}</p>`;
        return;
      }

      const students = studentsRes.data.students || [];
      if (!students.length) {
        statePanel.innerHTML = '<h3>No enrolled active students found</h3><p>Admit or enroll students in this class &amp; section first.</p>';
        return;
      }

      const existingMap = new Map();
      ((existingRes.ok && existingRes.data.records) || []).forEach((rec) => {
        const sid = (rec.studentId && (rec.studentId._id || rec.studentId.id)) || rec.studentId;
        existingMap.set(String(sid), rec);
      });

      rosterState = students.map((student) => {
        const ex = existingMap.get(student.id) || null;
        return {
          student,
          status: ex ? ex.status : 'present',
          arrivalTime: ex ? ex.arrivalTime : '',
          remarks: ex ? ex.remarks : '',
          existingRecord: ex,
        };
      });

      statePanel.classList.add('hidden');
      wrap.classList.remove('hidden');
      toolbar.classList.remove('hidden');
      renderRoster();
    }

    function submitBulkAttendance() {
      const unsaved = rosterState.filter((r) => !r.existingRecord);
      if (!unsaved.length) return;

      openModal({
        title: 'Submit Daily Attendance?',
        bodyHtml: `<p>Submit attendance for <strong>${unsaved.length}</strong> student(s) on <strong>${escapeHtml(dateInput.value)}</strong>?</p>`,
        actions: [
          { label: 'Cancel', variant: 'secondary' },
          {
            label: 'Confirm Submit',
            variant: 'primary',
            onClick: async () => {
              const payload = {
                academicSessionId: sessionSel.value,
                classId: classSel.value,
                sectionId: sectionSel.value,
                date: dateInput.value,
                records: unsaved.map((r) => ({
                  studentId: r.student.id,
                  status: r.status,
                  arrivalTime: r.arrivalTime,
                  remarks: r.remarks,
                })),
              };
              if (user.role === 'SUPER_ADMIN') {
                const clsObj = classesCache.find((c) => (c.id || c._id) === classSel.value);
                if (clsObj && clsObj.schoolId) payload.schoolId = clsObj.schoolId;
              }

              const res = await apiRequest(config.ENDPOINTS.STUDENT_ATTENDANCE_BULK, {
                method: 'POST',
                body: JSON.stringify(payload),
              });
              closeModal();
              if (!res.ok) return showAlert('pageAlert', 'danger', res.data.message || 'Submission failed.');
              showToast('Attendance Saved', res.data.message, 'success');
              loadRoster();
            },
          },
        ],
      });
    }

    sessionSel.addEventListener('change', populateClasses);
    classSel.addEventListener('change', populateSections);
    document.getElementById('loadRosterBtn').addEventListener('click', loadRoster);
    document.getElementById('markAllPresentBtn').addEventListener('click', () => {
      rosterState.forEach((r) => { if (!r.existingRecord) r.status = 'present'; });
      renderRoster();
    });
    document.getElementById('submitAttendanceBtn').addEventListener('click', submitBulkAttendance);

    await loadDropdowns();
  });
})();
