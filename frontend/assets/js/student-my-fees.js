(async function () {
  'use strict';
  const ui = await window.PortalUI.initStudentPortal('fees');
  if (!ui) return;
  const res = await ui.apiRequest('/student-portal/fees');
  if (!res.ok) return ui.showAlert('pageAlert', 'danger', res.data.message || 'Failed to load fees.');
  document.getElementById('feesMount').innerHTML = window.PortalUI.renderFeesHtml(res.data.data);
})();
