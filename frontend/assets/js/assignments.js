(async function () {
  'use strict';
  const ui = await window.Part10UI.initPage('assignments', 'list');
  if (!ui) return;
  const esc = ui.escapeHtml;
  const canManage = ui.isAdmin || ui.isTeacher;
  if (canManage) document.getElementById('newAssignmentBtn').classList.remove('hidden');

  let page = 1;

  async function loadAssignments() {
    ui.showAlert('pageAlert', '', '');
    const qs = new URLSearchParams({ page, limit: 15, sort: document.getElementById('sortFilter').value });
    const search = document.getElementById('searchInput').value.trim();
    const status = document.getElementById('statusFilter').value;
    if (search) qs.set('search', search);
    if (status) qs.set('status', status);

    const res = await ui.apiRequest(`/assignments?${qs.toString()}`);
    const body = document.getElementById('assignmentsBody');
    if (!res.ok) {
      ui.showAlert('pageAlert', 'danger', res.data.message || 'Failed to load assignments.');
      body.innerHTML = '<tr><td colspan="7" class="empty-state">Unable to load assignments.</td></tr>';
      return;
    }

    const items = (res.data && res.data.data) || [];
    const pg = (res.data && res.data.pagination) || { page: 1, totalPages: 1, total: 0 };

    if (!items.length) {
      body.innerHTML = '<tr><td colspan="7" class="empty-state">No assignments found.</td></tr>';
      document.getElementById('paginationBar').innerHTML = '';
      return;
    }

    body.innerHTML = items.map((a) => {
      const id = a._id || a.id;
      const cls = a.classId ? a.classId.name : '—';
      const sec = a.sectionId ? `-${a.sectionId.name}` : '';
      const subj = a.subjectId ? a.subjectId.name : '—';
      const extraStatus = ui.isStudent && a.mySubmission
        ? `<div class="text-muted" style="font-size:0.75rem;">My Status: ${esc(a.mySubmission.status)}</div>`
        : canManage
          ? `<div class="text-muted" style="font-size:0.75rem;">Submissions: ${a.submissionCount || 0}</div>`
          : '';
      return `
        <tr>
          <td><strong>${esc(a.title)}</strong>${extraStatus}</td>
          <td>${esc(cls + sec)}</td>
          <td>${esc(subj)}</td>
          <td>${ui.fmtDate(a.dueDate)}</td>
          <td>${a.maximumMarks}</td>
          <td><span class="badge badge-${ui.statusBadge(a.status)}">${esc(a.status)}</span></td>
          <td>
            <a href="assignment-details.html?id=${encodeURIComponent(id)}" class="btn btn-secondary btn-sm">View</a>
            ${canManage ? `<a href="assignment-submissions.html?id=${encodeURIComponent(id)}" class="btn btn-primary btn-sm">Submissions</a>` : ''}
          </td>
        </tr>
      `;
    }).join('');

    document.getElementById('paginationBar').innerHTML = `
      <span>Total: ${pg.total} • Page ${pg.page} of ${pg.totalPages}</span>
      <div>
        <button type="button" class="btn btn-secondary btn-sm" id="prevPg" ${pg.page <= 1 ? 'disabled' : ''}>Prev</button>
        <button type="button" class="btn btn-secondary btn-sm" id="nextPg" ${pg.page >= pg.totalPages ? 'disabled' : ''}>Next</button>
      </div>
    `;
    const prev = document.getElementById('prevPg');
    const next = document.getElementById('nextPg');
    if (prev) prev.onclick = () => { if (page > 1) { page -= 1; loadAssignments(); } };
    if (next) next.onclick = () => { if (page < pg.totalPages) { page += 1; loadAssignments(); } };
  }

  document.getElementById('applyFilterBtn').addEventListener('click', () => { page = 1; loadAssignments(); });
  ui.mountSuperAdminSchoolBar(ui.user, () => { page = 1; loadAssignments(); });
  await loadAssignments();
})();
