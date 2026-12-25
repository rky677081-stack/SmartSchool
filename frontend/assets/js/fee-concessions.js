(function () {
  'use strict';
  const { config, escapeHtml, openModal, closeModal } = window.SmartSchool;
  const { initFeesPage } = window.FeesUI;

  document.addEventListener('DOMContentLoaded', async () => {
    const ctx = await initFeesPage('concessions', { adminOnly: true });
    if (!ctx) return;
    const { user, apiRequest, withSchoolBody, mountSuperAdminSchoolBar, fmtMoney, feeStatusBadge, showAlert, showToast } = ctx;

    async function loadConcessions() {
      showAlert('pageAlert', '', '');
      const res = await apiRequest(`${config.ENDPOINTS.FEE_CONCESSIONS}?limit=100`);
      const tbody = document.getElementById('concessionsTableBody');
      if (!res.ok) return showAlert('pageAlert', 'warning', res.data.message || 'Unable to load concessions.');
      const items = res.data.concessions || [];
      if (!items.length) {
        tbody.innerHTML = '<tr><td colspan="7" class="empty-state">No concessions recorded yet.</td></tr>';
        return;
      }

      tbody.innerHTML = items.map((c) => `
        <tr>
          <td><strong>${escapeHtml(c.studentId ? `${c.studentId.firstName} ${c.studentId.lastName}` : '—')}</strong></td>
          <td>${escapeHtml(c.concessionType)}</td>
          <td>${c.concessionType === 'percentage' ? `${c.requestedValue}%` : fmtMoney(c.requestedValue)}</td>
          <td>${c.approvedAmount ? fmtMoney(c.approvedAmount) : '—'}</td>
          <td>${escapeHtml(c.reason)}</td>
          <td><span class="badge badge-${feeStatusBadge(c.status)}">${escapeHtml(c.status)}</span></td>
          <td>${c.status === 'pending'
            ? `<div class="table-actions"><button type="button" class="btn btn-primary btn-sm" data-app="${escapeHtml(c.id)}">Approve</button><button type="button" class="btn btn-danger btn-sm" data-rej="${escapeHtml(c.id)}">Reject</button></div>`
            : escapeHtml(c.reviewRemarks || '—')}</td>
        </tr>
      `).join('');

      tbody.querySelectorAll('[data-app]').forEach((btn) => btn.addEventListener('click', async () => {
        const r = await apiRequest(`${config.ENDPOINTS.FEE_CONCESSIONS}/${encodeURIComponent(btn.dataset.app)}/approve`, { method: 'PATCH', body: JSON.stringify(withSchoolBody({ reviewRemarks: 'Approved' })) });
        if (!r.ok) return showToast('Failed', r.data.message || 'Failed.', 'danger');
        showToast('Approved', r.data.message, 'success');
        loadConcessions();
      }));

      tbody.querySelectorAll('[data-rej]').forEach((btn) => btn.addEventListener('click', async () => {
        const r = await apiRequest(`${config.ENDPOINTS.FEE_CONCESSIONS}/${encodeURIComponent(btn.dataset.rej)}/reject`, { method: 'PATCH', body: JSON.stringify(withSchoolBody({ reviewRemarks: 'Rejected' })) });
        if (!r.ok) return showToast('Failed', r.data.message || 'Failed.', 'danger');
        showToast('Rejected', r.data.message, 'success');
        loadConcessions();
      }));
    }

    document.getElementById('addConcessionBtn').addEventListener('click', async () => {
      const stR = await apiRequest(`${config.ENDPOINTS.STUDENTS}?limit=100`);
      const students = (stR.ok && stR.data.students) || [];
      if (!students.length) return showToast('Setup Needed', 'Add students first.', 'warning');

      openModal({
        title: 'Create Concession Request',
        bodyHtml: `
          <div id="cnFb"></div>
          <div class="field mb-2"><label for="cnStu">Student</label><select id="cnStu" class="field-select">${students.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.fullName)} (${escapeHtml(s.admissionNumber)})</option>`).join('')}</select></div>
          <div class="form-grid-2 mb-2">
            <div class="field"><label for="cnType">Type</label><select id="cnType" class="field-select"><option value="fixed">Fixed Amount</option><option value="percentage">Percentage</option></select></div>
            <div class="field"><label for="cnVal">Requested Value</label><input type="number" id="cnVal" class="field-input" min="0.01" step="0.01" /></div>
          </div>
          <div class="field"><label for="cnReason">Reason <span class="req">*</span></label><textarea id="cnReason" class="field-textarea"></textarea></div>
        `,
        actions: [
          { label: 'Cancel', variant: 'secondary' },
          {
            label: 'Create Request',
            variant: 'primary',
            onClick: async () => {
              const r = await apiRequest(config.ENDPOINTS.FEE_CONCESSIONS, {
                method: 'POST',
                body: JSON.stringify(withSchoolBody({
                  studentId: document.getElementById('cnStu').value,
                  concessionType: document.getElementById('cnType').value,
                  requestedValue: Number(document.getElementById('cnVal').value),
                  reason: document.getElementById('cnReason').value.trim(),
                })),
              });
              if (!r.ok) {
                document.getElementById('cnFb').innerHTML = `<div class="alert alert-danger mb-2">${escapeHtml(r.data.message || 'Failed')}</div>`;
                return;
              }
              closeModal();
              showToast('Created', r.data.message, 'success');
              loadConcessions();
            },
          },
        ],
      });
    });

    mountSuperAdminSchoolBar(user, loadConcessions);
    loadConcessions();
  });
})();
