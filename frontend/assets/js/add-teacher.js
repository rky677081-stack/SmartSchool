/**
 * SmartSchool Add / Edit Teacher & Staff Form (add-teacher.js)
 */
(function () {
  'use strict';

  const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
  const MAX_DOC_BYTES = 5 * 1024 * 1024;
  const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
  const DOC_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

  const { config, escapeHtml, requireAuth, initAppShell, showToast } = window.SmartSchool;
  const apiBase = config.API_BASE_URL;
  let currentUser = null;
  let editingId = null;

  function showAlert(type, message) {
    const area = document.getElementById('formAlertArea');
    area.innerHTML = message
      ? `<div class="alert alert-${escapeHtml(type)}" role="alert"><div>${escapeHtml(message)}</div></div>`
      : '';
    if (message) area.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function toDateInput(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : d.toISOString().split('T')[0];
  }

  function setLoading(isLoading) {
    const btn = document.getElementById('submitTeacherBtn');
    const spinner = document.getElementById('submitTeacherSpinner');
    const text = document.getElementById('submitTeacherText');
    btn.disabled = isLoading;
    spinner.classList.toggle('hidden', !isLoading);
    text.textContent = isLoading ? 'Saving...' : editingId ? 'Save Changes' : 'Add Staff Member';
  }

  function validateFiles() {
    const photo = document.getElementById('profilePhoto').files[0];
    if (photo) {
      if (!IMAGE_TYPES.has(photo.type)) return 'Profile photo must be JPG, PNG, or WebP.';
      if (photo.size > MAX_PHOTO_BYTES) return 'Profile photo must be 2 MB or smaller.';
    }
    for (const [id, label] of [
      ['resume', 'Resume'],
      ['qualificationCertificate', 'Qualification certificate'],
      ['idProof', 'ID proof'],
    ]) {
      const f = document.getElementById(id).files[0];
      if (f) {
        if (!DOC_TYPES.has(f.type)) return `${label} must be PDF, JPG, PNG, or WebP.`;
        if (f.size > MAX_DOC_BYTES) return `${label} must be 5 MB or smaller.`;
      }
    }
    const others = document.getElementById('otherDocuments').files;
    if (others.length > 3) return 'You can upload at most 3 other documents.';
    for (const f of others) {
      if (!DOC_TYPES.has(f.type)) return `"${f.name}" must be PDF, JPG, PNG, or WebP.`;
      if (f.size > MAX_DOC_BYTES) return `"${f.name}" exceeds 5 MB.`;
    }
    return null;
  }

  function validateForm() {
    const form = document.getElementById('teacherForm');
    form.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));

    const required = [
      'firstName', 'lastName', 'email', 'phone',
      'employeeId', 'designation', 'department', 'qualification', 'joiningDate',
    ];
    if (currentUser.role === 'SUPER_ADMIN' && !editingId) {
      required.push('schoolId');
    }

    for (const id of required) {
      const el = document.getElementById(id);
      if (!el.value.trim()) {
        el.classList.add('is-invalid');
        el.focus();
        return 'Please complete all required fields marked with *.';
      }
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(document.getElementById('email').value.trim())) {
      document.getElementById('email').classList.add('is-invalid');
      return 'Please enter a valid email address.';
    }

    if (currentUser.role === 'SUPER_ADMIN' && !editingId) {
      const sid = document.getElementById('schoolId').value.trim().toUpperCase();
      document.getElementById('schoolId').value = sid;
      if (!/^[A-Z0-9]{7}$/.test(sid)) {
        document.getElementById('schoolId').classList.add('is-invalid');
        return 'School ID must be a 7-character code (A-Z and 0-9).';
      }
    }

    return validateFiles();
  }

  async function loadTeacher(id) {
    try {
      const res = await fetch(`${apiBase}${config.ENDPOINTS.TEACHERS}/${encodeURIComponent(id)}`, {
        method: 'GET',
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
      if (res.status === 401) {
        window.location.replace('login.html?reason=auth');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !data.teacher) {
        showAlert('danger', data.message || 'Could not load staff record.');
        document.getElementById('submitTeacherBtn').disabled = true;
        return;
      }
      const t = data.teacher;
      const fields = [
        'firstName', 'middleName', 'lastName', 'email', 'phone', 'gender',
        'address', 'city', 'state', 'postalCode', 'employeeId', 'designation',
        'department', 'qualification', 'specialization', 'experienceYears',
        'employmentType', 'status',
      ];
      fields.forEach((f) => {
        const el = document.getElementById(f);
        if (el && t[f] !== undefined && t[f] !== null) el.value = t[f];
      });
      document.getElementById('dateOfBirth').value = toDateInput(t.dateOfBirth);
      document.getElementById('joiningDate').value = toDateInput(t.joiningDate);
      if (t.salary) {
        document.getElementById('salaryAmount').value = t.salary.amount ?? '';
        document.getElementById('salaryCurrency').value = t.salary.currency || 'INR';
        document.getElementById('salaryFrequency').value = t.salary.payFrequency || 'Monthly';
      }
    } catch {
      showAlert('danger', 'Could not reach backend server.');
    }
  }

  document.addEventListener('DOMContentLoaded', async () => {
    currentUser = await requireAuth();
    if (!currentUser) return;

    if (currentUser.role !== 'SUPER_ADMIN' && currentUser.role !== 'SCHOOL_ADMIN') {
      window.location.replace('teachers.html');
      return;
    }

    initAppShell(currentUser);

    // Photo preview
    const photoInput = document.getElementById('profilePhoto');
    photoInput.addEventListener('change', () => {
      const f = photoInput.files[0];
      const row = document.getElementById('photoPreviewRow');
      if (!f || !IMAGE_TYPES.has(f.type)) {
        row.classList.add('hidden');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        document.getElementById('photoPreviewImg').src = reader.result;
        document.getElementById('photoPreviewName').textContent = `${f.name} (${(f.size / 1024).toFixed(1)} KB)`;
        row.classList.remove('hidden');
      };
      reader.readAsDataURL(f);
    });

    editingId = new URLSearchParams(window.location.search).get('id');
    if (!editingId) {
      document.getElementById('joiningDate').value = toDateInput(new Date());
      if (currentUser.role === 'SUPER_ADMIN') {
        document.getElementById('schoolIdFieldWrap').classList.remove('hidden');
      }
    } else {
      document.getElementById('formPageTitle').textContent = 'Edit Staff Member';
      document.getElementById('formPageSubtitle').textContent = 'Update employment details, restricted salary, or upload additional documents.';
      document.getElementById('submitTeacherText').textContent = 'Save Changes';
      document.getElementById('employeeId').readOnly = true;
      document.getElementById('employeeIdLockedHint').classList.remove('hidden');
      document.getElementById('createAccountWrap').classList.add('hidden');
      await loadTeacher(editingId);
    }

    document.getElementById('teacherForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      showAlert('', '');
      const errMsg = validateForm();
      if (errMsg) {
        showAlert('danger', errMsg);
        return;
      }

      const formData = new FormData(e.target);
      if (editingId) {
        formData.delete('employeeId');
        formData.delete('schoolId');
        formData.delete('createAccount');
      } else if (currentUser.role !== 'SUPER_ADMIN') {
        formData.delete('schoolId');
      }

      setLoading(true);
      try {
        const url = editingId
          ? `${apiBase}${config.ENDPOINTS.TEACHERS}/${encodeURIComponent(editingId)}`
          : `${apiBase}${config.ENDPOINTS.TEACHERS}`;
        const res = await fetch(url, {
          method: editingId ? 'PUT' : 'POST',
          credentials: 'include',
          body: formData,
        });
        if (res.status === 401) {
          window.location.replace('login.html?reason=auth');
          return;
        }
        const data = await res.json().catch(() => ({}));
        setLoading(false);

        if (!res.ok || !data.success) {
          showAlert('danger', data.message || 'Unable to save staff record.');
          return;
        }

        const msg = data.accountSetup && data.accountSetup.message
          ? `${data.message} ${data.accountSetup.message}`
          : data.message;
        showToast(editingId ? 'Staff Updated' : 'Staff Added', msg, 'success', 6000);

        const targetId = data.teacher && data.teacher.id;
        window.setTimeout(() => {
          window.location.href = targetId
            ? `teacher-profile.html?id=${encodeURIComponent(targetId)}`
            : 'teachers.html';
        }, 450);
      } catch {
        setLoading(false);
        showAlert('danger', 'Could not reach backend server.');
      }
    });
  });
})();
