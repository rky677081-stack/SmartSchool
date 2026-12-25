(async function () {
  'use strict';
  const ui = await window.Part10UI.initPage('assignments', 'create', {
    allowedRoles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'],
    redirectUrl: 'assignments.html',
  });
  if (!ui) return;
  const esc = ui.escapeHtml;
  let allSections = [];

  if (ui.isTeacher) document.getElementById('teacherWrap').classList.add('hidden');

  async function loadOptions() {
    const reqs = [
      ui.apiRequest('/academic-sessions?limit=50'),
      ui.apiRequest('/classes?limit=100'),
      ui.apiRequest('/sections?limit=200'),
      ui.apiRequest('/subjects?limit=200'),
    ];
    if (!ui.isTeacher) reqs.push(ui.apiRequest('/teachers?limit=200'));
    const [sessR, clsR, secR, subR, tchR] = await Promise.all(reqs);

    const sessions = (sessR.data && sessR.data.data) || [];
    const classes = (clsR.data && clsR.data.data) || [];
    allSections = (secR.data && secR.data.data) || [];
    const subjects = (subR.data && subR.data.data) || [];
    const teachers = (tchR && tchR.data && tchR.data.data) || [];

    document.getElementById('aSession').innerHTML = sessions.map((s) => `<option value="${s._id || s.id}" ${s.isCurrent ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
    document.getElementById('aClass').innerHTML = classes.map((c) => `<option value="${c._id || c.id}">${esc(c.name)}</option>`).join('');
    document.getElementById('aSubject').innerHTML = subjects.map((s) => `<option value="${s._id || s.id}">${esc(s.name)} (${esc(s.code)})</option>`).join('');
    if (!ui.isTeacher) {
      document.getElementById('aTeacher').innerHTML = teachers.map((t) => `<option value="${t._id || t.id}">${esc(t.firstName)} ${esc(t.lastName)}</option>`).join('');
    }

    const syncSec = () => {
      const cid = document.getElementById('aClass').value;
      const filtered = allSections.filter((s) => String(s.classId && (s.classId._id || s.classId)) === cid);
      document.getElementById('aSection').innerHTML = '<option value="">All Sections</option>' + filtered.map((s) => `<option value="${s._id || s.id}">${esc(s.name)}</option>`).join('');
    };
    document.getElementById('aClass').onchange = syncSec;
    syncSec();
  }

  document.getElementById('assignmentForm').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    ui.showAlert('pageAlert', '', '');
    const fd = new FormData();
    fd.append('title', document.getElementById('aTitle').value.trim());
    fd.append('description', document.getElementById('aDesc').value.trim());
    fd.append('academicSessionId', document.getElementById('aSession').value);
    fd.append('classId', document.getElementById('aClass').value);
    const sec = document.getElementById('aSection').value;
    if (sec) fd.append('sectionId', sec);
    fd.append('subjectId', document.getElementById('aSubject').value);
    if (!ui.isTeacher && document.getElementById('aTeacher').value) {
      fd.append('teacherId', document.getElementById('aTeacher').value);
    }
    fd.append('dueDate', document.getElementById('aDueDate').value);
    fd.append('maximumMarks', document.getElementById('aMaxMarks').value);
    fd.append('status', document.getElementById('aStatus').value);
    if (ui.user.role === 'SUPER_ADMIN' && ui.getSelectedSchoolId()) {
      fd.append('schoolId', ui.getSelectedSchoolId());
    }
    const files = document.getElementById('aFiles').files;
    for (let i = 0; i < files.length; i += 1) {
      fd.append('attachments', files[i]);
    }

    const res = await ui.apiRequest('/assignments', { method: 'POST', body: fd });
    if (!res.ok) return ui.showAlert('pageAlert', 'danger', res.data.message || 'Failed to create assignment.');
    ui.showToast('Assignment created successfully!', 'success');
    setTimeout(() => { window.location.href = 'assignments.html'; }, 500);
  });

  ui.mountSuperAdminSchoolBar(ui.user, loadOptions);
  await loadOptions();
})();
