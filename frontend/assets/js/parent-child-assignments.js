(async function () {
  'use strict';
  const ui = await window.PortalUI.initParentPortal('assignments');
  if (!ui) return;
  const esc = ui.escapeHtml;

  async function load(child) {
    const body = document.getElementById('cAssignBody');
    if (!child) { body.innerHTML = ''; return; }
    const res = await ui.apiRequest(`/parent-portal/children/${child.id}/assignments`);
    if (!res.ok) return ui.showAlert('pageAlert', 'danger', res.data.message || 'Access denied.');
    const list = res.data.data.assignments || [];
    body.innerHTML = list.length
      ? list.map((a) => {
          const sub = a.submission;
          return `<tr><td><strong>${esc(a.title)}</strong></td><td>${a.subjectId ? esc(a.subjectId.name) : '—'}</td><td>${ui.fmtDate(a.dueDate)}</td><td><span class="badge badge-${ui.statusBadge(a.submissionStatus)}">${esc(a.submissionStatus)}</span></td><td>${sub && sub.marks !== null && sub.marks !== undefined ? `<strong>${sub.marks}/${a.maximumMarks}</strong>` : '—'}${sub && sub.feedback ? `<div class="text-muted" style="font-size:0.75rem;">${esc(sub.feedback)}</div>` : ''}</td></tr>`;
        }).join('')
      : '<tr><td colspan="5" class="empty-state">No assignments posted for this child yet.</td></tr>';
  }

  ui.mountChildSelector(load);
  await load(ui.getActiveChild());
})();
