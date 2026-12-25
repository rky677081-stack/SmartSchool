const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { ROLES } = require('../constants/roles');
const {
  uploadAssignmentFiles,
  uploadSubmissionFiles,
} = require('../middleware/assignmentUploadMiddleware');
const {
  createAssignment,
  listAssignments,
  getStudentAssignments,
  getAssignmentById,
  updateAssignment,
  deleteAssignment,
  submitAssignment,
  listAssignmentSubmissions,
  downloadAssignmentFile,
} = require('../controllers/assignmentController');

const router = express.Router();
router.use(protect);

const staffRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.TEACHER);
const studentOnly = requireRole(ROLES.STUDENT);

// Specific paths MUST precede /:id
router.get('/student/:studentId', getStudentAssignments);

router.post('/', staffRoles, uploadAssignmentFiles, createAssignment);
router.get('/', listAssignments);
router.get('/:id/files/:storedName', downloadAssignmentFile);
router.post('/:id/submit', studentOnly, uploadSubmissionFiles, submitAssignment);
router.get('/:id/submissions', staffRoles, listAssignmentSubmissions);
router.get('/:id', getAssignmentById);
router.put('/:id', staffRoles, uploadAssignmentFiles, updateAssignment);
router.delete('/:id', staffRoles, deleteAssignment);

module.exports = router;
