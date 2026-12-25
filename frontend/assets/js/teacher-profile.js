/**
 * SmartSchool Teacher / Staff Profile Page (teacher-profile.js)
 * Displays staff details, restricted salary (admin only), protected documents,
 * class/subject assignment manager, account linking, status updates, and archiving.
 */
(function () {
  'use strict';

  const DOC_LABELS = {
    resume: 'Resume / CV',
    qualification_certificate: 'Qualification Certificate',
    id_proof: 'ID Proof',
    experience_letter: 'Experience Letter',
    other: 'Supporting Document',
  };

  const {
    config,
    escapeHtml,
    formatShortDate,
    formatBytes,
    getInitials,
    toBackendUrl,
    requireAuth,
    initAppShell,
    showToast,
    openModal,
    closeModal,
  } = window.SmartSchool;

  const apiBase = config.API_BASE_URL;
  let currentUser = null;
  let currentTeacher = null;
  let canManage = false;

  function statusBadge(status) {
    return status === 'Active' ? 'success' : status === 'On Leave' ? 'info' : status === 'Inactive' ? 'warning' : 'neutral';
  }

  function infoItem(label, value, isFull = false) {
    return `<div class="info-item ${isFull ? 'is-full' : ''}"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value || '—')}</dd></div>`;
  }

  function renderProfile(t) {
    currentTeacher = t;

    const avatarBox = document.getElementById('profileAvatarBox');
    if (t.profilePhoto && t.profilePhoto.url) {
      avatarBox.innerHTML = `<img src="${escapeHtml(toBackendUrl(t.profilePhoto.url))}" alt="${escapeHtml(t.fullName)}" style="width:100%;height:100%;object-fit:cover;border-radius:17px;" />`;
    } else {
      avatarBox.textContent = getInitials(t.fullName);
    }

    document.getElementById('profileFullName').textContent = t.fullName;
    document.getElementById('profileEmployeeId').textContent = t.employeeId;
    document.getElementById('profileDesignationBadge').textContent = t.designation;

    const sBadge = document.getElementById('profileStatusBadge');
    sBadge.className = `badge badge-${statusBadge(t.status)}`;
    sBadge.innerHTML = `<span class="badge-dot"></span>${escapeHtml(t.status)}`;

    const accBadge = document.getElementById('profileAccountBadge');
    accBadge.className = `badge badge-${t.userId ? 'info' : 'neutral'}`;
    accBadge.textContent = t.userId ? 'Login Linked' : 'No Login Account';

    document.getElementById('personalInfoList').innerHTML = [
      infoItem('Email', t.email, true),
      infoItem('Phone', t.phone),
      infoItem('Gender', t.gender),
      infoItem('Date of Birth', formatShortDate(t.dateOfBirth)),
      infoItem('Address', [t.address, t.city, t.state, t.postalCode].filter(Boolean).join(', '), true),
    ].join('');

    document.getElementById('employmentInfoList').innerHTML = [
      infoItem('Employee ID', t.employeeId),
      infoItem('Designation', t.designation),
      infoItem('Department', t.department),
      infoItem('Employment Type', t.employmentType),
      infoItem('Qualification', t.qualification),
      infoItem('Specialization', t.specialization),
      infoItem('Experience', `${t.experienceYears || 0} years`),
      infoItem('Joining Date', formatShortDate(t.joiningDate)),
    ].join('');

    // Restricted Salary section
    const salaryEl = document.getElementById('salarySection');
    if (canManage && t.salary) {
      salaryEl.innerHTML = `
        <div class="info-item is-full" style="border-color: var(--color-primary-border); background-color: var(--color-primary-soft);">
          <dt>Salary (Admin-Only Restricted)</dt>
          <dd class="salary-value">${escapeHtml(t.salary.currency)} ${Number(t.salary.amount).toLocaleString()} <span class="text-muted" style="font-size:0.82rem;font-weight:600;">/ ${escapeHtml(t.salary.payFrequency)}</span></dd>
        </div>
      `;
    } else if (canManage) {
      salaryEl.innerHTML = `<div class="salary-lock-box">No salary recorded yet. Use <strong>Edit</strong> to add restricted salary details.</div>`;
    } else {
      salaryEl.innerHTML = `<div class="salary-lock-box">Restricted employment &amp; salary information is visible only to authorized administrators.</div>`;
    }

    // Assigned Classes
    const classesEl = document.getElementById('assignedClassesContainer');
    if (!t.assignedClasses || !t.assignedClasses.length) {
      classesEl.innerHTML = `<p class="text-muted mb-0">No classes assigned yet.</p>`;
    } else {
      classesEl.innerHTML = `<div class="assignment-list">${t.assignedClasses
        .map(
          (c) => `
            <div class="assignment-item">
              <div><strong>${escapeHtml(c.classId)} — Section ${escapeHtml(c.sectionId)}</strong> <span class="text-muted">(${escapeHtml(c.academicSession || '2026-2027')})</span></div>
              ${c.isClassTeacher ? '<span class="badge badge-primary">Class Teacher</span>' : '<span class="badge badge-neutral">Assigned</span>'}
            </div>
          `
        )
        .join('')}</div>`;
    }

    // Assigned Subjects
    const subjEl = document.getElementById('assignedSubjectsContainer');
    if (!t.assignedSubjects || !t.assignedSubjects.length) {
      subjEl.innerHTML = `<p class="text-muted mb-0">No subjects assigned yet.</p>`;
    } else {
      subjEl.innerHTML = `<div class="assignment-list">${t.assignedSubjects
        .map(
          (s) => `
            <div class="assignment-item">
              <div><strong>${escapeHtml(s.subjectName)}</strong></div>
              <span class="badge badge-info">${escapeHtml(s.classId)}${s.sectionId ? `-${escapeHtml(s.sectionId)}` : ''}</span>
            </div>
          `
        )
        .join('')}</div>`;
    }

    // Documents
    const docsEl = document.getElementById('documentsContainer');
    if (!t.documents || !t.documents.length) {
      docsEl.innerHTML = `<p class="text-muted mb-0">No employee documents uploaded yet.</p>`;
    } else {
      docsEl.innerHTML = `<div class="docs-grid">${t.documents
        .map(
          (d) => `
            <div class="doc-card">
              <div class="doc-meta">
                <strong>${escapeHtml(DOC_LABELS[d.docType] || 'Document')}</strong>
                <span>${escapeHtml(d.originalName)} • ${escapeHtml(formatBytes(d.size))}</span>
              </div>
              <div class="doc-actions">
                <a href="${escapeHtml(toBackendUrl(d.url))}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">Download</a>
                ${canManage && d.id ? `<button type="button" class="btn btn-ghost btn-sm text-danger" data-remove-doc="${escapeHtml(d.id)}">Remove</button>` : ''}
              </div>
            </div>
          `
        )
        .join('')}</div>`;

      docsEl.querySelectorAll('[data-remove-doc]').forEach((btn) => {
        btn.addEventListener('click', () => removeDocument(btn.dataset.removeDoc));
      });
    }

    if (canManage) {
      document.getElementById('adminProfileActions').classList.remove('hidden');
      document.getElementById('editTeacherLink').href = `add-teacher.html?id=${encodeURIComponent(t.id)}`;
      document.getElementById('createAccountBtn').classList.toggle('hidden', Boolean(t.userId));
      document.getElementById('archiveTeacherBtn').classList.toggle('hidden', Boolean(t.isArchived));
    }

    document.getElementById('profileStatePanel').classList.add('hidden');
    document.getElementById('profileContent').classList.remove('hidden');
  }

  async function fetchProfile(id) {
    try {
      const res = await fetch(`${apiBase}${config.ENDPOINTS.TEACHERS}/${encodeURIComponent(id)}`, {
        method: 'GET',
        credentials: 'include',
      });
      if (res.status === 401) {
        window.location.replace('login.html?reason=auth');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !data.teacher) {
        document.getElementById('profileStatePanel').innerHTML = `<h3>Staff member unavailable</h3><p>${escapeHtml(data.message || 'Access denied.')}</p><a href="teachers.html" class="btn btn-primary btn-sm mt-2">Back to Directory</a>`;
        return;
      }
      renderProfile(data.teacher);
    } catch {
      document.getElementById('profileStatePanel').innerHTML = `<h3>Connection error</h3><p>Could not reach backend server.</p>`;
    }
  }

  function openAssignmentsModal() {
    const draftClasses = (currentTeacher.assignedClasses || []).map((c) => ({ ...c }));
    const draftSubjects = (currentTeacher.assignedSubjects || []).map((s) => ({ ...s }));

    const renderEditors = () => {
      const cWrap = document.getElementById('classRowsWrap');
      const sWrap = document.getElementById('subjectRowsWrap');
      if (!cWrap || !sWrap) return;

      cWrap.innerHTML = draftClasses.length
        ? draftClasses
            .map(
              (c, i) => `
                <div class="assignment-editor-row">
                  <input type="text" class="field-input" data-c-idx="${i}" data-c-field="classId" value="${escapeHtml(c.classId)}" placeholder="Grade 6" />
                  <input type="text" class="field-input" data-c-idx="${i}" data-c-field="sectionId" value="${escapeHtml(c.sectionId)}" placeholder="A" />
                  <label class="checkbox-inline"><input type="checkbox" data-c-idx="${i}" data-c-field="isClassTeacher" ${c.isClassTeacher ? 'checked' : ''} />Class Teacher</label>
                  <button type="button" class="btn btn-ghost btn-sm text-danger" data-c-del="${i}">&times;</button>
                </div>
              `
            )
            .join('')
        : '<p class="text-muted" style="font-size:0.82rem;">No classes added yet.</p>';

      sWrap.innerHTML = draftSubjects.length
        ? draftSubjects
            .map(
              (s, i) => `
                <div class="subject-editor-row">
                  <input type="text" class="field-input" data-s-idx="${i}" data-s-field="subjectName" value="${escapeHtml(s.subjectName)}" placeholder="Mathematics" />
                  <input type="text" class="field-input" data-s-idx="${i}" data-s-field="classId" value="${escapeHtml(s.classId)}" placeholder="Grade 6" />
                  <input type="text" class="field-input" data-s-idx="${i}" data-s-field="sectionId" value="${escapeHtml(s.sectionId || '')}" placeholder="Sec" />
                  <button type="button" class="btn btn-ghost btn-sm text-danger" data-s-del="${i}">&times;</button>
                </div>
              `
            )
            .join('')
        : '<p class="text-muted" style="font-size:0.82rem;">No subjects added yet.</p>';

      cWrap.querySelectorAll('[data-c-idx]').forEach((el) => {
        el.addEventListener('change', () => {
          const idx = Number(el.dataset.cIdx);
          draftClasses[idx][el.dataset.cField] = el.type === 'checkbox' ? el.checked : el.value;
        });
      });
      cWrap.querySelectorAll('[data-c-del]').forEach((btn) => {
        btn.addEventListener('click', () => {
          draftClasses.splice(Number(btn.dataset.cDel), 1);
          renderEditors();
        });
      });
      sWrap.querySelectorAll('[data-s-idx]').forEach((el) => {
        el.addEventListener('change', () => {
          draftSubjects[Number(el.dataset.sIdx)][el.dataset.sField] = el.value;
        });
      });
      sWrap.querySelectorAll('[data-s-del]').forEach((btn) => {
        btn.addEventListener('click', () => {
          draftSubjects.splice(Number(btn.dataset.sDel), 1);
          renderEditors();
        });
      });
    };

    openModal({
      title: 'Manage Class & Subject Assignments',
      bodyHtml: `
        <div id="assignFeedback"></div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.5rem;">
          <strong>Classes &amp; Sections</strong>
          <button type="button" class="btn btn-secondary btn-sm" id="addClassRowBtn">+ Add Class</button>
        </div>
        <div id="classRowsWrap"></div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin:1rem 0 0.5rem;">
          <strong>Subjects</strong>
          <button type="button" class="btn btn-secondary btn-sm" id="addSubjectRowBtn">+ Add Subject</button>
        </div>
        <div id="subjectRowsWrap"></div>
      `,
      actions: [
        { label: 'Cancel', variant: 'secondary' },
        {
          label: 'Save Assignments',
          variant: 'primary',
          onClick: async () => {
            const res = await fetch(
              `${apiBase}${config.ENDPOINTS.TEACHERS}/${encodeURIComponent(currentTeacher.id)}/assignments`,
              {
                method: 'PATCH',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                body: JSON.stringify({ assignedClasses: draftClasses, assignedSubjects: draftSubjects }),
              }
            );
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) {
              document.getElementById('assignFeedback').innerHTML = `<div class="alert alert-danger mb-2">${escapeHtml(data.message || 'Save failed.')}</div>`;
              return;
            }
            closeModal();
            showToast('Assignments Saved', data.message, 'success');
            renderProfile(data.teacher);
          },
        },
      ],
    });

    document.getElementById('addClassRowBtn').addEventListener('click', () => {
      draftClasses.push({ classId: '', sectionId: 'A', isClassTeacher: false, academicSession: '2026-2027' });
      renderEditors();
    });
    document.getElementById('addSubjectRowBtn').addEventListener('click', () => {
      draftSubjects.push({ subjectName: '', classId: '', sectionId: '' });
      renderEditors();
    });
    renderEditors();
  }

  function openStatusModal() {
    const statuses = ['Active', 'Inactive', 'On Leave', 'Archived'];
    openModal({
      title: 'Update Staff Status',
      bodyHtml: `
        <div class="field">
          <label for="teacherStatusSel">Status</label>
          <select id="teacherStatusSel" class="field-select">
            ${statuses.map((s) => `<option value="${s}" ${s === currentTeacher.status ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
        </div>
      `,
      actions: [
        { label: 'Cancel', variant: 'secondary' },
        {
          label: 'Update',
          variant: 'primary',
          onClick: async () => {
            const status = document.getElementById('teacherStatusSel').value;
            const res = await fetch(
              `${apiBase}${config.ENDPOINTS.TEACHERS}/${encodeURIComponent(currentTeacher.id)}/status`,
              {
                method: 'PATCH',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ status }),
              }
            );
            const data = await res.json().catch(() => ({}));
            closeModal();
            if (!res.ok || !data.success) {
              showToast('Failed', data.message || 'Update failed.', 'danger');
              return;
            }
            showToast('Status Updated', data.message, 'success');
            renderProfile(data.teacher);
          },
        },
      ],
    });
  }

  function createLoginAccount() {
    openModal({
      title: 'Create Teacher Login Account?',
      bodyHtml: `
        <p>This creates a linked <strong>TEACHER</strong> account for <strong>${escapeHtml(currentTeacher.email)}</strong> (never grants admin privileges).</p>
        <p class="text-muted">No plaintext password is generated or returned. If SMTP is configured, a single-use password setup link will be emailed.</p>
      `,
      actions: [
        { label: 'Cancel', variant: 'secondary' },
        {
          label: 'Create Account',
          variant: 'primary',
          onClick: async () => {
            const res = await fetch(
              `${apiBase}${config.ENDPOINTS.TEACHERS}/${encodeURIComponent(currentTeacher.id)}/account`,
              { method: 'POST', credentials: 'include' }
            );
            const data = await res.json().catch(() => ({}));
            closeModal();
            if (!res.ok || !data.success) {
              showToast('Account Creation Failed', data.message || 'Could not create account.', 'danger');
              return;
            }
            showToast('Account Linked', data.message, 'success', 6000);
            renderProfile(data.teacher);
          },
        },
      ],
    });
  }

  function removeDocument(docId) {
    openModal({
      title: 'Remove Document?',
      bodyHtml: '<p>This deletes the uploaded file from storage permanently.</p>',
      actions: [
        { label: 'Cancel', variant: 'secondary' },
        {
          label: 'Remove',
          variant: 'danger',
          onClick: async () => {
            const res = await fetch(
              `${apiBase}${config.ENDPOINTS.TEACHERS}/${encodeURIComponent(currentTeacher.id)}/documents/${encodeURIComponent(docId)}`,
              { method: 'DELETE', credentials: 'include' }
            );
            const data = await res.json().catch(() => ({}));
            closeModal();
            if (!res.ok || !data.success) {
              showToast('Failed', data.message || 'Remove failed.', 'danger');
              return;
            }
            showToast('Removed', 'Document removed.', 'success');
            renderProfile(data.teacher);
          },
        },
      ],
    });
  }

  function confirmArchive() {
    openModal({
      title: 'Archive Staff Record?',
      bodyHtml: `<p>Archive <strong>${escapeHtml(currentTeacher.fullName)}</strong> and deactivate any linked login account?</p>`,
      actions: [
        { label: 'Cancel', variant: 'secondary' },
        {
          label: 'Archive',
          variant: 'danger',
          onClick: async () => {
            const res = await fetch(`${apiBase}${config.ENDPOINTS.TEACHERS}/${encodeURIComponent(currentTeacher.id)}`, {
              method: 'DELETE',
              credentials: 'include',
            });
            const data = await res.json().catch(() => ({}));
            closeModal();
            if (!res.ok || !data.success) {
              showToast('Failed', data.message || 'Archive failed.', 'danger');
              return;
            }
            showToast('Archived', data.message, 'success');
            window.setTimeout(() => { window.location.href = 'teachers.html'; }, 400);
          },
        },
      ],
    });
  }

  document.addEventListener('DOMContentLoaded', async () => {
    currentUser = await requireAuth();
    if (!currentUser) return;
    if (currentUser.role === 'STUDENT' || currentUser.role === 'PARENT') {
      window.location.replace('dashboard.html');
      return;
    }

    canManage = currentUser.role === 'SUPER_ADMIN' || currentUser.role === 'SCHOOL_ADMIN';
    initAppShell(currentUser);
    if (!canManage) {
      const navAdd = document.getElementById('navAddTeacherItem');
      if (navAdd) navAdd.classList.add('hidden');
    }

    const id = new URLSearchParams(window.location.search).get('id');
    if (!id) {
      window.location.replace('teachers.html');
      return;
    }

    document.getElementById('manageAssignmentsBtn').addEventListener('click', openAssignmentsModal);
    document.getElementById('changeStatusBtn').addEventListener('click', openStatusModal);
    document.getElementById('createAccountBtn').addEventListener('click', createLoginAccount);
    document.getElementById('archiveTeacherBtn').addEventListener('click', confirmArchive);

    fetchProfile(id);
  });
})();
