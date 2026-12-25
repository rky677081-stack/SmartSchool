const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { uploadStudentFiles } = require('../middleware/uploadMiddleware');
const { ROLES } = require('../constants/roles');
const {
  createStudent,
  getStudentStats,
  getStudents,
  getStudentById,
  updateStudent,
  updateStudentStatus,
  promoteStudent,
  deleteStudent,
  downloadStudentFile,
  deleteStudentDocument,
} = require('../controllers/studentController');

const router = express.Router();

// Every student endpoint requires a valid authenticated JWT cookie
router.use(protect);

const manageRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN);
const viewRoles = requireRole(
  ROLES.SUPER_ADMIN,
  ROLES.SCHOOL_ADMIN,
  ROLES.TEACHER,
  ROLES.STUDENT,
  ROLES.PARENT
);

// NOTE: /stats MUST be registered before /:id so Express does not treat "stats" as an ID
router.get('/stats', viewRoles, getStudentStats);

router.get('/', viewRoles, getStudents);
router.post('/', manageRoles, uploadStudentFiles, createStudent);

router.get('/:id', viewRoles, getStudentById);
router.put('/:id', manageRoles, uploadStudentFiles, updateStudent);
router.patch('/:id/status', manageRoles, updateStudentStatus);
router.post('/:id/promote', manageRoles, promoteStudent);
router.delete('/:id', manageRoles, deleteStudent);

// Protected file access & document management
router.get('/:id/files/:storedName', viewRoles, downloadStudentFile);
router.delete('/:id/documents/:docId', manageRoles, deleteStudentDocument);

module.exports = router;
