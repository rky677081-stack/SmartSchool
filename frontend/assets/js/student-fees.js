(function () {
  'use strict';
  const { config, escapeHtml, openModal, closeModal } = window.SmartSchool;
  const { initFeesPage } = window.FeesUI;

  document.addEventListener('DOMContentLoaded', async () => {
    const ctx = await initFeesPage('assignments', { adminOnly: true });
    if (!ctx) return;
    const { user, apiRequest, withSchoolBody, mountSuperAdminSchoolBar, showAlert, showToast } = ctx;
    let structures = [], students = [], classes = [];

    async function loadMeta() {
      const [stR, stuR, clR] = await Promise.all([
        apiRequest(`${config.ENDPOINTS.FEE_STRUCTURES}?status=active&limit=100`),
        apiRequest(`${config.ENDPOINTS.STUDENTS}?status=Active&limit=100`),
        apiRequest(`${config.ENDPOINTS.CLASSES}?limit=100`),
      ]);
      structures = (stR.ok && stR.data.feeStructures) || [];
      students = (stuR.ok && stuR.data.students) || [];
      classes = (clR.ok && clR.data.classes) || [];
    }

    async function loadAssignments() {
      showAlert('pageAlert', '', '');
      const res = await apiRequest(`${config.ENDPOINTS.FEE_ASSIGNMENTS}?limit=100`);
      const tbody = document.getElementById('assignmentsTableBody');
      if (!res.ok) return showAlert('pageAlert', 'warning', res.data.message || 'Unable to load assignments.');
      const items = res.data.assignments || [];
      if (!items.length) {
        tbody.innerHTML = '<tr><td colspan="6" class="empty-state">No fee assignments yet.</td></tr>';
        return;
      }
      tbody.innerHTML = items.map((a) => `
        <tr>
          <td><strong>${escapeHtml(a.studentId ? `${a.studentId.firstName} ${a.studentId.lastName}` : '—')}</strong></td>
          <td>${escapeHtml((a.studentId && a.studentId.admissionNumber) || '—')}</td>
          <td>${escapeHtml((a.feeStructureId && a.feeStructureId.name) || '—')}</td>
          <td>${escapeHtml((a.academicSessionId && a.academicSessionId.name) || '—')}</td>
          <td><span class="badge badge-success">${escapeHtml(a.status)}</span></td>
          <td><button type="button" class="btn btn-secondary btn-sm" data-gen="${escapeHtml(a.id)}">Generate Invoice</button></td>
        </tr>
      `).join('');

      tbody.querySelectorAll('[data-gen]').forEach((btn) => btn.addEventListener('click', () => {
        const defaultPeriod = new Date().toISOString().slice(0, 7);
        openModal({
          title: 'Generate Invoice',
          bodyHtml: `<div id="giFb"></div><div class="field mb-2"><label for="giPeriod">Billing Period <span class="req">*</span></label><input type="text" id="giPeriod" class="field-input" value="${defaultPeriod}" placeholder="2026-12" /></div><div class="field"><label for="giDue">Due Date Override (optional)</label><input type="date" id="giDue" class="field-input" /></div>`,
          actions: [
            { label: 'Cancel', variant: 'secondary' },
            {
              label: 'Generate',
              variant: 'primary',
              onClick: async () => {
                const payload = withSchoolBody({ feeAssignmentId: btn.dataset.gen, billingPeriod: document.getElementById('giPeriod').value.trim(), dueDate: document.getElementById('giDue').value || undefined });
                const r = await apiRequest(`${config.ENDPOINTS.FEE_INVOICES}/generate`, { method: 'POST', body: JSON.stringify(payload) });
                if (!r.ok) {
                  document.getElementById('giFb').innerHTML = `<div class="alert alert-danger mb-2">${escapeHtml(r.data.message || 'Failed')}</div>`;
                  return;
                }
                closeModal();
                showToast('Invoice Generated', r.data.message, 'success');
              },
            },
          ],
        });
      }));
    }

    document.getElementById('assignIndividualBtn').addEventListener('click', () => {
      if (!structures.length || !students.length) return showToast('Setup Needed', 'Create active fee structures and students first.', 'warning');
      openModal({
        title: 'Assign Fee to Student',
        bodyHtml: `
          <div id="aiFb"></div>
          <div class="field mb-2"><label for="aiStu">Student</label><select id="aiStu" class="field-select">${students.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.fullName)} (${escapeHtml(s.admissionNumber)})</option>`).join('')}</select></div>
          <div class="field"><label for="aiStr">Fee Structure</label><select id="aiStr" class="field-select">${structures.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`).join('')}</select></div>
        `,
        actions: [
          { label: 'Cancel', variant: 'secondary' },
          {
            label: 'Assign',
            variant: 'primary',
            onClick: async () => {
              const r = await apiRequest(config.ENDPOINTS.FEE_ASSIGNMENTS, { method: 'POST', body: JSON.stringify(withSchoolBody({ studentId: document.getElementById('aiStu').value, feeStructureId: document.getElementById('aiStr').value })) });
              if (!r.ok) {
                document.getElementById('aiFb').innerHTML = `<div class="alert alert-danger mb-2">${escapeHtml(r.data.message || 'Failed')}</div>`;
                return;
              }
              closeModal();
              showToast('Assigned', r.data.message, 'success');
              loadAssignments();
            },
          },
        ],
      });
    });

    document.getElementById('assignBulkBtn').addEventListener('click', () => {
      if (!structures.length || !classes.length) return showToast('Setup Needed', 'Create active fee structures and classes first.', 'warning');
      openModal({
        title: 'Bulk Assign Fee Structure to Class',
        bodyHtml: `
          <div id="abFb"></div>
          <div class="field mb-2"><label for="abStr">Fee Structure</label><select id="abStr" class="field-select">${structures.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`).join('')}</select></div>
          <div class="field mb-2"><label for="abCls">Class</label><select id="abCls" class="field-select">${classes.map((c) => `<option value="${escapeHtml(c.id || c._id)}">${escapeHtml(c.name)}</option>`).join('')}</select></div>
          <div id="abPreview" class="text-muted" style="font-size:0.82rem;"></div>
        `,
        actions: [
          { label: 'Cancel', variant: 'secondary' },
          {
            label: 'Assign to Class',
            variant: 'primary',
            onClick: async () => {
              const r = await apiRequest(`${config.ENDPOINTS.FEE_ASSIGNMENTS}/bulk`, { method: 'POST', body: JSON.stringify(withSchoolBody({ feeStructureId: document.getElementById('abStr').value, classId: document.getElementById('abCls').value })) });
              if (!r.ok) {
                document.getElementById('abFb').innerHTML = `<div class="alert alert-danger mb-2">${escapeHtml(r.data.message || 'Failed')}</div>`;
                return;
              }
              closeModal();
              showToast('Bulk Assigned', r.data.message, 'success');
              loadAssignments();
            },
          },
        ],
      });
    });

    mountSuperAdminSchoolBar(user, async () => { await loadMeta(); await loadAssignments(); });
    await loadMeta();
    await loadAssignments();
  });
})();
