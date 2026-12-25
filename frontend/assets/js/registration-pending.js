(function () {
  'use strict';
  const { config, escapeHtml } = window.SmartSchool;
  const apiBase = config.API_BASE_URL;

  async function checkStatus(email) {
    const out = document.getElementById('statusResult');
    out.innerHTML = '<div class="alert alert-info"><div>Checking registration status...</div></div>';
    try {
      const res = await fetch(`${apiBase}/auth/registration-status?email=${encodeURIComponent(email)}`, {
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        out.innerHTML = `<div class="alert alert-danger"><div>${escapeHtml(json.message || 'Unable to check status.')}</div></div>`;
        return;
      }
      const d = json.data;
      const variant = d.status === 'APPROVED' || d.status === 'ACTIVE'
        ? 'success'
        : d.status === 'REJECTED' || d.status === 'SUSPENDED'
          ? 'danger'
          : 'warning';
      out.innerHTML = `
        <div class="alert alert-${variant}" style="text-align:left;">
          <div>
            <strong>Status: ${escapeHtml(d.status)}</strong>${d.registrationType ? ` (${escapeHtml(d.registrationType)})` : ''}<br/>
            ${escapeHtml(d.message)}
          </div>
        </div>
      `;
    } catch {
      out.innerHTML = '<div class="alert alert-danger"><div>Could not reach SmartSchool API.</div></div>';
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const params = new URLSearchParams(window.location.search);
    const email = params.get('email') || '';
    const input = document.getElementById('statusEmail');
    if (email) {
      input.value = email;
      checkStatus(email);
    }

    document.getElementById('checkStatusForm').addEventListener('submit', (ev) => {
      ev.preventDefault();
      if (input.value.trim()) checkStatus(input.value.trim().toLowerCase());
    });
  });
})();
