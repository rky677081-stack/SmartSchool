const mongoose = require('mongoose');

const ASSIGNMENT_STATUSES = Object.freeze(['active', 'inactive', 'completed']);

const studentFeeAssignmentSchema = new mongoose.Schema(
  {
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: [true, 'studentId is required'],
      index: true,
    },
    feeStructureId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'FeeStructure',
      required: [true, 'feeStructureId is required'],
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
    assignedDate: {
      type: Date,
      default: Date.now,
    },
    status: {
      type: String,
      enum: { values: ASSIGNMENT_STATUSES, message: 'Invalid assignment status' },
      default: 'active',
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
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

// Prevent duplicate fee assignment to the same student & fee structure in a session
studentFeeAssignmentSchema.index(
  { schoolId: 1, studentId: 1, feeStructureId: 1, academicSessionId: 1 },
  { unique: true }
);

const StudentFeeAssignment = mongoose.model('StudentFeeAssignment', studentFeeAssignmentSchema);
StudentFeeAssignment.STATUSES = ASSIGNMENT_STATUSES;

module.exports = StudentFeeAssignment;
