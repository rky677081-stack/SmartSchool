(async function () {
  'use strict';
  const ui = await window.Part10UI.initPage('assignments', 'list', {
    allowedRoles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'],
    redirectUrl: 'assignments.html',
  });
  if (!ui) return;
  const esc = ui.escapeHtml;
  const id = new URLSearchParams(window.location.search).get('id');
  if (!id) {
    ui.showAlert('pageAlert', 'danger', 'Missing assignment ID.');
    return;
  }

  async function loadSubmissions() {
    ui.showAlert('pageAlert', '', '');
    const res = await ui.apiRequest(`/assignments/${id}/submissions`);
    const wrap = document.getElementById('submissionsContainer');
    if (!res.ok) {
      ui.showAlert('pageAlert', 'danger', res.data.message || 'Failed to load submissions.');
      wrap.innerHTML = '<div class="empty-state">Unable to load submissions.</div>';
      return;
    }

    const assignment = res.data.assignment || {};
    const subs = res.data.data || [];
    document.getElementById('subHeading').textContent = `Submissions — ${assignment.title || ''}`;
    document.getElementById('subMeta').textContent = `Max Marks: ${assignment.maximumMarks || 100} • Total Submitted: ${subs.length}`;

    if (!subs.length) {
      wrap.innerHTML = '<div class="empty-state">No students have submitted this assignment yet.</div>';
      return;
    }

    wrap.innerHTML = `<div class="notif-feed">${subs.map((s) => {
      const sid = esc(s._id || s.id);
      const maxM = Number(assignment.maximumMarks) || 100;
      const marksVal = s.marks !== null && s.marks !== undefined ? esc(s.marks) : '';
      const stuName = s.studentId ? `${s.studentId.firstName} ${s.studentId.lastName} (${s.studentId.admissionNumber})` : 'Student';
      const atts = (s.attachments || []).map((att) => `<a href="#" class="att-chip" data-dl="${esc(att.downloadUrl)}" data-fn="${esc(att.originalName)}">📎 ${esc(att.originalName)}</a>`).join('');
      return `
        <article class="notif-card" style="flex-direction:column;">
          <div style="width:100%;display:flex;justify-content:space-between;flex-wrap:wrap;gap:0.5rem;">
            <strong>${esc(stuName)}</strong>
            <span class="badge badge-${ui.statusBadge(s.status)}">${esc(s.status)}</span>
          </div>
          <p class="notif-card-msg">${esc(s.submissionText || '(No text comment)')}</p>
          <div class="notif-card-meta">Submitted: ${esc(ui.fmtDate(s.submittedAt))} ${s.marks !== null && s.marks !== undefined ? `• Marks: <strong>${marksVal}/${maxM}</strong>` : ''}</div>
          ${atts ? `<div class="att-list">${atts}</div>` : ''}
          <div class="p10-filter-bar mt-2" style="width:100%;margin-bottom:0;">
            <input type="number" class="filter-input" style="max-width:130px;" id="marks_${sid}" min="0" max="${maxM}" step="0.5" placeholder="Marks" value="${marksVal}" />
            <input type="text" class="filter-input" style="flex:1;" id="fb_${sid}" placeholder="Feedback / correction notes..." value="${esc(s.feedback || '')}" />
            <button type="button" class="btn btn-primary btn-sm" data-review="${sid}">Grade &amp; Review</button>
            <button type="button" class="btn btn-warning btn-sm" data-return="${sid}">Return</button>
          </div>
        </article>
      `;
    }).join('')}</div>`;

    wrap.querySelectorAll('[data-dl]').forEach((el) => {
      el.addEventListener('click', (ev) => { ev.preventDefault(); ui.downloadFile(el.dataset.dl, el.dataset.fn); });
    });

    wrap.querySelectorAll('[data-review]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const sid = btn.dataset.review;
        const marks = document.getElementById(`marks_${sid}`).value;
        const feedback = document.getElementById(`fb_${sid}`).value.trim();
        const r = await ui.apiRequest(`/assignment-submissions/${sid}/review`, {
          method: 'PUT',
          body: JSON.stringify(ui.withSchoolBody({ marks, feedback })),
        });
        if (!r.ok) return ui.showAlert('pageAlert', 'danger', r.data.message || 'Review failed.');
        ui.showToast('Submission reviewed!', 'success');
        await loadSubmissions();
      });
    });

    wrap.querySelectorAll('[data-return]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const sid = btn.dataset.return;
        const feedback = document.getElementById(`fb_${sid}`).value.trim();
        const r = await ui.apiRequest(`/assignment-submissions/${sid}/return`, {
          method: 'PUT',
          body: JSON.stringify(ui.withSchoolBody({ feedback })),
        });
        if (!r.ok) return ui.showAlert('pageAlert', 'danger', r.data.message || 'Return failed.');
        ui.showToast('Returned for correction.', 'warning');
        await loadSubmissions();
      });
    });
  }

  ui.mountSuperAdminSchoolBar(ui.user, loadSubmissions);
  await loadSubmissions();
})();
