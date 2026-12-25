const mongoose = require('mongoose');

const SECTION_STATUSES = Object.freeze(['active', 'inactive']);

const sectionSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Section name is required (e.g., A, B, C)'],
      trim: true,
      uppercase: true,
      minlength: [1, 'Section name is required'],
      maxlength: [20, 'Section name cannot exceed 20 characters'],
    },
    classId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Class',
      required: [true, 'classId is required'],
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
    capacity: {
      type: Number,
      required: [true, 'Capacity is required'],
      min: [1, 'Capacity must be at least 1'],
      max: [300, 'Capacity cannot exceed 300'],
      default: 40,
    },
    status: {
      type: String,
      enum: { values: SECTION_STATUSES, message: 'Status must be active or inactive' },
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

// Unique section name within a class (and school)
sectionSchema.index({ schoolId: 1, classId: 1, name: 1 }, { unique: true });

const Section = mongoose.model('Section', sectionSchema);
Section.STATUSES = SECTION_STATUSES;

module.exports = Section;
