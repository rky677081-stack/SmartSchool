const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { ROLES } = require('../constants/roles');
const {
  createExamination,
  getExaminations,
  getExaminationById,
  updateExamination,
  updateExaminationStatus,
  publishExamination,
} = require('../controllers/examinationController');

const router = express.Router();
router.use(protect);

const adminRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN);
const viewRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.TEACHER, ROLES.STUDENT, ROLES.PARENT);

router.post('/', adminRoles, createExamination);
router.get('/', viewRoles, getExaminations);
router.get('/:id', viewRoles, getExaminationById);
router.put('/:id', adminRoles, updateExamination);
router.patch('/:id/status', adminRoles, updateExaminationStatus);
router.patch('/:id/publish', adminRoles, publishExamination);

module.exports = router;
