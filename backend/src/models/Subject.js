const mongoose = require('mongoose');

const SUBJECT_TYPES = Object.freeze(['compulsory', 'optional', 'elective']);
const SUBJECT_STATUSES = Object.freeze(['active', 'inactive']);

const subjectSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Subject name is required'],
      trim: true,
      maxlength: [100, 'Subject name cannot exceed 100 characters'],
    },
    code: {
      type: String,
      required: [true, 'Subject code is required'],
      trim: true,
      uppercase: true,
      minlength: [2, 'Subject code must be at least 2 characters'],
      maxlength: [20, 'Subject code cannot exceed 20 characters'],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [250, 'Description cannot exceed 250 characters'],
      default: '',
    },
    subjectType: {
      type: String,
      enum: { values: SUBJECT_TYPES, message: 'Subject type must be compulsory, optional, or elective' },
      default: 'compulsory',
    },
    maximumMarks: {
      type: Number,
      required: [true, 'Maximum marks is required'],
      min: [1, 'Maximum marks must be at least 1'],
      max: [1000, 'Maximum marks cannot exceed 1000'],
      default: 100,
    },
    passingMarks: {
      type: Number,
      required: [true, 'Passing marks is required'],
      min: [0, 'Passing marks cannot be negative'],
      validate: {
        validator(value) {
          if (this.maximumMarks === undefined || this.maximumMarks === null) return true;
          return value <= this.maximumMarks;
        },
        message: 'Passing marks cannot exceed maximum marks',
      },
      default: 33,
    },
    classIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Class' }],
      default: [],
    },
    sectionIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Section' }],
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
    academicSessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AcademicSession',
      required: [true, 'academicSessionId is required'],
      index: true,
    },
    status: {
      type: String,
      enum: { values: SUBJECT_STATUSES, message: 'Status must be active or inactive' },
      default: 'active',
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

// Unique subject code within school & academic session
subjectSchema.index({ schoolId: 1, academicSessionId: 1, code: 1 }, { unique: true });

const Subject = mongoose.model('Subject', subjectSchema);
Subject.TYPES = SUBJECT_TYPES;
Subject.STATUSES = SUBJECT_STATUSES;

module.exports = Subject;
