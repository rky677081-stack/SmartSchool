const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { ROLES } = require('../constants/roles');
const { createSection, getSections, updateSection, deleteSection } = require('../controllers/sectionController');

const router = express.Router();
router.use(protect);

const manageRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN);
const viewRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.TEACHER, ROLES.STUDENT, ROLES.PARENT);

router.post('/', manageRoles, createSection);
router.get('/', viewRoles, getSections);
router.put('/:id', manageRoles, updateSection);
router.delete('/:id', manageRoles, deleteSection);

module.exports = router;
