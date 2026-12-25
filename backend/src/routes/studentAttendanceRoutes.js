const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { ROLES } = require('../constants/roles');
const {
  bulkMarkStudentAttendance,
  getStudentAttendance,
  getStudentAttendanceReport,
  getAttendanceByStudent,
  getStudentAttendanceById,
  updateStudentAttendance,
} = require('../controllers/studentAttendanceController');

const router = express.Router();
router.use(protect);

const markRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.TEACHER);
const viewRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.TEACHER, ROLES.STUDENT, ROLES.PARENT);

router.post('/bulk', markRoles, bulkMarkStudentAttendance);
router.get('/report', viewRoles, getStudentAttendanceReport);
router.get('/student/:studentId', viewRoles, getAttendanceByStudent);
router.get('/', viewRoles, getStudentAttendance);
router.get('/:id', viewRoles, getStudentAttendanceById);
router.put('/:id', markRoles, updateStudentAttendance);

module.exports = router;
