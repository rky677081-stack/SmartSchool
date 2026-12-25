const ROLES = Object.freeze({
  SUPER_ADMIN: 'SUPER_ADMIN',
  SCHOOL_ADMIN: 'SCHOOL_ADMIN',
  TEACHER: 'TEACHER',
  STUDENT: 'STUDENT',
  PARENT: 'PARENT',
});

const VALID_ROLES = Object.freeze(Object.values(ROLES));

const ROLE_LABELS = Object.freeze({
  [ROLES.SUPER_ADMIN]: 'Super Admin',
  [ROLES.SCHOOL_ADMIN]: 'School Admin',
  [ROLES.TEACHER]: 'Teacher',
  [ROLES.STUDENT]: 'Student',
  [ROLES.PARENT]: 'Parent',
});

const ROLE_PERMISSIONS = Object.freeze({
  [ROLES.SUPER_ADMIN]: Object.freeze([
    'Manage schools',
    'Manage system-wide users',
    'View system settings',
  ]),
  [ROLES.SCHOOL_ADMIN]: Object.freeze([
    'Manage school operations',
    'Manage school staff and students',
    'View school reports and fees',
  ]),
  [ROLES.TEACHER]: Object.freeze([
    'Access assigned classes and students',
    'Manage attendance and assignments',
    'View timetable and examinations',
  ]),
  [ROLES.STUDENT]: Object.freeze([
    'Access personal academic information',
    'View timetable and assignments',
    'View personal attendance and exam results',
  ]),
  [ROLES.PARENT]: Object.freeze([
    'Access linked children information',
    'View children attendance and exam results',
    'View fee status and notifications',
  ]),
});

module.exports = {
  ROLES,
  VALID_ROLES,
  ROLE_LABELS,
  ROLE_PERMISSIONS,
};
