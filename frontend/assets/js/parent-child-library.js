(async function () {
  'use strict';
  const ui = await window.PortalUI.initParentPortal('library');
  if (!ui) return;

  async function load(child) {
    if (!child) { document.getElementById('libMount').innerHTML = ''; return; }
    const res = await ui.apiRequest(`/parent-portal/children/${child.id}/library`);
    if (!res.ok) return ui.showAlert('pageAlert', 'danger', res.data.message || 'Access denied.');
    document.getElementById('libMount').innerHTML = window.PortalUI.renderLibraryHtml(res.data.data);
  }

  ui.mountChildSelector(load);
  await load(ui.getActiveChild());
})();
