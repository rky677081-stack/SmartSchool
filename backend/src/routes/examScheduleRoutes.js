const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { ROLES } = require('../constants/roles');
const {
  createExamSchedule,
  getExamSchedules,
  updateExamSchedule,
  deleteExamSchedule,
} = require('../controllers/examScheduleController');

const router = express.Router();
router.use(protect);

const adminRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN);
const viewRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.TEACHER, ROLES.STUDENT, ROLES.PARENT);

router.post('/', adminRoles, createExamSchedule);
router.get('/', viewRoles, getExamSchedules);
router.put('/:id', adminRoles, updateExamSchedule);
router.delete('/:id', adminRoles, deleteExamSchedule);

module.exports = router;
