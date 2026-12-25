const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { ROLES } = require('../constants/roles');
const { registrationRateLimiter } = require('../middleware/rateLimitMiddleware');
const { linkAdditionalChild } = require('../controllers/registrationController');
const {
  getDashboard,
  getChildren,
  getChildProfile,
  getChildAttendance,
  getChildResults,
  getChildReportCard,
  getChildAssignments,
  getChildFees,
  getChildTimetable,
  getChildLibrary,
  getNotifications,
} = require('../controllers/parentPortalController');

const router = express.Router();

// Strictly PARENT role only — enforced server-side
router.use(protect, requireRole(ROLES.PARENT));

router.get('/dashboard', getDashboard);
router.get('/children', getChildren);
router.post('/children/link', registrationRateLimiter, linkAdditionalChild);
router.get('/children/:studentId/profile', getChildProfile);
router.get('/children/:studentId/attendance', getChildAttendance);
router.get('/children/:studentId/results', getChildResults);
router.get('/children/:studentId/report-card/:examId', getChildReportCard);
router.get('/children/:studentId/assignments', getChildAssignments);
router.get('/children/:studentId/fees', getChildFees);
router.get('/children/:studentId/timetable', getChildTimetable);
router.get('/children/:studentId/library', getChildLibrary);
router.get('/notifications', getNotifications);

module.exports = router;
