/**
 * Attendance Reports & Chart.js Analytics (attendance-reports.js)
 */
(function () {
  'use strict';

  const { config, escapeHtml, formatShortDate } = window.SmartSchool;
  const { initAttendancePage, todayISO } = window.AttendanceUI;

  let trendChart = null;
  let statusChart = null;

  document.addEventListener('DOMContentLoaded', async () => {
    const ctx = await initAttendancePage('reports');
    if (!ctx) return;

    const { user, apiRequest, showAlert } = ctx;
    document.getElementById('reportDate').value = todayISO();

    function renderCharts(report) {
      if (typeof window.Chart === 'undefined') return;

      const trendCanvas = document.getElementById('attTrendChart');
      const statusCanvas = document.getElementById('attStatusChart');

      if (trendChart) trendChart.destroy();
      if (statusChart) statusChart.destroy();

      const trend = report.dailyTrend || [];
      trendChart = new Chart(trendCanvas.getContext('2d'), {
        type: 'bar',
        data: {
          labels: trend.length ? trend.map((d) => d.date) : ['No Data'],
          datasets: [
            { label: 'Present', data: trend.length ? trend.map((d) => d.present) : [0], backgroundColor: '#10b981', borderRadius: 5 },
            { label: 'Absent', data: trend.length ? trend.map((d) => d.absent) : [0], backgroundColor: '#ef4444', borderRadius: 5 },
            { label: 'Late', data: trend.length ? trend.map((d) => d.late) : [0], backgroundColor: '#f59e0b', borderRadius: 5 },
            { label: 'Leave', data: trend.length ? trend.map((d) => d.leave) : [0], backgroundColor: '#0ea5e9', borderRadius: 5 },
          ],
        },
        options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true } } },
      });

      const s = report.summary;
      statusChart = new Chart(statusCanvas.getContext('2d'), {
        type: 'doughnut',
        data: {
          labels: ['Present', 'Absent', 'Late', 'Leave'],
          datasets: [{ data: [s.present, s.absent, s.late, s.leave], backgroundColor: ['#10b981', '#ef4444', '#f59e0b', '#0ea5e9'], borderWidth: 2, borderColor: '#ffffff' }],
        },
        options: { responsive: true, maintainAspectRatio: false, cutout: '65%' },
      });
    }

    async function loadReports() {
      showAlert('pageAlert', '', '');
      const period = document.getElementById('reportPeriod').value;
      const date = document.getElementById('reportDate').value;
      const qs = `?period=${encodeURIComponent(period)}&date=${encodeURIComponent(date)}`;

      const studentRes = await apiRequest(`${config.ENDPOINTS.STUDENT_ATTENDANCE_REPORT}${qs}`);
      if (!studentRes.ok) {
        return showAlert('pageAlert', 'danger', studentRes.data.message || 'Unable to generate attendance report.');
      }

      const report = studentRes.data.report;
      const s = report.summary;
      document.getElementById('rptEnrolled').textContent = report.totalEnrolled;
      document.getElementById('rptPresent').textContent = s.present;
      document.getElementById('rptAbsent').textContent = s.absent;
      document.getElementById('rptLateLeave').textContent = `${s.late} / ${s.leave}`;
      document.getElementById('rptPercentage').textContent = `${s.attendancePercentage}%`;

      renderCharts(report);

      // Class & Section breakdown
      const csBody = document.getElementById('classSectionBody');
      const sectionRows = report.sectionWise || [];
      csBody.innerHTML = sectionRows.length
        ? sectionRows
            .map(
              (r) => `<tr><td><strong>${escapeHtml(r.className)} — Sec ${escapeHtml(r.sectionName)}</strong></td><td>${r.present}</td><td>${r.absent}</td><td>${r.late}</td><td>${r.leave}</td><td><strong>${r.attendancePercentage}%</strong></td></tr>`
            )
            .join('')
        : '<tr><td colspan="6" class="empty-state">No attendance records in this period.</td></tr>';

      // Absences table
      const absBody = document.getElementById('absenceReportBody');
      const absences = report.absences || [];
      absBody.innerHTML = absences.length
        ? absences
            .map(
              (a) => `<tr><td>${escapeHtml(formatShortDate(a.date))}</td><td><strong>${escapeHtml(a.studentId ? `${a.studentId.firstName} ${a.studentId.lastName}` : '—')}</strong></td><td>${escapeHtml((a.studentId && a.studentId.admissionNumber) || '—')}</td><td>${escapeHtml((a.classId && a.classId.name) || '—')} - ${escapeHtml((a.sectionId && a.sectionId.name) || '—')}</td><td>${escapeHtml(a.remarks || '—')}</td></tr>`
            )
            .join('')
        : '<tr><td colspan="5" class="empty-state">No absences recorded in this period.</td></tr>';

      // Teacher attendance summary (visible to admin / teacher)
      const teacherPanel = document.getElementById('teacherSummaryPanel');
      if (['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'].includes(user.role)) {
        const tRes = await apiRequest(`${config.ENDPOINTS.TEACHER_ATTENDANCE_REPORT}${qs}`);
        if (tRes.ok) {
          const ts = tRes.data.report.summary;
          teacherPanel.innerHTML = `
            <div class="detail-grid">
              <div class="detail-item"><span class="detail-label">Active Staff</span><span class="detail-value">${tRes.data.report.totalStaff}</span></div>
              <div class="detail-item"><span class="detail-label">Attendance %</span><span class="detail-value">${ts.attendancePercentage}%</span></div>
              <div class="detail-item"><span class="detail-label">Present / Late</span><span class="detail-value">${ts.present} / ${ts.late}</span></div>
              <div class="detail-item"><span class="detail-label">Absent / Leave</span><span class="detail-value">${ts.absent} / ${ts.leave}</span></div>
            </div>
          `;
        } else {
          teacherPanel.innerHTML = '<p class="text-muted">Unable to load staff summary.</p>';
        }
      } else {
        teacherPanel.innerHTML = '<p class="text-muted">Staff attendance summary is restricted to teachers and administrators.</p>';
      }
    }

    document.getElementById('loadReportBtn').addEventListener('click', loadReports);
    loadReports();
  });
})();
