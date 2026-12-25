const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { ROLES } = require('../constants/roles');
const {
  createNotification,
  listNotifications,
  getUnreadCount,
  getNotificationById,
  markAsRead,
  markAllAsRead,
  updateNotification,
  deleteNotification,
} = require('../controllers/notificationController');

const router = express.Router();
router.use(protect);

const adminRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN);
const senderRoles = requireRole(ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.TEACHER);

// Specific paths MUST precede /:id
router.get('/unread-count', getUnreadCount);
router.patch('/read-all', markAllAsRead);

router.post('/', senderRoles, createNotification);
router.get('/', listNotifications);
router.get('/:id', getNotificationById);
router.patch('/:id/read', markAsRead);
router.put('/:id', adminRoles, updateNotification);
router.delete('/:id', adminRoles, deleteNotification);

module.exports = router;
