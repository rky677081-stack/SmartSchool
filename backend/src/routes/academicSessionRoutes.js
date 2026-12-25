const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { ROLES } = require('../constants/roles');
const {
  createSession,
  getSessions,
  getSessionById,
  updateSession,
  activateSession,
  closeSession,
} = require('../controllers/academicSessionController');

const router = express.Router();
router.use(protect);

const manageRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN);
const viewRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.TEACHER, ROLES.STUDENT, ROLES.PARENT);

router.post('/', manageRoles, createSession);
router.get('/', viewRoles, getSessions);
router.get('/:id', viewRoles, getSessionById);
router.put('/:id', manageRoles, updateSession);
router.patch('/:id/activate', manageRoles, activateSession);
router.patch('/:id/close', manageRoles, closeSession);

module.exports = router;
