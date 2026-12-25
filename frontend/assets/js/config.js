/**
 * SmartSchool Frontend Configuration
 *
 * Single place to configure the backend API URL:
 *   1. Override BEFORE this script loads:
 *      <script>window.SMARTSCHOOL_API_BASE_URL = 'https://api.example.com/api';</script>
 *   2. Or update DEFAULT_API_BASE_URL below.
 *
 * Local development default uses 127.0.0.1:5000 so HTTP-only SameSite=Lax cookies
 * match VS Code Live Server on http://127.0.0.1:5500.
 */
(function () {
  'use strict';

  const DEFAULT_API_BASE_URL = 'http://127.0.0.1:5000/api';
  const rawOverride =
    typeof window.SMARTSCHOOL_API_BASE_URL === 'string'
      ? window.SMARTSCHOOL_API_BASE_URL.trim().replace(/\/+$/, '')
      : '';

  window.SMARTSCHOOL_CONFIG = Object.freeze({
    APP_NAME: 'SmartSchool',
    APP_VERSION: '1.0.0',
    API_BASE_URL: rawOverride || DEFAULT_API_BASE_URL,
    ENDPOINTS: Object.freeze({
      HEALTH: '/health',
      LOGIN: '/auth/login',
      LOGOUT: '/auth/logout',
      ME: '/auth/me',
      CHANGE_PASSWORD: '/auth/change-password',
      FORGOT_PASSWORD: '/auth/forgot-password',
      RESET_PASSWORD: '/auth/reset-password',
      STUDENTS: '/students',
      STUDENT_STATS: '/students/stats',
      TEACHERS: '/teachers',
      TEACHER_STATS: '/teachers/stats',
      ACADEMIC_SESSIONS: '/academic-sessions',
      CLASSES: '/classes',
      SECTIONS: '/sections',
      SUBJECTS: '/subjects',
      TEACHER_ASSIGNMENTS: '/teacher-assignments',
      ACADEMIC_STATS: '/academic/stats',
      ENROLL_STUDENT: '/academic/enroll-student',
      STUDENT_ATTENDANCE: '/student-attendance',
      STUDENT_ATTENDANCE_BULK: '/student-attendance/bulk',
      STUDENT_ATTENDANCE_REPORT: '/student-attendance/report',
      TEACHER_ATTENDANCE: '/teacher-attendance',
      TEACHER_ATTENDANCE_BULK: '/teacher-attendance/bulk',
      TEACHER_ATTENDANCE_REPORT: '/teacher-attendance/report',
      LEAVES: '/leaves',
      EXAMINATIONS: '/examinations',
      EXAM_SCHEDULES: '/exam-schedules',
      GRADE_SCALES: '/grade-scales',
      EXAM_RESULTS: '/exam-results',
      EXAM_RESULTS_BULK: '/exam-results/bulk',
      EXAM_ANALYTICS: '/exam-results/analytics',
      FEE_CATEGORIES: '/fee-categories',
      FEE_STRUCTURES: '/fee-structures',
      FEE_ASSIGNMENTS: '/student-fee-assignments',
      FEE_INVOICES: '/fee-invoices',
      FEE_PAYMENTS: '/fee-payments',
      FEE_CONCESSIONS: '/fee-concessions',
      FEES_DASHBOARD: '/fees/dashboard',
      FEES_REPORTS: '/fees/reports',
      PERIODS: '/periods',
      TIMETABLE: '/timetable',
      ASSIGNMENTS: '/assignments',
      ASSIGNMENT_SUBMISSIONS: '/assignment-submissions',
      LIBRARY: '/library',
      NOTIFICATIONS: '/notifications',
      PARENT_STUDENTS: '/parent-students',
      STUDENT_PORTAL: '/student-portal',
      PARENT_PORTAL: '/parent-portal',
      REGISTER_STUDENT: '/auth/register/student',
      REGISTER_PARENT: '/auth/register/parent',
      REGISTER_TEACHER: '/auth/register/teacher',
      REGISTRATION_STATUS: '/auth/registration-status',
      REGISTRATION_CODES: '/registration-codes',
      REGISTRATION_REQUESTS: '/registration-requests',
      SCHOOLS: '/schools',
      DASHBOARD: '/dashboard',
    }),
    HEALTH_CHECK_TIMEOUT_MS: 4000,
    USING_SAMPLE_DATA: false,
  });
})();
