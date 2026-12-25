(async function () {
  'use strict';
  const ui = await window.PortalUI.initStudentPortal('assignments');
  if (!ui) return;
  const esc = ui.escapeHtml;

  const res = await ui.apiRequest('/student-portal/assignments');
  if (!res.ok) return ui.showAlert('pageAlert', 'danger', res.data.message || 'Failed to load assignments.');

  const list = res.data.data.assignments || [];
  const body = document.getElementById('myAssignBody');
  if (!list.length) {
    body.innerHTML = '<tr><td colspan="7" class="empty-state">No assignments posted for your class yet.</td></tr>';
    return;
  }

  body.innerHTML = list.map((a) => {
    const id = a._id || a.id;
    const sub = a.submission;
    return `
      <tr>
        <td><strong>${esc(a.title)}</strong></td>
        <td>${a.subjectId ? esc(a.subjectId.name) : '—'}</td>
        <td>${ui.fmtDate(a.dueDate)}</td>
        <td>${a.maximumMarks}</td>
        <td><span class="badge badge-${ui.statusBadge(a.submissionStatus)}">${esc(a.submissionStatus)}</span></td>
        <td>${sub && sub.marks !== null && sub.marks !== undefined ? `<strong>${sub.marks}/${a.maximumMarks}</strong>` : '—'}${sub && sub.feedback ? `<div class="text-muted" style="font-size:0.75rem;">${esc(sub.feedback)}</div>` : ''}</td>
        <td><a href="assignment-details.html?id=${encodeURIComponent(id)}" class="btn btn-primary btn-sm">${sub && sub.status !== 'Returned for Correction' ? 'View' : 'Open / Submit'}</a></td>
      </tr>
    `;
  }).join('');
})();
