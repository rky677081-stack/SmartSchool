const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { ROLES } = require('../constants/roles');
const {
  reviewSubmission,
  returnSubmission,
  downloadSubmissionFile,
} = require('../controllers/assignmentSubmissionController');

const router = express.Router();
router.use(protect);

const staffRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.TEACHER);

router.get('/:id/files/:storedName', downloadSubmissionFile);
router.put('/:id/review', staffRoles, reviewSubmission);
router.put('/:id/return', staffRoles, returnSubmission);

module.exports = router;
