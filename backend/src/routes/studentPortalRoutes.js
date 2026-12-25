const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { ROLES } = require('../constants/roles');
const {
  getDashboard,
  getProfile,
  getAttendance,
  getResults,
  getReportCard,
  getAssignments,
  getFees,
  getTimetable,
  getLibrary,
  getNotifications,
} = require('../controllers/studentPortalController');

const router = express.Router();

// Strictly STUDENT role only — enforced server-side
router.use(protect, requireRole(ROLES.STUDENT));

router.get('/dashboard', getDashboard);
router.get('/profile', getProfile);
router.get('/attendance', getAttendance);
router.get('/results', getResults);
router.get('/report-card/:examId', getReportCard);
router.get('/assignments', getAssignments);
router.get('/fees', getFees);
router.get('/timetable', getTimetable);
router.get('/library', getLibrary);
router.get('/notifications', getNotifications);

module.exports = router;
