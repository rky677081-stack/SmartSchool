/**
 * Leave Management Page (leave-management.js)
 */
(function () {
  'use strict';

  const { config, escapeHtml, formatShortDate, toBackendUrl, openModal, closeModal } = window.SmartSchool;
  const { initAttendancePage } = window.AttendanceUI;

  document.addEventListener('DOMContentLoaded', async () => {
    const ctx = await initAttendancePage('leaves');
    if (!ctx) return;

    const { user, isAdmin, apiRequest, showAlert, showToast, statusBadgeClass } = ctx;

    async function loadLeaves() {
      const status = document.getElementById('filterLeaveStatus').value;
      const q = status ? `?status=${encodeURIComponent(status)}&limit=50` : '?limit=50';
      const res = await apiRequest(`${config.ENDPOINTS.LEAVES}${q}`);
      const tbody = document.getElementById('leavesTableBody');
      if (!res.ok) {
        showAlert('pageAlert', 'danger', res.data.message || 'Unable to load leave requests.');
        tbody.innerHTML = '<tr><td colspan="7" class="empty-state">Unable to load requests.</td></tr>';
        return;
      }

      const items = res.data.leaves || [];
      if (!items.length) {
        tbody.innerHTML = '<tr><td colspan="7" class="empty-state">No leave requests found.</td></tr>';
        return;
      }

      tbody.innerHTML = items
        .map((l) => {
          const applicant = l.applicantId ? `${l.applicantId.firstName} ${l.applicantId.lastName}` : '—';
          const docLink = l.supportingDocument && l.supportingDocument.url
            ? `<a href="${escapeHtml(toBackendUrl(l.supportingDocument.url))}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">Download</a>`
            : '—';
          const reviewBtns = isAdmin && l.status === 'pending'
            ? `<button type="button" class="btn btn-primary btn-sm" data-act="approve" data-id="${escapeHtml(l.id)}">Approve</button>
               <button type="button" class="btn btn-danger btn-sm" data-act="reject" data-id="${escapeHtml(l.id)}">Reject</button>`
            : escapeHtml(l.reviewRemarks || '—');

          return `
            <tr>
              <td><strong>${escapeHtml(applicant)}</strong><span class="student-id">${escapeHtml(l.applicantType)}</span></td>
              <td>${escapeHtml(l.leaveType)}</td>
              <td>${escapeHtml(formatShortDate(l.startDate))} – ${escapeHtml(formatShortDate(l.endDate))}</td>
              <td>${escapeHtml(l.reason)}</td>
              <td>${docLink}</td>
              <td><span class="badge badge-${statusBadgeClass(l.status)}">${escapeHtml(l.status)}</span></td>
              <td><div class="table-actions">${reviewBtns}</div></td>
            </tr>
          `;
        })
        .join('');

      tbody.querySelectorAll('[data-act]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const action = btn.dataset.act;
          openModal({
            title: `${action === 'approve' ? 'Approve' : 'Reject'} Leave Request`,
            bodyHtml: `<div class="field"><label for="reviewRemarks">Review Remarks</label><input type="text" id="reviewRemarks" class="field-input" placeholder="Optional remarks" /></div>`,
            actions: [
              { label: 'Cancel', variant: 'secondary' },
              {
                label: action === 'approve' ? 'Approve' : 'Reject',
                variant: action === 'approve' ? 'primary' : 'danger',
                onClick: async () => {
                  const r = await apiRequest(`${config.ENDPOINTS.LEAVES}/${encodeURIComponent(btn.dataset.id)}/${action}`, {
                    method: 'PATCH',
                    body: JSON.stringify({ reviewRemarks: document.getElementById('reviewRemarks').value.trim() }),
                  });
                  closeModal();
                  if (!r.ok) return showToast('Failed', r.data.message || 'Review failed.', 'danger');
                  showToast('Updated', r.data.message, 'success');
                  loadLeaves();
                },
              },
            ],
          });
        });
      });
    }

    async function openApplyModal() {
      let applicantOptionsHtml = '';
      if (isAdmin) {
        const [stR, tcR] = await Promise.all([
          apiRequest(`${config.ENDPOINTS.STUDENTS}?limit=100`),
          apiRequest(`${config.ENDPOINTS.TEACHERS}?limit=100`),
        ]);
        const students = (stR.ok && stR.data.students) || [];
        const teachers = (tcR.ok && tcR.data.teachers) || [];
        applicantOptionsHtml = `
          <div class="form-grid-2 mb-2">
            <div class="field">
              <label for="lvAppType">Applicant Type</label>
              <select id="lvAppType" class="field-select"><option value="student">Student</option><option value="teacher">Teacher</option></select>
            </div>
            <div class="field">
              <label for="lvAppId">Applicant</label>
              <select id="lvAppId" class="field-select">
                ${students.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.fullName)} (${escapeHtml(s.admissionNumber)})</option>`).join('')}
              </select>
            </div>
          </div>
          ${user.role === 'SUPER_ADMIN' ? '<div class="field mb-2"><label for="lvSchoolId">School ID (7-character code)</label><input type="text" id="lvSchoolId" class="field-input" maxlength="7" placeholder="e.g. A7K2M9Q" style="text-transform:uppercase;" /></div>' : ''}
        `;
        window.__leaveApplicants = { students, teachers };
      }

      openModal({
        title: 'Apply for Leave',
        bodyHtml: `
          <div id="lvFeedback"></div>
          ${applicantOptionsHtml}
          <div class="field mb-2">
            <label for="lvType">Leave Type</label>
            <select id="lvType" class="field-select">
              <option value="sick">Sick</option><option value="casual">Casual</option><option value="personal">Personal</option><option value="emergency">Emergency</option><option value="academic">Academic</option><option value="other">Other</option>
            </select>
          </div>
          <div class="form-grid-2 mb-2">
            <div class="field"><label for="lvStart">Start Date <span class="req">*</span></label><input type="date" id="lvStart" class="field-input" /></div>
            <div class="field"><label for="lvEnd">End Date <span class="req">*</span></label><input type="date" id="lvEnd" class="field-input" /></div>
          </div>
          <div class="field mb-2"><label for="lvReason">Reason <span class="req">*</span></label><textarea id="lvReason" class="field-textarea" placeholder="Explain briefly..."></textarea></div>
          <div class="field"><label for="lvDoc">Supporting Document (optional, PDF/Image ≤ 5 MB)</label><input type="file" id="lvDoc" accept=".pdf,.jpg,.jpeg,.png,.webp" /></div>
        `,
        actions: [
          { label: 'Cancel', variant: 'secondary' },
          {
            label: 'Submit Application',
            variant: 'primary',
            onClick: async () => {
              const fd = new FormData();
              const appType = isAdmin
                ? document.getElementById('lvAppType').value
                : user.role === 'TEACHER'
                  ? 'teacher'
                  : 'student';
              fd.append('applicantType', appType);
              if (isAdmin) fd.append('applicantId', document.getElementById('lvAppId').value);
              const sidEl = document.getElementById('lvSchoolId');
              if (sidEl && sidEl.value.trim()) fd.append('schoolId', sidEl.value.trim());
              fd.append('leaveType', document.getElementById('lvType').value);
              fd.append('startDate', document.getElementById('lvStart').value);
              fd.append('endDate', document.getElementById('lvEnd').value);
              fd.append('reason', document.getElementById('lvReason').value.trim());
              const docFile = document.getElementById('lvDoc').files[0];
              if (docFile) fd.append('supportingDocument', docFile);

              const res = await apiRequest(config.ENDPOINTS.LEAVES, { method: 'POST', body: fd });
              if (!res.ok) {
                document.getElementById('lvFeedback').innerHTML = `<div class="alert alert-danger mb-2">${escapeHtml(res.data.message || 'Submission failed.')}</div>`;
                return;
              }
              closeModal();
              showToast('Submitted', res.data.message, 'success');
              loadLeaves();
            },
          },
        ],
      });

      if (isAdmin) {
        const typeEl = document.getElementById('lvAppType');
        const idEl = document.getElementById('lvAppId');
        typeEl.addEventListener('change', () => {
          const list = typeEl.value === 'student' ? window.__leaveApplicants.students : window.__leaveApplicants.teachers;
          idEl.innerHTML = list.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.fullName)} (${escapeHtml(p.admissionNumber || p.employeeId)})</option>`).join('');
        });
      }
    }

    document.getElementById('filterLeaveStatus').addEventListener('change', loadLeaves);
    document.getElementById('applyLeaveBtn').addEventListener('click', openApplyModal);
    loadLeaves();
  });
})();
