const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { ROLES } = require('../constants/roles');
const {
  listRegistrationRequests,
  getRegistrationRequestById,
  approveRegistrationRequest,
  rejectRegistrationRequest,
} = require('../controllers/registrationRequestController');

const router = express.Router();
router.use(protect, requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN));

router.get('/', listRegistrationRequests);
router.get('/:id', getRegistrationRequestById);
router.patch('/:id/approve', approveRegistrationRequest);
router.patch('/:id/reject', rejectRegistrationRequest);

module.exports = router;
