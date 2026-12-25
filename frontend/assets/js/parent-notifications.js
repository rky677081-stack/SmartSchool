(async function () {
  'use strict';
  const ui = await window.PortalUI.initParentPortal('notifications', { needsChild: false });
  if (!ui) return;

  async function load() {
    const res = await ui.apiRequest('/parent-portal/notifications');
    if (!res.ok) return ui.showAlert('pageAlert', 'danger', res.data.message || 'Failed to load notifications.');
    document.getElementById('unreadBadge').textContent = `${res.data.data.unreadCount || 0} unread`;
    window.PortalUI.renderNotificationsFeed(document.getElementById('notifMount'), res.data.data, ui.apiRequest, load);
  }

  document.getElementById('markAllBtn').addEventListener('click', async () => {
    await ui.apiRequest('/notifications/read-all', { method: 'PATCH' });
    await load();
  });

  await load();
})();
