const mongoose = require('mongoose');
const { DAYS_OF_WEEK } = require('../utils/part10Scope');

const timetableSchema = new mongoose.Schema(
  {
    academicSessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AcademicSession',
      required: [true, 'academicSessionId is required'],
      index: true,
    },
    classId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Class',
      required: [true, 'classId is required'],
      index: true,
    },
    sectionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Section',
      required: [true, 'sectionId is required'],
      index: true,
    },
    dayOfWeek: {
      type: String,
      required: [true, 'dayOfWeek is required'],
      enum: {
        values: DAYS_OF_WEEK,
        message: 'Invalid day of week',
      },
      index: true,
    },
    periodId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Period',
      required: [true, 'periodId is required'],
      index: true,
    },
    subjectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Subject',
      required: [true, 'subjectId is required'],
      index: true,
    },
    teacherId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Teacher',
      required: [true, 'teacherId is required'],
      index: true,
    },
    roomNumber: {
      type: String,
      trim: true,
      uppercase: true,
      maxlength: [40, 'Room number cannot exceed 40 characters'],
      default: '',
    },
    isPublished: {
      type: Boolean,
      default: false,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [300, 'Notes cannot exceed 300 characters'],
      default: '',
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

// Prevent class/section double-booking for the same period & day
timetableSchema.index(
  { schoolId: 1, academicSessionId: 1, classId: 1, sectionId: 1, dayOfWeek: 1, periodId: 1 },
  { unique: true }
);

// Prevent teacher double-booking during the same period & day
timetableSchema.index(
  { schoolId: 1, academicSessionId: 1, dayOfWeek: 1, periodId: 1, teacherId: 1 },
  { unique: true }
);

// Prevent classroom double-booking when roomNumber is assigned
timetableSchema.index(
  { schoolId: 1, academicSessionId: 1, dayOfWeek: 1, periodId: 1, roomNumber: 1 },
  {
    unique: true,
    partialFilterExpression: { roomNumber: { $type: 'string', $gt: '' } },
  }
);

const Timetable = mongoose.model('Timetable', timetableSchema);

module.exports = Timetable;
