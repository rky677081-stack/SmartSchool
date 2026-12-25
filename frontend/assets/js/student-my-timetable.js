(async function () {
  'use strict';
  const ui = await window.PortalUI.initStudentPortal('timetable');
  if (!ui) return;
  const res = await ui.apiRequest('/student-portal/timetable');
  if (!res.ok) return ui.showAlert('pageAlert', 'danger', res.data.message || 'Failed to load timetable.');
  window.PortalUI.renderTimetableMatrix(
    document.getElementById('ttMount'),
    res.data.data.entries,
    res.data.data.periods
  );
})();
