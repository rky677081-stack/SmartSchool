/**
 * Teacher & Staff Attendance Page (teacher-attendance.js)
 */
(function () {
  'use strict';

  const { config, escapeHtml, formatShortDate, openModal, closeModal } = window.SmartSchool;
  const { initAttendancePage, todayISO } = window.AttendanceUI;

  document.addEventListener('DOMContentLoaded', async () => {
    const ctx = await initAttendancePage('teacher-att');
    if (!ctx) return;

    if (!['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'].includes(ctx.user.role)) {
      window.location.replace('attendance-reports.html');
      return;
    }

    const { user, isAdmin, apiRequest, showAlert, showToast, statusBadgeClass } = ctx;
    let staffState = [];

    if (isAdmin) {
      document.getElementById('teacherMarkSection').classList.remove('hidden');
      document.getElementById('taDate').value = todayISO();
    }

    function renderStaffRows() {
      const tbody = document.getElementById('staffMarkBody');
      if (!staffState.length) {
        tbody.innerHTML = '<tr><td colspan="6" class="empty-state">No active staff members found.</td></tr>';
        return;
      }
      tbody.innerHTML = staffState
        .map(
          (row, i) => `
            <tr>
              <td><strong>${escapeHtml(row.teacher.fullName)}</strong><span class="student-id">${escapeHtml(row.teacher.employeeId)}</span></td>
              <td>${escapeHtml(row.teacher.designation)}</td>
              <td>
                <div class="status-pills">
                  ${['present', 'absent', 'late', 'leave']
                    .map((st) => `<button type="button" class="status-pill-btn ${row.status === st ? 'is-active' : ''}" data-s-idx="${i}" data-status="${st}">${st[0].toUpperCase() + st.slice(1)}</button>`)
                    .join('')}
                </div>
              </td>
              <td><input type="time" class="time-input" data-ci="${i}" value="${escapeHtml(row.checkIn)}" /></td>
              <td><input type="time" class="time-input" data-co="${i}" value="${escapeHtml(row.checkOut)}" /></td>
              <td><input type="text" class="remarks-input" data-rem="${i}" value="${escapeHtml(row.remarks)}" placeholder="Remarks" /></td>
            </tr>
          `
        )
        .join('');

      tbody.querySelectorAll('[data-s-idx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          staffState[Number(btn.dataset.sIdx)].status = btn.dataset.status;
          renderStaffRows();
        });
      });
      tbody.querySelectorAll('[data-ci]').forEach((el) => el.addEventListener('change', () => { staffState[Number(el.dataset.ci)].checkIn = el.value; }));
      tbody.querySelectorAll('[data-co]').forEach((el) => el.addEventListener('change', () => { staffState[Number(el.dataset.co)].checkOut = el.value; }));
      tbody.querySelectorAll('[data-rem]').forEach((el) => el.addEventListener('input', () => { staffState[Number(el.dataset.rem)].remarks = el.value; }));
    }

    async function loadStaff() {
      const res = await apiRequest(`${config.ENDPOINTS.TEACHERS}?status=Active&limit=100`);
      if (!res.ok) return showAlert('pageAlert', 'danger', res.data.message || 'Unable to load staff.');
      staffState = (res.data.teachers || []).map((t) => ({
        teacher: t,
        status: 'present',
        checkIn: '08:30',
        checkOut: '',
        remarks: '',
      }));
      renderStaffRows();
    }

    async function submitStaff() {
      if (!staffState.length) return;
      const date = document.getElementById('taDate').value;
      const payload = {
        date,
        records: staffState.map((r) => ({
          teacherId: r.teacher.id,
          status: r.status,
          checkIn: r.checkIn,
          checkOut: r.checkOut,
          remarks: r.remarks,
        })),
      };
      if (user.role === 'SUPER_ADMIN' && staffState[0].teacher.schoolId) {
        payload.schoolId = staffState[0].teacher.schoolId;
      }

      const res = await apiRequest(config.ENDPOINTS.TEACHER_ATTENDANCE_BULK, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (!res.ok) return showAlert('pageAlert', 'danger', res.data.message || 'Submit failed.');
      showToast('Saved', res.data.message, 'success');
      loadHistory();
    }

    async function loadHistory() {
      const dateVal = document.getElementById('historyDateFilter').value;
      const query = dateVal ? `?date=${encodeURIComponent(dateVal)}&limit=50` : '?limit=50';
      const res = await apiRequest(`${config.ENDPOINTS.TEACHER_ATTENDANCE}${query}`);
      const tbody = document.getElementById('teacherHistoryBody');
      if (!res.ok) {
        tbody.innerHTML = '<tr><td colspan="7" class="empty-state">Unable to load history.</td></tr>';
        return;
      }
      const rows = res.data.records || [];
      if (!rows.length) {
        tbody.innerHTML = '<tr><td colspan="7" class="empty-state">No attendance records found.</td></tr>';
        return;
      }
      tbody.innerHTML = rows
        .map((r) => {
          const name = r.teacherId ? `${r.teacherId.firstName} ${r.teacherId.lastName}` : '—';
          return `
            <tr>
              <td>${escapeHtml(formatShortDate(r.date))}</td>
              <td><strong>${escapeHtml(name)}</strong></td>
              <td><span class="badge badge-${statusBadgeClass(r.status)}">${escapeHtml(r.status)}</span></td>
              <td>${escapeHtml(r.checkIn || '—')}</td>
              <td>${escapeHtml(r.checkOut || '—')}</td>
              <td>${escapeHtml(r.remarks || '—')}</td>
              <td>${isAdmin ? `<button type="button" class="btn btn-secondary btn-sm" data-edit-id="${escapeHtml(r.id || r._id)}" data-cur="${escapeHtml(r.status)}">Correct</button>` : '—'}</td>
            </tr>
          `;
        })
        .join('');

      tbody.querySelectorAll('[data-edit-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          openModal({
            title: 'Correct Teacher Attendance',
            bodyHtml: `
              <div id="tcFeedback"></div>
              <div class="field mb-2"><label for="tcStatus">New Status</label><select id="tcStatus" class="field-select">${['present', 'absent', 'late', 'leave'].map((s) => `<option value="${s}" ${s === btn.dataset.cur ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
              <div class="field"><label for="tcReason">Correction Reason <span class="req">*</span></label><input type="text" id="tcReason" class="field-input" /></div>
            `,
            actions: [
              { label: 'Cancel', variant: 'secondary' },
              {
                label: 'Save Correction',
                variant: 'primary',
                onClick: async () => {
                  const r = await apiRequest(`${config.ENDPOINTS.TEACHER_ATTENDANCE}/${encodeURIComponent(btn.dataset.editId)}`, {
                    method: 'PUT',
                    body: JSON.stringify({
                      status: document.getElementById('tcStatus').value,
                      correctionReason: document.getElementById('tcReason').value.trim(),
                    }),
                  });
                  if (!r.ok) {
                    document.getElementById('tcFeedback').innerHTML = `<div class="alert alert-danger mb-2">${escapeHtml(r.data.message || 'Failed')}</div>`;
                    return;
                  }
                  closeModal();
                  showToast('Updated', r.data.message, 'success');
                  loadHistory();
                },
              },
            ],
          });
        });
      });
    }

    if (isAdmin) {
      document.getElementById('loadStaffBtn').addEventListener('click', loadStaff);
      document.getElementById('staffMarkAllPresentBtn').addEventListener('click', () => {
        staffState.forEach((r) => { r.status = 'present'; });
        renderStaffRows();
      });
      document.getElementById('submitStaffAttendanceBtn').addEventListener('click', submitStaff);
    }
    document.getElementById('refreshHistoryBtn').addEventListener('click', loadHistory);
    loadHistory();
  });
})();
