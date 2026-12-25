const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { ROLES } = require('../constants/roles');
const {
  createTimetableEntry,
  listTimetable,
  getTimetableById,
  updateTimetableEntry,
  deleteTimetableEntry,
  getClassTimetable,
  getTeacherTimetable,
  getStudentTimetable,
} = require('../controllers/timetableController');

const router = express.Router();
router.use(protect);

const adminRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN);

// Specific paths MUST precede /:id
router.get('/class/:classId', getClassTimetable);
router.get('/teacher/:teacherId', getTeacherTimetable);
router.get('/student/:studentId', getStudentTimetable);

router.post('/', adminRoles, createTimetableEntry);
router.get('/', listTimetable);
router.get('/:id', getTimetableById);
router.put('/:id', adminRoles, updateTimetableEntry);
router.delete('/:id', adminRoles, deleteTimetableEntry);

module.exports = router;
