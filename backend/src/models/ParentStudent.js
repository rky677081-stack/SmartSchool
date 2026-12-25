const mongoose = require('mongoose');

const RELATIONSHIPS = Object.freeze(['Father', 'Mother', 'Guardian', 'Other']);
const LINK_STATUSES = Object.freeze(['active', 'inactive']);

const parentStudentSchema = new mongoose.Schema(
  {
    parentUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'parentUserId is required'],
      index: true,
    },
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: [true, 'studentId is required'],
      index: true,
    },
    relationship: {
      type: String,
      required: [true, 'Relationship is required'],
      enum: { values: RELATIONSHIPS, message: 'Relationship must be Father, Mother, Guardian, or Other' },
      default: 'Guardian',
    },
    schoolId: {
      type: String,
      required: [true, 'schoolId is required'],
      trim: true,
      uppercase: true,
      match: [/^[A-Z0-9]{7}$/, 'schoolId must be a 7-character code'],
      index: true,
    },
    isPrimaryGuardian: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      enum: { values: LINK_STATUSES, message: 'Status must be active or inactive' },
      default: 'active',
      index: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    updatedBy: {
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

// Prevent duplicate parent-student relationships inside the same school
parentStudentSchema.index(
  { schoolId: 1, parentUserId: 1, studentId: 1 },
  { unique: true }
);
parentStudentSchema.index({ schoolId: 1, parentUserId: 1, status: 1 });
parentStudentSchema.index({ schoolId: 1, studentId: 1, status: 1 });

const ParentStudent = mongoose.model('ParentStudent', parentStudentSchema);
ParentStudent.RELATIONSHIPS = RELATIONSHIPS;
ParentStudent.STATUSES = LINK_STATUSES;

module.exports = ParentStudent;
