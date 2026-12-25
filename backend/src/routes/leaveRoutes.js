const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { uploadLeaveDocument } = require('../middleware/leaveUploadMiddleware');
const { ROLES } = require('../constants/roles');
const {
  createLeaveRequest,
  getLeaveRequests,
  getLeaveById,
  approveLeave,
  rejectLeave,
  downloadLeaveDocument,
} = require('../controllers/leaveController');

const router = express.Router();
router.use(protect);

const adminRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN);
const allRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.TEACHER, ROLES.STUDENT, ROLES.PARENT);

router.post('/', allRoles, uploadLeaveDocument, createLeaveRequest);
router.get('/', allRoles, getLeaveRequests);
router.get('/:id', allRoles, getLeaveById);
router.get('/:id/document', allRoles, downloadLeaveDocument);
router.patch('/:id/approve', adminRoles, approveLeave);
router.patch('/:id/reject', adminRoles, rejectLeave);

module.exports = router;
