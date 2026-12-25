const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { ROLES } = require('../constants/roles');
const { createConcession, getConcessions, approveConcession, rejectConcession } = require('../controllers/feeConcessionController');

const router = express.Router();
router.use(protect, requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN));

router.post('/', createConcession);
router.get('/', getConcessions);
router.patch('/:id/approve', approveConcession);
router.patch('/:id/reject', rejectConcession);

module.exports = router;
