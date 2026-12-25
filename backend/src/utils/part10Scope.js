const mongoose = require('mongoose');
const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const TeacherAssignment = require('../models/TeacherAssignment');
const { ROLES } = require('../constants/roles');
const { isValidObjectId } = require('./schoolScope');
const {
  normalizeSchoolId,
  isValidSchoolId,
  INVALID_SCHOOL_ID_MESSAGE,
} = require('./validators');
const { roundMoney } = require('./feeUtils');

const DAYS_OF_WEEK = Object.freeze([
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
]);

const DEFAULT_WORKING_DAYS = Object.freeze([
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
]);

/**
 * Resolves the authoritative schoolId for all Part 10 modules.
 * - SUPER_ADMIN must pass an explicit valid 7-character schoolId code (no accidental cross-school reads).
 * - All other roles are strictly locked to req.user.schoolId (client values ignored).
 */
function resolvePart10SchoolId(req, { allowedRoles = null } = {}) {
  const role = req.user && req.user.role;

  if (Array.isArray(allowedRoles) && !allowedRoles.includes(role)) {
    return {
      schoolId: null,
      status: 403,
      error: 'You do not have permission to perform this action.',
    };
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

  if (!req.user || !req.user.schoolId) {
    return {
      schoolId: null,
      status: 403,
      error: 'Your account is not assigned to a school.',
    };
  }

  return { schoolId: normalizeSchoolId(req.user.schoolId), status: 200, error: null };
}

/**
 * Finds the active Teacher profile linked to the authenticated user within the school.
 */
async function getTeacherForUser(user, schoolId) {
  if (!user || !schoolId) return null;
  return Teacher.findOne({
    userId: user._id,
    schoolId,
    status: { $ne: 'Archived' },
  }).select('_id firstName lastName employeeId email userId schoolId status');
}

/**
 * Returns the Student documents authorized for a STUDENT (own record) or PARENT (linked children).
 */
async function getAuthorizedStudentsForUser(user, schoolId) {
  if (!user || !schoolId) return [];
  if (user.role === ROLES.STUDENT) {
    const own = await Student.findOne({ userId: user._id, schoolId, isDeleted: false })
      .select('_id firstName lastName admissionNumber classRef sectionRef academicSessionRef classId sectionId academicSession userId linkedParentIds');
    return own ? [own] : [];
  }
  if (user.role === ROLES.PARENT) {
    return Student.find({ linkedParentIds: user._id, schoolId, isDeleted: false })
      .select('_id firstName lastName admissionNumber classRef sectionRef academicSessionRef classId sectionId academicSession userId linkedParentIds');
  }
  return [];
}

/**
 * Returns active TeacherAssignment records for a teacher in a school (optionally scoped to a session).
 */
async function getActiveTeacherAssignments(teacherId, schoolId, academicSessionId = null) {
  const filter = { teacherId, schoolId, status: 'active' };
  if (academicSessionId && isValidObjectId(String(academicSessionId))) {
    filter.academicSessionId = new mongoose.Types.ObjectId(String(academicSessionId));
  }
  return TeacherAssignment.find(filter).select('classId sectionId subjectId academicSessionId isClassTeacher');
}

/**
 * Checks if a teacher has an active assignment matching the given class, optional section, and optional subject.
 */
function matchesTeacherAssignment(assignments, { classId, sectionId = null, subjectId = null }) {
  const cId = String(classId || '');
  const sId = sectionId ? String(sectionId) : '';
  const subId = subjectId ? String(subjectId) : '';

  return assignments.some((a) => {
    if (String(a.classId) !== cId) return false;
    if (sId && a.sectionId && String(a.sectionId) !== sId) return false;
    if (subId && a.subjectId && String(a.subjectId) !== subId) return false;
    return true;
  });
}

/**
 * Server-side library overdue fine calculator with configurable daily rate and maximum cap.
 */
function computeLibraryFine({
  dueDate,
  asOfDate = new Date(),
  dailyFineAmount = 5,
  maxFineAmount = 500,
}) {
  if (!dueDate) {
    return { overdueDays: 0, fineAmount: 0 };
  }
  const due = new Date(dueDate);
  const now = new Date(asOfDate);
  const dueUtc = Date.UTC(due.getUTCFullYear(), due.getUTCMonth(), due.getUTCDate());
  const nowUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());

  if (nowUtc <= dueUtc) {
    return { overdueDays: 0, fineAmount: 0 };
  }

  const overdueDays = Math.floor((nowUtc - dueUtc) / (24 * 60 * 60 * 1000));
  const rate = Math.max(0, Number(dailyFineAmount) || 0);
  const cap = Math.max(0, Number(maxFineAmount) || 0);
  let fine = roundMoney(overdueDays * rate);
  if (cap > 0 && fine > cap) {
    fine = roundMoney(cap);
  }
  return { overdueDays, fineAmount: fine };
}

/**
 * Normalizes a day name (e.g. "monday" -> "Monday").
 */
function normalizeDayOfWeek(day) {
  if (!day || typeof day !== 'string') return '';
  const found = DAYS_OF_WEEK.find((d) => d.toLowerCase() === day.trim().toLowerCase());
  return found || '';
}

module.exports = {
  DAYS_OF_WEEK,
  DEFAULT_WORKING_DAYS,
  resolvePart10SchoolId,
  getTeacherForUser,
  getAuthorizedStudentsForUser,
  getActiveTeacherAssignments,
  matchesTeacherAssignment,
  computeLibraryFine,
  normalizeDayOfWeek,
};
