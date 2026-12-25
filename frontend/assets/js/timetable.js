(async function () {
  'use strict';
  const ui = await window.Part10UI.initPage('timetable', 'view');
  if (!ui) return;

  const esc = ui.escapeHtml;
  const DAYS = window.Part10UI.DAYS;
  let currentEntries = [];
  let currentPeriods = [];

  function renderMatrix(entries, periods) {
    currentEntries = entries || [];
    currentPeriods = periods || [];
    const wrap = document.getElementById('timetableContainer');

    if (!currentPeriods.length) {
      wrap.innerHTML = '<div class="empty-state">No active periods configured yet. Admins can add periods in "Periods & Days".</div>';
      return;
    }

    const activeDays = DAYS.filter((d) =>
      currentPeriods.some((p) => !Array.isArray(p.workingDays) || p.workingDays.includes(d))
    );
    const cellMap = new Map();
    currentEntries.forEach((e) => {
      const pId = e.periodId && (e.periodId._id || e.periodId.id || e.periodId);
      cellMap.set(`${e.dayOfWeek}::${pId}`, e);
    });

    const thead = `<thead><tr><th>Day / Period</th>${currentPeriods
      .map((p) => `<th>${esc(p.name)}<br><small style="font-weight:400;opacity:0.85;">${esc(p.startTime)}–${esc(p.endTime)}</small></th>`)
      .join('')}</tr></thead>`;

    const tbody = `<tbody>${activeDays
      .map((day) => {
        const cols = currentPeriods.map((p) => {
          if (p.isBreak) return `<td class="tt-break-col">Break</td>`;
          const entry = cellMap.get(`${day}::${p._id || p.id}`);
          if (!entry) return `<td class="text-muted" style="text-align:center;">—</td>`;
          const subj = entry.subjectId ? entry.subjectId.name : 'Subject';
          const teacher = entry.teacherId ? `${entry.teacherId.firstName} ${entry.teacherId.lastName}` : '';
          const room = entry.roomNumber ? ` • Room ${entry.roomNumber}` : '';
          return `<td><div class="tt-cell"><span class="tt-subject">${esc(subj)}</span><span class="tt-meta">${esc(teacher)}${esc(room)}</span></div></td>`;
        }).join('');
        return `<tr><th>${esc(day)}</th>${cols}</tr>`;
      })
      .join('')}</tbody>`;

    wrap.innerHTML = `<table class="timetable-grid">${thead}${tbody}</table>`;
  }

  async function loadFiltersAndData() {
    ui.showAlert('pageAlert', '', '');
    if (ui.isStudent || ui.isParent) {
      document.getElementById('ttFilters').classList.add('hidden');
      const res = await ui.apiRequest('/timetable/student/me');
      if (!res.ok) {
        ui.showAlert('pageAlert', 'danger', res.data.message || 'Unable to load timetable.');
        return;
      }
      if (res.data.student) {
        document.getElementById('ttHeading').textContent = `Weekly Schedule — ${res.data.student.fullName} (${res.data.student.classId || ''} ${res.data.student.sectionId || ''})`;
      }
      renderMatrix(res.data.data || [], res.data.periods || []);
      return;
    }

    const [sessRes, clsRes, secRes] = await Promise.all([
      ui.apiRequest('/academic-sessions?limit=50'),
      ui.apiRequest('/classes?limit=100'),
      ui.apiRequest('/sections?limit=200'),
    ]);

    const sessSel = document.getElementById('sessionFilter');
    const clsSel = document.getElementById('classFilter');
    const secSel = document.getElementById('sectionFilter');
    const sessions = (sessRes.data && sessRes.data.data) || [];
    const classes = (clsRes.data && clsRes.data.data) || [];
    const sections = (secRes.data && secRes.data.data) || [];

    sessSel.innerHTML = '<option value="">All Sessions</option>' + sessions.map((s) => `<option value="${s._id || s.id}" ${s.isCurrent ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
    clsSel.innerHTML = '<option value="">Select Class</option>' + classes.map((c) => `<option value="${c._id || c.id}">${esc(c.name)}</option>`).join('');

    const syncSections = () => {
      const cid = clsSel.value;
      const filtered = cid ? sections.filter((s) => String(s.classId && (s.classId._id || s.classId)) === cid) : sections;
      secSel.innerHTML = '<option value="">All Sections</option>' + filtered.map((s) => `<option value="${s._id || s.id}">${esc(s.name)}</option>`).join('');
    };
    clsSel.onchange = syncSections;
    syncSections();

    if (classes.length) {
      clsSel.value = classes[0]._id || classes[0].id;
      syncSections();
      await loadClassTimetable();
    }
  }

  async function loadClassTimetable() {
    const classId = document.getElementById('classFilter').value;
    if (!classId) {
      document.getElementById('timetableContainer').innerHTML = '<div class="empty-state">Select a class to view its timetable.</div>';
      return;
    }
    const qs = new URLSearchParams();
    const sec = document.getElementById('sectionFilter').value;
    const sess = document.getElementById('sessionFilter').value;
    if (sec) qs.set('sectionId', sec);
    if (sess) qs.set('academicSessionId', sess);

    document.getElementById('timetableContainer').innerHTML = '<div class="empty-state">Loading schedule...</div>';
    const res = await ui.apiRequest(`/timetable/class/${classId}?${qs.toString()}`);
    if (!res.ok) {
      ui.showAlert('pageAlert', 'danger', res.data.message || 'Failed to load timetable.');
      document.getElementById('timetableContainer').innerHTML = '<div class="empty-state">Unable to load timetable.</div>';
      return;
    }
    renderMatrix(res.data.data || [], res.data.periods || []);
  }

  function exportCsv() {
    if (!currentEntries.length) {
      ui.showToast('No timetable entries to export.', 'warning');
      return;
    }
    const rows = [['Day', 'Period', 'Start', 'End', 'Subject', 'Teacher', 'Room']];
    currentEntries.forEach((e) => {
      rows.push([
        e.dayOfWeek,
        e.periodId ? e.periodId.name : '',
        e.periodId ? e.periodId.startTime : '',
        e.periodId ? e.periodId.endTime : '',
        e.subjectId ? e.subjectId.name : '',
        e.teacherId ? `${e.teacherId.firstName} ${e.teacherId.lastName}` : '',
        e.roomNumber || '',
      ]);
    });
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'smartschool_timetable.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  document.getElementById('loadTtBtn').addEventListener('click', loadClassTimetable);
  document.getElementById('exportCsvBtn').addEventListener('click', exportCsv);
  ui.mountSuperAdminSchoolBar(ui.user, loadFiltersAndData);
  await loadFiltersAndData();
})();
