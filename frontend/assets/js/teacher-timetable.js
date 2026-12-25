(async function () {
  'use strict';
  const ui = await window.Part10UI.initPage('timetable', 'teacher', {
    allowedRoles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'],
    redirectUrl: 'timetable.html',
  });
  if (!ui) return;
  const esc = ui.escapeHtml;
  const DAYS = window.Part10UI.DAYS;

  function renderMatrix(entries, periods) {
    const wrap = document.getElementById('teacherTtWrap');
    if (!periods.length) {
      wrap.innerHTML = '<div class="empty-state">No active periods configured yet.</div>';
      return;
    }
    const activeDays = DAYS.filter((d) =>
      periods.some((p) => !Array.isArray(p.workingDays) || p.workingDays.includes(d))
    );
    const map = new Map();
    entries.forEach((e) => {
      const pid = e.periodId && (e.periodId._id || e.periodId.id || e.periodId);
      map.set(`${e.dayOfWeek}::${pid}`, e);
    });
    const thead = `<thead><tr><th>Day / Period</th>${periods.map((p) => `<th>${esc(p.name)}<br><small style="font-weight:400;opacity:0.85;">${esc(p.startTime)}–${esc(p.endTime)}</small></th>`).join('')}</tr></thead>`;
    const tbody = `<tbody>${activeDays.map((day) => {
      const cols = periods.map((p) => {
        if (p.isBreak) return '<td class="tt-break-col">Break</td>';
        const e = map.get(`${day}::${p._id || p.id}`);
        if (!e) return '<td class="text-muted" style="text-align:center;">Free</td>';
        const cls = e.classId ? e.classId.name : '';
        const sec = e.sectionId ? e.sectionId.name : '';
        const subj = e.subjectId ? e.subjectId.name : '';
        const room = e.roomNumber ? ` • Rm ${e.roomNumber}` : '';
        return `<td><div class="tt-cell"><span class="tt-subject">${esc(subj)}</span><span class="tt-meta">${esc(cls)}-${esc(sec)}${esc(room)}</span></div></td>`;
      }).join('');
      return `<tr><th>${esc(day)}</th>${cols}</tr>`;
    }).join('')}</tbody>`;
    wrap.innerHTML = `<table class="timetable-grid">${thead}${tbody}</table>`;
  }

  async function loadSchedule(teacherId) {
    ui.showAlert('pageAlert', '', '');
    const res = await ui.apiRequest(`/timetable/teacher/${teacherId}`);
    if (!res.ok) {
      ui.showAlert('pageAlert', 'danger', res.data.message || 'Unable to load teacher timetable.');
      return;
    }
    renderMatrix(res.data.data || [], res.data.periods || []);
  }

  async function init() {
    if (ui.isTeacher) {
      document.getElementById('teacherFilterPanel').classList.add('hidden');
      await loadSchedule('me');
      return;
    }
    const tRes = await ui.apiRequest('/teachers?limit=200');
    const teachers = (tRes.data && tRes.data.data) || [];
    const sel = document.getElementById('teacherSelect');
    sel.innerHTML = '<option value="">Select Teacher</option>' + teachers.map((t) => `<option value="${t._id || t.id}">${esc(t.firstName)} ${esc(t.lastName)} (${esc(t.employeeId)})</option>`).join('');
    if (teachers.length) {
      sel.value = teachers[0]._id || teachers[0].id;
      await loadSchedule(sel.value);
    }
  }

  document.getElementById('loadTeacherTtBtn').addEventListener('click', () => {
    const id = document.getElementById('teacherSelect').value;
    if (id) loadSchedule(id);
  });
  ui.mountSuperAdminSchoolBar(ui.user, init);
  await init();
})();
