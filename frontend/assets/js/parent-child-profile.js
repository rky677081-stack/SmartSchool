(async function () {
  'use strict';
  const ui = await window.PortalUI.initParentPortal('profile');
  if (!ui) return;

  async function load(child) {
    if (!child) { document.getElementById('profileMount').innerHTML = ''; return; }
    const res = await ui.apiRequest(`/parent-portal/children/${child.id}/profile`);
    if (!res.ok) return ui.showAlert('pageAlert', 'danger', res.data.message || 'Access denied.');
    window.PortalUI.renderProfileSections(document.getElementById('profileMount'), res.data.data);
  }

  ui.mountChildSelector(load);
  await load(ui.getActiveChild());
})();
