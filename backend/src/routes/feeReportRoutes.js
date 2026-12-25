const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { ROLES } = require('../constants/roles');
const {
  getFeesDashboard,
  getCollectionReport,
  getOutstandingReport,
  getOverdueReport,
  getStudentFeeReport,
} = require('../controllers/feeReportController');

const router = express.Router();
router.use(protect);

const adminRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN);
const viewRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.STUDENT, ROLES.PARENT);

router.get('/dashboard', adminRoles, getFeesDashboard);
router.get('/reports/collection', adminRoles, getCollectionReport);
router.get('/reports/outstanding', adminRoles, getOutstandingReport);
router.get('/reports/overdue', adminRoles, getOverdueReport);
router.get('/reports/student/:studentId', viewRoles, getStudentFeeReport);

module.exports = router;
