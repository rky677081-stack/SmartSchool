const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { ROLES } = require('../constants/roles');
const { getAdminDashboard } = require('../controllers/dashboardController');

const router = express.Router();

// Strictly protected for SUPER_ADMIN and SCHOOL_ADMIN only
router.use(protect, requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN));

router.get('/', getAdminDashboard);

module.exports = router;
