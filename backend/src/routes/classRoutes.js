const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { ROLES } = require('../constants/roles');
const { createClass, getClasses, getClassById, updateClass, deleteClass } = require('../controllers/classController');

const router = express.Router();
router.use(protect);

const manageRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN);
const viewRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.TEACHER, ROLES.STUDENT, ROLES.PARENT);

router.post('/', manageRoles, createClass);
router.get('/', viewRoles, getClasses);
router.get('/:id', viewRoles, getClassById);
router.put('/:id', manageRoles, updateClass);
router.delete('/:id', manageRoles, deleteClass);

module.exports = router;
