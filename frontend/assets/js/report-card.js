/**
 * Official Student Report Card & PDF Download Page (report-card.js)
 */
(function () {
  'use strict';

  const { config, escapeHtml, formatShortDate } = window.SmartSchool;
  const { initExamsPage } = window.ExamsUI;

  document.addEventListener('DOMContentLoaded', async () => {
    const ctx = await initExamsPage('report');
    if (!ctx) return;

    const { apiRequest, examStatusBadge, showAlert } = ctx;
    const stuSel = document.getElementById('rcStudent');
    const examSel = document.getElementById('rcExam');
    const pdfBtn = document.getElementById('downloadPdfBtn');
    const mount = document.getElementById('reportCardMount');

    const params = new URLSearchParams(window.location.search);
    const initialStudent = params.get('studentId') || '';
    const initialExam = params.get('examinationId') || '';

    async function loadDropdowns() {
      const [sR, eR] = await Promise.all([
        apiRequest(`${config.ENDPOINTS.STUDENTS}?limit=100`),
        apiRequest(`${config.ENDPOINTS.EXAMINATIONS}?limit=50`),
      ]);
      const students = (sR.ok && sR.data.students) || [];
      const exams = (eR.ok && eR.data.examinations) || [];

      stuSel.innerHTML = `<option value="">Select student</option>` +
        students.map((s) => `<option value="${escapeHtml(s.id)}" ${s.id === initialStudent ? 'selected' : ''}>${escapeHtml(s.fullName)} (${escapeHtml(s.admissionNumber)})</option>`).join('');
      examSel.innerHTML = `<option value="">Select examination</option>` +
        exams.map((e) => `<option value="${escapeHtml(e.id || e._id)}" ${(e.id || e._id) === initialExam ? 'selected' : ''}>${escapeHtml(e.name)} (${escapeHtml(e.status)})</option>`).join('');
    }

    async function loadReportCard() {
      showAlert('pageAlert', '', '');
      pdfBtn.classList.add('hidden');
      const sid = stuSel.value;
      const eid = examSel.value;
      if (!sid || !eid) {
        return showAlert('pageAlert', 'warning', 'Please select both a student and an examination.');
      }

      mount.innerHTML = '<div class="card state-panel"><div class="state-spinner"></div><p>Loading report card...</p></div>';
      const res = await apiRequest(`${config.ENDPOINTS.EXAM_RESULTS}/report-card/${encodeURIComponent(sid)}/${encodeURIComponent(eid)}`);
      if (!res.ok) {
        mount.innerHTML = `<div class="card state-panel"><h3>Report card unavailable</h3><p>${escapeHtml(res.data.message || 'No published results found.')}</p></div>`;
        return;
      }

      const rc = res.data.reportCard;
      pdfBtn.href = `${config.API_BASE_URL}${config.ENDPOINTS.EXAM_RESULTS}/report-card/${encodeURIComponent(sid)}/${encodeURIComponent(eid)}/pdf`;
      pdfBtn.classList.remove('hidden');

      mount.innerHTML = `
        <article class="report-card-sheet">
          <div class="rc-header">
            <div class="rc-brand">
              <img src="assets/images/logo.svg" alt="SmartSchool Logo" />
              <div>
                <h1>SmartSchool Management System</h1>
                <p>Official Student Report Card • ${escapeHtml(rc.examination.name)}</p>
              </div>
            </div>
            <span class="badge badge-${rc.summary.overallStatus === 'PASS' ? 'success' : 'danger'}" style="font-size:0.85rem;padding:0.4rem 0.9rem;">
              ${escapeHtml(rc.summary.overallStatus)}
            </span>
          </div>

          <div class="rc-body">
            <dl class="rc-meta-grid">
              <div class="rc-meta-item"><dt>Student Name</dt><dd>${escapeHtml(rc.student.fullName)}</dd></div>
              <div class="rc-meta-item"><dt>Admission Number</dt><dd>${escapeHtml(rc.student.admissionNumber)}</dd></div>
              <div class="rc-meta-item"><dt>Class &amp; Section</dt><dd>${escapeHtml(rc.student.className)} — ${escapeHtml(rc.student.sectionName)}</dd></div>
              <div class="rc-meta-item"><dt>Academic Session</dt><dd>${escapeHtml(rc.examination.sessionName)}</dd></div>
              <div class="rc-meta-item"><dt>Examination Type</dt><dd>${escapeHtml(rc.examination.examType)}</dd></div>
              <div class="rc-meta-item"><dt>Published Date</dt><dd>${rc.examination.publishedAt ? escapeHtml(formatShortDate(rc.examination.publishedAt)) : 'Draft Preview'}</dd></div>
            </dl>

            <div class="table-scroll">
              <table class="data-table">
                <thead>
                  <tr><th>Subject</th><th>Theory</th><th>Practical</th><th>Internal</th><th>Obtained / Max</th><th>Grade</th><th>Status</th></tr>
                </thead>
                <tbody>
                  ${rc.subjects
                    .map(
                      (s) => `
                        <tr>
                          <td><strong>${escapeHtml(s.subjectName)}</strong> <span class="text-muted">(${escapeHtml(s.subjectCode)})</span></td>
                          <td>${s.resultStatus === 'absent' ? 'AB' : s.theoryMarks}</td>
                          <td>${s.resultStatus === 'absent' ? '—' : s.practicalMarks}</td>
                          <td>${s.resultStatus === 'absent' ? '—' : s.internalMarks}</td>
                          <td><strong>${s.totalMarks} / ${s.maximumMarks}</strong></td>
                          <td><strong>${escapeHtml(s.grade)}</strong></td>
                          <td><span class="badge badge-${examStatusBadge(s.resultStatus)}">${escapeHtml(s.resultStatus)}</span></td>
                        </tr>
                      `
                    )
                    .join('')}
                </tbody>
              </table>
            </div>

            <div class="rc-summary-box">
              <div class="rc-summary-item"><span>Total Marks</span><strong>${rc.summary.totalObtained} / ${rc.summary.totalMaximum}</strong></div>
              <div class="rc-summary-item"><span>Overall Percentage</span><strong>${rc.summary.overallPercentage}%</strong></div>
              <div class="rc-summary-item"><span>Overall Grade</span><strong>${escapeHtml(rc.summary.overallGrade)}</strong></div>
              <div class="rc-summary-item"><span>Final Result</span><strong class="${rc.summary.overallStatus === 'PASS' ? 'text-success' : 'text-danger'}">${escapeHtml(rc.summary.overallStatus)}</strong></div>
            </div>

            <div class="rc-remarks-row">
              <div class="rc-remark-box"><strong>Teacher Remarks:</strong> ${escapeHtml(rc.summary.teacherRemarks || 'Good effort.')}</div>
              <div class="rc-remark-box"><strong>Principal Remarks:</strong> Keep striving for academic excellence.</div>
            </div>

            <div class="rc-signatures">
              <div class="rc-sig-line">Class Teacher Signature</div>
              <div class="rc-sig-line">Principal Signature</div>
              <div class="rc-sig-line">Parent / Guardian Signature</div>
            </div>
          </div>
        </article>
      `;
    }

    document.getElementById('loadRcBtn').addEventListener('click', loadReportCard);
    await loadDropdowns();
    if (initialStudent && initialExam) {
      await loadReportCard();
    }
  });
})();
