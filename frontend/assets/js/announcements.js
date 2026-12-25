(async function () {
  'use strict';
  const ui = await window.Part10UI.initPage('notifications', 'announcements', {
    allowedRoles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'],
    redirectUrl: 'notifications.html',
  });
  if (!ui) return;
  const esc = ui.escapeHtml;

  async function loadAnnouncements() {
    ui.showAlert('pageAlert', '', '');
    const res = await ui.apiRequest(`/notifications?limit=100${ui.isAdmin ? '&manage=true' : ''}`);
    const body = document.getElementById('annBody');
    if (!res.ok) {
      ui.showAlert('pageAlert', 'danger', res.data.message || 'Failed to load announcements.');
      return;
    }
    const items = (res.data && res.data.data) || [];
    if (!items.length) {
      body.innerHTML = '<tr><td colspan="7" class="empty-state">No announcements created yet.</td></tr>';
      return;
    }
    body.innerHTML = items.map((n) => {
      const id = n._id || n.id;
      return `
        <tr>
          <td><strong>${esc(n.title)}</strong></td>
          <td>${esc(n.notificationType)}</td>
          <td>${(n.targetRoles || []).map((r) => `<span class="badge badge-neutral" style="margin:1px;">${esc(r)}</span>`).join('') || 'Individual'}</td>
          <td>${ui.fmtDate(n.publishedAt)}<br><small class="text-muted">${n.expiresAt ? `Exp: ${ui.fmtDate(n.expiresAt)}` : 'No expiry'}</small></td>
          <td>${n.readCount !== undefined ? n.readCount : (n.isRead ? 'Read' : 'Unread')}</td>
          <td><span class="badge badge-${ui.statusBadge(n.status)}">${esc(n.status)}</span></td>
          <td>${ui.isAdmin && n.status === 'active' ? `<button type="button" class="btn btn-danger btn-sm" data-deact="${id}">Deactivate</button>` : '—'}</td>
        </tr>
      `;
    }).join('');

    body.querySelectorAll('[data-deact]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Deactivate this announcement?')) return;
        const r = await ui.apiRequest(`/notifications/${btn.dataset.deact}`, { method: 'DELETE' });
        if (!r.ok) return ui.showAlert('pageAlert', 'danger', r.data.message || 'Failed.');
        ui.showToast('Announcement deactivated.', 'success');
        await loadAnnouncements();
      });
    });
  }

  ui.mountSuperAdminSchoolBar(ui.user, loadAnnouncements);
  await loadAnnouncements();
})();
