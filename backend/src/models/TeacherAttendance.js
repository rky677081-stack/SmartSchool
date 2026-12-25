const mongoose = require('mongoose');

const TEACHER_ATTENDANCE_STATUSES = Object.freeze(['present', 'absent', 'late', 'leave']);

const auditEntrySchema = new mongoose.Schema(
  {
    previousStatus: { type: String, enum: TEACHER_ATTENDANCE_STATUSES, required: true },
    newStatus: { type: String, enum: TEACHER_ATTENDANCE_STATUSES, required: true },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    reason: { type: String, required: true, trim: true, maxlength: 250 },
    changedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const teacherAttendanceSchema = new mongoose.Schema(
  {
    teacherId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Teacher',
      required: [true, 'teacherId is required'],
      index: true,
    },
    schoolId: {
      type: String,
      required: [true, 'schoolId is required'],
      trim: true,
      uppercase: true,
      match: [/^[A-Z0-9]{7}$/, 'schoolId must be a 7-character code'],
      index: true,
    },
    date: {
      type: Date,
      required: [true, 'Attendance date is required'],
    },
    status: {
      type: String,
      required: [true, 'Status is required'],
      enum: { values: TEACHER_ATTENDANCE_STATUSES, message: 'Status must be present, absent, late, or leave' },
    },
    checkIn: { type: String, trim: true, maxlength: 20, default: '' },
    checkOut: { type: String, trim: true, maxlength: 20, default: '' },
    remarks: { type: String, trim: true, maxlength: 250, default: '' },
    markedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    correctionReason: { type: String, trim: true, maxlength: 250, default: '' },
    auditHistory: { type: [auditEntrySchema], default: [] },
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

// Prevent duplicate attendance per teacher per day
teacherAttendanceSchema.index({ schoolId: 1, teacherId: 1, date: 1 }, { unique: true });
teacherAttendanceSchema.index({ schoolId: 1, date: -1, status: 1 });

const TeacherAttendance = mongoose.model('TeacherAttendance', teacherAttendanceSchema);
TeacherAttendance.STATUSES = TEACHER_ATTENDANCE_STATUSES;

module.exports = TeacherAttendance;
