(async function () {
  'use strict';
  const ui = await window.PortalUI.initStudentPortal('attendance');
  if (!ui) return;

  async function load() {
    const qs = new URLSearchParams();
    const s = document.getElementById('attStart').value;
    const e = document.getElementById('attEnd').value;
    if (s) qs.set('startDate', s);
    if (e) qs.set('endDate', e);
    const res = await ui.apiRequest(`/student-portal/attendance?${qs.toString()}`);
    if (!res.ok) return ui.showAlert('pageAlert', 'danger', res.data.message || 'Failed to load attendance.');
    document.getElementById('attMount').innerHTML = window.PortalUI.renderAttendanceHtml(res.data.data);
  }

  document.getElementById('attFilterBtn').addEventListener('click', load);
  await load();
})();
