export const ROLES = Object.freeze({
  SUPER_ADMIN: 'SUPER_ADMIN',
  SCHOOL_ADMIN: 'SCHOOL_ADMIN',
  TEACHER: 'TEACHER',
  STUDENT: 'STUDENT',
  PARENT: 'PARENT',
});

export function getHomeRouteForRole(role) {
  if (role === ROLES.STUDENT) return '/student';
  if (role === ROLES.PARENT) return '/parent';
  return '/dashboard';
}

const ADMIN = [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN];
const STAFF = [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.TEACHER];
const ALL = [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.TEACHER, ROLES.STUDENT, ROLES.PARENT];

export const SIDEBAR_SECTIONS = [
  {
    label: 'Overview',
    items: [
      { key: 'dashboard', label: 'Dashboard', to: '/dashboard', roles: STAFF },
      { key: 'student-portal', label: 'Student Portal', to: '/student', roles: [ROLES.STUDENT] },
      { key: 'parent-portal', label: 'Parent Portal', to: '/parent', roles: [ROLES.PARENT] },
    ],
  },
  {
    label: 'Academics',
    items: [
      {
        key: 'students',
        label: 'Students',
        to: '/students',
        roles: STAFF,
        subItems: [
          { label: 'All Students', to: '/students', roles: STAFF },
          { label: 'Add Student', to: '/students/new', roles: ADMIN },
        ],
      },
      {
        key: 'teachers',
        label: 'Teachers',
        to: '/teachers',
        roles: ADMIN,
        subItems: [
          { label: 'All Teachers', to: '/teachers', roles: ADMIN },
          { label: 'Add Teacher', to: '/teachers/new', roles: ADMIN },
        ],
      },
      {
        key: 'classes',
        label: 'Classes & Sections',
        to: '/academic',
        roles: STAFF,
        subItems: [
          { label: 'Overview', to: '/academic', roles: STAFF },
          { label: 'Sessions', to: '/academic/sessions', roles: ADMIN },
          { label: 'Classes', to: '/academic/classes', roles: STAFF },
          { label: 'Sections', to: '/academic/sections', roles: STAFF },
          { label: 'Subjects', to: '/academic/subjects', roles: STAFF },
          { label: 'Teacher Assignments', to: '/academic/teacher-assignments', roles: STAFF },
        ],
      },
      {
        key: 'attendance',
        label: 'Attendance',
        to: '/attendance',
        roles: STAFF,
        subItems: [
          { label: 'Student Attendance', to: '/attendance', roles: STAFF },
          { label: 'Teacher Attendance', to: '/attendance/teachers', roles: STAFF },
          { label: 'Leave Management', to: '/leaves', roles: STAFF },
          { label: 'Reports', to: '/attendance/reports', roles: STAFF },
        ],
      },
      {
        key: 'examinations',
        label: 'Examinations',
        to: '/examinations',
        roles: STAFF,
        subItems: [
          { label: 'Examinations', to: '/examinations', roles: STAFF },
          { label: 'Schedules', to: '/examinations/schedules', roles: STAFF },
          { label: 'Marks Entry', to: '/examinations/marks', roles: STAFF },
          { label: 'Results', to: '/examinations/results', roles: STAFF },
          { label: 'Report Card', to: '/examinations/report-card', roles: STAFF },
        ],
      },
      {
        key: 'timetable',
        label: 'Timetable',
        to: '/timetable',
        roles: ALL,
        subItems: [
          { label: 'Class Timetable', to: '/timetable', roles: ALL },
          { label: 'Teacher Timetable', to: '/timetable/teacher', roles: STAFF },
          { label: 'Periods', to: '/timetable/periods', roles: ADMIN },
          { label: 'Manage Timetable', to: '/timetable/manage', roles: ADMIN },
        ],
      },
      {
        key: 'assignments',
        label: 'Assignments',
        to: '/assignments',
        roles: ALL,
        subItems: [
          { label: 'All Assignments', to: '/assignments', roles: ALL },
          { label: 'Create Assignment', to: '/assignments/new', roles: STAFF },
        ],
      },
      {
        key: 'library',
        label: 'Library',
        to: '/library',
        roles: STAFF,
        subItems: [
          { label: 'Overview', to: '/library', roles: STAFF },
          { label: 'Books Catalog', to: '/library/books', roles: STAFF },
          { label: 'Add Book', to: '/library/books/new', roles: ADMIN },
          { label: 'Issue Book', to: '/library/issue', roles: ADMIN },
          { label: 'Return & Fines', to: '/library/return', roles: ADMIN },
          { label: 'Reports', to: '/library/reports', roles: ADMIN },
        ],
      },
    ],
  },
  {
    label: 'System',
    items: [
      {
        key: 'fees',
        label: 'Fees',
        to: '/fees',
        roles: ADMIN,
        subItems: [
          { label: 'Fees Overview', to: '/fees', roles: ADMIN },
          { label: 'Categories', to: '/fees/categories', roles: ADMIN },
          { label: 'Structures', to: '/fees/structures', roles: ADMIN },
          { label: 'Assignments', to: '/fees/assignments', roles: ADMIN },
          { label: 'Invoices', to: '/fees/invoices', roles: ADMIN },
          { label: 'Payments', to: '/fees/payments', roles: ADMIN },
          { label: 'Concessions', to: '/fees/concessions', roles: ADMIN },
        ],
      },
      {
        key: 'notifications',
        label: 'Notifications',
        to: '/notifications',
        roles: ALL,
        subItems: [
          { label: 'My Notifications', to: '/notifications', roles: ALL },
          { label: 'Announcements', to: '/announcements', roles: STAFF },
          { label: 'New Announcement', to: '/announcements/new', roles: STAFF },
        ],
      },
      { key: 'reports', label: 'Reports', to: '/fees/reports', roles: ADMIN },
      { key: 'settings', label: 'Approvals & Codes', to: '/registration-requests', roles: ADMIN },
    ],
  },
];

export function getMenuSectionsForRole(role) {
  return SIDEBAR_SECTIONS.map((section) => ({
    ...section,
    items: section.items
      .filter((item) => item.roles.includes(role))
      .map((item) => ({
        ...item,
        subItems: Array.isArray(item.subItems)
          ? item.subItems.filter((sub) => sub.roles.includes(role))
          : [],
      })),
  })).filter((section) => section.items.length > 0);
}
