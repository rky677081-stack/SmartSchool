const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { ROLES } = require('../constants/roles');
const { assignIndividual, assignBulk, getAssignments, getAssignmentById } = require('../controllers/studentFeeAssignmentController');

const router = express.Router();
router.use(protect, requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN));

router.post('/bulk', assignBulk);
router.post('/', assignIndividual);
router.get('/', getAssignments);
router.get('/:id', getAssignmentById);

module.exports = router;
