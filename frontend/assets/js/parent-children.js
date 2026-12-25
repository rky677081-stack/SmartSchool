(async function () {
  'use strict';
  const ui = await window.PortalUI.initParentPortal('children', { needsChild: true });
  if (!ui) return;
  const esc = ui.escapeHtml;
  const grid = document.getElementById('childrenGrid');
  if (!ui.children.length) {
    grid.innerHTML = '<div class="panel-card"><div class="empty-state">No linked children found. Contact your school administrator to link your child.</div></div>';
    return;
  }
  grid.innerHTML = ui.children.map((c) => {
    const avatar = c.profilePhoto && c.profilePhoto.url
      ? `<img src="${esc(ui.toBackendUrl(c.profilePhoto.url))}" alt="" style="width:48px;height:48px;border-radius:12px;object-fit:cover;" />`
      : `<div class="avatar" style="width:48px;height:48px;">${esc(ui.getInitials(c.fullName))}</div>`;
    return `
      <article class="child-card">
        <div style="display:flex;align-items:center;gap:0.85rem;margin-bottom:0.85rem;">
          ${avatar}
          <div>
            <h3 style="margin:0;">${esc(c.fullName)}</h3>
            <div class="text-muted" style="font-size:0.8rem;">${esc(c.admissionNumber)} • Class ${esc(c.classId || '—')}-${esc(c.sectionId || '—')}</div>
            <div class="text-muted" style="font-size:0.76rem;">Relationship: ${esc(c.relationship || 'Guardian')}</div>
          </div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:0.4rem;">
          <a href="parent-child-profile.html?studentId=${c.id}" class="btn btn-primary btn-sm">Profile</a>
          <a href="parent-child-attendance.html?studentId=${c.id}" class="btn btn-secondary btn-sm">Attendance</a>
          <a href="parent-child-results.html?studentId=${c.id}" class="btn btn-secondary btn-sm">Results</a>
          <a href="parent-child-assignments.html?studentId=${c.id}" class="btn btn-secondary btn-sm">Assignments</a>
          <a href="parent-child-fees.html?studentId=${c.id}" class="btn btn-secondary btn-sm">Fees</a>
          <a href="parent-child-timetable.html?studentId=${c.id}" class="btn btn-secondary btn-sm">Timetable</a>
          <a href="parent-child-library.html?studentId=${c.id}" class="btn btn-secondary btn-sm">Library</a>
        </div>
      </article>
    `;
  }).join('');
  const linkForm = document.getElementById('linkChildForm');
  if (linkForm) {
    linkForm.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      ui.showAlert('linkAlert', '', '');
      const res = await ui.apiRequest('/parent-portal/children/link', {
        method: 'POST',
        body: JSON.stringify({
          admissionNumber: document.getElementById('lcAdmission').value.trim().toUpperCase(),
          registrationCode: document.getElementById('lcCode').value.trim(),
          relationship: document.getElementById('lcRel').value,
        }),
      });
      if (!res.ok) return ui.showAlert('linkAlert', 'danger', res.data.message || 'Could not link child.');
      ui.showAlert('linkAlert', 'success', res.data.message || 'Child linked!');
      setTimeout(() => window.location.reload(), 800);
    });
  }
})();
