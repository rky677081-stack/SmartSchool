const { ROLES } = require('../constants/roles');
const {
  normalizeSchoolId,
  isValidSchoolId,
  INVALID_SCHOOL_ID_MESSAGE,
} = require('../utils/validators');

/**
 * Allows access only if the authenticated user holds one of the specified roles.
 */
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required. Please sign in.',
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied. You do not have permission to perform this action.',
      });
    }

    return next();
  };
}

const requireSuperAdmin = () => requireRole(ROLES.SUPER_ADMIN);
const requireSchoolAdmin = () => requireRole(ROLES.SCHOOL_ADMIN);
const requireTeacher = () => requireRole(ROLES.TEACHER);
const requireStudent = () => requireRole(ROLES.STUDENT);
const requireParent = () => requireRole(ROLES.PARENT);

/**
 * Enforces tenant/school-level data isolation.
 * - SUPER_ADMIN can access any school (req.schoolScope = null).
 * - All other roles are strictly restricted to their own req.user.schoolId.
 *
 * Prevents users from accessing another school's records by tampering with IDs or URLs.
 */
function requireSameSchool(sourceKey = 'schoolId') {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required. Please sign in.',
      });
    }

    if (req.user.role === ROLES.SUPER_ADMIN) {
      req.schoolScope = null;
      return next();
    }

    const userSchoolId = req.user.schoolId ? normalizeSchoolId(req.user.schoolId) : null;
    if (!userSchoolId) {
      return res.status(403).json({
        success: false,
        message: 'Access denied. Your account is not assigned to a school.',
      });
    }

    const rawTarget =
      (req.params && req.params[sourceKey]) ||
      (req.body && req.body[sourceKey]) ||
      (req.query && req.query[sourceKey]) ||
      null;

    if (rawTarget !== null && String(rawTarget).trim() !== '') {
      const targetSchoolId = normalizeSchoolId(rawTarget);
      if (!isValidSchoolId(targetSchoolId)) {
        return res.status(400).json({
          success: false,
          message: INVALID_SCHOOL_ID_MESSAGE,
        });
      }

      if (targetSchoolId !== userSchoolId) {
        return res.status(403).json({
          success: false,
          message: 'Access denied. You cannot access another school\'s records.',
        });
      }
    }

    req.schoolScope = userSchoolId;
    return next();
  };
}

/**
 * Blocks unauthorized attempts to modify privileged account attributes
 * (role, schoolId, isActive, isEmailVerified) on self-service endpoints.
 */
function preventPrivilegeEscalation(req, res, next) {
  if (!req.body || typeof req.body !== 'object') {
    return next();
  }

  const protectedFields = ['role', 'schoolId', 'isActive', 'isEmailVerified', 'passwordChangedAt'];
  const attempted = protectedFields.filter((field) => Object.prototype.hasOwnProperty.call(req.body, field));

  if (attempted.length > 0) {
    return res.status(403).json({
      success: false,
      message: 'Forbidden. You cannot modify protected account fields.',
    });
  }

  return next();
}

module.exports = {
  requireRole,
  requireSuperAdmin,
  requireSchoolAdmin,
  requireTeacher,
  requireStudent,
  requireParent,
  requireSameSchool,
  preventPrivilegeEscalation,
};
