(async function () {
  'use strict';
  const ui = await window.PortalUI.initParentPortal('dashboard', { needsChild: false });
  if (!ui) return;
  const esc = ui.escapeHtml;

  const res = await ui.apiRequest('/parent-portal/dashboard');
  if (!res.ok) return ui.showAlert('pageAlert', 'danger', res.data.message || 'Failed to load parent dashboard.');

  const d = res.data.data;
  document.getElementById('parName').textContent = d.parent.fullName || 'Parent Dashboard';
  document.getElementById('parAvatar').textContent = ui.getInitials(d.parent.fullName || 'P');
  document.getElementById('parMeta').textContent = `${d.parent.email} • ${d.childrenCount} Linked Child(ren) • ${d.notifications.unreadCount} Unread Alert(s)`;

  const grid = document.getElementById('childrenSummariesGrid');
  const list = d.childrenSummaries || [];
  if (!list.length) {
    grid.innerHTML = '<div class="panel-card"><div class="empty-state">No children are linked to your parent account yet. Contact your school administrator.</div></div>';
  } else {
    grid.innerHTML = list.map((item) => {
      const c = item.child;
      return `
        <article class="child-card">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:0.75rem;">
            <div>
              <h3 style="margin:0;font-size:1.05rem;">${esc(c.fullName)}</h3>
              <div class="text-muted" style="font-size:0.8rem;">${esc(c.admissionNumber)} • Class ${esc(c.classId || '—')}-${esc(c.sectionId || '—')}</div>
            </div>
            <span class="badge badge-info">${esc(c.relationship || 'Child')}</span>
          </div>
          <dl class="portal-dl" style="margin-bottom:0.75rem;">
            <div><dt>Attendance</dt><dd class="text-success">${item.attendance.attendancePercentage || 0}%</dd></div>
            <div><dt>Fee Balance</dt><dd class="text-danger">${ui.fmtMoney(item.fees.outstandingBalance)}</dd></div>
            <div><dt>Pending Tasks</dt><dd>${item.pendingAssignments || 0}</dd></div>
            <div><dt>Published Exams</dt><dd>${item.publishedExamCount || 0}</dd></div>
          </dl>
          ${item.latestResult ? `<div class="text-muted" style="font-size:0.8rem;margin-bottom:0.65rem;">Latest: <strong>${esc(item.latestResult.examination.name)}</strong> — ${item.latestResult.summary.overallPercentage}% (${esc(item.latestResult.summary.overallGrade)})</div>` : ''}
          <div style="display:flex;flex-wrap:wrap;gap:0.4rem;">
            <a href="parent-child-profile.html?studentId=${c.id}" class="btn btn-secondary btn-sm">Profile</a>
            <a href="parent-child-attendance.html?studentId=${c.id}" class="btn btn-secondary btn-sm">Attendance</a>
            <a href="parent-child-results.html?studentId=${c.id}" class="btn btn-secondary btn-sm">Results</a>
            <a href="parent-child-fees.html?studentId=${c.id}" class="btn btn-primary btn-sm">Fees</a>
          </div>
        </article>
      `;
    }).join('');
  }

  const notifs = d.notifications.recent || [];
  document.getElementById('parNotifBox').innerHTML = notifs.length
    ? notifs.map((n) => `<div class="notif-card ${n.isRead ? '' : 'is-unread'} mb-2"><div><strong>${esc(n.title)}</strong><div class="notif-card-meta">${esc(n.notificationType)} • ${ui.fmtDate(n.publishedAt)}</div></div></div>`).join('')
    : '<div class="empty-state">No recent announcements.</div>';
})();
