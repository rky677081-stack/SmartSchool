(async function () {
  'use strict';
  const ui = await window.PortalUI.initParentPortal('attendance');
  if (!ui) return;

  async function load(child) {
    if (!child) { document.getElementById('attMount').innerHTML = ''; return; }
    const res = await ui.apiRequest(`/parent-portal/children/${child.id}/attendance`);
    if (!res.ok) return ui.showAlert('pageAlert', 'danger', res.data.message || 'Access denied.');
    document.getElementById('attMount').innerHTML = window.PortalUI.renderAttendanceHtml(res.data.data);
  }

  ui.mountChildSelector(load);
  await load(ui.getActiveChild());
})();
