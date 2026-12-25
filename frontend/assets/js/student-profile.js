/**
 * SmartSchool Student Profile Page (student-profile.js)
 * Displays student details, protected documents, status management, promotion history,
 * promotion preparation, edit navigation, and soft-delete confirmation.
 */
(function () {
  'use strict';

  const DOC_LABELS = {
    birth_certificate: 'Birth Certificate',
    previous_school_certificate: 'Previous School Certificate',
    other: 'Supporting Document',
  };

  const {
    config,
    escapeHtml,
    formatShortDate,
    formatBytes,
    getInitials,
    toBackendUrl,
    statusBadgeVariant,
    requireAuth,
    initAppShell,
    showToast,
    openModal,
    closeModal,
  } = window.SmartSchool;

  const apiBase = config.API_BASE_URL;
  let currentUser = null;
  let currentStudent = null;
  let canManage = false;

  function infoItem(label, value, isFull = false) {
    return `
      <div class="info-item ${isFull ? 'is-full' : ''}">
        <dt>${escapeHtml(label)}</dt>
        <dd>${escapeHtml(value || '—')}</dd>
      </div>
    `;
  }

  function renderProfile(student) {
    currentStudent = student;

    const avatarBox = document.getElementById('profileAvatarBox');
    if (student.profilePhoto && student.profilePhoto.url) {
      avatarBox.innerHTML = `<img src="${escapeHtml(toBackendUrl(student.profilePhoto.url))}" alt="${escapeHtml(student.fullName)}" style="width:100%;height:100%;object-fit:cover;border-radius:17px;" />`;
    } else {
      avatarBox.textContent = getInitials(student.fullName);
    }

    document.getElementById('profileFullName').textContent = student.fullName;
    document.getElementById('profileAdmissionNumber').textContent = student.admissionNumber;
    document.getElementById('profileClassBadge').textContent = `${student.classId} — Section ${student.sectionId}`;

    const statusBadge = document.getElementById('profileStatusBadge');
    statusBadge.className = `badge badge-${statusBadgeVariant(student.status)}`;
    statusBadge.innerHTML = `<span class="badge-dot"></span>${escapeHtml(student.status)}`;

    document.getElementById('personalInfoList').innerHTML = [
      infoItem('Date of Birth', formatShortDate(student.dateOfBirth)),
      infoItem('Gender', student.gender),
      infoItem('Blood Group', student.bloodGroup),
      infoItem('Student Phone', student.phone),
      infoItem('Student Email', student.email, true),
      infoItem(
        'Address',
        [student.address, student.city, student.state, student.postalCode].filter(Boolean).join(', '),
        true
      ),
    ].join('');

    document.getElementById('guardianInfoList').innerHTML = [
      infoItem('Parent / Guardian Name', student.parentName),
      infoItem('Relationship', student.guardianRelationship),
      infoItem('Parent Email', student.parentEmail, true),
      infoItem('Parent Phone', student.parentPhone, true),
    ].join('');

    document.getElementById('academicInfoList').innerHTML = [
      infoItem('Admission Number', student.admissionNumber),
      infoItem('Admission Date', formatShortDate(student.admissionDate)),
      infoItem('Academic Session', student.academicSession),
      infoItem('Class', student.classId),
      infoItem('Section', student.sectionId),
      infoItem('Roll Number', student.rollNumber),
    ].join('');

    // Promotion History
    const historyEl = document.getElementById('promotionHistoryContainer');
    if (!student.promotionHistory || !student.promotionHistory.length) {
      historyEl.innerHTML = `<p class="text-muted mb-0">No promotions recorded yet.</p>`;
    } else {
      historyEl.innerHTML = `<ul class="activity-list">${student.promotionHistory
        .slice()
        .reverse()
        .map(
          (entry) => `
            <li class="activity-item">
              <span class="activity-icon is-blue" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="18 15 12 9 6 15"/></svg>
              </span>
              <div class="activity-body">
                <p><strong>${escapeHtml(entry.fromClass)}-${escapeHtml(entry.fromSection)}</strong> (${escapeHtml(entry.fromSession)}) &rarr; <strong>${escapeHtml(entry.toClass)}-${escapeHtml(entry.toSection)}</strong> (${escapeHtml(entry.toSession)})</p>
                <time>${escapeHtml(formatShortDate(entry.promotedAt))}</time>
              </div>
            </li>
          `
        )
        .join('')}</ul>`;
    }

    // Documents
    const docsEl = document.getElementById('documentsContainer');
    if (!student.documents || !student.documents.length) {
      docsEl.innerHTML = `<p class="text-muted mb-0">No supporting documents uploaded yet.${canManage ? ' Use <strong>Edit Student</strong> to upload documents.' : ''}</p>`;
    } else {
      docsEl.innerHTML = `<div class="docs-grid">${student.documents
        .map(
          (doc) => `
            <div class="doc-card">
              <div class="doc-meta">
                <strong>${escapeHtml(DOC_LABELS[doc.docType] || 'Document')}</strong>
                <span>${escapeHtml(doc.originalName)} • ${escapeHtml(formatBytes(doc.size))}</span>
              </div>
              <div class="doc-actions">
                <a href="${escapeHtml(toBackendUrl(doc.url))}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">Download</a>
                ${canManage && doc.id ? `<button type="button" class="btn btn-ghost btn-sm text-danger" data-remove-doc="${escapeHtml(doc.id)}">Remove</button>` : ''}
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
      document.getElementById('editStudentLink').href = `add-student.html?id=${encodeURIComponent(student.id)}`;
    }

    document.getElementById('profileStatePanel').classList.add('hidden');
    document.getElementById('profileContent').classList.remove('hidden');
  }

  async function fetchProfile(id) {
    try {
      const res = await fetch(`${apiBase}${config.ENDPOINTS.STUDENTS}/${encodeURIComponent(id)}`, {
        method: 'GET',
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });

      if (res.status === 401) {
        window.location.replace('login.html?reason=auth');
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !data.student) {
        document.getElementById('profileStatePanel').innerHTML = `
          <h3>Student unavailable</h3>
          <p>${escapeHtml(data.message || 'Record not found or access denied.')}</p>
          <a href="students.html" class="btn btn-primary btn-sm mt-2">Back to Students</a>
        `;
        return;
      }

      renderProfile(data.student);
    } catch {
      document.getElementById('profileStatePanel').innerHTML = `
        <h3>Connection error</h3>
        <p>Could not reach the backend server on port 5000.</p>
      `;
    }
  }

  function removeDocument(docId) {
    openModal({
      title: 'Remove Document?',
      bodyHtml: '<p>This will permanently delete the uploaded document file from storage.</p>',
      actions: [
        { label: 'Cancel', variant: 'secondary' },
        {
          label: 'Remove',
          variant: 'danger',
          onClick: async () => {
            const res = await fetch(
              `${apiBase}${config.ENDPOINTS.STUDENTS}/${encodeURIComponent(currentStudent.id)}/documents/${encodeURIComponent(docId)}`,
              { method: 'DELETE', credentials: 'include' }
            );
            const data = await res.json().catch(() => ({}));
            closeModal();
            if (!res.ok || !data.success) {
              showToast('Failed', data.message || 'Could not remove document.', 'danger');
              return;
            }
            showToast('Document Removed', 'File removed safely.', 'success');
            renderProfile(data.student);
          },
        },
      ],
    });
  }

  function openStatusModal() {
    const statuses = ['Active', 'Inactive', 'Graduated', 'Transferred', 'Suspended'];
    openModal({
      title: 'Update Student Status',
      bodyHtml: `
        <div class="field">
          <label for="newStatusSelect">Status for ${escapeHtml(currentStudent.fullName)}</label>
          <select id="newStatusSelect" class="field-select">
            ${statuses.map((s) => `<option value="${s}" ${s === currentStudent.status ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
        </div>
      `,
      actions: [
        { label: 'Cancel', variant: 'secondary' },
        {
          label: 'Update Status',
          variant: 'primary',
          onClick: async () => {
            const status = document.getElementById('newStatusSelect').value;
            const res = await fetch(
              `${apiBase}${config.ENDPOINTS.STUDENTS}/${encodeURIComponent(currentStudent.id)}/status`,
              {
                method: 'PATCH',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                body: JSON.stringify({ status }),
              }
            );
            const data = await res.json().catch(() => ({}));
            closeModal();
            if (!res.ok || !data.success) {
              showToast('Failed', data.message || 'Status update failed.', 'danger');
              return;
            }
            showToast('Status Updated', data.message, 'success');
            renderProfile(data.student);
          },
        },
      ],
    });
  }

  function openPromoteModal() {
    openModal({
      title: 'Promote Student (Preparation)',
      bodyHtml: `
        <p>Current: <strong>${escapeHtml(currentStudent.classId)} — Section ${escapeHtml(currentStudent.sectionId)}</strong> (${escapeHtml(currentStudent.academicSession)})</p>
        <div id="promoteFeedback"></div>
        <div class="field mt-2">
          <label for="promoteSession">Target Academic Session</label>
          <input type="text" id="promoteSession" class="field-input" placeholder="2027-2028" />
        </div>
        <div class="form-grid-2 mt-2">
          <div class="field">
            <label for="promoteClass">Target Class</label>
            <select id="promoteClass" class="field-select">
              ${Array.from({ length: 12 }, (_, i) => `Grade ${i + 1}`)
                .map((g) => `<option value="${g}">${g}</option>`)
                .join('')}
            </select>
          </div>
          <div class="field">
            <label for="promoteSection">Target Section</label>
            <select id="promoteSection" class="field-select">
              ${['A', 'B', 'C', 'D'].map((s) => `<option value="${s}" ${s === currentStudent.sectionId ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="field mt-2">
          <label for="promoteRoll">New Roll Number (optional)</label>
          <input type="text" id="promoteRoll" class="field-input" />
        </div>
      `,
      actions: [
        { label: 'Cancel', variant: 'secondary' },
        {
          label: 'Confirm Promotion',
          variant: 'primary',
          onClick: async () => {
            const payload = {
              toSession: document.getElementById('promoteSession').value.trim(),
              toClass: document.getElementById('promoteClass').value,
              toSection: document.getElementById('promoteSection').value,
              rollNumber: document.getElementById('promoteRoll').value.trim(),
            };
            const res = await fetch(
              `${apiBase}${config.ENDPOINTS.STUDENTS}/${encodeURIComponent(currentStudent.id)}/promote`,
              {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                body: JSON.stringify(payload),
              }
            );
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) {
              document.getElementById('promoteFeedback').innerHTML = `<div class="alert alert-danger mt-2">${escapeHtml(data.message || 'Promotion failed.')}</div>`;
              return;
            }
            closeModal();
            showToast('Student Promoted', data.message, 'success');
            renderProfile(data.student);
          },
        },
      ],
    });
  }

  function confirmDelete() {
    openModal({
      title: 'Delete Student Record?',
      bodyHtml: `<p>Soft-delete <strong>${escapeHtml(currentStudent.fullName)}</strong>? The record will be marked inactive and removed from active lists.</p>`,
      actions: [
        { label: 'Cancel', variant: 'secondary' },
        {
          label: 'Confirm Delete',
          variant: 'danger',
          onClick: async () => {
            const res = await fetch(`${apiBase}${config.ENDPOINTS.STUDENTS}/${encodeURIComponent(currentStudent.id)}`, {
              method: 'DELETE',
              credentials: 'include',
            });
            const data = await res.json().catch(() => ({}));
            closeModal();
            if (!res.ok || !data.success) {
              showToast('Delete Failed', data.message || 'Unable to delete student.', 'danger');
              return;
            }
            showToast('Student Deleted', data.message, 'success');
            window.setTimeout(() => { window.location.href = 'students.html'; }, 400);
          },
        },
      ],
    });
  }

  document.addEventListener('DOMContentLoaded', async () => {
    currentUser = await requireAuth();
    if (!currentUser) return;

    canManage = currentUser.role === 'SUPER_ADMIN' || currentUser.role === 'SCHOOL_ADMIN';
    initAppShell(currentUser);

    if (!canManage) {
      const navAdd = document.getElementById('navAddStudentItem');
      if (navAdd) navAdd.classList.add('hidden');
    }

    const params = new URLSearchParams(window.location.search);
    const id = params.get('id');

    // Part 11: Students viewing student-profile.html ALWAYS load their own read-only profile
    if (currentUser.role === 'STUDENT') {
      const adminActions = document.getElementById('adminProfileActions');
      if (adminActions) adminActions.classList.add('hidden');
      const backLink = document.querySelector('.back-link');
      if (backLink) {
        backLink.setAttribute('href', 'student-portal.html');
        backLink.innerHTML = '&larr; Back to Student Portal';
      }
      const res = await fetch(`${apiBase}/student-portal/profile`, {
        method: 'GET',
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
      const payload = await res.json().catch(() => ({}));
      const statePanel = document.getElementById('profileStatePanel');
      const content = document.getElementById('profileContent');
      if (res.ok && payload.success && payload.data) {
        renderProfile(payload.data);
        if (statePanel) statePanel.classList.add('hidden');
        if (content) content.classList.remove('hidden');
      } else {
        if (statePanel) statePanel.innerHTML = `<p>${escapeHtml(payload.message || 'Could not load your student profile.')}</p>`;
        showToast('Profile Unavailable', payload.message || 'Could not load your student profile.', 'danger');
      }
      return;
    }

    if (!id) {
      window.location.replace('students.html');
      return;
    }

    document.getElementById('changeStatusBtn').addEventListener('click', openStatusModal);
    document.getElementById('promoteStudentBtn').addEventListener('click', openPromoteModal);
    document.getElementById('deleteStudentBtn').addEventListener('click', confirmDelete);

    fetchProfile(id);
  });
})();
