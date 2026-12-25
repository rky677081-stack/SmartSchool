const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { ROLES } = require('../constants/roles');
const {
  createAssignment,
  getAssignments,
  updateAssignment,
  deleteAssignment,
} = require('../controllers/teacherAssignmentController');

const router = express.Router();
router.use(protect);

const manageRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN);
const viewRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.TEACHER);

router.post('/', manageRoles, createAssignment);
router.get('/', viewRoles, getAssignments);
router.put('/:id', manageRoles, updateAssignment);
router.delete('/:id', manageRoles, deleteAssignment);

module.exports = router;
