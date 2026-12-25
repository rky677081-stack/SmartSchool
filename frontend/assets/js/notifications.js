(async function () {
  'use strict';
  const ui = await window.Part10UI.initPage('notifications', 'inbox');
  if (!ui) return;
  const esc = ui.escapeHtml;

  async function refreshUnread() {
    const r = await ui.apiRequest('/notifications/unread-count');
    if (r.ok && r.data.data) {
      document.getElementById('unreadBadge').textContent = `${r.data.data.unreadCount} unread`;
    }
  }

  async function loadNotifications() {
    ui.showAlert('pageAlert', '', '');
    const qs = new URLSearchParams({ limit: 50 });
    const q = document.getElementById('notifSearch').value.trim();
    const tp = document.getElementById('notifTypeFilter').value;
    if (q) qs.set('search', q);
    if (tp) qs.set('notificationType', tp);
    if (document.getElementById('unreadOnlyCb').checked) qs.set('unreadOnly', 'true');

    const [res] = await Promise.all([ui.apiRequest(`/notifications?${qs.toString()}`), refreshUnread()]);
    const wrap = document.getElementById('notifFeedWrap');
    if (!res.ok) {
      ui.showAlert('pageAlert', 'danger', res.data.message || 'Failed to load notifications.');
      wrap.innerHTML = '<div class="panel-card"><div class="empty-state">Unable to load notifications.</div></div>';
      return;
    }

    const items = (res.data && res.data.data) || [];
    if (!items.length) {
      wrap.innerHTML = '<div class="panel-card"><div class="empty-state">You are all caught up — no notifications found.</div></div>';
      return;
    }

    wrap.innerHTML = items.map((n) => {
      const id = n._id || n.id;
      return `
        <article class="notif-card ${n.isRead ? '' : 'is-unread'}">
          <div>
            <h3 class="notif-card-title">${esc(n.title)} ${n.isRead ? '' : '<span class="badge badge-info">New</span>'}</h3>
            <p class="notif-card-msg">${esc(n.message)}</p>
            <div class="notif-card-meta">
              <span class="badge badge-neutral">${esc(n.notificationType)}</span>
              <span>Published: ${ui.fmtDate(n.publishedAt)}</span>
              ${n.expiresAt ? `<span>Expires: ${ui.fmtDate(n.expiresAt)}</span>` : ''}
            </div>
          </div>
          <div>
            ${n.isRead ? '<span class="text-muted" style="font-size:0.78rem;">Read</span>' : `<button type="button" class="btn btn-primary btn-sm" data-read="${id}">Mark Read</button>`}
          </div>
        </article>
      `;
    }).join('');

    wrap.querySelectorAll('[data-read]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const r = await ui.apiRequest(`/notifications/${btn.dataset.read}/read`, { method: 'PATCH' });
        if (!r.ok) return ui.showToast(r.data.message || 'Failed.', 'error');
        await loadNotifications();
      });
    });
  }

  document.getElementById('markAllReadBtn').addEventListener('click', async () => {
    const r = await ui.apiRequest('/notifications/read-all', { method: 'PATCH' });
    if (!r.ok) return ui.showAlert('pageAlert', 'danger', r.data.message || 'Failed.');
    ui.showToast('All notifications marked read.', 'success');
    await loadNotifications();
  });

  document.getElementById('filterNotifBtn').addEventListener('click', loadNotifications);
  ui.mountSuperAdminSchoolBar(ui.user, loadNotifications);
  await loadNotifications();
})();
