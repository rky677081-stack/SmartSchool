const mongoose = require('mongoose');

const EXAM_TYPES = Object.freeze(['unit test', 'midterm', 'final', 'practical', 'annual']);
const EXAM_STATUSES = Object.freeze(['draft', 'scheduled', 'ongoing', 'completed', 'published']);

const examinationSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Examination name is required'],
      trim: true,
      maxlength: [100, 'Examination name cannot exceed 100 characters'],
    },
    examType: {
      type: String,
      required: [true, 'Examination type is required'],
      enum: { values: EXAM_TYPES, message: 'Invalid examination type' },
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
    startDate: {
      type: Date,
      required: [true, 'Start date is required'],
    },
    endDate: {
      type: Date,
      required: [true, 'End date is required'],
      validate: {
        validator(value) {
          if (!this.startDate || !value) return true;
          return new Date(value) >= new Date(this.startDate);
        },
        message: 'End date must be on or after start date',
      },
    },
    description: {
      type: String,
      trim: true,
      maxlength: [400, 'Description cannot exceed 400 characters'],
      default: '',
    },
    status: {
      type: String,
      enum: { values: EXAM_STATUSES, message: 'Invalid examination status' },
      default: 'draft',
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    publishedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    publishedAt: { type: Date, default: null },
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

examinationSchema.index({ schoolId: 1, academicSessionId: 1, name: 1 }, { unique: true });
examinationSchema.index({ schoolId: 1, status: 1, startDate: -1 });

const Examination = mongoose.model('Examination', examinationSchema);
Examination.CONSTANTS = Object.freeze({ EXAM_TYPES, EXAM_STATUSES });

module.exports = Examination;
