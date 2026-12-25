const mongoose = require('mongoose');

const RESULT_STATUSES = Object.freeze(['pass', 'fail', 'absent']);

const resultAuditSchema = new mongoose.Schema(
  {
    previousTotal: { type: Number, required: true },
    newTotal: { type: Number, required: true },
    previousStatus: { type: String, enum: RESULT_STATUSES, required: true },
    newStatus: { type: String, enum: RESULT_STATUSES, required: true },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    reason: { type: String, required: true, trim: true, maxlength: 300 },
    changedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const examResultSchema = new mongoose.Schema(
  {
    examinationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Examination',
      required: [true, 'examinationId is required'],
      index: true,
    },
    examScheduleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ExamSchedule',
      required: [true, 'examScheduleId is required'],
      index: true,
    },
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
      default: null,
    },
    theoryMarks: { type: Number, min: 0, default: 0 },
    practicalMarks: { type: Number, min: 0, default: 0 },
    internalMarks: { type: Number, min: 0, default: 0 },
    totalMarks: { type: Number, min: 0, required: true },
    percentage: { type: Number, min: 0, max: 100, required: true },
    grade: { type: String, required: true, trim: true },
    resultStatus: {
      type: String,
      required: true,
      enum: { values: RESULT_STATUSES, message: 'Invalid result status' },
    },
    remarks: { type: String, trim: true, maxlength: 250, default: '' },
    enteredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    verifiedAt: { type: Date, default: null },
    correctionReason: { type: String, trim: true, maxlength: 300, default: '' },
    auditHistory: { type: [resultAuditSchema], default: [] },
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

// Prevent duplicate student results for the same exam schedule
examResultSchema.index({ schoolId: 1, examScheduleId: 1, studentId: 1 }, { unique: true });
examResultSchema.index({ schoolId: 1, examinationId: 1, studentId: 1 });
examResultSchema.index({ schoolId: 1, examinationId: 1, classId: 1 });

const ExamResult = mongoose.model('ExamResult', examResultSchema);
ExamResult.STATUSES = RESULT_STATUSES;

module.exports = ExamResult;
