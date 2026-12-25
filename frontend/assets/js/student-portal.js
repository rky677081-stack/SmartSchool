(async function () {
  'use strict';
  const ui = await window.PortalUI.initStudentPortal('dashboard');
  if (!ui) return;
  const esc = ui.escapeHtml;

  const res = await ui.apiRequest('/student-portal/dashboard');
  if (!res.ok) return ui.showAlert('pageAlert', 'danger', res.data.message || 'Unable to load dashboard.');

  const d = res.data.data;
  const p = d.profile;
  document.getElementById('stuName').textContent = p.fullName;
  document.getElementById('stuMeta').textContent = `Admission #: ${p.admissionNumber} • Class ${p.classId || '—'}-${p.sectionId || '—'} • Session ${p.academicSession || '—'}`;
  document.getElementById('stuAvatar').innerHTML = p.profilePhoto && p.profilePhoto.url
    ? `<img src="${esc(ui.toBackendUrl(p.profilePhoto.url))}" alt="" />`
    : esc(ui.getInitials(p.fullName));

  document.getElementById('stAttPct').textContent = `${d.attendance.summary.attendancePercentage || 0}%`;
  document.getElementById('stExams').textContent = d.examinations.publishedCount || 0;
  document.getElementById('stPendingAssign').textContent = d.assignments.pendingCount || 0;
  document.getElementById('stFeeBal').textContent = ui.fmtMoney(d.fees.outstandingBalance);
  document.getElementById('stBooks').textContent = d.library.currentlyIssuedCount || 0;
  document.getElementById('stUnread').textContent = d.notifications.unreadCount || 0;

  const monthly = d.attendance.monthly || [];
  if (monthly.length && window.Chart) {
    new Chart(document.getElementById('stuAttChart'), {
      type: 'bar',
      data: {
        labels: monthly.map((m) => m.month),
        datasets: [
          { label: 'Present', data: monthly.map((m) => m.present), backgroundColor: '#10b981' },
          { label: 'Absent', data: monthly.map((m) => m.absent), backgroundColor: '#ef4444' },
          { label: 'Late', data: monthly.map((m) => m.late), backgroundColor: '#f59e0b' },
        ],
      },
      options: { responsive: true, maintainAspectRatio: false, scales: { x: { stacked: true }, y: { stacked: true } } },
    });
  }

  const rList = d.examinations.recentResults || [];
  document.getElementById('stuRecentResults').innerHTML = rList.length
    ? rList.map((r) => `<div class="notif-card mb-2"><div><strong>${esc(r.examination.name)}</strong><div class="notif-card-meta">${r.summary.totalObtained}/${r.summary.totalMaximum} • ${r.summary.overallPercentage}% • Grade ${esc(r.summary.overallGrade)}</div></div><span class="badge badge-${ui.statusBadge(r.summary.overallStatus)}">${esc(r.summary.overallStatus)}</span></div>`).join('')
    : '<div class="empty-state">No published exam results yet.</div>';

  const aList = d.assignments.upcoming || [];
  document.getElementById('stuAssignBody').innerHTML = aList.length
    ? aList.map((a) => `<tr><td><a href="assignment-details.html?id=${a._id || a.id}"><strong>${esc(a.title)}</strong></a></td><td>${a.subjectId ? esc(a.subjectId.name) : '—'}</td><td>${ui.fmtDate(a.dueDate)}</td><td><span class="badge badge-${ui.statusBadge(a.submissionStatus)}">${esc(a.submissionStatus)}</span></td></tr>`).join('')
    : '<tr><td colspan="4" class="empty-state">No assignments posted.</td></tr>';

  const notifs = d.notifications.recent || [];
  document.getElementById('stuAlertsBox').innerHTML = notifs.length
    ? notifs.slice(0, 4).map((n) => `<div class="notif-card ${n.isRead ? '' : 'is-unread'} mb-2"><div><strong>${esc(n.title)}</strong><div class="notif-card-meta">${esc(n.notificationType)} • ${ui.fmtDate(n.publishedAt)}</div></div></div>`).join('')
    : '<div class="empty-state">You are all caught up!</div>';
})();
