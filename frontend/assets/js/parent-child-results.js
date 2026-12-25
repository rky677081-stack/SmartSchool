(async function () {
  'use strict';
  const ui = await window.PortalUI.initParentPortal('results');
  if (!ui) return;

  async function load(child) {
    if (!child) { document.getElementById('resultsMount').innerHTML = ''; return; }
    const res = await ui.apiRequest(`/parent-portal/children/${child.id}/results`);
    if (!res.ok) return ui.showAlert('pageAlert', 'danger', res.data.message || 'Access denied.');
    const mount = document.getElementById('resultsMount');
    mount.innerHTML = window.PortalUI.renderResultsHtml(
      res.data.data.examinations || [],
      `/parent-portal/children/${child.id}/report-card/`
    );
    mount.querySelectorAll('[data-pdf]').forEach((btn) => {
      btn.addEventListener('click', () => ui.downloadAuthFile(btn.dataset.pdf, btn.dataset.fn));
    });
  }

  ui.mountChildSelector(load);
  await load(ui.getActiveChild());
})();
