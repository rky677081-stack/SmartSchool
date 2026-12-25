const mongoose = require('mongoose');

const ATTENDANCE_STATUSES = Object.freeze(['present', 'absent', 'late', 'leave']);

const auditEntrySchema = new mongoose.Schema(
  {
    previousStatus: { type: String, enum: ATTENDANCE_STATUSES, required: true },
    newStatus: { type: String, enum: ATTENDANCE_STATUSES, required: true },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    reason: { type: String, required: true, trim: true, maxlength: 250 },
    changedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const studentAttendanceSchema = new mongoose.Schema(
  {
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: [true, 'studentId is required'],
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
    date: {
      type: Date,
      required: [true, 'Attendance date is required'],
    },
    status: {
      type: String,
      required: [true, 'Attendance status is required'],
      enum: { values: ATTENDANCE_STATUSES, message: 'Status must be present, absent, late, or leave' },
    },
    arrivalTime: {
      type: String,
      trim: true,
      maxlength: 20,
      default: '',
    },
    remarks: {
      type: String,
      trim: true,
      maxlength: 250,
      default: '',
    },
    markedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    correctionReason: {
      type: String,
      trim: true,
      maxlength: 250,
      default: '',
    },
    auditHistory: {
      type: [auditEntrySchema],
      default: [],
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

// One attendance record per student per date per academic session
studentAttendanceSchema.index(
  { schoolId: 1, academicSessionId: 1, studentId: 1, date: 1 },
  { unique: true }
);
studentAttendanceSchema.index({ schoolId: 1, date: 1, classId: 1, sectionId: 1 });
studentAttendanceSchema.index({ schoolId: 1, studentId: 1, date: -1 });

const StudentAttendance = mongoose.model('StudentAttendance', studentAttendanceSchema);
StudentAttendance.STATUSES = ATTENDANCE_STATUSES;

module.exports = StudentAttendance;
