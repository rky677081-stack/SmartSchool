(async function () {
  'use strict';
  const ui = await window.Part10UI.initPage('timetable', 'manage', {
    allowedRoles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'],
    redirectUrl: 'timetable.html',
  });
  if (!ui) return;
  const esc = ui.escapeHtml;
  let allSections = [];

  async function loadAll() {
    ui.showAlert('pageAlert', '', '');
    const [sessR, clsR, secR, perR, subR, tchR, ttR] = await Promise.all([
      ui.apiRequest('/academic-sessions?limit=50'),
      ui.apiRequest('/classes?limit=100'),
      ui.apiRequest('/sections?limit=200'),
      ui.apiRequest('/periods?status=active'),
      ui.apiRequest('/subjects?limit=200'),
      ui.apiRequest('/teachers?limit=200'),
      ui.apiRequest('/timetable?limit=100'),
    ]);

    const sessions = (sessR.data && sessR.data.data) || [];
    const classes = (clsR.data && clsR.data.data) || [];
    allSections = (secR.data && secR.data.data) || [];
    const periods = ((perR.data && perR.data.data) || []).filter((p) => !p.isBreak);
    const subjects = (subR.data && subR.data.data) || [];
    const teachers = (tchR.data && tchR.data.data) || [];
    const entries = (ttR.data && ttR.data.data) || [];

    document.getElementById('ttSession').innerHTML = sessions.map((s) => `<option value="${s._id || s.id}" ${s.isCurrent ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
    document.getElementById('ttClass').innerHTML = classes.map((c) => `<option value="${c._id || c.id}">${esc(c.name)}</option>`).join('');
    document.getElementById('ttDay').innerHTML = window.Part10UI.DAYS.map((d) => `<option value="${d}">${d}</option>`).join('');
    document.getElementById('ttPeriod').innerHTML = periods.map((p) => `<option value="${p._id || p.id}">${esc(p.name)} (${esc(p.startTime)}–${esc(p.endTime)})</option>`).join('');
    document.getElementById('ttSubject').innerHTML = subjects.map((s) => `<option value="${s._id || s.id}">${esc(s.name)} (${esc(s.code)})</option>`).join('');
    document.getElementById('ttTeacher').innerHTML = teachers.map((t) => `<option value="${t._id || t.id}">${esc(t.firstName)} ${esc(t.lastName)}</option>`).join('');

    const syncSec = () => {
      const cid = document.getElementById('ttClass').value;
      const filtered = allSections.filter((s) => String(s.classId && (s.classId._id || s.classId)) === cid);
      document.getElementById('ttSection').innerHTML = filtered.map((s) => `<option value="${s._id || s.id}">${esc(s.name)}</option>`).join('');
    };
    document.getElementById('ttClass').onchange = syncSec;
    syncSec();

    const body = document.getElementById('ttTableBody');
    if (!entries.length) {
      body.innerHTML = '<tr><td colspan="8" class="empty-state">No timetable entries created yet.</td></tr>';
      return;
    }
    body.innerHTML = entries.map((e) => `
      <tr>
        <td>${esc(e.dayOfWeek)}</td>
        <td>${e.periodId ? `${esc(e.periodId.name)} (${esc(e.periodId.startTime)}–${esc(e.periodId.endTime)})` : '—'}</td>
        <td>${e.classId ? esc(e.classId.name) : ''}-${e.sectionId ? esc(e.sectionId.name) : ''}</td>
        <td>${e.subjectId ? esc(e.subjectId.name) : ''}</td>
        <td>${e.teacherId ? esc(`${e.teacherId.firstName} ${e.teacherId.lastName}`) : ''}</td>
        <td>${esc(e.roomNumber || '—')}</td>
        <td><span class="badge badge-${e.isPublished ? 'success' : 'warning'}">${e.isPublished ? 'Published' : 'Draft'}</span></td>
        <td>
          <button type="button" class="btn btn-secondary btn-sm" data-toggle-pub="${e._id || e.id}" data-pub="${e.isPublished ? '1' : '0'}">${e.isPublished ? 'Unpublish' : 'Publish'}</button>
          <button type="button" class="btn btn-danger btn-sm" data-del="${e._id || e.id}" ${e.isPublished ? 'disabled title="Unpublish first"' : ''}>Delete</button>
        </td>
      </tr>
    `).join('');

    body.querySelectorAll('[data-toggle-pub]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const isPub = btn.dataset.pub === '1';
        const res = await ui.apiRequest(`/timetable/${btn.dataset.togglePub}`, {
          method: 'PUT',
          body: JSON.stringify(ui.withSchoolBody({ isPublished: !isPub, allowEditPublished: true })),
        });
        if (!res.ok) return ui.showAlert('pageAlert', 'danger', res.data.message || 'Update failed.');
        ui.showToast('Timetable status updated.', 'success');
        await loadAll();
      });
    });

    body.querySelectorAll('[data-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Delete this unpublished timetable slot?')) return;
        const res = await ui.apiRequest(`/timetable/${btn.dataset.del}`, { method: 'DELETE' });
        if (!res.ok) return ui.showAlert('pageAlert', 'danger', res.data.message || 'Delete failed.');
        ui.showToast('Timetable slot deleted.', 'success');
        await loadAll();
      });
    });
  }

  document.getElementById('ttForm').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    ui.showAlert('pageAlert', '', '');
    const payload = ui.withSchoolBody({
      academicSessionId: document.getElementById('ttSession').value,
      classId: document.getElementById('ttClass').value,
      sectionId: document.getElementById('ttSection').value,
      dayOfWeek: document.getElementById('ttDay').value,
      periodId: document.getElementById('ttPeriod').value,
      subjectId: document.getElementById('ttSubject').value,
      teacherId: document.getElementById('ttTeacher').value,
      roomNumber: document.getElementById('ttRoom').value.trim(),
      isPublished: document.getElementById('ttPublished').checked,
    });
    const res = await ui.apiRequest('/timetable', { method: 'POST', body: JSON.stringify(payload) });
    if (!res.ok) {
      ui.showAlert('pageAlert', 'danger', res.data.message || 'Conflict or validation error.');
      return;
    }
    ui.showToast('Timetable slot saved!', 'success');
    await loadAll();
  });

  ui.mountSuperAdminSchoolBar(ui.user, loadAll);
  await loadAll();
})();
