/**
 * Bulk Marks Entry Page (marks-entry.js)
 * Displays client-side preview totals ONLY; authoritative calculation happens on backend.
 */
(function () {
  'use strict';

  const { config, escapeHtml, openModal, closeModal } = window.SmartSchool;
  const { initExamsPage } = window.ExamsUI;

  document.addEventListener('DOMContentLoaded', async () => {
    const ctx = await initExamsPage('marks');
    if (!ctx) return;

    if (!ctx.canEnterMarks) {
      window.location.replace('results.html');
      return;
    }

    const { user, apiRequest, showAlert, showToast } = ctx;
    const examSel = document.getElementById('meExam');
    const schedSel = document.getElementById('meSchedule');
    let schedulesCache = [];
    let selectedSchedule = null;
    let rows = [];

    async function loadExams() {
      const r = await apiRequest(`${config.ENDPOINTS.EXAMINATIONS}?limit=50`);
      const exams = (r.ok && r.data.examinations) || [];
      examSel.innerHTML = `<option value="">Select examination</option>` +
        exams.filter((e) => e.status !== 'published').map((e) => `<option value="${escapeHtml(e.id || e._id)}">${escapeHtml(e.name)}</option>`).join('');
    }

    async function loadSchedulesForExam() {
      const eid = examSel.value;
      if (!eid) {
        schedSel.innerHTML = '<option value="">Select exam schedule</option>';
        return;
      }
      const r = await apiRequest(`${config.ENDPOINTS.EXAM_SCHEDULES}?examinationId=${encodeURIComponent(eid)}&limit=100`);
      schedulesCache = (r.ok && r.data.schedules) || [];
      schedSel.innerHTML = `<option value="">Select exam schedule</option>` +
        schedulesCache.map((s) => {
          const cls = (s.classId && s.classId.name) || '';
          const sec = s.sectionId ? `-${s.sectionId.name}` : '';
          const sub = (s.subjectId && s.subjectId.name) || '';
          return `<option value="${escapeHtml(s.id || s._id)}">${escapeHtml(cls + sec)} — ${escapeHtml(sub)} (Max: ${s.maximumMarks})</option>`;
        }).join('');
    }

    function updatePreviewRow(i) {
      const r = rows[i];
      const maxM = selectedSchedule.maximumMarks || 100;
      const totEl = document.getElementById(`prevTot_${i}`);
      const pctEl = document.getElementById(`prevPct_${i}`);
      if (r.isAbsent) {
        totEl.textContent = 'AB';
        pctEl.textContent = '0%';
        return;
      }
      const sum = (Number(r.theoryMarks) || 0) + (Number(r.practicalMarks) || 0) + (Number(r.internalMarks) || 0);
      totEl.textContent = `${sum} / ${maxM}`;
      totEl.classList.toggle('text-danger', sum > maxM);
      pctEl.textContent = `${((sum / maxM) * 100).toFixed(1)}%`;
    }

    function renderRows() {
      const tbody = document.getElementById('marksTableBody');
      tbody.innerHTML = rows
        .map(
          (r, i) => `
            <tr>
              <td><strong>${escapeHtml(r.student.fullName)}</strong></td>
              <td>${escapeHtml(r.student.admissionNumber)}</td>
              <td><input type="number" min="0" step="0.5" class="marks-input" data-idx="${i}" data-f="theoryMarks" value="${escapeHtml(r.theoryMarks)}" ${r.isAbsent ? 'disabled' : ''} /></td>
              <td><input type="number" min="0" step="0.5" class="marks-input" data-idx="${i}" data-f="practicalMarks" value="${escapeHtml(r.practicalMarks)}" ${r.isAbsent ? 'disabled' : ''} /></td>
              <td><input type="number" min="0" step="0.5" class="marks-input" data-idx="${i}" data-f="internalMarks" value="${escapeHtml(r.internalMarks)}" ${r.isAbsent ? 'disabled' : ''} /></td>
              <td><input type="checkbox" data-abs-idx="${i}" ${r.isAbsent ? 'checked' : ''} aria-label="Mark absent" /></td>
              <td id="prevTot_${i}">0 / ${selectedSchedule.maximumMarks}</td>
              <td id="prevPct_${i}">0%</td>
              <td><input type="text" class="remarks-input" data-rem-idx="${i}" value="${escapeHtml(r.remarks)}" placeholder="Optional" /></td>
            </tr>
          `
        )
        .join('');

      rows.forEach((_, i) => updatePreviewRow(i));

      tbody.querySelectorAll('.marks-input').forEach((inp) => {
        inp.addEventListener('input', () => {
          rows[Number(inp.dataset.idx)][inp.dataset.f] = inp.value;
          updatePreviewRow(Number(inp.dataset.idx));
        });
      });

      tbody.querySelectorAll('[data-abs-idx]').forEach((cb) => {
        cb.addEventListener('change', () => {
          rows[Number(cb.dataset.absIdx)].isAbsent = cb.checked;
          renderRows();
        });
      });

      tbody.querySelectorAll('[data-rem-idx]').forEach((inp) => {
        inp.addEventListener('input', () => { rows[Number(inp.dataset.remIdx)].remarks = inp.value; });
      });
    }

    async function loadRoster() {
      showAlert('pageAlert', '', '');
      const schedId = schedSel.value;
      selectedSchedule = schedulesCache.find((s) => (s.id || s._id) === schedId);
      if (!selectedSchedule) return showAlert('pageAlert', 'warning', 'Please select an examination and schedule.');

      const clsName = selectedSchedule.classId && selectedSchedule.classId.name;
      const secName = selectedSchedule.sectionId ? selectedSchedule.sectionId.name : '';
      const q = `classId=${encodeURIComponent(clsName)}${secName ? `&sectionId=${encodeURIComponent(secName)}` : ''}&status=Active&limit=100`;

      const statePanel = document.getElementById('marksStatePanel');
      const wrap = document.getElementById('marksTableWrap');
      const toolbar = document.getElementById('marksToolbar');
      statePanel.classList.remove('hidden');
      statePanel.innerHTML = '<div class="state-spinner"></div><p>Loading students...</p>';
      wrap.classList.add('hidden');
      toolbar.classList.add('hidden');

      const stRes = await apiRequest(`${config.ENDPOINTS.STUDENTS}?${q}`);
      if (!stRes.ok) {
        statePanel.innerHTML = `<h3>Unable to load students</h3><p>${escapeHtml(stRes.data.message || '')}</p>`;
        return;
      }

      const students = stRes.data.students || [];
      if (!students.length) {
        statePanel.innerHTML = '<h3>No enrolled students found</h3><p>Check class/section student records first.</p>';
        return;
      }

      rows = students.map((student) => ({
        student,
        theoryMarks: 0,
        practicalMarks: 0,
        internalMarks: 0,
        isAbsent: false,
        remarks: '',
      }));

      document.getElementById('marksMetaInfo').textContent =
        `${clsName}${secName ? `-${secName}` : ''} • ${selectedSchedule.subjectId ? selectedSchedule.subjectId.name : ''} • Max: ${selectedSchedule.maximumMarks} / Pass: ${selectedSchedule.passingMarks}`;

      statePanel.classList.add('hidden');
      wrap.classList.remove('hidden');
      toolbar.classList.remove('hidden');
      renderRows();
    }

    function submitBulkMarks() {
      openModal({
        title: 'Submit Bulk Marks?',
        bodyHtml: `<p>Submit marks for <strong>${rows.length}</strong> student(s)? Totals, percentages, grades, and pass/fail will be computed and validated on the server.</p>`,
        actions: [
          { label: 'Cancel', variant: 'secondary' },
          {
            label: 'Confirm Submit',
            variant: 'primary',
            onClick: async () => {
              const payload = {
                examScheduleId: selectedSchedule.id || selectedSchedule._id,
                records: rows.map((r) => ({
                  studentId: r.student.id,
                  theoryMarks: Number(r.theoryMarks) || 0,
                  practicalMarks: Number(r.practicalMarks) || 0,
                  internalMarks: Number(r.internalMarks) || 0,
                  isAbsent: r.isAbsent,
                  remarks: r.remarks,
                })),
              };
              if (user.role === 'SUPER_ADMIN' && selectedSchedule.schoolId) {
                payload.schoolId = selectedSchedule.schoolId;
              }
              const res = await apiRequest(config.ENDPOINTS.EXAM_RESULTS_BULK, {
                method: 'POST',
                body: JSON.stringify(payload),
              });
              closeModal();
              if (!res.ok) return showAlert('pageAlert', 'danger', res.data.message || 'Marks submission failed.');
              showToast('Marks Saved', res.data.message, 'success');
              showAlert('pageAlert', 'success', res.data.message);
            },
          },
        ],
      });
    }

    examSel.addEventListener('change', loadSchedulesForExam);
    document.getElementById('loadMarksRosterBtn').addEventListener('click', loadRoster);
    document.getElementById('submitMarksBtn').addEventListener('click', submitBulkMarks);
    await loadExams();
  });
})();
