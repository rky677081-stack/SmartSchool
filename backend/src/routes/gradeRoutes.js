const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { ROLES } = require('../constants/roles');
const {
  createGradeScale,
  getGradeScales,
  updateGradeScale,
  deleteGradeScale,
} = require('../controllers/gradeController');

const router = express.Router();
router.use(protect);

const adminRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN);
const viewRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.TEACHER);

router.post('/', adminRoles, createGradeScale);
router.get('/', viewRoles, getGradeScales);
router.put('/:id', adminRoles, updateGradeScale);
router.delete('/:id', adminRoles, deleteGradeScale);

module.exports = router;
