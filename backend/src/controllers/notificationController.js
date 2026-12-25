const Notification = require('../models/Notification');
const NotificationRead = require('../models/NotificationRead');
const { ROLES, VALID_ROLES } = require('../constants/roles');
const {
  isValidObjectId,
  escapeRegex,
  getPagination,
  paginationMeta,
  handleMongooseError,
} = require('../utils/schoolScope');
const {
  resolvePart10SchoolId,
  getTeacherForUser,
  getAuthorizedStudentsForUser,
  getActiveTeacherAssignments,
} = require('../utils/part10Scope');

/**
 * Builds the MongoDB visibility filter guaranteeing a user NEVER sees another school's
 * or another user's private notifications.
 */
async function buildUserVisibilityFilter(user, schoolId, { includeExpired = false, includeInactive = false } = {}) {
  const now = new Date();
  const base = { schoolId };

  if (!includeInactive || ![ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN].includes(user.role)) {
    base.status = 'active';
  }

  // Admins managing announcements can view scheduled/expired records
  if ([ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN].includes(user.role) && includeExpired) {
    return base;
  }

  base.publishedAt = { $lte: now };
  base.$and = [
    { $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] },
  ];

  if (user.role === ROLES.SUPER_ADMIN || user.role === ROLES.SCHOOL_ADMIN) {
    return base;
  }

  if (user.role === ROLES.TEACHER) {
    const teacher = await getTeacherForUser(user, schoolId);
    const assignments = teacher ? await getActiveTeacherAssignments(teacher._id, schoolId) : [];
    const assignedClassIds = assignments.map((a) => a.classId);
    base.$and.push({
      $or: [
        { recipientIds: user._id },
        { createdBy: user._id },
        { targetRoles: ROLES.TEACHER, targetClassIds: { $size: 0 } },
        ...(assignedClassIds.length
          ? [{ targetRoles: ROLES.TEACHER, targetClassIds: { $in: assignedClassIds } }]
          : []),
      ],
    });
    return base;
  }

  // STUDENT or PARENT
  const students = await getAuthorizedStudentsForUser(user, schoolId);
  const classIds = students.map((s) => s.classRef).filter(Boolean);
  const sectionIds = students.map((s) => s.sectionRef).filter(Boolean);

  const audienceOr = [
    { recipientIds: user._id },
    { targetRoles: user.role, targetClassIds: { $size: 0 } },
  ];

  if (classIds.length) {
    audienceOr.push({
      targetRoles: user.role,
      targetClassIds: { $in: classIds },
      $or: [
        { targetSectionIds: { $size: 0 } },
        ...(sectionIds.length ? [{ targetSectionIds: { $in: sectionIds } }] : []),
      ],
    });
  }

  base.$and.push({ $or: audienceOr });
  return base;
}

async function createNotification(req, res) {
  try {
    const scope = resolvePart10SchoolId(req, {
      allowedRoles: [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN, ROLES.TEACHER],
    });
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    const {
      title,
      message,
      notificationType,
      targetRoles,
      targetClassIds,
      targetSectionIds,
      recipientIds,
      publishedAt,
      expiresAt,
      status,
    } = req.body || {};

    if (!title || !String(title).trim() || !message || !String(message).trim()) {
      return res.status(400).json({ success: false, message: 'title and message are required.' });
    }

    const cleanRoles = Array.isArray(targetRoles)
      ? [...new Set(targetRoles.filter((r) => VALID_ROLES.includes(r)))]
      : [];
    const cleanClasses = Array.isArray(targetClassIds)
      ? [...new Set(targetClassIds.map(String).filter(isValidObjectId))]
      : [];
    const cleanSections = Array.isArray(targetSectionIds)
      ? [...new Set(targetSectionIds.map(String).filter(isValidObjectId))]
      : [];
    const cleanRecipients = Array.isArray(recipientIds)
      ? [...new Set(recipientIds.map(String).filter(isValidObjectId))]
      : [];

    if (!cleanRoles.length && !cleanRecipients.length) {
      return res.status(400).json({
        success: false,
        message: 'Specify at least one targetRole or individual recipientId.',
      });
    }

    // Teachers may only send class-specific notifications to their assigned classes
    if (req.user.role === ROLES.TEACHER) {
      if (cleanRoles.includes(ROLES.SUPER_ADMIN) || cleanRoles.includes(ROLES.SCHOOL_ADMIN)) {
        return res.status(403).json({
          success: false,
          message: 'Teachers cannot broadcast announcements to administrators.',
        });
      }
      if (!cleanClasses.length && !cleanRecipients.length) {
        return res.status(400).json({
          success: false,
          message: 'Teachers must target at least one assigned class or specific recipient.',
        });
      }
      if (cleanClasses.length) {
        const teacher = await getTeacherForUser(req.user, scope.schoolId);
        const assignments = teacher ? await getActiveTeacherAssignments(teacher._id, scope.schoolId) : [];
        const allowedSet = new Set(assignments.map((a) => String(a.classId)));
        const unauthorized = cleanClasses.find((cid) => !allowedSet.has(cid));
        if (unauthorized) {
          return res.status(403).json({
            success: false,
            message: 'You can send announcements only to your assigned classes.',
          });
        }
      }
    }

    const pubDate = publishedAt ? new Date(publishedAt) : new Date();
    const expDate = expiresAt ? new Date(expiresAt) : null;
    if (Number.isNaN(pubDate.getTime()) || (expDate && Number.isNaN(expDate.getTime()))) {
      return res.status(400).json({ success: false, message: 'Invalid publishedAt or expiresAt date.' });
    }

    const notification = await Notification.create({
      title: String(title).trim(),
      message: String(message).trim(),
      notificationType: Notification.TYPES.includes(notificationType)
        ? notificationType
        : 'General announcement',
      targetRoles: cleanRoles,
      targetClassIds: cleanClasses,
      targetSectionIds: cleanSections,
      recipientIds: cleanRecipients,
      schoolId: scope.schoolId,
      createdBy: req.user._id,
      publishedAt: pubDate,
      expiresAt: expDate,
      status: status === 'inactive' ? 'inactive' : 'active',
    });

    return res.status(201).json({
      success: true,
      message: 'Announcement created successfully.',
      data: notification,
    });
  } catch (err) {
    const handled = handleMongooseError(res, err);
    if (handled) return handled;
    return res.status(500).json({ success: false, message: 'Failed to create notification.' });
  }
}

async function listNotifications(req, res) {
  try {
    const scope = resolvePart10SchoolId(req);
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    const manageMode =
      req.query.manage === 'true' &&
      [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN].includes(req.user.role);

    const filter = await buildUserVisibilityFilter(req.user, scope.schoolId, {
      includeExpired: manageMode,
      includeInactive: manageMode,
    });

    if (req.query.notificationType && Notification.TYPES.includes(req.query.notificationType)) {
      filter.notificationType = req.query.notificationType;
    }
    if (req.query.search) {
      const rx = new RegExp(escapeRegex(req.query.search.trim()), 'i');
      filter.$and = filter.$and || [];
      filter.$and.push({ $or: [{ title: rx }, { message: rx }] });
    }

    const { page, limit, skip } = getPagination(req.query);
    const [items, total] = await Promise.all([
      Notification.find(filter)
        .populate('createdBy', 'fullName role')
        .populate('targetClassIds', 'name')
        .populate('targetSectionIds', 'name')
        .sort({ publishedAt: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit),
      Notification.countDocuments(filter),
    ]);

    const notifIds = items.map((n) => n._id);
    const [reads, readCounts] = await Promise.all([
      NotificationRead.find({ notificationId: { $in: notifIds }, userId: req.user._id }).select('notificationId readAt'),
      manageMode
        ? NotificationRead.aggregate([
            { $match: { schoolId: scope.schoolId, notificationId: { $in: notifIds } } },
            { $group: { _id: '$notificationId', count: { $sum: 1 } } },
          ])
        : [],
    ]);

    const readMap = new Map(reads.map((r) => [String(r.notificationId), r.readAt]));
    const countMap = new Map(readCounts.map((c) => [String(c._id), c.count]));

    const data = items.map((n) => {
      const json = n.toJSON();
      json.isRead = readMap.has(String(n._id));
      json.readAt = readMap.get(String(n._id)) || null;
      if (manageMode) {
        json.readCount = countMap.get(String(n._id)) || 0;
      }
      return json;
    });

    const finalData = req.query.unreadOnly === 'true' ? data.filter((d) => !d.isRead) : data;

    return res.status(200).json({
      success: true,
      data: finalData,
      pagination: paginationMeta(total, page, limit, finalData.length),
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load notifications.' });
  }
}

async function getUnreadCount(req, res) {
  try {
    const scope = resolvePart10SchoolId(req);
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    const filter = await buildUserVisibilityFilter(req.user, scope.schoolId);
    const visibleIds = await Notification.find(filter).distinct('_id');
    if (!visibleIds.length) {
      return res.status(200).json({ success: true, data: { unreadCount: 0 } });
    }

    const readCount = await NotificationRead.countDocuments({
      schoolId: scope.schoolId,
      userId: req.user._id,
      notificationId: { $in: visibleIds },
    });

    return res.status(200).json({
      success: true,
      data: { unreadCount: Math.max(0, visibleIds.length - readCount) },
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to fetch unread count.' });
  }
}

async function getNotificationById(req, res) {
  try {
    const scope = resolvePart10SchoolId(req);
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid notification ID.' });
    }

    const isAdmin = [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN].includes(req.user.role);
    const filter = await buildUserVisibilityFilter(req.user, scope.schoolId, {
      includeExpired: isAdmin,
      includeInactive: isAdmin,
    });
    filter._id = req.params.id;

    const notification = await Notification.findOne(filter)
      .populate('createdBy', 'fullName role')
      .populate('targetClassIds', 'name')
      .populate('targetSectionIds', 'name');
    if (!notification) {
      return res.status(404).json({ success: false, message: 'Notification not found or access denied.' });
    }

    const read = await NotificationRead.findOne({ notificationId: notification._id, userId: req.user._id });
    const json = notification.toJSON();
    json.isRead = Boolean(read);
    json.readAt = read ? read.readAt : null;

    return res.status(200).json({ success: true, data: json });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load notification.' });
  }
}

async function markAsRead(req, res) {
  try {
    const scope = resolvePart10SchoolId(req);
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid notification ID.' });
    }

    const filter = await buildUserVisibilityFilter(req.user, scope.schoolId);
    filter._id = req.params.id;
    const exists = await Notification.findOne(filter).select('_id');
    if (!exists) {
      return res.status(404).json({ success: false, message: 'Notification not found or access denied.' });
    }

    const read = await NotificationRead.findOneAndUpdate(
      { notificationId: exists._id, userId: req.user._id },
      { $setOnInsert: { schoolId: scope.schoolId, readAt: new Date() } },
      { upsert: true, new: true }
    );

    return res.status(200).json({ success: true, message: 'Marked as read.', data: read });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to mark notification as read.' });
  }
}

async function markAllAsRead(req, res) {
  try {
    const scope = resolvePart10SchoolId(req);
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    const filter = await buildUserVisibilityFilter(req.user, scope.schoolId);
    const visibleIds = await Notification.find(filter).distinct('_id');

    if (visibleIds.length > 0) {
      const now = new Date();
      const ops = visibleIds.map((nid) => ({
        updateOne: {
          filter: { notificationId: nid, userId: req.user._id },
          update: { $setOnInsert: { schoolId: scope.schoolId, readAt: now } },
          upsert: true,
        },
      }));
      await NotificationRead.bulkWrite(ops);
    }

    return res.status(200).json({
      success: true,
      message: 'All visible notifications marked as read.',
      data: { markedCount: visibleIds.length },
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to mark all notifications as read.' });
  }
}

async function updateNotification(req, res) {
  try {
    const scope = resolvePart10SchoolId(req, {
      allowedRoles: [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN],
    });
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid notification ID.' });
    }

    const notification = await Notification.findOne({ _id: req.params.id, schoolId: scope.schoolId });
    if (!notification) return res.status(404).json({ success: false, message: 'Notification not found.' });

    const { title, message, notificationType, targetRoles, expiresAt, status } = req.body || {};
    if (title !== undefined) notification.title = String(title).trim();
    if (message !== undefined) notification.message = String(message).trim();
    if (notificationType && Notification.TYPES.includes(notificationType)) {
      notification.notificationType = notificationType;
    }
    if (Array.isArray(targetRoles)) {
      notification.targetRoles = [...new Set(targetRoles.filter((r) => VALID_ROLES.includes(r)))];
    }
    if (expiresAt !== undefined) notification.expiresAt = expiresAt ? new Date(expiresAt) : null;
    if (status && Notification.STATUSES.includes(status)) notification.status = status;

    await notification.save();
    return res.status(200).json({
      success: true,
      message: 'Notification updated successfully.',
      data: notification,
    });
  } catch (err) {
    const handled = handleMongooseError(res, err);
    if (handled) return handled;
    return res.status(500).json({ success: false, message: 'Failed to update notification.' });
  }
}

async function deleteNotification(req, res) {
  try {
    const scope = resolvePart10SchoolId(req, {
      allowedRoles: [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN],
    });
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid notification ID.' });
    }

    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, schoolId: scope.schoolId },
      { $set: { status: 'inactive' } },
      { new: true }
    );
    if (!notification) return res.status(404).json({ success: false, message: 'Notification not found.' });

    return res.status(200).json({
      success: true,
      message: 'Notification deactivated successfully.',
      data: notification,
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to deactivate notification.' });
  }
}

module.exports = {
  buildUserVisibilityFilter,
  createNotification,
  listNotifications,
  getUnreadCount,
  getNotificationById,
  markAsRead,
  markAllAsRead,
  updateNotification,
  deleteNotification,
};
