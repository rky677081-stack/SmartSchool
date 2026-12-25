const mongoose = require('mongoose');
const { ROLES } = require('../constants/roles');
const {
  normalizeSchoolId,
  isValidSchoolId,
  INVALID_SCHOOL_ID_MESSAGE,
} = require('./validators');

function isValidObjectId(id) {
  return typeof id === 'string' && mongoose.Types.ObjectId.isValid(id);
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getPagination(query = {}) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
  return { page, limit, skip: (page - 1) * limit };
}

function paginationMeta(total, page, limit, returnedCount) {
  return {
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    hasNextPage: (page - 1) * limit + returnedCount < total,
    hasPrevPage: page > 1,
  };
}

/**
 * Resolves the authoritative schoolId for write operations.
 * Non-SUPER_ADMIN users are ALWAYS locked to req.user.schoolId (client values ignored).
 */
function resolveWriteSchoolId(req) {
  if (req.user.role === ROLES.SUPER_ADMIN) {
    const raw = (req.body && req.body.schoolId) || (req.query && req.query.schoolId) || '';
    const normalized = normalizeSchoolId(raw);
    if (!isValidSchoolId(normalized)) {
      return {
        schoolId: null,
        error: INVALID_SCHOOL_ID_MESSAGE,
        status: 400,
      };
    }
    return { schoolId: normalized, error: null, status: 200 };
  }

  if (!req.user.schoolId) {
    return {
      schoolId: null,
      error: 'Your account is not assigned to a school.',
      status: 403,
    };
  }

  return { schoolId: normalizeSchoolId(req.user.schoolId), error: null, status: 200 };
}

/**
 * Builds a school-scoped query filter for read/update/delete operations.
 */
function buildSchoolFilter(req, extra = {}) {
  const filter = { ...extra };

  if (req.user.role === ROLES.SUPER_ADMIN) {
    const rawQuery = req.query && req.query.schoolId ? req.query.schoolId : '';
    const querySchoolId = normalizeSchoolId(rawQuery);
    if (querySchoolId) {
      if (!isValidSchoolId(querySchoolId)) {
        return { filter: null, error: INVALID_SCHOOL_ID_MESSAGE, status: 400 };
      }
      filter.schoolId = querySchoolId;
    }
    return { filter, error: null, status: 200 };
  }

  if (!req.user.schoolId) {
    return { filter: null, error: 'Your account is not assigned to a school.', status: 403 };
  }

  filter.schoolId = normalizeSchoolId(req.user.schoolId);
  return { filter, error: null, status: 200 };
}

function handleMongooseError(res, err, duplicateMessage = 'A duplicate record already exists.') {
  if (err && err.code === 11000) {
    return res.status(409).json({ success: false, message: duplicateMessage });
  }
  if (err && err.name === 'ValidationError') {
    const errors = Object.values(err.errors).map((e) => e.message);
    return res.status(400).json({
      success: false,
      message: errors[0] || 'Validation failed.',
      errors,
    });
  }
  return null;
}

module.exports = {
  isValidObjectId,
  isValidSchoolId,
  normalizeSchoolId,
  escapeRegex,
  getPagination,
  paginationMeta,
  resolveWriteSchoolId,
  buildSchoolFilter,
  handleMongooseError,
};
