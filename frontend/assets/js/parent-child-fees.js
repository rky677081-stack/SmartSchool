(async function () {
  'use strict';
  const ui = await window.PortalUI.initParentPortal('fees');
  if (!ui) return;

  async function load(child) {
    if (!child) { document.getElementById('feesMount').innerHTML = ''; return; }
    const res = await ui.apiRequest(`/parent-portal/children/${child.id}/fees`);
    if (!res.ok) return ui.showAlert('pageAlert', 'danger', res.data.message || 'Access denied.');
    document.getElementById('feesMount').innerHTML = window.PortalUI.renderFeesHtml(res.data.data);
  }

  ui.mountChildSelector(load);
  await load(ui.getActiveChild());
})();
