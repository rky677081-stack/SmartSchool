const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { uploadTeacherFiles } = require('../middleware/teacherUploadMiddleware');
const { ROLES } = require('../constants/roles');
const {
  createTeacher,
  getTeacherStats,
  getTeachers,
  getTeacherById,
  updateTeacher,
  updateTeacherStatus,
  updateTeacherAssignments,
  createTeacherAccount,
  archiveTeacher,
  downloadTeacherFile,
  deleteTeacherDocument,
} = require('../controllers/teacherController');

const router = express.Router();

// Every teacher/staff route requires authentication
router.use(protect);

const manageRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN);
const viewRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.TEACHER);

// /stats MUST be registered before /:id
router.get('/stats', viewRoles, getTeacherStats);

router.get('/', viewRoles, getTeachers);
router.post('/', manageRoles, uploadTeacherFiles, createTeacher);

router.get('/:id', viewRoles, getTeacherById);
router.put('/:id', manageRoles, uploadTeacherFiles, updateTeacher);
router.delete('/:id', manageRoles, archiveTeacher);

router.patch('/:id/status', manageRoles, updateTeacherStatus);
router.patch('/:id/assignments', manageRoles, updateTeacherAssignments);
router.post('/:id/account', manageRoles, createTeacherAccount);

router.get('/:id/files/:storedName', viewRoles, downloadTeacherFile);
router.delete('/:id/documents/:docId', manageRoles, deleteTeacherDocument);

module.exports = router;
