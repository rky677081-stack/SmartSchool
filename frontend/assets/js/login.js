/**
 * SmartSchool Login & Password Recovery (login.js)
 *
 * Part 3:
 * - Real authentication against POST /api/auth/login with HTTP-only cookies
 * - Session check via GET /api/auth/me (redirects straight to dashboard if signed in)
 * - Forgot password via POST /api/auth/forgot-password
 * - Reset password via POST /api/auth/reset-password when ?resetToken= is present
 * - Zero fake auth, zero JWT stored in localStorage
 */
(function () {
  'use strict';

  const STORAGE_KEY_EMAIL = 'smartschool_remembered_email';

  const EYE_ICON = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/>
      <circle cx="12" cy="12" r="3"/>
    </svg>`;

  const EYE_OFF_ICON = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8"/>
      <path d="M9.9 5.2A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a17.4 17.4 0 0 1-3.2 4.3"/>
      <path d="M6.6 6.6A17.7 17.7 0 0 0 2 12s3.5 7 10 7a10.6 10.6 0 0 0 5.4-1.5"/>
      <line x1="2" y1="2" x2="22" y2="22"/>
    </svg>`;

  document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('loginForm');
    if (!form) {
      return;
    }

    const emailInput = document.getElementById('loginEmail');
    const passwordInput = document.getElementById('loginPassword');
    const emailError = document.getElementById('emailError');
    const passwordError = document.getElementById('passwordError');
    const togglePasswordBtn = document.getElementById('togglePasswordBtn');
    const rememberMeCheckbox = document.getElementById('rememberMe');
    const forgotPasswordBtn = document.getElementById('forgotPasswordBtn');
    const submitBtn = document.getElementById('loginSubmitBtn');
    const submitText = document.getElementById('loginSubmitText');
    const submitSpinner = document.getElementById('loginSubmitSpinner');
    const alertArea = document.getElementById('loginAlertArea');

    const { config, escapeHtml, openModal, closeModal, showToast } = window.SmartSchool;
    const apiBase = config.API_BASE_URL;
    const endpoints = config.ENDPOINTS;

    // Restore remembered email address only (never passwords or tokens)
    try {
      const savedEmail = localStorage.getItem(STORAGE_KEY_EMAIL);
      if (savedEmail) {
        emailInput.value = savedEmail;
        rememberMeCheckbox.checked = true;
      }
    } catch {
      // Ignore storage access errors
    }

    function showAlert(type, message) {
      const icon =
        type === 'danger'
          ? '<circle cx="12" cy="12" r="10"/><path d="M12 8v4m0 4h.01"/>'
          : type === 'success'
            ? '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="m9 11 3 3L22 4"/>'
            : '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4m0-4h.01"/>';

      alertArea.innerHTML = `
        <div class="alert alert-${escapeHtml(type)}" role="alert">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            ${icon}
          </svg>
          <div>${escapeHtml(message)}</div>
        </div>
      `;
    }

    function clearAlert() {
      alertArea.innerHTML = '';
    }

    function setFieldState(input, errorEl, message) {
      if (message) {
        input.classList.add('is-invalid');
        input.classList.remove('is-valid');
        input.setAttribute('aria-invalid', 'true');
        errorEl.textContent = message;
        errorEl.classList.add('is-visible');
        return false;
      }

      input.classList.remove('is-invalid');
      input.classList.add('is-valid');
      input.setAttribute('aria-invalid', 'false');
      errorEl.textContent = '';
      errorEl.classList.remove('is-visible');
      return true;
    }

    function validateEmail() {
      const value = emailInput.value.trim();
      if (!value) {
        return setFieldState(emailInput, emailError, 'Please enter your email address.');
      }

      const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
      if (!emailPattern.test(value)) {
        return setFieldState(emailInput, emailError, 'Please enter a valid email address.');
      }

      return setFieldState(emailInput, emailError, '');
    }

    function validatePassword() {
      const value = passwordInput.value;
      if (!value) {
        return setFieldState(passwordInput, passwordError, 'Please enter your password.');
      }
      return setFieldState(passwordInput, passwordError, '');
    }

    function setLoading(isLoading) {
      submitBtn.disabled = isLoading;
      submitSpinner.classList.toggle('hidden', !isLoading);
      submitText.textContent = isLoading ? 'Signing in...' : 'Sign In';
    }

    // Check if user already has a valid HTTP-only session cookie
    async function redirectIfAuthenticated() {
      try {
        const res = await fetch(`${apiBase}${endpoints.ME}`, {
          method: 'GET',
          credentials: 'include',
          headers: { Accept: 'application/json' },
        });
        if (res.ok) {
          const data = await res.json().catch(() => null);
          if (data && data.success && data.user) {
            const dest = data.user.role === 'STUDENT'
              ? 'student-portal.html'
              : data.user.role === 'PARENT'
                ? 'parent-portal.html'
                : 'dashboard.html';
            window.location.replace(dest);
          }
        }
      } catch {
        // Backend offline — let the user stay on login page
      }
    }

    // Forgot Password Modal -> POST /api/auth/forgot-password
    function openForgotPasswordModal() {
      openModal({
        title: 'Reset Your Password',
        bodyHtml: `
          <p>Enter your registered email address. If your account exists and email delivery is configured, you will receive a single-use reset link.</p>
          <div id="forgotFeedback" class="mt-3"></div>
          <div class="form-group mt-3 mb-0">
            <label for="forgotEmailInput" class="form-label">Email address</label>
            <input type="email" id="forgotEmailInput" class="form-control" style="padding-left:0.95rem;" placeholder="you@school.edu" value="${escapeHtml(emailInput.value.trim())}" />
          </div>
        `,
        actions: [
          { label: 'Cancel', variant: 'secondary' },
          {
            label: 'Send Reset Link',
            variant: 'primary',
            onClick: async () => {
              const forgotEmail = document.getElementById('forgotEmailInput').value.trim();
              const feedback = document.getElementById('forgotFeedback');
              if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(forgotEmail)) {
                feedback.innerHTML = `<div class="alert alert-danger">Please enter a valid email address.</div>`;
                return;
              }

              feedback.innerHTML = `<div class="alert alert-info">Sending request...</div>`;
              try {
                const res = await fetch(`${apiBase}${endpoints.FORGOT_PASSWORD}`, {
                  method: 'POST',
                  credentials: 'include',
                  headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                  body: JSON.stringify({ email: forgotEmail }),
                });
                const data = await res.json().catch(() => ({}));

                if (res.ok && data.success) {
                  feedback.innerHTML = `<div class="alert alert-success">${escapeHtml(data.message)}</div>`;
                } else {
                  const extra = Array.isArray(data.missingConfig) && data.missingConfig.length
                    ? ` Missing env vars: ${escapeHtml(data.missingConfig.join(', '))}.`
                    : '';
                  feedback.innerHTML = `<div class="alert alert-warning">${escapeHtml(data.message || 'Unable to process request.')}${extra}</div>`;
                }
              } catch {
                feedback.innerHTML = `<div class="alert alert-danger">Could not reach the backend server. Ensure the backend is running on port 5000.</div>`;
              }
            },
          },
        ],
      });
    }

    // Reset Password Modal when URL has ?resetToken=... -> POST /api/auth/reset-password
    function checkResetTokenInUrl() {
      const params = new URLSearchParams(window.location.search);
      const token = params.get('resetToken');
      if (!token) {
        return;
      }

      openModal({
        title: 'Choose a New Password',
        bodyHtml: `
          <p>Use at least 8 characters with uppercase, lowercase, number, and special character.</p>
          <div id="resetFeedback" class="mt-3"></div>
          <div class="form-group mt-3">
            <label for="resetNewPassword" class="form-label">New Password</label>
            <input type="password" id="resetNewPassword" class="form-control" style="padding-left:0.95rem;" autocomplete="new-password" />
          </div>
          <div class="form-group mb-0">
            <label for="resetConfirmPassword" class="form-label">Confirm New Password</label>
            <input type="password" id="resetConfirmPassword" class="form-control" style="padding-left:0.95rem;" autocomplete="new-password" />
          </div>
        `,
        actions: [
          { label: 'Cancel', variant: 'secondary' },
          {
            label: 'Reset Password',
            variant: 'primary',
            onClick: async () => {
              const newPassword = document.getElementById('resetNewPassword').value;
              const confirmPassword = document.getElementById('resetConfirmPassword').value;
              const feedback = document.getElementById('resetFeedback');

              if (!newPassword || newPassword !== confirmPassword) {
                feedback.innerHTML = `<div class="alert alert-danger">Passwords do not match.</div>`;
                return;
              }

              try {
                const res = await fetch(`${apiBase}${endpoints.RESET_PASSWORD}`, {
                  method: 'POST',
                  credentials: 'include',
                  headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                  body: JSON.stringify({ token, newPassword, confirmPassword }),
                });
                const data = await res.json().catch(() => ({}));

                if (res.ok && data.success) {
                  // Clean token from address bar
                  window.history.replaceState({}, document.title, window.location.pathname);
                  closeModal();
                  showAlert('success', data.message || 'Password reset successful. Please sign in.');
                  showToast('Password Updated', 'Sign in with your new password.', 'success');
                } else {
                  feedback.innerHTML = `<div class="alert alert-danger">${escapeHtml(data.message || 'Reset failed.')}</div>`;
                }
              } catch {
                feedback.innerHTML = `<div class="alert alert-danger">Could not reach the backend server.</div>`;
              }
            },
          },
        ],
      });
    }

    // Event bindings
    emailInput.addEventListener('blur', validateEmail);
    passwordInput.addEventListener('blur', validatePassword);

    emailInput.addEventListener('input', () => {
      if (emailInput.classList.contains('is-invalid')) validateEmail();
      clearAlert();
    });

    passwordInput.addEventListener('input', () => {
      if (passwordInput.classList.contains('is-invalid')) validatePassword();
      clearAlert();
    });

    togglePasswordBtn.addEventListener('click', () => {
      const isHidden = passwordInput.type === 'password';
      passwordInput.type = isHidden ? 'text' : 'password';
      togglePasswordBtn.setAttribute('aria-pressed', String(isHidden));
      togglePasswordBtn.setAttribute('aria-label', isHidden ? 'Hide password' : 'Show password');
      togglePasswordBtn.innerHTML = isHidden ? EYE_OFF_ICON : EYE_ICON;
      passwordInput.focus();
    });

    forgotPasswordBtn.addEventListener('click', openForgotPasswordModal);

    // Handle real login submission
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      clearAlert();

      const emailValid = validateEmail();
      const passwordValid = validatePassword();

      if (!emailValid || !passwordValid) {
        showAlert('danger', 'Please fix the highlighted fields before signing in.');
        if (!emailValid) emailInput.focus();
        else passwordInput.focus();
        return;
      }

      const email = emailInput.value.trim().toLowerCase();
      const password = passwordInput.value;

      // Remember email address only (never password or JWT)
      try {
        if (rememberMeCheckbox.checked) {
          localStorage.setItem(STORAGE_KEY_EMAIL, email);
        } else {
          localStorage.removeItem(STORAGE_KEY_EMAIL);
        }
      } catch {
        // Ignore storage errors
      }

      setLoading(true);
      try {
        const response = await fetch(`${apiBase}${endpoints.LOGIN}`, {
          method: 'POST',
          credentials: 'include', // Required for HTTP-only JWT cookies
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({ email, password }),
        });

        const data = await response.json().catch(() => ({}));

        if (!response.ok || !data.success) {
          setLoading(false);
          if (data.code === 'ACCOUNT_PENDING') {
            alertArea.innerHTML = `<div class="alert alert-warning" role="alert"><div><strong>Account Pending Approval:</strong> ${escapeHtml(data.message)} <a href="registration-pending.html?email=${encodeURIComponent(email)}" style="font-weight:700;text-decoration:underline;">Check Status</a></div></div>`;
            return;
          }
          if (data.code === 'ACCOUNT_REJECTED') {
            alertArea.innerHTML = `<div class="alert alert-danger" role="alert"><div><strong>Registration Rejected:</strong> ${escapeHtml(data.message)} <a href="registration-pending.html?email=${encodeURIComponent(email)}" style="font-weight:700;text-decoration:underline;">View Status</a></div></div>`;
            return;
          }
          showAlert('danger', data.message || 'Sign in failed. Please check your credentials.');
          return;
        }

        showAlert('success', 'Login successful! Redirecting to your dashboard...');
        showToast('Welcome back', `Signed in as ${data.user.fullName}.`, 'success');

        window.setTimeout(() => {
          const dest = data.user.role === 'STUDENT'
            ? 'student-portal.html'
            : data.user.role === 'PARENT'
              ? 'parent-portal.html'
              : 'dashboard.html';
          window.location.replace(dest);
        }, 350);
      } catch {
        setLoading(false);
        showAlert(
          'danger',
          'Cannot reach the SmartSchool backend server. Start the backend (npm run dev) and try again.'
        );
      }
    });

    // Display message if redirected from logout or expired session
    const params = new URLSearchParams(window.location.search);
    if (params.get('reason') === 'auth') {
      showAlert('info', 'Please sign in to access your SmartSchool dashboard.');
    } else if (params.get('reason') === 'logout') {
      showAlert('success', 'You have been signed out securely.');
    }

    if (params.get('resetToken')) {
      checkResetTokenInUrl();
    } else {
      redirectIfAuthenticated();
    }
  });
})();
