(async function () {
  'use strict';
  const ui = await window.PortalUI.initStudentPortal('results');
  if (!ui) return;

  const res = await ui.apiRequest('/student-portal/results');
  if (!res.ok) return ui.showAlert('pageAlert', 'danger', res.data.message || 'Failed to load results.');

  const mount = document.getElementById('resultsMount');
  mount.innerHTML = window.PortalUI.renderResultsHtml(res.data.data.examinations || [], '/student-portal/report-card/');
  mount.querySelectorAll('[data-pdf]').forEach((btn) => {
    btn.addEventListener('click', () => ui.downloadAuthFile(btn.dataset.pdf, btn.dataset.fn));
  });
})();
