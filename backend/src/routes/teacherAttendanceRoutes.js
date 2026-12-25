const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { ROLES } = require('../constants/roles');
const {
  bulkMarkTeacherAttendance,
  getTeacherAttendance,
  updateTeacherAttendance,
  getTeacherAttendanceReport,
} = require('../controllers/teacherAttendanceController');

const router = express.Router();
router.use(protect);

const adminRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN);
const viewRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.TEACHER);

router.post('/bulk', adminRoles, bulkMarkTeacherAttendance);
router.get('/report', viewRoles, getTeacherAttendanceReport);
router.get('/', viewRoles, getTeacherAttendance);
router.put('/:id', adminRoles, updateTeacherAttendance);

module.exports = router;
