const crypto = require('crypto');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Unambiguous alphabet (excludes I, O, 0, 1 to avoid visual confusion)
const SCHOOL_ID_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const SCHOOL_ID_LENGTH = 7;
const SCHOOL_ID_REGEX = /^[A-Z0-9]{7}$/;
const INVALID_SCHOOL_ID_MESSAGE = 'schoolId must be a 7-character code (A-Z and 0-9).';

function isValidEmail(email) {
  return typeof email === 'string' && EMAIL_REGEX.test(email.trim());
}

function normalizeSchoolId(value) {
  if (value === null || value === undefined) return '';
  return String(value).trim().toUpperCase();
}

function isValidSchoolId(value) {
  return SCHOOL_ID_REGEX.test(normalizeSchoolId(value));
}

function generateSchoolId() {
  let code = '';
  for (let i = 0; i < SCHOOL_ID_LENGTH; i += 1) {
    code += SCHOOL_ID_ALPHABET[crypto.randomInt(0, SCHOOL_ID_ALPHABET.length)];
  }
  return code;
}

function validatePasswordStrength(password) {
  if (typeof password !== 'string') {
    return 'Password is required.';
  }
  if (password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (password.length > 72) {
    return 'Password must not exceed 72 characters.';
  }
  if (!/[a-z]/.test(password)) {
    return 'Password must include at least one lowercase letter.';
  }
  if (!/[A-Z]/.test(password)) {
    return 'Password must include at least one uppercase letter.';
  }
  if (!/[0-9]/.test(password)) {
    return 'Password must include at least one number.';
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return 'Password must include at least one special character.';
  }
  return null;
}

module.exports = {
  EMAIL_REGEX,
  SCHOOL_ID_ALPHABET,
  SCHOOL_ID_LENGTH,
  SCHOOL_ID_REGEX,
  INVALID_SCHOOL_ID_MESSAGE,
  isValidEmail,
  normalizeSchoolId,
  isValidSchoolId,
  generateSchoolId,
  validatePasswordStrength,
};
