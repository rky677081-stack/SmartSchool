(async function () {
  'use strict';
  const ui = await window.Part10UI.initPage('timetable', 'periods', {
    allowedRoles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'],
    redirectUrl: 'timetable.html',
  });
  if (!ui) return;
  const esc = ui.escapeHtml;

  const daysWrap = document.getElementById('workingDaysGroup');
  daysWrap.innerHTML = window.Part10UI.DAYS.map((d) =>
    `<label><input type="checkbox" name="wday" value="${d}" ${d !== 'Sunday' ? 'checked' : ''} /> ${d.slice(0, 3)}</label>`
  ).join('');

  async function loadPeriods() {
    ui.showAlert('pageAlert', '', '');
    const res = await ui.apiRequest('/periods');
    const body = document.getElementById('periodsBody');
    if (!res.ok) {
      ui.showAlert('pageAlert', 'danger', res.data.message || 'Failed to load periods.');
      body.innerHTML = '<tr><td colspan="7" class="empty-state">Unable to load periods.</td></tr>';
      return;
    }
    const items = (res.data && res.data.data) || [];
    if (!items.length) {
      body.innerHTML = '<tr><td colspan="7" class="empty-state">No periods created yet. Add Period 1 above.</td></tr>';
      return;
    }
    body.innerHTML = items.map((p) => `
      <tr>
        <td>${p.periodNumber}</td>
        <td><strong>${esc(p.name)}</strong></td>
        <td>${esc(p.startTime)} – ${esc(p.endTime)}</td>
        <td><span class="badge badge-${p.isBreak ? 'warning' : 'info'}">${p.isBreak ? 'Break' : 'Class'}</span></td>
        <td>${(p.workingDays || []).map((d) => d.slice(0, 3)).join(', ')}</td>
        <td><span class="badge badge-${ui.statusBadge(p.status)}">${esc(p.status)}</span></td>
        <td><button type="button" class="btn btn-danger btn-sm" data-del="${p._id || p.id}">Delete</button></td>
      </tr>
    `).join('');

    body.querySelectorAll('[data-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Delete this period?')) return;
        const dr = await ui.apiRequest(`/periods/${btn.dataset.del}`, { method: 'DELETE' });
        if (!dr.ok) return ui.showAlert('pageAlert', 'danger', dr.data.message || 'Delete failed.');
        ui.showToast('Period deleted.', 'success');
        await loadPeriods();
      });
    });
  }

  document.getElementById('periodForm').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const workingDays = Array.from(document.querySelectorAll('input[name="wday"]:checked')).map((el) => el.value);
    const payload = ui.withSchoolBody({
      name: document.getElementById('pName').value.trim(),
      periodNumber: Number(document.getElementById('pNumber').value),
      startTime: document.getElementById('pStart').value,
      endTime: document.getElementById('pEnd').value,
      isBreak: document.getElementById('pIsBreak').checked,
      workingDays,
    });
    const res = await ui.apiRequest('/periods', { method: 'POST', body: JSON.stringify(payload) });
    if (!res.ok) return ui.showAlert('pageAlert', 'danger', res.data.message || 'Failed to create period.');
    ui.showToast('Period created!', 'success');
    ev.target.reset();
    document.querySelectorAll('input[name="wday"]').forEach((cb) => { cb.checked = cb.value !== 'Sunday'; });
    await loadPeriods();
  });

  ui.mountSuperAdminSchoolBar(ui.user, loadPeriods);
  await loadPeriods();
})();
