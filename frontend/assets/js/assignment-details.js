(async function () {
  'use strict';
  const ui = await window.Part10UI.initPage('assignments', 'list');
  if (!ui) return;
  const esc = ui.escapeHtml;
  const id = new URLSearchParams(window.location.search).get('id');
  if (!id) {
    ui.showAlert('pageAlert', 'danger', 'Missing assignment ID.');
    return;
  }

  async function loadDetails() {
    ui.showAlert('pageAlert', '', '');
    const res = await ui.apiRequest(`/assignments/${id}`);
    if (!res.ok) {
      ui.showAlert('pageAlert', 'danger', res.data.message || 'Failed to load assignment.');
      return;
    }
    const a = res.data.data;
    document.getElementById('detTitle').textContent = a.title;
    document.getElementById('detMeta').textContent = `${a.classId ? a.classId.name : ''}${a.sectionId ? `-${a.sectionId.name}` : ''} • ${a.subjectId ? a.subjectId.name : ''} • Due ${ui.fmtDate(a.dueDate)} • Max Marks: ${a.maximumMarks}`;

    const attHtml = (a.attachments || []).length
      ? `<h3 style="margin:1rem 0 0.4rem;font-size:0.9rem;">Attachments</h3><ul class="att-list">${a.attachments.map((att) => `<li><a href="#" class="att-chip" data-dl="${esc(att.downloadUrl)}" data-fn="${esc(att.originalName)}">📎 ${esc(att.originalName)}</a></li>`).join('')}</ul>`
      : '';

    document.getElementById('detBody').innerHTML = `
      <div style="white-space:pre-wrap;color:#1e293b;line-height:1.6;">${esc(a.description)}</div>
      <div class="mt-2"><span class="badge badge-${ui.statusBadge(a.status)}">${esc(a.status)}</span></div>
      ${attHtml}
    `;

    document.querySelectorAll('[data-dl]').forEach((el) => {
      el.addEventListener('click', (ev) => {
        ev.preventDefault();
        ui.downloadFile(el.dataset.dl, el.dataset.fn);
      });
    });

    if (ui.isAdmin || ui.isTeacher) {
      document.getElementById('detActions').innerHTML = `
        <a href="assignment-submissions.html?id=${encodeURIComponent(id)}" class="btn btn-primary btn-sm">View Submissions (${Number(a.submissionCount) || 0})</a>
        <button type="button" class="btn btn-danger btn-sm" id="delAssignBtn">Delete</button>
      `;
      document.getElementById('delAssignBtn').onclick = async () => {
        if (!confirm('Delete this assignment?')) return;
        const dr = await ui.apiRequest(`/assignments/${id}`, { method: 'DELETE' });
        if (!dr.ok) return ui.showAlert('pageAlert', 'danger', dr.data.message || 'Delete failed.');
        ui.showToast('Assignment deleted.', 'success');
        window.location.href = 'assignments.html';
      };
    }

    if (ui.isStudent) {
      const panel = document.getElementById('studentSubmitPanel');
      panel.classList.remove('hidden');
      const sub = a.mySubmission;
      if (sub) {
        document.getElementById('existingSubInfo').innerHTML = `
          <div class="alert alert-${sub.status === 'Returned for Correction' ? 'warning' : 'info'}">
            <div>
              <strong>Status: ${esc(sub.status)}</strong> • Submitted: ${ui.fmtDate(sub.submittedAt)}
              ${sub.marks !== null && sub.marks !== undefined ? ` • Marks: <strong>${sub.marks} / ${a.maximumMarks}</strong>` : ''}
              ${sub.feedback ? `<br/>Teacher Feedback: ${esc(sub.feedback)}` : ''}
            </div>
          </div>
        `;
        if (sub.status !== 'Returned for Correction') {
          document.getElementById('submitWorkForm').classList.add('hidden');
        }
      }
    }

    if (ui.isParent) {
      const panel = document.getElementById('parentChildPanel');
      panel.classList.remove('hidden');
      const subs = a.childrenSubmissions || [];
      document.getElementById('parentChildBody').innerHTML = subs.length
        ? subs.map((s) => `<div class="notif-card mb-2"><div><strong>${s.studentId ? esc(`${s.studentId.firstName} ${s.studentId.lastName}`) : 'Child'}</strong><p class="notif-card-msg">Status: <span class="badge badge-${ui.statusBadge(s.status)}">${esc(s.status)}</span> ${s.marks !== null && s.marks !== undefined ? `• Marks: ${s.marks}/${a.maximumMarks}` : ''}</p>${s.feedback ? `<p class="notif-card-meta">Feedback: ${esc(s.feedback)}</p>` : ''}</div></div>`).join('')
        : '<div class="empty-state">No submissions recorded yet for your linked children.</div>';
    }
  }

  document.getElementById('submitWorkForm').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    ui.showAlert('pageAlert', '', '');
    const fd = new FormData();
    fd.append('submissionText', document.getElementById('subText').value.trim());
    const files = document.getElementById('subFiles').files;
    for (let i = 0; i < files.length; i += 1) fd.append('attachments', files[i]);
    const res = await ui.apiRequest(`/assignments/${id}/submit`, { method: 'POST', body: fd });
    if (!res.ok) return ui.showAlert('pageAlert', 'danger', res.data.message || 'Submission failed.');
    ui.showToast(res.data.message || 'Submitted!', 'success');
    await loadDetails();
  });

  ui.mountSuperAdminSchoolBar(ui.user, loadDetails);
  await loadDetails();
})();
