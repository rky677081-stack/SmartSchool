(async function () {
  'use strict';
  const ui = await window.Part10UI.initPage('notifications', 'create', {
    allowedRoles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'],
    redirectUrl: 'notifications.html',
  });
  if (!ui) return;
  const esc = ui.escapeHtml;

  if (ui.isTeacher) {
    document.getElementById('roleAdminWrap').classList.add('hidden');
  }

  async function loadTargets() {
    const [clsR, secR] = await Promise.all([
      ui.apiRequest('/classes?limit=100'),
      ui.apiRequest('/sections?limit=200'),
    ]);
    const classes = (clsR.data && clsR.data.data) || [];
    const sections = (secR.data && secR.data.data) || [];
    document.getElementById('anClasses').innerHTML = classes.map((c) => `<option value="${c._id || c.id}">${esc(c.name)}</option>`).join('');
    document.getElementById('anSections').innerHTML = sections.map((s) => `<option value="${s._id || s.id}">${esc(s.name)} (${s.classId ? esc(s.classId.name || '') : ''})</option>`).join('');
  }

  document.getElementById('annForm').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    ui.showAlert('pageAlert', '', '');
    const targetRoles = Array.from(document.querySelectorAll('input[name="tRole"]:checked')).map((el) => el.value);
    const targetClassIds = Array.from(document.getElementById('anClasses').selectedOptions).map((o) => o.value);
    const targetSectionIds = Array.from(document.getElementById('anSections').selectedOptions).map((o) => o.value);
    const pub = document.getElementById('anPublish').value;
    const exp = document.getElementById('anExpire').value;

    const payload = ui.withSchoolBody({
      title: document.getElementById('anTitle').value.trim(),
      message: document.getElementById('anMessage').value.trim(),
      notificationType: document.getElementById('anType').value,
      targetRoles,
      targetClassIds,
      targetSectionIds,
      ...(pub ? { publishedAt: pub } : {}),
      ...(exp ? { expiresAt: exp } : {}),
    });

    const res = await ui.apiRequest('/notifications', { method: 'POST', body: JSON.stringify(payload) });
    if (!res.ok) return ui.showAlert('pageAlert', 'danger', res.data.message || 'Failed to publish announcement.');
    ui.showToast('Announcement published!', 'success');
    setTimeout(() => { window.location.href = 'announcements.html'; }, 500);
  });

  ui.mountSuperAdminSchoolBar(ui.user, loadTargets);
  await loadTargets();
})();
