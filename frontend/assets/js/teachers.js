/**
 * SmartSchool Teachers & Staff Directory (teachers.js)
 * Fetches real records and statistics from MongoDB Atlas via /api/teachers.
 */
(function () {
  'use strict';

  const {
    config,
    escapeHtml,
    formatShortDate,
    getInitials,
    toBackendUrl,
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

  function teacherStatusBadge(status) {
    switch (status) {
      case 'Active': return 'success';
      case 'On Leave': return 'info';
      case 'Inactive': return 'warning';
      case 'Archived': return 'neutral';
      default: return 'neutral';
    }
  }

  function showAlert(type, message) {
    const area = document.getElementById('teachersAlertArea');
    if (!area) return;
    area.innerHTML = message
      ? `<div class="alert alert-${escapeHtml(type)}" role="alert"><div>${escapeHtml(message)}</div></div>`
      : '';
  }

  function showState(mode, title, message) {
    const panel = document.getElementById('teachersStatePanel');
    const wrap = document.getElementById('teachersTableWrapper');
    if (mode === 'table') {
      panel.classList.add('hidden');
      wrap.classList.remove('hidden');
      return;
    }
    wrap.classList.add('hidden');
    panel.classList.remove('hidden');
    if (mode === 'loading') {
      panel.innerHTML = `<div class="state-spinner" aria-hidden="true"></div><p>${escapeHtml(message)}</p>`;
    } else {
      panel.innerHTML = `
        <h3>${escapeHtml(title)}</h3>
        <p>${escapeHtml(message)}</p>
        ${canManage && mode === 'empty' ? '<a href="add-teacher.html" class="btn btn-primary btn-sm mt-2">Add First Staff Member</a>' : ''}
      `;
    }
  }

  function buildParams() {
    const params = new URLSearchParams();
    params.set('page', String(currentPage));
    params.set('limit', String(pageLimit));

    const q = document.getElementById('searchQuery').value.trim();
    const designation = document.getElementById('filterDesignation').value;
    const department = document.getElementById('filterDepartment').value.trim();
    const status = document.getElementById('filterStatus').value;
    const employmentType = document.getElementById('filterEmploymentType').value;

    if (q) params.set('q', q);
    if (designation) params.set('designation', designation);
    if (department) params.set('department', department);
    if (status) {
      params.set('status', status);
      if (status === 'Archived') params.set('includeArchived', 'true');
    }
    if (employmentType) params.set('employmentType', employmentType);

    return params;
  }

  function renderChipGroup(containerId, items, keyField, activeValue, onSelect) {
    const el = document.getElementById(containerId);
    if (!el) return;
    if (!items || !items.length) {
      el.innerHTML = `<span class="text-muted" style="font-size:0.84rem;">No records yet.</span>`;
      return;
    }
    el.innerHTML = items
      .map(
        (item) => `
          <button type="button" class="class-count-chip ${activeValue === item[keyField] ? 'is-active' : ''}" data-chip-val="${escapeHtml(item[keyField])}">
            <span>${escapeHtml(item[keyField])}</span>
            <strong>${item.count}</strong>
          </button>
        `
      )
      .join('');
    el.querySelectorAll('[data-chip-val]').forEach((btn) => {
      btn.addEventListener('click', () => onSelect(btn.dataset.chipVal));
    });
  }

  async function loadStats() {
    try {
      const res = await fetch(`${apiBase}${config.ENDPOINTS.TEACHER_STATS}`, {
        method: 'GET',
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
      if (res.status === 401) {
        window.location.replace('login.html?reason=auth');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) return;

      const s = data.stats;
      document.getElementById('statTotalTeachers').textContent = s.totalTeachers.toLocaleString();
      document.getElementById('statActiveTeachers').textContent = s.activeTeachers.toLocaleString();
      document.getElementById('statInactiveTeachers').textContent = s.inactiveTeachers.toLocaleString();
      document.getElementById('statNewTeachers').textContent = s.newTeachers.toLocaleString();

      const activeDes = document.getElementById('filterDesignation').value;
      const activeDept = document.getElementById('filterDepartment').value.trim();

      renderChipGroup('designationChipsWrap', s.byDesignation, 'designation', activeDes, (val) => {
        const sel = document.getElementById('filterDesignation');
        sel.value = sel.value === val ? '' : val;
        currentPage = 1;
        loadTeachers();
        loadStats();
      });

      renderChipGroup('departmentChipsWrap', s.byDepartment, 'department', activeDept, (val) => {
        const inp = document.getElementById('filterDepartment');
        inp.value = inp.value.trim() === val ? '' : val;
        currentPage = 1;
        loadTeachers();
        loadStats();
      });
    } catch {
      // Errors surfaced by main table loader
    }
  }

  function renderTable(teachers) {
    const tbody = document.getElementById('teachersTableBody');
    tbody.innerHTML = teachers
      .map((t) => {
        const avatarHtml = t.profilePhoto && t.profilePhoto.url
          ? `<img src="${escapeHtml(toBackendUrl(t.profilePhoto.url))}" alt="" class="student-avatar-img" />`
          : `<span class="student-avatar" aria-hidden="true">${escapeHtml(getInitials(t.fullName))}</span>`;

        const classesText = Array.isArray(t.assignedClasses) && t.assignedClasses.length
          ? t.assignedClasses.slice(0, 2).map((c) => `${escapeHtml(c.classId)}-${escapeHtml(c.sectionId)}`).join(', ') +
            (t.assignedClasses.length > 2 ? ` +${t.assignedClasses.length - 2}` : '')
          : '<span class="text-muted">None</span>';

        const editBtn = canManage
          ? `<a href="add-teacher.html?id=${encodeURIComponent(t.id)}" class="btn btn-secondary btn-sm">Edit</a>`
          : '';
        const archiveBtn = canManage && !t.isArchived
          ? `<button type="button" class="btn btn-ghost btn-sm text-danger" data-archive-id="${escapeHtml(t.id)}" data-archive-name="${escapeHtml(t.fullName)}">Archive</button>`
          : '';

        return `
          <tr>
            <td>
              <div class="student-cell">
                ${avatarHtml}
                <div>
                  <span class="student-name">${escapeHtml(t.fullName)}</span>
                  <span class="student-id">${escapeHtml(t.email)} • Joined ${escapeHtml(formatShortDate(t.joiningDate))}</span>
                </div>
              </div>
            </td>
            <td><strong>${escapeHtml(t.employeeId)}</strong></td>
            <td>${escapeHtml(t.designation)}</td>
            <td>${escapeHtml(t.department)}</td>
            <td>${classesText}</td>
            <td><span class="badge badge-${teacherStatusBadge(t.status)}"><span class="badge-dot"></span>${escapeHtml(t.status)}</span></td>
            <td>
              <div class="table-actions">
                <a href="teacher-profile.html?id=${encodeURIComponent(t.id)}" class="btn btn-ghost btn-sm">View</a>
                ${editBtn}
                ${archiveBtn}
              </div>
            </td>
          </tr>
        `;
      })
      .join('');

    tbody.querySelectorAll('[data-archive-id]').forEach((btn) => {
      btn.addEventListener('click', () => confirmArchive(btn.dataset.archiveId, btn.dataset.archiveName));
    });
  }

  function updatePagination(pagination) {
    const total = pagination.total || 0;
    const start = total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
    const end = Math.min(total, pagination.page * pagination.limit);

    document.getElementById('paginationSummary').textContent = `Showing ${start}–${end} of ${total} staff member${total === 1 ? '' : 's'}`;
    document.getElementById('pageIndicator').textContent = `Page ${pagination.page} / ${pagination.totalPages}`;
    document.getElementById('prevPageBtn').disabled = !pagination.hasPrevPage;
    document.getElementById('nextPageBtn').disabled = !pagination.hasNextPage;
  }

  async function loadTeachers() {
    showAlert('', '');
    showState('loading', '', 'Loading teachers & staff from MongoDB Atlas...');

    try {
      const res = await fetch(`${apiBase}${config.ENDPOINTS.TEACHERS}?${buildParams().toString()}`, {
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
        showAlert('danger', data.message || 'Unable to load staff directory.');
        showState('error', 'Unable to load directory', data.message || 'Access denied or server error.');
        return;
      }

      updatePagination(data.pagination);

      if (!data.teachers || !data.teachers.length) {
        showState(
          'empty',
          'No staff records found',
          currentUser.role === 'TEACHER'
            ? 'No staff profile is linked to your account yet.'
            : 'No teachers or staff members match your current filters.'
        );
        return;
      }

      renderTable(data.teachers);
      showState('table');
    } catch {
      showAlert('danger', 'Could not reach backend server on port 5000.');
      showState('error', 'Connection error', 'Ensure npm run dev is running.');
    }
  }

  function confirmArchive(id, name) {
    openModal({
      title: 'Archive Staff Record?',
      bodyHtml: `
        <p>Archive <strong>${escapeHtml(name)}</strong>?</p>
        <p class="text-muted">The staff record will be marked <strong>Archived</strong> and any linked login account will be deactivated.</p>
      `,
      actions: [
        { label: 'Cancel', variant: 'secondary' },
        {
          label: 'Archive',
          variant: 'danger',
          onClick: async () => {
            const res = await fetch(`${apiBase}${config.ENDPOINTS.TEACHERS}/${encodeURIComponent(id)}`, {
              method: 'DELETE',
              credentials: 'include',
            });
            const data = await res.json().catch(() => ({}));
            closeModal();
            if (!res.ok || !data.success) {
              showToast('Archive Failed', data.message || 'Unable to archive staff record.', 'danger');
              return;
            }
            showToast('Archived', data.message, 'success');
            loadTeachers();
            loadStats();
          },
        },
      ],
    });
  }

  function bindEvents() {
    document.getElementById('searchQuery').addEventListener('input', () => {
      window.clearTimeout(searchDebounce);
      searchDebounce = window.setTimeout(() => {
        currentPage = 1;
        loadTeachers();
      }, 280);
    });

    ['filterDesignation', 'filterStatus', 'filterEmploymentType'].forEach((id) => {
      document.getElementById(id).addEventListener('change', () => {
        currentPage = 1;
        loadTeachers();
        if (id === 'filterDesignation') loadStats();
      });
    });

    document.getElementById('filterDepartment').addEventListener('change', () => {
      currentPage = 1;
      loadTeachers();
      loadStats();
    });

    document.getElementById('resetFiltersBtn').addEventListener('click', () => {
      document.getElementById('searchQuery').value = '';
      document.getElementById('filterDesignation').value = '';
      document.getElementById('filterDepartment').value = '';
      document.getElementById('filterStatus').value = '';
      document.getElementById('filterEmploymentType').value = '';
      currentPage = 1;
      loadTeachers();
      loadStats();
    });

    document.getElementById('prevPageBtn').addEventListener('click', () => {
      if (currentPage > 1) {
        currentPage -= 1;
        loadTeachers();
      }
    });

    document.getElementById('nextPageBtn').addEventListener('click', () => {
      currentPage += 1;
      loadTeachers();
    });

    document.getElementById('refreshTeachersBtn').addEventListener('click', () => {
      loadTeachers();
      loadStats();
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

    if (canManage) {
      document.getElementById('addTeacherBtn').classList.remove('hidden');
    } else {
      const navAdd = document.getElementById('navAddTeacherItem');
      if (navAdd) navAdd.classList.add('hidden');
    }

    bindEvents();
    loadStats();
    loadTeachers();
    updateHealthIndicators();
  });
})();
