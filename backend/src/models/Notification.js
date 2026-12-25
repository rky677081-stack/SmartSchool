const mongoose = require('mongoose');
const { VALID_ROLES } = require('../constants/roles');

const NOTIFICATION_TYPES = Object.freeze([
  'General announcement',
  'School notice',
  'Examination reminder',
  'Attendance alert',
  'Fee due reminder',
  'Assignment reminder',
  'Timetable update',
  'Library due-date reminder',
  'Individual notification',
]);

const NOTIFICATION_STATUSES = Object.freeze(['active', 'inactive']);

const notificationSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Notification title is required'],
      trim: true,
      maxlength: [160, 'Title cannot exceed 160 characters'],
    },
    message: {
      type: String,
      required: [true, 'Notification message is required'],
      trim: true,
      maxlength: [4000, 'Message cannot exceed 4000 characters'],
    },
    notificationType: {
      type: String,
      enum: { values: NOTIFICATION_TYPES, message: 'Invalid notification type' },
      default: 'General announcement',
      index: true,
    },
    targetRoles: {
      type: [String],
      default: [],
      validate: {
        validator: (roles) => Array.isArray(roles) && roles.every((r) => VALID_ROLES.includes(r)),
        message: 'targetRoles contains an invalid role',
      },
    },
    targetClassIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Class' }],
      default: [],
    },
    targetSectionIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Section' }],
      default: [],
    },
    recipientIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
      default: [],
    },
    schoolId: {
      type: String,
      required: [true, 'schoolId is required'],
      trim: true,
      uppercase: true,
      match: [/^[A-Z0-9]{7}$/, 'schoolId must be a 7-character code'],
      index: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    publishedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    expiresAt: {
      type: Date,
      default: null,
      index: true,
      validate: {
        validator(v) {
          return !v || !this.publishedAt || new Date(v) > new Date(this.publishedAt);
        },
        message: 'Expiry date must be later than the publish date.',
      },
    },
    status: {
      type: String,
      enum: { values: NOTIFICATION_STATUSES, message: 'Status must be active or inactive' },
      default: 'active',
      index: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(doc, ret) {
        ret.id = ret._id.toString();
        delete ret.__v;
        return ret;
      },
    },
  }
);

notificationSchema.index({ schoolId: 1, status: 1, publishedAt: -1 });
notificationSchema.index({ schoolId: 1, targetRoles: 1, status: 1, publishedAt: -1 });
notificationSchema.index({ schoolId: 1, recipientIds: 1, status: 1 });

const Notification = mongoose.model('Notification', notificationSchema);
Notification.TYPES = NOTIFICATION_TYPES;
Notification.STATUSES = NOTIFICATION_STATUSES;

module.exports = Notification;
