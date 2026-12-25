/**
 * Results & Performance Analytics Page (results.js)
 */
(function () {
  'use strict';

  const { config, escapeHtml, openModal, closeModal } = window.SmartSchool;
  const { initExamsPage } = window.ExamsUI;

  let subjectChart = null;
  let classChart = null;

  document.addEventListener('DOMContentLoaded', async () => {
    const ctx = await initExamsPage('results');
    if (!ctx) return;

    const { isAdmin, canEnterMarks, apiRequest, examStatusBadge, showAlert, showToast } = ctx;
    const examFilter = document.getElementById('filterExam');

    async function loadExamsDropdown() {
      const r = await apiRequest(`${config.ENDPOINTS.EXAMINATIONS}?limit=50`);
      const exams = (r.ok && r.data.examinations) || [];
      const initial = new URLSearchParams(window.location.search).get('examinationId') || '';
      examFilter.innerHTML = `<option value="">All Examinations</option>` +
        exams.map((e) => `<option value="${escapeHtml(e.id || e._id)}" ${(e.id || e._id) === initial ? 'selected' : ''}>${escapeHtml(e.name)} (${escapeHtml(e.status)})</option>`).join('');
    }

    function renderCharts(an) {
      if (typeof window.Chart === 'undefined') return;
      if (subjectChart) subjectChart.destroy();
      if (classChart) classChart.destroy();

      const subs = an.subjectWisePerformance || [];
      subjectChart = new Chart(document.getElementById('subjectPerfChart').getContext('2d'), {
        type: 'bar',
        data: {
          labels: subs.length ? subs.map((s) => s.subjectName) : ['No Data'],
          datasets: [{ label: 'Avg %', data: subs.length ? subs.map((s) => s.avgPercentage) : [0], backgroundColor: '#2563eb', borderRadius: 6 }],
        },
        options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, max: 100 } } },
      });

      const clss = an.classWisePerformance || [];
      classChart = new Chart(document.getElementById('classPerfChart').getContext('2d'), {
        type: 'bar',
        data: {
          labels: clss.length ? clss.map((c) => c.className) : ['No Data'],
          datasets: [{ label: 'Avg %', data: clss.length ? clss.map((c) => c.avgPercentage) : [0], backgroundColor: '#10b981', borderRadius: 6 }],
        },
        options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, max: 100 } } },
      });
    }

    async function loadAll() {
      showAlert('pageAlert', '', '');
      const eid = examFilter.value;
      const qs = eid ? `?examinationId=${encodeURIComponent(eid)}` : '';

      const [anR, resR] = await Promise.all([
        apiRequest(`${config.ENDPOINTS.EXAM_ANALYTICS}${qs}`),
        apiRequest(`${config.ENDPOINTS.EXAM_RESULTS}${qs ? `${qs}&limit=50` : '?limit=50'}`),
      ]);

      if (anR.ok) {
        const an = anR.data.analytics;
        document.getElementById('anTotalExams').textContent = an.totalExaminations;
        document.getElementById('anPublished').textContent = an.publishedExaminations;
        document.getElementById('anAppeared').textContent = an.studentsAppeared;
        document.getElementById('anPassPct').textContent = `${an.passPercentage}%`;
        document.getElementById('anFailPct').textContent = `${an.failPercentage}%`;
        renderCharts(an);

        const topCard = document.getElementById('topPerformersCard');
        if (canEnterMarks && an.topPerformers && an.topPerformers.length) {
          topCard.classList.remove('hidden');
          document.getElementById('topPerformersBody').innerHTML = an.topPerformers
            .map((p, i) => `<tr><td><strong>#${i + 1}</strong></td><td>${escapeHtml(p.studentName)}</td><td>${escapeHtml(p.admissionNumber)}</td><td>${p.subjects}</td><td><strong>${p.avgPercentage}%</strong></td></tr>`)
            .join('');
        } else {
          topCard.classList.add('hidden');
        }
      }

      const tbody = document.getElementById('resultsTableBody');
      if (!resR.ok) {
        showAlert('pageAlert', 'danger', resR.data.message || 'Unable to load results.');
        tbody.innerHTML = '<tr><td colspan="9" class="empty-state">Unable to load results.</td></tr>';
        return;
      }

      const rows = resR.data.results || [];
      if (!rows.length) {
        tbody.innerHTML = '<tr><td colspan="9" class="empty-state">No results available yet.</td></tr>';
        return;
      }

      tbody.innerHTML = rows
        .map((r) => {
          const rid = r.id || r._id;
          const sid = (r.studentId && (r.studentId._id || r.studentId.id)) || '';
          const exId = (r.examinationId && (r.examinationId._id || r.examinationId.id)) || '';
          const studentName = r.studentId ? `${r.studentId.firstName} ${r.studentId.lastName}` : '—';
          const examName = (r.examinationId && r.examinationId.name) || '—';
          const subjectName = (r.examScheduleId && r.examScheduleId.subjectId && r.examScheduleId.subjectId.name) || '—';
          const maxM = (r.examScheduleId && r.examScheduleId.maximumMarks) || 100;

          return `
            <tr>
              <td><strong>${escapeHtml(studentName)}</strong></td>
              <td>${escapeHtml(examName)}</td>
              <td>${escapeHtml(subjectName)}</td>
              <td>${escapeHtml(r.totalMarks)} / ${escapeHtml(maxM)}</td>
              <td>${escapeHtml(r.percentage)}%</td>
              <td><strong>${escapeHtml(r.grade)}</strong></td>
              <td><span class="badge badge-${examStatusBadge(r.resultStatus)}">${escapeHtml(r.resultStatus)}</span></td>
              <td>${r.verifiedAt ? '<span class="badge badge-success">Verified</span>' : '<span class="badge badge-neutral">Pending</span>'}</td>
              <td>
                <div class="table-actions">
                  <a href="report-card.html?studentId=${encodeURIComponent(sid)}&examinationId=${encodeURIComponent(exId)}" class="btn btn-secondary btn-sm">Report Card</a>
                  ${isAdmin && !r.verifiedAt ? `<button type="button" class="btn btn-ghost btn-sm" data-verify="${escapeHtml(rid)}">Verify</button>` : ''}
                  ${isAdmin ? `<button type="button" class="btn btn-ghost btn-sm" data-correct="${escapeHtml(rid)}" data-t="${r.theoryMarks}" data-p="${r.practicalMarks}" data-i="${r.internalMarks}">Correct</button>` : ''}
                </div>
              </td>
            </tr>
          `;
        })
        .join('');

      tbody.querySelectorAll('[data-verify]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const r = await apiRequest(`${config.ENDPOINTS.EXAM_RESULTS}/${encodeURIComponent(btn.dataset.verify)}/verify`, { method: 'PATCH' });
          if (!r.ok) return showToast('Failed', r.data.message || 'Verify failed.', 'danger');
          showToast('Verified', r.data.message, 'success');
          loadAll();
        });
      });

      tbody.querySelectorAll('[data-correct]').forEach((btn) => {
        btn.addEventListener('click', () => {
          openModal({
            title: 'Correct Result (Audited)',
            bodyHtml: `
              <div id="rcCorrFeedback"></div>
              <div class="form-grid-3 mb-2">
                <div class="field"><label for="crTheory">Theory</label><input type="number" id="crTheory" class="field-input" value="${btn.dataset.t}" /></div>
                <div class="field"><label for="crPract">Practical</label><input type="number" id="crPract" class="field-input" value="${btn.dataset.p}" /></div>
                <div class="field"><label for="crInt">Internal</label><input type="number" id="crInt" class="field-input" value="${btn.dataset.i}" /></div>
              </div>
              <div class="field"><label for="crReason">Correction Reason <span class="req">*</span></label><input type="text" id="crReason" class="field-input" placeholder="e.g., Rechecking approved" /></div>
            `,
            actions: [
              { label: 'Cancel', variant: 'secondary' },
              {
                label: 'Save Correction',
                variant: 'primary',
                onClick: async () => {
                  const r = await apiRequest(`${config.ENDPOINTS.EXAM_RESULTS}/${encodeURIComponent(btn.dataset.correct)}`, {
                    method: 'PUT',
                    body: JSON.stringify({
                      theoryMarks: Number(document.getElementById('crTheory').value),
                      practicalMarks: Number(document.getElementById('crPract').value),
                      internalMarks: Number(document.getElementById('crInt').value),
                      correctionReason: document.getElementById('crReason').value.trim(),
                    }),
                  });
                  if (!r.ok) {
                    document.getElementById('rcCorrFeedback').innerHTML = `<div class="alert alert-danger mb-2">${escapeHtml(r.data.message || 'Failed')}</div>`;
                    return;
                  }
                  closeModal();
                  showToast('Corrected', r.data.message, 'success');
                  loadAll();
                },
              },
            ],
          });
        });
      });
    }

    examFilter.addEventListener('change', loadAll);
    document.getElementById('refreshResultsBtn').addEventListener('click', loadAll);
    await loadExamsDropdown();
    await loadAll();
  });
})();
