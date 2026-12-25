/**
 * SmartSchool Students List Page (students.js)
 * Connects to MongoDB Atlas via /api/students and /api/students/stats.
 */
(function () {
  'use strict';

  const {
    config,
    escapeHtml,
    formatShortDate,
    getInitials,
    toBackendUrl,
    statusBadgeVariant,
    requireAuth,
    initAppShell,
    showToast,
    openModal,
    closeModal,
    updateHealthIndicators,
  } = window.SmartSchool;

  const apiBase = config.API_BASE_URL;
  let currentUser = null;
  let canManage = false;
  let currentPage = 1;
  const pageLimit = 10;
  let searchDebounce = null;

  function showAlert(type, message) {
    const el = document.getElementById('studentsAlertArea');
    if (!el) return;
    if (!message) {
      el.innerHTML = '';
      return;
    }
    el.innerHTML = `<div class="alert alert-${escapeHtml(type)}" role="alert"><div>${escapeHtml(message)}</div></div>`;
  }

  function showState(mode, title, message) {
    const panel = document.getElementById('studentsStatePanel');
    const wrapper = document.getElementById('studentsTableWrapper');
    if (!panel || !wrapper) return;

    if (mode === 'table') {
      panel.classList.add('hidden');
      wrapper.classList.remove('hidden');
      return;
    }

    wrapper.classList.add('hidden');
    panel.classList.remove('hidden');

    if (mode === 'loading') {
      panel.innerHTML = `<div class="state-spinner" aria-hidden="true"></div><p>${escapeHtml(message || 'Loading students...')}</p>`;
    } else {
      panel.innerHTML = `
        <h3>${escapeHtml(title)}</h3>
        <p>${escapeHtml(message)}</p>
        ${canManage && mode === 'empty' ? '<a href="add-student.html" class="btn btn-primary btn-sm mt-2">Add First Student</a>' : ''}
      `;
    }
  }

  function getFilterParams() {
    const params = new URLSearchParams();
    params.set('page', String(currentPage));
    params.set('limit', String(pageLimit));

    const q = document.getElementById('searchQuery').value.trim();
    const classId = document.getElementById('filterClass').value;
    const sectionId = document.getElementById('filterSection').value;
    const status = document.getElementById('filterStatus').value;
    const academicSession = document.getElementById('filterSession').value.trim();

    if (q) params.set('q', q);
    if (classId) params.set('classId', classId);
    if (sectionId) params.set('sectionId', sectionId);
    if (status) params.set('status', status);
    if (academicSession) params.set('academicSession', academicSession);

    return params;
  }

  async function loadStats() {
    try {
      const res = await fetch(`${apiBase}${config.ENDPOINTS.STUDENT_STATS}`, {
        method: 'GET',
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });

      if (res.status === 401) {
        window.location.replace('login.html?reason=auth');
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        return;
      }

      const s = data.stats;
      document.getElementById('statTotalStudents').textContent = s.totalStudents.toLocaleString();
      document.getElementById('statActiveStudents').textContent = s.activeStudents.toLocaleString();
      document.getElementById('statInactiveStudents').textContent = s.inactiveStudents.toLocaleString();
      document.getElementById('statNewAdmissions').textContent = s.newAdmissions.toLocaleString();

      const wrap = document.getElementById('classBreakdownWrap');
      const activeClass = document.getElementById('filterClass').value;

      if (!s.classWiseCounts || !s.classWiseCounts.length) {
        wrap.innerHTML = `<span class="text-muted" style="font-size:0.84rem;">No students admitted yet. Add your first student to see class counts.</span>`;
        return;
      }

      wrap.innerHTML = s.classWiseCounts
        .map(
          (item) => `
            <button type="button" class="class-count-chip ${activeClass === item.classId ? 'is-active' : ''}" data-class-chip="${escapeHtml(item.classId)}">
              <span>${escapeHtml(item.classId)}</span>
              <strong>${item.count}</strong>
            </button>
          `
        )
        .join('');

      wrap.querySelectorAll('[data-class-chip]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const select = document.getElementById('filterClass');
          const nextVal = select.value === btn.dataset.classChip ? '' : btn.dataset.classChip;
          select.value = nextVal;
          currentPage = 1;
          loadStudents();
          loadStats();
        });
      });
    } catch {
      // Handled by main list error state
    }
  }

  function renderStudentsTable(students) {
    const tbody = document.getElementById('studentsTableBody');
    tbody.innerHTML = students
      .map((student) => {
        const avatarHtml = student.profilePhoto && student.profilePhoto.url
          ? `<img src="${escapeHtml(toBackendUrl(student.profilePhoto.url))}" alt="" class="student-avatar-img" />`
          : `<span class="student-avatar" aria-hidden="true">${escapeHtml(getInitials(student.fullName))}</span>`;

        const badge = statusBadgeVariant(student.status);
        const editBtn = canManage
          ? `<a href="add-student.html?id=${encodeURIComponent(student.id)}" class="btn btn-secondary btn-sm">Edit</a>`
          : '';
        const deleteBtn = canManage
          ? `<button type="button" class="btn btn-ghost btn-sm text-danger" data-delete-id="${escapeHtml(student.id)}" data-delete-name="${escapeHtml(student.fullName)}">Delete</button>`
          : '';

        return `
          <tr>
            <td>
              <div class="student-cell">
                ${avatarHtml}
                <div>
                  <span class="student-name">${escapeHtml(student.fullName)}</span>
                  <span class="student-id">${escapeHtml(student.email || `Admitted ${formatShortDate(student.admissionDate)}`)}</span>
                </div>
              </div>
            </td>
            <td><strong>${escapeHtml(student.admissionNumber)}</strong></td>
            <td>${escapeHtml(student.classId)} — ${escapeHtml(student.sectionId)}${student.rollNumber ? ` <span class="text-muted">(#${escapeHtml(student.rollNumber)})</span>` : ''}</td>
            <td>${escapeHtml(student.academicSession)}</td>
            <td>
              <div>${escapeHtml(student.parentName)}</div>
              <div class="student-id">${escapeHtml(student.parentPhone)}</div>
            </td>
            <td><span class="badge badge-${badge}"><span class="badge-dot"></span>${escapeHtml(student.status)}</span></td>
            <td>
              <div class="table-actions">
                <a href="student-profile.html?id=${encodeURIComponent(student.id)}" class="btn btn-ghost btn-sm">View</a>
                ${editBtn}
                ${deleteBtn}
              </div>
            </td>
          </tr>
        `;
      })
      .join('');

    tbody.querySelectorAll('[data-delete-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        confirmDeleteStudent(btn.dataset.deleteId, btn.dataset.deleteName);
      });
    });
  }

  function updatePagination(pagination) {
    const summary = document.getElementById('paginationSummary');
    const indicator = document.getElementById('pageIndicator');
    const prevBtn = document.getElementById('prevPageBtn');
    const nextBtn = document.getElementById('nextPageBtn');

    const total = pagination.total || 0;
    const start = total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
    const end = Math.min(total, pagination.page * pagination.limit);

    summary.textContent = `Showing ${start}–${end} of ${total} student${total === 1 ? '' : 's'}`;
    indicator.textContent = `Page ${pagination.page} / ${pagination.totalPages}`;
    prevBtn.disabled = !pagination.hasPrevPage;
    nextBtn.disabled = !pagination.hasNextPage;
  }

  async function loadStudents() {
    showAlert('', '');
    showState('loading', '', 'Loading students from MongoDB Atlas...');

    try {
      const params = getFilterParams();
      const res = await fetch(`${apiBase}${config.ENDPOINTS.STUDENTS}?${params.toString()}`, {
        method: 'GET',
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });

      if (res.status === 401) {
        window.location.replace('login.html?reason=auth');
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        showAlert('danger', data.message || 'Failed to load students.');
        showState('error', 'Unable to load students', data.message || 'Please try again.');
        return;
      }

      updatePagination(data.pagination);

      if (!data.students || data.students.length === 0) {
        const hasFilters =
          document.getElementById('searchQuery').value.trim() ||
          document.getElementById('filterClass').value ||
          document.getElementById('filterSection').value ||
          document.getElementById('filterStatus').value ||
          document.getElementById('filterSession').value.trim();

        showState(
          'empty',
          hasFilters ? 'No matching students' : 'No students found',
          hasFilters
            ? 'Try clearing or adjusting your search and filter criteria.'
            : currentUser.role === 'TEACHER'
              ? 'No students are assigned to your classes yet.'
              : 'There are no student records in the database yet.'
        );
        return;
      }

      renderStudentsTable(data.students);
      showState('table');
    } catch {
      showAlert('danger', 'Could not reach the SmartSchool backend server. Ensure npm run dev is running.');
      showState('error', 'Connection error', 'Backend server could not be reached on port 5000.');
    }
  }

  function confirmDeleteStudent(id, name) {
    openModal({
      title: 'Delete Student Record?',
      bodyHtml: `
        <p>Are you sure you want to soft-delete <strong>${escapeHtml(name)}</strong>?</p>
        <p class="text-muted">The student will be marked inactive and removed from active lists while keeping an audit trail safely in MongoDB.</p>
      `,
      actions: [
        { label: 'Cancel', variant: 'secondary' },
        {
          label: 'Confirm Delete',
          variant: 'danger',
          onClick: async () => {
            try {
              const res = await fetch(`${apiBase}${config.ENDPOINTS.STUDENTS}/${encodeURIComponent(id)}`, {
                method: 'DELETE',
                credentials: 'include',
                headers: { Accept: 'application/json' },
              });
              if (res.status === 401) {
                window.location.replace('login.html?reason=auth');
                return;
              }
              const data = await res.json().catch(() => ({}));
              closeModal();
              if (!res.ok || !data.success) {
                showToast('Delete Failed', data.message || 'Unable to delete student.', 'danger');
                return;
              }
              showToast('Student Deleted', data.message || 'Student soft-deleted successfully.', 'success');
              loadStudents();
              loadStats();
            } catch {
              closeModal();
              showToast('Connection Error', 'Could not reach backend server.', 'danger');
            }
          },
        },
      ],
    });
  }

  function bindEvents() {
    const searchInput = document.getElementById('searchQuery');
    searchInput.addEventListener('input', () => {
      window.clearTimeout(searchDebounce);
      searchDebounce = window.setTimeout(() => {
        currentPage = 1;
        loadStudents();
      }, 280);
    });

    ['filterClass', 'filterSection', 'filterStatus'].forEach((id) => {
      document.getElementById(id).addEventListener('change', () => {
        currentPage = 1;
        loadStudents();
        if (id === 'filterClass') loadStats();
      });
    });

    document.getElementById('filterSession').addEventListener('change', () => {
      currentPage = 1;
      loadStudents();
    });

    document.getElementById('resetFiltersBtn').addEventListener('click', () => {
      document.getElementById('searchQuery').value = '';
      document.getElementById('filterClass').value = '';
      document.getElementById('filterSection').value = '';
      document.getElementById('filterStatus').value = '';
      document.getElementById('filterSession').value = '';
      currentPage = 1;
      loadStudents();
      loadStats();
    });

    document.getElementById('prevPageBtn').addEventListener('click', () => {
      if (currentPage > 1) {
        currentPage -= 1;
        loadStudents();
      }
    });

    document.getElementById('nextPageBtn').addEventListener('click', () => {
      currentPage += 1;
      loadStudents();
    });

    document.getElementById('refreshStudentsBtn').addEventListener('click', () => {
      loadStudents();
      loadStats();
    });
  }

  document.addEventListener('DOMContentLoaded', async () => {
    currentUser = await requireAuth();
    if (!currentUser) return;

    canManage = currentUser.role === 'SUPER_ADMIN' || currentUser.role === 'SCHOOL_ADMIN';
    initAppShell(currentUser);

    if (canManage) {
      document.getElementById('addStudentBtn').classList.remove('hidden');
    } else {
      const navAdd = document.getElementById('navAddStudentItem');
      if (navAdd) navAdd.classList.add('hidden');
    }

    bindEvents();
    loadStats();
    loadStudents();
    updateHealthIndicators();
  });
})();
