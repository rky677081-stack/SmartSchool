const crypto = require('crypto');
const bcrypt = require('bcrypt');
const User = require('../models/User');
const {
  signAuthToken,
  setAuthCookie,
  clearAuthCookie,
} = require('../utils/token');
const {
  isEmailConfigured,
  getMissingSmtpVars,
  sendPasswordResetEmail,
} = require('../utils/email');
const { isValidEmail, validatePasswordStrength } = require('../utils/validators');
const { ROLE_LABELS, ROLE_PERMISSIONS } = require('../constants/roles');

// Used to keep login response timing consistent when an email does not exist
const DUMMY_BCRYPT_HASH = '$2b$12$C6UzMDM.H6dfI/f/IKcEe.1k7l8P4sO9f6E0Q2o8Q5y3v2f0x9w7W';

/**
 * POST /api/auth/login
 * Verifies credentials, checks account status, sets HTTP-only JWT cookie.
 */
async function login(req, res, next) {
  try {
    const email = req.body && typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = req.body && typeof req.body.password === 'string' ? req.body.password : '';

    if (!isValidEmail(email) || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address and password.',
      });
    }

    const user = await User.findOne({ email }).select('+password');

    if (!user) {
      await bcrypt.compare(password, DUMMY_BCRYPT_HASH);
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      });
    }

    const acctStatus = user.accountStatus || (user.isActive ? 'ACTIVE' : 'SUSPENDED');
    if (acctStatus === 'PENDING') {
      return res.status(403).json({
        success: false,
        code: 'ACCOUNT_PENDING',
        message: 'Your registration is pending school administrator approval. Please check back soon.',
      });
    }
    if (acctStatus === 'REJECTED') {
      return res.status(403).json({
        success: false,
        code: 'ACCOUNT_REJECTED',
        message: 'Your registration request was rejected. Please contact your school administrator.',
      });
    }
    if (acctStatus === 'SUSPENDED' || !user.isActive) {
      return res.status(403).json({
        success: false,
        code: 'ACCOUNT_SUSPENDED',
        message: 'Your account has been suspended or deactivated. Please contact your school administrator.',
      });
    }

    user.lastLogin = new Date();
    await user.save({ validateBeforeSave: false });

    const token = signAuthToken(user);
    setAuthCookie(res, token);

    return res.status(200).json({
      success: true,
      message: 'Login successful.',
      user: {
        ...user.toSafeObject(),
        roleLabel: ROLE_LABELS[user.role] || user.role,
        permissions: ROLE_PERMISSIONS[user.role] || [],
      },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/auth/logout
 * Clears the HTTP-only authentication cookie.
 */
function logout(req, res) {
  clearAuthCookie(res);
  return res.status(200).json({
    success: true,
    message: 'Logged out successfully.',
  });
}

/**
 * GET /api/auth/me
 * Returns the currently authenticated user (no password or tokens).
 */
function getMe(req, res) {
  return res.status(200).json({
    success: true,
    user: {
      ...req.user.toSafeObject(),
      roleLabel: ROLE_LABELS[req.user.role] || req.user.role,
      permissions: ROLE_PERMISSIONS[req.user.role] || [],
    },
  });
}

/**
 * POST /api/auth/change-password
 * Allows an authenticated user to change their own password.
 */
async function changePassword(req, res, next) {
  try {
    const currentPassword = req.body && typeof req.body.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = req.body && typeof req.body.newPassword === 'string' ? req.body.newPassword : '';
    const confirmPassword =
      req.body && typeof req.body.confirmPassword === 'string' ? req.body.confirmPassword : undefined;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        success: false,
        message: 'Current password and new password are required.',
      });
    }

    if (confirmPassword !== undefined && newPassword !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message: 'New password and confirmation do not match.',
      });
    }

    const strengthError = validatePasswordStrength(newPassword);
    if (strengthError) {
      return res.status(400).json({
        success: false,
        message: strengthError,
      });
    }

    if (currentPassword === newPassword) {
      return res.status(400).json({
        success: false,
        message: 'New password must be different from your current password.',
      });
    }

    const user = await User.findById(req.user._id).select('+password');
    if (!user) {
      clearAuthCookie(res);
      return res.status(401).json({
        success: false,
        message: 'Account not found. Please sign in again.',
      });
    }

    const isMatch = await user.comparePassword(currentPassword);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Current password is incorrect.',
      });
    }

    user.password = newPassword;
    await user.save();

    // Rotate the JWT cookie so this session continues while older tokens become invalid
    const newToken = signAuthToken(user);
    setAuthCookie(res, newToken);

    return res.status(200).json({
      success: true,
      message: 'Password changed successfully.',
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/auth/forgot-password
 * Generates a hashed single-use reset token and emails the reset link.
 * Never reveals whether an email exists.
 * Never pretends emails are sent when SMTP env vars are missing.
 */
async function forgotPassword(req, res, next) {
  try {
    const email = req.body && typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';

    if (!isValidEmail(email)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address.',
      });
    }

    if (!isEmailConfigured()) {
      const missing = getMissingSmtpVars();
      return res.status(503).json({
        success: false,
        message:
          'Password reset email delivery is not configured on this server. Add SMTP settings to backend/.env.',
        missingConfig: missing,
      });
    }

    const genericResponse = {
      success: true,
      message: 'If an active account with that email exists, a password reset link has been sent.',
    };

    const user = await User.findOne({ email, isActive: true }).select(
      '+passwordResetTokenHash +passwordResetExpiresAt'
    );

    if (!user) {
      return res.status(200).json(genericResponse);
    }

    const { rawToken, expiresMinutes } = user.createPasswordResetToken();
    await user.save({ validateBeforeSave: false });

    const frontendUrl = (process.env.FRONTEND_URL || 'http://127.0.0.1:5500').replace(/\/$/, '');
    const resetUrl = `${frontendUrl}/login.html?resetToken=${encodeURIComponent(rawToken)}`;

    try {
      await sendPasswordResetEmail({
        to: user.email,
        fullName: user.fullName,
        resetUrl,
        expiresMinutes,
      });
    } catch (emailErr) {
      // Clear token so no unusable reset token remains stored
      user.passwordResetTokenHash = null;
      user.passwordResetExpiresAt = null;
      await user.save({ validateBeforeSave: false });

      console.error('Password reset email send failed:', emailErr.message);
      return res.status(500).json({
        success: false,
        message: 'Unable to send password reset email right now. Please try again later.',
      });
    }

    return res.status(200).json(genericResponse);
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/auth/reset-password
 * Validates single-use hashed token, updates password, clears reset token.
 */
async function resetPassword(req, res, next) {
  try {
    const rawToken = req.body && typeof req.body.token === 'string' ? req.body.token.trim() : '';
    const newPassword = req.body && typeof req.body.newPassword === 'string' ? req.body.newPassword : '';
    const confirmPassword =
      req.body && typeof req.body.confirmPassword === 'string' ? req.body.confirmPassword : undefined;

    if (!rawToken || !/^[a-f0-9]{64}$/i.test(rawToken)) {
      return res.status(400).json({
        success: false,
        message: 'Password reset token is invalid or has expired.',
      });
    }

    if (confirmPassword !== undefined && newPassword !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message: 'New password and confirmation do not match.',
      });
    }

    const strengthError = validatePasswordStrength(newPassword);
    if (strengthError) {
      return res.status(400).json({
        success: false,
        message: strengthError,
      });
    }

    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

    const user = await User.findOne({
      passwordResetTokenHash: tokenHash,
      passwordResetExpiresAt: { $gt: new Date() },
      isActive: true,
    }).select('+password +passwordResetTokenHash +passwordResetExpiresAt');

    if (!user) {
      return res.status(400).json({
        success: false,
        message: 'Password reset token is invalid or has expired.',
      });
    }

    user.password = newPassword;
    user.passwordResetTokenHash = null;
    user.passwordResetExpiresAt = null;
    await user.save();

    clearAuthCookie(res);

    return res.status(200).json({
      success: true,
      message: 'Password reset successful. Please sign in with your new password.',
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  login,
  logout,
  getMe,
  changePassword,
  forgotPassword,
  resetPassword,
};
