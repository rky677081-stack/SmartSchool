(async function () {
  'use strict';
  const ui = await window.PortalUI.initStudentPortal('library');
  if (!ui) return;
  const res = await ui.apiRequest('/student-portal/library');
  if (!res.ok) return ui.showAlert('pageAlert', 'danger', res.data.message || 'Failed to load library history.');
  document.getElementById('libMount').innerHTML = window.PortalUI.renderLibraryHtml(res.data.data);
})();
