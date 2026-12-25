/**
 * Academic Sessions Management (academic-sessions.js)
 */
(function () {
  'use strict';

  const { config, escapeHtml, formatShortDate, openModal, closeModal } = window.SmartSchool;
  const { initAcademicPage } = window.AcademicUI;

  document.addEventListener('DOMContentLoaded', async () => {
    const ctx = await initAcademicPage('sessions');
    if (!ctx) return;

    const { user, canManage, apiRequest, showPageAlert, buildSchoolIdFieldHtml, showToast } = ctx;
    if (canManage) document.getElementById('addSessionBtn').classList.remove('hidden');

    function statusBadge(status) {
      return status === 'active' ? 'success' : status === 'upcoming' ? 'info' : 'neutral';
    }

    async function loadSessions() {
      const tbody = document.getElementById('sessionsTableBody');
      const res = await apiRequest(`${config.ENDPOINTS.ACADEMIC_SESSIONS}?limit=50`);
      if (!res.ok) {
        showPageAlert('pageAlert', 'danger', res.data.message || 'Unable to load academic sessions.');
        tbody.innerHTML = '<tr><td colspan="6" class="empty-state">Unable to load sessions.</td></tr>';
        return;
      }

      const sessions = res.data.sessions || [];
      if (!sessions.length) {
        tbody.innerHTML = '<tr><td colspan="6" class="empty-state">No academic sessions created yet.</td></tr>';
        return;
      }

      tbody.innerHTML = sessions
        .map((s) => {
          const id = s.id || s._id;
          const actions = canManage
            ? `
              ${!s.isCurrent && s.status !== 'completed' ? `<button type="button" class="btn btn-secondary btn-sm" data-activate="${escapeHtml(id)}">Activate</button>` : ''}
              ${s.status !== 'completed' ? `<button type="button" class="btn btn-ghost btn-sm text-danger" data-close="${escapeHtml(id)}" data-name="${escapeHtml(s.name)}">Close</button>` : '<span class="text-muted" style="font-size:0.78rem;">Closed</span>'}
            `
            : '<span class="text-muted" style="font-size:0.78rem;">View only</span>';

          return `
            <tr>
              <td><strong>${escapeHtml(s.name)}</strong></td>
              <td>${escapeHtml(formatShortDate(s.startDate))}</td>
              <td>${escapeHtml(formatShortDate(s.endDate))}</td>
              <td><span class="badge badge-${statusBadge(s.status)}">${escapeHtml(s.status)}</span></td>
              <td>${s.isCurrent ? '<span class="badge badge-primary">Current</span>' : '—'}</td>
              <td><div class="table-actions">${actions}</div></td>
            </tr>
          `;
        })
        .join('');

      tbody.querySelectorAll('[data-activate]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const r = await apiRequest(`${config.ENDPOINTS.ACADEMIC_SESSIONS}/${encodeURIComponent(btn.dataset.activate)}/activate`, { method: 'PATCH' });
          if (!r.ok) return showToast('Activation Failed', r.data.message || 'Unable to activate.', 'danger');
          showToast('Activated', r.data.message, 'success');
          loadSessions();
        });
      });

      tbody.querySelectorAll('[data-close]').forEach((btn) => {
        btn.addEventListener('click', () => {
          openModal({
            title: 'Close Academic Session?',
            bodyHtml: `<p>Mark session <strong>${escapeHtml(btn.dataset.name)}</strong> as completed? Completed sessions cannot be re-activated.</p>`,
            actions: [
              { label: 'Cancel', variant: 'secondary' },
              {
                label: 'Close Session',
                variant: 'danger',
                onClick: async () => {
                  const r = await apiRequest(`${config.ENDPOINTS.ACADEMIC_SESSIONS}/${encodeURIComponent(btn.dataset.close)}/close`, { method: 'PATCH' });
                  closeModal();
                  if (!r.ok) return showToast('Failed', r.data.message || 'Unable to close.', 'danger');
                  showToast('Closed', r.data.message, 'success');
                  loadSessions();
                },
              },
            ],
          });
        });
      });
    }

    document.getElementById('addSessionBtn').addEventListener('click', () => {
      openModal({
        title: 'Create Academic Session',
        bodyHtml: `
          <div id="sessionFeedback"></div>
          ${buildSchoolIdFieldHtml(user)}
          <div class="field mb-2"><label for="sessionName">Session Name <span class="req">*</span></label><input type="text" id="sessionName" class="field-input" placeholder="2026-2027" /></div>
          <div class="form-grid-2">
            <div class="field"><label for="sessionStart">Start Date <span class="req">*</span></label><input type="date" id="sessionStart" class="field-input" /></div>
            <div class="field"><label for="sessionEnd">End Date <span class="req">*</span></label><input type="date" id="sessionEnd" class="field-input" /></div>
          </div>
          <div class="field mt-2"><label for="sessionStatus">Initial Status</label><select id="sessionStatus" class="field-select"><option value="upcoming">Upcoming</option><option value="active">Active</option></select></div>
        `,
        actions: [
          { label: 'Cancel', variant: 'secondary' },
          {
            label: 'Create Session',
            variant: 'primary',
            onClick: async () => {
              const payload = {
                name: document.getElementById('sessionName').value.trim(),
                startDate: document.getElementById('sessionStart').value,
                endDate: document.getElementById('sessionEnd').value,
                status: document.getElementById('sessionStatus').value,
              };
              const sidEl = document.getElementById('modalSchoolId');
              if (sidEl) payload.schoolId = sidEl.value.trim();

              const res = await apiRequest(config.ENDPOINTS.ACADEMIC_SESSIONS, { method: 'POST', body: JSON.stringify(payload) });
              if (!res.ok) {
                document.getElementById('sessionFeedback').innerHTML = `<div class="alert alert-danger mb-2">${escapeHtml(res.data.message || 'Create failed.')}</div>`;
                return;
              }
              closeModal();
              showToast('Session Created', res.data.message, 'success');
              loadSessions();
            },
          },
        ],
      });
    });

    loadSessions();
  });
})();
