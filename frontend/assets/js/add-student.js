/**
 * SmartSchool Add / Edit Student Admission Form (add-student.js)
 * Supports creating new admissions (POST /api/students) and editing existing
 * students via ?id=<studentId> (PUT /api/students/:id) with validated file uploads.
 */
(function () {
  'use strict';

  const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
  const MAX_DOC_BYTES = 5 * 1024 * 1024;
  const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
  const DOC_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

  const {
    config,
    escapeHtml,
    requireAuth,
    initAppShell,
    showToast,
  } = window.SmartSchool;

  const apiBase = config.API_BASE_URL;
  let editingId = null;
  let currentUser = null;

  function showFormAlert(type, message) {
    const area = document.getElementById('formAlertArea');
    if (!area) return;
    if (!message) {
      area.innerHTML = '';
      return;
    }
    area.innerHTML = `<div class="alert alert-${escapeHtml(type)}" role="alert"><div>${escapeHtml(message)}</div></div>`;
    area.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function setLoading(isLoading) {
    const btn = document.getElementById('submitStudentBtn');
    const spinner = document.getElementById('submitStudentSpinner');
    const text = document.getElementById('submitStudentText');
    btn.disabled = isLoading;
    spinner.classList.toggle('hidden', !isLoading);
    text.textContent = isLoading
      ? 'Saving...'
      : editingId
        ? 'Save Changes'
        : 'Admit Student';
  }

  function toDateInputValue(isoDate) {
    if (!isoDate) return '';
    const d = new Date(isoDate);
    if (Number.isNaN(d.getTime())) return '';
    return d.toISOString().split('T')[0];
  }

  function validateFiles() {
    const photo = document.getElementById('profilePhoto').files[0];
    if (photo) {
      if (!IMAGE_TYPES.has(photo.type)) return 'Profile photo must be a JPG, PNG, or WebP image.';
      if (photo.size > MAX_PHOTO_BYTES) return 'Profile photo must be 2 MB or smaller.';
    }

    const singleDocs = [
      ['birthCertificate', 'Birth certificate'],
      ['previousSchoolCertificate', 'Previous school certificate'],
    ];
    for (const [id, label] of singleDocs) {
      const f = document.getElementById(id).files[0];
      if (f) {
        if (!DOC_TYPES.has(f.type)) return `${label} must be a PDF, JPG, PNG, or WebP file.`;
        if (f.size > MAX_DOC_BYTES) return `${label} must be 5 MB or smaller.`;
      }
    }

    const others = document.getElementById('otherDocuments').files;
    if (others.length > 3) {
      return 'You can upload at most 3 other supporting documents at once.';
    }
    for (const f of others) {
      if (!DOC_TYPES.has(f.type)) return `"${f.name}" must be a PDF, JPG, PNG, or WebP file.`;
      if (f.size > MAX_DOC_BYTES) return `"${f.name}" exceeds the 5 MB limit.`;
    }

    return null;
  }

  function validateForm() {
    const form = document.getElementById('studentForm');
    form.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));

    const requiredIds = [
      'firstName', 'lastName', 'dateOfBirth', 'gender',
      'parentName', 'parentEmail', 'parentPhone',
      'admissionNumber', 'admissionDate', 'academicSession', 'classId', 'sectionId',
    ];

    if (currentUser.role === 'SUPER_ADMIN' && !editingId) {
      requiredIds.push('schoolId');
    }

    for (const id of requiredIds) {
      const el = document.getElementById(id);
      if (!el.value.trim()) {
        el.classList.add('is-invalid');
        el.focus();
        return 'Please complete all required fields marked with *.';
      }
    }

    const emailRx = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
    const studentEmail = document.getElementById('email').value.trim();
    if (studentEmail && !emailRx.test(studentEmail)) {
      document.getElementById('email').classList.add('is-invalid');
      return 'Please enter a valid student email address.';
    }

    if (!emailRx.test(document.getElementById('parentEmail').value.trim())) {
      document.getElementById('parentEmail').classList.add('is-invalid');
      return 'Please enter a valid parent/guardian email address.';
    }

    const sessionVal = document.getElementById('academicSession').value.trim();
    if (!/^\d{4}-\d{4}$/.test(sessionVal)) {
      document.getElementById('academicSession').classList.add('is-invalid');
      return 'Academic session must follow YYYY-YYYY format (e.g., 2026-2027).';
    }

    const dob = new Date(document.getElementById('dateOfBirth').value);
    if (Number.isNaN(dob.getTime()) || dob >= new Date()) {
      document.getElementById('dateOfBirth').classList.add('is-invalid');
      return 'Date of birth must be a valid date in the past.';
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

  async function loadStudentForEdit(id) {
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
        showFormAlert('danger', data.message || 'Could not load student record for editing.');
        document.getElementById('submitStudentBtn').disabled = true;
        return;
      }

      const s = data.student;
      const textFields = [
        'firstName', 'middleName', 'lastName', 'gender', 'bloodGroup',
        'email', 'phone', 'address', 'city', 'state', 'postalCode',
        'parentName', 'parentEmail', 'parentPhone', 'guardianRelationship',
        'admissionNumber', 'academicSession', 'classId', 'sectionId', 'rollNumber', 'status',
      ];
      textFields.forEach((field) => {
        const el = document.getElementById(field);
        if (el && s[field] !== undefined && s[field] !== null) {
          el.value = s[field];
        }
      });

      document.getElementById('dateOfBirth').value = toDateInputValue(s.dateOfBirth);
      document.getElementById('admissionDate').value = toDateInputValue(s.admissionDate);
    } catch {
      showFormAlert('danger', 'Could not reach backend server.');
    }
  }

  function bindPhotoPreview() {
    const input = document.getElementById('profilePhoto');
    const row = document.getElementById('photoPreviewRow');
    const img = document.getElementById('photoPreviewImg');
    const nameEl = document.getElementById('photoPreviewName');

    input.addEventListener('change', () => {
      const file = input.files[0];
      if (!file || !IMAGE_TYPES.has(file.type)) {
        row.classList.add('hidden');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        img.src = reader.result;
        nameEl.textContent = `${file.name} (${(file.size / 1024).toFixed(1)} KB)`;
        row.classList.remove('hidden');
      };
      reader.readAsDataURL(file);
    });
  }

  document.addEventListener('DOMContentLoaded', async () => {
    currentUser = await requireAuth();
    if (!currentUser) return;

    if (currentUser.role !== 'SUPER_ADMIN' && currentUser.role !== 'SCHOOL_ADMIN') {
      window.location.replace('students.html');
      return;
    }

    initAppShell(currentUser);
    bindPhotoPreview();

    const params = new URLSearchParams(window.location.search);
    editingId = params.get('id');

    // Set default admission date to today for new students
    if (!editingId) {
      document.getElementById('admissionDate').value = toDateInputValue(new Date());
      if (currentUser.role === 'SUPER_ADMIN') {
        document.getElementById('schoolIdFieldWrap').classList.remove('hidden');
      }
    } else {
      document.getElementById('formPageTitle').textContent = 'Edit Student Record';
      document.getElementById('formPageSubtitle').textContent = 'Update student details or upload additional documents.';
      document.getElementById('submitStudentText').textContent = 'Save Changes';
      await loadStudentForEdit(editingId);
    }

    const form = document.getElementById('studentForm');
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      showFormAlert('', '');

      const errMsg = validateForm();
      if (errMsg) {
        showFormAlert('danger', errMsg);
        return;
      }

      const formData = new FormData(form);
      if (editingId) {
        formData.delete('schoolId');
      } else if (currentUser.role !== 'SUPER_ADMIN') {
        formData.delete('schoolId');
      }

      setLoading(true);
      try {
        const url = editingId
          ? `${apiBase}${config.ENDPOINTS.STUDENTS}/${encodeURIComponent(editingId)}`
          : `${apiBase}${config.ENDPOINTS.STUDENTS}`;
        const method = editingId ? 'PUT' : 'POST';

        const res = await fetch(url, {
          method,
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
          showFormAlert('danger', data.message || 'Unable to save student record.');
          return;
        }

        showToast(
          editingId ? 'Student Updated' : 'Student Admitted',
          data.message || 'Saved successfully.',
          'success'
        );

        const targetId = data.student && data.student.id;
        window.setTimeout(() => {
          if (targetId) {
            window.location.href = `student-profile.html?id=${encodeURIComponent(targetId)}`;
          } else {
            window.location.href = 'students.html';
          }
        }, 400);
      } catch {
        setLoading(false);
        showFormAlert('danger', 'Cannot reach the backend server. Ensure npm run dev is running.');
      }
    });
  });
})();
