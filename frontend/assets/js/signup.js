/**
 * SmartSchool Registration Logic (signup.js)
 * Supports unified signup.html AND standalone student/parent/teacher signup pages.
 */
(function () {
  'use strict';

  const { config, escapeHtml } = window.SmartSchool;
  const apiBase = config.API_BASE_URL;

  function passwordScore(pw) {
    let score = 0;
    if (!pw) return { pct: 0, color: '#e2e8f0', label: '' };
    if (pw.length >= 8) score += 25;
    if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score += 25;
    if (/[0-9]/.test(pw)) score += 25;
    if (/[^A-Za-z0-9]/.test(pw)) score += 25;
    if (score <= 25) return { pct: 25, color: '#ef4444', label: 'Weak — add upper/lowercase, numbers & symbols' };
    if (score <= 50) return { pct: 50, color: '#f59e0b', label: 'Fair — keep strengthening' };
    if (score <= 75) return { pct: 75, color: '#3b82f6', label: 'Good — almost strong' };
    return { pct: 100, color: '#10b981', label: 'Strong password' };
  }

  function showAlert(type, msg) {
    const box = document.getElementById('signupAlert');
    if (!box) return;
    box.innerHTML = msg
      ? `<div class="alert alert-${escapeHtml(type)} mb-3" role="alert"><div>${escapeHtml(msg)}</div></div>`
      : '';
  }

  function bindPasswordUX(pwInputId, confirmInputId, barId, labelId) {
    const pw = document.getElementById(pwInputId);
    const bar = document.getElementById(barId);
    const lbl = document.getElementById(labelId);
    if (!pw) return;

    pw.addEventListener('input', () => {
      const s = passwordScore(pw.value);
      if (bar) {
        bar.style.width = `${s.pct}%`;
        bar.style.backgroundColor = s.color;
      }
      if (lbl) lbl.textContent = s.label;
    });

    document.querySelectorAll('[data-pw-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = document.getElementById(btn.dataset.pwToggle);
        if (!target) return;
        const hidden = target.type === 'password';
        target.type = hidden ? 'text' : 'password';
        btn.textContent = hidden ? 'Hide' : 'Show';
      });
    });

    const cf = document.getElementById(confirmInputId);
    if (cf) {
      cf.addEventListener('blur', () => {
        if (cf.value && pw.value !== cf.value) {
          cf.setCustomValidity('Passwords do not match.');
        } else {
          cf.setCustomValidity('');
        }
      });
    }
  }

  function bindRoleTabs() {
    const buttons = document.querySelectorAll('[data-signup-role]');
    const panels = document.querySelectorAll('[data-role-panel]');
    if (!buttons.length) return;

    const activate = (role) => {
      buttons.forEach((b) => b.classList.toggle('is-active', b.dataset.signupRole === role));
      panels.forEach((p) => p.classList.toggle('hidden', p.dataset.rolePanel !== role));
      showAlert('', '');
    };

    buttons.forEach((b) => b.addEventListener('click', () => activate(b.dataset.signupRole)));

    const urlRole = (new URLSearchParams(window.location.search).get('role') || 'STUDENT').toUpperCase();
    activate(['STUDENT', 'PARENT', 'TEACHER'].includes(urlRole) ? urlRole : 'STUDENT');
  }

  function bindRegistrationForm(formId, endpoint, buildPayload) {
    const form = document.getElementById(formId);
    if (!form) return;

    const btn = form.querySelector('button[type="submit"]');
    const origText = btn ? btn.textContent : 'Create Account';

    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      showAlert('', '');

      const payload = buildPayload(form);
      if (payload.password !== payload.confirmPassword) {
        return showAlert('danger', 'Password and confirm password do not match.');
      }
      if (!payload.termsAccepted) {
        return showAlert('danger', 'Please accept the Terms and Conditions to continue.');
      }

      if (btn) { btn.disabled = true; btn.textContent = 'Submitting...'; }
      try {
        const res = await fetch(`${apiBase}${endpoint}`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) {
          showAlert('danger', data.message || 'Registration failed. Please check your details.');
          if (btn) { btn.disabled = false; btn.textContent = origText; }
          return;
        }

        showAlert('success', data.message || 'Registration submitted! Redirecting...');
        const emailParam = encodeURIComponent(payload.email);
        const typeParam = encodeURIComponent(data.data ? data.data.registrationType : '');
        setTimeout(() => {
          window.location.href = `registration-pending.html?email=${emailParam}&type=${typeParam}`;
        }, 700);
      } catch {
        showAlert('danger', 'Cannot reach SmartSchool API. Ensure the backend is running on port 5000.');
        if (btn) { btn.disabled = false; btn.textContent = origText; }
      }
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    bindRoleTabs();

    bindPasswordUX('stPassword', 'stConfirmPassword', 'stStrengthBar', 'stStrengthLabel');
    bindPasswordUX('prPassword', 'prConfirmPassword', 'prStrengthBar', 'prStrengthLabel');
    bindPasswordUX('tcPassword', 'tcConfirmPassword', 'tcStrengthBar', 'tcStrengthLabel');

    bindRegistrationForm('studentSignupForm', '/auth/register/student', () => ({
      fullName: document.getElementById('stFullName').value.trim(),
      email: document.getElementById('stEmail').value.trim().toLowerCase(),
      mobileNumber: document.getElementById('stMobile').value.trim(),
      admissionNumber: document.getElementById('stAdmission').value.trim().toUpperCase(),
      registrationCode: document.getElementById('stCode').value.trim(),
      password: document.getElementById('stPassword').value,
      confirmPassword: document.getElementById('stConfirmPassword').value,
      termsAccepted: document.getElementById('stTerms').checked,
    }));

    bindRegistrationForm('parentSignupForm', '/auth/register/parent', () => ({
      fullName: document.getElementById('prFullName').value.trim(),
      email: document.getElementById('prEmail').value.trim().toLowerCase(),
      mobileNumber: document.getElementById('prMobile').value.trim(),
      relationship: document.getElementById('prRelationship').value,
      admissionNumber: document.getElementById('prAdmission').value.trim().toUpperCase(),
      registrationCode: document.getElementById('prCode').value.trim(),
      password: document.getElementById('prPassword').value,
      confirmPassword: document.getElementById('prConfirmPassword').value,
      termsAccepted: document.getElementById('prTerms').checked,
    }));

    bindRegistrationForm('teacherSignupForm', '/auth/register/teacher', () => ({
      fullName: document.getElementById('tcFullName').value.trim(),
      email: document.getElementById('tcEmail').value.trim().toLowerCase(),
      mobileNumber: document.getElementById('tcMobile').value.trim(),
      employeeId: document.getElementById('tcEmployeeId').value.trim().toUpperCase(),
      registrationCode: document.getElementById('tcCode').value.trim(),
      qualification: document.getElementById('tcQualification').value.trim(),
      department: document.getElementById('tcDepartment').value.trim(),
      password: document.getElementById('tcPassword').value,
      confirmPassword: document.getElementById('tcConfirmPassword').value,
      termsAccepted: document.getElementById('tcTerms').checked,
    }));
  });
})();
