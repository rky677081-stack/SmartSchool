const mongoose = require('mongoose');
const { isValidTimeRange } = require('../utils/examUtils');

const examScheduleSchema = new mongoose.Schema(
  {
    examinationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Examination',
      required: [true, 'examinationId is required'],
      index: true,
    },
    academicSessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AcademicSession',
      required: [true, 'academicSessionId is required'],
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
    subjectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Subject',
      required: [true, 'subjectId is required'],
      index: true,
    },
    examDate: {
      type: Date,
      required: [true, 'examDate is required'],
    },
    startTime: {
      type: String,
      required: [true, 'startTime is required (HH:MM)'],
      trim: true,
    },
    endTime: {
      type: String,
      required: [true, 'endTime is required (HH:MM)'],
      trim: true,
      validate: {
        validator(value) {
          return isValidTimeRange(this.startTime, value);
        },
        message: 'endTime must be valid HH:MM and later than startTime',
      },
    },
    maximumMarks: {
      type: Number,
      required: [true, 'maximumMarks is required'],
      min: [1, 'maximumMarks must be at least 1'],
      max: [1000, 'maximumMarks cannot exceed 1000'],
    },
    passingMarks: {
      type: Number,
      required: [true, 'passingMarks is required'],
      min: [0, 'passingMarks cannot be negative'],
      validate: {
        validator(value) {
          if (this.maximumMarks === undefined || this.maximumMarks === null) return true;
          return value <= this.maximumMarks;
        },
        message: 'passingMarks cannot exceed maximumMarks',
      },
    },
    roomNumber: { type: String, trim: true, maxlength: 40, default: '' },
    instructions: { type: String, trim: true, maxlength: 400, default: '' },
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

examScheduleSchema.index(
  { schoolId: 1, examinationId: 1, classId: 1, sectionId: 1, subjectId: 1 },
  { unique: true }
);
examScheduleSchema.index({ schoolId: 1, examDate: 1, classId: 1 });

module.exports = mongoose.model('ExamSchedule', examScheduleSchema);
