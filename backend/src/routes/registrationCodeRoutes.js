const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { ROLES } = require('../constants/roles');
const {
  generateRegistrationCode,
  listRegistrationCodes,
  toggleRegistrationCodeStatus,
} = require('../controllers/registrationCodeController');

const router = express.Router();
router.use(protect, requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN));

router.post('/', generateRegistrationCode);
router.get('/', listRegistrationCodes);
router.patch('/:id/status', toggleRegistrationCodeStatus);

module.exports = router;
