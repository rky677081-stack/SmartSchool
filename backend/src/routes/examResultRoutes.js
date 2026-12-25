const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { ROLES } = require('../constants/roles');
const {
  bulkEnterResults,
  getExamAnalytics,
  getExamResults,
  getExamResultById,
  updateExamResult,
  verifyExamResult,
  getResultsByStudent,
  getResultsByClass,
  getReportCard,
  downloadReportCardPdf,
} = require('../controllers/examResultController');

const router = express.Router();
router.use(protect);

const adminRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN);
const enterRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.TEACHER);
const viewRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.TEACHER, ROLES.STUDENT, ROLES.PARENT);

// Specific routes MUST precede /:id
router.post('/bulk', enterRoles, bulkEnterResults);
router.get('/analytics', viewRoles, getExamAnalytics);
router.get('/student/:studentId', viewRoles, getResultsByStudent);
router.get('/class/:classId', enterRoles, getResultsByClass);
router.get('/report-card/:studentId/:examinationId/pdf', viewRoles, downloadReportCardPdf);
router.get('/report-card/:studentId/:examinationId', viewRoles, getReportCard);

router.get('/', viewRoles, getExamResults);
router.get('/:id', viewRoles, getExamResultById);
router.put('/:id', enterRoles, updateExamResult);
router.patch('/:id/verify', adminRoles, verifyExamResult);

module.exports = router;
