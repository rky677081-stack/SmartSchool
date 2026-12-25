(async function () {
  'use strict';
  const ui = await window.PortalUI.initParentPortal('timetable');
  if (!ui) return;

  async function load(child) {
    if (!child) { document.getElementById('ttMount').innerHTML = ''; return; }
    const res = await ui.apiRequest(`/parent-portal/children/${child.id}/timetable`);
    if (!res.ok) return ui.showAlert('pageAlert', 'danger', res.data.message || 'Access denied.');
    window.PortalUI.renderTimetableMatrix(
      document.getElementById('ttMount'),
      res.data.data.entries,
      res.data.data.periods
    );
  }

  ui.mountChildSelector(load);
  await load(ui.getActiveChild());
})();
