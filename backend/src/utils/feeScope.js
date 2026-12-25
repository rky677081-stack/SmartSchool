const Student = require('../models/Student');
const { ROLES } = require('../constants/roles');
const {
  normalizeSchoolId,
  isValidSchoolId,
  INVALID_SCHOOL_ID_MESSAGE,
} = require('./validators');

/**
 * Enforces Part 9 strict financial school scoping:
 * - TEACHER: never authorized for financial endpoints.
 * - SCHOOL_ADMIN: ALWAYS locked strictly to req.user.schoolId.
 * - SUPER_ADMIN: MUST explicitly pass a valid 7-character schoolId code (no accidental cross-school leak).
 */
function resolveFeeSchoolId(req, { allowStudentParent = false } = {}) {
  const role = req.user && req.user.role;

  if (role === ROLES.TEACHER) {
    return { schoolId: null, status: 403, error: 'Teachers do not have access to financial administration.' };
  }

  if (role === ROLES.SUPER_ADMIN) {
    const raw = (req.body && req.body.schoolId) || (req.query && req.query.schoolId) || '';
    const normalized = normalizeSchoolId(raw);
    if (!isValidSchoolId(normalized)) {
      return {
        schoolId: null,
        status: 400,
        error: INVALID_SCHOOL_ID_MESSAGE,
      };
    }
    return { schoolId: normalized, status: 200, error: null };
  }

  if (role === ROLES.SCHOOL_ADMIN) {
    if (!req.user.schoolId) {
      return { schoolId: null, status: 403, error: 'Your account is not assigned to a school.' };
    }
    return { schoolId: normalizeSchoolId(req.user.schoolId), status: 200, error: null };
  }

  if (allowStudentParent && (role === ROLES.STUDENT || role === ROLES.PARENT)) {
    if (!req.user.schoolId) {
      return { schoolId: null, status: 403, error: 'Your account is not assigned to a school.' };
    }
    return { schoolId: normalizeSchoolId(req.user.schoolId), status: 200, error: null };
  }

  return { schoolId: null, status: 403, error: 'Access denied to financial records.' };
}

/**
 * Returns the list of student ObjectIds a Student or Parent is authorized to inspect.
 */
async function getAuthorizedStudentIdsForPortalUser(user, schoolId) {
  if (user.role === ROLES.STUDENT) {
    const own = await Student.findOne({ userId: user._id, schoolId, isDeleted: false }).select('_id');
    return own ? [own._id] : [];
  }
  if (user.role === ROLES.PARENT) {
    const kids = await Student.find({ linkedParentIds: user._id, schoolId, isDeleted: false }).select('_id');
    return kids.map((k) => k._id);
  }
  return null;
}

module.exports = {
  resolveFeeSchoolId,
  getAuthorizedStudentIdsForPortalUser,
};
